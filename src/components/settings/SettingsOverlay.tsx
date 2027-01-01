import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  SETTINGS_PINNED_FOOTER_CATEGORY,
  SETTINGS_SCROLLABLE_CATEGORIES,
  type SettingsCategoryId,
  type SettingsCategoryItem,
} from '../../data/settingsCategories';
import { useOriginOverlayTransition } from '../../hooks/useOriginOverlayTransition';
import type { OverlayOriginRect } from '../../types/navigation';
import {
  AboutSettingsScreen,
  DevicesSettingsScreen,
  GpsSettingsScreen,
  MapSettingsScreen,
  NetworkSettingsScreen,
  SecuritySettingsScreen,
  SessionSettingsScreen,
  StorageSettingsScreen,
  SyncSettingsScreen,
  type DevicesSettingsScreenProps,
  type GpsSettingsScreenProps,
  type MapSettingsScreenProps,
  type NetworkSettingsScreenProps,
  type SessionSettingsScreenProps,
  type StorageSettingsScreenProps,
  type SyncSettingsScreenProps,
} from './screens';
import { SettingsDetailShell } from './shared';
import { SettingsFooter } from './SettingsFooter';
import { SettingsHeader } from './SettingsHeader';
import { SettingsMenu } from './SettingsMenu';

export interface SettingsOverlayProps {
  originRect: OverlayOriginRect | null;
  onClose: () => void;
  mapSettings: MapSettingsScreenProps;
  networkSettings: NetworkSettingsScreenProps;
  gpsSettings: GpsSettingsScreenProps;
  sessionSettings: SessionSettingsScreenProps;
  storageSettings: StorageSettingsScreenProps;
  syncSettings: SyncSettingsScreenProps;
  devicesSettings: DevicesSettingsScreenProps;
}

const ALL_SETTINGS_CATEGORIES: readonly SettingsCategoryItem[] = [
  ...SETTINGS_SCROLLABLE_CATEGORIES,
  SETTINGS_PINNED_FOOTER_CATEGORY,
];

function getDefaultSettingsOrigin(): OverlayOriginRect {
  return { top: 16, left: 16, width: 44, height: 44 };
}

function renderCategoryScreen(
  categoryId: SettingsCategoryId,
  props: {
    mapSettings: MapSettingsScreenProps;
    networkSettings: NetworkSettingsScreenProps;
    gpsSettings: GpsSettingsScreenProps;
    sessionSettings: SessionSettingsScreenProps;
    storageSettings: StorageSettingsScreenProps;
    syncSettings: SyncSettingsScreenProps;
    devicesSettings: DevicesSettingsScreenProps;
  },
) {
  switch (categoryId) {
    case 'security-authentication':
      return <SecuritySettingsScreen />;
    case 'session-management':
      return <SessionSettingsScreen {...props.sessionSettings} />;
    case 'gps-location':
      return <GpsSettingsScreen {...props.gpsSettings} />;
    case 'network-monitoring':
      return <NetworkSettingsScreen {...props.networkSettings} />;
    case 'synchronization':
      return <SyncSettingsScreen {...props.syncSettings} />;
    case 'data-storage':
      return <StorageSettingsScreen {...props.storageSettings} />;
    case 'map-visualization':
      return <MapSettingsScreen {...props.mapSettings} />;
    case 'connected-devices':
      return <DevicesSettingsScreen {...props.devicesSettings} />;
    case 'about':
      return <AboutSettingsScreen />;
  }
}

