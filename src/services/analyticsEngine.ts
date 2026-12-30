import {
  buildFieldPinsGeoJson,
  isValidPinCoordinates,
  type FieldPinGeoJson,
  type FieldPinRecord,
  type PotentialUsersObservation,
} from './fieldPins';
import {
  buildSessionRouteGeoJson,
  computeRouteBounds,
  computeRouteDistanceMeters,
  formatDistanceMeters,
  splitSamplesIntoContiguousSegments,
  type GpsSample,
  type RouteBounds,
  type SessionRecordingStatus,
  type SessionRouteGeoJson,
} from './gpsRecording';
import {
  aggregateHouseClusters,
  buildHouseClustersGeoJson,
  DEFAULT_GROUPING_RADIUS_METERS,
  MAX_GROUPING_GPS_ACCURACY_METERS,
  type HouseClusterAggregationResult,
  type HouseClusterGeoJson,
} from './houseClusters';
import {
  buildNetworkStrengthGeoJson,
  type NetworkMeasurementRecord,
  type NetworkStrengthGeoJson,
} from './networkMonitoring';
import {
  computeSessionDurationMs,
  formatSessionDateTimeLabel,
  formatSessionTimeOnly,
  getSessionDateGroupMeta,
  type SessionRecord,
} from './sessionLifecycle';

export type AnalyticsTimeRange = 'all-time' | 'today' | 'yesterday' | '7-days';

export interface AnalyticsFilter {
  timeRange: AnalyticsTimeRange;
  sessionId: string | 'all';
}

export interface AnalyticsTrendBucket {
  id: string;
  label: string;
  rangeLabel: string;
  distanceMeters: number;
  pinCount: number;
  networkCount: number;
  recordCount: number;
  activityScore: number;
  heightPct: number;
  hasData: boolean;
}

export interface NetworkTierDistribution {
  strong: number;
  moderate: number;
  weak: number;
  loss: number;
  unmeasured: number;
}

export interface AnalyticsSessionBreakdown {
  session: SessionRecord;
  durationMs: number;
  distanceMeters: number;
  gpsSampleCount: number;
  routeSegmentCount: number;
  pinCount: number;
  waypointCount: number;
  observationCount: number;
  quickCaptureCount: number;
  photoCount: number;
  contactCount: number;
  puObservationCount: number;
  estimatedPuTotalUnverified: number;
  areasVisitedCount: number;
  networkSampleCount: number;
  locatedNetworkCount: number;
  networkTierCounts: NetworkTierDistribution;
  lastActivityAt: number | null;
  routeBounds: RouteBounds | null;
}

export interface VisitedAreaCellFeature {
  type: 'Feature';
  geometry: {
    type: 'Polygon';
    coordinates: [[number, number][]];
  };
  properties: {
    cellId: string;
    sampleCount: number;
    pinCount: number;
    intensity: number;
  };
}

export interface VisitedAreaCellGeoJson {
  type: 'FeatureCollection';
  features: VisitedAreaCellFeature[];
}

export interface AnalyticsComputationInput {
  sessions: readonly SessionRecord[];
  samplesBySession: Readonly<Record<string, readonly GpsSample[]>>;
  pins: readonly FieldPinRecord[];
  puObservations?: readonly PotentialUsersObservation[];
  networkMeasurements: readonly NetworkMeasurementRecord[];
  recordingStatusBySession?: Readonly<Record<string, SessionRecordingStatus>>;
  groupingRadiusMeters?: number;
  maxAccuracyMeters?: number;
  filter?: Partial<AnalyticsFilter>;
  nowMs?: number;
}

