package com.fuse.fieldi;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.SystemClock;
import androidx.annotation.Nullable;

/**
 * Shared low-overhead inertial sensor tracker for timestamp-aligned GPS fusion.
 * Registers accelerometer + gyroscope listeners ONLY while at least one recording
 * session is active, and falls back gracefully to linear-accel-only or gps-only
 * modes when hardware sensors are unavailable.
 */
final class FieldISensorFusionTracker implements SensorEventListener {
    private static final int BUFFER_CAPACITY = 900;
    private static final long LOOKBACK_NS = 3_000_000_000L;
    private static final long LOOKAHEAD_NS = 800_000_000L;

    static final class MotionSummary {
        final int sampleCount;
        final double accelPeak;
        final double accelStdDev;
        final double gyroPeak;
        final double motionConfidence;
        final String sensorSupport;

        MotionSummary(
            int sampleCount,
            double accelPeak,
            double accelStdDev,
            double gyroPeak,
            double motionConfidence,
            String sensorSupport
        ) {
            this.sampleCount = sampleCount;
            this.accelPeak = accelPeak;
            this.accelStdDev = accelStdDev;
            this.gyroPeak = gyroPeak;
            this.motionConfidence = motionConfidence;
            this.sensorSupport = sensorSupport;
        }
    }

    private final SensorManager sensorManager;
    @Nullable private final Sensor linearAccelSensor;
    @Nullable private final Sensor rawAccelSensor;
    @Nullable private final Sensor gyroSensor;

    private final boolean usingLinearAccel;
    private final boolean hasAccelHardware;
    private final boolean hasGyroHardware;

    private final Object bufferLock = new Object();
    private final long[] accelTsNs = new long[BUFFER_CAPACITY];
    private final float[] accelNorms = new float[BUFFER_CAPACITY];
    private int accelWriteIdx = 0;
    private int accelSize = 0;

    private final long[] gyroTsNs = new long[BUFFER_CAPACITY];
    private final float[] gyroNorms = new float[BUFFER_CAPACITY];
    private int gyroWriteIdx = 0;
    private int gyroSize = 0;

    private final float[] gravity = new float[] {0f, 0f, 0f};
    private boolean gravityInitialized = false;
    private boolean registered = false;

