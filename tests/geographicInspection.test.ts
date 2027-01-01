import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AREA_COVERED_MAP_STYLES,
  DEFAULT_AREA_COVERED_MAP_STYLE,
  normalizeAreaCoveredMapStyle,
} from '../src/data/analyticsVisualFixtures';
import { computeFieldAnalytics } from '../src/services/analyticsEngine';
import { createQuickCapturePin } from '../src/services/fieldPins';
import {
  computeInspectionSearchRadiusMeters,
  formatWgs84Coord,
  formatWgs84CoordinatePair,
  inspectGeographicLocation,
  queryTileLocationName,
} from '../src/services/geographicInspection';
import {
  buildSessionRouteGeoJson,
  createGpsSample,
} from '../src/services/gpsRecording';
import { resolveAreaCoveredMapStyleSpec } from '../src/services/mapProvider';
import { normalizeStoredNetworkMeasurement } from '../src/services/networkMonitoring';
import {
  completeSessionRecord,
  createSessionRecord,
} from '../src/services/sessionLifecycle';

test('Area Covered defaults to Satellite and resolves Satellite, Terrain, and Heat without Street', async () => {
  assert.equal(DEFAULT_AREA_COVERED_MAP_STYLE, 'satellite');
  assert.equal(normalizeAreaCoveredMapStyle(null), 'satellite');
  assert.equal(normalizeAreaCoveredMapStyle('street'), 'satellite');
  assert.deepEqual(
    AREA_COVERED_MAP_STYLES.map((s) => s.id),
    ['satellite', 'terrain', 'heat'],
  );

  const satellite = await resolveAreaCoveredMapStyleSpec({
    styleId: 'satellite',
    theme: 'dark',
    viewMode: '2d',
    baseMapVisible: true,
    overrideProvider: 'open',
  });
  assert.equal(satellite.ready, true);
  if (satellite.ready) {
    assert.ok(satellite.style.sources['satellite-raster']);
    const satLayer = satellite.style.layers.find(
      (l) => l.id === 'satellite-imagery',
    );
    assert.ok(satLayer && satLayer.type === 'raster');
    const source = satellite.style.sources['satellite-raster'];
    assert.equal(source.type, 'raster');
    if (source.type === 'raster') {
      assert.equal(source.maxzoom, 18);
    }
  }

  const terrain = await resolveAreaCoveredMapStyleSpec({
    styleId: 'terrain',
    theme: 'light',
    viewMode: '3d',
    baseMapVisible: true,
    overrideProvider: 'open',
  });
  assert.equal(terrain.ready, true);
  if (terrain.ready) {
    const hillshadeSource = terrain.style.sources['terrain-hillshade'];
    assert.ok(hillshadeSource && hillshadeSource.type === 'raster');
    const hillshade = terrain.style.layers.find(
      (l) => l.id === 'terrain-hillshade-relief',
    );
    assert.ok(hillshade && hillshade.type === 'raster');
    assert.ok(
      terrain.style.layers.some((l) => l.id === 'terrain-buildings-outline'),
      'Terrain style should render building outlines cleanly',
    );
    assert.ok(
      terrain.style.layers.some((l) => l.type === 'fill-extrusion'),
      '3d mode should include fill-extrusion buildings',
    );
  }

  const heatHidden = await resolveAreaCoveredMapStyleSpec({
    styleId: 'heat',
    theme: 'dark',
    viewMode: '2d',
    baseMapVisible: false,
    overrideProvider: 'open',
  });
  assert.equal(heatHidden.ready, true);
  if (heatHidden.ready) {
    assert.equal(heatHidden.style.name, 'FUSE FIELD-I Spatial Density Base');
    const roadLayer = heatHidden.style.layers.find((l) => l.id === 'heat-roads-major');
    assert.equal(
      roadLayer?.paint && 'line-opacity' in roadLayer.paint
        ? roadLayer.paint['line-opacity']
        : undefined,
      0,
      'baseMapVisible: false should hide base map roads in heat base style',
    );
  }
});

test('resolveAreaCoveredMapStyleSpec reports style failures honestly without silent substitution', async () => {
  const customMissing = await resolveAreaCoveredMapStyleSpec({
    styleId: 'satellite',
    theme: 'dark',
    viewMode: '2d',
    baseMapVisible: true,
    overrideProvider: 'custom',
  });
  assert.equal(customMissing.ready, false);
  if (!customMissing.ready) {
    assert.equal(customMissing.reason, 'missing-custom-url');
  }

  const maptilerMissing = await resolveAreaCoveredMapStyleSpec({
    styleId: 'terrain',
    theme: 'dark',
    viewMode: '2d',
    baseMapVisible: true,
    overrideProvider: 'maptiler',
  });
  assert.equal(maptilerMissing.ready, false);
  if (!maptilerMissing.ready) {
    assert.equal(maptilerMissing.reason, 'missing-key');
  }
});

