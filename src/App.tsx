import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import {
  DEFAULT_MAP_CAMERA,
  INITIAL_EXPLODED_LAYER_VISIBILITY,
  type ExplodedLayerId,
  type MapCameraState,
  type MapStyleId,
  type MapViewMode,
} from './data/mapVisualConfig';
import type { AnalyticsSecondaryPreviewTarget } from './data/analyticsVisualFixtures';
import { useSessions } from './hooks/useSessions';
import { useSessionRecording } from './hooks/useSessionRecording';
import type { AttributionEntry } from './services/mapProvider';
import type { OverlayOriginRect, PrimaryDestination } from './types/navigation';
import {
  applyUiThemeToDocument,
  readStoredUiTheme,
  UI_THEME_STORAGE_KEY,
  type UiTheme,
} from './theme/tokens';
import {
  AnalyticsPlaceholderOverlay,
  AreaCoveredScreen,
} from './components/analytics';
import {
  LocationStatusPill,
  MapCanvas,
  MapTopControls,
  type MapRecenterRequest,
  type MapRouteFocusRequest,
} from './components/map';
import { useDeviceLocation } from './hooks/useDeviceLocation';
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
  } = useSessions();
  const {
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

  const sampleCountBySession: Record<string, number> = {};
  const distanceBySession: Record<string, number> = {};
  for (const [id, summary] of Object.entries(telemetryBySession)) {
    sampleCountBySession[id] = summary.sampleCount;
    distanceBySession[id] = summary.distanceMeters;
  }

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
    null,
  );
  const [isNewSessionModalOpen, setIsNewSessionModalOpen] = useState(false);
  const [analyticsPreviewTarget, setAnalyticsPreviewTarget] =
    useState<AnalyticsSecondaryPreviewTarget | null>(null);
  const {
    status: locationStatus,
    position: deviceLocation,
    error: locationError,
    noticeDismissed: locationNoticeDismissed,
    locateNow: locateDeviceNow,
    dismissNotice: dismissLocationNotice,
  } = useDeviceLocation();
  const [recenterRequest, setRecenterRequest] =
    useState<MapRecenterRequest | null>(null);
  const recenterSeqRef = useRef(0);
  const [routeFocusRequest, setRouteFocusRequest] =
    useState<MapRouteFocusRequest | null>(null);
  const routeFocusSeqRef = useRef(0);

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

  const handleViewAnalytics = useCallback(() => {
    setSelectedSessionId(null);
    setAnalyticsPreviewTarget(null);
    setActiveDestination('analytics');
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
      await handlePauseSessionRecord(sessionId);
    },
    [handlePauseSessionRecord, stopRecordingForSession],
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
      await handleCompleteSessionRecord(sessionId);
    },
    [handleCompleteSessionRecord, stopRecordingForSession],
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
        />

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
              />
            ) : null}

            {activeDestination === 'map' ? (
              <LocationStatusPill
                status={locationStatus}
                error={locationError}
                dismissed={locationNoticeDismissed}
                onRetry={handleRecenterOnDevice}
                onDismiss={dismissLocationNotice}
              />
            ) : null}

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
              onOpenAnalyticsSecondary={setAnalyticsPreviewTarget}
              onCloseAnalyticsSecondary={() => setAnalyticsPreviewTarget(null)}
              deviceLocation={deviceLocation}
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
              onViewAnalytics={handleViewAnalytics}
            />
          ) : null}
          {analyticsPreviewTarget === 'area-covered' ? (
            <AreaCoveredScreen
              key="area-covered-screen"
              theme={theme}
              onBack={() => setAnalyticsPreviewTarget(null)}
            />
          ) : analyticsPreviewTarget && analyticsPreviewTarget !== 'pins' ? (
            <AnalyticsPlaceholderOverlay
              key={`analytics-preview-${analyticsPreviewTarget}`}
              target={analyticsPreviewTarget}
              onClose={() => setAnalyticsPreviewTarget(null)}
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
