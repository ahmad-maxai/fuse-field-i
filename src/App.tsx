import { useEffect, useState } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import type { OverlayOriginRect, PrimaryDestination } from './types/navigation';
import {
  applyUiThemeToDocument,
  readStoredUiTheme,
  UI_THEME_STORAGE_KEY,
  type UiTheme,
} from './theme/tokens';
import { MapCanvas, MapTopControls } from './components/map';
import { DestinationShellPanel } from './components/shell/DestinationShellPanel';
import { SettingsOverlay } from './components/settings';
import { ProfileOverlay } from './components/profile';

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
  const [theme, setTheme] = useState<UiTheme>(() => {
    const initial = readStoredUiTheme();
    applyUiThemeToDocument(initial);
    return initial;
  });

  useEffect(() => {
    applyUiThemeToDocument(theme);
    try {
      window.localStorage.setItem(UI_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures in restricted preview contexts
    }
  }, [theme]);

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
        <MapCanvas />

        {!controlsHidden ? (
          <>
            <MapTopControls
              theme={theme}
              onToggleTheme={handleToggleTheme}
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
