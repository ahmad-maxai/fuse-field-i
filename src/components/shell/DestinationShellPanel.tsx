import { AnimatePresence, motion } from 'motion/react';
import type {
  ExplodedLayerId,
  MapCameraState,
  MapStyleId,
  MapViewMode,
} from '../../data/mapVisualConfig';
import type { AnalyticsSecondaryPreviewTarget } from '../../data/analyticsVisualFixtures';
import type {
  AnalyticsComputationResult,
  AnalyticsTimeRange,
} from '../../services/analyticsEngine';
import type { FieldPinRecord } from '../../services/fieldPins';
import type { SessionRecordingStatus } from '../../services/gpsRecording';
import type { SessionRecord } from '../../services/sessionLifecycle';
import type { DeviceLocationFix } from '../../services/locationService';
import type { AttributionEntry } from '../../services/mapProvider';
import type { PrimaryDestination } from '../../types/navigation';
import { Divider, FloatingSurface } from '../ui';
import { AnalyticsScreen, PinsScreen } from '../analytics';
import {
  ExplodedLayersDrawer,
  MapAttribution,
  MapScreen,
} from '../map';
import { SessionScreen } from '../session';
import { BottomNavigation } from './BottomNavigation';

export interface DestinationShellPanelProps {
  activeDestination: PrimaryDestination;
  onSelectDestination: (destination: PrimaryDestination) => void;
  selectedDateId: string;
  onSelectDate: (id: string) => void;
  selectedStyle: MapStyleId;
  onSelectStyle: (style: MapStyleId) => void;
  viewMode: MapViewMode;
  onChangeViewMode: (mode: MapViewMode) => void;
  explodedOpen: boolean;
  onToggleExploded: () => void;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  onToggleLayer: (layerId: ExplodedLayerId) => void;
  focusedLayerId: ExplodedLayerId | null;
  onFocusLayer: (layerId: ExplodedLayerId | null) => void;
  camera: MapCameraState;
  attributionItems: readonly AttributionEntry[];
  sessions: readonly SessionRecord[];
  sessionsLoaded: boolean;
  sessionsError: string | null;
  sessionsNowMs: number;
  activeSessionCount: number;
  recordingSessionCount: number;
  pausedSessionCount: number;
  draftSessionCount: number;
  interruptedSessionCount: number;
  totalGpsSampleCount: number;
  totalNetworkCount?: number;
  recordingStatusBySession: Readonly<Record<string, SessionRecordingStatus>>;
  sampleCountBySession: Readonly<Record<string, number>>;
  distanceBySession: Readonly<Record<string, number>>;
  onSelectSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
  onRetrySessionsLoad?: () => void;
  onDismissSessionsError?: () => void;
  analyticsPreviewTarget: AnalyticsSecondaryPreviewTarget | null;
  analyticsData: AnalyticsComputationResult;
  analyticsTimeRange: AnalyticsTimeRange;
  analyticsSessionFilterId: string | 'all';
  onChangeAnalyticsTimeRange: (range: AnalyticsTimeRange) => void;
  onChangeAnalyticsSessionFilterId: (sessionId: string | 'all') => void;
  onOpenAnalyticsSecondary: (target: AnalyticsSecondaryPreviewTarget) => void;
  onOpenSessionAnalytics: (sessionId: string) => void;
  onCloseAnalyticsSecondary: () => void;
  deviceLocation?: DeviceLocationFix | null;
  pins: readonly FieldPinRecord[];
  pinsLoaded: boolean;
  pinsError: string | null;
  getPhotoDataUrl: (photoId: string) => Promise<string | null>;
  onViewPinOnMap: (pin: FieldPinRecord) => void;
  onOpenCreatePin: () => void;
  onRetryPinsLoad?: () => void;
}