    FieldISensorFusionTracker(Context context) {
        sensorManager = (SensorManager) context.getApplicationContext().getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            linearAccelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION);
            rawAccelSensor = linearAccelSensor == null
                ? sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
                : null;
            gyroSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
        } else {
            linearAccelSensor = null;
            rawAccelSensor = null;
            gyroSensor = null;
        }
        usingLinearAccel = linearAccelSensor != null;
        hasAccelHardware = linearAccelSensor != null || rawAccelSensor != null;
        hasGyroHardware = gyroSensor != null;
    }

    synchronized void setActive(boolean active) {
        if (active == registered) return;
        if (sensorManager == null || !hasAccelHardware) {
            registered = false;
            return;
        }
        if (active) {
            Sensor accel = linearAccelSensor != null ? linearAccelSensor : rawAccelSensor;
            if (accel != null) {
                sensorManager.registerListener(this, accel, SensorManager.SENSOR_DELAY_UI);
            }
            if (gyroSensor != null) {
                sensorManager.registerListener(this, gyroSensor, SensorManager.SENSOR_DELAY_UI);
            }
            gravityInitialized = false;
            registered = true;
        } else {
            sensorManager.unregisterListener(this);
            registered = false;
        }
    }

    void destroy() {
        setActive(false);
        synchronized (bufferLock) {
            accelSize = 0;
            accelWriteIdx = 0;
            gyroSize = 0;
            gyroWriteIdx = 0;
        }
    }

    String getSensorSupportMode() {
        if (!hasAccelHardware) return "gps-only";
        return hasGyroHardware ? "accel-gyro" : "accel-only";
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event == null || event.values == null || event.values.length < 3) return;
        int type = event.sensor.getType();
        long tsNs = event.timestamp > 0L ? event.timestamp : SystemClock.elapsedRealtimeNanos();

        if (type == Sensor.TYPE_LINEAR_ACCELERATION) {
            float mag = (float) Math.sqrt(
                event.values[0] * event.values[0]
                    + event.values[1] * event.values[1]
                    + event.values[2] * event.values[2]
            );
            pushAccel(tsNs, mag);
        } else if (type == Sensor.TYPE_ACCELEROMETER && !usingLinearAccel) {
            final float alpha = 0.8f;
            if (!gravityInitialized) {
                gravity[0] = event.values[0];
                gravity[1] = event.values[1];
                gravity[2] = event.values[2];
                gravityInitialized = true;
            } else {
                gravity[0] = alpha * gravity[0] + (1f - alpha) * event.values[0];
                gravity[1] = alpha * gravity[1] + (1f - alpha) * event.values[1];
                gravity[2] = alpha * gravity[2] + (1f - alpha) * event.values[2];
            }
            float lx = event.values[0] - gravity[0];
            float ly = event.values[1] - gravity[1];
            float lz = event.values[2] - gravity[2];
            float mag = (float) Math.sqrt(lx * lx + ly * ly + lz * lz);
            pushAccel(tsNs, mag);
        } else if (type == Sensor.TYPE_GYROSCOPE) {
            float mag = (float) Math.sqrt(
                event.values[0] * event.values[0]
                    + event.values[1] * event.values[1]
                    + event.values[2] * event.values[2]
            );
            pushGyro(tsNs, mag);
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // No action required; sample magnitude calculations remain invariant
    }

    private void pushAccel(long tsNs, float mag) {
        if (!Float.isFinite(mag)) return;
        synchronized (bufferLock) {
            accelTsNs[accelWriteIdx] = tsNs;
            accelNorms[accelWriteIdx] = mag;
            accelWriteIdx = (accelWriteIdx + 1) % BUFFER_CAPACITY;
            if (accelSize < BUFFER_CAPACITY) accelSize++;
        }
    }

    private void pushGyro(long tsNs, float mag) {
        if (!Float.isFinite(mag)) return;
        synchronized (bufferLock) {
            gyroTsNs[gyroWriteIdx] = tsNs;
            gyroNorms[gyroWriteIdx] = mag;
            gyroWriteIdx = (gyroWriteIdx + 1) % BUFFER_CAPACITY;
            if (gyroSize < BUFFER_CAPACITY) gyroSize++;
        }
    }

    MotionSummary summarizeWindow(long targetElapsedNs) {
        String mode = getSensorSupportMode();
        if (!hasAccelHardware) {
            return new MotionSummary(0, 0.0, 0.0, 0.0, 0.0, mode);
        }

        long winStart = targetElapsedNs - LOOKBACK_NS;
        long winEnd = targetElapsedNs + LOOKAHEAD_NS;

        int accelCount = 0;
        double accelSum = 0.0;
        double accelSqSum = 0.0;
        double accelPeak = 0.0;

        int gyroCount = 0;
        double gyroPeak = 0.0;

        synchronized (bufferLock) {
            for (int i = 0; i < accelSize; i++) {
                long ts = accelTsNs[i];
                if (ts < winStart || ts > winEnd) continue;
                double a = Math.abs(accelNorms[i]);
                accelCount++;
                accelSum += a;
                accelSqSum += a * a;
                if (a > accelPeak) accelPeak = a;
            }
            for (int i = 0; i < gyroSize; i++) {
                long ts = gyroTsNs[i];
                if (ts < winStart || ts > winEnd) continue;
                double g = Math.abs(gyroNorms[i]);
                gyroCount++;
                if (g > gyroPeak) gyroPeak = g;
            }
        }

        if (accelCount == 0) {
            return new MotionSummary(0, 0.0, 0.0, 0.0, 0.0, mode);
        }

        double mean = accelSum / accelCount;
        double variance = Math.max(0.0, accelSqSum / accelCount - mean * mean);
        double stdDev = Math.sqrt(variance);

        double accelPeakScore = clamp01((accelPeak - 0.32) / 1.35);
        double accelVarScore = clamp01((stdDev - 0.14) / 0.68);
        double accelScore = Math.max(accelPeakScore, accelVarScore);
        double gyroScore = gyroCount > 0 ? clamp01((gyroPeak - 0.08) / 0.52) : 0.0;

        double gyroWeight = accelScore >= 0.14 ? 0.28 : 0.12;
        double confidence = (hasGyroHardware && gyroCount > 0)
            ? clamp01(0.72 * accelScore + gyroWeight * gyroScore + (gyroScore > 0.6 && accelScore > 0.25 ? 0.15 : 0.0))
            : accelScore;

        return new MotionSummary(
            accelCount + gyroCount,
            accelPeak,
            stdDev,
            gyroPeak,
            confidence,
            mode
        );
    }

    private static double clamp01(double v) {
        if (!Double.isFinite(v)) return 0.0;
        return Math.max(0.0, Math.min(1.0, v));
    }
}
