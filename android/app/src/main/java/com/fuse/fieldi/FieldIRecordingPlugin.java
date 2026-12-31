package com.fuse.fieldi;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "FieldIRecording",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "notifications",
            strings = {
                Manifest.permission.POST_NOTIFICATIONS
            }
        ),
        @Permission(
            alias = "phoneState",
            strings = {
                Manifest.permission.READ_PHONE_STATE
            }
        )
    }
)
public class FieldIRecordingPlugin extends Plugin implements FieldILocationService.LiveEventListener {

    @Override
    public void load() {
        super.load();
        FieldILocationService.setLiveListener(this);
    }

    @Override
    protected void handleOnDestroy() {
        FieldILocationService.setLiveListener(null);
        super.handleOnDestroy();
    }

    @Override
    public void onSample(JSONObject sample) {
        try {
            JSObject js = JSObject.fromJSONObject(sample);
            notifyListeners("onGpsSample", js);
        } catch (JSONException ignored) {
            // Sample remains durably stored in FieldIRecordingStore JSONL buffer
        }
    }

    @Override
    public void onStatusChange(String status, String message, boolean interrupted) {
        JSObject payload = new JSObject();
        payload.put("status", status);
        payload.put("message", message);
        payload.put("interrupted", interrupted);
        notifyListeners("onRecordingStatusChange", payload);
    }

    @Override
    public void onNetworkMeasurement(JSONObject measurement) {
        try {
            JSObject js = JSObject.fromJSONObject(measurement);
            notifyListeners("onNetworkMeasurement", js);
        } catch (JSONException ignored) {
            // Measurement remains durably stored in FieldINetworkStore JSONL buffer
        }
    }

    @Override
    public void onNetworkStatusChange(String status, String message) {
        JSObject payload = new JSObject();
        payload.put("status", status);
        payload.put("message", message);
        notifyListeners("onNetworkStatusChange", payload);
    }

    private boolean isForegroundLocationGranted() {
        Context ctx = getContext();
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_COARSE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
    }

