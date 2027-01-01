import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { X } from 'lucide-react';
import {
  DEFAULT_MAP_CAMERA,
  INITIAL_EXPLODED_LAYER_VISIBILITY,
  type ExplodedLayerId,
  type MapCameraState,
  type MapStyleId,
  type MapViewMode,
} from './data/mapVisualConfig';
import type { AnalyticsSecondaryPreviewTarget } from './data/analyticsVisualFixtures';
import {
  ANALYTICS_TIME_RANGE_OPTIONS,
  computeFieldAnalytics,
  type AnalyticsTimeRange,
} from './services/analyticsEngine';
import { useSessions } from './hooks/useSessions';
import { useSessionRecording } from './hooks/useSessionRecording';
import { useNetworkMonitoring } from './hooks/useNetworkMonitoring';
import { useHouseClusters } from './hooks/useHouseClusters';
import { useFieldPins } from './hooks/useFieldPins';
import { useQuickCaptureOverlay } from './hooks/useQuickCaptureOverlay';
import type { FieldPinRecord } from './services/fieldPins';
import type { AttributionEntry } from './services/mapProvider';
import {
  formatConnectivityStateLabel,
  formatNetworkOperatorLabel,
  formatNetworkSignalSummary,
  formatNetworkTypeLabel,
} from './services/networkMonitoring';
import { formatSessionTimeOnly } from './services/sessionLifecycle';
import type { OverlayOriginRect, PrimaryDestination } from './types/navigation';
import {
  applyUiThemeToDocument,
  readStoredUiTheme,
  UI_THEME_STORAGE_KEY,
  type UiTheme,
} from './theme/tokens';
import {
  AreaCoveredScreen,
  SessionAnalyticsOverlay,
} from './components/analytics';
import { inspectGeographicLocation } from './services/geographicInspection';
import {
  GeographicInspectionSheet,
  HouseClusterInspectionCard,
  LocationStatusPill,
  MapCanvas,
  MapTopControls,
  type MapPinFocusRequest,
  type MapRecenterRequest,
  type MapRouteFocusRequest,
} from './components/map';
import { useDeviceLocation } from './hooks/useDeviceLocation';
import {
  CreatePinModal,
  PinDetailModal,
  QuickCaptureModal,
  type CreatePinSubmitPayload,
} from './components/pins';
import {
  NewSessionModal,
  SessionDetailOverlay,
  type CreateSessionInput,
} from './components/session';
import { DestinationShellPanel } from './components/shell/DestinationShellPanel';
import { SettingsOverlay } from './components/settings';
import { ProfileOverlay } from './components/profile';

type ActiveOverlay = 'settings' | 'profile' | null;

const MAP_PREFS_STORAGE_KEY = 'fieldi-map-prefs-v1';

interface StoredMapPreferences {
  rememberLastView: boolean;
  defaultViewMode: MapViewMode;
  selectedStyle: MapStyleId;
  viewMode: MapViewMode;
}

