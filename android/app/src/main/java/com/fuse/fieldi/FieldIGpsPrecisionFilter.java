package com.fuse.fieldi;

import android.location.Location;
import android.os.SystemClock;
import androidx.annotation.Nullable;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Real-time per-session GPS validation, stationary drift suppression, jump/boomerang
 * detection, and corner-preserving 2D Kalman smoothing for native background recording.
 */
final class FieldIGpsPrecisionFilter {
    private static final double EARTH_RADIUS_M = 6_371_000.0;
    private static final double RAD_PER_DEG = Math.PI / 180.0;
    private static final double DEG_PER_RAD = 180.0 / Math.PI;

    private static final double MAX_ACCEPTABLE_ACCURACY_M = 35.0;
    private static final double MAX_STATIONARY_EXIT_ACCURACY_GPS_ONLY_M = 25.0;
    private static final double MAX_NETWORK_ACCURACY_M = 22.0;
    private static final long MAX_STALE_AGE_MS = 10_000L;
    private static final long MAX_ROUTE_GAP_MS = 60_000L;
    private static final double MAX_PLAUSIBLE_SPEED_MPS = 45.0;
    private static final long STATIONARY_DWELL_REENTRY_MS = 12_000L;

    static final class EvaluationResult {
        final String validationState;
        @Nullable final String rejectionReason;
        final String movementState;
        final double motionConfidence;
        final String sensorSupport;
        final double smoothedLatitude;
        final double smoothedLongitude;
        final double distanceDeltaMeters;
        final double impliedSpeedMps;
        final String routeDecision;

        EvaluationResult(
            String validationState,
            @Nullable String rejectionReason,
            String movementState,
            double motionConfidence,
            String sensorSupport,
            double smoothedLatitude,
            double smoothedLongitude,
            double distanceDeltaMeters,
            double impliedSpeedMps,
            String routeDecision
        ) {
            this.validationState = validationState;
            this.rejectionReason = rejectionReason;
            this.movementState = movementState;
            this.motionConfidence = motionConfidence;
            this.sensorSupport = sensorSupport;
            this.smoothedLatitude = smoothedLatitude;
            this.smoothedLongitude = smoothedLongitude;
            this.distanceDeltaMeters = distanceDeltaMeters;
            this.impliedSpeedMps = impliedSpeedMps;
            this.routeDecision = routeDecision;
        }
    }

    private static final class SessionState {
        int segmentIndex = 0;
        String movementState = "stationary";
        long lastRawTimestampMs = Long.MIN_VALUE;

        boolean hasAccepted = false;
        double lastAccLat;
        double lastAccLng;
        double lastSmoothLat;
        double lastSmoothLng;
        long lastAccTs;
        double lastBearingDeg = Double.NaN;
        boolean lastAcceptedProviderWasGps = false;
        long lastGpsFixTs = Long.MIN_VALUE;

        boolean hasAnchor = false;
        double anchorLat;
        double anchorLng;

        boolean hasCandidate = false;
        double candLat;
        double candLng;
        long candTs;
        double candDistFromAnchor;

        boolean hasPendingJump = false;
        double jumpLat;
        double jumpLng;
        long jumpTs;

        boolean hasLowMotionAnchor = false;
        double lowLat;
        double lowLng;
        long lowTs;

        boolean hasKalman = false;
        double refLat;
        double refLng;
        double cosLat;
        double xM;
        double yM;
        double varX;
        double varY;
        long kalmanTs;
    }

    private final ConcurrentHashMap<String, SessionState> sessions = new ConcurrentHashMap<>();

    void resetSession(String sessionId) {
        if (sessionId != null) {
            sessions.remove(sessionId);
        }
    }

    void clearAll() {
        sessions.clear();
    }

