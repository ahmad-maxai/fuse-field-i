import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createObservationPin,
  createQuickCapturePin,
  createWaypointPin,
  type PotentialUsersObservation,
} from '../src/services/fieldPins';
import {
  aggregateHouseClusters,
  buildHouseClustersGeoJson,
  DEFAULT_GROUPING_RADIUS_METERS,
  findInspectableHouseClusterItem,
  HOUSE_CLUSTER_ALGORITHM,
  MAX_GROUPING_GPS_ACCURACY_METERS,
} from '../src/services/houseClusters';
import { haversineDistanceMeters } from '../src/services/gpsRecording';

const BASE_LAT = 38.5816;
const BASE_LNG = -121.4944;

function offsetEastLng(metersEast: number, lat = BASE_LAT): number {
  const metersPerDegLng =
    111_320 * Math.cos((lat * Math.PI) / 180);
  return BASE_LNG + metersEast / metersPerDegLng;
}

function makePuObs(
  overrides: Partial<PotentialUsersObservation> & { id: string },
): PotentialUsersObservation {
  const obs: PotentialUsersObservation = {
    id: overrides.id,
    recordType: 'pu-observation',
    pinId: overrides.pinId ?? `pin-${overrides.id}`,
    sessionId:
      overrides.sessionId !== undefined ? overrides.sessionId : 'session-1',
    estimatedCount: overrides.estimatedCount ?? 3,
    latitude: overrides.latitude ?? BASE_LAT,
    longitude: overrides.longitude ?? BASE_LNG,
    accuracyMeters:
      overrides.accuracyMeters !== undefined ? overrides.accuracyMeters : 6,
    recordedAt: overrides.recordedAt ?? 1_700_000_000_000,
    clusterId: null,
    aggregatedIntoCluster: false,
  };
  return Object.freeze(obs);
}

test('deduplicates by stable observation ID and preserves raw records untouched', () => {
  const a = makePuObs({ id: 'obs-1', pinId: 'pin-1', estimatedCount: 4 });
  const aDup = makePuObs({ id: 'obs-1', pinId: 'pin-1', estimatedCount: 4 });
  const b = makePuObs({
    id: 'obs-2',
    pinId: 'pin-2',
    estimatedCount: 5,
    longitude: offsetEastLng(10),
    recordedAt: 1_700_000_005_000,
  });

  const frozenInput = Object.freeze([a, aDup, b]);
  const result = aggregateHouseClusters(frozenInput);

  assert.equal(result.stats.rawInputCount, 3);
  assert.equal(result.stats.duplicateIdsSkipped, 1);
  assert.equal(result.stats.deduplicatedObservationCount, 2);
  assert.equal(result.multiObservationClusters.length, 1);
  assert.equal(result.multiObservationClusters[0].puObservationCount, 2);
  assert.equal(result.multiObservationClusters[0].estimatedPuTotal, 9);
  assert.equal(
    result.multiObservationClusters[0].estimatedPuVerification,
    'unverified',
  );
  // Raw observation records remain unmodified
  assert.equal(a.clusterId, null);
  assert.equal(a.aggregatedIntoCluster, false);
});

test('groups co-located observations and tracks possible revisits without silent deletion', () => {
  const first = makePuObs({
    id: 'obs-a',
    pinId: 'pin-a',
    sessionId: 'session-1',
    estimatedCount: 4,
    accuracyMeters: 5,
    recordedAt: 1_700_000_000_000,
  });
  const revisit = makePuObs({
    id: 'obs-b',
    pinId: 'pin-b',
    sessionId: 'session-2',
    estimatedCount: 4,
    accuracyMeters: 5,
    recordedAt: 1_700_000_120_000,
  });
  const nearbyHouse = makePuObs({
    id: 'obs-c',
    pinId: 'pin-c',
    sessionId: 'session-1',
    estimatedCount: 2,
    longitude: offsetEastLng(15),
    accuracyMeters: 4,
    recordedAt: 1_700_000_240_000,
  });

  const result = aggregateHouseClusters([first, revisit, nearbyHouse]);
  assert.equal(result.multiObservationClusters.length, 1);
  const cluster = result.multiObservationClusters[0];

  assert.equal(cluster.puObservationCount, 3);
  assert.equal(cluster.estimatedPuTotal, 10);
  assert.equal(cluster.possibleRevisitCount, 1);
  assert.equal(cluster.hasCoLocatedObservations, true);
  assert.deepEqual(cluster.memberObservationIds, ['obs-a', 'obs-b', 'obs-c']);
  assert.deepEqual(cluster.memberPinIds, ['pin-a', 'pin-b', 'pin-c']);
  assert.deepEqual(cluster.sessionIds, ['session-1', 'session-2']);
});

