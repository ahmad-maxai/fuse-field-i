import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import type { DeviceLocationFix } from '../services/locationService';
import {
  FieldIRecording,
  isNativeAndroidRecordingSupported,
  type NativeNetworkPermissions,
} from '../services/nativeRecordingBridge';
import {
  buildNetworkStrengthGeoJson,
  normalizeStoredNetworkMeasurement,
  readStoredNetworkPreferences,
  writeStoredNetworkPreferences,
  type NetworkMeasurementRecord,
  type NetworkMonitorPreferences,
  type NetworkStrengthGeoJson,
  type NetworkTransportType,
} from '../services/networkMonitoring';
import type { SessionRecord } from '../services/sessionLifecycle';
import {
  loadAllNetworkMeasurements,
  saveNetworkMeasurements,
} from '../services/sessionStorage';

export interface SessionNetworkSummary {
  sampleCount: number;
  locatedCount: number;
  unlocatedCount: number;
  latest: NetworkMeasurementRecord | null;
  lastTimestamp: number | null;
}

export type NetworkMonitorState =
  | 'monitoring'
  | 'idle'
  | 'permission-denied'
  | 'error';

export interface UseNetworkMonitoringOptions {
  sessions: readonly SessionRecord[];
  sessionsLoaded: boolean;
  deviceLocation: DeviceLocationFix | null;
  onSessionNetworkUpdated?: (sessionId: string, networkSampleCount: number) => void;
}

export interface UseNetworkMonitoringResult {
  measurements: readonly NetworkMeasurementRecord[];
  summaryBySession: Readonly<Record<string, SessionNetworkSummary>>;
  networkStrengthGeoJson: NetworkStrengthGeoJson;
  monitorState: NetworkMonitorState;
  monitorError: string | null;
  latestSnapshot: NetworkMeasurementRecord | null;
  totalCount: number;
  totalLocatedCount: number;
  totalUnlocatedCount: number;
  preferences: NetworkMonitorPreferences;
  nativeSupported: boolean;
  permissions: NativeNetworkPermissions | null;
  updatePreferences: (patch: Partial<NetworkMonitorPreferences>) => void;
  requestPermissions: () => Promise<NativeNetworkPermissions | null>;
  flushNow: () => Promise<void>;
  refreshSnapshot: () => Promise<void>;
  selectedMapSessionId: string | null;
  setSelectedMapSessionId: (sessionId: string | null) => void;
}

const FLUSH_BATCH_SIZE = 8;
const FLUSH_INTERVAL_MS = 5_000;
const WEB_SAMPLE_INTERVAL_MS = 15_000;
const MAX_GPS_STALENESS_MS = 30_000;

interface BrowserNetworkInformation {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  addEventListener?: (event: string, cb: () => void) => void;
  removeEventListener?: (event: string, cb: () => void) => void;
}

function getBrowserConnection(): BrowserNetworkInformation | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & {
    connection?: BrowserNetworkInformation;
    mozConnection?: BrowserNetworkInformation;
    webkitConnection?: BrowserNetworkInformation;
  };
  return nav.connection ?? nav.mozConnection ?? nav.webkitConnection ?? null;
}

function mapBrowserTransport(
  isOnline: boolean,
  conn: BrowserNetworkInformation | null,
): NetworkTransportType {
  if (!isOnline) return 'none';
  const rawType = conn?.type?.toLowerCase();
  if (rawType === 'wifi') return 'wifi';
  if (rawType === 'cellular') return 'cellular';
  if (rawType === 'ethernet') return 'ethernet';
  if (rawType === 'bluetooth') return 'bluetooth';
  return 'other';
}

