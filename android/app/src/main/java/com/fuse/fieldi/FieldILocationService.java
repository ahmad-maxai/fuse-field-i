package com.fuse.fieldi;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Android Foreground Service for continuous multi-session GPS recording.
 * Runs with foregroundServiceType="location" so genuine device coordinates
 * continue to be persisted while the screen is locked (subject to granted
 * Android permissions and OS power policies).
 */
public class FieldILocationService extends Service implements LocationListener {
    static final String ACTION_START_SESSION = "com.fuse.fieldi.ACTION_START_SESSION";
    static final String ACTION_STOP_SESSION = "com.fuse.fieldi.ACTION_STOP_SESSION";
    static final String EXTRA_SESSION_ID = "sessionId";
    static final String EXTRA_SEGMENT_INDEX = "segmentIndex";

    private static final String CHANNEL_ID = "fieldi_gps_recording";
    private static final int NOTIFICATION_ID = 4101;
    private static final long MIN_UPDATE_TIME_MS = 3000L;
    private static final float MIN_UPDATE_DISTANCE_M = 3.0f;

    interface LiveEventListener {
        void onSample(JSONObject sample);
        void onStatusChange(String status, @Nullable String message, boolean interrupted);
        void onNetworkMeasurement(JSONObject measurement);
        void onNetworkStatusChange(String status, @Nullable String message);
    }

    private static volatile LiveEventListener liveListener;
    private static volatile boolean serviceRunning = false;
    private static volatile FieldILocationService activeServiceInstance;

    private final ConcurrentHashMap<String, Integer> activeSessions = new ConcurrentHashMap<>();
    private LocationManager locationManager;
    private FieldINetworkMonitor networkMonitor;
    private FieldISensorFusionTracker sensorFusionTracker;
    private FieldIGpsPrecisionFilter precisionFilter;
    private boolean updatesRegistered = false;
    private boolean shuttingDownNormally = false;

    static boolean isNetworkMonitoring() {
        FieldILocationService inst = activeServiceInstance;
        return inst != null && inst.networkMonitor != null && inst.networkMonitor.isMonitoring();
    }

    static String getSensorSupportMode(Context context) {
        FieldILocationService inst = activeServiceInstance;
        if (inst != null && inst.sensorFusionTracker != null) {
            return inst.sensorFusionTracker.getSensorSupportMode();
        }
        return new FieldISensorFusionTracker(context).getSensorSupportMode();
    }

    static JSONObject getLiveNetworkSnapshot(Context context) {
        FieldILocationService inst = activeServiceInstance;
        if (inst != null && inst.networkMonitor != null) {
            return inst.networkMonitor.buildCurrentSnapshot("on-demand");
        }
        FieldINetworkMonitor temp = new FieldINetworkMonitor(context);
        return temp.buildCurrentSnapshot("on-demand");
    }

    static void flushNetworkBuffer() {
        FieldILocationService inst = activeServiceInstance;
        if (inst != null && inst.networkMonitor != null) {
            inst.networkMonitor.flushPendingBatch();
        }
    }

    static void setLiveListener(@Nullable LiveEventListener listener) {
        liveListener = listener;
    }

