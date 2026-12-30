import assert from 'node:assert/strict';
import test from 'node:test';
import { computeFieldAnalytics } from '../src/services/analyticsEngine';
import {
  createQuickCapturePin,
  createWaypointPin,
} from '../src/services/fieldPins';
import { createGpsSample, type GpsSample } from '../src/services/gpsRecording';
import { normalizeStoredNetworkMeasurement } from '../src/services/networkMonitoring';
import {
  completeSessionRecord,
  createSessionRecord,
  pauseSessionRecord,
} from '../src/services/sessionLifecycle';

const DAY_MS = 24 * 60 * 60 * 1000;
// Fixed reference "now" at 2026-12-30 14:00 local-ish epoch
const NOW_MS = new Date(2026, 11, 30, 14, 0, 0, 0).getTime();
const TODAY_MORNING = new Date(2026, 11, 30, 9, 0, 0, 0).getTime();
const YESTERDAY_MORNING = new Date(2026, 11, 29, 10, 0, 0, 0).getTime();
const TEN_DAYS_AGO = NOW_MS - 10 * DAY_MS;

function makeSample(
  sessionId: string,
  segmentIndex: number,
  lat: number,
  lng: number,
  timestamp: number,
): GpsSample {
  const sample = createGpsSample({
    sessionId,
    segmentIndex,
    latitude: lat,
    longitude: lng,
    timestamp,
    accuracyMeters: 5,
    source: 'capacitor-watch',
  });
  assert.ok(sample);
  return sample;
}

test('returns honest zeroes and empty geometry when no local field records exist', () => {
  const result = computeFieldAnalytics({
    sessions: [],
    samplesBySession: {},
    pins: [],
    puObservations: [],
    networkMeasurements: [],
    nowMs: NOW_MS,
  });

  assert.equal(result.matchingSessions.length, 0);
  assert.equal(result.completedSessionsCount, 0);
  assert.equal(result.totalDistanceMeters, 0);
  assert.equal(result.totalFieldTimeMs, 0);
  assert.equal(result.areasVisitedCount, 0);
  assert.equal(result.totalPinsCount, 0);
  assert.equal(result.totalPuObservationCount, 0);
  assert.equal(result.estimatedPuTotalUnverified, 0);
  assert.equal(result.totalNetworkCount, 0);
  assert.equal(result.lastActivityAt, null);
  assert.equal(result.areaCoveredBounds, null);
  assert.equal(result.coverageCellsGeoJson.features.length, 0);
  assert.equal(result.filteredRoutesGeoJson.features.length, 0);
  assert.equal(result.filteredPinsGeoJson.features.length, 0);
  assert.equal(result.trendBuckets.every((b) => !b.hasData && b.heightPct === 0), true);
});

test('aggregates genuine distance, duration, spatial cells, pins, P.U. estimates, and network tiers across sessions', () => {
  let s1 = createSessionRecord({
    identity: {
      sequenceNumber: 1,
      id: 'session-1',
      code: '#1',
      defaultTitle: 'Session #1',
    },
    initialStatus: 'active',
    now: TODAY_MORNING,
  });
  // Active for 30 minutes before completion
  s1 = completeSessionRecord(s1, TODAY_MORNING + 30 * 60 * 1000);

  let s2 = createSessionRecord({
    identity: {
      sequenceNumber: 2,
      id: 'session-2',
      code: '#2',
      defaultTitle: 'Session #2',
    },
    initialStatus: 'active',
    now: YESTERDAY_MORNING,
  });
  s2 = pauseSessionRecord(s2, YESTERDAY_MORNING + 15 * 60 * 1000);

  // Move ~250m north in session 1 across 2 distinct ~200m grid cells
  const s1Samples = [
    makeSample('session-1', 0, 38.5800, -121.4940, TODAY_MORNING + 10_000),
    makeSample('session-1', 0, 38.5823, -121.4940, TODAY_MORNING + 40_000),
  ];

  // Move ~150m east in session 2 in another cell
  const s2Samples = [
    makeSample('session-2', 0, 38.5900, -121.4900, YESTERDAY_MORNING + 10_000),
    makeSample('session-2', 0, 38.5900, -121.4918, YESTERDAY_MORNING + 30_000),
  ];

  const { pin: qcPin1 } = createQuickCapturePin({
    id: 'qc-1',
    note: 'North corner survey',
    potentialUsers: 4,
    latitude: 38.5823,
    longitude: -121.4940,
    accuracyMeters: 6,
    sessionId: 'session-1',
    now: TODAY_MORNING + 45_000,
  });
  const { pin: qcPin2 } = createQuickCapturePin({
    id: 'qc-2',
    note: 'Adjacent house estimate',
    potentialUsers: 3,
    latitude: 38.58235,
    longitude: -121.49405,
    accuracyMeters: 8,
    sessionId: 'session-1',
    now: TODAY_MORNING + 50_000,
  });
  // Unlinked waypoint placed manually outside any session in a distant location
  const standalonePin = createWaypointPin({
    name: 'Supply depot',
    latitude: 38.6100,
    longitude: -121.5100,
    accuracyMeters: 10,
    locationSource: 'map-pick',
    sessionId: null,
    now: TODAY_MORNING + 60_000,
  });

  const netStrong = normalizeStoredNetworkMeasurement({
    id: 'net-1',
    sessionId: 'session-1',
    timestamp: TODAY_MORNING + 20_000,
    isConnected: true,
    activeTransport: 'cellular',
    rsrp: -80,
    latitude: 38.5810,
    longitude: -121.4940,
  });
  const netLoss = normalizeStoredNetworkMeasurement({
    id: 'net-2',
    sessionId: 'session-2',
    timestamp: YESTERDAY_MORNING + 20_000,
    isConnected: false,
    activeTransport: 'none',
    latitude: null,
    longitude: null,
  });
  assert.ok(netStrong && netLoss);

  const allTime = computeFieldAnalytics({
    sessions: [s1, s2],
    samplesBySession: {
      'session-1': s1Samples,
      'session-2': s2Samples,
    },
    pins: [qcPin1, qcPin2, standalonePin],
    networkMeasurements: [netStrong, netLoss],
    nowMs: NOW_MS,
  });

  assert.equal(allTime.completedSessionsCount, 1);
  assert.equal(allTime.activeOrPausedSessionsCount, 1);
  assert.equal(allTime.totalFieldTimeMs, 45 * 60 * 1000);
  assert.ok(allTime.totalDistanceMeters > 350 && allTime.totalDistanceMeters < 480);
  assert.equal(allTime.totalPinsCount, 3);
  assert.equal(allTime.totalPuObservationCount, 2);
  assert.equal(allTime.estimatedPuTotalUnverified, 7);
  assert.equal(allTime.houseClustersResult.stats.multiObservationClusterCount, 1);
  assert.equal(allTime.totalNetworkCount, 2);
  assert.equal(allTime.networkTierCounts.strong, 1);
  assert.equal(allTime.networkTierCounts.loss, 1);
  // 2 cells in s1 + 1 or 2 in s2 + 1 standalone depot cell
  assert.ok(allTime.areasVisitedCount >= 4);
  assert.equal(allTime.coverageCellsGeoJson.features.length, allTime.areasVisitedCount);
  assert.ok(allTime.areaCoveredBounds !== null);
  // GeoJSON routes contain LineStrings from both sessions + only 1 located network point
  assert.equal(allTime.filteredNetworkGeoJson.features.length, 1);
  assert.equal(allTime.trendBuckets.some((b) => b.hasData), true);
});