    EvaluationResult evaluate(
        String sessionId,
        int segmentIndex,
        Location location,
        FieldISensorFusionTracker.MotionSummary motion
    ) {
        double lat = location.getLatitude();
        double lng = location.getLongitude();
        long timestamp = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();

        if (
            !Double.isFinite(lat)
                || !Double.isFinite(lng)
                || lat < -90.0
                || lat > 90.0
                || lng < -180.0
                || lng > 180.0
                || (Math.abs(lat) < 0.0001 && Math.abs(lng) < 0.0001)
        ) {
            return new EvaluationResult(
                "rejected",
                "invalid-coordinates",
                "uncertain",
                motion.motionConfidence,
                motion.sensorSupport,
                Double.isFinite(lat) ? lat : 0.0,
                Double.isFinite(lng) ? lng : 0.0,
                0.0,
                0.0,
                "rejected-outlier"
            );
        }

        SessionState s = sessions.computeIfAbsent(sessionId, k -> new SessionState());
        synchronized (s) {
            boolean segmentBreak = false;
            if (segmentIndex != s.segmentIndex) {
                resetForNewSegment(s, segmentIndex);
                segmentBreak = true;
            }

            if (timestamp <= s.lastRawTimestampMs) {
                return rejected("non-monotonic-timestamp", s, motion, lat, lng, 0.0, "rejected-outlier");
            }
            s.lastRawTimestampMs = timestamp;

            long elapsedNs = location.getElapsedRealtimeNanos();
            if (elapsedNs > 0L) {
                long ageMs = Math.max(0L, (SystemClock.elapsedRealtimeNanos() - elapsedNs) / 1_000_000L);
                if (ageMs > MAX_STALE_AGE_MS) {
                    return rejected("stale-fix", s, motion, lat, lng, 0.0, "rejected-outlier");
                }
            }

            String provider = location.getProvider() == null ? "" : location.getProvider().toLowerCase().trim();
            boolean isNetwork = "network".equals(provider);
            boolean isGps = "gps".equals(provider) || provider.isEmpty();

            Double accuracy = (location.hasAccuracy() && Float.isFinite(location.getAccuracy()) && location.getAccuracy() >= 0f)
                ? (double) location.getAccuracy()
                : null;

            if (isGps && accuracy != null && accuracy <= MAX_ACCEPTABLE_ACCURACY_M) {
                s.lastGpsFixTs = timestamp;
            }

            if (isNetwork) {
                boolean gpsRecent = (timestamp - s.lastGpsFixTs) <= 45_000L || s.lastAcceptedProviderWasGps;
                if (gpsRecent || accuracy == null || accuracy > MAX_NETWORK_ACCURACY_M) {
                    return rejected("network-provider", s, motion, lat, lng, 0.0, "rejected-outlier");
                }
            }

            if (accuracy == null || accuracy > MAX_ACCEPTABLE_ACCURACY_M) {
                return rejected("coarse-accuracy", s, motion, lat, lng, 0.0, "rejected-outlier");
            }

            if (s.hasAccepted && (timestamp - s.lastAccTs) > MAX_ROUTE_GAP_MS) {
                resetForNewSegment(s, segmentIndex);
                segmentBreak = true;
            }

            if (!s.hasAccepted) {
                initAnchor(s, lat, lng, timestamp, accuracy, location.hasBearing() ? location.getBearing() : Double.NaN, isGps);
                return new EvaluationResult(
                    "accepted",
                    null,
                    "stationary",
                    motion.motionConfidence,
                    motion.sensorSupport,
                    lat,
                    lng,
                    0.0,
                    0.0,
                    segmentBreak ? "new-segment-after-gap" : "anchor-point"
                );
            }

            double distFromPrev = haversine(s.lastAccLat, s.lastAccLng, lat, lng);
            double dtSec = Math.max(0.1, (timestamp - s.lastAccTs) / 1000.0);
            double impliedSpeed = distFromPrev / dtSec;
            boolean hasSpeed = location.hasSpeed() && Float.isFinite(location.getSpeed()) && location.getSpeed() >= 0f;
            double reportedSpeed = hasSpeed ? location.getSpeed() : -1.0;
            boolean imuActive = !"gps-only".equals(motion.sensorSupport)
                && motion.sampleCount > 0
                && motion.accelPeak >= 0.45
                && motion.motionConfidence >= 0.28;

            if (distFromPrev > 45.0 && impliedSpeed > MAX_PLAUSIBLE_SPEED_MPS) {
                return rejected("gps-jump-outlier", s, motion, lat, lng, impliedSpeed, "rejected-outlier");
            }

            if (s.hasPendingJump) {
                double distFromJump = haversine(s.jumpLat, s.jumpLng, lat, lng);
                double jumpDt = Math.max(0.1, (timestamp - s.jumpTs) / 1000.0);
                double jumpSpeed = distFromJump / jumpDt;

                if (distFromPrev <= Math.max(22.0, 1.5 * accuracy)) {
                    s.hasPendingJump = false;
                    return rejected("boomerang-spike", s, motion, lat, lng, impliedSpeed, "rejected-outlier");
                }
                if (jumpSpeed <= 32.0 && distFromJump <= distFromPrev * 0.65) {
                    s.hasPendingJump = false;
                    s.movementState = "moving";
                } else {
                    s.hasPendingJump = false;
                    return rejected("gps-jump-outlier", s, motion, lat, lng, impliedSpeed, "rejected-outlier");
                }
            }

            boolean suspectJump = !s.hasCandidate
                && distFromPrev > 65.0
                && impliedSpeed > 26.0
                && (accuracy > 20.0 || (!imuActive && reportedSpeed < 6.0));
            if (suspectJump) {
                s.hasPendingJump = true;
                s.jumpLat = lat;
                s.jumpLng = lng;
                s.jumpTs = timestamp;
                return new EvaluationResult(
                    "uncertain",
                    "pending-jump-verification",
                    s.movementState,
                    motion.motionConfidence,
                    motion.sensorSupport,
                    s.lastSmoothLat,
                    s.lastSmoothLng,
                    0.0,
                    impliedSpeed,
                    "quarantined-pending"
                );
            }

            if ("stationary".equals(s.movementState)) {
                double anchorLat = s.hasAnchor ? s.anchorLat : s.lastAccLat;
                double anchorLng = s.hasAnchor ? s.anchorLng : s.lastAccLng;
                double distFromAnchor = haversine(anchorLat, anchorLng, lat, lng);
                double noiseGate = Math.max(10.0, Math.min(28.0, 1.35 * accuracy));

                if ("gps-only".equals(motion.sensorSupport) && accuracy > MAX_STATIONARY_EXIT_ACCURACY_GPS_ONLY_M) {
                    return rejected("coarse-accuracy", s, motion, lat, lng, impliedSpeed, "rejected-outlier");
                }

                boolean speedCorroborated = reportedSpeed >= 1.5 && accuracy <= 22.0 && distFromAnchor >= noiseGate;
                boolean candidateConfirmed = false;

                if (distFromAnchor >= noiseGate && !imuActive && !speedCorroborated) {
                    if (s.hasCandidate) {
                        double stepDist = haversine(s.candLat, s.candLng, lat, lng);
                        double candDt = Math.max(0.1, (timestamp - s.candTs) / 1000.0);
                        double candSpeed = stepDist / candDt;
                        double b1 = bearing(anchorLat, anchorLng, s.candLat, s.candLng);
                        double b2 = bearing(s.candLat, s.candLng, lat, lng);
                        double bDiff = angleDiff(b1, b2);

                        if (
                            distFromAnchor > s.candDistFromAnchor + 5.5
                                && stepDist >= 4.5
                                && candSpeed >= 0.65
                                && candSpeed <= 42.0
                                && bDiff <= 50.0
                                && accuracy <= 22.0
                        ) {
                            candidateConfirmed = true;
                        } else if (distFromAnchor < noiseGate * 1.15) {
                            s.hasCandidate = false;
                            return rejected("boomerang-spike", s, motion, lat, lng, impliedSpeed, "rejected-outlier");
                        }
                    } else {
                        s.hasCandidate = true;
                        s.candLat = lat;
                        s.candLng = lng;
                        s.candTs = timestamp;
                        s.candDistFromAnchor = distFromAnchor;
                        return new EvaluationResult(
                            "uncertain",
                            "pending-motion-corroboration",
                            "stationary",
                            motion.motionConfidence,
                            motion.sensorSupport,
                            s.lastSmoothLat,
                            s.lastSmoothLng,
                            0.0,
                            impliedSpeed,
                            "quarantined-pending"
                        );
                    }
                }

                boolean canExit = distFromAnchor >= noiseGate && (imuActive || speedCorroborated || candidateConfirmed);
                if (!canExit) {
                    if (distFromAnchor < noiseGate) {
                        s.hasCandidate = false;
                    }
                    return rejected("stationary-drift", s, motion, lat, lng, impliedSpeed, "suppressed-stationary");
                }

                s.movementState = "moving";
                s.hasCandidate = false;
                s.hasLowMotionAnchor = true;
                s.lowLat = lat;
                s.lowLng = lng;
                s.lowTs = timestamp;
            } else {
                if (!s.hasLowMotionAnchor) {
                    s.hasLowMotionAnchor = true;
                    s.lowLat = lat;
                    s.lowLng = lng;
                    s.lowTs = timestamp;
                } else {
                    double dwellDist = haversine(s.lowLat, s.lowLng, lat, lng);
                    boolean lowImu = "gps-only".equals(motion.sensorSupport) || motion.motionConfidence < 0.16;
                    boolean lowSpeed = reportedSpeed < 0.55;
                    if (dwellDist < 6.0 && lowImu && lowSpeed) {
                        if (timestamp - s.lowTs >= STATIONARY_DWELL_REENTRY_MS) {
                            s.movementState = "stationary";
                            s.hasAnchor = true;
                            s.anchorLat = s.lastSmoothLat;
                            s.anchorLng = s.lastSmoothLng;
                            return rejected("stationary-drift", s, motion, lat, lng, impliedSpeed, "suppressed-stationary");
                        }
                    } else {
                        s.lowLat = lat;
                        s.lowLng = lng;
                        s.lowTs = timestamp;
                    }
                }

                if (distFromPrev < 1.8 && accuracy > 10.0 && !imuActive && reportedSpeed < 0.65) {
                    return rejected("stationary-drift", s, motion, lat, lng, impliedSpeed, "suppressed-stationary");
                }
            }

            // Corner-preserving 2D Kalman Filter
            double measX = (lng - s.refLng) * RAD_PER_DEG * EARTH_RADIUS_M * s.cosLat;
            double measY = (lat - s.refLat) * RAD_PER_DEG * EARTH_RADIUS_M;

            double newBearing = bearing(s.lastAccLat, s.lastAccLng, lat, lng);
            boolean significantBearingStep = distFromPrev >= Math.max(8.0, 1.3 * accuracy);
            double turnDeg = (!Double.isNaN(s.lastBearingDeg) && significantBearingStep)
                ? angleDiff(s.lastBearingDeg, newBearing)
                : 0.0;
            boolean sharpTurn = turnDeg >= 30.0 || motion.gyroPeak >= 0.42 || distFromPrev >= Math.max(14.0, 2.2 * accuracy);

            double kDt = Math.max(0.5, (timestamp - s.kalmanTs) / 1000.0);
            double q = (sharpTurn ? 26.0 : 2.6) * kDt;
            double r = sharpTurn
                ? Math.max(2.0, accuracy * accuracy * 0.25)
                : Math.max(4.0, accuracy * accuracy * 0.72);

            double predVarX = s.varX + q;
            double predVarY = s.varY + q;
            double kx = predVarX / (predVarX + r);
            double ky = predVarY / (predVarY + r);

            s.xM = s.xM + kx * (measX - s.xM);
            s.yM = s.yM + ky * (measY - s.yM);
            s.varX = (1.0 - kx) * predVarX;
            s.varY = (1.0 - ky) * predVarY;
            s.kalmanTs = timestamp;

            double smoothLat = s.refLat + (s.yM / EARTH_RADIUS_M) * DEG_PER_RAD;
            double smoothLng = s.refLng + (s.xM / (EARTH_RADIUS_M * Math.max(0.15, s.cosLat))) * DEG_PER_RAD;

            double smoothedDist = haversine(s.lastSmoothLat, s.lastSmoothLng, smoothLat, smoothLng);

            s.lastAccLat = lat;
            s.lastAccLng = lng;
            s.lastSmoothLat = smoothLat;
            s.lastSmoothLng = smoothLng;
            s.lastAccTs = timestamp;
            if (distFromPrev >= 3.0) {
                s.lastBearingDeg = newBearing;
            }
            s.lastAcceptedProviderWasGps = isGps;

            return new EvaluationResult(
                "accepted",
                null,
                s.movementState,
                motion.motionConfidence,
                motion.sensorSupport,
                smoothLat,
                smoothLng,
                smoothedDist,
                impliedSpeed,
                segmentBreak ? "new-segment-after-gap" : "append-segment"
            );
        }
    }

