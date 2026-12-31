import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeHaversineMeters,
  evaluateGpsTrace,
  GpsPrecisionFilter,
  summarizeMotionWindow,
  type ImuSensorSample,
  type RawGpsObservation,
} from '../src/services/gpsPrecisionEngine';
import {
  buildSessionRouteGeoJson,
  computeRouteDistanceMeters,
  createGpsSample,
  splitSamplesIntoContiguousSegments,
  type GpsSample,
} from '../src/services/gpsRecording';

// Helper to offset WGS84 coords in meters North & East from (9.0765, 7.3986)
const ORIGIN_LAT = 9.0765;
const ORIGIN_LNG = 7.3986;
const METERS_PER_LAT = 111_194.9;
const METERS_PER_LNG = 111_194.9 * Math.cos((ORIGIN_LAT * Math.PI) / 180);

function offsetMeters(eastM: number, northM: number): { latitude: number; longitude: number } {
  return {
    latitude: ORIGIN_LAT + northM / METERS_PER_LAT,
    longitude: ORIGIN_LNG + eastM / METERS_PER_LNG,
  };
}

function buildImuStream(
  startMs: number,
  endMs: number,
  hz: number,
  linAccelFn: (tMs: number) => number,
  gyroFn: (tMs: number) => number | null = () => 0.02,
): ImuSensorSample[] {
  const out: ImuSensorSample[] = [];
  const stepMs = 1000 / hz;
  for (let t = startMs; t <= endMs; t += stepMs) {
    out.push({
      timestampNs: Math.round(t * 1_000_000),
      linAccelNorm: linAccelFn(t),
      gyroNorm: gyroFn(t),
    });
  }
  return out;
}

function toSamplesFromTrace(
  sessionId: string,
  obsList: RawGpsObservation[],
  imu: ImuSensorSample[],
): GpsSample[] {
  const res = evaluateGpsTrace(sessionId, obsList, imu);
  const out: GpsSample[] = [];
  for (let i = 0; i < obsList.length; i++) {
    const o = obsList[i];
    const r = res[i];
    const sample = createGpsSample({
      sessionId,
      segmentIndex: o.segmentIndex ?? 0,
      latitude: o.latitude,
      longitude: o.longitude,
      timestamp: o.timestamp,
      accuracyMeters: o.accuracyMeters,
      speedMps: o.speedMps ?? null,
      headingDegrees: o.headingDegrees ?? null,
      source: 'capacitor-watch',
      provider: o.provider ?? 'gps',
      validationState: r.validationState,
      rejectionReason: r.rejectionReason,
      movementState: r.movementState,
      motionConfidence: r.motionConfidence,
      sensorSupport: r.sensorSupport,
      smoothedLatitude: r.smoothedLatitude,
      smoothedLongitude: r.smoothedLongitude,
    });
    if (sample) out.push(sample);
  }
  return out;
}