export function SettingsOverlay({
  originRect,
  onClose,
  mapSettings,
  networkSettings,
  gpsSettings,
  sessionSettings,
  storageSettings,
  syncSettings,
  devicesSettings,
}: SettingsOverlayProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const [activeCategoryId, setActiveCategoryId] =
    useState<SettingsCategoryId | null>(null);

  const { targetRect, flipFromOrigin, shouldReduceMotion } =
    useOriginOverlayTransition(slotRef, originRect, getDefaultSettingsOrigin);

  const activeCategory = activeCategoryId
    ? (ALL_SETTINGS_CATEGORIES.find((item) => item.id === activeCategoryId) ??
      null)
    : null;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (activeCategoryId !== null) {
          setActiveCategoryId(null);
        } else {
          onClose();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeCategoryId, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={activeCategory ? `Settings — ${activeCategory.label}` : 'Settings'}
      className="fixed inset-0 z-40 flex flex-col items-center justify-start pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+16px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)]"
    >
      {/* Responsive target geometry slot (measured before paint) */}
      <div
        ref={slotRef}
        aria-hidden="true"
        className="pointer-events-none invisible h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-32px)] w-full max-w-[440px]"
      />

      {targetRect && flipFromOrigin ? (
        <motion.div
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            transformOrigin: 'center center',
            willChange: 'transform, opacity',
          }}
          initial={
            shouldReduceMotion
              ? { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 0 }
              : {
                  x: flipFromOrigin.x,
                  y: flipFromOrigin.y,
                  scaleX: flipFromOrigin.scaleX,
                  scaleY: flipFromOrigin.scaleY,
                  opacity: 0.9,
                }
          }
          animate={{
            x: 0,
            y: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            transition: shouldReduceMotion
              ? { duration: 0.14, ease: 'easeOut' }
              : { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
          }}
          exit={
            shouldReduceMotion
              ? {
                  opacity: 0,
                  transition: { duration: 0.12, ease: 'easeIn' },
                }
              : {
                  x: flipFromOrigin.x,
                  y: flipFromOrigin.y,
                  scaleX: flipFromOrigin.scaleX,
                  scaleY: flipFromOrigin.scaleY,
                  opacity: [1, 1, 0],
                  transition: {
                    duration: 0.21,
                    ease: [0.32, 0, 0.2, 1],
                    opacity: {
                      duration: 0.21,
                      times: [0, 0.72, 1],
                      ease: 'linear',
                    },
                  },
                }
          }
          className="squircle-panel fixed flex flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
        >
          <motion.div
            style={{ willChange: 'opacity' }}
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: shouldReduceMotion
                ? { duration: 0.12 }
                : { duration: 0.14, delay: 0.06, ease: 'easeOut' },
            }}
            exit={{
              opacity: 0,
              transition: {
                duration: shouldReduceMotion ? 0.1 : 0.08,
                ease: 'easeIn',
              },
            }}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
          >
            <AnimatePresence initial={false} mode="wait">
              {activeCategory ? (
                <motion.div
                  key={`category-${activeCategory.id}`}
                  style={{ willChange: 'transform, opacity' }}
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: 16 }
                  }
                  animate={{
                    opacity: 1,
                    x: 0,
                    transition: shouldReduceMotion
                      ? { duration: 0.12 }
                      : { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
                  }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0, transition: { duration: 0.1 } }
                      : {
                          opacity: 0,
                          x: 12,
                          transition: { duration: 0.12, ease: 'easeIn' },
                        }
                  }
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                  <SettingsDetailShell
                    category={activeCategory}
                    onBack={() => setActiveCategoryId(null)}
                  >
                    {renderCategoryScreen(activeCategory.id, {
                      mapSettings,
                      networkSettings,
                      gpsSettings,
                      sessionSettings,
                      storageSettings,
                      syncSettings,
                      devicesSettings,
                    })}
                  </SettingsDetailShell>
                </motion.div>
              ) : (
                <motion.div
                  key="settings-main-list"
                  style={{ willChange: 'transform, opacity' }}
                  initial={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, x: -12 }
                  }
                  animate={{
                    opacity: 1,
                    x: 0,
                    transition: shouldReduceMotion
                      ? { duration: 0.12 }
                      : { duration: 0.16, ease: [0.22, 1, 0.36, 1] },
                  }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0, transition: { duration: 0.1 } }
                      : {
                          opacity: 0,
                          x: -10,
                          transition: { duration: 0.11, ease: 'easeIn' },
                        }
                  }
                  className="flex min-h-0 flex-1 flex-col overflow-hidden"
                >
                  <SettingsHeader onClose={onClose} />
                  <SettingsMenu
                    items={SETTINGS_SCROLLABLE_CATEGORIES}
                    onSelectCategory={setActiveCategoryId}
                  />
                  <SettingsFooter
                    item={SETTINGS_PINNED_FOOTER_CATEGORY}
                    onSelect={setActiveCategoryId}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      ) : null}
    </div>
  );
}