    private String getBackgroundLocationStatus() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return "not-required";
        }
        return ContextCompat.checkSelfPermission(
            getContext(),
            Manifest.permission.ACCESS_BACKGROUND_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
            ? "granted"
            : "denied";
    }

    private String getNotificationStatus() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return "not-required";
        }
        return ContextCompat.checkSelfPermission(
            getContext(),
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
            ? "granted"
            : "denied";
    }

    private boolean isGpsEnabled() {
        LocationManager manager = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
        if (manager == null) return false;
        boolean gps = false;
        boolean net = false;
        try {
            gps = manager.isProviderEnabled(LocationManager.GPS_PROVIDER);
        } catch (IllegalArgumentException ignored) {
        }
        try {
            net = manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (IllegalArgumentException ignored) {
        }
        return gps || net;
    }

    private JSObject buildPermissionPayload() {
        JSObject ret = new JSObject();
        ret.put("foreground", isForegroundLocationGranted() ? "granted" : "denied");
        ret.put("background", getBackgroundLocationStatus());
        ret.put("notifications", getNotificationStatus());
        ret.put("gpsEnabled", isGpsEnabled());
        return ret;
    }

    @PluginMethod
    public void checkRecordingPermissions(PluginCall call) {
        call.resolve(buildPermissionPayload());
    }

    @PluginMethod
    public void requestRecordingPermissions(PluginCall call) {
        if (!isForegroundLocationGranted()) {
            requestPermissionForAlias("location", call, "handleLocationPermissionCallback");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "handleNotificationPermissionCallback");
            return;
        }
        call.resolve(buildPermissionPayload());
    }

    @PermissionCallback
    private void handleLocationPermissionCallback(PluginCall call) {
        if (isForegroundLocationGranted()
            && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "handleNotificationPermissionCallback");
            return;
        }
        call.resolve(buildPermissionPayload());
    }

    @PermissionCallback
    private void handleNotificationPermissionCallback(PluginCall call) {
        call.resolve(buildPermissionPayload());
    }

    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.fromParts("package", getContext().getPackageName(), null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception ex) {
            call.reject("Unable to open Android App Settings.", ex);
        }
    }

    @PluginMethod
    public void startSessionRecording(PluginCall call) {
        String sessionId = call.getString("sessionId");
        Integer segObj = call.getInt("segmentIndex", 0);
        int segmentIndex = segObj != null ? segObj : 0;
        if (sessionId == null || sessionId.trim().isEmpty()) {
            call.reject("sessionId is required.");
            return;
        }
        if (!isForegroundLocationGranted()) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("reason", "permission-required");
            call.resolve(ret);
            return;
        }
        if (!isGpsEnabled()) {
            JSObject ret = new JSObject();
            ret.put("started", false);
            ret.put("reason", "gps-unavailable");
            call.resolve(ret);
            return;
        }

        Intent intent = new Intent(getContext(), FieldILocationService.class);
        intent.setAction(FieldILocationService.ACTION_START_SESSION);
        intent.putExtra(FieldILocationService.EXTRA_SESSION_ID, sessionId);
        intent.putExtra(FieldILocationService.EXTRA_SEGMENT_INDEX, Math.max(0, segmentIndex));

        try {
            ContextCompat.startForegroundService(getContext(), intent);
            JSObject ret = new JSObject();
            ret.put("started", true);
            ret.put("backgroundPermission", getBackgroundLocationStatus());
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Failed to start foreground location service.", ex);
        }
    }

    @PluginMethod
    public void stopSessionRecording(PluginCall call) {
        String sessionId = call.getString("sessionId");
        if (sessionId == null || sessionId.trim().isEmpty()) {
            call.reject("sessionId is required.");
            return;
        }

        Map<String, Integer> current = FieldIRecordingStore.loadActiveSessions(getContext());
        current.remove(sessionId);
        FieldIRecordingStore.saveActiveSessions(getContext(), current);

        Intent intent = new Intent(getContext(), FieldILocationService.class);
        intent.setAction(FieldILocationService.ACTION_STOP_SESSION);
        intent.putExtra(FieldILocationService.EXTRA_SESSION_ID, sessionId);
        try {
            if (FieldILocationService.isServiceRunning()) {
                getContext().startService(intent);
            }
        } catch (Exception ignored) {
            // Persisted active map already updated above
        }

        JSObject ret = new JSObject();
        ret.put("stopped", true);
        ret.put("remainingActiveCount", current.size());
        call.resolve(ret);
    }

    @PluginMethod
    public void drainBufferedSamples(PluginCall call) {
        FieldIRecordingStore.DrainResult drain = FieldIRecordingStore.readBufferedSamples(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("samples", new JSArray(drain.samples.toString()));
        } catch (JSONException e) {
            ret.put("samples", new JSArray());
        }
        ret.put("maxSequence", drain.maxSequence);
        call.resolve(ret);
    }

    @PluginMethod
    public void acknowledgeDrainedSamples(PluginCall call) {
        Long maxSeqObj = call.getLong("maxSequence", 0L);
        long maxSequence = maxSeqObj != null ? maxSeqObj : 0L;
        int removed = FieldIRecordingStore.acknowledgeSamples(getContext(), maxSequence);
        JSObject ret = new JSObject();
        ret.put("removed", removed);
        call.resolve(ret);
    }

    @PluginMethod
    public void getServiceState(PluginCall call) {
        Context ctx = getContext();
        Map<String, Integer> active = FieldIRecordingStore.loadActiveSessions(ctx);
        JSArray ids = new JSArray();
        for (String id : active.keySet()) {
            ids.put(id);
        }
        JSObject ret = new JSObject();
        ret.put("isRunning", FieldILocationService.isServiceRunning());
        ret.put("activeSessionIds", ids);
        ret.put("status", FieldIRecordingStore.getServiceStatus(ctx));
        ret.put("lastError", FieldIRecordingStore.getLastError(ctx));
        ret.put("lastFixTimestamp", FieldIRecordingStore.getLastFixTimestamp(ctx));
        ret.put("bufferedCount", FieldIRecordingStore.getBufferedCount(ctx));
        ret.put("interruptedOnRestart", FieldIRecordingStore.isInterruptedOnRestart(ctx));
        ret.put("backgroundPermission", getBackgroundLocationStatus());
        ret.put("gpsEnabled", isGpsEnabled());
        ret.put("networkMonitoring", FieldILocationService.isNetworkMonitoring());
        ret.put("sensorSupport", FieldILocationService.getSensorSupportMode(ctx));
        call.resolve(ret);
    }

    private JSObject buildNetworkPermissionsPayload() {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        ret.put("networkState", ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_NETWORK_STATE) == PackageManager.PERMISSION_GRANTED ? "granted" : "denied");
        ret.put("wifiState", ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_WIFI_STATE) == PackageManager.PERMISSION_GRANTED ? "granted" : "denied");
        ret.put("phoneState", ContextCompat.checkSelfPermission(ctx, Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED ? "granted" : "denied");
        ret.put("fineLocation", ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ? "granted" : "denied");
        return ret;
    }

    @PluginMethod
    public void checkNetworkPermissions(PluginCall call) {
        call.resolve(buildNetworkPermissionsPayload());
    }

    @PluginMethod
    public void requestNetworkPermissions(PluginCall call) {
        boolean phoneGranted = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED;
        if (!phoneGranted) {
            requestPermissionForAlias("phoneState", call, "handlePhoneStatePermissionCallback");
            return;
        }
        call.resolve(buildNetworkPermissionsPayload());
    }

    @PermissionCallback
    private void handlePhoneStatePermissionCallback(PluginCall call) {
        call.resolve(buildNetworkPermissionsPayload());
    }

    @PluginMethod
    public void setNetworkMonitorPreferences(PluginCall call) {
        boolean includeSignal = Boolean.TRUE.equals(call.getBoolean("includeSignalInfo", true));
        boolean includeConnectivity = Boolean.TRUE.equals(call.getBoolean("includeConnectivityInfo", true));
        FieldINetworkStore.savePreferences(getContext(), includeSignal, includeConnectivity);
        JSObject ret = new JSObject();
        ret.put("includeSignalInfo", includeSignal);
        ret.put("includeConnectivityInfo", includeConnectivity);
        call.resolve(ret);
    }

    @PluginMethod
    public void getNetworkSnapshot(PluginCall call) {
        Context ctx = getContext();
        JSONObject snap = FieldILocationService.getLiveNetworkSnapshot(ctx);
        JSObject ret = new JSObject();
        ret.put("isMonitoring", FieldILocationService.isNetworkMonitoring());
        ret.put("bufferedCount", FieldINetworkStore.getBufferedCount(ctx));
        ret.put("lastMeasurementTimestamp", FieldINetworkStore.getLastMeasurementTimestamp(ctx));
        try {
            ret.put("snapshot", JSObject.fromJSONObject(snap));
        } catch (JSONException e) {
            ret.put("snapshot", JSONObject.NULL);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void drainBufferedNetworkMeasurements(PluginCall call) {
        FieldILocationService.flushNetworkBuffer();
        FieldINetworkStore.DrainResult drain = FieldINetworkStore.readBufferedMeasurements(getContext());
        JSObject ret = new JSObject();
        try {
            ret.put("items", new JSArray(drain.items.toString()));
        } catch (JSONException e) {
            ret.put("items", new JSArray());
        }
        ret.put("maxSequence", drain.maxSequence);
        call.resolve(ret);
    }

    @PluginMethod
    public void acknowledgeDrainedNetworkMeasurements(PluginCall call) {
        Long maxSeqObj = call.getLong("maxSequence", 0L);
        long maxSequence = maxSeqObj != null ? maxSeqObj : 0L;
        int removed = FieldINetworkStore.acknowledgeMeasurements(getContext(), maxSequence);
        JSObject ret = new JSObject();
        ret.put("removed", removed);
        call.resolve(ret);
    }
}
