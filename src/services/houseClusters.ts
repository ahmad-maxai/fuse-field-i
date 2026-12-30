import { isValidPinCoordinates, type PotentialUsersObservation } from './fieldPins';
import { haversineDistanceMeters } from './gpsRecording';

export const HOUSE_CLUSTER_ALGORITHM = 'haversine-centroid-bounded-v1';
export const DEFAULT_GROUPING_RADIUS_METERS = 20;
export const MAX_GROUPING_GPS_ACCURACY_METERS = 30;
export const DEFAULT_REVISIT_DISTANCE_METERS = 8;
export const MAX_REVISIT_ACCURACY_OVERLAP_METERS = 15;

export type HouseClusterFeatureKind =
  | 'observation-cluster'
  | 'single-observation'
  | 'ungrouped-observation';

export type UngroupedObservationReason =
  | 'accuracy-worse-than-threshold'
  | 'accuracy-unknown';

export interface HouseClusterConfig {
  groupingRadiusMeters?: number;
  maxAccuracyMeters?: number;
  revisitDistanceMeters?: number;
}

export interface HouseClusterBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface HouseClusterRecord {
  id: string;
  kind: 'observation-cluster' | 'single-observation';
  centroidLatitude: number;
  centroidLongitude: number;
  puObservationCount: number;
  estimatedPuTotal: number;
  estimatedPuVerification: 'unverified';
  possibleRevisitCount: number;
  hasCoLocatedObservations: boolean;
  observedSpreadMeters: number;
  bounds: HouseClusterBounds;
  groupingRadiusMeters: number;
  maxAccuracyMeters: number;
  algorithm: typeof HOUSE_CLUSTER_ALGORITHM;
  memberObservationIds: readonly string[];
  memberPinIds: readonly string[];
  sessionIds: readonly string[];
  firstRecordedAt: number;
  lastRecordedAt: number;
  meanAccuracyMeters: number | null;
  maxMemberAccuracyMeters: number | null;
}

export interface UngroupedPuObservationRecord {
  id: string;
  observationId: string;
  kind: 'ungrouped-observation';
  pinId: string;
  sessionId: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  estimatedCount: number;
  estimatedPuVerification: 'unverified';
  recordedAt: number;
  reason: UngroupedObservationReason;
  reasonLabel: string;
  maxAccuracyMeters: number;
}

export type InspectableHouseClusterItem =
  | HouseClusterRecord
  | UngroupedPuObservationRecord;

export interface HouseClusterAggregationResult {
  clusters: HouseClusterRecord[];
  multiObservationClusters: HouseClusterRecord[];
  singleObservationGroups: HouseClusterRecord[];
  ungroupedObservations: UngroupedPuObservationRecord[];
  config: {
    groupingRadiusMeters: number;
    maxAccuracyMeters: number;
    revisitDistanceMeters: number;
    algorithm: typeof HOUSE_CLUSTER_ALGORITHM;
  };
  stats: {
    rawInputCount: number;
    deduplicatedObservationCount: number;
    duplicateIdsSkipped: number;
    invalidRecordsSkipped: number;
    eligibleObservationCount: number;
    multiObservationClusterCount: number;
    singleObservationCount: number;
    ungroupedLowAccuracyCount: number;
    ungroupedUnknownAccuracyCount: number;
    totalClusteredEstimatedPuUnverified: number;
    totalUngroupedEstimatedPuUnverified: number;
    totalPossibleRevisitCount: number;
  };
}

export interface HouseClusterGeoJsonFeature {
  type: 'Feature';
  geometry: {
    type: 'Point';
    coordinates: [number, number];
  };
  properties: {
    featureId: string;
    featureKind: HouseClusterFeatureKind;
    puObservationCount: number;
    markerLabel: string;
    possibleRevisitCount: number;
    observedSpreadMeters: number;
    groupingRadiusMeters: number;
    ungroupedReason: UngroupedObservationReason | null;
    isFocused: boolean;
  };
}

export interface HouseClusterGeoJson {
  type: 'FeatureCollection';
  features: HouseClusterGeoJsonFeature[];
}

