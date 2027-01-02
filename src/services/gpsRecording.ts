import type {
  GpsRouteDecision,
  GpsValidationState,
  MovementState,
  SensorSupportMode,
} from './gpsPrecisionEngine';

export type GpsSampleSource = 'native-fg-service' | 'capacitor-watch';

export interface GpsSample {
  /** Deterministic dedupe key: sessionId:segmentIndex:timestamp:lat5:lng5 */
  id: string;
  sessionId: string;
  /** Increments on each resume / recovery so pauses never draw phantom lines */
  segmentIndex: number;
  latitude: number;
  longitude: number;
  timestamp: number;
  accuracyMeters: number | null;
  altitudeMeters: number | null;
  speedMps: number | null;
  headingDegrees: number | null;
  source: GpsSampleSource;
  provider?: string | null;
  elapsedRealtimeNanos?: number | null;
  validationState?: GpsValidationState;
  rejectionReason?: string | null;
  movementState?: MovementState;
  motionConfidence?: number | null;
  sensorSupport?: SensorSupportMode;
  smoothedLatitude?: number | null;
  smoothedLongitude?: number | null;
  distanceDeltaMeters?: number | null;
  impliedSpeedMps?: number | null;
  routeDecision?: GpsRouteDecision;
}

export interface GpsSampleInput {
  sessionId: string;
  segmentIndex: number;
  latitude: number;
  longitude: number;
  timestamp: number;
  accuracyMeters?: number | null;
  altitudeMeters?: number | null;
  speedMps?: number | null;
  headingDegrees?: number | null;
  source: GpsSampleSource;
  provider?: string | null;
  elapsedRealtimeNanos?: number | null;
  validationState?: GpsValidationState;
  rejectionReason?: string | null;
  movementState?: MovementState;
  motionConfidence?: number | null;
  sensorSupport?: SensorSupportMode;
  smoothedLatitude?: number | null;
  smoothedLongitude?: number | null;
  distanceDeltaMeters?: number | null;
  impliedSpeedMps?: number | null;
  routeDecision?: GpsRouteDecision;
}

export type SessionRecordingStatus =
  | 'idle'
  | 'recording'
  | 'paused'
  | 'permission-required'
  | 'gps-unavailable'
  | 'interrupted'
  | 'completed';

export interface SessionRouteMetadata {
  id: string;
  title: string;
  status: 'draft' | 'active' | 'paused' | 'completed';
  interrupted: boolean;
}

export interface RouteLineProperties {
  sessionId: string;
  sessionTitle: string;
  sessionStatus: 'draft' | 'active' | 'paused' | 'completed';
  interrupted: boolean;
  segmentIndex: number;
  pointCount: number;
  startedAt: number;
  endedAt: number;
  distanceMeters: number;
  gapBroken: boolean;
  isFocused: boolean;
}

export interface RoutePointProperties {
  sessionId: string;
  sessionTitle: string;
  sessionStatus: 'draft' | 'active' | 'paused' | 'completed';
  interrupted: boolean;
  timestamp: number;
  kind: 'start' | 'end' | 'single';
  isFocused: boolean;
}

export interface SessionRouteGeoJson {
  type: 'FeatureCollection';
  features: Array<
    | {
        type: 'Feature';
        geometry: {
          type: 'LineString';
          coordinates: [number, number][];
        };
        properties: RouteLineProperties;
      }
    | {
        type: 'Feature';
        geometry: {
          type: 'Point';
          coordinates: [number, number];
        };
        properties: RoutePointProperties;
      }
  >;
}

export interface RouteBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Break line segments if no sample arrived for >60s (prevents misleading chords across signal loss). */
export const ROUTE_GAP_TIME_THRESHOLD_MS = 60_000;

/** Break line segments if consecutive points jump >500m over a >15s interval (teleport/restart gap). */
export const ROUTE_GAP_DISTANCE_METERS = 500;
export const ROUTE_GAP_JUMP_TIME_MS = 15_000;

export function isFiniteCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function toFiniteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function buildGpsSampleId(
  sessionId: string,
  segmentIndex: number,
  timestamp: number,
  latitude: number,
  longitude: number,
): string {
  const latKey = latitude.toFixed(6);
  const lngKey = longitude.toFixed(6);
  return `${sessionId}:${segmentIndex}:${Math.trunc(timestamp)}:${latKey}:${lngKey}`;
}