test('excludes GPS accuracy > 30m AND unknown accuracy from grouping while retaining ungrouped records', () => {
  const good1 = makePuObs({
    id: 'good-30',
    accuracyMeters: MAX_GROUPING_GPS_ACCURACY_METERS, // exact 30m boundary -> eligible
    estimatedCount: 2,
    recordedAt: 1_700_000_000_000,
  });
  const good2 = makePuObs({
    id: 'good-8',
    accuracyMeters: 8,
    longitude: offsetEastLng(5),
    estimatedCount: 3,
    recordedAt: 1_700_000_010_000,
  });
  const poor31 = makePuObs({
    id: 'poor-31',
    accuracyMeters: 31,
    estimatedCount: 7,
    recordedAt: 1_700_000_020_000,
  });
  const unknownAcc = makePuObs({
    id: 'unknown-null',
    accuracyMeters: null,
    estimatedCount: 6,
    recordedAt: 1_700_000_030_000,
  });

  const result = aggregateHouseClusters([good1, good2, poor31, unknownAcc]);

  assert.equal(result.stats.eligibleObservationCount, 2);
  assert.equal(result.stats.ungroupedLowAccuracyCount, 1);
  assert.equal(result.stats.ungroupedUnknownAccuracyCount, 1);
  assert.equal(result.multiObservationClusters.length, 1);
  assert.equal(result.multiObservationClusters[0].puObservationCount, 2);
  assert.equal(result.multiObservationClusters[0].estimatedPuTotal, 5);

  assert.equal(result.ungroupedObservations.length, 2);
  const poorRec = result.ungroupedObservations.find(
    (u) => u.observationId === 'poor-31',
  );
  const unknownRec = result.ungroupedObservations.find(
    (u) => u.observationId === 'unknown-null',
  );
  assert.ok(poorRec);
  assert.ok(unknownRec);
  assert.equal(poorRec.reason, 'accuracy-worse-than-threshold');
  assert.equal(unknownRec.reason, 'accuracy-unknown');
  assert.equal(poorRec.estimatedPuVerification, 'unverified');
  assert.equal(unknownRec.estimatedPuVerification, 'unverified');
});

test('enforces configurable 20m grouping radius boundary and centroid-bounded invariant', () => {
  const origin = makePuObs({
    id: 'origin',
    longitude: BASE_LNG,
    recordedAt: 1_700_000_000_000,
  });
  const inside19 = makePuObs({
    id: 'inside-19',
    longitude: offsetEastLng(19),
    recordedAt: 1_700_000_001_000,
  });
  const outside22 = makePuObs({
    id: 'outside-22',
    longitude: offsetEastLng(22),
    recordedAt: 1_700_000_002_000,
  });

  const defaultRes = aggregateHouseClusters([origin, inside19]);
  assert.equal(defaultRes.config.groupingRadiusMeters, DEFAULT_GROUPING_RADIUS_METERS);
  assert.equal(defaultRes.multiObservationClusters.length, 1);

  const apartRes = aggregateHouseClusters([origin, outside22]);
  assert.equal(apartRes.multiObservationClusters.length, 0);
  assert.equal(apartRes.singleObservationGroups.length, 2);

  // Reconfiguring radius to 30m merges the 22m pair
  const expandedRes = aggregateHouseClusters([origin, outside22], {
    groupingRadiusMeters: 30,
  });
  assert.equal(expandedRes.multiObservationClusters.length, 1);
  assert.equal(expandedRes.multiObservationClusters[0].groupingRadiusMeters, 30);

  // Anti-chaining test: A=0m, B=15m, C=30m -> C is 22.5m from centroid(A,B)=7.5m, stays separate
  const chainA = makePuObs({
    id: 'chain-a',
    longitude: offsetEastLng(0),
    recordedAt: 1_700_000_000_000,
  });
  const chainB = makePuObs({
    id: 'chain-b',
    longitude: offsetEastLng(15),
    recordedAt: 1_700_000_001_000,
  });
  const chainC = makePuObs({
    id: 'chain-c',
    longitude: offsetEastLng(30),
    recordedAt: 1_700_000_002_000,
  });
  const chainRes = aggregateHouseClusters([chainA, chainB, chainC]);
  assert.equal(chainRes.multiObservationClusters.length, 1);
  assert.equal(chainRes.singleObservationGroups.length, 1);
  assert.ok(
    chainRes.clusters.every(
      (c) => c.observedSpreadMeters <= DEFAULT_GROUPING_RADIUS_METERS + 0.01,
    ),
  );
});