function readInitialMapPreferences(): StoredMapPreferences {
  const fallback: StoredMapPreferences = {
    rememberLastView: true,
    defaultViewMode: '2d',
    selectedStyle: 'satellite',
    viewMode: '2d',
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(MAP_PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredMapPreferences>;
    const rememberLastView =
      typeof parsed.rememberLastView === 'boolean'
        ? parsed.rememberLastView
        : true;
    const defaultViewMode: MapViewMode =
      parsed.defaultViewMode === '3d' ? '3d' : '2d';
    const selectedStyle: MapStyleId =
      parsed.selectedStyle === 'heat' || parsed.selectedStyle === 'street'
        ? parsed.selectedStyle
        : 'satellite';
    const lastViewMode: MapViewMode =
      parsed.viewMode === '3d' ? '3d' : '2d';

    return {
      rememberLastView,
      defaultViewMode,
      selectedStyle: rememberLastView ? selectedStyle : 'satellite',
      viewMode: rememberLastView ? lastViewMode : defaultViewMode,
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [initialMapPrefs] = useState<StoredMapPreferences>(
    readInitialMapPreferences,
  );
  const [activeDestination, setActiveDestination] =
    useState<PrimaryDestination>('map');
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>(null);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [settingsOrigin, setSettingsOrigin] =
    useState<OverlayOriginRect | null>(null);
  const [profileOrigin, setProfileOrigin] =
    useState<OverlayOriginRect | null>(null);
  const [theme, setTheme] = useState<UiTheme>(() => {
    const initial = readStoredUiTheme();
    applyUiThemeToDocument(initial);
    return initial;
  });

  // Unified geographic map, style, view mode & Exploded Mode state
  const [selectedDateId, setSelectedDateId] = useState<string>('today');
  const [selectedStyle, setSelectedStyle] = useState<MapStyleId>(
    initialMapPrefs.selectedStyle,
  );
  const [viewMode, setViewMode] = useState<MapViewMode>(
    initialMapPrefs.viewMode,
  );
  const [rememberLastView, setRememberLastView] = useState<boolean>(
    initialMapPrefs.rememberLastView,
  );
  const [defaultViewMode, setDefaultViewMode] = useState<MapViewMode>(
    initialMapPrefs.defaultViewMode,
  );
  const [explodedOpen, setExplodedOpen] = useState<boolean>(false);
  const [layerVisibility, setLayerVisibility] = useState<
    Record<ExplodedLayerId, boolean>
  >({ ...INITIAL_EXPLODED_LAYER_VISIBILITY });
  const [focusedLayerId, setFocusedLayerId] =
    useState<ExplodedLayerId | null>(null);
  const [camera, setCamera] = useState<MapCameraState>(() => ({
    ...DEFAULT_MAP_CAMERA,
    pitch: initialMapPrefs.viewMode === '3d' ? 50 : 0,
  }));
  const [attributionItems, setAttributionItems] = useState<
    readonly AttributionEntry[]
  >([]);

  // Persistent on-device Session Management (IndexedDB)
  const {
    sessions,
    isLoaded: sessionsLoaded,
    storageError: sessionsError,
    nowMs: sessionsNowMs,
    activeCount: activeSessionCount,
    pausedCount: pausedSessionCount,
    draftCount: draftSessionCount,
    interruptedCount: interruptedSessionCount,
    nextSessionIdentity,
    dismissStorageError: handleDismissSessionsError,
    retryLoad: handleRetrySessionsLoad,
    createSession: createLocalSession,
    startSession: handleStartSessionRecord,
    pauseSession: handlePauseSessionRecord,
    resumeSession: handleResumeSessionRecord,
    completeSession: handleCompleteSessionRecord,
    renameSession: handleRenameSession,
    updateSessionRecordingMeta,
    updateSessionNetworkMeta,
  } = useSessions();
  const {
    samplesBySession,
    telemetryBySession,
    recordingStatusBySession,
    recordingErrorBySession,
    routesGeoJson,
    backgroundSupported,
    backgroundPermission,
    serviceError: recordingServiceError,
    totalSampleCount: totalGpsSampleCount,
    recordingCount: recordingSessionCount,
    startRecordingForSession,
    stopRecordingForSession,
    requestPermissionAndRetry,
    openDeviceAppSettings,
    getRouteBoundsForSession,
  } = useSessionRecording({
    sessions,
    sessionsLoaded,
    onSessionDataUpdated: updateSessionRecordingMeta,
  });

  const { sampleCountBySession, distanceBySession } = useMemo(() => {
    const counts: Record<string, number> = {};
    const distances: Record<string, number> = {};
    for (const [id, summary] of Object.entries(telemetryBySession)) {
      counts[id] = summary.sampleCount;
      distances[id] = summary.distanceMeters;
    }
    return { sampleCountBySession: counts, distanceBySession: distances };
  }, [telemetryBySession]);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [isNewSessionModalOpen, setIsNewSessionModalOpen] = useState(false);
  const [analyticsPreviewTarget, setAnalyticsPreviewTarget] =
    useState<AnalyticsSecondaryPreviewTarget | null>(null);
  const [analyticsTimeRange, setAnalyticsTimeRange] =
    useState<AnalyticsTimeRange>('all-time');
  const [analyticsSessionFilterId, setAnalyticsSessionFilterId] = useState<
    string | 'all'
  >('all');
  const [selectedAnalyticsSessionId, setSelectedAnalyticsSessionId] = useState<
    string | null
  >(null);

  // Field Observations, Waypoints & Session Quick Capture (IndexedDB v3)
  const {
    pins,
    isLoaded: pinsLoaded,
    storageError: pinsError,
    pinsGeoJson,
    setFocusedPinId,
    retryLoad: handleRetryPinsLoad,
    createWaypoint,
    createObservation,
    createQuickCapture,
    getPhotoDataUrl,
  } = useFieldPins();

  const [isCreatePinModalOpen, setIsCreatePinModalOpen] = useState(false);
  const [createPinDraft, setCreatePinDraft] = useState<{
    kind: 'waypoint' | 'observation';
    title: string;
    note: string;
    sessionId: string;
  } | null>(null);
  const [isPickingMapLocation, setIsPickingMapLocation] = useState(false);
  const [pickedMapCoords, setPickedMapCoords] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [mainMapInspectionTarget, setMainMapInspectionTarget] = useState<{
    latitude: number;
    longitude: number;
    locationName: string | null;
  } | null>(null);

  const [isQuickCaptureOpen, setIsQuickCaptureOpen] = useState(false);
  const [quickCaptureSessionId, setQuickCaptureSessionId] = useState<
    string | null
  >(null);

  const handleOpenQuickCapture = useCallback((sessionId: string | null) => {
    setSelectedSessionId(null);
    setQuickCaptureSessionId(sessionId);
    setIsQuickCaptureOpen(true);
  }, []);

  const {
    nativeOverlaySupported,
    overlayPermissionGranted,
    isSessionOverlayEnabled,
    toggleSessionOverlay,
    requestOverlayPermission,
  } = useQuickCaptureOverlay({
    sessions,
    sessionsLoaded,
    theme,
    onQuickCaptureRequested: handleOpenQuickCapture,
  });

  const {
    status: locationStatus,
    position: deviceLocation,
    error: locationError,
    noticeDismissed: locationNoticeDismissed,
    locateNow: locateDeviceNow,
    dismissNotice: dismissLocationNotice,
  } = useDeviceLocation();

  const {
    measurements: networkMeasurements,
    summaryBySession: networkSummaryBySession,
    networkStrengthGeoJson,
    monitorState: networkMonitorState,
    monitorError: networkMonitorError,
    latestSnapshot: latestNetworkSnapshot,
    totalCount: totalNetworkCount,
    totalLocatedCount: totalNetworkLocatedCount,
    totalUnlocatedCount: totalNetworkUnlocatedCount,
    preferences: networkPreferences,
    nativeSupported: networkNativeSupported,
    permissions: networkPermissions,
    updatePreferences: updateNetworkPreferences,
    requestPermissions: requestNetworkPermissions,
    flushNow: flushNetworkNow,
    refreshSnapshot: refreshNetworkSnapshot,
    selectedMapSessionId: selectedNetworkMapSessionId,
    setSelectedMapSessionId: setSelectedNetworkMapSessionId,
  } = useNetworkMonitoring({
    sessions,
    sessionsLoaded,
    deviceLocation,
    onSessionNetworkUpdated: updateSessionNetworkMeta,
  });
  const [selectedNetworkId, setSelectedNetworkId] = useState<string | null>(
    null,
  );

  const {
    observations: puObservations,
    houseClustersGeoJson,
    groupingRadiusMeters,
    maxAccuracyMeters: houseClusterMaxAccuracyMeters,
    setGroupingRadiusMeters,
    setSelectedFeatureId: setSelectedHouseClusterId,
    selectedFeature: selectedHouseClusterItem,
    multiObservationClusterCount,
  } = useHouseClusters({
    pins,
    pinsLoaded,
  });

  const analyticsData = useMemo(
    () =>
      computeFieldAnalytics({
        sessions,
        samplesBySession,
        pins,
        puObservations,
        networkMeasurements,
        recordingStatusBySession,
        groupingRadiusMeters,
        maxAccuracyMeters: houseClusterMaxAccuracyMeters,
        filter: {
          timeRange: analyticsTimeRange,
          sessionId: analyticsSessionFilterId,
        },
        nowMs: sessionsNowMs,
      }),
    [
      sessions,
      samplesBySession,
      pins,
      puObservations,
      networkMeasurements,
      recordingStatusBySession,
      groupingRadiusMeters,
      houseClusterMaxAccuracyMeters,
      analyticsTimeRange,
      analyticsSessionFilterId,
      sessionsNowMs,
    ],
  );

  // Main Map always displays all-time, unfiltered session records — keep its inspection dataset aligned
  const mainMapAnalytics = useMemo(() => {
    if (
      analyticsTimeRange === 'all-time' &&
      analyticsSessionFilterId === 'all'
    ) {
      return analyticsData;
    }
    return computeFieldAnalytics({
      sessions,
      samplesBySession,
      pins,
      puObservations,
      networkMeasurements,
      recordingStatusBySession,
      groupingRadiusMeters,
      maxAccuracyMeters: houseClusterMaxAccuracyMeters,
      filter: {
        timeRange: 'all-time',
        sessionId: 'all',
      },
      nowMs: sessionsNowMs,
    });
  }, [
    analyticsData,
    analyticsTimeRange,
    analyticsSessionFilterId,
    sessions,
    samplesBySession,
    pins,
    puObservations,
    networkMeasurements,
    recordingStatusBySession,
    groupingRadiusMeters,
    houseClusterMaxAccuracyMeters,
    sessionsNowMs,
  ]);

  const mainMapInspectionResult = useMemo(() => {
    if (!mainMapInspectionTarget) return null;
    return inspectGeographicLocation({
      latitude: mainMapInspectionTarget.latitude,
      longitude: mainMapInspectionTarget.longitude,
      activeLayerId: 'all',
      analytics: mainMapAnalytics,
      renderedLocationName: mainMapInspectionTarget.locationName,
      zoom: camera.zoom,
      contextLabel: 'Main Map',
    });
  }, [mainMapInspectionTarget, mainMapAnalytics, camera.zoom]);

  const handleMainMapLongPress = useCallback(
    (info: {
      latitude: number;
      longitude: number;
      locationName: string | null;
    }) => {
      setSelectedNetworkId(null);
      setSelectedHouseClusterId(null);
      setMainMapInspectionTarget(info);
    },
    [setSelectedHouseClusterId],
  );

  // Clear Main Map inspection when entering pin pick mode or pressing Escape
  useEffect(() => {
    if (isPickingMapLocation || activeDestination !== 'map') {
      setMainMapInspectionTarget(null);
    }
  }, [isPickingMapLocation, activeDestination]);

  useEffect(() => {
    if (!mainMapInspectionTarget) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMainMapInspectionTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mainMapInspectionTarget]);

  // Clear stale session filter if that session no longer exists
  useEffect(() => {
    if (
      analyticsSessionFilterId !== 'all' &&
      !sessions.some((s) => s.id === analyticsSessionFilterId)
    ) {
      setAnalyticsSessionFilterId('all');
    }
  }, [analyticsSessionFilterId, sessions]);

  const analyticsFilterSummaryLabel = useMemo(() => {
    const parts: string[] = [];
    if (analyticsSessionFilterId !== 'all') {
      const sess = sessions.find((s) => s.id === analyticsSessionFilterId);
      if (sess) parts.push(sess.code);
    }
    if (analyticsTimeRange !== 'all-time') {
      const opt = ANALYTICS_TIME_RANGE_OPTIONS.find(
        (item) => item.id === analyticsTimeRange,
      );
      if (opt) parts.push(opt.label);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  }, [analyticsSessionFilterId, analyticsTimeRange, sessions]);

  const selectedAnalyticsBreakdown = useMemo(() => {
    if (!selectedAnalyticsSessionId) return null;
    return (
      analyticsData.sessionBreakdowns.find(
        (item) => item.session.id === selectedAnalyticsSessionId,
      ) ?? null
    );
  }, [analyticsData.sessionBreakdowns, selectedAnalyticsSessionId]);

  const handleSelectHouseCluster = useCallback(
    (featureId: string) => {
      setSelectedNetworkId(null);
      setSelectedHouseClusterId(featureId);
    },
    [setSelectedHouseClusterId],
  );

  const handleSelectNetworkMeasurement = useCallback(
    (measurementId: string) => {
      setSelectedHouseClusterId(null);
      setSelectedNetworkId(measurementId);
    },
    [setSelectedHouseClusterId],
  );

  const resolveClusterSessionTitle = useCallback(
    (sessionId: string) =>
      sessions.find((item) => item.id === sessionId)?.title ?? null,
    [sessions],
  );
  const [recenterRequest, setRecenterRequest] =
    useState<MapRecenterRequest | null>(null);
  const recenterSeqRef = useRef(0);
  const [routeFocusRequest, setRouteFocusRequest] =
    useState<MapRouteFocusRequest | null>(null);
  const routeFocusSeqRef = useRef(0);
  const [pinFocusRequest, setPinFocusRequest] =
    useState<MapPinFocusRequest | null>(null);
  const pinFocusSeqRef = useRef(0);

  const handleRecenterOnDevice = useCallback(async () => {
    const freshFix = await locateDeviceNow();
    const target = freshFix ?? deviceLocation;
    if (target) {
      recenterSeqRef.current += 1;
      setRecenterRequest({
        id: recenterSeqRef.current,
        latitude: target.latitude,
        longitude: target.longitude,
      });
    }
  }, [locateDeviceNow, deviceLocation]);

  const handleViewAnalytics = useCallback((sessionId?: string) => {
    setSelectedSessionId(null);
    setSelectedAnalyticsSessionId(null);
    setAnalyticsPreviewTarget(null);
    if (sessionId) {
      setAnalyticsSessionFilterId(sessionId);
    }
    setActiveDestination('analytics');
  }, []);

  const handleOpenSessionAnalytics = useCallback((sessionId: string) => {
    setSelectedAnalyticsSessionId(sessionId);
    setAnalyticsPreviewTarget('session-activity');
  }, []);

  const handleViewRouteOnMap = useCallback(
    (sessionId: string) => {
      const bounds = getRouteBoundsForSession(sessionId);
      setSelectedSessionId(null);
      setAnalyticsPreviewTarget(null);
      setActiveDestination('map');
      if (bounds) {
        routeFocusSeqRef.current += 1;
        setRouteFocusRequest({
          id: routeFocusSeqRef.current,
          sessionId,
          bounds,
        });
      }
    },
    [getRouteBoundsForSession],
  );

  const handleViewNetworkOnMap = useCallback(
    (sessionId: string) => {
      const bounds = getRouteBoundsForSession(sessionId);
      setSelectedSessionId(null);
      setAnalyticsPreviewTarget(null);
      setLayerVisibility((prev) => ({
        ...prev,
        'network-strength': true,
      }));
      setSelectedNetworkMapSessionId(sessionId);
      setActiveDestination('map');
      if (bounds) {
        routeFocusSeqRef.current += 1;
        setRouteFocusRequest({
          id: routeFocusSeqRef.current,
          sessionId,
          bounds,
        });
      }
    },
    [getRouteBoundsForSession, setSelectedNetworkMapSessionId],
  );

  const handleOpenCreatePin = useCallback(() => {
    setCreatePinDraft(null);
    setPickedMapCoords(null);
    setIsPickingMapLocation(false);
    setIsCreatePinModalOpen(true);
  }, []);

  const handleRequestMapPick = useCallback(
    (draft: {
      kind: 'waypoint' | 'observation';
      title: string;
      note: string;
      sessionId: string;
    }) => {
      setCreatePinDraft(draft);
      setIsCreatePinModalOpen(false);
      setAnalyticsPreviewTarget(null);
      setActiveDestination('map');
      setIsPickingMapLocation(true);
    },
    [],
  );

  const handleMapPickLocation = useCallback(
    (coords: { latitude: number; longitude: number }) => {
      setPickedMapCoords(coords);
      setIsPickingMapLocation(false);
      setIsCreatePinModalOpen(true);
    },
    [],
  );

  const handleSavePin = useCallback(
    async (payload: CreatePinSubmitPayload) => {
      const saved =
        payload.kind === 'waypoint'
          ? await createWaypoint({
              name: payload.title,
              latitude: payload.latitude,
              longitude: payload.longitude,
              accuracyMeters: payload.accuracyMeters,
              locationSource: payload.locationSource,
              sessionId: payload.sessionId,
            })
          : await createObservation({
              title: payload.title,
              note: payload.note,
              latitude: payload.latitude,
              longitude: payload.longitude,
              accuracyMeters: payload.accuracyMeters,
              locationSource: payload.locationSource,
              sessionId: payload.sessionId,
            });
      setCreatePinDraft(null);
      setPickedMapCoords(null);
      setFocusedPinId(saved.id);
      pinFocusSeqRef.current += 1;
      setPinFocusRequest({
        id: pinFocusSeqRef.current,
        pinId: saved.id,
        latitude: saved.latitude,
        longitude: saved.longitude,
      });
    },
    [createObservation, createWaypoint, setFocusedPinId],
  );

  const handleViewPinOnMap = useCallback(
    (pin: FieldPinRecord) => {
      setAnalyticsPreviewTarget(null);
      setActiveDestination('map');
      setFocusedPinId(pin.id);
      pinFocusSeqRef.current += 1;
      setPinFocusRequest({
        id: pinFocusSeqRef.current,
        pinId: pin.id,
        latitude: pin.latitude,
        longitude: pin.longitude,
      });
    },
    [setFocusedPinId],
  );

  const handleSelectMapPin = useCallback(
    (pinId: string) => {
      setFocusedPinId(pinId);
      setSelectedPinId(pinId);
    },
    [setFocusedPinId],
  );

  const handleToggleSessionOverlay = useCallback(
    (sessionId: string, nextEnabled: boolean) => {
      void toggleSessionOverlay(sessionId, nextEnabled).then((result) => {
        if (result.needsPermission) {
          void requestOverlayPermission();
        }
      });
    },
    [requestOverlayPermission, toggleSessionOverlay],
  );

  const handleOpenNewSession = useCallback(() => {
    setIsNewSessionModalOpen(true);
  }, []);

  const handleCreateSession = useCallback(
    async (input: CreateSessionInput) => {
      const created = await createLocalSession({
        title: input.title,
        initialStatus: input.initialStatus,
        endTimeLabel: input.endTimeLabel,
        targetLabel: input.targetLabel,
      });
      if (created) {
        setIsNewSessionModalOpen(false);
        setSelectedSessionId(created.id);
        if (created.status === 'active') {
          void startRecordingForSession(
            created.id,
            created.recordingSegmentIndex,
          );
        }
      }
    },
    [createLocalSession, startRecordingForSession],
  );

  const handleStartSession = useCallback(
    async (sessionId: string) => {
      const current = sessions.find((item) => item.id === sessionId);
      if (!current) return;
      const ok = await handleStartSessionRecord(sessionId);
      if (ok) {
        await startRecordingForSession(sessionId, current.recordingSegmentIndex);
      }
    },
    [handleStartSessionRecord, sessions, startRecordingForSession],
  );

  const handlePauseSession = useCallback(
    async (sessionId: string) => {
      await stopRecordingForSession(sessionId, 'paused');
      await flushNetworkNow();
      await handlePauseSessionRecord(sessionId);
    },
    [flushNetworkNow, handlePauseSessionRecord, stopRecordingForSession],
  );

  const handleResumeSession = useCallback(
    async (sessionId: string) => {
      const current = sessions.find((item) => item.id === sessionId);
      if (!current) return;
      const nextSegment = current.recordingSegmentIndex + 1;
      const ok = await handleResumeSessionRecord(sessionId);
      if (ok) {
        await startRecordingForSession(sessionId, nextSegment);
      }
    },
    [handleResumeSessionRecord, sessions, startRecordingForSession],
  );

  const handleCompleteSession = useCallback(
    async (sessionId: string) => {
      await stopRecordingForSession(sessionId, 'completed');
      await flushNetworkNow();
      await handleCompleteSessionRecord(sessionId);
    },
    [flushNetworkNow, handleCompleteSessionRecord, stopRecordingForSession],
  );

  const handleRetryRecordingPermission = useCallback(
    async (sessionId: string) => {
      const current = sessions.find((item) => item.id === sessionId);
      if (!current) return;
      await requestPermissionAndRetry(sessionId, current.recordingSegmentIndex);
    },
    [requestPermissionAndRetry, sessions],
  );

  const selectedSession = selectedSessionId
    ? (sessions.find((item) => item.id === selectedSessionId) ?? null)
    : null;
  const activeSessions = useMemo(
    () => sessions.filter((item) => item.status === 'active'),
    [sessions],
  );
  const storageSyncSummary = useMemo(() => {
    let unsyncedSessionCount = 0;
    let unsyncedPinCount = 0;
    let unsyncedNetworkCount = 0;
    let failedCount = 0;
    let syncedCount = 0;

    for (const s of sessions) {
      if (s.syncStatus === 'synced') syncedCount += 1;
      else unsyncedSessionCount += 1;
      if (s.syncStatus === 'sync-failed') failedCount += 1;
    }
    for (const p of pins) {
      if (p.syncStatus === 'synced') syncedCount += 1;
      else unsyncedPinCount += 1;
      if (p.syncStatus === 'sync-failed') failedCount += 1;
    }
    for (const m of networkMeasurements) {
      if (m.syncStatus === 'synced') syncedCount += 1;
      else unsyncedNetworkCount += 1;
    }
    return {
      unsyncedSessionCount,
      unsyncedPinCount,
      unsyncedNetworkCount,
      unsyncedCount:
        unsyncedSessionCount + unsyncedPinCount + unsyncedNetworkCount,
      failedCount,
      syncedCount,
    };
  }, [sessions, pins, networkMeasurements]);
  const selectedPin = selectedPinId
    ? (pins.find((item) => item.id === selectedPinId) ?? null)
    : null;
  const selectedPinSessionTitle =
    selectedPin?.sessionId
      ? (sessions.find((item) => item.id === selectedPin.sessionId)?.title ??
          'Linked session')
      : null;
  const selectedNetworkMeasurement = selectedNetworkId
    ? (networkMeasurements.find((item) => item.id === selectedNetworkId) ??
        null)
    : null;
  const selectedNetworkSessionTitle = selectedNetworkMeasurement
    ? (sessions.find(
        (item) => item.id === selectedNetworkMeasurement.sessionId,
      )?.title ?? 'Field session')
    : null;
  const selectedNetworkFilterSessionTitle = selectedNetworkMapSessionId
    ? (sessions.find((item) => item.id === selectedNetworkMapSessionId)
        ?.title ?? 'Filtered session')
    : null;

  useEffect(() => {
    applyUiThemeToDocument(theme);
    try {
      window.localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures in restricted preview contexts
    }
  }, [theme]);

  useEffect(() => {
    try {
      const payload: StoredMapPreferences = {
        rememberLastView,
        defaultViewMode,
        selectedStyle,
        viewMode,
      };
      window.localStorage.setItem(
        MAP_PREFS_STORAGE_KEY,
        JSON.stringify(payload),
      );
    } catch {
      // Ignore storage failures in restricted preview contexts
    }
  }, [rememberLastView, defaultViewMode, selectedStyle, viewMode]);

  const handleToggleLayer = useCallback((layerId: ExplodedLayerId) => {
    setLayerVisibility((prev) => ({
      ...prev,
      [layerId]: !prev[layerId],
    }));
  }, []);

  const handleToggleExploded = useCallback(() => {
    setExplodedOpen((prev) => !prev);
  }, []);

  function handleToggleTheme() {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }

  function handleOpenSettings(origin: OverlayOriginRect) {
    setSettingsOrigin(origin);
    setControlsHidden(true);
    setActiveOverlay('settings');
  }

  function handleOpenProfile(origin: OverlayOriginRect) {
    setProfileOrigin(origin);
    setControlsHidden(true);
    setActiveOverlay('profile');
  }

  function handleCloseOverlay() {
    setActiveOverlay(null);
  }

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative h-[100dvh] w-full overflow-hidden bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-primary)]">
        <MapCanvas
          selectedStyle={selectedStyle}
          viewMode={viewMode}
          explodedOpen={explodedOpen}
          layerVisibility={layerVisibility}
          focusedLayerId={focusedLayerId}
          theme={theme}
          camera={camera}
          onCameraChange={setCamera}
          onAttributionChange={setAttributionItems}
          deviceLocation={deviceLocation}
          recenterRequest={recenterRequest}
          routesGeoJson={routesGeoJson}
          routeFocusRequest={routeFocusRequest}
          pinsGeoJson={pinsGeoJson}
          pinFocusRequest={pinFocusRequest}
          onSelectPin={handleSelectMapPin}
          networkStrengthGeoJson={networkStrengthGeoJson}
          onSelectNetworkMeasurement={handleSelectNetworkMeasurement}
          houseClustersGeoJson={houseClustersGeoJson}
          houseClusterCount={multiObservationClusterCount}
          onSelectHouseCluster={handleSelectHouseCluster}
          isPickingLocation={isPickingMapLocation}
          onPickLocation={handleMapPickLocation}
          inspectedCoords={
            activeDestination === 'map' && !isPickingMapLocation
              ? mainMapInspectionTarget
              : null
          }
          onLongPressLocation={handleMainMapLongPress}
        />

        {isPickingMapLocation ? (
          <div
            role="status"
            aria-live="polite"
            className="fixed top-[calc(var(--safe-top)+14px)] left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-bg-floating-overlay)] px-4 py-2 text-[12.5px] font-medium text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
          >
            <span className="whitespace-nowrap">Tap the map to place your pin</span>
            <button
              type="button"
              onClick={() => {
                setIsPickingMapLocation(false);
                setIsCreatePinModalOpen(true);
              }}
              className="rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-3 py-1 text-[11.5px] font-medium hover:bg-[var(--clipmax-surface-secondary)]"
            >
              Cancel
            </button>
          </div>
        ) : null}

        {!controlsHidden ? (
          <>
            {activeDestination !== 'analytics' ? (
              <MapTopControls
                theme={theme}
                onToggleTheme={handleToggleTheme}
                onOpenSettings={handleOpenSettings}
                onOpenProfile={handleOpenProfile}
                locationStatus={
                  activeDestination === 'map' ? locationStatus : undefined
                }
                hasLocationFix={Boolean(deviceLocation)}
                onRecenter={
                  activeDestination === 'map'
                    ? handleRecenterOnDevice
                    : undefined
                }
                onAddPin={
                  activeDestination === 'map' ? handleOpenCreatePin : undefined
                }
              />
            ) : null}

            {activeDestination === 'map' && !isPickingMapLocation ? (
              <LocationStatusPill
                status={locationStatus}
                error={locationError}
                dismissed={locationNoticeDismissed}
                onRetry={handleRecenterOnDevice}
                onDismiss={dismissLocationNotice}
              />
            ) : null}

            {activeDestination === 'map' &&
            !isPickingMapLocation &&
            selectedNetworkMapSessionId &&
            layerVisibility['network-strength'] ? (
              <div className="fixed top-[calc(var(--safe-top)+66px)] left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-floating)]">
                <span className="max-w-[200px] truncate">
                  Network: {selectedNetworkFilterSessionTitle}
                </span>
                <button
                  type="button"
                  aria-label="Show network measurements from all sessions"
                  onClick={() => setSelectedNetworkMapSessionId(null)}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>
            ) : null}

            {activeDestination === 'map' &&
            !isPickingMapLocation &&
            selectedNetworkMeasurement ? (
              <div
                role="dialog"
                aria-label="Network measurement details"
                className="squircle-card fixed inset-x-3 bottom-[calc(var(--safe-bottom)+172px)] z-30 mx-auto w-auto max-w-[360px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-4 py-3 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold leading-snug">
                      {formatNetworkTypeLabel(selectedNetworkMeasurement)}
                    </p>
                    <p className="truncate text-[11.5px] text-[var(--clipmax-fg-muted)]">
                      {selectedNetworkSessionTitle} ·{' '}
                      {formatSessionTimeOnly(
                        selectedNetworkMeasurement.timestamp,
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close measurement details"
                    onClick={() => setSelectedNetworkId(null)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)]"
                  >
                    <X className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px]">
                  <p>
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Signal:{' '}
                    </span>
                    <span className="font-mono-tabular font-medium">
                      {formatNetworkSignalSummary(selectedNetworkMeasurement)}
                    </span>
                  </p>
                  <p>
                    <span className="text-[var(--clipmax-fg-muted)]">
                      State:{' '}
                    </span>
                    <span className="font-medium">
                      {formatConnectivityStateLabel(selectedNetworkMeasurement)}
                    </span>
                  </p>
                  <p className="truncate">
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Operator:{' '}
                    </span>
                    <span className="font-medium">
                      {formatNetworkOperatorLabel(
                        selectedNetworkMeasurement.operatorName,
                      )}
                    </span>
                  </p>
                  {selectedNetworkMeasurement.rsrq !== null ? (
                    <p>
                      <span className="text-[var(--clipmax-fg-muted)]">
                        RSRQ:{' '}
                      </span>
                      <span className="font-mono-tabular font-medium">
                        {selectedNetworkMeasurement.rsrq} dB
                      </span>
                    </p>
                  ) : null}
                  {selectedNetworkMeasurement.rssnr !== null ? (
                    <p>
                      <span className="text-[var(--clipmax-fg-muted)]">
                        RSSNR:{' '}
                      </span>
                      <span className="font-mono-tabular font-medium">
                        {selectedNetworkMeasurement.rssnr} dB
                      </span>
                    </p>
                  ) : null}
                  {selectedNetworkMeasurement.wifiLinkSpeedMbps !== null ? (
                    <p>
                      <span className="text-[var(--clipmax-fg-muted)]">
                        Link:{' '}
                      </span>
                      <span className="font-mono-tabular font-medium">
                        {selectedNetworkMeasurement.wifiLinkSpeedMbps} Mbps
                      </span>
                    </p>
                  ) : null}
                  {selectedNetworkMeasurement.gpsAccuracyMeters !== null ? (
                    <p>
                      <span className="text-[var(--clipmax-fg-muted)]">
                        GPS:{' '}
                      </span>
                      <span className="font-mono-tabular font-medium">
                        ±{Math.round(selectedNetworkMeasurement.gpsAccuracyMeters)} m
                      </span>
                    </p>
                  ) : null}
                  <p>
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Source:{' '}
                    </span>
                    <span className="font-medium">
                      {selectedNetworkMeasurement.source === 'native-android'
                        ? 'Android'
                        : 'Browser'}
                    </span>
                  </p>
                </div>
              </div>
            ) : null}

            {activeDestination === 'map' &&
            !isPickingMapLocation &&
            layerVisibility['house-clusters'] &&
            selectedHouseClusterItem ? (
              <HouseClusterInspectionCard
                item={selectedHouseClusterItem}
                groupingRadiusMeters={groupingRadiusMeters}
                sessionTitleResolver={resolveClusterSessionTitle}
                onChangeGroupingRadius={setGroupingRadiusMeters}
                onClose={() => setSelectedHouseClusterId(null)}
              />
            ) : null}

            <AnimatePresence>
              {activeDestination === 'map' &&
              !isPickingMapLocation &&
              mainMapInspectionTarget &&
              mainMapInspectionResult ? (
                <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--safe-bottom)+176px)] z-30 flex justify-center px-3">
                  <GeographicInspectionSheet
                    key="main-map-inspection-sheet"
                    inspectionResult={mainMapInspectionResult}
                    tone="adaptive"
                    onClose={() => setMainMapInspectionTarget(null)}
                  />
                </div>
              ) : null}
            </AnimatePresence>

            <DestinationShellPanel
              activeDestination={activeDestination}
              onSelectDestination={(dest) => {
                setAnalyticsPreviewTarget(null);
                setActiveDestination(dest);
              }}
              selectedDateId={selectedDateId}
              onSelectDate={setSelectedDateId}
              selectedStyle={selectedStyle}
              onSelectStyle={setSelectedStyle}
              viewMode={viewMode}
              onChangeViewMode={setViewMode}
              explodedOpen={explodedOpen}
              onToggleExploded={handleToggleExploded}
              layerVisibility={layerVisibility}
              onToggleLayer={handleToggleLayer}
              focusedLayerId={focusedLayerId}
              onFocusLayer={setFocusedLayerId}
              camera={camera}
              attributionItems={attributionItems}
              sessions={sessions}
              sessionsLoaded={sessionsLoaded}
              sessionsError={sessionsError ?? recordingServiceError}
              sessionsNowMs={sessionsNowMs}
              activeSessionCount={activeSessionCount}
              recordingSessionCount={recordingSessionCount}
              pausedSessionCount={pausedSessionCount}
              draftSessionCount={draftSessionCount}
              interruptedSessionCount={interruptedSessionCount}
              totalGpsSampleCount={totalGpsSampleCount}
              totalNetworkCount={totalNetworkCount}
              recordingStatusBySession={recordingStatusBySession}
              sampleCountBySession={sampleCountBySession}
              distanceBySession={distanceBySession}
              onSelectSession={setSelectedSessionId}
              onOpenNewSession={handleOpenNewSession}
              onRetrySessionsLoad={() => {
                void handleRetrySessionsLoad();
              }}
              onDismissSessionsError={handleDismissSessionsError}
              analyticsPreviewTarget={analyticsPreviewTarget}
              analyticsData={analyticsData}
              analyticsTimeRange={analyticsTimeRange}
              analyticsSessionFilterId={analyticsSessionFilterId}
              onChangeAnalyticsTimeRange={setAnalyticsTimeRange}
              onChangeAnalyticsSessionFilterId={setAnalyticsSessionFilterId}
              onOpenAnalyticsSecondary={setAnalyticsPreviewTarget}
              onOpenSessionAnalytics={handleOpenSessionAnalytics}
              onCloseAnalyticsSecondary={() => {
                setAnalyticsPreviewTarget(null);
                setSelectedAnalyticsSessionId(null);
              }}
              deviceLocation={deviceLocation}
              pins={pins}
              pinsLoaded={pinsLoaded}
              pinsError={pinsError}
              getPhotoDataUrl={getPhotoDataUrl}
              onViewPinOnMap={handleViewPinOnMap}
              onOpenCreatePin={handleOpenCreatePin}
              onRetryPinsLoad={() => {
                void handleRetryPinsLoad();
              }}
            />
          </>
        ) : null}

        <AnimatePresence>
          {isNewSessionModalOpen ? (
            <NewSessionModal
              key={`new-session-${nextSessionIdentity.id}`}
              nextIdentity={nextSessionIdentity}
              onClose={() => setIsNewSessionModalOpen(false)}
              onCreateSession={(input) => {
                void handleCreateSession(input);
              }}
            />
          ) : null}
          {selectedSession ? (
            <SessionDetailOverlay
              key={selectedSession.id}
              session={selectedSession}
              nowMs={sessionsNowMs}
              recordingStatus={
                recordingStatusBySession[selectedSession.id] ?? 'idle'
              }
              recordingError={
                recordingErrorBySession[selectedSession.id] ?? null
              }
              telemetry={telemetryBySession[selectedSession.id] ?? null}
              backgroundSupported={backgroundSupported}
              backgroundPermission={backgroundPermission}
              onClose={() => setSelectedSessionId(null)}
              onRenameSession={handleRenameSession}
              onStartSession={(sessionId) => {
                void handleStartSession(sessionId);
              }}
              onPauseSession={(sessionId) => {
                void handlePauseSession(sessionId);
              }}
              onResumeSession={(sessionId) => {
                void handleResumeSession(sessionId);
              }}
              onCompleteSession={(sessionId) => {
                void handleCompleteSession(sessionId);
              }}
              onRetryRecordingPermission={(sessionId) => {
                void handleRetryRecordingPermission(sessionId);
              }}
              onOpenAppSettings={() => {
                void openDeviceAppSettings();
              }}
              onViewRouteOnMap={handleViewRouteOnMap}
              onViewAnalytics={() => handleViewAnalytics(selectedSession.id)}
              overlaySupported={nativeOverlaySupported}
              overlayPermissionGranted={overlayPermissionGranted}
              isOverlayEnabled={isSessionOverlayEnabled(selectedSession.id)}
              onToggleOverlay={handleToggleSessionOverlay}
              onRequestOverlayPermission={() => {
                void requestOverlayPermission();
              }}
              onOpenQuickCapture={handleOpenQuickCapture}
              networkSummary={
                networkSummaryBySession[selectedSession.id] ?? null
              }
              networkMonitorState={networkMonitorState}
              onViewNetworkOnMap={handleViewNetworkOnMap}
            />
          ) : null}
          {isCreatePinModalOpen ? (
            <CreatePinModal
              key="create-pin-modal"
              sessions={sessions}
              pickedCoords={pickedMapCoords}
              initialDraft={createPinDraft}
              onRequestMapPick={handleRequestMapPick}
              onClose={() => {
                setIsCreatePinModalOpen(false);
                setCreatePinDraft(null);
              }}
              onSavePin={handleSavePin}
            />
          ) : null}
          {isQuickCaptureOpen ? (
            <QuickCaptureModal
              key="quick-capture-modal"
              activeSessions={activeSessions}
              initialSessionId={quickCaptureSessionId}
              onClose={() => {
                setIsQuickCaptureOpen(false);
                setQuickCaptureSessionId(null);
              }}
              onSubmitCapture={async (input) => {
                const saved = await createQuickCapture(input);
                setFocusedPinId(saved.id);
              }}
            />
          ) : null}
          {selectedPin ? (
            <PinDetailModal
              key={`pin-detail-${selectedPin.id}`}
              pin={selectedPin}
              sessionTitle={selectedPinSessionTitle}
              getPhotoDataUrl={getPhotoDataUrl}
              onClose={() => setSelectedPinId(null)}
            />
          ) : null}
          {analyticsPreviewTarget === 'area-covered' ? (
            <AreaCoveredScreen
              key="area-covered-screen"
              theme={theme}
              analytics={analyticsData}
              deviceLocation={deviceLocation}
              activeFilterLabel={analyticsFilterSummaryLabel}
              nowMs={sessionsNowMs}
              onBack={() => setAnalyticsPreviewTarget(null)}
            />
          ) : analyticsPreviewTarget === 'session-activity' &&
            selectedAnalyticsBreakdown ? (
            <SessionAnalyticsOverlay
              key={`session-analytics-${selectedAnalyticsBreakdown.session.id}`}
              breakdown={selectedAnalyticsBreakdown}
              nowMs={sessionsNowMs}
              onClose={() => {
                setAnalyticsPreviewTarget(null);
                setSelectedAnalyticsSessionId(null);
              }}
              onViewOnAreaCovered={(sessionId) => {
                setAnalyticsSessionFilterId(sessionId);
                setSelectedAnalyticsSessionId(null);
                setAnalyticsPreviewTarget('area-covered');
              }}
              onViewRouteOnMap={(sessionId) => {
                setSelectedAnalyticsSessionId(null);
                handleViewRouteOnMap(sessionId);
              }}
              onOpenSessionDetail={(sessionId) => {
                setSelectedAnalyticsSessionId(null);
                setAnalyticsPreviewTarget(null);
                setActiveDestination('session');
                setSelectedSessionId(sessionId);
              }}
            />
          ) : null}
        </AnimatePresence>

        <AnimatePresence
          onExitComplete={() => {
            setControlsHidden(false);
          }}
        >
          {activeOverlay === 'settings' ? (
            <SettingsOverlay
              key="settings-overlay"
              originRect={settingsOrigin}
              onClose={handleCloseOverlay}
              mapSettings={{
                selectedStyle,
                onSelectStyle: setSelectedStyle,
                viewMode,
                onChangeViewMode: setViewMode,
                explodedOpen,
                onToggleExploded: setExplodedOpen,
                layerVisibility,
                onToggleLayer: handleToggleLayer,
                rememberLastView,
                onToggleRememberLastView: setRememberLastView,
                defaultViewMode,
                onChangeDefaultViewMode: setDefaultViewMode,
              }}
              networkSettings={{
                monitorState: networkMonitorState,
                monitorError: networkMonitorError,
                latestSnapshot: latestNetworkSnapshot,
                totalCount: totalNetworkCount,
                totalLocatedCount: totalNetworkLocatedCount,
                totalUnlocatedCount: totalNetworkUnlocatedCount,
                preferences: networkPreferences,
                nativeSupported: networkNativeSupported,
                permissions: networkPermissions,
                onUpdatePreferences: updateNetworkPreferences,
                onRequestPermissions: requestNetworkPermissions,
                onRefreshSnapshot: refreshNetworkSnapshot,
              }}
              gpsSettings={{
                backgroundSupported,
                backgroundPermission,
                locationStatus,
                deviceLocation,
                recordingSessionCount,
                totalGpsSampleCount,
                onRetryLocation: async () => {
                  await locateDeviceNow();
                },
                onOpenAppSettings: openDeviceAppSettings,
              }}
              sessionSettings={{
                totalSessions: sessions.length,
                activeCount: activeSessionCount,
                pausedCount: pausedSessionCount,
                draftCount: draftSessionCount,
                interruptedCount: interruptedSessionCount,
                totalGpsSampleCount,
                totalNetworkCount,
                overlaySupported: nativeOverlaySupported,
                overlayPermissionGranted,
                onRequestOverlayPermission: async () => {
                  await requestOverlayPermission();
                },
                onOpenAppSettings: openDeviceAppSettings,
              }}
              storageSettings={{
                sessionCount: sessions.length,
                gpsSampleCount: totalGpsSampleCount,
                pinCount: pins.length,
                networkMeasurementCount: totalNetworkCount,
                unsyncedCount: storageSyncSummary.unsyncedCount,
                syncedCount: storageSyncSummary.syncedCount,
              }}
              syncSettings={{
                unsyncedSessionCount: storageSyncSummary.unsyncedSessionCount,
                unsyncedPinCount: storageSyncSummary.unsyncedPinCount,
                unsyncedNetworkCount: storageSyncSummary.unsyncedNetworkCount,
                failedCount: storageSyncSummary.failedCount,
                syncedCount: storageSyncSummary.syncedCount,
              }}
              devicesSettings={{
                nativeSupported: backgroundSupported || networkNativeSupported,
              }}
            />
          ) : null}
          {activeOverlay === 'profile' ? (
            <ProfileOverlay
              key="profile-overlay"
              originRect={profileOrigin}
              onClose={handleCloseOverlay}
            />
          ) : null}
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
}