export function createGpsSample(input: GpsSampleInput): GpsSample | null {
  if (!input.sessionId || !input.sessionId.trim()) return null;
  if (!isFiniteCoord(input.latitude, input.longitude)) return null;
  if (typeof input.timestamp !== 'number' || !Number.isFinite(input.timestamp)) {
    return null;
  }

  const segmentIndex =
    Number.isFinite(input.segmentIndex) && input.segmentIndex >= 0
      ? Math.trunc(input.segmentIndex)
      : 0;
  const timestamp = Math.trunc(input.timestamp);

  const sample: GpsSample = {
    id: buildGpsSampleId(
      input.sessionId,
      segmentIndex,
      timestamp,
      input.latitude,
      input.longitude,
    ),
    sessionId: input.sessionId,
    segmentIndex,
    latitude: input.latitude,
    longitude: input.longitude,
    timestamp,
    accuracyMeters: toFiniteOrNull(input.accuracyMeters),
    altitudeMeters: toFiniteOrNull(input.altitudeMeters),
    speedMps: toFiniteOrNull(input.speedMps),
    headingDegrees: toFiniteOrNull(input.headingDegrees),
    source: input.source,
  };

  if (typeof input.provider === 'string' && input.provider.trim().length > 0) {
    sample.provider = input.provider.trim();
  }
  if (
    typeof input.elapsedRealtimeNanos === 'number' &&
    Number.isFinite(input.elapsedRealtimeNanos)
  ) {
    sample.elapsedRealtimeNanos = Math.trunc(input.elapsedRealtimeNanos);
  }
  if (
    input.validationState === 'accepted' ||
    input.validationState === 'uncertain' ||
    input.validationState === 'rejected'
  ) {
    sample.validationState = input.validationState;
  }
  if (typeof input.rejectionReason === 'string' && input.rejectionReason.length > 0) {
    sample.rejectionReason = input.rejectionReason;
  }
  if (
    input.movementState === 'stationary' ||
    input.movementState === 'moving' ||
    input.movementState === 'uncertain'
  ) {
    sample.movementState = input.movementState;
  }
  const conf = toFiniteOrNull(input.motionConfidence);
  if (conf !== null) {
    sample.motionConfidence = Math.max(0, Math.min(1, conf));
  }
  if (
    input.sensorSupport === 'accel-gyro' ||
    input.sensorSupport === 'accel-only' ||
    input.sensorSupport === 'gps-only'
  ) {
    sample.sensorSupport = input.sensorSupport;
  }
  if (isFiniteCoord(input.smoothedLatitude, input.smoothedLongitude)) {
    sample.smoothedLatitude = input.smoothedLatitude;
    sample.smoothedLongitude = input.smoothedLongitude;
  }
  const distDelta = toFiniteOrNull(input.distanceDeltaMeters);
  if (distDelta !== null && distDelta >= 0) {
    sample.distanceDeltaMeters = distDelta;
  }
  const impSpeed = toFiniteOrNull(input.impliedSpeedMps);
  if (impSpeed !== null && impSpeed >= 0) {
    sample.impliedSpeedMps = impSpeed;
  }
  if (
    input.routeDecision === 'anchor-point' ||
    input.routeDecision === 'append-segment' ||
    input.routeDecision === 'new-segment-after-gap' ||
    input.routeDecision === 'suppressed-stationary' ||
    input.routeDecision === 'quarantined-pending' ||
    input.routeDecision === 'rejected-outlier'
  ) {
    sample.routeDecision = input.routeDecision;
  }

  return sample;
}

export function normalizeStoredGpsSample(raw: unknown): GpsSample | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<GpsSample>;
  const source: GpsSampleSource =
    candidate.source === 'native-fg-service'
      ? 'native-fg-service'
      : 'capacitor-watch';

  return createGpsSample({
    sessionId: typeof candidate.sessionId === 'string' ? candidate.sessionId : '',
    segmentIndex:
      typeof candidate.segmentIndex === 'number' ? candidate.segmentIndex : 0,
    latitude: candidate.latitude as number,
    longitude: candidate.longitude as number,
    timestamp: candidate.timestamp as number,
    accuracyMeters: candidate.accuracyMeters ?? null,
    altitudeMeters: candidate.altitudeMeters ?? null,
    speedMps: candidate.speedMps ?? null,
    headingDegrees: candidate.headingDegrees ?? null,
    source,
    provider: candidate.provider ?? null,
    elapsedRealtimeNanos: candidate.elapsedRealtimeNanos ?? null,
    validationState: candidate.validationState,
    rejectionReason: candidate.rejectionReason ?? null,
    movementState: candidate.movementState,
    motionConfidence: candidate.motionConfidence ?? null,
    sensorSupport: candidate.sensorSupport,
    smoothedLatitude: candidate.smoothedLatitude ?? null,
    smoothedLongitude: candidate.smoothedLongitude ?? null,
    distanceDeltaMeters: candidate.distanceDeltaMeters ?? null,
    impliedSpeedMps: candidate.impliedSpeedMps ?? null,
    routeDecision: candidate.routeDecision,
  });
}

