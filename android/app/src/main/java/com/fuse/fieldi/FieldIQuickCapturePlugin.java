package com.fuse.fieldi;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONException;

@CapacitorPlugin(
    name = "FieldIQuickCapture",
    permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
    }
)
public class FieldIQuickCapturePlugin extends Plugin {
    private static FieldIQuickCapturePlugin activeInstance;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    static void dispatchQuickCaptureIntent(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(FieldIOverlayService.EXTRA_OPEN_QUICK_CAPTURE, false)) {
            return;
        }
        FieldIQuickCapturePlugin plugin = activeInstance;
        if (plugin != null) {
            JSObject payload = new JSObject();
            String sessionId = intent.getStringExtra(FieldIOverlayService.EXTRA_TARGET_SESSION_ID);
            payload.put("sessionId", sessionId);
            plugin.notifyListeners("onQuickCaptureRequested", payload);
        }
    }

    private boolean isOverlayPermissionGranted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        return Settings.canDrawOverlays(getContext());
    }

    @PluginMethod
    public void checkOverlayPermission(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", isOverlayPermissionGranted());
        call.resolve(ret);
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(getContext())) {
            try {
                Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (Exception ex) {
                call.reject("Unable to open Display over other apps settings.", ex);
                return;
            }
        }
        JSObject ret = new JSObject();
        ret.put("granted", isOverlayPermissionGranted());
        call.resolve(ret);
    }

    @PluginMethod
    public void setOverlaySessions(PluginCall call) {
        JSArray arr = call.getArray("sessionIds", new JSArray());
        List<String> ids = new ArrayList<>();
        try {
            for (int i = 0; i < arr.length(); i++) {
                String id = arr.getString(i);
                if (id != null && !id.trim().isEmpty()) {
                    ids.add(id.trim());
                }
            }
        } catch (JSONException ignored) {
        }

        Set<String> idSet = new HashSet<>(ids);
        FieldIOverlayService.saveEnabledSessionIds(getContext(), idSet);

        if (ids.isEmpty()) {
            Intent stopIntent = new Intent(getContext(), FieldIOverlayService.class);
            stopIntent.setAction(FieldIOverlayService.ACTION_HIDE_OVERLAY);
            try {
                getContext().stopService(stopIntent);
            } catch (Exception ignored) {
            }
            JSObject ret = new JSObject();
            ret.put("isRunning", false);
            ret.put("permissionGranted", isOverlayPermissionGranted());
            call.resolve(ret);
            return;
        }

        if (!isOverlayPermissionGranted()) {
            JSObject ret = new JSObject();
            ret.put("isRunning", false);
            ret.put("permissionGranted", false);
            call.resolve(ret);
            return;
        }

        Intent startIntent = new Intent(getContext(), FieldIOverlayService.class);
        startIntent.setAction(FieldIOverlayService.ACTION_UPDATE_SESSIONS);
        startIntent.putExtra(FieldIOverlayService.EXTRA_SESSION_IDS, ids.toArray(new String[0]));
        JSObject labelsObj = call.getObject("sessionLabels");
        if (labelsObj != null) {
            startIntent.putExtra(FieldIOverlayService.EXTRA_SESSION_LABELS, labelsObj.toString());
        }
        String theme = call.getString("theme");
        if (theme != null) {
            startIntent.putExtra(FieldIOverlayService.EXTRA_OVERLAY_THEME, theme);
        }
        try {
            ContextCompat.startForegroundService(getContext(), startIntent);
            JSObject ret = new JSObject();
            ret.put("isRunning", true);
            ret.put("permissionGranted", true);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Unable to start Quick Capture overlay service.", ex);
        }
    }

    /**
     * Synchronizes the active FIELD-I theme directly onto the running floating CTA
     * in-place without restarting the foreground service or recreating its window.
     */
    @PluginMethod
    public void setOverlayTheme(PluginCall call) {
        String theme = call.getString("theme", FieldIOverlayService.THEME_DARK);
        FieldIOverlayService.applyThemeUpdate(getContext(), theme);
        JSObject ret = new JSObject();
        ret.put("theme", FieldIOverlayService.normalizeTheme(theme));
        call.resolve(ret);
    }

    @PluginMethod
    public void drainPendingCaptures(PluginCall call) {
        try {
            org.json.JSONArray queued = FieldIQuickCaptureStore.drainWithPhotos(getContext());
            JSArray out = new JSArray(queued.toString());
            JSObject ret = new JSObject();
            ret.put("items", out);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Failed to read pending background Quick Capture records.", ex);
        }
    }

    @PluginMethod
    public void ackPendingCaptures(PluginCall call) {
        JSArray arr = call.getArray("ids", new JSArray());
        Set<String> acked = new HashSet<>();
        try {
            for (int i = 0; i < arr.length(); i++) {
                String id = arr.getString(i);
                if (id != null && !id.trim().isEmpty()) {
                    acked.add(id.trim());
                }
            }
        } catch (JSONException ignored) {}
        int removed = FieldIQuickCaptureStore.acknowledgeIds(getContext(), acked);
        JSObject ret = new JSObject();
        ret.put("acknowledgedCount", removed);
        call.resolve(ret);
    }

    @PluginMethod
    public void getOverlayState(PluginCall call) {
        Set<String> enabled = FieldIOverlayService.loadEnabledSessionIds(getContext());
        JSArray ids = new JSArray();
        for (String id : enabled) {
            ids.put(id);
        }
        int[] pos = FieldIOverlayService.loadSavedPosition(getContext());
        JSObject ret = new JSObject();
        ret.put("isRunning", FieldIOverlayService.isServiceRunning());
        ret.put("permissionGranted", isOverlayPermissionGranted());
        ret.put("enabledSessionIds", ids);
        ret.put("x", pos[0]);
        ret.put("y", pos[1]);
        call.resolve(ret);
    }

    /**
     * Opens the native Android single-contact picker (ACTION_PICK).
     * Never requests bulk READ_CONTACTS permission or imports the address book.
     */
    @PluginMethod
    public void pickContact(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        try {
            startActivityForResult(call, intent, "handleContactPicked");
        } catch (Exception ex) {
            call.reject("Unable to open device contact picker.", ex);
        }
    }

    @ActivityCallback
    private void handleContactPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        Uri contactUri = result.getData().getData();
        if (contactUri == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        String name = "";
        String phone = "";
        String[] projection = new String[] {
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        };
        try (Cursor cursor = getContext().getContentResolver().query(contactUri, projection, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME);
                int numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER);
                if (nameIdx >= 0) {
                    name = cursor.getString(nameIdx) != null ? cursor.getString(nameIdx).trim() : "";
                }
                if (numIdx >= 0) {
                    phone = cursor.getString(numIdx) != null ? cursor.getString(numIdx).trim() : "";
                }
            }
        } catch (SecurityException se) {
            call.reject("Permission denied while reading selected contact.", se);
            return;
        } catch (Exception ex) {
            call.reject("Failed to read selected contact.", ex);
            return;
        }

        JSObject ret = new JSObject();
        ret.put("cancelled", false);
        ret.put("name", name);
        ret.put("phone", phone);
        call.resolve(ret);
    }

    /**
     * Launches FIELD-I's embedded CameraX activity after requesting CAMERA permission
     * on first use. Never launches the external Android Camera application.
     */
    @PluginMethod
    public void captureInAppPhoto(PluginCall call) {
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA)
            != PackageManager.PERMISSION_GRANTED) {
            requestPermissionForAlias("camera", call, "handleCameraPermission");
            return;
        }
        launchCameraActivity(call);
    }

    @PermissionCallback
    private void handleCameraPermission(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("cancelled", true);
            ret.put("permissionDenied", true);
            call.resolve(ret);
            return;
        }
        launchCameraActivity(call);
    }

    private void launchCameraActivity(PluginCall call) {
        Intent intent = new Intent(getContext(), FieldICameraActivity.class);
        try {
            startActivityForResult(call, intent, "handlePhotoCaptured");
        } catch (Exception ex) {
            call.reject("Unable to launch in-app camera.", ex);
        }
    }

    @ActivityCallback
    private void handlePhotoCaptured(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        String path = result.getData().getStringExtra(FieldICameraActivity.EXTRA_PHOTO_PATH);
        long capturedAt = result.getData().getLongExtra(FieldICameraActivity.EXTRA_CAPTURED_AT, System.currentTimeMillis());
        if (path == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }

        File file = new File(path);
        if (!file.exists()) {
            call.reject("Captured photograph could not be read from device storage.");
            return;
        }

        try (FileInputStream in = new FileInputStream(file);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            byte[] bytes = out.toByteArray();
            String base64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
            JSObject ret = new JSObject();
            ret.put("cancelled", false);
            ret.put("mimeType", "image/jpeg");
            ret.put("byteSize", bytes.length);
            ret.put("capturedAt", capturedAt);
            ret.put("nativePath", path);
            ret.put("dataUrl", "data:image/jpeg;base64," + base64);
            call.resolve(ret);
        } catch (Exception ex) {
            call.reject("Failed to read captured photograph.", ex);
        }
    }
}
