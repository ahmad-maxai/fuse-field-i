export type GpsValidationState = 'accepted' | 'uncertain' | 'rejected';
export type MovementState = 'stationary' | 'moving' | 'uncertain';
export type SensorSupportMode = 'accel-gyro' | 'accel-only' | 'gps-only';
export type GpsRouteDecision =
  | 'anchor-point'
  | 'append-segment'
  | 'new-segment-after-gap'
  | 'suppressed-stationary'
  | 'quarantined-pending'
  | 'rejected-outlier';

export type GpsRejectionReason =
  | 'invalid-coordinates'
  | 'non-monotonic-timestamp'
  | 'stale-fix'
  | 'network-provider'
  | 'coarse-accuracy'
  | 'stationary-drift'
  | 'pending-motion-corroboration'
  | 'pending-jump-verification'
  | 'gps-jump-outlier'
  | 'boomerang-spike';

export interface ImuSensorSample {
  /** Monotonic nanoseconds (elapsedRealtimeNanos on Android, performance.now()*1e6 on Web) */
  timestampNs: number;
  /** Linear acceleration magnitude with gravity removed (m/s^2) */
  linAccelNorm: number;
  /** Gyroscope angular velocity magnitude (rad/s); NaN or null if gyro absent */
  gyroNorm: number | null;
}

export interface MotionWindowSummary {
  sampleCount: number;
  accelSampleCount: number;
  gyroSampleCount: number;
  accelPeak: number;
  accelStdDev: number;
  gyroPeak: number;
  motionConfidence: number;
  sensorSupport: SensorSupportMode;
}

export interface RawGpsObservation {
  latitude: number;
  longitude: number;
  timestamp: number;
  accuracyMeters: number | null;
  altitudeMeters?: number | null;
  speedMps?: number | null;
  headingDegrees?: number | null;
  provider?: string | null;
  elapsedRealtimeNanos?: number | null;
  locationAgeMs?: number | null;
  segmentIndex?: number;
}

export interface EvaluatedGpsResult {
  validationState: GpsValidationState;
  rejectionReason: GpsRejectionReason | null;
  movementState: MovementState;
  motionConfidence: number;
  sensorSupport: SensorSupportMode;
  smoothedLatitude: number;
  smoothedLongitude: number;
  distanceDeltaMeters: number;
  impliedSpeedMps: number;
  routeDecision: GpsRouteDecision;
  segmentBreak: boolean;
}

const EARTH_RADIUS_M = 6_371_000;
const RAD_PER_DEG = Math.PI / 180;
const DEG_PER_RAD = 180 / Math.PI;

export const MAX_ACCEPTABLE_ACCURACY_M = 35;
export const MAX_STATIONARY_EXIT_ACCURACY_GPS_ONLY_M = 25;
export const MAX_NETWORK_PROVIDER_ACCURACY_M = 22;
export const MAX_STALE_AGE_MS = 10_000;
export const MAX_ROUTE_GAP_MS = 60_000;
export const MAX_PLAUSIBLE_SPEED_MPS = 45;
export const STATIONARY_DWELL_REENTRY_MS = 12_000;
export const FUSION_LOOKBACK_NS = 3_000_000_000;
export const FUSION_LOOKAHEAD_NS = 800_000_000;

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

export function computeHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = (lat2 - lat1) * RAD_PER_DEG;
  const dLng = (lng2 - lng1) * RAD_PER_DEG;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * RAD_PER_DEG) *
      Math.cos(lat2 * RAD_PER_DEG) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function computeBearingDegrees(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const phi1 = lat1 * RAD_PER_DEG;
  const phi2 = lat2 * RAD_PER_DEG;
  const dLambda = (lng2 - lng1) * RAD_PER_DEG;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const deg = (Math.atan2(y, x) * DEG_PER_RAD + 360) % 360;
  return Number.isFinite(deg) ? deg : 0;
}

export function angularDiffDegrees(a: number, b: number): number {
  const diff = Math.abs(((a - b + 540) % 360) - 180);
  return diff;
}

/**
 * Computes timestamp-aligned inertial motion confidence around a target fix timestamp.
 * Handles differing sensor vs GPS frequencies safely using a lookback/lookahead window
 * instead of requiring exact timestamp matches.
 */