function createWebMeasurement(params: {
  sessionId: string;
  triggerEvent: string;
  prefs: NetworkMonitorPreferences;
  deviceLocation: DeviceLocationFix | null;
}): NetworkMeasurementRecord | null {
  const now = Date.now();
  const hasFreshLoc =
    params.deviceLocation !== null &&
    now - params.deviceLocation.timestamp <= MAX_GPS_STALENESS_MS;
  const conn = getBrowserConnection();
  const isOnline =
    typeof navigator !== 'undefined' ? navigator.onLine : true;
  const transport = mapBrowserTransport(isOnline, conn);
  const effType = conn?.effectiveType ? conn.effectiveType.toUpperCase() : null;

  return normalizeStoredNetworkMeasurement({
    id: `net-${params.sessionId}-${now}-${Math.random().toString(36).slice(2, 8)}`,
    sessionId: params.sessionId,
    timestamp: now,
    triggerEvent: params.triggerEvent,
    source: 'web-browser',
    syncStatus: 'not-synced',

    latitude: hasFreshLoc ? params.deviceLocation!.latitude : null,
    longitude: hasFreshLoc ? params.deviceLocation!.longitude : null,
    gpsAccuracyMeters: hasFreshLoc ? params.deviceLocation!.accuracyMeters : null,
    gpsFixTimestamp: hasFreshLoc ? params.deviceLocation!.timestamp : null,

    connectivityStatus: params.prefs.includeConnectivityInfo
      ? 'measured'
      : 'disabled-by-preference',
    isConnected: params.prefs.includeConnectivityInfo ? isOnline : null,
    internetValidated: null, // Web browsers do not expose OS-level captive validation
    activeTransport: params.prefs.includeConnectivityInfo
      ? transport
      : 'unavailable',
    isMetered: null,

    // Web browsers never expose real radio dBm, RSRP, RSRQ, RSSNR, or Cell IDs.
    cellularStatus: params.prefs.includeSignalInfo
      ? 'unavailable'
      : 'disabled-by-preference',
    cellularNetworkType:
      params.prefs.includeSignalInfo && effType ? `${effType} (browser)` : 'unavailable',
    networkGeneration: 'unavailable',
    operatorName: null,
    mcc: null,
    mnc: null,
    signalDbm: null,
    signalLevel: null,
    rsrp: null,
    rsrq: null,
    rssnr: null,
    cqi: null,
    cellId: null,
    tac: null,
    pci: null,
    cellIdentityStatus: 'unavailable',
    registrationState: 'unavailable',

    wifiStatus: params.prefs.includeSignalInfo
      ? 'unavailable'
      : 'disabled-by-preference',
    wifiConnected:
      params.prefs.includeConnectivityInfo && transport === 'wifi' ? true : null,
    wifiRssiDbm: null,
    wifiLinkSpeedMbps: null,
    wifiFrequencyMhz: null,
    wifiBand: 'unavailable',
  });
}

function summarizeMeasurements(
  list: readonly NetworkMeasurementRecord[],
): SessionNetworkSummary {
  if (list.length === 0) {
    return {
      sampleCount: 0,
      locatedCount: 0,
      unlocatedCount: 0,
      latest: null,
      lastTimestamp: null,
    };
  }
  let located = 0;
  for (const item of list) {
    if (item.locationStatus === 'attached') located += 1;
  }
  const latest = list[list.length - 1];
  return {
    sampleCount: list.length,
    locatedCount: located,
    unlocatedCount: list.length - located,
    latest,
    lastTimestamp: latest.timestamp,
  };
}