function stableHashHex(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function resolvePositiveConfigNumber(
  value: number | undefined,
  fallback: number,
  minValue: number,
): number {
  if (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= minValue
  ) {
    return value;
  }
  return fallback;
}

function isValidPuObservationInput(
  raw: unknown,
): raw is PotentialUsersObservation {
  if (!raw || typeof raw !== 'object') return false;
  const obs = raw as Partial<PotentialUsersObservation>;
  if (obs.recordType !== 'pu-observation') return false;
  if (typeof obs.id !== 'string' || !obs.id.trim()) return false;
  if (typeof obs.pinId !== 'string' || !obs.pinId.trim()) return false;
  if (!isValidPinCoordinates(obs.latitude, obs.longitude)) return false;
  if (
    typeof obs.estimatedCount !== 'number' ||
    !Number.isInteger(obs.estimatedCount) ||
    obs.estimatedCount < 1
  ) {
    return false;
  }
  if (typeof obs.recordedAt !== 'number' || !Number.isFinite(obs.recordedAt)) {
    return false;
  }
  return true;
}

function normalizeObservationAccuracy(accuracy: unknown): number | null {
  if (
    typeof accuracy === 'number' &&
    Number.isFinite(accuracy) &&
    accuracy >= 0
  ) {
    return accuracy;
  }
  return null;
}

function computeCentroid(members: readonly PotentialUsersObservation[]): {
  latitude: number;
  longitude: number;
} {
  let sumLat = 0;
  let sumLng = 0;
  for (const m of members) {
    sumLat += m.latitude;
    sumLng += m.longitude;
  }
  return {
    latitude: sumLat / members.length,
    longitude: sumLng / members.length,
  };
}

function maxDistanceToCentroid(
  members: readonly PotentialUsersObservation[],
  centroidLat: number,
  centroidLng: number,
): number {
  let maxDist = 0;
  for (const m of members) {
    const dist = haversineDistanceMeters(
      m.latitude,
      m.longitude,
      centroidLat,
      centroidLng,
    );
    if (dist > maxDist) {
      maxDist = dist;
    }
  }
  return maxDist;
}

function analyzeGroupRevisits(
  members: readonly PotentialUsersObservation[],
  groupingRadiusMeters: number,
  revisitDistanceMeters: number,
): {
  possibleRevisitCount: number;
  hasCoLocatedObservations: boolean;
} {
  if (members.length <= 1) {
    return {
      possibleRevisitCount: 0,
      hasCoLocatedObservations: false,
    };
  }

  let possibleRevisitCount = 0;
  let hasCoLocatedObservations = false;

  for (let i = 1; i < members.length; i += 1) {
    const current = members[i];
    let matchedPrevious = false;

    for (let j = 0; j < i; j += 1) {
      const prior = members[j];
      const distance = haversineDistanceMeters(
        prior.latitude,
        prior.longitude,
        current.latitude,
        current.longitude,
      );

      if (distance <= 1) {
        hasCoLocatedObservations = true;
      }

      const accA = prior.accuracyMeters ?? 0;
      const accB = current.accuracyMeters ?? 0;
      const combinedAccuracyCap = Math.min(
        groupingRadiusMeters,
        MAX_REVISIT_ACCURACY_OVERLAP_METERS,
        Math.max(revisitDistanceMeters, Math.max(accA, accB)),
      );

      if (distance <= combinedAccuracyCap) {
        matchedPrevious = true;
      }
    }

    if (matchedPrevious) {
      possibleRevisitCount += 1;
    }
  }

  return {
    possibleRevisitCount,
    hasCoLocatedObservations,
  };
}

/**
 * Pure, deterministic Phase 1 spatial aggregation for Potential Users (P.U.) observations.
 *
 * Safeguards enforced:
 * - Processes `PotentialUsersObservation` records only (no pins without P.U., routes, or network samples).
 * - Does not mutate or delete any raw record.
 * - Deduplicates strictly by stable observation `id`.
 * - Excludes observations with GPS accuracy > `maxAccuracyMeters` (default 30m) OR unknown/missing accuracy
 *   from automatic clustering, while retaining and exposing them honestly as ungrouped observations.
 * - Centroid-bounded deterministic grouping guarantees every clustered member stays within `groupingRadiusMeters`
 *   of the cluster centroid (prevents transitive chaining drift).
 */
export function aggregateHouseClusters(
  rawObservations: readonly PotentialUsersObservation[],
  config: HouseClusterConfig = {},
): HouseClusterAggregationResult {
  const groupingRadiusMeters = resolvePositiveConfigNumber(
    config.groupingRadiusMeters,
    DEFAULT_GROUPING_RADIUS_METERS,
    1,
  );
  const maxAccuracyMeters = resolvePositiveConfigNumber(
    config.maxAccuracyMeters,
    MAX_GROUPING_GPS_ACCURACY_METERS,
    0,
  );
  const revisitDistanceMeters = resolvePositiveConfigNumber(
    config.revisitDistanceMeters,
    DEFAULT_REVISIT_DISTANCE_METERS,
    0,
  );

  // 1. Validate & deduplicate strictly by stable observation ID without mutating inputs
  const dedupedMap = new Map<string, PotentialUsersObservation>();
  let duplicateIdsSkipped = 0;
  let invalidRecordsSkipped = 0;

  // Canonical sort before deduplication ensures even duplicate variants resolve deterministically
  const validCandidates: PotentialUsersObservation[] = [];
  for (const raw of rawObservations) {
    if (!isValidPuObservationInput(raw)) {
      invalidRecordsSkipped += 1;
      continue;
    }
    validCandidates.push({
      ...raw,
      id: raw.id.trim(),
      pinId: raw.pinId.trim(),
      sessionId:
        typeof raw.sessionId === 'string' && raw.sessionId.trim()
          ? raw.sessionId.trim()
          : null,
      accuracyMeters: normalizeObservationAccuracy(raw.accuracyMeters),
    });
  }

  validCandidates.sort((a, b) => {
    if (a.recordedAt !== b.recordedAt) return a.recordedAt - b.recordedAt;
    return a.id.localeCompare(b.id);
  });

  for (const candidate of validCandidates) {
    if (dedupedMap.has(candidate.id)) {
      duplicateIdsSkipped += 1;
      continue;
    }
    dedupedMap.set(candidate.id, candidate);
  }

  const deduped = Array.from(dedupedMap.values());

  // 2. Partition into accuracy-eligible observations vs retained ungrouped records
  const eligible: PotentialUsersObservation[] = [];
  const ungroupedObservations: UngroupedPuObservationRecord[] = [];
  let ungroupedLowAccuracyCount = 0;
  let ungroupedUnknownAccuracyCount = 0;
  let totalUngroupedEstimatedPuUnverified = 0;

  for (const obs of deduped) {
    const acc = obs.accuracyMeters;
    if (acc === null) {
      ungroupedUnknownAccuracyCount += 1;
      totalUngroupedEstimatedPuUnverified += obs.estimatedCount;
      ungroupedObservations.push({
        id: `ungrouped-${obs.id}`,
        observationId: obs.id,
        kind: 'ungrouped-observation',
        pinId: obs.pinId,
        sessionId: obs.sessionId,
        latitude: obs.latitude,
        longitude: obs.longitude,
        accuracyMeters: null,
        estimatedCount: obs.estimatedCount,
        estimatedPuVerification: 'unverified',
        recordedAt: obs.recordedAt,
        reason: 'accuracy-unknown',
        reasonLabel:
          'GPS accuracy unknown — retained ungrouped to avoid merging unreliable coordinates',
        maxAccuracyMeters,
      });
      continue;
    }

    if (acc > maxAccuracyMeters) {
      ungroupedLowAccuracyCount += 1;
      totalUngroupedEstimatedPuUnverified += obs.estimatedCount;
      ungroupedObservations.push({
        id: `ungrouped-${obs.id}`,
        observationId: obs.id,
        kind: 'ungrouped-observation',
        pinId: obs.pinId,
        sessionId: obs.sessionId,
        latitude: obs.latitude,
        longitude: obs.longitude,
        accuracyMeters: acc,
        estimatedCount: obs.estimatedCount,
        estimatedPuVerification: 'unverified',
        recordedAt: obs.recordedAt,
        reason: 'accuracy-worse-than-threshold',
        reasonLabel: `GPS accuracy ±${Math.round(acc)} m exceeds ${maxAccuracyMeters} m threshold — retained ungrouped`,
        maxAccuracyMeters,
      });
      continue;
    }

    eligible.push(obs);
  }

  // 3. Deterministic centroid-bounded Haversine grouping on eligible records
  interface WorkingGroup {
    members: PotentialUsersObservation[];
    centroidLatitude: number;
    centroidLongitude: number;
  }

  const workingGroups: WorkingGroup[] = [];

  for (const obs of eligible) {
    // Evaluate candidate groups sorted by distance from current centroid
    const candidates: Array<{ index: number; distanceMeters: number }> = [];
    for (let i = 0; i < workingGroups.length; i += 1) {
      const grp = workingGroups[i];
      const dist = haversineDistanceMeters(
        obs.latitude,
        obs.longitude,
        grp.centroidLatitude,
        grp.centroidLongitude,
      );
      if (dist <= groupingRadiusMeters) {
        candidates.push({ index: i, distanceMeters: dist });
      }
    }

    candidates.sort((a, b) => {
      if (a.distanceMeters !== b.distanceMeters) {
        return a.distanceMeters - b.distanceMeters;
      }
      return a.index - b.index;
    });

    let assigned = false;
    for (const candidate of candidates) {
      const grp = workingGroups[candidate.index];
      const trialMembers = [...grp.members, obs];
      const trialCentroid = computeCentroid(trialMembers);
      const trialMaxDist = maxDistanceToCentroid(
        trialMembers,
        trialCentroid.latitude,
        trialCentroid.longitude,
      );

      if (trialMaxDist <= groupingRadiusMeters + 1e-6) {
        grp.members.push(obs);
        grp.centroidLatitude = trialCentroid.latitude;
        grp.centroidLongitude = trialCentroid.longitude;
        assigned = true;
        break;
      }
    }

    if (!assigned) {
      workingGroups.push({
        members: [obs],
        centroidLatitude: obs.latitude,
        centroidLongitude: obs.longitude,
      });
    }
  }

  // 4. Build immutable cluster records with full traceability & revisit analysis
  const clusters: HouseClusterRecord[] = workingGroups.map((grp) => {
    const sortedMembers = [...grp.members].sort((a, b) => {
      if (a.recordedAt !== b.recordedAt) return a.recordedAt - b.recordedAt;
      return a.id.localeCompare(b.id);
    });

    const memberObservationIds = sortedMembers.map((m) => m.id);
    const memberPinIds = Array.from(new Set(sortedMembers.map((m) => m.pinId)));
    const sessionIds = Array.from(
      new Set(
        sortedMembers
          .map((m) => m.sessionId)
          .filter((sid): sid is string => Boolean(sid)),
      ),
    );

    let estimatedPuTotal = 0;
    let west = sortedMembers[0].longitude;
    let east = sortedMembers[0].longitude;
    let south = sortedMembers[0].latitude;
    let north = sortedMembers[0].latitude;
    let accSum = 0;
    let maxMemberAccuracyMeters: number | null = null;

    for (const m of sortedMembers) {
      estimatedPuTotal += m.estimatedCount;
      if (m.longitude < west) west = m.longitude;
      if (m.longitude > east) east = m.longitude;
      if (m.latitude < south) south = m.latitude;
      if (m.latitude > north) north = m.latitude;
      if (m.accuracyMeters !== null) {
        accSum += m.accuracyMeters;
        if (
          maxMemberAccuracyMeters === null ||
          m.accuracyMeters > maxMemberAccuracyMeters
        ) {
          maxMemberAccuracyMeters = m.accuracyMeters;
        }
      }
    }

    const observedSpreadMeters = maxDistanceToCentroid(
      sortedMembers,
      grp.centroidLatitude,
      grp.centroidLongitude,
    );

    const { possibleRevisitCount, hasCoLocatedObservations } =
      analyzeGroupRevisits(
        sortedMembers,
        groupingRadiusMeters,
        revisitDistanceMeters,
      );

    const isMulti = sortedMembers.length >= 2;
    const deterministicId = isMulti
      ? `cluster-${stableHashHex(`${HOUSE_CLUSTER_ALGORITHM}:${groupingRadiusMeters}:${memberObservationIds.join('|')}`)}`
      : `single-${sortedMembers[0].id}`;

    return {
      id: deterministicId,
      kind: isMulti ? 'observation-cluster' : 'single-observation',
      centroidLatitude: grp.centroidLatitude,
      centroidLongitude: grp.centroidLongitude,
      puObservationCount: sortedMembers.length,
      estimatedPuTotal,
      estimatedPuVerification: 'unverified',
      possibleRevisitCount,
      hasCoLocatedObservations,
      observedSpreadMeters: Number(observedSpreadMeters.toFixed(2)),
      bounds: { west, south, east, north },
      groupingRadiusMeters,
      maxAccuracyMeters,
      algorithm: HOUSE_CLUSTER_ALGORITHM,
      memberObservationIds,
      memberPinIds,
      sessionIds,
      firstRecordedAt: sortedMembers[0].recordedAt,
      lastRecordedAt: sortedMembers[sortedMembers.length - 1].recordedAt,
      meanAccuracyMeters:
        sortedMembers.length > 0
          ? Number((accSum / sortedMembers.length).toFixed(1))
          : null,
      maxMemberAccuracyMeters,
    };
  });

  clusters.sort((a, b) => {
    if (a.lastRecordedAt !== b.lastRecordedAt) {
      return b.lastRecordedAt - a.lastRecordedAt;
    }
    return a.id.localeCompare(b.id);
  });

  const multiObservationClusters = clusters.filter(
    (c) => c.kind === 'observation-cluster',
  );
  const singleObservationGroups = clusters.filter(
    (c) => c.kind === 'single-observation',
  );

  const totalClusteredEstimatedPuUnverified = clusters.reduce(
    (sum, item) => sum + item.estimatedPuTotal,
    0,
  );
  const totalPossibleRevisitCount = clusters.reduce(
    (sum, item) => sum + item.possibleRevisitCount,
    0,
  );

  return {
    clusters,
    multiObservationClusters,
    singleObservationGroups,
    ungroupedObservations,
    config: {
      groupingRadiusMeters,
      maxAccuracyMeters,
      revisitDistanceMeters,
      algorithm: HOUSE_CLUSTER_ALGORITHM,
    },
    stats: {
      rawInputCount: rawObservations.length,
      deduplicatedObservationCount: deduped.length,
      duplicateIdsSkipped,
      invalidRecordsSkipped,
      eligibleObservationCount: eligible.length,
      multiObservationClusterCount: multiObservationClusters.length,
      singleObservationCount: singleObservationGroups.length,
      ungroupedLowAccuracyCount,
      ungroupedUnknownAccuracyCount,
      totalClusteredEstimatedPuUnverified,
      totalUngroupedEstimatedPuUnverified,
      totalPossibleRevisitCount,
    },
  };
}

/**
 * Converts aggregated House Cluster and ungrouped P.U. observation records into WGS84 GeoJSON.
 *
 * Map marker rule:
 * - `markerLabel` displays ONLY `puObservationCount` (number of P.U. observations).
 * - Estimated P.U. totals are intentionally omitted from marker labels and shown only in inspection UI.
 */
export function buildHouseClustersGeoJson(
  result: HouseClusterAggregationResult,
  focusedFeatureId: string | null = null,
): HouseClusterGeoJson {
  const features: HouseClusterGeoJsonFeature[] = [];

  for (const cluster of result.clusters) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [cluster.centroidLongitude, cluster.centroidLatitude],
      },
      properties: {
        featureId: cluster.id,
        featureKind: cluster.kind,
        puObservationCount: cluster.puObservationCount,
        markerLabel: String(cluster.puObservationCount),
        possibleRevisitCount: cluster.possibleRevisitCount,
        observedSpreadMeters: cluster.observedSpreadMeters,
        groupingRadiusMeters: cluster.groupingRadiusMeters,
        ungroupedReason: null,
        isFocused: focusedFeatureId === cluster.id,
      },
    });
  }

  for (const ungrouped of result.ungroupedObservations) {
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [ungrouped.longitude, ungrouped.latitude],
      },
      properties: {
        featureId: ungrouped.id,
        featureKind: 'ungrouped-observation',
        puObservationCount: 1,
        markerLabel: '1',
        possibleRevisitCount: 0,
        observedSpreadMeters: 0,
        groupingRadiusMeters: result.config.groupingRadiusMeters,
        ungroupedReason: ungrouped.reason,
        isFocused: focusedFeatureId === ungrouped.id,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

export function findInspectableHouseClusterItem(
  result: HouseClusterAggregationResult,
  featureId: string | null,
): InspectableHouseClusterItem | null {
  if (!featureId) return null;
  const clusterMatch = result.clusters.find((c) => c.id === featureId);
  if (clusterMatch) return clusterMatch;
  return result.ungroupedObservations.find((u) => u.id === featureId) ?? null;
}