/**
 * Great-circle Haversine distance in meters between two WGS84 points.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const earthRadiusMeters = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return earthRadiusMeters * c;
}

export function getTrustedSampleCoords(sample: GpsSample): [number, number] {
  if (isFiniteCoord(sample.smoothedLatitude, sample.smoothedLongitude)) {
    return [
      sample.smoothedLongitude as number,
      sample.smoothedLatitude as number,
    ];
  }
  return [sample.longitude, sample.latitude];
}

export interface ContiguousSampleSegment {
  segmentIndex: number;
  samples: GpsSample[];
  distanceMeters: number;
  gapBroken: boolean;
}

function isSampleTrustedForRoute(sample: GpsSample): boolean {
  if (
    sample.validationState === 'rejected' ||
    sample.validationState === 'uncertain'
  ) {
    return false;
  }
  return true;
}

/**
 * Removes obvious legacy coarse/boomerang spikes in stored raw samples that predate
 * precision metadata, without modifying persisted IndexedDB records.
 */
function filterLegacyOutliers(sorted: GpsSample[]): GpsSample[] {
  if (sorted.length <= 2) return sorted;

  const qualityFiltered = sorted.filter((sample, idx) => {
    if (sample.validationState !== undefined) return true;
    if (
      sample.accuracyMeters !== null &&
      sample.accuracyMeters > 45 &&
      idx > 0
    ) {
      return false;
    }
    return true;
  });

  if (qualityFiltered.length <= 2) return qualityFiltered;

  const cleaned: GpsSample[] = [qualityFiltered[0]];
  for (let i = 1; i < qualityFiltered.length; i++) {
    const prev = cleaned[cleaned.length - 1];
    const curr = qualityFiltered[i];
    const next = i + 1 < qualityFiltered.length ? qualityFiltered[i + 1] : null;

    if (
      curr.validationState === undefined &&
      next &&
      curr.segmentIndex === prev.segmentIndex &&
      next.segmentIndex === curr.segmentIndex
    ) {
      const [pLng, pLat] = getTrustedSampleCoords(prev);
      const [cLng, cLat] = getTrustedSampleCoords(curr);
      const [nLng, nLat] = getTrustedSampleCoords(next);
      const distOut = haversineDistanceMeters(pLat, pLng, cLat, cLng);
      const distBack = haversineDistanceMeters(cLat, cLng, nLat, nLng);
      const distSpan = haversineDistanceMeters(pLat, pLng, nLat, nLng);
      const dtTotal = next.timestamp - prev.timestamp;
      if (
        distOut > 40 &&
        distBack > 40 &&
        distSpan < 20 &&
        dtTotal > 0 &&
        dtTotal <= 20_000
      ) {
        continue;
      }
    }
    cleaned.push(curr);
  }
  return cleaned;
}

/**
 * Splits a session's recorded GPS samples into contiguous, honest segments.
 * Excludes samples marked rejected/uncertain (or legacy coarse boomerang outliers)
 * while leaving raw persisted records untouched. Breaks segments whenever:
 *  - `segmentIndex` changes (pause/resume/interruption boundary)
 *  - time gap exceeds ROUTE_GAP_TIME_THRESHOLD_MS
 *  - distance jumps > ROUTE_GAP_DISTANCE_METERS across > ROUTE_GAP_JUMP_TIME_MS
 */
export function splitSamplesIntoContiguousSegments(
  samples: readonly GpsSample[],
): ContiguousSampleSegment[] {
  if (samples.length === 0) return [];

  // Deduplicate by sample ID, filter untrusted points, and sort chronologically
  const byId = new Map<string, GpsSample>();
  for (const sample of samples) {
    if (!isSampleTrustedForRoute(sample)) continue;
    byId.set(sample.id, sample);
  }
  if (byId.size === 0) return [];

  const sortedRaw = Array.from(byId.values()).sort((a, b) => {
    if (a.segmentIndex !== b.segmentIndex) {
      return a.segmentIndex - b.segmentIndex;
    }
    return a.timestamp - b.timestamp;
  });
  const sorted = filterLegacyOutliers(sortedRaw);
  if (sorted.length === 0) return [];

  const segments: ContiguousSampleSegment[] = [];
  let current: ContiguousSampleSegment = {
    segmentIndex: sorted[0].segmentIndex,
    samples: [sorted[0]],
    distanceMeters: 0,
    gapBroken: false,
  };

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const next = sorted[i];
    const dt = next.timestamp - prev.timestamp;
    const [pLng, pLat] = getTrustedSampleCoords(prev);
    const [nLng, nLat] = getTrustedSampleCoords(next);
    const dist = haversineDistanceMeters(pLat, pLng, nLat, nLng);

    const isSegmentBoundary = next.segmentIndex !== prev.segmentIndex;
    const isTimeGap = dt > ROUTE_GAP_TIME_THRESHOLD_MS;
    const isJumpGap =
      dt > ROUTE_GAP_JUMP_TIME_MS && dist > ROUTE_GAP_DISTANCE_METERS;

    if (isSegmentBoundary || isTimeGap || isJumpGap) {
      segments.push(current);
      current = {
        segmentIndex: next.segmentIndex,
        samples: [next],
        distanceMeters: 0,
        gapBroken: isTimeGap || isJumpGap,
      };
    } else {
      current.samples.push(next);
      current.distanceMeters += dist;
    }
  }

  segments.push(current);
  return segments;
}