export interface AnalyticsComputationResult {
  filter: AnalyticsFilter;
  matchingSessions: readonly SessionRecord[];
  completedSessionsCount: number;
  activeOrPausedSessionsCount: number;
  totalDistanceMeters: number;
  totalFieldTimeMs: number;
  areasVisitedCount: number;
  totalGpsSampleCount: number;
  totalRouteSegmentCount: number;
  totalPinsCount: number;
  totalPuObservationCount: number;
  estimatedPuTotalUnverified: number;
  houseClustersResult: HouseClusterAggregationResult;
  totalNetworkCount: number;
  networkTierCounts: NetworkTierDistribution;
  lastActivityAt: number | null;
  trendBuckets: readonly AnalyticsTrendBucket[];
  sessionBreakdowns: readonly AnalyticsSessionBreakdown[];
  filteredPins: readonly FieldPinRecord[];
  filteredRoutesGeoJson: SessionRouteGeoJson;
  filteredPinsGeoJson: FieldPinGeoJson;
  filteredNetworkGeoJson: NetworkStrengthGeoJson;
  filteredHouseClustersGeoJson: HouseClusterGeoJson;
  coverageCellsGeoJson: VisitedAreaCellGeoJson;
  areaCoveredBounds: RouteBounds | null;
}

export const ANALYTICS_TIME_RANGE_OPTIONS: readonly {
  id: AnalyticsTimeRange;
  label: string;
}[] = [
  { id: 'all-time', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: '7-days', label: '7 Days' },
];

// ~200m latitude step in WGS84 (1 deg lat ≈ 111,132 m -> 0.0018 deg ≈ 200 m)
const AREA_CELL_LAT_STEP = 0.0018;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

interface CellAccumulator {
  latIdx: number;
  lngIdx: number;
  west: number;
  south: number;
  east: number;
  north: number;
  sampleCount: number;
  pinCount: number;
}

function getLocalDayStart(timestamp: number): number {
  const d = new Date(timestamp);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function resolveTimeRangeWindow(
  timeRange: AnalyticsTimeRange,
  nowMs: number,
): { startMs: number; endMs: number } {
  const todayStart = getLocalDayStart(nowMs);
  switch (timeRange) {
    case 'today':
      return { startMs: todayStart, endMs: todayStart + ONE_DAY_MS };
    case 'yesterday':
      return { startMs: todayStart - ONE_DAY_MS, endMs: todayStart };
    case '7-days':
      return {
        startMs: todayStart - 6 * ONE_DAY_MS,
        endMs: todayStart + ONE_DAY_MS,
      };
    case 'all-time':
    default:
      return { startMs: -Infinity, endMs: Infinity };
  }
}

function isTimestampInWindow(
  ts: number | null | undefined,
  startMs: number,
  endMs: number,
): boolean {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return false;
  return ts >= startMs && ts < endMs;
}

function accumulateSpatialCell(
  cells: Map<string, CellAccumulator>,
  latitude: number,
  longitude: number,
  kind: 'sample' | 'pin',
): void {
  if (!isValidPinCoordinates(latitude, longitude)) return;
  const latIdx = Math.floor(latitude / AREA_CELL_LAT_STEP);
  const south = latIdx * AREA_CELL_LAT_STEP;
  const north = (latIdx + 1) * AREA_CELL_LAT_STEP;
  const bandCenterLat = (south + north) / 2;
  const cosLat = Math.max(0.25, Math.cos((bandCenterLat * Math.PI) / 180));
  const lngStep = AREA_CELL_LAT_STEP / cosLat;
  const lngIdx = Math.floor(longitude / lngStep);
  const cellId = `${latIdx}:${lngIdx}`;

  let existing = cells.get(cellId);
  if (!existing) {
    existing = {
      latIdx,
      lngIdx,
      west: lngIdx * lngStep,
      south,
      east: (lngIdx + 1) * lngStep,
      north,
      sampleCount: 0,
      pinCount: 0,
    };
    cells.set(cellId, existing);
  }
  if (kind === 'sample') {
    existing.sampleCount += 1;
  } else {
    existing.pinCount += 1;
  }
}

function buildCoverageCellsGeoJson(
  cells: ReadonlyMap<string, CellAccumulator>,
): VisitedAreaCellGeoJson {
  const features: VisitedAreaCellFeature[] = [];
  for (const [cellId, cell] of cells.entries()) {
    const intensity = cell.sampleCount + cell.pinCount * 2;
    features.push({
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [cell.west, cell.south],
            [cell.east, cell.south],
            [cell.east, cell.north],
            [cell.west, cell.north],
            [cell.west, cell.south],
          ],
        ],
      },
      properties: {
        cellId,
        sampleCount: cell.sampleCount,
        pinCount: cell.pinCount,
        intensity,
      },
    });
  }
  return {
    type: 'FeatureCollection',
    features,
  };
}