export function summarizeMotionWindow(
  samples: readonly ImuSensorSample[],
  targetNs: number,
  hasAccelHardware: boolean,
  hasGyroHardware: boolean,
): MotionWindowSummary {
  const sensorSupport: SensorSupportMode = hasAccelHardware
    ? hasGyroHardware
      ? 'accel-gyro'
      : 'accel-only'
    : 'gps-only';

  if (!hasAccelHardware || samples.length === 0) {
    return {
      sampleCount: 0,
      accelSampleCount: 0,
      gyroSampleCount: 0,
      accelPeak: 0,
      accelStdDev: 0,
      gyroPeak: 0,
      motionConfidence: 0,
      sensorSupport,
    };
  }

  const winStart = targetNs - FUSION_LOOKBACK_NS;
  const winEnd = targetNs + FUSION_LOOKAHEAD_NS;

  let accelCount = 0;
  let accelSum = 0;
  let accelSqSum = 0;
  let accelPeak = 0;

  let gyroCount = 0;
  let gyroPeak = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (s.timestampNs < winStart || s.timestampNs > winEnd) continue;

    if (Number.isFinite(s.linAccelNorm)) {
      const a = Math.abs(s.linAccelNorm);
      accelCount++;
      accelSum += a;
      accelSqSum += a * a;
      if (a > accelPeak) accelPeak = a;
    }

    if (s.gyroNorm !== null && Number.isFinite(s.gyroNorm)) {
      const g = Math.abs(s.gyroNorm);
      gyroCount++;
      if (g > gyroPeak) gyroPeak = g;
    }
  }

  if (accelCount === 0) {
    return {
      sampleCount: 0,
      accelSampleCount: 0,
      gyroSampleCount: 0,
      accelPeak: 0,
      accelStdDev: 0,
      gyroPeak: 0,
      motionConfidence: 0,
      sensorSupport,
    };
  }

  const mean = accelSum / accelCount;
  const variance = Math.max(0, accelSqSum / accelCount - mean * mean);
  const stdDev = Math.sqrt(variance);

  // Walking / active steps typically produce linAccel peaks > 1.0 m/s^2 and stdDev > 0.35
  const accelPeakScore = clamp01((accelPeak - 0.32) / 1.35);
  const accelVarScore = clamp01((stdDev - 0.14) / 0.68);
  const accelScore = Math.max(accelPeakScore, accelVarScore);

  const gyroScore =
    gyroCount > 0 ? clamp01((gyroPeak - 0.08) / 0.52) : 0;

  // Gate gyroscope contribution when translational linear acceleration is near zero so rotating a stationary phone cannot trigger motion
  const gyroWeight = accelScore >= 0.14 ? 0.28 : 0.12;
  const confidence =
    hasGyroHardware && gyroCount > 0
      ? clamp01(
          0.72 * accelScore +
            gyroWeight * gyroScore +
            (gyroScore > 0.6 && accelScore > 0.25 ? 0.15 : 0),
        )
      : accelScore;

  return {
    sampleCount: accelCount + gyroCount,
    accelSampleCount: accelCount,
    gyroSampleCount: gyroCount,
    accelPeak,
    accelStdDev: stdDev,
    gyroPeak,
    motionConfidence: confidence,
    sensorSupport,
  };
}

interface KalmanState {
  refLat: number;
  refLng: number;
  cosLat: number;
  xMeters: number;
  yMeters: number;
  varX: number;
  varY: number;
  lastTimestampMs: number;
}

function latLngToLocalXY(
  lat: number,
  lng: number,
  refLat: number,
  refLng: number,
  cosLat: number,
): { x: number; y: number } {
  return {
    x: (lng - refLng) * RAD_PER_DEG * EARTH_RADIUS_M * cosLat,
    y: (lat - refLat) * RAD_PER_DEG * EARTH_RADIUS_M,
  };
}

function localXYToLatLng(
  x: number,
  y: number,
  refLat: number,
  refLng: number,
  cosLat: number,
): { latitude: number; longitude: number } {
  return {
    latitude: refLat + (y / EARTH_RADIUS_M) * DEG_PER_RAD,
    longitude:
      refLng + (x / (EARTH_RADIUS_M * Math.max(0.15, cosLat))) * DEG_PER_RAD,
  };
}

interface SessionStreamState {
  segmentIndex: number;
  movementState: MovementState;
  lastRawTimestampMs: number;
  lastAccepted: {
    latitude: number;
    longitude: number;
    smoothedLatitude: number;
    smoothedLongitude: number;
    timestamp: number;
    bearingDeg: number | null;
  } | null;
  lastAcceptedProviderWasGps: boolean;
  lastGpsFixTimestampMs: number;
  stationaryAnchor: {
    latitude: number;
    longitude: number;
    timestamp: number;
  } | null;
  stationaryCandidate: {
    latitude: number;
    longitude: number;
    timestamp: number;
    accuracyMeters: number;
    distFromAnchor: number;
  } | null;
  pendingJump: {
    latitude: number;
    longitude: number;
    timestamp: number;
    accuracyMeters: number;
    distFromAccepted: number;
  } | null;
  lowMotionAnchor: {
    latitude: number;
    longitude: number;
    timestamp: number;
  } | null;
  kalman: KalmanState | null;
}

export class GpsPrecisionFilter {
  private readonly imuBuffer: ImuSensorSample[] = [];
  private readonly sessions = new Map<string, SessionStreamState>();
  private hasAccelHardware = false;
  private hasGyroHardware = false;
  private readonly maxBufferSpanNs = 20_000_000_000;

  setSensorCapabilities(hasAccel: boolean, hasGyro: boolean): void {
    this.hasAccelHardware = hasAccel;
    this.hasGyroHardware = hasGyro;
  }

  pushImuSample(sample: ImuSensorSample): void {
    if (!Number.isFinite(sample.timestampNs) || !Number.isFinite(sample.linAccelNorm)) {
      return;
    }
    this.hasAccelHardware = true;
    if (sample.gyroNorm !== null && Number.isFinite(sample.gyroNorm)) {
      this.hasGyroHardware = true;
    }
    this.imuBuffer.push(sample);

    const cutoff = sample.timestampNs - this.maxBufferSpanNs;
    while (this.imuBuffer.length > 0 && this.imuBuffer[0].timestampNs < cutoff) {
      this.imuBuffer.shift();
    }
    if (this.imuBuffer.length > 900) {
      this.imuBuffer.splice(0, this.imuBuffer.length - 900);
    }
  }

  resetSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  clearAll(): void {
    this.sessions.clear();
    this.imuBuffer.length = 0;
  }