    private static void resetForNewSegment(SessionState s, int segmentIndex) {
        s.segmentIndex = segmentIndex;
        s.movementState = "stationary";
        s.hasAccepted = false;
        s.hasAnchor = false;
        s.hasCandidate = false;
        s.hasPendingJump = false;
        s.hasLowMotionAnchor = false;
        s.hasKalman = false;
    }

    private static void initAnchor(
        SessionState s,
        double lat,
        double lng,
        long timestamp,
        double accuracy,
        double bearingDeg,
        boolean isGps
    ) {
        s.refLat = lat;
        s.refLng = lng;
        s.cosLat = Math.max(0.15, Math.cos(lat * RAD_PER_DEG));
        s.xM = 0.0;
        s.yM = 0.0;
        double varInit = Math.max(16.0, Math.min(400.0, accuracy * accuracy));
        s.varX = varInit;
        s.varY = varInit;
        s.kalmanTs = timestamp;
        s.hasKalman = true;

        s.hasAnchor = true;
        s.anchorLat = lat;
        s.anchorLng = lng;

        s.hasLowMotionAnchor = true;
        s.lowLat = lat;
        s.lowLng = lng;
        s.lowTs = timestamp;

        s.hasAccepted = true;
        s.lastAccLat = lat;
        s.lastAccLng = lng;
        s.lastSmoothLat = lat;
        s.lastSmoothLng = lng;
        s.lastAccTs = timestamp;
        s.lastBearingDeg = bearingDeg;
        s.lastAcceptedProviderWasGps = isGps;
    }