test('1-2. Stationary start and extended stationary period with GPS jitter and coarse network triangulation yield 0m distance and zero triangles', () => {
  const baseTs = 1_767_200_000_000;
  // Low table/pocket noise IMU at 15Hz
  const imu = buildImuStream(baseTs - 2000, baseTs + 45_000, 15, () => 0.08, () => 0.015);

  const observations: RawGpsObservation[] = [
    // Initial anchor
    { ...offsetMeters(0, 0), timestamp: baseTs, accuracyMeters: 6, provider: 'gps', speedMps: 0 },
    // Mixed coarse network triangulation fixes (screenshot root cause!)
    { ...offsetMeters(85, -40), timestamp: baseTs + 3000, accuracyMeters: 120, provider: 'network', speedMps: null },
    { ...offsetMeters(-60, 75), timestamp: baseTs + 6000, accuracyMeters: 95, provider: 'network', speedMps: null },
    // Moderate GPS jitter inside noise gate with stationary IMU
    { ...offsetMeters(4, -5), timestamp: baseTs + 9000, accuracyMeters: 9, provider: 'gps', speedMps: 0.1 },
    { ...offsetMeters(-5, 6), timestamp: baseTs + 12000, accuracyMeters: 11, provider: 'gps', speedMps: 0.2 },
    { ...offsetMeters(12, 8), timestamp: baseTs + 15000, accuracyMeters: 14, provider: 'gps', speedMps: 0.0 },
    // Alternating network spike back toward anchor
    { ...offsetMeters(-110, -25), timestamp: baseTs + 18000, accuracyMeters: 210, provider: 'network', speedMps: null },
    { ...offsetMeters(1, 2), timestamp: baseTs + 21000, accuracyMeters: 7, provider: 'gps', speedMps: 0.0 },
  ];

  const evals = evaluateGpsTrace('sess-stationary', observations, imu);
  assert.equal(evals[0].validationState, 'accepted');
  assert.equal(evals[1].rejectionReason, 'network-provider');
  assert.equal(evals[2].rejectionReason, 'network-provider');
  assert.equal(evals[3].rejectionReason, 'stationary-drift');
  assert.equal(evals[4].rejectionReason, 'stationary-drift');
  assert.equal(evals[5].rejectionReason, 'stationary-drift');
  assert.equal(evals[6].rejectionReason, 'network-provider');
  assert.equal(evals[7].rejectionReason, 'stationary-drift');

  const samples = toSamplesFromTrace('sess-stationary', observations, imu);
  assert.equal(samples.length, 8, 'All raw samples remain preserved for diagnostics');
  assert.equal(computeRouteDistanceMeters(samples), 0);

  const geo = buildSessionRouteGeoJson(
    { 'sess-stationary': samples },
    [{ id: 'sess-stationary', title: 'Stationary Test', status: 'active', interrupted: false }],
  );
  // Zero LineString polygons; at most 1 anchor Point
  const lines = geo.features.filter((f) => f.geometry.type === 'LineString');
  const points = geo.features.filter((f) => f.geometry.type === 'Point');
  assert.equal(lines.length, 0);
  assert.equal(points.length, 1);
});

test('3. Walking in a straight line with timestamp-offset 18Hz IMU produces a smooth continuous route', () => {
  const baseTs = 1_767_210_000_000;
  // Walking step impulses (linear accel 1.6..2.4 m/s^2) on an arbitrary 18Hz grid misaligned with GPS
  const imu = buildImuStream(
    baseTs - 3000,
    baseTs + 32_000,
    18,
    (t) => 1.5 + Math.abs(Math.sin(t / 280)) * 0.9,
    () => 0.14,
  );

  const observations: RawGpsObservation[] = [];
  for (let i = 0; i <= 10; i++) {
    // Walking 1.4 m/s North with +/- 2m East-West zigzag noise
    const north = i * 4.2;
    const eastNoise = i === 0 ? 0 : (i % 2 === 0 ? 2.1 : -2.1);
    observations.push({
      ...offsetMeters(eastNoise, north),
      timestamp: baseTs + i * 3000,
      accuracyMeters: 6,
      provider: 'gps',
      speedMps: 1.4,
      headingDegrees: 0,
    });
  }

  const samples = toSamplesFromTrace('sess-walk', observations, imu);
  const accepted = samples.filter((s) => s.validationState === 'accepted');
  assert.ok(accepted.length >= 8, 'Majority of walking fixes accepted continuously');

  const dist = computeRouteDistanceMeters(samples);
  // Expected path length is ~42m North
  assert.ok(dist >= 36 && dist <= 49, `Expected ~42m route distance, got ${dist.toFixed(1)}m`);
});

test('4. Walking around a 90-degree corner preserves the corner without excessive rounding', () => {
  const baseTs = 1_767_220_000_000;
  // Corner turn around t = baseTs + 15000 triggers gyroscope impulse (1.4 rad/s)
  const imu = buildImuStream(
    baseTs - 2000,
    baseTs + 32_000,
    20,
    () => 1.7,
    (t) => (Math.abs(t - (baseTs + 15_000)) <= 2200 ? 1.4 : 0.12),
  );

  const pointsMeters: Array<[number, number]> = [
    [0, 0],
    [0, 14],
    [0, 28],
    [0, 42],
    [0, 56], // Corner at (0E, 56N) at t+12s..t+15s
    [14, 56],
    [28, 56],
    [42, 56],
    [56, 56],
  ];

  const observations: RawGpsObservation[] = pointsMeters.map(([e, n], idx) => ({
    ...offsetMeters(e, n),
    timestamp: baseTs + idx * 3500,
    accuracyMeters: 5,
    provider: 'gps',
    speedMps: 4.0,
    headingDegrees: idx <= 4 ? 0 : 90,
  }));

  const evals = evaluateGpsTrace('sess-corner', observations, imu);
  const cornerEval = evals[4];
  assert.equal(cornerEval.validationState, 'accepted');
  const cornerErr = computeHaversineMeters(
    observations[4].latitude,
    observations[4].longitude,
    cornerEval.smoothedLatitude,
    cornerEval.smoothedLongitude,
  );
  assert.ok(cornerErr < 3.5, `Expected corner vertex preserved within 3.5m, got ${cornerErr.toFixed(2)}m`);

  const postCornerErr = computeHaversineMeters(
    observations[5].latitude,
    observations[5].longitude,
    evals[5].smoothedLatitude,
    evals[5].smoothedLongitude,
  );
  assert.ok(postCornerErr < 4.5, `Expected turn exit tracked sharply within 4.5m, got ${postCornerErr.toFixed(2)}m`);
});