  evaluate(
    sessionId: string,
    obs: RawGpsObservation,
    explicitMotion?: MotionWindowSummary,
  ): EvaluatedGpsResult {
    const segmentIndex =
      typeof obs.segmentIndex === 'number' && Number.isFinite(obs.segmentIndex)
        ? Math.max(0, Math.trunc(obs.segmentIndex))
        : 0;

    const targetNs =
      typeof obs.elapsedRealtimeNanos === 'number' &&
      Number.isFinite(obs.elapsedRealtimeNanos)
        ? obs.elapsedRealtimeNanos
        : obs.timestamp * 1_000_000;

    const motion =
      explicitMotion ??
      summarizeMotionWindow(
        this.imuBuffer,
        targetNs,
        this.hasAccelHardware,
        this.hasGyroHardware,
      );

    // 1. Validate finite coordinates & reject Null Island (0, 0)
    if (
      !Number.isFinite(obs.latitude) ||
      !Number.isFinite(obs.longitude) ||
      obs.latitude < -90 ||
      obs.latitude > 90 ||
      obs.longitude < -180 ||
      obs.longitude > 180 ||
      (Math.abs(obs.latitude) < 0.0001 && Math.abs(obs.longitude) < 0.0001)
    ) {
      return {
        validationState: 'rejected',
        rejectionReason: 'invalid-coordinates',
        movementState: 'uncertain',
        motionConfidence: motion.motionConfidence,
        sensorSupport: motion.sensorSupport,
        smoothedLatitude: Number.isFinite(obs.latitude) ? obs.latitude : 0,
        smoothedLongitude: Number.isFinite(obs.longitude) ? obs.longitude : 0,
        distanceDeltaMeters: 0,
        impliedSpeedMps: 0,
        routeDecision: 'rejected-outlier',
        segmentBreak: false,
      };
    }

    let state = this.sessions.get(sessionId);
    if (!state) {
      state = {
        segmentIndex,
        movementState: 'stationary',
        lastRawTimestampMs: -Infinity,
        lastAccepted: null,
        lastAcceptedProviderWasGps: false,
        lastGpsFixTimestampMs: -Infinity,
        stationaryAnchor: null,
        stationaryCandidate: null,
        pendingJump: null,
        lowMotionAnchor: null,
        kalman: null,
      };
      this.sessions.set(sessionId, state);
    }

    // Handle pause/resume segment increment cleanly
    let segmentBreak = false;
    if (segmentIndex !== state.segmentIndex) {
      state.segmentIndex = segmentIndex;
      state.movementState = 'stationary';
      state.lastAccepted = null;
      state.stationaryAnchor = null;
      state.stationaryCandidate = null;
      state.pendingJump = null;
      state.lowMotionAnchor = null;
      state.kalman = null;
      segmentBreak = true;
    }

    // 2. Monotonic timestamp check
    if (obs.timestamp <= state.lastRawTimestampMs) {
      return {
        validationState: 'rejected',
        rejectionReason: 'non-monotonic-timestamp',
        movementState: state.movementState,
        motionConfidence: motion.motionConfidence,
        sensorSupport: motion.sensorSupport,
        smoothedLatitude:
          state.lastAccepted?.smoothedLatitude ?? obs.latitude,
        smoothedLongitude:
          state.lastAccepted?.smoothedLongitude ?? obs.longitude,
        distanceDeltaMeters: 0,
        impliedSpeedMps: 0,
        routeDecision: 'rejected-outlier',
        segmentBreak: false,
      };
    }
    state.lastRawTimestampMs = obs.timestamp;

    // 3. Stale location fix check
    if (
      typeof obs.locationAgeMs === 'number' &&
      Number.isFinite(obs.locationAgeMs) &&
      obs.locationAgeMs > MAX_STALE_AGE_MS
    ) {
      return {
        validationState: 'rejected',
        rejectionReason: 'stale-fix',
        movementState: state.movementState,
        motionConfidence: motion.motionConfidence,
        sensorSupport: motion.sensorSupport,
        smoothedLatitude:
          state.lastAccepted?.smoothedLatitude ?? obs.latitude,
        smoothedLongitude:
          state.lastAccepted?.smoothedLongitude ?? obs.longitude,
        distanceDeltaMeters: 0,
        impliedSpeedMps: 0,
        routeDecision: 'rejected-outlier',
        segmentBreak: false,
      };
    }

    const provider = (obs.provider ?? '').toLowerCase().trim();
    const isNetworkProvider = provider === 'network';
    const isGpsProvider = provider === 'gps' || provider === '';
    const accuracy =
      typeof obs.accuracyMeters === 'number' &&
      Number.isFinite(obs.accuracyMeters) &&
      obs.accuracyMeters >= 0
        ? obs.accuracyMeters
        : null;

    if (isGpsProvider && accuracy !== null && accuracy <= MAX_ACCEPTABLE_ACCURACY_M) {
      state.lastGpsFixTimestampMs = obs.timestamp;
    }

    // 4. Reject coarse network-provider fixes that alternate with GPS and cause stationary triangles
    if (isNetworkProvider) {
      const gpsRecentlyActive =
        obs.timestamp - state.lastGpsFixTimestampMs <= 45_000 ||
        state.lastAcceptedProviderWasGps;
      if (
        gpsRecentlyActive ||
        accuracy === null ||
        accuracy > MAX_NETWORK_PROVIDER_ACCURACY_M
      ) {
        return {
          validationState: 'rejected',
          rejectionReason: 'network-provider',
          movementState: state.movementState,
          motionConfidence: motion.motionConfidence,
          sensorSupport: motion.sensorSupport,
          smoothedLatitude:
            state.lastAccepted?.smoothedLatitude ?? obs.latitude,
          smoothedLongitude:
            state.lastAccepted?.smoothedLongitude ?? obs.longitude,
          distanceDeltaMeters: 0,
          impliedSpeedMps: 0,
          routeDecision: 'rejected-outlier',
          segmentBreak: false,
        };
      }
    }

    // 5. Reject missing or overly coarse GPS horizontal accuracy
    if (accuracy === null || accuracy > MAX_ACCEPTABLE_ACCURACY_M) {
      return {
        validationState: 'rejected',
        rejectionReason: 'coarse-accuracy',
        movementState: state.movementState,
        motionConfidence: motion.motionConfidence,
        sensorSupport: motion.sensorSupport,
        smoothedLatitude:
          state.lastAccepted?.smoothedLatitude ?? obs.latitude,
        smoothedLongitude:
          state.lastAccepted?.smoothedLongitude ?? obs.longitude,
        distanceDeltaMeters: 0,
        impliedSpeedMps: 0,
        routeDecision: 'rejected-outlier',
        segmentBreak: false,
      };
    }

    // 6. Time-gap boundary (> 60s without accepted fix) resets anchor & Kalman so no phantom chord forms
    if (
      state.lastAccepted &&
      obs.timestamp - state.lastAccepted.timestamp > MAX_ROUTE_GAP_MS
    ) {
      state.movementState = 'stationary';
      state.lastAccepted = null;
      state.stationaryAnchor = null;
      state.stationaryCandidate = null;
      state.pendingJump = null;
      state.lowMotionAnchor = null;
      state.kalman = null;
      segmentBreak = true;
    }

    // 7. Initial Anchor for segment / post-gap
    if (!state.lastAccepted) {
      const cosLat = Math.max(0.15, Math.cos(obs.latitude * RAD_PER_DEG));
      state.kalman = {
        refLat: obs.latitude,
        refLng: obs.longitude,
        cosLat,
        xMeters: 0,
        yMeters: 0,
        varX: Math.max(16, Math.min(400, accuracy * accuracy)),
        varY: Math.max(16, Math.min(400, accuracy * accuracy)),
        lastTimestampMs: obs.timestamp,
      };
      state.stationaryAnchor = {
        latitude: obs.latitude,
        longitude: obs.longitude,
        timestamp: obs.timestamp,
      };
      state.lowMotionAnchor = {
        latitude: obs.latitude,
        longitude: obs.longitude,
        timestamp: obs.timestamp,
      };
      state.lastAccepted = {
        latitude: obs.latitude,
        longitude: obs.longitude,
        smoothedLatitude: obs.latitude,
        smoothedLongitude: obs.longitude,
        timestamp: obs.timestamp,
        bearingDeg:
          typeof obs.headingDegrees === 'number' &&
          Number.isFinite(obs.headingDegrees)
            ? obs.headingDegrees
            : null,
      };
      state.lastAcceptedProviderWasGps = isGpsProvider;

      return {
        validationState: 'accepted',
        rejectionReason: null,
        movementState: 'stationary',
        motionConfidence: motion.motionConfidence,
        sensorSupport: motion.sensorSupport,
        smoothedLatitude: obs.latitude,
        smoothedLongitude: obs.longitude,
        distanceDeltaMeters: 0,
        impliedSpeedMps: 0,
        routeDecision: segmentBreak ? 'new-segment-after-gap' : 'anchor-point',
        segmentBreak,
      };
    }

    const prevAccepted = state.lastAccepted;
    const dtMs = obs.timestamp - prevAccepted.timestamp;
    const dtSec = Math.max(0.1, dtMs / 1000);
    const distFromPrev = computeHaversineMeters(
      prevAccepted.latitude,
      prevAccepted.longitude,
      obs.latitude,
      obs.longitude,
    );
    const impliedSpeed = distFromPrev / dtSec;
    const rawSpeedValid =
      typeof obs.speedMps === 'number' &&
      Number.isFinite(obs.speedMps) &&
      obs.speedMps >= 0;
    const imuActive =
      motion.sensorSupport !== 'gps-only' &&
      motion.sampleCount > 0 &&
      motion.accelPeak >= 0.45 &&
      motion.motionConfidence >= 0.28;

    // 8. Reject extreme physical teleportation outliers immediately
    if (distFromPrev > 45 && impliedSpeed > MAX_PLAUSIBLE_SPEED_MPS) {
      return {
        validationState: 'rejected',
        rejectionReason: 'gps-jump-outlier',
        movementState: state.movementState,
        motionConfidence: motion.motionConfidence,
        sensorSupport: motion.sensorSupport,
        smoothedLatitude: prevAccepted.smoothedLatitude,
        smoothedLongitude: prevAccepted.smoothedLongitude,
        distanceDeltaMeters: 0,
        impliedSpeedMps: impliedSpeed,
        routeDecision: 'rejected-outlier',
        segmentBreak: false,
      };
    }

    // 9. Handle previously held suspicious jump verification (boomerang detection)
    if (state.pendingJump) {
      const distBackToAccepted = distFromPrev;
      const distToJump = computeHaversineMeters(
        state.pendingJump.latitude,
        state.pendingJump.longitude,
        obs.latitude,
        obs.longitude,
      );
      const jumpDtSec = Math.max(
        0.1,
        (obs.timestamp - state.pendingJump.timestamp) / 1000,
      );
      const speedFromJump = distToJump / jumpDtSec;

      if (distBackToAccepted <= Math.max(22, 1.5 * accuracy)) {
        // Snapped right back near pre-jump position -> boomerang outlier confirmed
        state.pendingJump = null;
        return {
          validationState: 'rejected',
          rejectionReason: 'boomerang-spike',
          movementState: state.movementState,
          motionConfidence: motion.motionConfidence,
          sensorSupport: motion.sensorSupport,
          smoothedLatitude: prevAccepted.smoothedLatitude,
          smoothedLongitude: prevAccepted.smoothedLongitude,
          distanceDeltaMeters: 0,
          impliedSpeedMps: impliedSpeed,
          routeDecision: 'rejected-outlier',
          segmentBreak: false,
        };
      }

      if (speedFromJump <= 32 && distToJump <= distBackToAccepted * 0.65) {
        // Trajectory stayed at the new region coherently -> legitimate fast move; promote to moving
        state.pendingJump = null;
        state.movementState = 'moving';
      } else {
        state.pendingJump = null;
        return {
          validationState: 'rejected',
          rejectionReason: 'gps-jump-outlier',
          movementState: state.movementState,
          motionConfidence: motion.motionConfidence,
          sensorSupport: motion.sensorSupport,
          smoothedLatitude: prevAccepted.smoothedLatitude,
          smoothedLongitude: prevAccepted.smoothedLongitude,
          distanceDeltaMeters: 0,
          impliedSpeedMps: impliedSpeed,
          routeDecision: 'rejected-outlier',
          segmentBreak: false,
        };
      }
    }

    // 10. Detect new suspect jumps lacking IMU/speed/trajectory corroboration
    const suspectJump =
      state.stationaryCandidate === null &&
      distFromPrev > 65 &&
      impliedSpeed > 26 &&
      (accuracy > 20 ||
        (!imuActive && (!rawSpeedValid || (obs.speedMps ?? 0) < 6.0)));

    if (suspectJump) {
      state.pendingJump = {
        latitude: obs.latitude,
        longitude: obs.longitude,
        timestamp: obs.timestamp,
        accuracyMeters: accuracy,
        distFromAccepted: distFromPrev,
      };
      return {
        validationState: 'uncertain',
        rejectionReason: 'pending-jump-verification',
        movementState: state.movementState,
        motionConfidence: motion.motionConfidence,
        sensorSupport: motion.sensorSupport,
        smoothedLatitude: prevAccepted.smoothedLatitude,
        smoothedLongitude: prevAccepted.smoothedLongitude,
        distanceDeltaMeters: 0,
        impliedSpeedMps: impliedSpeed,
        routeDecision: 'quarantined-pending',
        segmentBreak: false,
      };
    }

    // 11. Stationary Hysteresis State Machine
    if (state.movementState === 'stationary') {
      const anchor = state.stationaryAnchor ?? prevAccepted;
      const distFromAnchor = computeHaversineMeters(
        anchor.latitude,
        anchor.longitude,
        obs.latitude,
        obs.longitude,
      );
      const noiseGate = Math.max(10, Math.min(28, 1.35 * accuracy));

      if (motion.sensorSupport === 'gps-only' && accuracy > MAX_STATIONARY_EXIT_ACCURACY_GPS_ONLY_M) {
        return {
          validationState: 'rejected',
          rejectionReason: 'coarse-accuracy',
          movementState: 'stationary',
          motionConfidence: motion.motionConfidence,
          sensorSupport: motion.sensorSupport,
          smoothedLatitude: prevAccepted.smoothedLatitude,
          smoothedLongitude: prevAccepted.smoothedLongitude,
          distanceDeltaMeters: 0,
          impliedSpeedMps: impliedSpeed,
          routeDecision: 'rejected-outlier',
          segmentBreak: false,
        };
      }

      // Smooth vehicle velocity exception OR clear IMU movement
      const speedCorroborated =
        rawSpeedValid &&
        (obs.speedMps ?? 0) >= 1.5 &&
        accuracy <= 22 &&
        distFromAnchor >= noiseGate;

      let candidateConfirmed = false;
      if (distFromAnchor >= noiseGate && !imuActive && !speedCorroborated) {
        const cand = state.stationaryCandidate;
        if (cand) {
          const stepDist = computeHaversineMeters(
            cand.latitude,
            cand.longitude,
            obs.latitude,
            obs.longitude,
          );
          const candDtSec = Math.max(0.1, (obs.timestamp - cand.timestamp) / 1000);
          const candSpeed = stepDist / candDtSec;
          const b1 = computeBearingDegrees(
            anchor.latitude,
            anchor.longitude,
            cand.latitude,
            cand.longitude,
          );
          const b2 = computeBearingDegrees(
            cand.latitude,
            cand.longitude,
            obs.latitude,
            obs.longitude,
          );
          const bDiff = angularDiffDegrees(b1, b2);

          if (
            distFromAnchor > cand.distFromAnchor + 5.5 &&
            stepDist >= 4.5 &&
            candSpeed >= 0.65 &&
            candSpeed <= 42 &&
            bDiff <= 50 &&
            accuracy <= 22
          ) {
            // Consistent forward progression (slow walking or smooth vehicle) cleanly confirmed across fixes
            candidateConfirmed = true;
          } else if (distFromAnchor < noiseGate * 1.15) {
            state.stationaryCandidate = null;
            return {
              validationState: 'rejected',
              rejectionReason: 'boomerang-spike',
              movementState: 'stationary',
              motionConfidence: motion.motionConfidence,
              sensorSupport: motion.sensorSupport,
              smoothedLatitude: prevAccepted.smoothedLatitude,
              smoothedLongitude: prevAccepted.smoothedLongitude,
              distanceDeltaMeters: 0,
              impliedSpeedMps: impliedSpeed,
              routeDecision: 'rejected-outlier',
              segmentBreak: false,
            };
          }
        } else {
          state.stationaryCandidate = {
            latitude: obs.latitude,
            longitude: obs.longitude,
            timestamp: obs.timestamp,
            accuracyMeters: accuracy,
            distFromAnchor,
          };
          return {
            validationState: 'uncertain',
            rejectionReason: 'pending-motion-corroboration',
            movementState: 'stationary',
            motionConfidence: motion.motionConfidence,
            sensorSupport: motion.sensorSupport,
            smoothedLatitude: prevAccepted.smoothedLatitude,
            smoothedLongitude: prevAccepted.smoothedLongitude,
            distanceDeltaMeters: 0,
            impliedSpeedMps: impliedSpeed,
            routeDecision: 'quarantined-pending',
            segmentBreak: false,
          };
        }
      }

      const canExitStationary =
        distFromAnchor >= noiseGate &&
        (imuActive || speedCorroborated || candidateConfirmed);

      if (!canExitStationary) {
        if (distFromAnchor < noiseGate) {
          state.stationaryCandidate = null;
        }
        return {
          validationState: 'rejected',
          rejectionReason: 'stationary-drift',
          movementState: 'stationary',
          motionConfidence: motion.motionConfidence,
          sensorSupport: motion.sensorSupport,
          smoothedLatitude: prevAccepted.smoothedLatitude,
          smoothedLongitude: prevAccepted.smoothedLongitude,
          distanceDeltaMeters: 0,
          impliedSpeedMps: impliedSpeed,
          routeDecision: 'suppressed-stationary',
          segmentBreak: false,
        };
      }

      // Transition into active movement!
      state.movementState = 'moving';
      state.stationaryCandidate = null;
      state.lowMotionAnchor = {
        latitude: obs.latitude,
        longitude: obs.longitude,
        timestamp: obs.timestamp,
      };
    } else {
      // Currently MOVING: check for sustained low-motion dwell to re-enter stationary
      if (!state.lowMotionAnchor) {
        state.lowMotionAnchor = {
          latitude: obs.latitude,
          longitude: obs.longitude,
          timestamp: obs.timestamp,
        };
      } else {
        const dwellDist = computeHaversineMeters(
          state.lowMotionAnchor.latitude,
          state.lowMotionAnchor.longitude,
          obs.latitude,
          obs.longitude,
        );
        const lowImu =
          motion.sensorSupport === 'gps-only' ||
          motion.motionConfidence < 0.16;
        const lowReportedSpeed =
          !rawSpeedValid || (obs.speedMps ?? 0) < 0.55;

        if (dwellDist < 6.0 && lowImu && lowReportedSpeed) {
          if (obs.timestamp - state.lowMotionAnchor.timestamp >= STATIONARY_DWELL_REENTRY_MS) {
            state.movementState = 'stationary';
            state.stationaryAnchor = {
              latitude: prevAccepted.smoothedLatitude,
              longitude: prevAccepted.smoothedLongitude,
              timestamp: obs.timestamp,
            };
            return {
              validationState: 'rejected',
              rejectionReason: 'stationary-drift',
              movementState: 'stationary',
              motionConfidence: motion.motionConfidence,
              sensorSupport: motion.sensorSupport,
              smoothedLatitude: prevAccepted.smoothedLatitude,
              smoothedLongitude: prevAccepted.smoothedLongitude,
              distanceDeltaMeters: 0,
              impliedSpeedMps: impliedSpeed,
              routeDecision: 'suppressed-stationary',
              segmentBreak: false,
            };
          }
        } else {
          state.lowMotionAnchor = {
            latitude: obs.latitude,
            longitude: obs.longitude,
            timestamp: obs.timestamp,
          };
        }
      }

      // While moving smoothly, suppress sub-1.8m micro-jitter on degraded fixes without blocking genuine 0.7-0.9 m/s slow walking
      if (
        distFromPrev < 1.8 &&
        accuracy > 10 &&
        !imuActive &&
        (!rawSpeedValid || (obs.speedMps ?? 0) < 0.65)
      ) {
        return {
          validationState: 'rejected',
          rejectionReason: 'stationary-drift',
          movementState: state.movementState,
          motionConfidence: motion.motionConfidence,
          sensorSupport: motion.sensorSupport,
          smoothedLatitude: prevAccepted.smoothedLatitude,
          smoothedLongitude: prevAccepted.smoothedLongitude,
          distanceDeltaMeters: 0,
          impliedSpeedMps: impliedSpeed,
          routeDecision: 'suppressed-stationary',
          segmentBreak: false,
        };
      }
    }

    // 12. Lightweight 2D Local Tangent-Plane Kalman Filter (corner-preserving)
    const kalman = state.kalman!;
    const meas = latLngToLocalXY(
      obs.latitude,
      obs.longitude,
      kalman.refLat,
      kalman.refLng,
      kalman.cosLat,
    );

    const newBearing = computeBearingDegrees(
      prevAccepted.latitude,
      prevAccepted.longitude,
      obs.latitude,
      obs.longitude,
    );
    const significantBearingStep = distFromPrev >= Math.max(8, 1.3 * accuracy);
    const bearingTurnDeg =
      prevAccepted.bearingDeg !== null && significantBearingStep
        ? angularDiffDegrees(prevAccepted.bearingDeg, newBearing)
        : 0;
    const isSharpTurn =
      bearingTurnDeg >= 30 ||
      motion.gyroPeak >= 0.42 ||
      distFromPrev >= Math.max(14, 2.2 * accuracy);

    const kDt = Math.max(0.5, (obs.timestamp - kalman.lastTimestampMs) / 1000);
    // Process noise increases immediately on turns or rapid strides so 90° corners never get cut
    const qBase = isSharpTurn ? 26.0 : 2.6;
    const q = qBase * kDt;
    const r = isSharpTurn
      ? Math.max(2.0, accuracy * accuracy * 0.25)
      : Math.max(4.0, accuracy * accuracy * 0.72);

    const predVarX = kalman.varX + q;
    const predVarY = kalman.varY + q;
    const kx = predVarX / (predVarX + r);
    const ky = predVarY / (predVarY + r);

    kalman.xMeters = kalman.xMeters + kx * (meas.x - kalman.xMeters);
    kalman.yMeters = kalman.yMeters + ky * (meas.y - kalman.yMeters);
    kalman.varX = (1 - kx) * predVarX;
    kalman.varY = (1 - ky) * predVarY;
    kalman.lastTimestampMs = obs.timestamp;

    const smoothed = localXYToLatLng(
      kalman.xMeters,
      kalman.yMeters,
      kalman.refLat,
      kalman.refLng,
      kalman.cosLat,
    );

    const smoothedDist = computeHaversineMeters(
      prevAccepted.smoothedLatitude,
      prevAccepted.smoothedLongitude,
      smoothed.latitude,
      smoothed.longitude,
    );

    state.lastAccepted = {
      latitude: obs.latitude,
      longitude: obs.longitude,
      smoothedLatitude: smoothed.latitude,
      smoothedLongitude: smoothed.longitude,
      timestamp: obs.timestamp,
      bearingDeg: distFromPrev >= 3 ? newBearing : prevAccepted.bearingDeg,
    };
    state.lastAcceptedProviderWasGps = isGpsProvider;

    return {
      validationState: 'accepted',
      rejectionReason: null,
      movementState: state.movementState,
      motionConfidence: motion.motionConfidence,
      sensorSupport: motion.sensorSupport,
      smoothedLatitude: smoothed.latitude,
      smoothedLongitude: smoothed.longitude,
      distanceDeltaMeters: smoothedDist,
      impliedSpeedMps: impliedSpeed,
      routeDecision: segmentBreak ? 'new-segment-after-gap' : 'append-segment',
      segmentBreak,
    };
  }
}

