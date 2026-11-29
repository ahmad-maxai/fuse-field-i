import { CircleUserRound, Moon, SlidersHorizontal, Sun } from 'lucide-react';
import type { UiTheme } from '../../theme/tokens';
import type { OverlayOriginRect } from '../../types/navigation';
import { FloatingSurface, IconButton } from '../ui';

export interface MapTopControlsProps {
  theme: UiTheme;
  onToggleTheme: () => void;
  onOpenSettings: (origin: OverlayOriginRect) => void;
  onOpenProfile: (origin: OverlayOriginRect) => void;
}

function toOriginRect(element: HTMLElement): OverlayOriginRect {
  const rect = element.getBoundingClientRect();
  return {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
  };
}

export function MapTopControls({
  theme,
  onToggleTheme,
  onOpenSettings,
  onOpenProfile,
}: MapTopControlsProps) {
  const isLight = theme === 'light';

  return (
    <>
      {/* Top-left vertical rounded floating container */}
      <div className="fixed z-20 safe-top-offset safe-left-offset">
        <FloatingSurface
          rounded="pill"
          className="flex flex-col items-center gap-0.5 bg-[var(--clipmax-bg-floating-dock)] p-1"
        >
          <IconButton
            surface="transparent"
            label="Settings"
            onClick={(event) => onOpenSettings(toOriginRect(event.currentTarget))}
          >
            <SlidersHorizontal className="h-[19px] w-[19px]" strokeWidth={1.9} />
          </IconButton>
          <IconButton
            surface="transparent"
            label={isLight ? 'Switch to dark theme' : 'Switch to light theme'}
            aria-pressed={isLight}
            onClick={onToggleTheme}
          >
            {isLight ? (
              <Moon className="h-[19px] w-[19px]" strokeWidth={1.9} />
            ) : (
              <Sun className="h-[19px] w-[19px]" strokeWidth={1.9} />
            )}
          </IconButton>
        </FloatingSurface>
      </div>

      {/* Top-right circular Profile button */}
      <div className="fixed z-20 safe-top-offset safe-right-offset">
        <IconButton
          surface="floating"
          size="lg"
          label="Open Profile"
          onClick={(event) => onOpenProfile(toOriginRect(event.currentTarget))}
          className="bg-[var(--clipmax-bg-floating-dock)]"
        >
          <CircleUserRound
            className="h-8 w-8 text-[var(--clipmax-fg-primary)]"
            strokeWidth={1.5}
          />
        </IconButton>
      </div>
    </>
  );
}
