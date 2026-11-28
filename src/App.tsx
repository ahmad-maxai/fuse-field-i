import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import type { OverlayOriginRect, PrimaryDestination } from './types/navigation';
import { MapCanvas, MapTopControls } from './components/map';
import { DestinationShellPanel } from './components/shell/DestinationShellPanel';
import { SettingsOverlay } from './components/settings';
import { ProfileOverlay } from './components/profile';

const THEME_STORAGE_KEY = 'fuse-field-i:canvas-dim';

type ActiveOverlay = 'settings' | 'profile' | null;

export default function App() {
  const [activeDestination, setActiveDestination] =
    useState<PrimaryDestination>('map');
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>(null);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [settingsOrigin, setSettingsOrigin] =
    useState<OverlayOriginRect | null>(null);
  const [profileOrigin, setProfileOrigin] =
    useState<OverlayOriginRect | null>(null);
  const [dimmedCanvas, setDimmedCanvas] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(THEME_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, String(dimmedCanvas));
    } catch {
      // Ignore storage failures in restricted preview contexts
    }
  }, [dimmedCanvas]);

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
      <main className="relative h-[100dvh] w-full overflow-hidden bg-[#202124] text-[#E8EAED]">
        <MapCanvas dimmed={dimmedCanvas} />

        {!controlsHidden ? (
          <>
            <MapTopControls
              dimmedCanvas={dimmedCanvas}
              onToggleBrightness={() => setDimmedCanvas((prev) => !prev)}
              onOpenSettings={handleOpenSettings}
              onOpenProfile={handleOpenProfile}
            />

            <DestinationShellPanel
              activeDestination={activeDestination}
              onSelectDestination={setActiveDestination}
            />
          </>
        ) : null}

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
