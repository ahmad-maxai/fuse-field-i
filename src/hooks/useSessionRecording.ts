import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  buildSessionPrecisionDiagnostics,
  GpsPrecisionFilter,
  type SessionPrecisionDiagnostics,
} from '../services/gpsPrecisionEngine';
import {
  buildSessionRouteGeoJson,
  computeRouteBounds,
  computeRouteDistanceMeters,
  createGpsSample,
  type GpsSample,
  type RouteBounds,
  type SessionRecordingStatus,
  type SessionRouteGeoJson,
} from '../services/gpsRecording';
import {
  checkLocationPermission,
  requestLocationPermission,
  watchDevicePosition,
  type DeviceLocationFix,
  type LocationWatchHandle,
} from '../services/locationService';
import {
  FieldIRecording,
  isNativeAndroidRecordingSupported,
  type NativeGpsSamplePayload,
  type NativePermissionValue,
  type NativeRecordingStatusPayload,
} from '../services/nativeRecordingBridge';
import type { SessionRecord } from '../services/sessionLifecycle';
import { loadAllGpsSamples, saveGpsSamples } from '../services/sessionStorage';

export interface SessionTelemetrySummary {
  sampleCount: number;
  distanceMeters: number;
  latestSample: GpsSample | null;
  lastTimestamp: number | null;
  diagnostics: SessionPrecisionDiagnostics;
}

export interface UseSessionRecordingOptions {
  sessions: readonly SessionRecord[];
  sessionsLoaded: boolean;
  onSessionDataUpdated?: (
    sessionId: string,
    patch: {
      gpsSampleCount: number;
      lastRecordedAt: number | null;
      recordedDistanceMeters: number;
    },
  ) => void;
}

export interface UseSessionRecordingResult {
  samplesBySession: Readonly<Record<string, readonly GpsSample[]>>;
  telemetryBySession: Readonly<Record<string, SessionTelemetrySummary>>;
  recordingStatusBySession: Readonly<Record<string, SessionRecordingStatus>>;
  recordingErrorBySession: Readonly<Record<string, string | null>>;
  routesGeoJson: SessionRouteGeoJson;
  backgroundSupported: boolean;
  backgroundPermission: NativePermissionValue;
  serviceError: string | null;
  totalSampleCount: number;
  recordingCount: number;
  startRecordingForSession: (
    sessionId: string,
    segmentIndex: number,
  ) => Promise<SessionRecordingStatus>;
  stopRecordingForSession: (
    sessionId: string,
    nextStatus: 'paused' | 'completed',
  ) => Promise<void>;
  requestPermissionAndRetry: (
    sessionId: string,
    segmentIndex: number,
  ) => Promise<SessionRecordingStatus>;
  openDeviceAppSettings: () => Promise<void>;
  getRouteBoundsForSession: (sessionId: string) => RouteBounds | null;
}

function appendUniqueSample(
  existing: readonly GpsSample[] | undefined,
  sample: GpsSample,
): { next: GpsSample[]; added: boolean } {
  if (!existing || existing.length === 0) {
    return { next: [sample], added: true };
  }
  if (existing.some((item) => item.id === sample.id)) {
    return { next: existing as GpsSample[], added: false };
  }
  const next = [...existing, sample].sort((a, b) => a.timestamp - b.timestamp);
  return { next, added: true };
}

function computeTelemetry(samples: readonly GpsSample[]): SessionTelemetrySummary {
  const diagnostics = buildSessionPrecisionDiagnostics(samples);
  if (samples.length === 0) {
    return {
      sampleCount: 0,
      distanceMeters: 0,
      latestSample: null,
      lastTimestamp: null,
      diagnostics,
    };
  }
  const latest = samples[samples.length - 1];
  return {
    sampleCount: samples.length,
    distanceMeters: computeRouteDistanceMeters(samples),
    latestSample: latest,
    lastTimestamp: latest.timestamp,
    diagnostics,
  };
}