test('5. Smooth moving vehicle at 18 m/s retains route cleanly even when IMU variance is minimal', () => {
  const baseTs = 1_767_230_000_000;
  // Smooth highway / train cabin: almost zero linear-accel variance!
  const imu = buildImuStream(baseTs - 2000, baseTs + 30_000, 15, () => 0.04, () => 0.01);

  const observations: RawGpsObservation[] = [];
  for (let i = 0; i < 8; i++) {
    observations.push({
      ...offsetMeters(i * 54, 0), // 18 m/s * 3s = 54m East per fix
      timestamp: baseTs + i * 3000,
      accuracyMeters: 6,
      provider: 'gps',
      speedMps: null, // Even with null speed, monotonic forward progression unlocks smooth vehicle tracking!
      headingDegrees: 90,
    });
  }

  const samples = toSamplesFromTrace('sess-vehicle', observations, imu);
  const acceptedCount = samples.filter((s) => s.validationState === 'accepted').length;
  assert.ok(acceptedCount >= 7, `Expected smooth vehicle points accepted, got ${acceptedCount}`);

  const dist = computeRouteDistanceMeters(samples);
  // 7 intervals * 54m = 378m
  assert.ok(dist >= 340 && dist <= 395, `Expected ~378m vehicle route distance, got ${dist.toFixed(1)}m`);
});

test('6. Sudden GPS position jump / boomerang spike is rejected while preserving raw record', () => {
  const baseTs = 1_767_240_000_000;
  const imu = buildImuStream(baseTs - 2000, baseTs + 20_000, 15, () => 0.06, () => 0.02);

  const observations: RawGpsObservation[] = [
    { ...offsetMeters(0, 0), timestamp: baseTs, accuracyMeters: 7, provider: 'gps', speedMps: 0 },
    // Suspect 110m teleport spike over 3s (approx 36.6 m/s) without IMU motion -> held as uncertain
    { ...offsetMeters(110, 0), timestamp: baseTs + 3000, accuracyMeters: 18, provider: 'gps', speedMps: 0 },
    // Immediate snap-back near origin -> proves boomerang spike!
    { ...offsetMeters(2, 1), timestamp: baseTs + 6000, accuracyMeters: 6, provider: 'gps', speedMps: 0 },
  ];

  const evals = evaluateGpsTrace('sess-boomerang', observations, imu);
  assert.equal(evals[0].validationState, 'accepted');
  assert.equal(evals[1].validationState, 'uncertain');
  assert.equal(evals[1].rejectionReason, 'pending-jump-verification');
  assert.equal(evals[2].validationState, 'rejected');
  assert.equal(evals[2].rejectionReason, 'boomerang-spike');

  const samples = toSamplesFromTrace('sess-boomerang', observations, imu);
  assert.equal(samples.length, 3);
  assert.equal(computeRouteDistanceMeters(samples), 0);
});

