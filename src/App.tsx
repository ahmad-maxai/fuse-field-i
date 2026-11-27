import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import type { PrimaryDestination } from './types/navigation';
import { MapCanvas, MapTopControls } from './components/map';
import { DestinationShellPanel } from './components/shell/DestinationShellPanel';
import { SettingsOverlay } from './components/settings';
import { ProfileOverlay } from './components/profile';

const THEME_STORAGE_KEY = 'fuse-field-i:canvas-dim';

export default function App() {
  const [activeDestination, setActiveDestination] =
    useState<PrimaryDestination>('map');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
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

  const modalActive = settingsOpen || profileOpen;

  return (
    <MotionConfig reducedMotion="user">
      <main className="relative h-[100dvh] w-full overflow-hidden bg-[#202124] text-[#E8EAED]">
        <MapCanvas dimmed={dimmedCanvas} />

        {!modalActive ? (
          <>
            <MapTopControls
              dimmedCanvas={dimmedCanvas}
              onToggleBrightness={() => setDimmedCanvas((prev) => !prev)}
              onOpenSettings={() => {
                setProfileOpen(false);
                setSettingsOpen(true);
              }}
              onOpenProfile={() => {
                setSettingsOpen(false);
                setProfileOpen(true);
              }}
            />

            <DestinationShellPanel
              activeDestination={activeDestination}
              onSelectDestination={setActiveDestination}
            />
          </>
        ) : null}

        <AnimatePresence>
          {settingsOpen ? (
            <SettingsOverlay onClose={() => setSettingsOpen(false)} />
          ) : null}
          {profileOpen ? (
            <ProfileOverlay onClose={() => setProfileOpen(false)} />
          ) : null}
        </AnimatePresence>
      </main>
    </MotionConfig>
  );
}