test('WGS84 coordinate formatters and search radius scale predictably', () => {
  assert.equal(formatWgs84Coord(9.0765), '9.076500');
  assert.equal(formatWgs84Coord(Number.NaN), '0.000000');
  assert.equal(formatWgs84CoordinatePair(9.0765, 7.3986), '9.076500, 7.398600');
  assert.equal(computeInspectionSearchRadiusMeters(20), 25);
  assert.equal(computeInspectionSearchRadiusMeters(8), 350);
});

test('inspectGeographicLocation returns honest per-layer matches, unverified P.U. labels, and empty states', () => {
  const now = 1_767_171_600_000;
  const session = completeSessionRecord(
    createSessionRecord({
      identity: {
        sequenceNumber: 1,
        id: 'sess-alpha',
        code: '#1',
        defaultTitle: 'Alpha Survey',
      },
      initialStatus: 'active',
      now,
    }),
    now + 600_000,
  );

  const s1 = createGpsSample({
    sessionId: session.id,
    segmentIndex: 0,
    latitude: 9.0765,
    longitude: 7.3986,
    timestamp: now + 10_000,
    accuracyMeters: 5,
    source: 'capacitor-watch',
  });
  const s2 = createGpsSample({
    sessionId: session.id,
    segmentIndex: 0,
    latitude: 9.0772,
    longitude: 7.3986,
    timestamp: now + 30_000,
    accuracyMeters: 5,
    source: 'capacitor-watch',
  });
  assert.ok(s1 && s2);

  const { pin: puPin } = createQuickCapturePin({
    id: 'pu-pin-1',
    note: 'Household cluster A',
    potentialUsers: 6,
    latitude: 9.0768,
    longitude: 7.3989,
    accuracyMeters: 7,
    sessionId: session.id,
    now: now + 40_000,
  });

  const net = normalizeStoredNetworkMeasurement({
    id: 'net-alpha-1',
    sessionId: session.id,
    timestamp: now + 20_000,
    isConnected: true,
    activeTransport: 'cellular',
    networkGeneration: '4G',
    operatorName: 'FieldTel',
    rsrp: -88,
    latitude: 9.07655,
    longitude: 7.39865,
  });
  assert.ok(net);

  const analytics = computeFieldAnalytics({
    sessions: [session],
    samplesBySession: { [session.id]: [s1, s2] },
    pins: [puPin],
    networkMeasurements: [net],
    nowMs: now + 700_000,
  });

  // 1. House Clusters inspection labels estimates as unverified and preserves locationName null when omitted
  const clusterHit = inspectGeographicLocation({
    latitude: 9.0768,
    longitude: 7.3989,
    activeLayerId: 'house-clusters',
    analytics,
    zoom: 16,
  });
  assert.equal(clusterHit.locationName, null);
  assert.ok(clusterHit.feature);
  assert.equal(clusterHit.feature?.layerId, 'house-clusters');
  assert.equal(clusterHit.feature?.isUnverifiedEstimate, true);
  assert.match(clusterHit.feature?.primaryMetricValue ?? '', /unverified/i);
  assert.equal(clusterHit.feature?.sessionName, 'Alpha Survey');

  // 2. Network Strength inspection matches genuine signal sample
  const netHit = inspectGeographicLocation({
    latitude: 9.07656,
    longitude: 7.39865,
    activeLayerId: 'network-strength',
    analytics,
    renderedLocationName: 'Maitama Sector',
    zoom: 16,
  });
  assert.equal(netHit.locationName, 'Maitama Sector');
  assert.equal(netHit.feature?.layerId, 'network-strength');
  assert.match(netHit.feature?.secondaryDetail ?? '', /FieldTel/);

  // 3. Routes inspection matches segment midpoint
  const routeHit = inspectGeographicLocation({
    latitude: 9.07685,
    longitude: 7.3986,
    activeLayerId: 'routes',
    analytics,
    zoom: 16,
  });
  assert.equal(routeHit.feature?.layerId, 'routes');
  assert.equal(routeHit.feature?.sessionName, 'Alpha Survey');

  // 4. Users per Neighbourhood shows honest Spatial P.U. Distribution caveat and NEVER claims verified residents
  const neighbourhoodHit = inspectGeographicLocation({
    latitude: 9.0768,
    longitude: 7.3989,
    activeLayerId: 'users-per-neighbourhood',
    analytics,
    zoom: 16,
  });
  assert.ok(neighbourhoodHit.feature);
  assert.equal(neighbourhoodHit.feature?.layerId, 'users-per-neighbourhood');
  assert.equal(neighbourhoodHit.feature?.isUnverifiedEstimate, true);
  assert.match(
    neighbourhoodHit.feature?.secondaryDetail ?? '',
    /No verified neighbourhood boundaries/i,
  );

  // 5. Empty ground in Exploded Stack ('all') reports honest empty message
  const emptyPoint = inspectGeographicLocation({
    latitude: 9.5,
    longitude: 7.8,
    activeLayerId: 'all',
    analytics,
    zoom: 16,
  });
  assert.equal(emptyPoint.feature, null);
  assert.equal(
    emptyPoint.emptyReason,
    'No recorded field feature found at this location.',
  );
  assert.equal(emptyPoint.formattedPair, '9.500000, 7.800000');
});