test('7. Signal loss (>60s) separates segments without drawing a straight false chord across gap', () => {
  const baseTs = 1_767_250_000_000;
  const imu = buildImuStream(baseTs - 2000, baseTs + 160_000, 10, () => 1.5, () => 0.1);

  const observations: RawGpsObservation[] = [
    { ...offsetMeters(0, 0), timestamp: baseTs, accuracyMeters: 6, provider: 'gps', speedMps: 1.5 },
    { ...offsetMeters(18, 0), timestamp: baseTs + 10_000, accuracyMeters: 6, provider: 'gps', speedMps: 1.5 },
    // 95-second tunnel/signal outage; emerged 300m away
    { ...offsetMeters(320, 0), timestamp: baseTs + 105_000, accuracyMeters: 6, provider: 'gps', speedMps: 1.5 },
    { ...offsetMeters(340, 0), timestamp: baseTs + 115_000, accuracyMeters: 6, provider: 'gps', speedMps: 1.5 },
  ];

  const samples = toSamplesFromTrace('sess-gap', observations, imu);
  const segs = splitSamplesIntoContiguousSegments(samples);
  assert.equal(segs.length, 2);
  assert.equal(segs[1].gapBroken, true);

  const totalDist = computeRouteDistanceMeters(samples);
  // 18m before gap + 20m after gap (~38m), NEVER 340m across the gap!
  assert.ok(totalDist >= 30 && totalDist <= 45, `Expected ~38m total without tunnel chord, got ${totalDist.toFixed(1)}m`);
});

test('8. Pause & Resume keeps separate segments and does not connect across paused displacement', () => {
  const baseTs = 1_767_260_000_000;
  const imu = buildImuStream(baseTs - 2000, baseTs + 60_000, 12, () => 1.6, () => 0.1);

  const observations: RawGpsObservation[] = [
    { ...offsetMeters(0, 0), segmentIndex: 0, timestamp: baseTs, accuracyMeters: 6, provider: 'gps', speedMps: 1.6 },
    { ...offsetMeters(0, 20), segmentIndex: 0, timestamp: baseTs + 10_000, accuracyMeters: 6, provider: 'gps', speedMps: 1.6 },
    // Paused & resumed elsewhere after 20s (short time, different segmentIndex)
    { ...offsetMeters(200, 200), segmentIndex: 1, timestamp: baseTs + 30_000, accuracyMeters: 6, provider: 'gps', speedMps: 1.6 },
    { ...offsetMeters(220, 200), segmentIndex: 1, timestamp: baseTs + 40_000, accuracyMeters: 6, provider: 'gps', speedMps: 1.6 },
  ];

  const samples = toSamplesFromTrace('sess-pause', observations, imu);
  const segs = splitSamplesIntoContiguousSegments(samples);
  assert.equal(segs.length, 2);
  assert.equal(segs[0].segmentIndex, 0);
  assert.equal(segs[1].segmentIndex, 1);

  const totalDist = computeRouteDistanceMeters(samples);
  assert.ok(totalDist >= 32 && totalDist <= 48, `Expected ~40m sum of 2 segments, got ${totalDist.toFixed(1)}m`);
});

test('9. Simultaneous multiple sessions maintain isolated filter states and independent accuracy', () => {
  const baseTs = 1_767_270_000_000;
  const filter = new GpsPrecisionFilter();
  filter.setSensorCapabilities(true, true);
  // Active IMU motion around fixes
  for (let t = baseTs - 2000; t <= baseTs + 20_000; t += 100) {
    filter.pushImuSample({ timestampNs: t * 1_000_000, linAccelNorm: 1.5, gyroNorm: 0.12 });
  }

  // Session A walks North; Session B walks East from separate anchors
  const resA0 = filter.evaluate('sess-A', {
    ...offsetMeters(0, 0),
    segmentIndex: 0,
    timestamp: baseTs,
    accuracyMeters: 6,
    provider: 'gps',
    speedMps: 1.5,
  });
  const resB0 = filter.evaluate('sess-B', {
    ...offsetMeters(500, 500),
    segmentIndex: 0,
    timestamp: baseTs,
    accuracyMeters: 6,
    provider: 'gps',
    speedMps: 1.5,
  });
  const resA1 = filter.evaluate('sess-A', {
    ...offsetMeters(0, 22),
    segmentIndex: 0,
    timestamp: baseTs + 12_000,
    accuracyMeters: 6,
    provider: 'gps',
    speedMps: 1.8,
  });
  const resB1 = filter.evaluate('sess-B', {
    ...offsetMeters(525, 500),
    segmentIndex: 0,
    timestamp: baseTs + 12_000,
    accuracyMeters: 6,
    provider: 'gps',
    speedMps: 1.8,
  });

  assert.equal(resA0.validationState, 'accepted');
  assert.equal(resB0.validationState, 'accepted');
  assert.equal(resA1.validationState, 'accepted');
  assert.equal(resB1.validationState, 'accepted');
  assert.ok(resA1.distanceDeltaMeters >= 15 && resA1.distanceDeltaMeters <= 25);
  assert.ok(resB1.distanceDeltaMeters >= 18 && resB1.distanceDeltaMeters <= 28);
});

