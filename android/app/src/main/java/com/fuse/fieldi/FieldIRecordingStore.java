package com.fuse.fieldi;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileReader;
import java.io.FileWriter;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Thread-safe persistent on-device store backing FieldILocationService.
 * Uses SharedPreferences for active session state and an append-only JSONL file
 * for genuine GPS samples collected while the WebView is suspended or screen is locked.
 */
final class FieldIRecordingStore {
    private static final String PREFS_NAME = "fieldi_gps_recording_prefs";
    private static final String KEY_ACTIVE_SESSIONS = "active_sessions_json";
    private static final String KEY_STATUS = "service_status";
    private static final String KEY_LAST_ERROR = "last_error";
    private static final String KEY_LAST_FIX_TS = "last_fix_ts";
    private static final String KEY_INTERRUPTED = "interrupted_on_restart";
    private static final String KEY_NEXT_SEQ = "next_sample_seq";
    private static final String BUFFER_FILE_NAME = "fieldi_gps_buffer.jsonl";

    private static final Object FILE_LOCK = new Object();

    static final String STATUS_STOPPED = "stopped";
    static final String STATUS_RUNNING = "running";
    static final String STATUS_GPS_DISABLED = "gps-disabled";
    static final String STATUS_PERMISSION_REVOKED = "permission-revoked";
    static final String STATUS_INTERRUPTED = "interrupted-by-system";
    static final String STATUS_ERROR = "error";

    private FieldIRecordingStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static File bufferFile(Context context) {
        return new File(context.getApplicationContext().getFilesDir(), BUFFER_FILE_NAME);
    }

    static Map<String, Integer> loadActiveSessions(Context context) {
        Map<String, Integer> result = new HashMap<>();
        String raw = prefs(context).getString(KEY_ACTIVE_SESSIONS, "{}");
        try {
            JSONObject obj = new JSONObject(raw == null ? "{}" : raw);
            Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                String sessionId = keys.next();
                int segmentIndex = Math.max(0, obj.optInt(sessionId, 0));
                result.put(sessionId, segmentIndex);
            }
        } catch (JSONException ignored) {
            // Return empty map safely if corrupted
        }
        return result;
    }

    static void saveActiveSessions(Context context, Map<String, Integer> sessions) {
        JSONObject obj = new JSONObject();
        for (Map.Entry<String, Integer> entry : sessions.entrySet()) {
            try {
                obj.put(entry.getKey(), Math.max(0, entry.getValue()));
            } catch (JSONException ignored) {
                // Skip invalid entry
            }
        }
        prefs(context).edit().putString(KEY_ACTIVE_SESSIONS, obj.toString()).apply();
    }

    static void setServiceStatus(Context context, String status, String lastError, boolean interrupted) {
        SharedPreferences.Editor editor = prefs(context).edit();
        editor.putString(KEY_STATUS, status);
        if (lastError == null) {
            editor.remove(KEY_LAST_ERROR);
        } else {
            editor.putString(KEY_LAST_ERROR, lastError);
        }
        editor.putBoolean(KEY_INTERRUPTED, interrupted);
        editor.apply();
    }

    static String getServiceStatus(Context context) {
        return prefs(context).getString(KEY_STATUS, STATUS_STOPPED);
    }

    static String getLastError(Context context) {
        return prefs(context).getString(KEY_LAST_ERROR, null);
    }

    static boolean isInterruptedOnRestart(Context context) {
        return prefs(context).getBoolean(KEY_INTERRUPTED, false);
    }

    static void clearInterruptedFlag(Context context) {
        prefs(context).edit().putBoolean(KEY_INTERRUPTED, false).apply();
    }

    static long getLastFixTimestamp(Context context) {
        return prefs(context).getLong(KEY_LAST_FIX_TS, 0L);
    }

    static void setLastFixTimestamp(Context context, long timestamp) {
        prefs(context).edit().putLong(KEY_LAST_FIX_TS, timestamp).apply();
    }

    /**
     * Appends one genuine GPS sample to the durable JSONL buffer and returns its sequence number.
     */
    static long appendSample(Context context, JSONObject sample) {
        synchronized (FILE_LOCK) {
            SharedPreferences p = prefs(context);
            long seq = p.getLong(KEY_NEXT_SEQ, 1L);
            p.edit().putLong(KEY_NEXT_SEQ, seq + 1L).apply();
            try {
                sample.put("seq", seq);
                File file = bufferFile(context);
                try (BufferedWriter writer = new BufferedWriter(new FileWriter(file, true))) {
                    writer.write(sample.toString());
                    writer.newLine();
                    writer.flush();
                }
            } catch (JSONException | IOException ignored) {
                return -1L;
            }
            return seq;
        }
    }

    /**
     * Reads all buffered samples without deleting them (two-phase commit with JS IndexedDB).
     */
    static DrainResult readBufferedSamples(Context context) {
        synchronized (FILE_LOCK) {
            JSONArray samples = new JSONArray();
            long maxSeq = 0L;
            File file = bufferFile(context);
            if (!file.exists()) {
                return new DrainResult(samples, 0L);
            }
            try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.trim().isEmpty()) continue;
                    try {
                        JSONObject obj = new JSONObject(line);
                        long seq = obj.optLong("seq", 0L);
                        if (seq > maxSeq) maxSeq = seq;
                        samples.put(obj);
                    } catch (JSONException ignored) {
                        // Skip malformed line without losing valid samples
                    }
                }
            } catch (IOException ignored) {
                // Return what was read safely
            }
            return new DrainResult(samples, maxSeq);
        }
    }

    /**
     * Removes only samples with seq <= acknowledgedSeq after JS confirms durable IndexedDB write.
     */
    static int acknowledgeSamples(Context context, long acknowledgedSeq) {
        if (acknowledgedSeq <= 0L) return 0;
        synchronized (FILE_LOCK) {
            File file = bufferFile(context);
            if (!file.exists()) return 0;
            List<String> retained = new ArrayList<>();
            int removed = 0;
            try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.trim().isEmpty()) continue;
                    try {
                        JSONObject obj = new JSONObject(line);
                        long seq = obj.optLong("seq", 0L);
                        if (seq > acknowledgedSeq) {
                            retained.add(line);
                        } else {
                            removed++;
                        }
                    } catch (JSONException ignored) {
                        removed++;
                    }
                }
            } catch (IOException ignored) {
                return 0;
            }

            if (retained.isEmpty()) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
                return removed;
            }

            try (BufferedWriter writer = new BufferedWriter(new FileWriter(file, false))) {
                for (String line : retained) {
                    writer.write(line);
                    writer.newLine();
                }
                writer.flush();
            } catch (IOException ignored) {
                return 0;
            }
            return removed;
        }
    }

    static int getBufferedCount(Context context) {
        synchronized (FILE_LOCK) {
            File file = bufferFile(context);
            if (!file.exists()) return 0;
            int count = 0;
            try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.trim().isEmpty()) count++;
                }
            } catch (IOException ignored) {
                return 0;
            }
            return count;
        }
    }

    static final class DrainResult {
        final JSONArray samples;
        final long maxSequence;

        DrainResult(JSONArray samples, long maxSequence) {
            this.samples = samples;
            this.maxSequence = maxSequence;
        }
    }
}