export function useNetworkMonitoring({
  sessions,
  sessionsLoaded,
  deviceLocation,
  onSessionNetworkUpdated,
}: UseNetworkMonitoringOptions): UseNetworkMonitoringResult {
  const nativeSupported = isNativeAndroidRecordingSupported();
  const [measurements, setMeasurements] = useState<NetworkMeasurementRecord[]>([]);
  const [preferences, setPreferences] = useState<NetworkMonitorPreferences>(
    readStoredNetworkPreferences,
  );
  const [monitorState, setMonitorState] = useState<NetworkMonitorState>('idle');
  const [monitorError, setMonitorError] = useState<string | null>(null);
  const [latestSnapshot, setLatestSnapshot] =
    useState<NetworkMeasurementRecord | null>(null);
  const [permissions, setPermissions] = useState<NativeNetworkPermissions | null>(
    null,
  );
  const [selectedMapSessionId, setSelectedMapSessionId] = useState<string | null>(
    null,
  );

  const mountedRef = useRef(true);
  const pendingWriteQueueRef = useRef<NetworkMeasurementRecord[]>([]);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const deviceLocationRef = useRef<DeviceLocationFix | null>(deviceLocation);
  const prefsRef = useRef<NetworkMonitorPreferences>(preferences);
  const onSessionNetworkUpdatedRef = useRef(onSessionNetworkUpdated);
  const sessionsRef = useRef<readonly SessionRecord[]>(sessions);
  const flushingRef = useRef(false);
  const lastActiveSessionIdsKeyRef = useRef<string>('');

  deviceLocationRef.current = deviceLocation;
  prefsRef.current = preferences;
  onSessionNetworkUpdatedRef.current = onSessionNetworkUpdated;
  sessionsRef.current = sessions;

  const activeSessionIds = useMemo(
    () =>
      sessions
        .filter((s) => s.status === 'active' && !s.interrupted)
        .map((s) => s.id),
    [sessions],
  );
  const activeSessionIdsKey = useMemo(
    () => [...activeSessionIds].sort().join('|'),
    [activeSessionIds],
  );

  const notifySessionCounts = useCallback(
    (allRecords: readonly NetworkMeasurementRecord[], touched: Set<string>) => {
      const cb = onSessionNetworkUpdatedRef.current;
      if (!cb || touched.size === 0) return;
      const counts = new Map<string, number>();
      for (const r of allRecords) {
        if (touched.has(r.sessionId)) {
          counts.set(r.sessionId, (counts.get(r.sessionId) ?? 0) + 1);
        }
      }
      for (const id of touched) {
        cb(id, counts.get(id) ?? 0);
      }
    },
    [],
  );

  const flushNow = useCallback(async () => {
    if (flushingRef.current) return;
    const batch = pendingWriteQueueRef.current;
    if (batch.length === 0) return;

    flushingRef.current = true;
    const snapshot = [...batch];
    pendingWriteQueueRef.current = [];
    try {
      await saveNetworkMeasurements(snapshot);
      if (mountedRef.current) {
        setMonitorError(null);
      }
    } catch (error) {
      // Preserve unsaved records on temporary storage failure — never drop them!
      pendingWriteQueueRef.current = [...snapshot, ...pendingWriteQueueRef.current];
      if (mountedRef.current) {
        setMonitorError(
          error instanceof Error
            ? error.message
            : 'Temporary storage error while saving network measurements.',
        );
      }
    } finally {
      flushingRef.current = false;
    }
  }, []);

  const ingestMeasurements = useCallback(
    (incoming: readonly NetworkMeasurementRecord[], flushImmediately = false) => {
      const added: NetworkMeasurementRecord[] = [];
      const touched = new Set<string>();
      for (const item of incoming) {
        if (knownIdsRef.current.has(item.id)) continue;
        knownIdsRef.current.add(item.id);
        added.push(item);
        touched.add(item.sessionId);
      }
      if (added.length === 0) return;

      const latest = added[added.length - 1];
      if (mountedRef.current) {
        setLatestSnapshot(latest);
        setMeasurements((prev) => {
          const next = [...prev, ...added].sort(
            (a, b) => a.timestamp - b.timestamp,
          );
          notifySessionCounts(next, touched);
          return next;
        });
      }

      pendingWriteQueueRef.current.push(...added);
      if (
        flushImmediately ||
        pendingWriteQueueRef.current.length >= FLUSH_BATCH_SIZE
      ) {
        void flushNow();
      }
    },
    [flushNow, notifySessionCounts],
  );

  const drainNativeBuffer = useCallback(async () => {
    if (!nativeSupported) return;
    try {
      const drained = await FieldIRecording.drainBufferedNetworkMeasurements();
      const parsed: NetworkMeasurementRecord[] = [];
      for (const raw of drained.items ?? []) {
        const normalized = normalizeStoredNetworkMeasurement(raw);
        if (normalized) parsed.push(normalized);
      }
      if (parsed.length > 0) {
        await saveNetworkMeasurements(parsed);
        ingestMeasurements(parsed, false);
      }
      if (drained.maxSequence > 0) {
        await FieldIRecording.acknowledgeDrainedNetworkMeasurements({
          maxSequence: drained.maxSequence,
        });
      }
    } catch (error) {
      if (mountedRef.current) {
        setMonitorError(
          error instanceof Error
            ? error.message
            : 'Unable to drain buffered network measurements from Android.',
        );
      }
    }
  }, [ingestMeasurements, nativeSupported]);

  const refreshSnapshot = useCallback(async () => {
    if (nativeSupported) {
      try {
        const perms = await FieldIRecording.checkNetworkPermissions();
        const res = await FieldIRecording.getNetworkSnapshot();
        if (!mountedRef.current) return;
        setPermissions(perms);
        if (res.snapshot) {
          const normalized = normalizeStoredNetworkMeasurement({
            ...res.snapshot,
            id: 'live-snapshot',
            sessionId: '__live__',
          });
          if (normalized) {
            setLatestSnapshot(normalized);
          }
        }
        setMonitorState(res.isMonitoring ? 'monitoring' : 'idle');
      } catch (error) {
        if (mountedRef.current) {
          setMonitorError(
            error instanceof Error
              ? error.message
              : 'Unable to query Android network monitor.',
          );
        }
      }
      return;
    }

    const previewSnap = createWebMeasurement({
      sessionId: '__live__',
      triggerEvent: 'on-demand',
      prefs: prefsRef.current,
      deviceLocation: deviceLocationRef.current,
    });
    if (previewSnap && mountedRef.current) {
      setLatestSnapshot(previewSnap);
    }
  }, [nativeSupported]);

  const requestPermissions = useCallback(async () => {
    if (!nativeSupported) return null;
    try {
      const next = await FieldIRecording.requestNetworkPermissions();
      if (mountedRef.current) {
        setPermissions(next);
      }
      return next;
    } catch {
      return null;
    }
  }, [nativeSupported]);

  const updatePreferences = useCallback(
    (patch: Partial<NetworkMonitorPreferences>) => {
      setPreferences((prev) => {
        const next: NetworkMonitorPreferences = {
          includeSignalInfo: patch.includeSignalInfo ?? prev.includeSignalInfo,
          includeConnectivityInfo:
            patch.includeConnectivityInfo ?? prev.includeConnectivityInfo,
        };
        writeStoredNetworkPreferences(next);
        if (nativeSupported) {
          void FieldIRecording.setNetworkMonitorPreferences(next).catch(() => {});
        }
        return next;
      });
    },
    [nativeSupported],
  );

  // Hydrate persisted IndexedDB v5 records + attach single shared listener set
  useEffect(() => {
    mountedRef.current = true;
    const handles: PluginListenerHandle[] = [];

    async function init() {
      try {
        const loaded = await loadAllNetworkMeasurements();
        const idSet = new Set<string>();
        for (const row of loaded) idSet.add(row.id);
        knownIdsRef.current = idSet;
        if (mountedRef.current) {
          setMeasurements(loaded);
          if (loaded.length > 0) {
            setLatestSnapshot(loaded[loaded.length - 1]);
          }
        }
      } catch (error) {
        if (mountedRef.current) {
          setMonitorError(
            error instanceof Error
              ? error.message
              : 'Unable to load persisted network measurements.',
          );
        }
      }

      if (nativeSupported) {
        try {
          await FieldIRecording.setNetworkMonitorPreferences(prefsRef.current);
          const perms = await FieldIRecording.checkNetworkPermissions();
          if (mountedRef.current) setPermissions(perms);

          const mHandle = await FieldIRecording.addListener(
            'onNetworkMeasurement',
            (raw) => {
              const normalized = normalizeStoredNetworkMeasurement(raw);
              if (normalized) ingestMeasurements([normalized], false);
            },
          );
          const sHandle = await FieldIRecording.addListener(
            'onNetworkStatusChange',
            (payload) => {
              if (!mountedRef.current) return;
              if (payload.status === 'monitoring') {
                setMonitorState('monitoring');
                setMonitorError(null);
              } else if (payload.status === 'permission-denied') {
                setMonitorState('permission-denied');
                setMonitorError(payload.message ?? 'Network permission denied.');
              } else if (payload.status === 'error') {
                setMonitorState('error');
                setMonitorError(payload.message ?? 'Network monitoring error.');
              } else {
                setMonitorState('idle');
              }
            },
          );
          handles.push(mHandle, sHandle);
          await drainNativeBuffer();
          await refreshSnapshot();
        } catch (error) {
          if (mountedRef.current) {
            setMonitorState('error');
            setMonitorError(
              error instanceof Error
                ? error.message
                : 'Unable to connect to Android network monitor.',
            );
          }
        }
      } else {
        await refreshSnapshot();
      }
    }

    void init();

    const flushTimer = window.setInterval(() => {
      void flushNow();
    }, FLUSH_INTERVAL_MS);

    function handleVisibility() {
      if (document.visibilityState === 'hidden') {
        void flushNow();
      } else if (document.visibilityState === 'visible' && nativeSupported) {
        void drainNativeBuffer();
        void refreshSnapshot();
      }
    }

    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mountedRef.current = false;
      window.clearInterval(flushTimer);
      document.removeEventListener('visibilitychange', handleVisibility);
      void flushNow();
      for (const h of handles) void h.remove();
    };
  }, [drainNativeBuffer, flushNow, ingestMeasurements, nativeSupported, refreshSnapshot]);

  // Web/browser foreground monitoring fallback (single shared listener set across active sessions)
  useEffect(() => {
    if (nativeSupported || !sessionsLoaded) return;

    if (activeSessionIds.length === 0) {
      setMonitorState('idle');
      lastActiveSessionIdsKeyRef.current = '';
      return;
    }

    setMonitorState('monitoring');

    const captureForActiveSessions = (reason: string, immediateFlush = false) => {
      const activeIds = sessionsRef.current
        .filter((s) => s.status === 'active' && !s.interrupted)
        .map((s) => s.id);
      if (activeIds.length === 0) return;
      const batch: NetworkMeasurementRecord[] = [];
      for (const sessionId of activeIds) {
        const rec = createWebMeasurement({
          sessionId,
          triggerEvent: reason,
          prefs: prefsRef.current,
          deviceLocation: deviceLocationRef.current,
        });
        if (rec) batch.push(rec);
      }
      if (batch.length > 0) ingestMeasurements(batch, immediateFlush);
    };

    if (lastActiveSessionIdsKeyRef.current !== activeSessionIdsKey) {
      lastActiveSessionIdsKeyRef.current = activeSessionIdsKey;
      captureForActiveSessions('session-start', true);
    }

    const intervalId = window.setInterval(() => {
      captureForActiveSessions('periodic', false);
    }, WEB_SAMPLE_INTERVAL_MS);

    const onOnline = () => captureForActiveSessions('network-available', true);
    const onOffline = () => captureForActiveSessions('network-lost', true);
    const conn = getBrowserConnection();
    const onConnChange = () =>
      captureForActiveSessions('capabilities-changed', false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    conn?.addEventListener?.('change', onConnChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      conn?.removeEventListener?.('change', onConnChange);
    };
  }, [
    activeSessionIds.length,
    activeSessionIdsKey,
    ingestMeasurements,
    nativeSupported,
    sessionsLoaded,
  ]);

  // Drain native buffer immediately when active session count drops (pause/complete)
  useEffect(() => {
    if (!nativeSupported || !sessionsLoaded) return;
    if (activeSessionIds.length > 0) {
      setMonitorState('monitoring');
    } else {
      void drainNativeBuffer();
      void flushNow();
      setMonitorState('idle');
    }
  }, [activeSessionIds.length, drainNativeBuffer, flushNow, nativeSupported, sessionsLoaded]);

  const summaryBySession = useMemo(() => {
    const grouped = new Map<string, NetworkMeasurementRecord[]>();
    for (const item of measurements) {
      const list = grouped.get(item.sessionId);
      if (list) list.push(item);
      else grouped.set(item.sessionId, [item]);
    }
    const result: Record<string, SessionNetworkSummary> = {};
    for (const session of sessions) {
      result[session.id] = summarizeMeasurements(grouped.get(session.id) ?? []);
    }
    return result;
  }, [measurements, sessions]);

  const { totalLocatedCount, totalUnlocatedCount } = useMemo(() => {
    let located = 0;
    for (const item of measurements) {
      if (item.locationStatus === 'attached') located += 1;
    }
    return {
      totalLocatedCount: located,
      totalUnlocatedCount: measurements.length - located,
    };
  }, [measurements]);

  const networkStrengthGeoJson = useMemo(
    () => buildNetworkStrengthGeoJson(measurements, selectedMapSessionId),
    [measurements, selectedMapSessionId],
  );

  return {
    measurements,
    summaryBySession,
    networkStrengthGeoJson,
    monitorState,
    monitorError,
    latestSnapshot,
    totalCount: measurements.length,
    totalLocatedCount,
    totalUnlocatedCount,
    preferences,
    nativeSupported,
    permissions,
    updatePreferences,
    requestPermissions,
    flushNow,
    refreshSnapshot,
    selectedMapSessionId,
    setSelectedMapSessionId,
  };
}