test('10-11. Sensor fallback (gps-only) still records and rejects stationary drift, and timestamp alignment tolerates staggered IMU windows', () => {
  const baseTs = 1_767_280_000_000;

  // Missing IMU -> gps-only mode
  const gpsOnlyWalk: RawGpsObservation[] = [
    { ...offsetMeters(0, 0), timestamp: baseTs, accuracyMeters: 8, provider: 'gps', speedMps: 0 },
    // Stationary drift jitter without IMU -> still rejected!
    { ...offsetMeters(5, 4), timestamp: baseTs + 3000, accuracyMeters: 12, provider: 'gps', speedMps: 0 },
    // Real movement with reported speed & good accuracy -> still works cleanly!
    { ...offsetMeters(22, 0), timestamp: baseTs + 9000, accuracyMeters: 8, provider: 'gps', speedMps: 2.2 },
    { ...offsetMeters(44, 0), timestamp: baseTs + 18_000, accuracyMeters: 8, provider: 'gps', speedMps: 2.4 },
  ];

  const gpsOnlyRes = evaluateGpsTrace('sess-gps-only', gpsOnlyWalk, [], {
    hasAccel: false,
    hasGyro: false,
  });
  assert.equal(gpsOnlyRes[0].sensorSupport, 'gps-only');
  assert.equal(gpsOnlyRes[0].validationState, 'accepted');
  assert.equal(gpsOnlyRes[1].rejectionReason, 'stationary-drift');
  assert.equal(gpsOnlyRes[2].validationState, 'accepted');
  assert.equal(gpsOnlyRes[3].validationState, 'accepted');

  // Verify timestamp window alignment matches IMU impulses 900ms BEFORE and 200ms AFTER fix without exact equality
  const sparseImu: ImuSensorSample[] = [
    { timestampNs: (baseTs - 900) * 1_000_000, linAccelNorm: 1.9, gyroNorm: 0.45 },
    { timestampNs: (baseTs + 200) * 1_000_000, linAccelNorm: 1.6, gyroNorm: null },
  ];
  const win = summarizeMotionWindow(sparseImu, baseTs * 1_000_000, true, false);
  assert.equal(win.sensorSupport, 'accel-only');
  assert.equal(win.accelSampleCount, 2);
  assert.ok(win.motionConfidence >= 0.7);
});

test('12. Stationary phone rotation (high gyro, low linear accel) stays suppressed despite GPS drift', () => {
  const baseTs = 1_767_290_000_000;
  // Rotating phone in hand while standing still: high gyro (1.8 rad/s), minimal linear accel (0.08 m/s^2)
  const imu = buildImuStream(
    baseTs - 2000,
    baseTs + 24_000,
    20,
    () => 0.08,
    () => 1.8,
  );

  const observations: RawGpsObservation[] = [
    { ...offsetMeters(0, 0), timestamp: baseTs, accuracyMeters: 7, provider: 'gps', speedMps: 0.1 },
    { ...offsetMeters(7, 5), timestamp: baseTs + 3000, accuracyMeters: 12, provider: 'gps', speedMps: 0.2 },
    { ...offsetMeters(10.5, 0), timestamp: baseTs + 6000, accuracyMeters: 14, provider: 'gps', speedMps: 0.2 },
    { ...offsetMeters(-4, 6), timestamp: baseTs + 9000, accuracyMeters: 11, provider: 'gps', speedMps: 0.1 },
  ];

  const evals = evaluateGpsTrace('sess-rotate-stationary', observations, imu);
  assert.equal(evals[0].validationState, 'accepted');
  assert.equal(evals[0].routeDecision, 'anchor-point');
  for (let i = 1; i < evals.length; i++) {
    assert.equal(evals[i].movementState, 'stationary');
    assert.equal(evals[i].routeDecision, 'suppressed-stationary');
  }
});

