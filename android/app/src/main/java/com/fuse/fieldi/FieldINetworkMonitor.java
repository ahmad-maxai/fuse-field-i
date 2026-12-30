package com.fuse.fieldi;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.telephony.CellIdentity;
import android.telephony.CellIdentityGsm;
import android.telephony.CellIdentityLte;
import android.telephony.CellIdentityNr;
import android.telephony.CellIdentityWcdma;
import android.telephony.CellInfo;
import android.telephony.CellInfoGsm;
import android.telephony.CellInfoLte;
import android.telephony.CellInfoNr;
import android.telephony.CellInfoWcdma;
import android.telephony.CellSignalStrength;
import android.telephony.CellSignalStrengthGsm;
import android.telephony.CellSignalStrengthLte;
import android.telephony.CellSignalStrengthNr;
import android.telephony.CellSignalStrengthWcdma;
import android.telephony.PhoneStateListener;
import android.telephony.ServiceState;
import android.telephony.SignalStrength;
import android.telephony.TelephonyCallback;
import android.telephony.TelephonyDisplayInfo;
import android.telephony.TelephonyManager;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executor;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Shared native Android network intelligence collector owned by FieldILocationService.
 *
 * Guarantees:
 * - Single set of ConnectivityManager / TelephonyManager listeners shared across ALL active sessions.
 * - Zero fabricated or zero-coerced measurements; unavailable/restricted fields stay JSONObject.NULL.
 * - Explicit availability flags per domain: measured | unavailable | restricted | permission-denied.
 * - Privacy-first: does NOT read SSID, BSSID, Wi-Fi credentials, MAC, IMEI, IMSI, or phone numbers.
 * - Batched durable JSONL persistence via FieldINetworkStore to reduce disk writes.
 */
final class FieldINetworkMonitor {
    private static final long PERIODIC_INTERVAL_MS = 10_000L;
    private static final long EVENT_DEBOUNCE_MS = 2_000L;
    private static final long FLUSH_INTERVAL_MS = 10_000L;
    private static final int FLUSH_BATCH_SIZE = 10;
    private static final long MAX_GPS_STALENESS_MS = 30_000L;

    interface Listener {
        void onNetworkMeasurement(JSONObject measurement);
        void onNetworkStatusChange(String status, @Nullable String message);
    }

    private final Context appContext;
    private final ConnectivityManager connectivityManager;
    private final TelephonyManager telephonyManager;
    private final WifiManager wifiManager;

    private HandlerThread workerThread;
    private Handler workerHandler;
    private Executor workerExecutor;

    private volatile Listener listener;
    private volatile boolean monitoring = false;
    private volatile Set<String> currentSessionIds;
    private volatile Location lastLocation;
    private volatile long lastLocationTimeMs = 0L;

    private volatile String lastEventReason = "initial";
    private volatile boolean lastNetworkConnected = false;
    private volatile String lastActiveTransport = "none";
    private volatile boolean lastInternetValidated = false;
    private volatile int lastOverrideNetworkType = 0; // OVERRIDE_NETWORK_TYPE_NONE (API 30+)
    private static final int OVERRIDE_NR_NSA = 3; // TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_NSA
    private static final int OVERRIDE_NR_ADVANCED = 5; // TelephonyDisplayInfo.OVERRIDE_NETWORK_TYPE_NR_ADVANCED
    private volatile ServiceState latestServiceState;
    private volatile SignalStrength latestSignalStrength;
    private volatile long lastSampleEmitMs = 0L;

    private ConnectivityManager.NetworkCallback networkCallback;
    private Object telephonyCallbackApi31;
    private PhoneStateListener phoneStateListenerLegacy;

    private final List<JSONObject> pendingBatch = new ArrayList<>();
    private final Object batchLock = new Object();

    private final Runnable periodicRunnable = new Runnable() {
        @Override
        public void run() {
            if (!monitoring) return;
            captureAndQueue("periodic");
            if (workerHandler != null) {
                workerHandler.postDelayed(this, PERIODIC_INTERVAL_MS);
            }
        }
    };

    private final Runnable flushRunnable = new Runnable() {
        @Override
        public void run() {
            flushPendingBatch();
            if (monitoring && workerHandler != null) {
                workerHandler.postDelayed(this, FLUSH_INTERVAL_MS);
            }
        }
    };

    FieldINetworkMonitor(Context context) {
        this.appContext = context.getApplicationContext();
        this.connectivityManager = (ConnectivityManager) appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
        this.telephonyManager = (TelephonyManager) appContext.getSystemService(Context.TELEPHONY_SERVICE);
        this.wifiManager = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
    }