test('produces identical deterministic clusters regardless of input order', () => {
  const obs = [
    makePuObs({
      id: 'd1',
      longitude: offsetEastLng(0),
      estimatedCount: 2,
      recordedAt: 1_700_000_010_000,
    }),
    makePuObs({
      id: 'd2',
      longitude: offsetEastLng(12),
      estimatedCount: 4,
      recordedAt: 1_700_000_020_000,
    }),
    makePuObs({
      id: 'd3',
      longitude: offsetEastLng(60),
      estimatedCount: 3,
      recordedAt: 1_700_000_030_000,
    }),
    makePuObs({
      id: 'd4',
      longitude: offsetEastLng(70),
      estimatedCount: 5,
      recordedAt: 1_700_000_040_000,
    }),
    makePuObs({
      id: 'd5',
      accuracyMeters: 45,
      estimatedCount: 1,
      recordedAt: 1_700_000_050_000,
    }),
  ];

  const firstRun = aggregateHouseClusters(obs);
  const reversedRun = aggregateHouseClusters([...obs].reverse());
  const rotatedRun = aggregateHouseClusters([
    obs[3],
    obs[0],
    obs[4],
    obs[2],
    obs[1],
  ]);

  assert.equal(firstRun.config.algorithm, HOUSE_CLUSTER_ALGORITHM);
  assert.deepEqual(reversedRun, firstRun);
  assert.deepEqual(rotatedRun, firstRun);
});

test('emits WGS84 [lng, lat] GeoJSON with P.U. observation counts on markers and zero contact PII', () => {
  const { pin: qcWithContactAndPu } = createQuickCapturePin({
    id: 'pin-qc-1',
    note: 'Corner house',
    contact: {
      name: 'Private Resident',
      phone: '+15551234567',
      details: 'Should stay private',
      source: 'manual',
    },
    potentialUsers: 8,
    latitude: BASE_LAT,
    longitude: BASE_LNG,
    accuracyMeters: 5,
    sessionId: 'session-1',
    now: 1_700_000_000_000,
  });
  const { pin: qcSecondPu } = createQuickCapturePin({
    id: 'pin-qc-2',
    potentialUsers: 6,
    latitude: BASE_LAT,
    longitude: offsetEastLng(8),
    accuracyMeters: 6,
    sessionId: 'session-1',
    now: 1_700_000_010_000,
  });

  // Confirm non-P.U. waypoint/observation produce null puObservation and never enter
  const wp = createWaypointPin({
    latitude: BASE_LAT,
    longitude: BASE_LNG,
    accuracyMeters: 4,
    locationSource: 'device-gps',
  });
  const plainObs = createObservationPin({
    title: 'Utility pole',
    latitude: BASE_LAT,
    longitude: BASE_LNG,
    accuracyMeters: 4,
    locationSource: 'device-gps',
  });
  assert.equal(wp.puObservation, null);
  assert.equal(plainObs.puObservation, null);

  const obsList = [
    qcWithContactAndPu.puObservation!,
    qcSecondPu.puObservation!,
  ];
  const result = aggregateHouseClusters(obsList);
  const geo = buildHouseClustersGeoJson(result, result.clusters[0].id);

  assert.equal(geo.features.length, 1);
  const feature = geo.features[0];
  assert.equal(feature.geometry.type, 'Point');
  const [lng, lat] = feature.geometry.coordinates;
  assert.ok(lng < 0 && lat > 0, 'WGS84 [longitude, latitude] order');

  // Marker displays ONLY P.U. observation count ('2'), NEVER estimated P.U. total ('14')
  assert.equal(feature.properties.puObservationCount, 2);
  assert.equal(feature.properties.markerLabel, '2');
  assert.equal('estimatedPuTotal' in feature.properties, false);
  assert.equal(feature.properties.isFocused, true);

  // Serialization never leaks contact PII or pin notes
  const serializedResult = JSON.stringify({ result, geo });
  assert.equal(serializedResult.includes('Private Resident'), false);
  assert.equal(serializedResult.includes('5551234567'), false);
  assert.equal(serializedResult.includes('Should stay private'), false);

  // Inspection lookup finds cluster with unverified estimated P.U. total
  const inspected = findInspectableHouseClusterItem(
    result,
    feature.properties.featureId,
  );
  assert.ok(inspected && inspected.kind === 'observation-cluster');
  assert.equal(inspected.estimatedPuTotal, 14);
  assert.equal(inspected.estimatedPuVerification, 'unverified');

  // Verify Haversine centroid distance stays bounded
  const distToMember = haversineDistanceMeters(
    qcWithContactAndPu.latitude,
    qcWithContactAndPu.longitude,
    inspected.centroidLatitude,
    inspected.centroidLongitude,
  );
  assert.ok(distToMember <= DEFAULT_GROUPING_RADIUS_METERS);
});