export function useSessionRecording({
  sessions,
  sessionsLoaded,
  onSessionDataUpdated,
}: UseSessionRecordingOptions): UseSessionRecordingResult {
  const nativeAndroid = isNativeAndroidRecordingSupported();

  const [samplesBySession, setSamplesBySession] = useState<
    Record<string, GpsSample[]>
  >({});
  const [recordingStatusBySession, setRecordingStatusBySession] = useState<
    Record<string, SessionRecordingStatus>
  >({});
  const [recordingErrorBySession, setRecordingErrorBySession] = useState<
    Record<string, string | null>
  >({});
  const [backgroundPermission, setBackgroundPermission] =
    useState<NativePermissionValue>(nativeAndroid ? 'denied' : 'not-required');
  const [serviceError, setServiceError] = useState<string | null>(null);

  const samplesRef = useRef<Record<string, GpsSample[]>>({});
  const activeWatchSessionsRef = useRef<Map<string, number>>(new Map());
  const webWatchHandleRef = useRef<LocationWatchHandle | null>(null);
  const webPrecisionFilterRef = useRef<GpsPrecisionFilter | null>(null);
  const webMotionCleanupRef = useRef<(() => void) | null>(null);
  const sessionsRef = useRef<readonly SessionRecord[]>(sessions);
  const onSessionDataUpdatedRef = useRef(onSessionDataUpdated);
  const mountedRef = useRef(true);
  const nativeListenersRef = useRef<PluginListenerHandle[]>([]);

  sessionsRef.current = sessions;
  onSessionDataUpdatedRef.current = onSessionDataUpdated;
  samplesRef.current = samplesBySession;

  const commitSamples = useCallback(
    async (incoming: readonly GpsSample[]): Promise<void> => {
      if (incoming.length === 0) return;

      // Persist durably first so IndexedDB is the source of truth
      await saveGpsSamples(incoming);

      const touchedSessionIds = new Set<string>();
      const nextMap: Record<string, GpsSample[]> = { ...samplesRef.current };

      for (const sample of incoming) {
        const { next, added } = appendUniqueSample(
          nextMap[sample.sessionId],
          sample,
        );
        if (added) {
          nextMap[sample.sessionId] = next;
          touchedSessionIds.add(sample.sessionId);
        }
      }

      if (touchedSessionIds.size === 0) return;
      samplesRef.current = nextMap;
      if (mountedRef.current) {
        setSamplesBySession(nextMap);
      }

      const updater = onSessionDataUpdatedRef.current;
      if (updater) {
        for (const sessionId of touchedSessionIds) {
          const list = nextMap[sessionId] ?? [];
          const latest = list[list.length - 1] ?? null;
          updater(sessionId, {
            gpsSampleCount: list.length,
            lastRecordedAt: latest ? latest.timestamp : null,
            recordedDistanceMeters: computeRouteDistanceMeters(list),
          });
        }
      }
    },
    [],
  );

  const drainNativeBuffer = useCallback(async () => {
    if (!nativeAndroid) return;
    try {
      const drained = await FieldIRecording.drainBufferedSamples();
      const normalized: GpsSample[] = [];
      for (const raw of drained.samples ?? []) {
        const sample = createGpsSample({
          sessionId: raw.sessionId,
          segmentIndex: raw.segmentIndex,
          latitude: raw.latitude,
          longitude: raw.longitude,
          timestamp: raw.timestamp,
          accuracyMeters: raw.accuracyMeters,
          altitudeMeters: raw.altitudeMeters,
          speedMps: raw.speedMps,
          headingDegrees: raw.headingDegrees,
          source: 'native-fg-service',
          provider: raw.provider ?? null,
          elapsedRealtimeNanos: raw.elapsedRealtimeNanos ?? null,
          validationState: raw.validationState,
          rejectionReason: raw.rejectionReason ?? null,
          movementState: raw.movementState,
          motionConfidence: raw.motionConfidence ?? null,
          sensorSupport: raw.sensorSupport,
          smoothedLatitude: raw.smoothedLatitude ?? null,
          smoothedLongitude: raw.smoothedLongitude ?? null,
          distanceDeltaMeters: raw.distanceDeltaMeters ?? null,
          impliedSpeedMps: raw.impliedSpeedMps ?? null,
          routeDecision: raw.routeDecision,
        });
        if (sample) normalized.push(sample);
      }

      if (normalized.length > 0) {
        await commitSamples(normalized);
      }

      if (drained.maxSequence > 0) {
        await FieldIRecording.acknowledgeDrainedSamples({
          maxSequence: drained.maxSequence,
        });
      }
    } catch (error) {
      if (mountedRef.current) {
        setServiceError(
          error instanceof Error
            ? error.message
            : 'Unable to synchronize buffered GPS samples from Android service.',
        );
      }
    }
  }, [commitSamples, nativeAndroid]);

  const stopWebWatchIfIdle = useCallback(async () => {
    if (activeWatchSessionsRef.current.size > 0) return;
    if (webMotionCleanupRef.current) {
      webMotionCleanupRef.current();
      webMotionCleanupRef.current = null;
    }
    const handle = webWatchHandleRef.current;
    webWatchHandleRef.current = null;
    if (handle) {
      await handle.stop();
    }
  }, []);

  const ensureWebWatchRunning = useCallback(async () => {
    if (nativeAndroid || webWatchHandleRef.current) return;

    if (!webPrecisionFilterRef.current) {
      webPrecisionFilterRef.current = new GpsPrecisionFilter();
    }

    if (!webMotionCleanupRef.current && typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
      const handleDeviceMotion = (event: DeviceMotionEvent) => {
        const acc = event.acceleration;
        if (!acc) return;
        const ax = acc.x ?? 0;
        const ay = acc.y ?? 0;
        const az = acc.z ?? 0;
        if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az)) return;
        const linAccelNorm = Math.hypot(ax, ay, az);
        const rot = event.rotationRate;
        const gyroNorm =
          rot &&
          typeof rot.alpha === 'number' &&
          typeof rot.beta === 'number' &&
          typeof rot.gamma === 'number'
            ? (Math.hypot(rot.alpha, rot.beta, rot.gamma) * Math.PI) / 180
            : null;
        const tsNs =
          typeof performance !== 'undefined'
            ? performance.now() * 1_000_000
            : Date.now() * 1_000_000;
        webPrecisionFilterRef.current?.pushImuSample({
          timestampNs: tsNs,
          linAccelNorm,
          gyroNorm,
        });
      };
      window.addEventListener('devicemotion', handleDeviceMotion);
      webMotionCleanupRef.current = () => {
        window.removeEventListener('devicemotion', handleDeviceMotion);
      };
    }

    const handle = await watchDevicePosition(
      (fix: DeviceLocationFix) => {
        if (!mountedRef.current) return;
        const targets = Array.from(activeWatchSessionsRef.current.entries());
        if (targets.length === 0) return;

        const filter = webPrecisionFilterRef.current ?? new GpsPrecisionFilter();
        webPrecisionFilterRef.current = filter;
        const elapsedNs =
          typeof performance !== 'undefined'
            ? performance.now() * 1_000_000
            : fix.timestamp * 1_000_000;

        const batch: GpsSample[] = [];
        for (const [sessionId, segmentIndex] of targets) {
          const evalResult = filter.evaluate(sessionId, {
            latitude: fix.latitude,
            longitude: fix.longitude,
            timestamp: fix.timestamp,
            accuracyMeters: fix.accuracyMeters,
            altitudeMeters: fix.altitudeMeters,
            speedMps: fix.speedMps,
            headingDegrees: fix.headingDegrees,
            segmentIndex,
            provider: 'fused',
            elapsedRealtimeNanos: elapsedNs,
          });
          const sample = createGpsSample({
            sessionId,
            segmentIndex,
            latitude: fix.latitude,
            longitude: fix.longitude,
            timestamp: fix.timestamp,
            accuracyMeters: fix.accuracyMeters,
            altitudeMeters: fix.altitudeMeters,
            speedMps: fix.speedMps,
            headingDegrees: fix.headingDegrees,
            source: 'capacitor-watch',
            provider: 'fused',
            elapsedRealtimeNanos: elapsedNs,
            validationState: evalResult.validationState,
            rejectionReason: evalResult.rejectionReason,
            movementState: evalResult.movementState,
            motionConfidence: evalResult.motionConfidence,
            sensorSupport: evalResult.sensorSupport,
            smoothedLatitude: evalResult.smoothedLatitude,
            smoothedLongitude: evalResult.smoothedLongitude,
            distanceDeltaMeters: evalResult.distanceDeltaMeters,
            impliedSpeedMps: evalResult.impliedSpeedMps,
            routeDecision: evalResult.routeDecision,
          });
          if (sample) batch.push(sample);
        }

        if (batch.length > 0) {
          void commitSamples(batch).catch((error) => {
            if (mountedRef.current) {
              setServiceError(
                error instanceof Error
                  ? error.message
                  : 'Failed to persist GPS sample locally.',
              );
            }
          });
        }

        setRecordingStatusBySession((prev) => {
          const next = { ...prev };
          for (const [sessionId] of targets) {
            next[sessionId] = 'recording';
          }
          return next;
        });
        setRecordingErrorBySession((prev) => {
          const next = { ...prev };
          for (const [sessionId] of targets) {
            next[sessionId] = null;
          }
          return next;
        });
      },
      (err) => {
        if (!mountedRef.current) return;
        const mappedStatus: SessionRecordingStatus =
          err.code === 'permission-denied' ||
          err.code === 'permission-permanently-denied'
            ? 'permission-required'
            : 'gps-unavailable';
        const targets = Array.from(activeWatchSessionsRef.current.keys());
        setRecordingStatusBySession((prev) => {
          const next = { ...prev };
          for (const sessionId of targets) {
            next[sessionId] = mappedStatus;
          }
          return next;
        });
        setRecordingErrorBySession((prev) => {
          const next = { ...prev };
          for (const sessionId of targets) {
            next[sessionId] = err.message;
          }
          return next;
        });
      },
      {
        enableHighAccuracy: true,
        interval: 3000,
        minimumUpdateInterval: 2000,
        maximumAge: 2000,
      },
    );

    if (!mountedRef.current) {
      await handle.stop();
      return;
    }
    webWatchHandleRef.current = handle;
  }, [commitSamples, nativeAndroid]);

  const handleNativeStatusPayload = useCallback(
    (payload: NativeRecordingStatusPayload) => {
      if (!mountedRef.current) return;
      const activeIds = sessionsRef.current
        .filter((s) => s.status === 'active')
        .map((s) => s.id);

      let mapped: SessionRecordingStatus | null = null;
      if (payload.status === 'permission-revoked') {
        mapped = 'permission-required';
      } else if (payload.status === 'gps-disabled') {
        mapped = 'gps-unavailable';
      } else if (payload.status === 'interrupted-by-system') {
        mapped = 'interrupted';
      } else if (payload.status === 'error') {
        mapped = 'gps-unavailable';
      } else if (payload.status === 'running') {
        mapped = 'recording';
      }

      if (mapped && activeIds.length > 0) {
        setRecordingStatusBySession((prev) => {
          const next = { ...prev };
          for (const id of activeIds) {
            next[id] = mapped!;
          }
          return next;
        });
        setRecordingErrorBySession((prev) => {
          const next = { ...prev };
          for (const id of activeIds) {
            next[id] = payload.message ?? null;
          }
          return next;
        });
      }

      if (payload.message) {
        setServiceError(payload.message);
      } else if (payload.status === 'running' || payload.status === 'stopped') {
        setServiceError(null);
      }
    },
    [],
  );

  // Initial load of persisted GPS samples + native listener setup
  useEffect(() => {
    mountedRef.current = true;

    async function initialize() {
      try {
        const stored = await loadAllGpsSamples();
        const grouped: Record<string, GpsSample[]> = {};
        for (const sample of stored) {
          if (!grouped[sample.sessionId]) {
            grouped[sample.sessionId] = [];
          }
          grouped[sample.sessionId].push(sample);
        }
        samplesRef.current = grouped;
        if (mountedRef.current) {
          setSamplesBySession(grouped);
        }
      } catch (error) {
        if (mountedRef.current) {
          setServiceError(
            error instanceof Error
              ? error.message
              : 'Unable to load previously recorded GPS routes.',
          );
        }
      }

      if (!nativeAndroid) return;

      try {
        const perms = await FieldIRecording.checkRecordingPermissions();
        if (mountedRef.current) {
          setBackgroundPermission(perms.background);
        }

        const sampleListener = await FieldIRecording.addListener(
          'onGpsSample',
          (raw: NativeGpsSamplePayload) => {
            const sample = createGpsSample({
              sessionId: raw.sessionId,
              segmentIndex: raw.segmentIndex,
              latitude: raw.latitude,
              longitude: raw.longitude,
              timestamp: raw.timestamp,
              accuracyMeters: raw.accuracyMeters,
              altitudeMeters: raw.altitudeMeters,
              speedMps: raw.speedMps,
              headingDegrees: raw.headingDegrees,
              source: 'native-fg-service',
              provider: raw.provider ?? null,
              elapsedRealtimeNanos: raw.elapsedRealtimeNanos ?? null,
              validationState: raw.validationState,
              rejectionReason: raw.rejectionReason ?? null,
              movementState: raw.movementState,
              motionConfidence: raw.motionConfidence ?? null,
              sensorSupport: raw.sensorSupport,
              smoothedLatitude: raw.smoothedLatitude ?? null,
              smoothedLongitude: raw.smoothedLongitude ?? null,
              distanceDeltaMeters: raw.distanceDeltaMeters ?? null,
              impliedSpeedMps: raw.impliedSpeedMps ?? null,
              routeDecision: raw.routeDecision,
            });
            if (!sample) return;
            void commitSamples([sample]);
            if (mountedRef.current) {
              setRecordingStatusBySession((prev) => ({
                ...prev,
                [sample.sessionId]: 'recording',
              }));
              setRecordingErrorBySession((prev) => ({
                ...prev,
                [sample.sessionId]: null,
              }));
            }
          },
        );

        const statusListener = await FieldIRecording.addListener(
          'onRecordingStatusChange',
          handleNativeStatusPayload,
        );

        nativeListenersRef.current = [sampleListener, statusListener];

        await drainNativeBuffer();
        const state = await FieldIRecording.getServiceState();
        if (mountedRef.current) {
          setBackgroundPermission(state.backgroundPermission);
          if (state.interruptedOnRestart || state.status === 'interrupted-by-system') {
            handleNativeStatusPayload({
              status: 'interrupted-by-system',
              message:
                state.lastError ??
                'Android stopped the recording service. Existing samples are preserved.',
              interrupted: true,
            });
          } else if (state.status === 'gps-disabled') {
            handleNativeStatusPayload({
              status: 'gps-disabled',
              message: state.lastError ?? 'Location services are turned off.',
              interrupted: false,
            });
          } else if (state.status === 'permission-revoked') {
            handleNativeStatusPayload({
              status: 'permission-revoked',
              message: state.lastError ?? 'Location permission was revoked.',
              interrupted: true,
            });
          }
        }
      } catch (error) {
        if (mountedRef.current) {
          setServiceError(
            error instanceof Error
              ? error.message
              : 'Unable to connect to Android GPS recording service.',
          );
        }
      }
    }

    void initialize();

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible' && nativeAndroid) {
        void drainNativeBuffer();
        void FieldIRecording.getServiceState()
          .then((state) => {
            if (!mountedRef.current) return;
            setBackgroundPermission(state.backgroundPermission);
          })
          .catch(() => {
            // Keep existing state safely
          });
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      for (const listener of nativeListenersRef.current) {
        void listener.remove();
      }
      nativeListenersRef.current = [];
      if (webMotionCleanupRef.current) {
        webMotionCleanupRef.current();
        webMotionCleanupRef.current = null;
      }
      const handle = webWatchHandleRef.current;
      webWatchHandleRef.current = null;
      if (handle) {
        void handle.stop();
      }
    };
  }, [commitSamples, drainNativeBuffer, handleNativeStatusPayload, nativeAndroid]);

  // Synchronize initial recording status map honestly once persisted sessions load
  useEffect(() => {
    if (!sessionsLoaded) return;
    setRecordingStatusBySession((prev) => {
      const next: Record<string, SessionRecordingStatus> = { ...prev };
      for (const session of sessions) {
        if (session.status === 'completed') {
          next[session.id] = 'completed';
        } else if (session.status === 'paused') {
          next[session.id] = 'paused';
        } else if (session.status === 'draft') {
          next[session.id] = 'idle';
        } else if (session.status === 'active' && session.interrupted) {
          next[session.id] = 'interrupted';
        } else if (!next[session.id]) {
          next[session.id] = 'interrupted';
        }
      }
      return next;
    });
  }, [sessions, sessionsLoaded]);

  const startRecordingForSession = useCallback(
    async (
      sessionId: string,
      segmentIndex: number,
    ): Promise<SessionRecordingStatus> => {
      if (nativeAndroid) {
        try {
          let perms = await FieldIRecording.checkRecordingPermissions();
          if (perms.foreground !== 'granted') {
            perms = await FieldIRecording.requestRecordingPermissions();
          }
          if (mountedRef.current) {
            setBackgroundPermission(perms.background);
          }

          if (perms.foreground !== 'granted') {
            setRecordingStatusBySession((prev) => ({
              ...prev,
              [sessionId]: 'permission-required',
            }));
            setRecordingErrorBySession((prev) => ({
              ...prev,
              [sessionId]:
                'Location permission is required to record genuine GPS positions.',
            }));
            return 'permission-required';
          }

          if (!perms.gpsEnabled) {
            setRecordingStatusBySession((prev) => ({
              ...prev,
              [sessionId]: 'gps-unavailable',
            }));
            setRecordingErrorBySession((prev) => ({
              ...prev,
              [sessionId]:
                'Location services are turned off on this device. Enable GPS and retry.',
            }));
            return 'gps-unavailable';
          }

          const started = await FieldIRecording.startSessionRecording({
            sessionId,
            segmentIndex,
          });
          if (started.backgroundPermission && mountedRef.current) {
            setBackgroundPermission(started.backgroundPermission);
          }

          if (!started.started) {
            const fallbackStatus: SessionRecordingStatus =
              started.reason === 'permission-required'
                ? 'permission-required'
                : 'gps-unavailable';
            setRecordingStatusBySession((prev) => ({
              ...prev,
              [sessionId]: fallbackStatus,
            }));
            return fallbackStatus;
          }

          setRecordingStatusBySession((prev) => ({
            ...prev,
            [sessionId]: 'recording',
          }));
          setRecordingErrorBySession((prev) => ({
            ...prev,
            [sessionId]: null,
          }));
          setServiceError(null);
          return 'recording';
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : 'Failed to start Android GPS recording service.';
          setRecordingStatusBySession((prev) => ({
            ...prev,
            [sessionId]: 'gps-unavailable',
          }));
          setRecordingErrorBySession((prev) => ({
            ...prev,
            [sessionId]: message,
          }));
          setServiceError(message);
          return 'gps-unavailable';
        }
      }

      // Web / preview foreground-only path
      const permCheck = await checkLocationPermission();
      if (permCheck.servicesDisabled) {
        setRecordingStatusBySession((prev) => ({
          ...prev,
          [sessionId]: 'gps-unavailable',
        }));
        setRecordingErrorBySession((prev) => ({
          ...prev,
          [sessionId]:
            permCheck.error?.message ?? 'Location services are unavailable.',
        }));
        return 'gps-unavailable';
      }

      if (permCheck.permission === 'denied') {
        const req = await requestLocationPermission();
        if (req.permission !== 'granted' && req.permission !== 'prompt') {
          setRecordingStatusBySession((prev) => ({
            ...prev,
            [sessionId]: 'permission-required',
          }));
          setRecordingErrorBySession((prev) => ({
            ...prev,
            [sessionId]:
              'Location permission is required to record GPS coordinates.',
          }));
          return 'permission-required';
        }
      }

      activeWatchSessionsRef.current.set(sessionId, segmentIndex);
      setRecordingStatusBySession((prev) => ({
        ...prev,
        [sessionId]: 'recording',
      }));
      setRecordingErrorBySession((prev) => ({
        ...prev,
        [sessionId]: null,
      }));
      await ensureWebWatchRunning();
      return 'recording';
    },
    [ensureWebWatchRunning, nativeAndroid],
  );

  const stopRecordingForSession = useCallback(
    async (sessionId: string, nextStatus: 'paused' | 'completed') => {
      if (nativeAndroid) {
        try {
          await drainNativeBuffer();
          await FieldIRecording.stopSessionRecording({ sessionId });
        } catch (error) {
          if (mountedRef.current) {
            setServiceError(
              error instanceof Error
                ? error.message
                : 'Unable to stop Android GPS recording cleanly.',
            );
          }
        }
      } else {
        activeWatchSessionsRef.current.delete(sessionId);
        webPrecisionFilterRef.current?.resetSession(sessionId);
        await stopWebWatchIfIdle();
      }

      if (mountedRef.current) {
        setRecordingStatusBySession((prev) => ({
          ...prev,
          [sessionId]: nextStatus,
        }));
        setRecordingErrorBySession((prev) => ({
          ...prev,
          [sessionId]: null,
        }));
      }
    },
    [drainNativeBuffer, nativeAndroid, stopWebWatchIfIdle],
  );

  const requestPermissionAndRetry = useCallback(
    async (
      sessionId: string,
      segmentIndex: number,
    ): Promise<SessionRecordingStatus> => {
      if (nativeAndroid) {
        const perms = await FieldIRecording.requestRecordingPermissions();
        if (mountedRef.current) {
          setBackgroundPermission(perms.background);
        }
        if (perms.foreground !== 'granted') {
          setRecordingStatusBySession((prev) => ({
            ...prev,
            [sessionId]: 'permission-required',
          }));
          return 'permission-required';
        }
      }
      return startRecordingForSession(sessionId, segmentIndex);
    },
    [nativeAndroid, startRecordingForSession],
  );

  const openDeviceAppSettings = useCallback(async () => {
    if (!nativeAndroid) return;
    try {
      await FieldIRecording.openAppSettings();
    } catch {
      // Ignore if Settings activity unavailable
    }
  }, [nativeAndroid]);

  const telemetryBySession = useMemo(() => {
    const map: Record<string, SessionTelemetrySummary> = {};
    for (const session of sessions) {
      map[session.id] = computeTelemetry(samplesBySession[session.id] ?? []);
    }
    return map;
  }, [samplesBySession, sessions]);

  const routesGeoJson = useMemo(() => {
    const meta = sessions.map((session) => ({
      id: session.id,
      title: session.title,
      status: session.status,
      interrupted:
        session.interrupted ||
        recordingStatusBySession[session.id] === 'interrupted',
    }));
    return buildSessionRouteGeoJson(samplesBySession, meta, null);
  }, [recordingStatusBySession, samplesBySession, sessions]);

  const getRouteBoundsForSession = useCallback(
    (sessionId: string): RouteBounds | null => {
      const samples = samplesRef.current[sessionId] ?? [];
      return computeRouteBounds(samples);
    },
    [],
  );

  const totalSampleCount = useMemo(
    () =>
      Object.values(samplesBySession).reduce(
        (sum, list) => sum + list.length,
        0,
      ),
    [samplesBySession],
  );

  const recordingCount = useMemo(
    () =>
      Object.values(recordingStatusBySession).filter(
        (status) => status === 'recording',
      ).length,
    [recordingStatusBySession],
  );

  return {
    samplesBySession,
    telemetryBySession,
    recordingStatusBySession,
    recordingErrorBySession,
    routesGeoJson,
    backgroundSupported: nativeAndroid,
    backgroundPermission,
    serviceError,
    totalSampleCount,
    recordingCount,
    startRecordingForSession,
    stopRecordingForSession,
    requestPermissionAndRetry,
    openDeviceAppSettings,
    getRouteBoundsForSession,
  };
}