    void setListener(@Nullable Listener listener) {
        this.listener = listener;
    }

    boolean isMonitoring() {
        return monitoring;
    }

    void updateActiveSessions(Set<String> sessionIds) {
        this.currentSessionIds = sessionIds;
    }

    void updateLocation(@Nullable Location location) {
        if (location == null) return;
        double lat = location.getLatitude();
        double lng = location.getLongitude();
        if (!Double.isFinite(lat) || !Double.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            return;
        }
        this.lastLocation = new Location(location);
        this.lastLocationTimeMs = location.getTime() > 0 ? location.getTime() : System.currentTimeMillis();
    }

    synchronized void start() {
        if (monitoring) return;
        ensureWorker();
        monitoring = true;
        registerCallbacks();
        notifyStatus("monitoring", null);
        workerHandler.post(() -> captureAndQueue("session-start"));
        workerHandler.postDelayed(periodicRunnable, PERIODIC_INTERVAL_MS);
        workerHandler.postDelayed(flushRunnable, FLUSH_INTERVAL_MS);
    }

    synchronized void stop() {
        if (!monitoring) return;
        monitoring = false;
        if (workerHandler != null) {
            workerHandler.removeCallbacks(periodicRunnable);
            workerHandler.removeCallbacks(flushRunnable);
        }
        unregisterCallbacks();
        flushPendingBatch();
        notifyStatus("stopped", null);
    }

    synchronized void destroy() {
        stop();
        if (workerThread != null) {
            workerThread.quitSafely();
            workerThread = null;
            workerHandler = null;
            workerExecutor = null;
        }
    }

    private void ensureWorker() {
        if (workerThread != null && workerThread.isAlive()) return;
        workerThread = new HandlerThread("FieldINetworkWorker");
        workerThread.start();
        workerHandler = new Handler(workerThread.getLooper());
        workerExecutor = command -> {
            if (workerHandler != null) {
                workerHandler.post(command);
            }
        };
    }

    private boolean hasPermission(String permission) {
        return ContextCompat.checkSelfPermission(appContext, permission) == PackageManager.PERMISSION_GRANTED;
    }

    private void registerCallbacks() {
        registerConnectivityCallback();
        registerTelephonyCallback();
    }

    private void unregisterCallbacks() {
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {}
            networkCallback = null;
        }