function expandBoundsWithPoint(
  current: RouteBounds | null,
  lng: number,
  lat: number,
): RouteBounds {
  if (!current) {
    return { west: lng, south: lat, east: lng, north: lat };
  }
  return {
    west: Math.min(current.west, lng),
    south: Math.min(current.south, lat),
    east: Math.max(current.east, lng),
    north: Math.max(current.north, lat),
  };
}

function emptyNetworkTierCounts(): NetworkTierDistribution {
  return { strong: 0, moderate: 0, weak: 0, loss: 0, unmeasured: 0 };
}

function countNetworkTiers(
  records: readonly NetworkMeasurementRecord[],
): NetworkTierDistribution {
  const counts = emptyNetworkTierCounts();
  for (const record of records) {
    counts[record.signalTier] += 1;
  }
  return counts;
}

function formatHourRangeLabel(startHour: number, endHour: number): string {
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return `${pad(startHour)}–${pad(endHour)}`;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function buildTrendBuckets(params: {
  timeRange: AnalyticsTimeRange;
  nowMs: number;
  samples: readonly GpsSample[];
  pins: readonly FieldPinRecord[];
  networkMeasurements: readonly NetworkMeasurementRecord[];
}): AnalyticsTrendBucket[] {
  const { timeRange, nowMs, samples, pins, networkMeasurements } = params;

  interface BucketDef {
    id: string;
    label: string;
    rangeLabel: string;
    startMs: number;
    endMs: number;
  }

  const bucketDefs: BucketDef[] = [];
  const todayStart = getLocalDayStart(nowMs);

  if (timeRange === 'today' || timeRange === 'yesterday') {
    const baseDayStart =
      timeRange === 'today' ? todayStart : todayStart - ONE_DAY_MS;
    const twoHourMs = 2 * 60 * 60 * 1000;
    for (let i = 0; i < 12; i += 1) {
      const startHour = i * 2;
      const endHour = (i + 1) * 2;
      bucketDefs.push({
        id: `hr-${startHour}`,
        label: String(startHour).padStart(2, '0'),
        rangeLabel: formatHourRangeLabel(startHour, endHour),
        startMs: baseDayStart + i * twoHourMs,
        endMs: baseDayStart + (i + 1) * twoHourMs,
      });
    }
  } else if (timeRange === '7-days') {
    for (let offset = 6; offset >= 0; offset -= 1) {
      const dayStart = todayStart - offset * ONE_DAY_MS;
      const d = new Date(dayStart);
      const dayLabel =
        offset === 0 ? 'Today' : (WEEKDAY_SHORT[d.getDay()] ?? 'Day');
      const fullLabel = `${d.getDate()} ${MONTH_SHORT[d.getMonth()] ?? ''}`;
      bucketDefs.push({
        id: `day-${dayStart}`,
        label: dayLabel,
        rangeLabel: offset === 0 ? `Today (${fullLabel})` : `${dayLabel}, ${fullLabel}`,
        startMs: dayStart,
        endMs: dayStart + ONE_DAY_MS,
      });
    }
  } else {
    // 'all-time': derive chronological span purely from real data timestamps
    const allTimestamps: number[] = [];
    for (const s of samples) allTimestamps.push(s.timestamp);
    for (const p of pins) allTimestamps.push(p.createdAt);
    for (const n of networkMeasurements) allTimestamps.push(n.timestamp);

    if (allTimestamps.length === 0) {
      // Honest 7 empty day slots when no data exists
      for (let offset = 6; offset >= 0; offset -= 1) {
        const dayStart = todayStart - offset * ONE_DAY_MS;
        const d = new Date(dayStart);
        const label =
          offset === 0 ? 'Today' : (WEEKDAY_SHORT[d.getDay()] ?? 'Day');
        bucketDefs.push({
          id: `empty-${dayStart}`,
          label,
          rangeLabel: `${d.getDate()} ${MONTH_SHORT[d.getMonth()] ?? ''}`,
          startMs: dayStart,
          endMs: dayStart + ONE_DAY_MS,
        });
      }
    } else {
      let minTs = Infinity;
      let maxTs = -Infinity;
      for (const ts of allTimestamps) {
        if (ts < minTs) minTs = ts;
        if (ts > maxTs) maxTs = ts;
      }

      const minDay = getLocalDayStart(minTs);
      const maxDay = getLocalDayStart(maxTs);
      const spanDays = Math.max(1, Math.round((maxDay - minDay) / ONE_DAY_MS) + 1);

      if (spanDays === 1) {
        // All activity happened on one local day -> show 12 two-hour buckets of that day
        const twoHourMs = 2 * 60 * 60 * 1000;
        for (let i = 0; i < 12; i += 1) {
          const startHour = i * 2;
          const endHour = (i + 1) * 2;
          bucketDefs.push({
            id: `all-hr-${startHour}`,
            label: String(startHour).padStart(2, '0'),
            rangeLabel: formatHourRangeLabel(startHour, endHour),
            startMs: minDay + i * twoHourMs,
            endMs: minDay + (i + 1) * twoHourMs,
          });
        }
      } else if (spanDays <= 12) {
        for (let dIdx = 0; dIdx < spanDays; dIdx += 1) {
          const dayStart = minDay + dIdx * ONE_DAY_MS;
          const d = new Date(dayStart);
          const shortDate = `${d.getDate()} ${MONTH_SHORT[d.getMonth()] ?? ''}`;
          bucketDefs.push({
            id: `all-day-${dayStart}`,
            label: `${d.getDate()}`,
            rangeLabel: shortDate,
            startMs: dayStart,
            endMs: dayStart + ONE_DAY_MS,
          });
        }
      } else {
        // Partition across 10 even chronological buckets covering [minDay, maxDay + 1d)
        const bucketCount = 10;
        const totalSpanMs = maxDay + ONE_DAY_MS - minDay;
        const stepMs = Math.ceil(totalSpanMs / bucketCount);
        for (let i = 0; i < bucketCount; i += 1) {
          const startMs = minDay + i * stepMs;
          const endMs = startMs + stepMs;
          const dStart = new Date(startMs);
          const dEnd = new Date(endMs - 1);
          const startLabel = `${dStart.getDate()} ${MONTH_SHORT[dStart.getMonth()] ?? ''}`;
          const endLabel = `${dEnd.getDate()} ${MONTH_SHORT[dEnd.getMonth()] ?? ''}`;
          bucketDefs.push({
            id: `all-span-${i}`,
            label: `${dStart.getDate()}/${dStart.getMonth() + 1}`,
            rangeLabel: startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`,
            startMs,
            endMs,
          });
        }
      }
    }
  }

  // Group samples by session inside each bucket so route distance never double-counts gaps
  const rawBuckets = bucketDefs.map((def) => {
    const samplesBySessInBucket = new Map<string, GpsSample[]>();
    for (const sample of samples) {
      if (sample.timestamp >= def.startMs && sample.timestamp < def.endMs) {
        const list = samplesBySessInBucket.get(sample.sessionId);
        if (list) {
          list.push(sample);
        } else {
          samplesBySessInBucket.set(sample.sessionId, [sample]);
        }
      }
    }

    let distanceMeters = 0;
    let sampleCount = 0;
    for (const sessSamples of samplesBySessInBucket.values()) {
      sampleCount += sessSamples.length;
      distanceMeters += computeRouteDistanceMeters(sessSamples);
    }

    let pinCount = 0;
    for (const pin of pins) {
      if (pin.createdAt >= def.startMs && pin.createdAt < def.endMs) {
        pinCount += 1;
      }
    }

    let networkCount = 0;
    for (const m of networkMeasurements) {
      if (m.timestamp >= def.startMs && m.timestamp < def.endMs) {
        networkCount += 1;
      }
    }

    const recordCount = sampleCount + pinCount + networkCount;
    const hasData = distanceMeters > 0 || recordCount > 0;
    // Activity score scales smoothly for movement + captures without inventing activity when 0
    const activityScore = hasData
      ? distanceMeters / 50 + pinCount * 4 + networkCount * 0.5 + (sampleCount > 0 ? 1 : 0)
      : 0;

    return {
      ...def,
      distanceMeters,
      pinCount,
      networkCount,
      recordCount,
      activityScore,
      hasData,
    };
  });

  let maxScore = 0;
  for (const b of rawBuckets) {
    if (b.activityScore > maxScore) maxScore = b.activityScore;
  }

  return rawBuckets.map((b) => ({
    id: b.id,
    label: b.label,
    rangeLabel: b.rangeLabel,
    distanceMeters: b.distanceMeters,
    pinCount: b.pinCount,
    networkCount: b.networkCount,
    recordCount: b.recordCount,
    activityScore: b.activityScore,
    heightPct:
      maxScore > 0 && b.activityScore > 0
        ? Math.max(12, Math.round((b.activityScore / maxScore) * 100))
        : 0,
    hasData: b.hasData,
  }));
}

export function formatAnalyticsDistance(meters: number): string {
  return formatDistanceMeters(meters);
}

export function formatLastActivityLabel(
  timestamp: number | null,
  nowMs: number = Date.now(),
): string {
  if (timestamp === null || !Number.isFinite(timestamp)) return 'None yet';
  const meta = getSessionDateGroupMeta(timestamp, nowMs);
  if (meta.label === 'Today' || meta.label === 'Yesterday') {
    return `${meta.label} · ${formatSessionTimeOnly(timestamp)}`;
  }
  return formatSessionDateTimeLabel(timestamp);
}

export function computeFieldAnalytics(
  input: AnalyticsComputationInput,
): AnalyticsComputationResult {
  const nowMs = input.nowMs ?? Date.now();
  const timeRange: AnalyticsTimeRange = input.filter?.timeRange ?? 'all-time';
  const sessionFilterId = input.filter?.sessionId ?? 'all';
  const { startMs, endMs } = resolveTimeRangeWindow(timeRange, nowMs);
  const isAllTime = timeRange === 'all-time';

  // Deduplicate P.U. observations either from dedicated store or derived from pins
  const rawPuObservations: PotentialUsersObservation[] = [];
  const seenPuIds = new Set<string>();
  if (input.puObservations) {
    for (const obs of input.puObservations) {
      if (!seenPuIds.has(obs.id)) {
        seenPuIds.add(obs.id);
        rawPuObservations.push(obs);
      }
    }
  }
  for (const pin of input.pins) {
    if (pin.puObservation && !seenPuIds.has(pin.puObservation.id)) {
      seenPuIds.add(pin.puObservation.id);
      rawPuObservations.push(pin.puObservation);
    }
  }

  // Filter GPS samples
  const filteredSamplesBySession: Record<string, GpsSample[]> = {};
  const allFilteredSamples: GpsSample[] = [];
  for (const [sessId, samples] of Object.entries(input.samplesBySession)) {
    if (sessionFilterId !== 'all' && sessId !== sessionFilterId) continue;
    const matching = isAllTime
      ? [...samples]
      : samples.filter((s) => isTimestampInWindow(s.timestamp, startMs, endMs));
    if (matching.length > 0) {
      matching.sort((a, b) => a.timestamp - b.timestamp);
      filteredSamplesBySession[sessId] = matching;
      allFilteredSamples.push(...matching);
    }
  }

  // Filter field pins (preserve unlinked pins when sessionFilterId === 'all')
  const filteredPins = input.pins.filter((pin) => {
    if (sessionFilterId !== 'all' && pin.sessionId !== sessionFilterId) {
      return false;
    }
    return isAllTime || isTimestampInWindow(pin.createdAt, startMs, endMs);
  });

  // Filter P.U. observations cleanly
  const filteredPuObservations = rawPuObservations.filter((obs) => {
    if (sessionFilterId !== 'all' && obs.sessionId !== sessionFilterId) {
      return false;
    }
    return isAllTime || isTimestampInWindow(obs.recordedAt, startMs, endMs);
  });

  // Filter Network measurements
  const filteredNetworkMeasurements = input.networkMeasurements.filter((m) => {
    if (sessionFilterId !== 'all' && m.sessionId !== sessionFilterId) {
      return false;
    }
    return isAllTime || isTimestampInWindow(m.timestamp, startMs, endMs);
  });

  // Match sessions accurately
  const matchingSessions = input.sessions.filter((session) => {
    if (sessionFilterId !== 'all' && session.id !== sessionFilterId) {
      return false;
    }
    if (isAllTime) return true;
    const hasSessionTimestampInWindow =
      isTimestampInWindow(session.completedAt, startMs, endMs) ||
      isTimestampInWindow(session.lastActiveAt, startMs, endMs) ||
      isTimestampInWindow(session.startedAt, startMs, endMs) ||
      isTimestampInWindow(session.createdAt, startMs, endMs);
    if (hasSessionTimestampInWindow) return true;

    const hasSampleInWindow =
      (filteredSamplesBySession[session.id]?.length ?? 0) > 0;
    const hasPinInWindow = filteredPins.some((p) => p.sessionId === session.id);
    const hasNetworkInWindow = filteredNetworkMeasurements.some(
      (n) => n.sessionId === session.id,
    );
    return hasSampleInWindow || hasPinInWindow || hasNetworkInWindow;
  });

  // House Clusters aggregation over filtered P.U. observations
  const houseClustersResult = aggregateHouseClusters(filteredPuObservations, {
    groupingRadiusMeters:
      input.groupingRadiusMeters ?? DEFAULT_GROUPING_RADIUS_METERS,
    maxAccuracyMeters:
      input.maxAccuracyMeters ?? MAX_GROUPING_GPS_ACCURACY_METERS,
  });

  // Global spatial cells for coverage & Areas Covered count
  const globalCells = new Map<string, CellAccumulator>();
  for (const sample of allFilteredSamples) {
    accumulateSpatialCell(globalCells, sample.latitude, sample.longitude, 'sample');
  }
  for (const pin of filteredPins) {
    accumulateSpatialCell(globalCells, pin.latitude, pin.longitude, 'pin');
  }

  // Per-session breakdowns
  let totalDistanceMeters = 0;
  let totalFieldTimeMs = 0;
  let totalRouteSegmentCount = 0;
  let completedSessionsCount = 0;
  let activeOrPausedSessionsCount = 0;

  const sessionBreakdowns: AnalyticsSessionBreakdown[] = matchingSessions
    .map((session) => {
      const sessSamples = filteredSamplesBySession[session.id] ?? [];
      const segments = splitSamplesIntoContiguousSegments(sessSamples);
      const distanceMeters = segments.reduce(
        (sum, seg) => sum + seg.distanceMeters,
        0,
      );
      const routeSegmentCount = segments.length;

      // Duration: exact active duration when session falls cleanly in window, or bounded active window span
      let durationMs = computeSessionDurationMs(session, nowMs);
      if (!isAllTime) {
        const primaryStart = session.startedAt ?? session.createdAt;
        if (primaryStart < startMs && sessSamples.length > 0) {
          const spanMs = Math.max(
            0,
            sessSamples[sessSamples.length - 1].timestamp -
              sessSamples[0].timestamp,
          );
          durationMs = Math.min(durationMs, spanMs);
        }
      }

      const sessPins = filteredPins.filter((p) => p.sessionId === session.id);
      const sessPuObs = filteredPuObservations.filter(
        (o) => o.sessionId === session.id,
      );
      const sessNetwork = filteredNetworkMeasurements.filter(
        (n) => n.sessionId === session.id,
      );

      const sessCells = new Map<string, CellAccumulator>();
      for (const s of sessSamples) {
        accumulateSpatialCell(sessCells, s.latitude, s.longitude, 'sample');
      }
      for (const p of sessPins) {
        accumulateSpatialCell(sessCells, p.latitude, p.longitude, 'pin');
      }

      let waypointCount = 0;
      let observationCount = 0;
      let quickCaptureCount = 0;
      let photoCount = 0;
      let contactCount = 0;
      for (const p of sessPins) {
        if (p.kind === 'waypoint') waypointCount += 1;
        else if (p.kind === 'observation') observationCount += 1;
        else if (p.kind === 'quick-capture') quickCaptureCount += 1;
        if (p.photo) photoCount += 1;
        if (p.contact) contactCount += 1;
      }

      let estimatedPuTotalUnverified = 0;
      for (const obs of sessPuObs) {
        estimatedPuTotalUnverified += obs.estimatedCount;
      }

      const locatedNetworkCount = sessNetwork.filter(
        (n) =>
          n.locationStatus === 'attached' &&
          n.latitude !== null &&
          n.longitude !== null,
      ).length;

      let lastActivityAt: number | null =
        session.lastRecordedAt ??
        session.completedAt ??
        session.lastActiveAt ??
        session.startedAt ??
        session.createdAt;

      for (const s of sessSamples) {
        if (lastActivityAt === null || s.timestamp > lastActivityAt) {
          lastActivityAt = s.timestamp;
        }
      }
      for (const p of sessPins) {
        if (lastActivityAt === null || p.createdAt > lastActivityAt) {
          lastActivityAt = p.createdAt;
        }
      }
      for (const n of sessNetwork) {
        if (lastActivityAt === null || n.timestamp > lastActivityAt) {
          lastActivityAt = n.timestamp;
        }
      }

      totalDistanceMeters += distanceMeters;
      totalFieldTimeMs += durationMs;
      totalRouteSegmentCount += routeSegmentCount;
      if (session.status === 'completed') {
        completedSessionsCount += 1;
      } else if (session.status === 'active' || session.status === 'paused') {
        activeOrPausedSessionsCount += 1;
      }

      return {
        session,
        durationMs,
        distanceMeters,
        gpsSampleCount: sessSamples.length,
        routeSegmentCount,
        pinCount: sessPins.length,
        waypointCount,
        observationCount,
        quickCaptureCount,
        photoCount,
        contactCount,
        puObservationCount: sessPuObs.length,
        estimatedPuTotalUnverified,
        areasVisitedCount: sessCells.size,
        networkSampleCount: sessNetwork.length,
        locatedNetworkCount,
        networkTierCounts: countNetworkTiers(sessNetwork),
        lastActivityAt,
        routeBounds: computeRouteBounds(sessSamples),
      };
    })
    .sort((a, b) => (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0));

  const orderedMatchingSessions = sessionBreakdowns.map((b) => b.session);

  // Latest genuine activity timestamp across all filtered records
  let lastActivityAt: number | null = null;
  const considerTs = (ts: number | null | undefined) => {
    if (typeof ts !== 'number' || !Number.isFinite(ts)) return;
    if (lastActivityAt === null || ts > lastActivityAt) {
      lastActivityAt = ts;
    }
  };
  for (const b of sessionBreakdowns) considerTs(b.lastActivityAt);
  for (const s of allFilteredSamples) considerTs(s.timestamp);
  for (const p of filteredPins) considerTs(p.createdAt);
  for (const n of filteredNetworkMeasurements) considerTs(n.timestamp);

  // GeoJSONs strictly built from real filtered records
  const routeMeta = orderedMatchingSessions.map((session) => ({
    id: session.id,
    title: session.title,
    status: session.status,
    interrupted:
      session.interrupted ||
      input.recordingStatusBySession?.[session.id] === 'interrupted',
  }));
  const filteredRoutesGeoJson = buildSessionRouteGeoJson(
    filteredSamplesBySession,
    routeMeta,
    sessionFilterId !== 'all' ? sessionFilterId : null,
  );
  const filteredPinsGeoJson = buildFieldPinsGeoJson(filteredPins, null);
  const filteredNetworkGeoJson = buildNetworkStrengthGeoJson(
    filteredNetworkMeasurements,
    sessionFilterId !== 'all' ? sessionFilterId : null,
  );
  const filteredHouseClustersGeoJson = buildHouseClustersGeoJson(
    houseClustersResult,
    null,
  );
  const coverageCellsGeoJson = buildCoverageCellsGeoJson(globalCells);

  // Unified geographic bounds across all recorded coordinates
  let areaCoveredBounds: RouteBounds | null = null;
  for (const s of allFilteredSamples) {
    areaCoveredBounds = expandBoundsWithPoint(
      areaCoveredBounds,
      s.longitude,
      s.latitude,
    );
  }
  for (const p of filteredPins) {
    if (isValidPinCoordinates(p.latitude, p.longitude)) {
      areaCoveredBounds = expandBoundsWithPoint(
        areaCoveredBounds,
        p.longitude,
        p.latitude,
      );
    }
  }
  for (const m of filteredNetworkMeasurements) {
    if (
      m.locationStatus === 'attached' &&
      m.latitude !== null &&
      m.longitude !== null
    ) {
      areaCoveredBounds = expandBoundsWithPoint(
        areaCoveredBounds,
        m.longitude,
        m.latitude,
      );
    }
  }

  let estimatedPuTotalUnverified = 0;
  for (const obs of filteredPuObservations) {
    estimatedPuTotalUnverified += obs.estimatedCount;
  }

  const trendBuckets = buildTrendBuckets({
    timeRange,
    nowMs,
    samples: allFilteredSamples,
    pins: filteredPins,
    networkMeasurements: filteredNetworkMeasurements,
  });

  return {
    filter: {
      timeRange,
      sessionId: sessionFilterId,
    },
    matchingSessions: orderedMatchingSessions,
    completedSessionsCount,
    activeOrPausedSessionsCount,
    totalDistanceMeters,
    totalFieldTimeMs,
    areasVisitedCount: globalCells.size,
    totalGpsSampleCount: allFilteredSamples.length,
    totalRouteSegmentCount,
    totalPinsCount: filteredPins.length,
    totalPuObservationCount: filteredPuObservations.length,
    estimatedPuTotalUnverified,
    houseClustersResult,
    totalNetworkCount: filteredNetworkMeasurements.length,
    networkTierCounts: countNetworkTiers(filteredNetworkMeasurements),
    lastActivityAt,
    trendBuckets,
    sessionBreakdowns,
    filteredPins,
    filteredRoutesGeoJson,
    filteredPinsGeoJson,
    filteredNetworkGeoJson,
    filteredHouseClustersGeoJson,
    coverageCellsGeoJson,
    areaCoveredBounds,
  };
}