export function computeRouteDistanceMeters(
  samples: readonly GpsSample[],
): number {
  const segments = splitSamplesIntoContiguousSegments(samples);
  let total = 0;
  for (const segment of segments) {
    total += segment.distanceMeters;
  }
  return total;
}

export function computeRouteBounds(
  samples: readonly GpsSample[],
): RouteBounds | null {
  const trusted = samples.filter(isSampleTrustedForRoute);
  const sourceList = trusted.length > 0 ? trusted : samples;
  if (sourceList.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;

  for (const sample of sourceList) {
    const [lng, lat] = getTrustedSampleCoords(sample);
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }

  if (
    !Number.isFinite(west) ||
    !Number.isFinite(south) ||
    !Number.isFinite(east) ||
    !Number.isFinite(north)
  ) {
    return null;
  }

  return { west, south, east, north };
}

export function buildSessionRouteGeoJson(
  samplesBySession: Readonly<Record<string, readonly GpsSample[]>>,
  sessionsMeta: readonly SessionRouteMetadata[],
  focusedSessionId: string | null = null,
): SessionRouteGeoJson {
  const features: SessionRouteGeoJson['features'] = [];
  const metaMap = new Map(sessionsMeta.map((m) => [m.id, m]));

  for (const [sessionId, samples] of Object.entries(samplesBySession)) {
    if (!samples || samples.length === 0) continue;
    const meta = metaMap.get(sessionId);
    if (!meta) continue;

    const isFocused = focusedSessionId === sessionId;
    const segments = splitSamplesIntoContiguousSegments(samples);
    if (segments.length === 0) continue;

    for (const segment of segments) {
      const first = segment.samples[0];
      const last = segment.samples[segment.samples.length - 1];

      if (segment.samples.length >= 2) {
        features.push({
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: segment.samples.map(getTrustedSampleCoords),
          },
          properties: {
            sessionId: meta.id,
            sessionTitle: meta.title,
            sessionStatus: meta.status,
            interrupted: meta.interrupted || segment.gapBroken,
            segmentIndex: segment.segmentIndex,
            pointCount: segment.samples.length,
            startedAt: first.timestamp,
            endedAt: last.timestamp,
            distanceMeters: segment.distanceMeters,
            gapBroken: segment.gapBroken,
            isFocused,
          },
        });
      }

      if (segment.samples.length === 1) {
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: getTrustedSampleCoords(first),
          },
          properties: {
            sessionId: meta.id,
            sessionTitle: meta.title,
            sessionStatus: meta.status,
            interrupted: meta.interrupted || segment.gapBroken,
            timestamp: first.timestamp,
            kind: 'single',
            isFocused,
          },
        });
      }
    }

    // Mark true overall start & end points from trusted route samples when ≥2 accepted points exist
    const trustedAll = segments.flatMap((seg) => seg.samples);
    if (trustedAll.length >= 2) {
      const overallStart = trustedAll[0];
      const overallEnd = trustedAll[trustedAll.length - 1];
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: getTrustedSampleCoords(overallStart),
        },
        properties: {
          sessionId: meta.id,
          sessionTitle: meta.title,
          sessionStatus: meta.status,
          interrupted: meta.interrupted,
          timestamp: overallStart.timestamp,
          kind: 'start',
          isFocused,
        },
      });
      features.push({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: getTrustedSampleCoords(overallEnd),
        },
        properties: {
          sessionId: meta.id,
          sessionTitle: meta.title,
          sessionStatus: meta.status,
          interrupted: meta.interrupted,
          timestamp: overallEnd.timestamp,
          kind: 'end',
          isFocused,
        },
      });
    }
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

export function formatDistanceMeters(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

export function getRecordingStatusLabel(status: SessionRecordingStatus): string {
  switch (status) {
    case 'idle':
      return 'Not started';
    case 'recording':
      return 'Recording';
    case 'paused':
      return 'Paused';
    case 'permission-required':
      return 'Location permission required';
    case 'gps-unavailable':
      return 'GPS unavailable';
    case 'interrupted':
      return 'Interrupted recording';
    case 'completed':
      return 'Completed session';
  }
}