    static boolean isServiceRunning() {
        return serviceRunning;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        activeServiceInstance = this;
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        sensorFusionTracker = new FieldISensorFusionTracker(this);
        precisionFilter = new FieldIGpsPrecisionFilter();
        networkMonitor = new FieldINetworkMonitor(this);
        networkMonitor.setListener(new FieldINetworkMonitor.Listener() {
            @Override
            public void onNetworkMeasurement(JSONObject measurement) {
                LiveEventListener l = liveListener;
                if (l != null) l.onNetworkMeasurement(measurement);
            }

            @Override
            public void onNetworkStatusChange(String status, @Nullable String message) {
                LiveEventListener l = liveListener;
                if (l != null) l.onNetworkStatusChange(status, message);
            }
        });
        ensureNotificationChannel();
        // Restore persisted active sessions in case Android restarted this service
        Map<String, Integer> persisted = FieldIRecordingStore.loadActiveSessions(this);
        activeSessions.putAll(persisted);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            // Process was restarted by the OS while sticky
            Map<String, Integer> persisted = FieldIRecordingStore.loadActiveSessions(this);
            activeSessions.clear();
            activeSessions.putAll(persisted);
            if (activeSessions.isEmpty()) {
                stopServiceGracefully();
                return START_NOT_STICKY;
            }
            FieldIRecordingStore.setServiceStatus(
                this,
                FieldIRecordingStore.STATUS_INTERRUPTED,
                "Android restarted the recording service.",
                true
            );
            notifyStatus(
                FieldIRecordingStore.STATUS_INTERRUPTED,
                "Android restarted the recording service.",
                true
            );
        } else {
            String action = intent.getAction();
            String sessionId = intent.getStringExtra(EXTRA_SESSION_ID);
            if (ACTION_START_SESSION.equals(action) && sessionId != null && !sessionId.isEmpty()) {
                int segmentIndex = Math.max(0, intent.getIntExtra(EXTRA_SEGMENT_INDEX, 0));
                activeSessions.put(sessionId, segmentIndex);
                FieldIRecordingStore.saveActiveSessions(this, activeSessions);
            } else if (ACTION_STOP_SESSION.equals(action) && sessionId != null) {
                activeSessions.remove(sessionId);
                FieldIRecordingStore.saveActiveSessions(this, activeSessions);
                if (precisionFilter != null) {
                    precisionFilter.resetSession(sessionId);
                }
            }
        }

        if (activeSessions.isEmpty()) {
            stopServiceGracefully();
            return START_NOT_STICKY;
        }