export function DestinationShellPanel({
  activeDestination,
  onSelectDestination,
  selectedDateId,
  onSelectDate,
  selectedStyle,
  onSelectStyle,
  viewMode,
  onChangeViewMode,
  explodedOpen,
  onToggleExploded,
  layerVisibility,
  onToggleLayer,
  focusedLayerId,
  onFocusLayer,
  camera,
  attributionItems,
  sessions,
  sessionsLoaded,
  sessionsError,
  sessionsNowMs,
  activeSessionCount,
  recordingSessionCount,
  pausedSessionCount,
  draftSessionCount,
  interruptedSessionCount,
  totalGpsSampleCount,
  totalNetworkCount = 0,
  recordingStatusBySession,
  sampleCountBySession,
  distanceBySession,
  onSelectSession,
  onOpenNewSession,
  onRetrySessionsLoad,
  onDismissSessionsError,
  analyticsPreviewTarget,
  analyticsData,
  analyticsTimeRange,
  analyticsSessionFilterId,
  onChangeAnalyticsTimeRange,
  onChangeAnalyticsSessionFilterId,
  onOpenAnalyticsSecondary,
  onOpenSessionAnalytics,
  onCloseAnalyticsSecondary,
  deviceLocation = null,
  pins,
  pinsLoaded,
  pinsError,
  getPhotoDataUrl,
  onViewPinOnMap,
  onOpenCreatePin,
  onRetryPinsLoad,
}: DestinationShellPanelProps) {
  const isSession = activeDestination === 'session';
  const isAnalytics = activeDestination === 'analytics';

  const dockHeightClass = isAnalytics
    ? 'h-[calc(100dvh-max(8px,calc(var(--safe-top)+8px))-max(12px,calc(var(--safe-bottom)+10px)))] min-[412px]:h-[calc(100dvh-max(12px,calc(var(--safe-top)+12px))-max(12px,calc(var(--safe-bottom)+10px)))] min-h-0 overflow-hidden'
    : isSession
      ? 'h-[min(70dvh,640px)] max-h-[calc(100dvh-max(144px,26dvh))] overflow-hidden'
      : 'overflow-visible';

  return (
    <>
      {/* Bottom floating dock: attribution + exploded layer drawer + map controls/analytics/session + locked BottomNavigation */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-2 min-[412px]:px-3 safe-bottom-padding pointer-events-none">
        {activeDestination === 'map' ? (
          <>
            <MapAttribution
              camera={camera}
              attributionItems={attributionItems}
              deviceLocation={deviceLocation}
            />

            <AnimatePresence initial={false}>
              {explodedOpen ? (
                <motion.div
                  key="exploded-layers-drawer"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                  className="flex w-full justify-center"
                >
                  <ExplodedLayersDrawer
                    layerVisibility={layerVisibility}
                    onToggleLayer={onToggleLayer}
                    focusedLayerId={focusedLayerId}
                    onFocusLayer={onFocusLayer}
                  />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </>
        ) : null}

        <FloatingSurface
          rounded="panel"
          className={`pointer-events-auto flex w-full max-w-[480px] flex-col bg-[var(--clipmax-bg-floating-dock)] ${dockHeightClass}`}
        >
          <div
            className={
              isAnalytics || isSession
                ? 'flex min-h-0 flex-1 flex-col justify-end overflow-hidden'
                : ''
            }
          >
            <AnimatePresence initial={false} mode="wait">
              {activeDestination === 'map' ? (
                <motion.div
                  key="map-controls-sheet"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                >
                  <MapScreen
                    selectedDateId={selectedDateId}
                    onSelectDate={onSelectDate}
                    selectedStyle={selectedStyle}
                    onSelectStyle={onSelectStyle}
                    viewMode={viewMode}
                    onChangeViewMode={onChangeViewMode}
                    explodedSelected={explodedOpen}
                    onToggleExploded={onToggleExploded}
                  />
                </motion.div>
              ) : null}

              {isAnalytics ? (
                <motion.div
                  key={
                    analyticsPreviewTarget === 'pins'
                      ? 'analytics-pins-screen'
                      : 'analytics-screen'
                  }
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                  className="flex min-h-0 flex-1 flex-col"
                >
                  {analyticsPreviewTarget === 'pins' ? (
                    <PinsScreen
                      pins={pins}
                      sessions={sessions}
                      isLoaded={pinsLoaded}
                      storageError={pinsError}
                      getPhotoDataUrl={getPhotoDataUrl}
                      onBack={onCloseAnalyticsSecondary}
                      onViewPinOnMap={onViewPinOnMap}
                      onOpenCreatePin={onOpenCreatePin}
                      onRetryLoad={onRetryPinsLoad}
                    />
                  ) : (
                    <AnalyticsScreen
                      analytics={analyticsData}
                      allSessions={sessions}
                      timeRange={analyticsTimeRange}
                      selectedSessionFilterId={analyticsSessionFilterId}
                      nowMs={sessionsNowMs}
                      onChangeTimeRange={onChangeAnalyticsTimeRange}
                      onChangeSessionFilterId={onChangeAnalyticsSessionFilterId}
                      onOpenAreaCovered={() =>
                        onOpenAnalyticsSecondary('area-covered')
                      }
                      onOpenPins={() => onOpenAnalyticsSecondary('pins')}
                      onOpenSessionAnalytics={onOpenSessionAnalytics}
                    />
                  )}
                  <Divider />
                </motion.div>
              ) : null}

              {isSession ? (
                <motion.div
                  key="session-screen"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                  className="flex min-h-0 flex-1 flex-col"
                >
                  <SessionScreen
                    sessions={sessions}
                    isLoaded={sessionsLoaded}
                    storageError={sessionsError}
                    nowMs={sessionsNowMs}
                    activeCount={activeSessionCount}
                    recordingCount={recordingSessionCount}
                    pausedCount={pausedSessionCount}
                    draftCount={draftSessionCount}
                    interruptedCount={interruptedSessionCount}
                    totalSampleCount={totalGpsSampleCount}
                    totalNetworkCount={totalNetworkCount}
                    recordingStatusBySession={recordingStatusBySession}
                    sampleCountBySession={sampleCountBySession}
                    distanceBySession={distanceBySession}
                    onSelectSession={onSelectSession}
                    onOpenNewSession={onOpenNewSession}
                    onRetryLoad={onRetrySessionsLoad}
                    onDismissStorageError={onDismissSessionsError}
                  />
                  <Divider />
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          <BottomNavigation
            activeDestination={activeDestination}
            onSelectDestination={onSelectDestination}
          />
        </FloatingSurface>
      </div>
    </>
  );
}
