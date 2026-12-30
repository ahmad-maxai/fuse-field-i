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
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Thread-safe durable JSONL store for native Android network intelligence
 * measurements collected during active field sessions (including while locked
 * or while the WebView is suspended). Uses two-phase drain/ack with IndexedDB.
 */
final class FieldINetworkStore {
    private static final String PREFS_NAME = "fieldi_network_monitor_prefs";
    private static final String KEY_INCLUDE_SIGNAL = "include_signal_info";
    private static final String KEY_INCLUDE_CONNECTIVITY = "include_connectivity_info";
    private static final String KEY_NEXT_SEQ = "next_network_seq";
    private static final String KEY_LAST_TS = "last_network_ts";
    private static final String KEY_LAST_SNAPSHOT = "last_network_snapshot_json";
    private static final String BUFFER_FILE_NAME = "fieldi_network_buffer.jsonl";

    private static final Object FILE_LOCK = new Object();

    private FieldINetworkStore() {}

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private static File bufferFile(Context context) {
        return new File(context.getApplicationContext().getFilesDir(), BUFFER_FILE_NAME);
    }

    static boolean isIncludeSignalEnabled(Context context) {
        return prefs(context).getBoolean(KEY_INCLUDE_SIGNAL, true);
    }

    static boolean isIncludeConnectivityEnabled(Context context) {
        return prefs(context).getBoolean(KEY_INCLUDE_CONNECTIVITY, true);
    }

    static void savePreferences(Context context, boolean includeSignal, boolean includeConnectivity) {
        prefs(context).edit()
            .putBoolean(KEY_INCLUDE_SIGNAL, includeSignal)
            .putBoolean(KEY_INCLUDE_CONNECTIVITY, includeConnectivity)
            .apply();
    }

    static long getLastMeasurementTimestamp(Context context) {
        return prefs(context).getLong(KEY_LAST_TS, 0L);
    }

    static void saveLastSnapshot(Context context, JSONObject snapshot, long timestamp) {
        prefs(context).edit()
            .putString(KEY_LAST_SNAPSHOT, snapshot.toString())
            .putLong(KEY_LAST_TS, timestamp)
            .apply();
    }

    static JSONObject getLastSnapshot(Context context) {
        String raw = prefs(context).getString(KEY_LAST_SNAPSHOT, null);
        if (raw == null || raw.isEmpty()) return null;
        try {
            return new JSONObject(raw);
        } catch (JSONException ignored) {
            return null;
        }
    }

    /**
     * Appends a batch of genuine network measurements in a single synchronized file write.
     */
    static List<JSONObject> appendBatch(Context context, List<JSONObject> entries) {
        List<JSONObject> persisted = new ArrayList<>();
        if (entries == null || entries.isEmpty()) return persisted;

        synchronized (FILE_LOCK) {
            SharedPreferences p = prefs(context);
            long seq = p.getLong(KEY_NEXT_SEQ, 1L);
            File file = bufferFile(context);
            try (BufferedWriter writer = new BufferedWriter(new FileWriter(file, true))) {
                for (JSONObject entry : entries) {
                    long assignedSeq = seq++;
                    entry.put("seq", assignedSeq);
                    if (!entry.has("id")) {
                        String sessionId = entry.optString("sessionId", "unknown");
                        long ts = entry.optLong("timestamp", System.currentTimeMillis());
                        entry.put("id", "net-" + sessionId + "-" + ts + "-" + assignedSeq);
                    }
                    writer.write(entry.toString());
                    writer.newLine();
                    persisted.add(entry);
                }
                writer.flush();
                p.edit().putLong(KEY_NEXT_SEQ, seq).apply();
            } catch (JSONException | IOException ignored) {
                return persisted;
            }
        }
        return persisted;
    }

    static DrainResult readBufferedMeasurements(Context context) {
        synchronized (FILE_LOCK) {
            JSONArray items = new JSONArray();
            long maxSeq = 0L;
            File file = bufferFile(context);
            if (!file.exists()) {
                return new DrainResult(items, 0L);
            }
            try (BufferedReader reader = new BufferedReader(new FileReader(file))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.trim().isEmpty()) continue;
                    try {
                        JSONObject obj = new JSONObject(line);
                        long seq = obj.optLong("seq", 0L);
                        if (seq > maxSeq) maxSeq = seq;
                        items.put(obj);
                    } catch (JSONException ignored) {
                        // Preserve remaining valid entries
                    }
                }
            } catch (IOException ignored) {
                // Return what was read safely
            }
            return new DrainResult(items, maxSeq);
        }
    }

    static int acknowledgeMeasurements(Context context, long acknowledgedSeq) {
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
        final JSONArray items;
        final long maxSequence;

        DrainResult(JSONArray items, long maxSequence) {
            this.items = items;
            this.maxSequence = maxSequence;
        }
    }
}