test('filters accurately by time range and isolated sessionId without double-counting or leaking unlinked pins', () => {
  const sToday = completeSessionRecord(
    createSessionRecord({
      identity: {
        sequenceNumber: 1,
        id: 'session-today',
        code: '#1',
        defaultTitle: 'Today Survey',
      },
      initialStatus: 'active',
      now: TODAY_MORNING,
    }),
    TODAY_MORNING + 10 * 60 * 1000,
  );
  const sOld = completeSessionRecord(
    createSessionRecord({
      identity: {
        sequenceNumber: 2,
        id: 'session-old',
        code: '#2',
        defaultTitle: 'Old Survey',
      },
      initialStatus: 'active',
      now: TEN_DAYS_AGO,
    }),
    TEN_DAYS_AGO + 20 * 60 * 1000,
  );

  const todaySamples = [
    makeSample('session-today', 0, 38.5800, -121.4940, TODAY_MORNING + 5000),
    makeSample('session-today', 0, 38.5810, -121.4940, TODAY_MORNING + 15000),
  ];
  const oldSamples = [
    makeSample('session-old', 0, 38.6000, -121.5000, TEN_DAYS_AGO + 5000),
    makeSample('session-old', 0, 38.6020, -121.5000, TEN_DAYS_AGO + 15000),
  ];

  const todayPin = createWaypointPin({
    name: 'Today waypoint',
    latitude: 38.5810,
    longitude: -121.4940,
    locationSource: 'device-gps',
    sessionId: 'session-today',
    now: TODAY_MORNING + 20_000,
  });
  const standaloneTodayPin = createWaypointPin({
    name: 'Standalone waypoint',
    latitude: 38.6200,
    longitude: -121.5200,
    locationSource: 'map-pick',
    sessionId: null,
    now: TODAY_MORNING + 25_000,
  });

  // 1. Time filter: 'today' excludes 10-day-old session
  const todayOnly = computeFieldAnalytics({
    sessions: [sToday, sOld],
    samplesBySession: {
      'session-today': todaySamples,
      'session-old': oldSamples,
    },
    pins: [todayPin, standaloneTodayPin],
    networkMeasurements: [],
    filter: { timeRange: 'today', sessionId: 'all' },
    nowMs: NOW_MS,
  });

  assert.equal(todayOnly.matchingSessions.length, 1);
  assert.equal(todayOnly.matchingSessions[0].id, 'session-today');
  assert.equal(todayOnly.totalFieldTimeMs, 10 * 60 * 1000);
  // Both todayPin and unlinked standalone pin created today are visible under 'all'
  assert.equal(todayOnly.totalPinsCount, 2);
  assert.equal(todayOnly.trendBuckets.length, 12);

  // 2. Session isolation: 'session-today' excludes standalone (sessionId === null) pins too
  const isolatedSession = computeFieldAnalytics({
    sessions: [sToday, sOld],
    samplesBySession: {
      'session-today': todaySamples,
      'session-old': oldSamples,
    },
    pins: [todayPin, standaloneTodayPin],
    networkMeasurements: [],
    filter: { timeRange: 'all-time', sessionId: 'session-today' },
    nowMs: NOW_MS,
  });

  assert.equal(isolatedSession.matchingSessions.length, 1);
  assert.equal(isolatedSession.totalPinsCount, 1);
  assert.equal(isolatedSession.filteredPins[0].id, todayPin.id);
  assert.equal(isolatedSession.sessionBreakdowns[0].waypointCount, 1);
});