export function evaluateGpsTrace(
  sessionId: string,
  observations: readonly RawGpsObservation[],
  imuSamples: readonly ImuSensorSample[] = [],
  options: { hasAccel?: boolean; hasGyro?: boolean } = {},
): EvaluatedGpsResult[] {
  const filter = new GpsPrecisionFilter();
  const hasAccel = options.hasAccel ?? imuSamples.length > 0;
  const hasGyro =
    options.hasGyro ??
    imuSamples.some((s) => s.gyroNorm !== null && Number.isFinite(s.gyroNorm));
  filter.setSensorCapabilities(hasAccel, hasGyro);

  let imuIdx = 0;
  const results: EvaluatedGpsResult[] = [];

  for (const obs of observations) {
    const obsNs =
      typeof obs.elapsedRealtimeNanos === 'number' &&
      Number.isFinite(obs.elapsedRealtimeNanos)
        ? obs.elapsedRealtimeNanos
        : obs.timestamp * 1_000_000;

    while (
      imuIdx < imuSamples.length &&
      imuSamples[imuIdx].timestampNs <= obsNs + FUSION_LOOKAHEAD_NS
    ) {
      filter.pushImuSample(imuSamples[imuIdx]);
      imuIdx++;
    }

    results.push(filter.evaluate(sessionId, obs));
  }

  return results;
}