        if (telephonyManager != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && telephonyCallbackApi31 instanceof TelephonyCallback) {
                try {
                    telephonyManager.unregisterTelephonyCallback((TelephonyCallback) telephonyCallbackApi31);
                } catch (Exception ignored) {}
                telephonyCallbackApi31 = null;
            }
            if (phoneStateListenerLegacy != null) {
                try {
                    //noinspection deprecation
                    telephonyManager.listen(phoneStateListenerLegacy, PhoneStateListener.LISTEN_NONE);
                } catch (Exception ignored) {}
                phoneStateListenerLegacy = null;
            }
        }
    }

    private void registerConnectivityCallback() {
        if (connectivityManager == null) return;
        if (!hasPermission(Manifest.permission.ACCESS_NETWORK_STATE)) {
            notifyStatus("permission-denied", "ACCESS_NETWORK_STATE permission unavailable.");
            return;
        }

        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                lastNetworkConnected = true;
                scheduleEventCapture("network-available", true);
            }

            @Override
            public void onLost(@NonNull Network network) {
                lastNetworkConnected = false;
                lastInternetValidated = false;
                lastActiveTransport = "none";
                scheduleEventCapture("network-lost", true);
            }

            @Override
            public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
                lastNetworkConnected = true;
                lastInternetValidated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
                lastActiveTransport = resolveTransport(caps);
                scheduleEventCapture("capabilities-changed", false);
            }
        };

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                connectivityManager.registerDefaultNetworkCallback(networkCallback);
            }
        } catch (SecurityException se) {
            notifyStatus("permission-denied", "Android denied default network callback: " + se.getMessage());
        } catch (Exception ex) {
            notifyStatus("error", "Network callback registration failed: " + ex.getMessage());
        }
    }

    private void registerTelephonyCallback() {
        if (telephonyManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            registerTelephonyCallbackApi31();
        } else {
            registerLegacyPhoneStateListener();
        }
    }

    @RequiresApi(api = Build.VERSION_CODES.S)
    private void registerTelephonyCallbackApi31() {
        if (workerExecutor == null) return;
        try {
            FieldITelephonyCallback cb = new FieldITelephonyCallback();
            telephonyCallbackApi31 = cb;
            telephonyManager.registerTelephonyCallback(workerExecutor, cb);
        } catch (SecurityException ignored) {
            // READ_PHONE_STATE or location restricted — keep graceful degradation
        } catch (Exception ignored) {}
    }

    @SuppressWarnings("deprecation")
    private void registerLegacyPhoneStateListener() {
        if (workerHandler == null) return;
        try {
            phoneStateListenerLegacy = new PhoneStateListener() {
                @Override
                public void onSignalStrengthsChanged(SignalStrength signalStrength) {
                    latestSignalStrength = signalStrength;
                    scheduleEventCapture("signal-changed", false);
                }

                @Override
                public void onServiceStateChanged(ServiceState serviceState) {
                    latestServiceState = serviceState;
                    scheduleEventCapture("service-state-changed", false);
                }
            };
            int events = PhoneStateListener.LISTEN_SIGNAL_STRENGTHS | PhoneStateListener.LISTEN_SERVICE_STATE;
            telephonyManager.listen(phoneStateListenerLegacy, events);
        } catch (SecurityException ignored) {
            // Graceful degradation if restricted
        } catch (Exception ignored) {}
    }

    @RequiresApi(api = Build.VERSION_CODES.S)
    private final class FieldITelephonyCallback extends TelephonyCallback
        implements TelephonyCallback.SignalStrengthsListener,
                   TelephonyCallback.ServiceStateListener,
                   TelephonyCallback.DisplayInfoListener {

        @Override
        public void onSignalStrengthsChanged(@NonNull SignalStrength signalStrength) {
            latestSignalStrength = signalStrength;
            scheduleEventCapture("signal-changed", false);
        }

        @Override
        public void onServiceStateChanged(@NonNull ServiceState serviceState) {
            latestServiceState = serviceState;
            scheduleEventCapture("service-state-changed", false);
        }

        @Override
        public void onDisplayInfoChanged(@NonNull TelephonyDisplayInfo telephonyDisplayInfo) {
            lastOverrideNetworkType = telephonyDisplayInfo.getOverrideNetworkType();
            scheduleEventCapture("display-info-changed", false);
        }
    }

    private void scheduleEventCapture(String reason, boolean immediate) {
        if (!monitoring || workerHandler == null) return;
        lastEventReason = reason;
        long now = System.currentTimeMillis();
        if (!immediate && (now - lastSampleEmitMs) < EVENT_DEBOUNCE_MS) {
            return;
        }
        workerHandler.post(() -> captureAndQueue(reason));
    }

    JSONObject buildCurrentSnapshot(String triggerEvent) {
        long now = System.currentTimeMillis();
        boolean includeSignal = FieldINetworkStore.isIncludeSignalEnabled(appContext);
        boolean includeConnectivity = FieldINetworkStore.isIncludeConnectivityEnabled(appContext);

        JSONObject snap = new JSONObject();
        try {
            snap.put("timestamp", now);
            snap.put("triggerEvent", triggerEvent);
            snap.put("source", "native-android");

            // Geographic association — ONLY real GPS coordinates; never fabricated
            Location loc = lastLocation;
            boolean hasFreshLoc = loc != null && (now - lastLocationTimeMs) <= MAX_GPS_STALENESS_MS;
            if (hasFreshLoc) {
                snap.put("latitude", loc.getLatitude());
                snap.put("longitude", loc.getLongitude());
                snap.put("gpsAccuracyMeters", loc.hasAccuracy() && Float.isFinite(loc.getAccuracy())
                    ? (double) loc.getAccuracy() : JSONObject.NULL);
                snap.put("gpsFixTimestamp", lastLocationTimeMs);
                snap.put("locationStatus", "attached");
            } else {
                snap.put("latitude", JSONObject.NULL);
                snap.put("longitude", JSONObject.NULL);
                snap.put("gpsAccuracyMeters", JSONObject.NULL);
                snap.put("gpsFixTimestamp", JSONObject.NULL);
                snap.put("locationStatus", "unavailable");
            }

            // General connectivity
            if (includeConnectivity) {
                populateConnectivity(snap);
            } else {
                snap.put("connectivityStatus", "disabled-by-preference");
                snap.put("isConnected", JSONObject.NULL);
                snap.put("internetValidated", JSONObject.NULL);
                snap.put("activeTransport", "unavailable");
            }

            // Cellular & Wi-Fi radio info
            if (includeSignal) {
                populateCellular(snap);
                populateWifi(snap);
            } else {
                snap.put("cellularStatus", "disabled-by-preference");
                snap.put("wifiStatus", "disabled-by-preference");
                snap.put("networkGeneration", "unavailable");
                snap.put("cellularNetworkType", "unavailable");
                snap.put("signalDbm", JSONObject.NULL);
                snap.put("signalLevel", JSONObject.NULL);
            }
        } catch (JSONException ignored) {}

        FieldINetworkStore.saveLastSnapshot(appContext, snap, now);
        return snap;
    }

    private void populateConnectivity(JSONObject snap) throws JSONException {
        if (connectivityManager == null) {
            snap.put("connectivityStatus", "unavailable");
            snap.put("isConnected", JSONObject.NULL);
            snap.put("internetValidated", JSONObject.NULL);
            snap.put("activeTransport", "none");
            return;
        }
        if (!hasPermission(Manifest.permission.ACCESS_NETWORK_STATE)) {
            snap.put("connectivityStatus", "permission-denied");
            snap.put("isConnected", JSONObject.NULL);
            snap.put("internetValidated", JSONObject.NULL);
            snap.put("activeTransport", "restricted");
            return;
        }

        try {
            Network active = connectivityManager.getActiveNetwork();
            if (active == null) {
                lastNetworkConnected = false;
                lastInternetValidated = false;
                lastActiveTransport = "none";
                snap.put("connectivityStatus", "measured");
                snap.put("isConnected", false);
                snap.put("internetValidated", false);
                snap.put("activeTransport", "none");
                snap.put("isMetered", JSONObject.NULL);
                return;
            }
            NetworkCapabilities caps = connectivityManager.getNetworkCapabilities(active);
            if (caps == null) {
                snap.put("connectivityStatus", "unavailable");
                snap.put("isConnected", lastNetworkConnected);
                snap.put("internetValidated", lastInternetValidated);
                snap.put("activeTransport", lastActiveTransport);
                snap.put("isMetered", JSONObject.NULL);
                return;
            }
            String transport = resolveTransport(caps);
            boolean validated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
            boolean metered = !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED);
            lastNetworkConnected = true;
            lastInternetValidated = validated;
            lastActiveTransport = transport;

            snap.put("connectivityStatus", "measured");
            snap.put("isConnected", true);
            snap.put("internetValidated", validated);
            snap.put("activeTransport", transport);
            snap.put("isMetered", metered);
        } catch (SecurityException se) {
            snap.put("connectivityStatus", "permission-denied");
            snap.put("isConnected", JSONObject.NULL);
            snap.put("internetValidated", JSONObject.NULL);
            snap.put("activeTransport", "restricted");
        }
    }

    private String resolveTransport(NetworkCapabilities caps) {
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "cellular";
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return "wifi";
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "ethernet";
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH)) return "bluetooth";
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return "vpn";
        return "other";
    }

    @SuppressLint("MissingPermission")
    private void populateCellular(JSONObject snap) throws JSONException {
        if (telephonyManager == null) {
            snap.put("cellularStatus", "unavailable");
            snap.put("cellularNetworkType", "unavailable");
            snap.put("networkGeneration", "unavailable");
            snap.put("operatorName", JSONObject.NULL);
            snap.put("mcc", JSONObject.NULL);
            snap.put("mnc", JSONObject.NULL);
            snap.put("signalDbm", JSONObject.NULL);
            snap.put("signalLevel", JSONObject.NULL);
            snap.put("rsrp", JSONObject.NULL);
            snap.put("rsrq", JSONObject.NULL);
            snap.put("rssnr", JSONObject.NULL);
            snap.put("cqi", JSONObject.NULL);
            snap.put("cellIdentityStatus", "unavailable");
            snap.put("registrationState", "unavailable");
            return;
        }

        boolean hasPhoneState = hasPermission(Manifest.permission.READ_PHONE_STATE);
        boolean hasFineLocation = hasPermission(Manifest.permission.ACCESS_FINE_LOCATION);

        // Operator name (public metadata when telephony present)
        String opName = null;
        try {
            String raw = telephonyManager.getNetworkOperatorName();
            if (raw != null && !raw.trim().isEmpty()) {
                opName = raw.trim();
            }
        } catch (Exception ignored) {}
        snap.put("operatorName", opName != null ? opName : JSONObject.NULL);

        String mcc = null;
        String mnc = null;
        try {
            String opCode = telephonyManager.getNetworkOperator();
            if (opCode != null && opCode.length() >= 5) {
                mcc = opCode.substring(0, 3);
                mnc = opCode.substring(3);
            }
        } catch (Exception ignored) {}
        snap.put("mcc", mcc != null ? mcc : JSONObject.NULL);
        snap.put("mnc", mnc != null ? mnc : JSONObject.NULL);

        // Network type & generation (requires READ_PHONE_STATE on Android 10+ for getDataNetworkType)
        int dataType = TelephonyManager.NETWORK_TYPE_UNKNOWN;
        if (hasPhoneState) {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    dataType = telephonyManager.getDataNetworkType();
                } else {
                    //noinspection deprecation
                    dataType = telephonyManager.getNetworkType();
                }
            } catch (SecurityException ignored) {
                dataType = TelephonyManager.NETWORK_TYPE_UNKNOWN;
            }
        }

        String networkTypeLabel = mapNetworkTypeLabel(dataType, lastOverrideNetworkType);
        String generationLabel = mapNetworkGeneration(dataType, lastOverrideNetworkType);
        snap.put("cellularNetworkType", hasPhoneState ? networkTypeLabel : "permission-denied");
        snap.put("networkGeneration", hasPhoneState ? generationLabel : "permission-denied");

        // Service registration state
        String regState = "unavailable";
        ServiceState ss = latestServiceState;
        if (ss == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && (hasPhoneState || hasFineLocation)) {
            try {
                ss = telephonyManager.getServiceState();
            } catch (SecurityException ignored) {}
        }
        if (ss != null) {
            switch (ss.getState()) {
                case ServiceState.STATE_IN_SERVICE:
                    regState = "in-service";
                    break;
                case ServiceState.STATE_OUT_OF_SERVICE:
                    regState = "out-of-service";
                    break;
                case ServiceState.STATE_EMERGENCY_ONLY:
                    regState = "emergency-only";
                    break;
                case ServiceState.STATE_POWER_OFF:
                    regState = "power-off";
                    break;
                default:
                    regState = "unknown";
                    break;
            }
        }
        snap.put("registrationState", regState);

        // Signal strength (never invent or coerce unavailable to 0)
        Integer signalDbm = null;
        Integer signalLevel = null;
        Integer rsrp = null;
        Integer rsrq = null;
        Integer rssnr = null;
        Integer cqi = null;
        String cellIdStatus = hasFineLocation ? "unavailable" : "permission-denied";

        SignalStrength sig = latestSignalStrength;
        if (sig == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                sig = telephonyManager.getSignalStrength();
            } catch (SecurityException ignored) {}
        }

        if (sig != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            List<CellSignalStrength> list = sig.getCellSignalStrengths();
            if (list != null && !list.isEmpty()) {
                CellSignalStrength best = list.get(0);
                int dbm = best.getDbm();
                if (dbm != CellInfo.UNAVAILABLE && dbm > -160 && dbm < 0) {
                    signalDbm = dbm;
                }
                int lvl = best.getLevel();
                if (lvl >= 0 && lvl <= 4) {
                    signalLevel = lvl;
                }
                if (best instanceof CellSignalStrengthLte) {
                    CellSignalStrengthLte lte = (CellSignalStrengthLte) best;
                    if (lte.getRsrp() != CellInfo.UNAVAILABLE) rsrp = lte.getRsrp();
                    if (lte.getRsrq() != CellInfo.UNAVAILABLE) rsrq = lte.getRsrq();
                    if (lte.getRssnr() != CellInfo.UNAVAILABLE) rssnr = lte.getRssnr();
                    if (lte.getCqi() != CellInfo.UNAVAILABLE) cqi = lte.getCqi();
                } else if (best instanceof CellSignalStrengthNr) {
                    CellSignalStrengthNr nr = (CellSignalStrengthNr) best;
                    if (nr.getSsRsrp() != CellInfo.UNAVAILABLE) rsrp = nr.getSsRsrp();
                    if (nr.getSsRsrq() != CellInfo.UNAVAILABLE) rsrq = nr.getSsRsrq();
                    if (nr.getSsSinr() != CellInfo.UNAVAILABLE) rssnr = nr.getSsSinr();
                }
            }
        } else if (sig != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            int lvl = sig.getLevel();
            if (lvl >= 0 && lvl <= 4) {
                signalLevel = lvl;
            }
        }

        // Cell identity only where ACCESS_FINE_LOCATION is explicitly granted
        if (hasFineLocation) {
            try {
                List<CellInfo> cellInfos = telephonyManager.getAllCellInfo();
                if (cellInfos != null) {
                    for (CellInfo info : cellInfos) {
                        if (!info.isRegistered()) continue;
                        if (info instanceof CellInfoLte) {
                            CellInfoLte lte = (CellInfoLte) info;
                            CellSignalStrengthLte s = lte.getCellSignalStrength();
                            if (signalDbm == null && s.getDbm() != CellInfo.UNAVAILABLE && s.getDbm() < 0) signalDbm = s.getDbm();
                            if (rsrp == null && s.getRsrp() != CellInfo.UNAVAILABLE) rsrp = s.getRsrp();
                            if (rsrq == null && s.getRsrq() != CellInfo.UNAVAILABLE) rsrq = s.getRsrq();
                            if (rssnr == null && s.getRssnr() != CellInfo.UNAVAILABLE) rssnr = s.getRssnr();
                            CellIdentityLte id = lte.getCellIdentity();
                            if (id.getCi() != CellInfo.UNAVAILABLE) snap.put("cellId", id.getCi());
                            if (id.getTac() != CellInfo.UNAVAILABLE) snap.put("tac", id.getTac());
                            if (id.getPci() != CellInfo.UNAVAILABLE) snap.put("pci", id.getPci());
                            cellIdStatus = "measured";
                            break;
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && info instanceof CellInfoNr) {
                            CellInfoNr nr = (CellInfoNr) info;
                            CellSignalStrength cs = nr.getCellSignalStrength();
                            if (cs instanceof CellSignalStrengthNr) {
                                CellSignalStrengthNr s = (CellSignalStrengthNr) cs;
                                if (signalDbm == null && s.getDbm() != CellInfo.UNAVAILABLE && s.getDbm() < 0) signalDbm = s.getDbm();
                                if (rsrp == null && s.getSsRsrp() != CellInfo.UNAVAILABLE) rsrp = s.getSsRsrp();
                                if (rsrq == null && s.getSsRsrq() != CellInfo.UNAVAILABLE) rsrq = s.getSsRsrq();
                                if (rssnr == null && s.getSsSinr() != CellInfo.UNAVAILABLE) rssnr = s.getSsSinr();
                            }
                            CellIdentity cid = nr.getCellIdentity();
                            if (cid instanceof CellIdentityNr) {
                                CellIdentityNr nrId = (CellIdentityNr) cid;
                                if (nrId.getNci() != CellInfo.UNAVAILABLE_LONG) snap.put("cellId", nrId.getNci());
                                if (nrId.getTac() != CellInfo.UNAVAILABLE) snap.put("tac", nrId.getTac());
                                if (nrId.getPci() != CellInfo.UNAVAILABLE) snap.put("pci", nrId.getPci());
                            }
                            cellIdStatus = "measured";
                            break;
                        } else if (info instanceof CellInfoWcdma) {
                            CellInfoWcdma w = (CellInfoWcdma) info;
                            CellSignalStrengthWcdma s = w.getCellSignalStrength();
                            if (signalDbm == null && s.getDbm() != CellInfo.UNAVAILABLE && s.getDbm() < 0) signalDbm = s.getDbm();
                            CellIdentityWcdma id = w.getCellIdentity();
                            if (id.getCid() != CellInfo.UNAVAILABLE) snap.put("cellId", id.getCid());
                            if (id.getLac() != CellInfo.UNAVAILABLE) snap.put("tac", id.getLac());
                            cellIdStatus = "measured";
                            break;
                        } else if (info instanceof CellInfoGsm) {
                            CellInfoGsm g = (CellInfoGsm) info;
                            CellSignalStrengthGsm s = g.getCellSignalStrength();
                            if (signalDbm == null && s.getDbm() != CellInfo.UNAVAILABLE && s.getDbm() < 0) signalDbm = s.getDbm();
                            CellIdentityGsm id = g.getCellIdentity();
                            if (id.getCid() != CellInfo.UNAVAILABLE) snap.put("cellId", id.getCid());
                            if (id.getLac() != CellInfo.UNAVAILABLE) snap.put("tac", id.getLac());
                            cellIdStatus = "measured";
                            break;
                        }
                    }
                }
            } catch (SecurityException se) {
                cellIdStatus = "permission-denied";
            } catch (Exception ignored) {
                cellIdStatus = "unavailable";
            }
        }

        boolean hasAnyCellularSignal = signalDbm != null || rsrp != null || signalLevel != null;
        snap.put("cellularStatus", hasAnyCellularSignal ? "measured" : (hasPhoneState ? "unavailable" : "permission-denied"));
        snap.put("signalDbm", signalDbm != null ? signalDbm : JSONObject.NULL);
        snap.put("signalLevel", signalLevel != null ? signalLevel : JSONObject.NULL);
        snap.put("rsrp", rsrp != null ? rsrp : JSONObject.NULL);
        snap.put("rsrq", rsrq != null ? rsrq : JSONObject.NULL);
        snap.put("rssnr", rssnr != null ? rssnr : JSONObject.NULL);
        snap.put("cqi", cqi != null ? cqi : JSONObject.NULL);
        snap.put("cellIdentityStatus", cellIdStatus);
    }

    /**
     * Reads non-identifying Wi-Fi radio metrics only (RSSI, link speed, frequency band).
     * Never collects or stores SSID, BSSID, MAC addresses, or Wi-Fi credentials.
     */
    @SuppressLint("MissingPermission")
    private void populateWifi(JSONObject snap) throws JSONException {
        if (wifiManager == null) {
            snap.put("wifiStatus", "unavailable");
            snap.put("wifiConnected", JSONObject.NULL);
            snap.put("wifiRssiDbm", JSONObject.NULL);
            snap.put("wifiLinkSpeedMbps", JSONObject.NULL);
            snap.put("wifiFrequencyMhz", JSONObject.NULL);
            snap.put("wifiBand", "unavailable");
            return;
        }
        if (!hasPermission(Manifest.permission.ACCESS_WIFI_STATE)) {
            snap.put("wifiStatus", "permission-denied");
            snap.put("wifiConnected", JSONObject.NULL);
            snap.put("wifiRssiDbm", JSONObject.NULL);
            snap.put("wifiLinkSpeedMbps", JSONObject.NULL);
            snap.put("wifiFrequencyMhz", JSONObject.NULL);
            snap.put("wifiBand", "restricted");
            return;
        }

        boolean onWifi = "wifi".equals(lastActiveTransport);
        if (!onWifi) {
            snap.put("wifiStatus", "measured");
            snap.put("wifiConnected", false);
            snap.put("wifiRssiDbm", JSONObject.NULL);
            snap.put("wifiLinkSpeedMbps", JSONObject.NULL);
            snap.put("wifiFrequencyMhz", JSONObject.NULL);
            snap.put("wifiBand", "unavailable");
            return;
        }

        try {
            //noinspection deprecation
            WifiInfo info = wifiManager.getConnectionInfo();
            if (info == null || info.getNetworkId() == -1) {
                snap.put("wifiStatus", "restricted");
                snap.put("wifiConnected", true);
                snap.put("wifiRssiDbm", JSONObject.NULL);
                snap.put("wifiLinkSpeedMbps", JSONObject.NULL);
                snap.put("wifiFrequencyMhz", JSONObject.NULL);
                snap.put("wifiBand", "unavailable");
                return;
            }
            int rssi = info.getRssi();
            int linkSpeed = info.getLinkSpeed();
            int freq = info.getFrequency();

            boolean validRssi = rssi > -127 && rssi < 0;
            boolean validSpeed = linkSpeed > 0;
            boolean validFreq = freq > 2000;

            snap.put("wifiStatus", validRssi || validSpeed || validFreq ? "measured" : "unavailable");
            snap.put("wifiConnected", true);
            snap.put("wifiRssiDbm", validRssi ? rssi : JSONObject.NULL);
            snap.put("wifiLinkSpeedMbps", validSpeed ? linkSpeed : JSONObject.NULL);
            snap.put("wifiFrequencyMhz", validFreq ? freq : JSONObject.NULL);
            snap.put("wifiBand", validFreq ? mapWifiBand(freq) : "unavailable");
        } catch (SecurityException se) {
            snap.put("wifiStatus", "permission-denied");
            snap.put("wifiConnected", true);
            snap.put("wifiRssiDbm", JSONObject.NULL);
            snap.put("wifiLinkSpeedMbps", JSONObject.NULL);
            snap.put("wifiFrequencyMhz", JSONObject.NULL);
            snap.put("wifiBand", "restricted");
        } catch (Exception ignored) {
            snap.put("wifiStatus", "unavailable");
            snap.put("wifiConnected", true);
            snap.put("wifiRssiDbm", JSONObject.NULL);
            snap.put("wifiLinkSpeedMbps", JSONObject.NULL);
            snap.put("wifiFrequencyMhz", JSONObject.NULL);
            snap.put("wifiBand", "unavailable");
        }
    }

    private String mapWifiBand(int freqMhz) {
        if (freqMhz >= 2400 && freqMhz < 2500) return "2.4 GHz";
        if (freqMhz >= 4900 && freqMhz < 5900) return "5 GHz";
        if (freqMhz >= 5925 && freqMhz < 7125) return "6 GHz";
        return "other";
    }

    private String mapNetworkTypeLabel(int type, int overrideType) {
        if (overrideType == OVERRIDE_NR_NSA || overrideType == OVERRIDE_NR_ADVANCED) {
            return "NR_NSA (5G)";
        }
        switch (type) {
            case TelephonyManager.NETWORK_TYPE_NR: return "NR (5G)";
            case TelephonyManager.NETWORK_TYPE_LTE: return "LTE";
            case TelephonyManager.NETWORK_TYPE_HSPAP: return "HSPA+";
            case TelephonyManager.NETWORK_TYPE_HSPA: return "HSPA";
            case TelephonyManager.NETWORK_TYPE_HSDPA: return "HSDPA";
            case TelephonyManager.NETWORK_TYPE_HSUPA: return "HSUPA";
            case TelephonyManager.NETWORK_TYPE_UMTS: return "UMTS";
            case TelephonyManager.NETWORK_TYPE_EVDO_0:
            case TelephonyManager.NETWORK_TYPE_EVDO_A:
            case TelephonyManager.NETWORK_TYPE_EVDO_B: return "EVDO";
            case TelephonyManager.NETWORK_TYPE_EDGE: return "EDGE";
            case TelephonyManager.NETWORK_TYPE_GPRS: return "GPRS";
            case TelephonyManager.NETWORK_TYPE_CDMA: return "CDMA";
            case TelephonyManager.NETWORK_TYPE_1xRTT: return "1xRTT";
            default: return "unknown";
        }
    }

    private String mapNetworkGeneration(int type, int overrideType) {
        if (overrideType == OVERRIDE_NR_NSA || overrideType == OVERRIDE_NR_ADVANCED) {
            return "5G";
        }
        switch (type) {
            case TelephonyManager.NETWORK_TYPE_NR: return "5G";
            case TelephonyManager.NETWORK_TYPE_LTE: return "4G";
            case TelephonyManager.NETWORK_TYPE_HSPAP:
            case TelephonyManager.NETWORK_TYPE_HSPA:
            case TelephonyManager.NETWORK_TYPE_HSDPA:
            case TelephonyManager.NETWORK_TYPE_HSUPA:
            case TelephonyManager.NETWORK_TYPE_UMTS:
            case TelephonyManager.NETWORK_TYPE_EVDO_0:
            case TelephonyManager.NETWORK_TYPE_EVDO_A:
            case TelephonyManager.NETWORK_TYPE_EVDO_B: return "3G";
            case TelephonyManager.NETWORK_TYPE_EDGE:
            case TelephonyManager.NETWORK_TYPE_GPRS:
            case TelephonyManager.NETWORK_TYPE_CDMA:
            case TelephonyManager.NETWORK_TYPE_1xRTT: return "2G";
            default: return "unavailable";
        }
    }

    private void captureAndQueue(String reason) {
        Set<String> sessions = currentSessionIds;
        if (sessions == null || sessions.isEmpty()) return;

        lastSampleEmitMs = System.currentTimeMillis();
        JSONObject baseSnapshot = buildCurrentSnapshot(reason);

        long snapTs = baseSnapshot.optLong("timestamp", System.currentTimeMillis());
        List<JSONObject> createdForSessions = new ArrayList<>();
        for (String sessionId : sessions) {
            if (sessionId == null || sessionId.isEmpty()) continue;
            try {
                JSONObject copy = new JSONObject(baseSnapshot.toString());
                copy.put("sessionId", sessionId);
                copy.put("id", "net-" + sessionId + "-" + snapTs + "-" + UUID.randomUUID().toString().substring(0, 8));
                createdForSessions.add(copy);
            } catch (JSONException ignored) {}
        }

        if (createdForSessions.isEmpty()) return;

        boolean shouldFlushNow = "network-lost".equals(reason) || "session-start".equals(reason);
        synchronized (batchLock) {
            pendingBatch.addAll(createdForSessions);
            if (pendingBatch.size() >= FLUSH_BATCH_SIZE) {
                shouldFlushNow = true;
            }
        }

        // Notify live listeners immediately while batching disk writes
        Listener currentListener = listener;
        if (currentListener != null) {
            for (JSONObject entry : createdForSessions) {
                currentListener.onNetworkMeasurement(entry);
            }
        }

        if (shouldFlushNow) {
            flushPendingBatch();
        }
    }

    void flushPendingBatch() {
        List<JSONObject> toWrite;
        synchronized (batchLock) {
            if (pendingBatch.isEmpty()) return;
            toWrite = new ArrayList<>(pendingBatch);
            pendingBatch.clear();
        }
        FieldINetworkStore.appendBatch(appContext, toWrite);
    }

    private void notifyStatus(String status, @Nullable String message) {
        Listener currentListener = listener;
        if (currentListener != null) {
            currentListener.onNetworkStatusChange(status, message);
        }
    }
}
