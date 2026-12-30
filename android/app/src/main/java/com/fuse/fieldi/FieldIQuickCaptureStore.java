package com.fuse.fieldi;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Durable, atomic native queue for background Session Quick Capture submissions.
 * Persists complete pin payloads (note, contact, photo file path, P.U. count,
 * GPS coordinates, accuracy, timestamp, sessionId) directly on device storage
 * so captures survive app restarts and device reboots without ever launching
 * MainActivity.
 *
 * Entries are only removed after the Web/IndexedDB layer explicitly acknowledges
 * successful commit via ackPending().
 */
public final class FieldIQuickCaptureStore {
    private static final String QUEUE_FILE = "fieldi_quick_capture_queue.json";
    private static final String PREFS_NAME = "fieldi_overlay_prefs";
    private static final String KEY_SESSION_LABELS = "overlay_session_labels_json";
    private static final Object LOCK = new Object();

    private FieldIQuickCaptureStore() {}

    static void saveSessionLabels(Context context, String labelsJson) {
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_SESSION_LABELS, labelsJson == null ? "{}" : labelsJson).apply();
    }

    static JSONObject loadSessionLabels(Context context) {
        SharedPreferences prefs = context.getApplicationContext()
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_SESSION_LABELS, "{}");
        try {
            return new JSONObject(raw == null ? "{}" : raw);
        } catch (Exception ex) {
            return new JSONObject();
        }
    }

    static void enqueue(Context context, JSONObject entry) throws Exception {
        synchronized (LOCK) {
            JSONArray existing = readArrayLocked(context);
            existing.put(entry);
            writeArrayAtomicLocked(context, existing);
        }
    }

    /**
     * Returns all pending captures with base64 photo dataUrl hydrated on demand
     * so MainActivity/IndexedDB can commit them atomically when next opened.
     */
    static JSONArray drainWithPhotos(Context context) {
        synchronized (LOCK) {
            JSONArray raw = readArrayLocked(context);
            JSONArray enriched = new JSONArray();
            for (int i = 0; i < raw.length(); i++) {
                JSONObject item = raw.optJSONObject(i);
                if (item == null) continue;
                try {
                    JSONObject copy = new JSONObject(item.toString());
                    String photoPath = copy.optString("photoPath", "");
                    if (!photoPath.isEmpty()) {
                        File file = new File(photoPath);
                        if (file.exists() && file.isFile()) {
                            byte[] bytes = readBytes(file);
                            if (bytes != null && bytes.length > 0) {
                                String b64 = Base64.encodeToString(bytes, Base64.NO_WRAP);
                                copy.put("photoDataUrl", "data:image/jpeg;base64," + b64);
                                copy.put("photoByteSize", bytes.length);
                            }
                        }
                    }
                    enriched.put(copy);
                } catch (Exception ignored) {
                }
            }
            return enriched;
        }
    }

    /**
     * Removes only entries explicitly confirmed as persisted by IndexedDB.
     * Preserves all unacknowledged records strictly.
     */
    static int acknowledgeIds(Context context, Set<String> ackedIds) {
        if (ackedIds == null || ackedIds.isEmpty()) return 0;
        synchronized (LOCK) {
            JSONArray raw = readArrayLocked(context);
            JSONArray remaining = new JSONArray();
            Set<String> removed = new HashSet<>();
            for (int i = 0; i < raw.length(); i++) {
                JSONObject item = raw.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "");
                if (!id.isEmpty() && ackedIds.contains(id)) {
                    removed.add(id);
                } else {
                    remaining.put(item);
                }
            }
            if (!removed.isEmpty()) {
                writeArrayAtomicLocked(context, remaining);
            }
            return removed.size();
        }
    }

    static String resolveSessionLabel(Context context, String sessionId) {
        if (sessionId == null || sessionId.isEmpty()) return "Active Session";
        JSONObject labels = loadSessionLabels(context);
        Iterator<String> keys = labels.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (sessionId.equals(key)) {
                String value = labels.optString(key, "");
                if (!value.trim().isEmpty()) return value.trim();
            }
        }
        return sessionId;
    }

    private static JSONArray readArrayLocked(Context context) {
        File file = new File(context.getApplicationContext().getFilesDir(), QUEUE_FILE);
        if (!file.exists()) {
            return new JSONArray();
        }
        try {
            byte[] bytes = readBytes(file);
            if (bytes == null || bytes.length == 0) return new JSONArray();
            return new JSONArray(new String(bytes, StandardCharsets.UTF_8));
        } catch (Exception ex) {
            return new JSONArray();
        }
    }

    private static void writeArrayAtomicLocked(Context context, JSONArray array) {
        File dir = context.getApplicationContext().getFilesDir();
        File target = new File(dir, QUEUE_FILE);
        File tmp = new File(dir, QUEUE_FILE + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp, false)) {
            out.write(array.toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        } catch (Exception ex) {
            //noinspection ResultOfMethodCallIgnored
            tmp.delete();
            throw new RuntimeException("Failed to persist Quick Capture queue to disk.", ex);
        }
        if (!tmp.renameTo(target)) {
            try (FileOutputStream out = new FileOutputStream(target, false)) {
                out.write(array.toString().getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            } catch (Exception ex) {
                throw new RuntimeException("Failed to finalize Quick Capture queue write.", ex);
            } finally {
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
            }
        }
    }

    private static byte[] readBytes(File file) {
        try (FileInputStream in = new FileInputStream(file);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        } catch (Exception ex) {
            return null;
        }
    }
}