export interface DiagnosticSampleInput {
  id?: string;
  segmentIndex: number;
  latitude: number;
  longitude: number;
  timestamp: number;
  accuracyMeters: number | null;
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

export interface GpsPrecisionDiagnosticEntry {
  index: number;
  sampleId: string | null;
  timestamp: number;
  segmentIndex: number;
  rawLatitude: number;
  rawLongitude: number;
  smoothedLatitude: number;
  smoothedLongitude: number;
  accuracyMeters: number | null;
  validationState: GpsValidationState;
  rejectionReason: string | null;
  distanceDeltaMeters: number;
  impliedSpeedMps: number;
  sensorSupport: SensorSupportMode;
  movementState: MovementState;
  motionConfidence: number | null;
  routeDecision: GpsRouteDecision;
}

export interface SessionPrecisionDiagnostics {
  totalRawFixes: number;
  acceptedCount: number;
  uncertainCount: number;
  rejectedCount: number;
  rawPathDistanceMeters: number;
  filteredRouteDistanceMeters: number;
  primarySensorSupport: SensorSupportMode;
  rejectionBreakdown: Record<string, number>;
  entries: GpsPrecisionDiagnosticEntry[];
}

export function buildSessionPrecisionDiagnostics(
  samples: readonly DiagnosticSampleInput[],
): SessionPrecisionDiagnostics {
  if (samples.length === 0) {
    return {
      totalRawFixes: 0,
      acceptedCount: 0,
      uncertainCount: 0,
      rejectedCount: 0,
      rawPathDistanceMeters: 0,
      filteredRouteDistanceMeters: 0,
      primarySensorSupport: 'gps-only',
      rejectionBreakdown: {},
      entries: [],
    };
  }

  const sorted = [...samples].sort((a, b) => {
    if (a.segmentIndex !== b.segmentIndex) return a.segmentIndex - b.segmentIndex;
    return a.timestamp - b.timestamp;
  });

  let acceptedCount = 0;
  let uncertainCount = 0;
  let rejectedCount = 0;
  let rawPathDistanceMeters = 0;
  let filteredRouteDistanceMeters = 0;
  const rejectionBreakdown: Record<string, number> = {};
  const sensorCounts: Record<SensorSupportMode, number> = {
    'accel-gyro': 0,
    'accel-only': 0,
    'gps-only': 0,
  };

  let prevAccepted: { lat: number; lng: number; ts: number; seg: number } | null = null;
  const entries: GpsPrecisionDiagnosticEntry[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    if (i > 0 && sorted[i - 1].segmentIndex === s.segmentIndex) {
      rawPathDistanceMeters += computeHaversineMeters(
        sorted[i - 1].latitude,
        sorted[i - 1].longitude,
        s.latitude,
        s.longitude,
      );
    }

    const vState: GpsValidationState = s.validationState ?? 'accepted';
    if (vState === 'accepted') acceptedCount++;
    else if (vState === 'uncertain') uncertainCount++;
    else rejectedCount++;

    const rej = s.rejectionReason ?? null;
    if (rej) {
      rejectionBreakdown[rej] = (rejectionBreakdown[rej] ?? 0) + 1;
    }

    const support: SensorSupportMode = s.sensorSupport ?? 'gps-only';
    sensorCounts[support]++;

    const smoothLat =
      typeof s.smoothedLatitude === 'number' && Number.isFinite(s.smoothedLatitude)
        ? s.smoothedLatitude
        : s.latitude;
    const smoothLng =
      typeof s.smoothedLongitude === 'number' && Number.isFinite(s.smoothedLongitude)
        ? s.smoothedLongitude
        : s.longitude;

    let distDelta =
      typeof s.distanceDeltaMeters === 'number' && Number.isFinite(s.distanceDeltaMeters)
        ? s.distanceDeltaMeters
        : 0;
    let speedMps =
      typeof s.impliedSpeedMps === 'number' && Number.isFinite(s.impliedSpeedMps)
        ? s.impliedSpeedMps
        : 0;

    if (prevAccepted && prevAccepted.seg === s.segmentIndex && s.timestamp > prevAccepted.ts) {
      const gapMs = s.timestamp - prevAccepted.ts;
      if (vState === 'accepted' && gapMs <= MAX_ROUTE_GAP_MS) {
        if (s.distanceDeltaMeters === undefined || s.distanceDeltaMeters === null) {
          distDelta = computeHaversineMeters(
            prevAccepted.lat,
            prevAccepted.lng,
            smoothLat,
            smoothLng,
          );
        }
        if (s.impliedSpeedMps === undefined || s.impliedSpeedMps === null) {
          speedMps =
            computeHaversineMeters(
              prevAccepted.lat,
              prevAccepted.lng,
              s.latitude,
              s.longitude,
            ) / Math.max(0.1, gapMs / 1000);
        }
      } else if (s.impliedSpeedMps === undefined || s.impliedSpeedMps === null) {
        speedMps =
          computeHaversineMeters(
            prevAccepted.lat,
            prevAccepted.lng,
            s.latitude,
            s.longitude,
          ) / Math.max(0.1, gapMs / 1000);
      }
    }

    const isGap =
      prevAccepted !== null &&
      (prevAccepted.seg !== s.segmentIndex ||
        s.timestamp - prevAccepted.ts > MAX_ROUTE_GAP_MS);

    let routeDecision: GpsRouteDecision;
    if (s.routeDecision) {
      routeDecision = s.routeDecision;
    } else if (vState === 'accepted') {
      routeDecision =
        prevAccepted === null
          ? 'anchor-point'
          : isGap
            ? 'new-segment-after-gap'
            : 'append-segment';
    } else if (vState === 'uncertain') {
      routeDecision = 'quarantined-pending';
    } else if (rej === 'stationary-drift') {
      routeDecision = 'suppressed-stationary';
    } else {
      routeDecision = 'rejected-outlier';
    }

    if (vState === 'accepted') {
      if (routeDecision === 'append-segment') {
        filteredRouteDistanceMeters += distDelta;
      }
      prevAccepted = {
        lat: smoothLat,
        lng: smoothLng,
        ts: s.timestamp,
        seg: s.segmentIndex,
      };
    }

    entries.push({
      index: i,
      sampleId: s.id ?? null,
      timestamp: s.timestamp,
      segmentIndex: s.segmentIndex,
      rawLatitude: s.latitude,
      rawLongitude: s.longitude,
      smoothedLatitude: smoothLat,
      smoothedLongitude: smoothLng,
      accuracyMeters: s.accuracyMeters,
      validationState: vState,
      rejectionReason: rej,
      distanceDeltaMeters: distDelta,
      impliedSpeedMps: speedMps,
      sensorSupport: support,
      movementState: s.movementState ?? 'uncertain',
      motionConfidence: s.motionConfidence ?? null,
      routeDecision,
    });
  }

  let primarySensorSupport: SensorSupportMode = 'gps-only';
  if (sensorCounts['accel-gyro'] >= sensorCounts['accel-only'] && sensorCounts['accel-gyro'] > 0) {
    primarySensorSupport = 'accel-gyro';
  } else if (sensorCounts['accel-only'] > 0) {
    primarySensorSupport = 'accel-only';
  }

  return {
    totalRawFixes: sorted.length,
    acceptedCount,
    uncertainCount,
    rejectedCount,
    rawPathDistanceMeters,
    filteredRouteDistanceMeters,
    primarySensorSupport,
    rejectionBreakdown,
    entries,
  };
}