    private static EvaluationResult rejected(
        String reason,
        SessionState s,
        FieldISensorFusionTracker.MotionSummary motion,
        double fallbackLat,
        double fallbackLng,
        double impliedSpeedMps,
        String routeDecision
    ) {
        return new EvaluationResult(
            "rejected",
            reason,
            s.movementState,
            motion.motionConfidence,
            motion.sensorSupport,
            s.hasAccepted ? s.lastSmoothLat : fallbackLat,
            s.hasAccepted ? s.lastSmoothLng : fallbackLng,
            0.0,
            impliedSpeedMps,
            routeDecision
        );
    }

    private static double haversine(double lat1, double lng1, double lat2, double lng2) {
        double dLat = (lat2 - lat1) * RAD_PER_DEG;
        double dLng = (lng2 - lng1) * RAD_PER_DEG;
        double a = Math.sin(dLat / 2.0) * Math.sin(dLat / 2.0)
            + Math.cos(lat1 * RAD_PER_DEG) * Math.cos(lat2 * RAD_PER_DEG)
            * Math.sin(dLng / 2.0) * Math.sin(dLng / 2.0);
        double c = 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a));
        return EARTH_RADIUS_M * c;
    }

    private static double bearing(double lat1, double lng1, double lat2, double lng2) {
        double phi1 = lat1 * RAD_PER_DEG;
        double phi2 = lat2 * RAD_PER_DEG;
        double dLambda = (lng2 - lng1) * RAD_PER_DEG;
        double y = Math.sin(dLambda) * Math.cos(phi2);
        double x = Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
        double deg = (Math.atan2(y, x) * DEG_PER_RAD + 360.0) % 360.0;
        return Double.isFinite(deg) ? deg : 0.0;
    }

    private static double angleDiff(double a, double b) {
        return Math.abs(((a - b + 540.0) % 360.0) - 180.0);
    }
}