        if (!hasLocationPermission()) {
            String msg = "Location permission is required to record field sessions.";
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_PERMISSION_REVOKED, msg, true);
            notifyStatus(FieldIRecordingStore.STATUS_PERMISSION_REVOKED, msg, true);
            stopServiceGracefully();
            return START_NOT_STICKY;
        }

        try {
            Notification notification = buildNotification(buildNotificationText());
            int fgType = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                : 0;
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType);
            serviceRunning = true;
        } catch (SecurityException se) {
            String msg = "Android blocked foreground location recording: " + se.getMessage();
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_PERMISSION_REVOKED, msg, true);
            notifyStatus(FieldIRecordingStore.STATUS_PERMISSION_REVOKED, msg, true);
            stopServiceGracefully();
            return START_NOT_STICKY;
        } catch (Exception ex) {
            String msg = "Unable to start recording service: " + ex.getMessage();
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_ERROR, msg, true);
            notifyStatus(FieldIRecordingStore.STATUS_ERROR, msg, true);
            stopServiceGracefully();
            return START_NOT_STICKY;
        }

        if (networkMonitor != null) {
            networkMonitor.updateActiveSessions(new java.util.HashSet<>(activeSessions.keySet()));
            networkMonitor.start();
        }
        if (sensorFusionTracker != null) {
            sensorFusionTracker.setActive(true);
        }
        registerLocationUpdates();
        return START_STICKY;
    }

    private boolean hasLocationPermission() {
        boolean fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
        return fine || coarse;
    }

    private void registerLocationUpdates() {
        if (locationManager == null) {
            String msg = "Device location manager is unavailable.";
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_GPS_DISABLED, msg, false);
            notifyStatus(FieldIRecordingStore.STATUS_GPS_DISABLED, msg, false);
            return;
        }

        boolean gpsEnabled = false;
        boolean networkEnabled = false;
        try {
            gpsEnabled = locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER);
        } catch (IllegalArgumentException ignored) {
        }
        try {
            networkEnabled = locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (IllegalArgumentException ignored) {
        }

        if (!gpsEnabled && !networkEnabled) {
            String msg = "Location services are turned off on this device.";
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_GPS_DISABLED, msg, false);
            notifyStatus(FieldIRecordingStore.STATUS_GPS_DISABLED, msg, false);
            updateNotification("GPS disabled — waiting for location signal");
            return;
        }

        if (updatesRegistered) {
            updateNotification(buildNotificationText());
            return;
        }

        try {
            // Use GPS_PROVIDER exclusively whenever enabled so coarse NETWORK_PROVIDER triangulation cannot cause zigzag/triangle polygons
            if (gpsEnabled) {
                locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    MIN_UPDATE_TIME_MS,
                    MIN_UPDATE_DISTANCE_M,
                    this,
                    Looper.getMainLooper()
                );
            } else {
                locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    MIN_UPDATE_TIME_MS * 2,
                    MIN_UPDATE_DISTANCE_M * 2,
                    this,
                    Looper.getMainLooper()
                );
            }
            updatesRegistered = true;
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_RUNNING, null, false);
            notifyStatus(FieldIRecordingStore.STATUS_RUNNING, null, false);
            updateNotification(buildNotificationText());
        } catch (SecurityException se) {
            String msg = "Location permission was revoked during recording.";
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_PERMISSION_REVOKED, msg, true);
            notifyStatus(FieldIRecordingStore.STATUS_PERMISSION_REVOKED, msg, true);
            stopServiceGracefully();
        }
    }

    private void unregisterLocationUpdates() {
        if (locationManager != null && updatesRegistered) {
            try {
                locationManager.removeUpdates(this);
            } catch (Exception ignored) {
                // Safe teardown
            }
        }
        updatesRegistered = false;
    }

    private void stopServiceGracefully() {
        shuttingDownNormally = true;
        unregisterLocationUpdates();
        if (sensorFusionTracker != null) {
            sensorFusionTracker.setActive(false);
        }
        if (networkMonitor != null) {
            networkMonitor.stop();
        }
        serviceRunning = false;
        FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_STOPPED, null, false);
        notifyStatus(FieldIRecordingStore.STATUS_STOPPED, null, false);
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onLocationChanged(@NonNull Location location) {
        if (activeSessions.isEmpty()) {
            stopServiceGracefully();
            return;
        }

        double lat = location.getLatitude();
        double lng = location.getLongitude();
        if (!Double.isFinite(lat) || !Double.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            return;
        }

        long timestamp = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();
        long elapsedNs = location.getElapsedRealtimeNanos() > 0L
            ? location.getElapsedRealtimeNanos()
            : SystemClock.elapsedRealtimeNanos();
        FieldISensorFusionTracker.MotionSummary motion = sensorFusionTracker != null
            ? sensorFusionTracker.summarizeWindow(elapsedNs)
            : new FieldISensorFusionTracker.MotionSummary(0, 0.0, 0.0, 0.0, 0.0, "gps-only");

        boolean anyAccepted = false;
        String provider = location.getProvider();

        for (Map.Entry<String, Integer> entry : activeSessions.entrySet()) {
            String sessionId = entry.getKey();
            int segmentIndex = entry.getValue();

            FieldIGpsPrecisionFilter.EvaluationResult eval = precisionFilter != null
                ? precisionFilter.evaluate(sessionId, segmentIndex, location, motion)
                : new FieldIGpsPrecisionFilter.EvaluationResult(
                    "accepted",
                    null,
                    "moving",
                    motion.motionConfidence,
                    motion.sensorSupport,
                    lat,
                    lng,
                    0.0,
                    0.0,
                    "append-segment"
                );

            if ("accepted".equals(eval.validationState)) {
                anyAccepted = true;
            }

            JSONObject sample = new JSONObject();
            try {
                sample.put("sessionId", sessionId);
                sample.put("segmentIndex", segmentIndex);
                sample.put("latitude", lat);
                sample.put("longitude", lng);
                sample.put("timestamp", timestamp);
                if (location.hasAccuracy() && Float.isFinite(location.getAccuracy())) {
                    sample.put("accuracyMeters", (double) location.getAccuracy());
                } else {
                    sample.put("accuracyMeters", JSONObject.NULL);
                }
                if (location.hasAltitude() && Double.isFinite(location.getAltitude())) {
                    sample.put("altitudeMeters", location.getAltitude());
                } else {
                    sample.put("altitudeMeters", JSONObject.NULL);
                }
                if (location.hasSpeed() && Float.isFinite(location.getSpeed())) {
                    sample.put("speedMps", (double) location.getSpeed());
                } else {
                    sample.put("speedMps", JSONObject.NULL);
                }
                if (location.hasBearing() && Float.isFinite(location.getBearing())) {
                    sample.put("headingDegrees", (double) location.getBearing());
                } else {
                    sample.put("headingDegrees", JSONObject.NULL);
                }
                sample.put("source", "native-fg-service");
                sample.put("provider", provider != null ? provider : JSONObject.NULL);
                sample.put("elapsedRealtimeNanos", elapsedNs);
                sample.put("validationState", eval.validationState);
                sample.put("rejectionReason", eval.rejectionReason != null ? eval.rejectionReason : JSONObject.NULL);
                sample.put("movementState", eval.movementState);
                sample.put("motionConfidence", eval.motionConfidence);
                sample.put("sensorSupport", eval.sensorSupport);
                sample.put("smoothedLatitude", eval.smoothedLatitude);
                sample.put("smoothedLongitude", eval.smoothedLongitude);
                sample.put("distanceDeltaMeters", eval.distanceDeltaMeters);
                sample.put("impliedSpeedMps", eval.impliedSpeedMps);
                sample.put("routeDecision", eval.routeDecision);
            } catch (JSONException ignored) {
                continue;
            }

            long seq = FieldIRecordingStore.appendSample(this, sample);
            if (seq > 0) {
                LiveEventListener listener = liveListener;
                if (listener != null) {
                    listener.onSample(sample);
                }
            }
        }

        if (anyAccepted) {
            FieldIRecordingStore.setLastFixTimestamp(this, timestamp);
            if (networkMonitor != null) {
                networkMonitor.updateLocation(location);
            }
        }
    }

    @Override
    public void onProviderDisabled(@NonNull String provider) {
        if (locationManager == null) return;
        boolean gpsEnabled = false;
        boolean networkEnabled = false;
        try {
            gpsEnabled = locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER);
        } catch (IllegalArgumentException ignored) {
        }
        try {
            networkEnabled = locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (IllegalArgumentException ignored) {
        }
        if (!gpsEnabled && !networkEnabled) {
            String msg = "GPS was disabled during recording.";
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_GPS_DISABLED, msg, false);
            notifyStatus(FieldIRecordingStore.STATUS_GPS_DISABLED, msg, false);
            updateNotification("GPS disabled — waiting for location signal");
        }
    }

    @Override
    public void onProviderEnabled(@NonNull String provider) {
        if (!activeSessions.isEmpty()) {
            updatesRegistered = false;
            registerLocationUpdates();
        }
    }

    @Override
    @Deprecated
    public void onStatusChanged(String provider, int status, Bundle extras) {
        // Required for compatibility with API 24-28
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        if (!activeSessions.isEmpty()) {
            FieldIRecordingStore.setServiceStatus(
                this,
                FieldIRecordingStore.STATUS_INTERRUPTED,
                "App task was closed while recording.",
                true
            );
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        unregisterLocationUpdates();
        if (sensorFusionTracker != null) {
            sensorFusionTracker.destroy();
            sensorFusionTracker = null;
        }
        if (precisionFilter != null) {
            precisionFilter.clearAll();
            precisionFilter = null;
        }
        if (networkMonitor != null) {
            networkMonitor.destroy();
            networkMonitor = null;
        }
        if (activeServiceInstance == this) {
            activeServiceInstance = null;
        }
        serviceRunning = false;
        if (!shuttingDownNormally && !activeSessions.isEmpty()) {
            String msg = "Recording service was stopped by Android.";
            FieldIRecordingStore.setServiceStatus(this, FieldIRecordingStore.STATUS_INTERRUPTED, msg, true);
            notifyStatus(FieldIRecordingStore.STATUS_INTERRUPTED, msg, true);
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private String buildNotificationText() {
        int count = activeSessions.size();
        if (count <= 1) {
            return "Recording 1 active field session";
        }
        return "Recording " + count + " active field sessions";
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "GPS Session Recording",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Displays an active notice while FIELD-I records GPS session routes.");
            channel.setShowBadge(false);
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private Notification buildNotification(String text) {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent pendingIntent = PendingIntent.getActivity(this, 0, launchIntent, pendingFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("FIELD-I GPS Recording")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_recording)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(pendingIntent)
            .build();
    }

    private void updateNotification(String text) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.notify(NOTIFICATION_ID, buildNotification(text));
        }
    }

    private void notifyStatus(String status, @Nullable String message, boolean interrupted) {
        LiveEventListener listener = liveListener;
        if (listener != null) {
            listener.onStatusChange(status, message, interrupted);
        }
    }
}