test('13. Slow walking (~0.75 m/s) records continuously without stationary suppression', () => {
  const baseTs = 1_767_300_000_000;
  // Gentle walking linear acceleration (~0.95 m/s^2)
  const imu = buildImuStream(
    baseTs - 2000,
    baseTs + 45_000,
    15,
    (t) => 0.95 + Math.abs(Math.sin(t / 350)) * 0.45,
    () => 0.12,
  );

  const observations: RawGpsObservation[] = [];
  for (let i = 0; i <= 10; i++) {
    // 0.75 m/s * 4s = 3.0m per fix North
    observations.push({
      ...offsetMeters(0, i * 3.0),
      timestamp: baseTs + i * 4000,
      accuracyMeters: 6,
      provider: 'gps',
      speedMps: 0.75,
      headingDegrees: 0,
    });
  }

  const samples = toSamplesFromTrace('sess-slow-walk', observations, imu);
  const accepted = samples.filter((s) => s.validationState === 'accepted');
  assert.ok(accepted.length >= 6, `Expected slow walking fixes accepted, got ${accepted.length}`);
  const dist = computeRouteDistanceMeters(samples);
  assert.ok(dist >= 20 && dist <= 34, `Expected ~30m slow walk distance, got ${dist.toFixed(1)}m`);
});

test('14. buildSessionPrecisionDiagnostics exposes counts, distances, rejection breakdown, and per-fix fields', async () => {
  const { buildSessionPrecisionDiagnostics } = await import(
    '../src/services/gpsPrecisionEngine'
  );
  const baseTs = 1_767_310_000_000;
  const imu = buildImuStream(baseTs - 2000, baseTs + 25_000, 15, () => 0.08, () => 0.02);

  const observations: RawGpsObservation[] = [
    { ...offsetMeters(0, 0), timestamp: baseTs, accuracyMeters: 6, provider: 'gps', speedMps: 0 },
    { ...offsetMeters(5, -4), timestamp: baseTs + 3000, accuracyMeters: 11, provider: 'gps', speedMps: 0 },
    { ...offsetMeters(90, -25), timestamp: baseTs + 6000, accuracyMeters: 120, provider: 'network', speedMps: null },
  ];

  const evals = evaluateGpsTrace('sess-diag', observations, imu);
  const samples: GpsSample[] = [];
  for (let i = 0; i < observations.length; i++) {
    const o = observations[i];
    const r = evals[i];
    const s = createGpsSample({
      sessionId: 'sess-diag',
      segmentIndex: 0,
      latitude: o.latitude,
      longitude: o.longitude,
      timestamp: o.timestamp,
      accuracyMeters: o.accuracyMeters,
      speedMps: o.speedMps ?? null,
      headingDegrees: o.headingDegrees ?? null,
      source: 'capacitor-watch',
      provider: o.provider ?? 'gps',
      validationState: r.validationState,
      rejectionReason: r.rejectionReason,
      movementState: r.movementState,
      motionConfidence: r.motionConfidence,
      sensorSupport: r.sensorSupport,
      smoothedLatitude: r.smoothedLatitude,
      smoothedLongitude: r.smoothedLongitude,
      distanceDeltaMeters: r.distanceDeltaMeters,
      impliedSpeedMps: r.impliedSpeedMps,
      routeDecision: r.routeDecision,
    });
    if (s) samples.push(s);
  }

  const diag = buildSessionPrecisionDiagnostics(samples);
  assert.equal(diag.totalRawFixes, 3);
  assert.equal(diag.acceptedCount, 1);
  assert.equal(diag.rejectedCount, 2);
  assert.equal(diag.rejectionBreakdown['stationary-drift'], 1);
  assert.equal(diag.rejectionBreakdown['network-provider'], 1);
  assert.ok(diag.rawPathDistanceMeters > diag.filteredRouteDistanceMeters);
  assert.equal(diag.entries.length, 3);

  const entry = diag.entries[0];
  assert.equal(typeof entry.rawLatitude, 'number');
  assert.equal(typeof entry.rawLongitude, 'number');
  assert.equal(typeof entry.smoothedLatitude, 'number');
  assert.equal(typeof entry.smoothedLongitude, 'number');
  assert.equal(typeof entry.accuracyMeters, 'number');
  assert.equal(typeof entry.timestamp, 'number');
  assert.equal(entry.validationState, 'accepted');
  assert.equal(typeof entry.distanceDeltaMeters, 'number');
  assert.equal(typeof entry.impliedSpeedMps, 'number');
  assert.equal(entry.sensorSupport, 'accel-gyro');
  assert.equal(typeof entry.movementState, 'string');
  assert.equal(entry.routeDecision, 'anchor-point');
});
