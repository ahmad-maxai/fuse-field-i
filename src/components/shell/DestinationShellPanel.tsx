import { AnimatePresence, motion } from 'motion/react';
import type {
  ExplodedLayerId,
  MapCameraState,
  MapStyleId,
  MapViewMode,
} from '../../data/mapVisualConfig';
import type { SessionRecord } from '../../data/sessionVisualFixtures';
import type { AttributionEntry } from '../../services/mapProvider';
import type { PrimaryDestination } from '../../types/navigation';
import { Divider, FloatingSurface } from '../ui';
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
  onSelectSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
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
  onSelectSession,
  onOpenNewSession,
}: DestinationShellPanelProps) {
  const isSession = activeDestination === 'session';

  return (
    <>
      {/* Analytics destination: Phase 5 specification placeholder */}
      <AnimatePresence mode="wait">
        {activeDestination === 'analytics' ? (
          <motion.div
            key="analytics-shell"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-0 bottom-[104px] z-20 flex justify-center px-2 min-[412px]:px-3 pointer-events-none"
          >
            <FloatingSurface
              rounded="panel"
              className="pointer-events-auto w-full max-w-[480px] p-5"
            >
              <p className="text-xs font-medium text-[var(--clipmax-fg-muted)]">
                Analytics
              </p>
              <h2 className="mt-1 text-base font-semibold text-[var(--clipmax-fg-primary)]">
                Awaiting Phase 5 Specification
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--clipmax-fg-muted)]">
                Detailed metrics, charts, and workflows are intentionally withheld until owner approval in Phase 5.
              </p>
            </FloatingSurface>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Bottom floating dock: attribution + exploded layer drawer + map controls/session + locked BottomNavigation */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-2 min-[412px]:px-3 safe-bottom-padding pointer-events-none">
        {activeDestination === 'map' ? (
          <>
            <MapAttribution
              camera={camera}
              attributionItems={attributionItems}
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
          className={`pointer-events-auto flex w-full max-w-[480px] flex-col bg-[var(--clipmax-bg-floating-dock)] ${
            isSession
              ? 'h-[min(70dvh,640px)] max-h-[calc(100dvh-max(144px,26dvh))] overflow-hidden'
              : 'overflow-visible'
          }`}
        >
          <AnimatePresence initial={false} mode="wait">
            {activeDestination === 'map' ? (
              <motion.div
                key="map-controls-sheet"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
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

            {isSession ? (
              <motion.div
                key="session-screen"
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 14 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex min-h-0 flex-1 flex-col"
              >
                <SessionScreen
                  sessions={sessions}
                  onSelectSession={onSelectSession}
                  onOpenNewSession={onOpenNewSession}
                />
                <Divider />
              </motion.div>
            ) : null}
          </AnimatePresence>

          <BottomNavigation
            activeDestination={activeDestination}
            onSelectDestination={onSelectDestination}
          />
        </FloatingSurface>
      </div>
    </>
  );
}