test('inspectGeographicLocation respects contextLabel and queryTileLocationName returns honest names or null', () => {
  const analytics = computeFieldAnalytics({
    sessions: [],
    samplesBySession: {},
    pins: [],
    networkMeasurements: [],
    nowMs: 1_767_171_600_000,
  });

  const mainMapEmpty = inspectGeographicLocation({
    latitude: 9.0765,
    longitude: 7.3986,
    activeLayerId: 'all',
    analytics,
    zoom: 15,
    contextLabel: 'Main Map',
  });
  assert.equal(mainMapEmpty.activeLayerName, 'Main Map');
  assert.equal(mainMapEmpty.feature, null);

  const areaCoveredEmpty = inspectGeographicLocation({
    latitude: 9.0765,
    longitude: 7.3986,
    activeLayerId: 'all',
    analytics,
    zoom: 15,
    contextLabel: 'Area Covered',
  });
  assert.equal(areaCoveredEmpty.activeLayerName, 'Area Covered');

  const hitMap = {
    queryRenderedFeatures: () => [
      { sourceLayer: 'building', properties: { name: 'Ignored Building' } },
      { sourceLayer: 'place', properties: { 'name:en': 'Wuse II', name: 'Wuse' } },
    ],
  };
  assert.equal(queryTileLocationName(hitMap, [100, 100]), 'Wuse II');

  const emptyMap = {
    queryRenderedFeatures: () => [],
  };
  assert.equal(queryTileLocationName(emptyMap, [100, 100]), null);
});

test('GeoJSON routes, analytics, and inspection preserve identical WGS84 [lng, lat], IDs, and session associations', () => {
  const now = 1_767_171_600_000;
  const session = createSessionRecord({
    identity: {
      sequenceNumber: 2,
      id: 'sess-consistency',
      code: '#2',
      defaultTitle: 'Consistency Run',
    },
    initialStatus: 'active',
    now,
  });
  const s1 = createGpsSample({
    sessionId: session.id,
    segmentIndex: 0,
    latitude: 9.071234,
    longitude: 7.391234,
    timestamp: now + 1_000,
    accuracyMeters: 4,
    source: 'capacitor-watch',
  });
  const s2 = createGpsSample({
    sessionId: session.id,
    segmentIndex: 0,
    latitude: 9.072345,
    longitude: 7.392345,
    timestamp: now + 12_000,
    accuracyMeters: 4,
    source: 'capacitor-watch',
  });
  assert.ok(s1 && s2);

  const directGeoJson = buildSessionRouteGeoJson(
    { [session.id]: [s1, s2] },
    [
      {
        id: session.id,
        title: session.title,
        status: session.status,
        interrupted: false,
      },
    ],
    null,
  );
  const analytics = computeFieldAnalytics({
    sessions: [session],
    samplesBySession: { [session.id]: [s1, s2] },
    pins: [],
    networkMeasurements: [],
    nowMs: now + 20_000,
  });

  const directLine = directGeoJson.features.find(
    (f) => f.geometry.type === 'LineString',
  );
  const analyticsLine = analytics.filteredRoutesGeoJson.features.find(
    (f) => f.geometry.type === 'LineString',
  );
  assert.ok(directLine && analyticsLine);
  assert.deepEqual(
    analyticsLine.geometry.coordinates,
    directLine.geometry.coordinates,
  );
  assert.deepEqual(directLine.geometry.coordinates, [
    [7.391234, 9.071234],
    [7.392345, 9.072345],
  ]);
  assert.equal(analyticsLine.properties.sessionId, session.id);

  const inspected = inspectGeographicLocation({
    latitude: 9.071234,
    longitude: 7.391234,
    activeLayerId: 'all',
    analytics,
    zoom: 17,
    contextLabel: 'Main Map',
  });
  assert.ok(inspected.feature);
  assert.equal(inspected.feature?.sessionId, session.id);
  assert.equal(inspected.feature?.sessionName, 'Consistency Run');
});
