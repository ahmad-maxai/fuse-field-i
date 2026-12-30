import {
  CircleUserRound,
  Loader2,
  LocateFixed,
  LocateOff,
  MapPinPlus,
  Moon,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { LocationServiceStatus } from '../../services/locationService';
import type { UiTheme } from '../../theme/tokens';
import type { OverlayOriginRect } from '../../types/navigation';
import { FloatingSurface, IconButton } from '../ui';

export interface MapTopControlsProps {
  theme: UiTheme;
  onToggleTheme: () => void;
  onOpenSettings: (origin: OverlayOriginRect) => void;
  onOpenProfile: (origin: OverlayOriginRect) => void;
  locationStatus?: LocationServiceStatus;
  hasLocationFix?: boolean;
  onRecenter?: () => void;
  onAddPin?: () => void;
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
  locationStatus = 'idle',
  hasLocationFix = false,
  onRecenter,
  onAddPin,
}: MapTopControlsProps) {
  const isLight = theme === 'light';
  const isLocating =
    locationStatus === 'acquiring' || locationStatus === 'checking-permission';
  const isLocationUnavailable =
    locationStatus === 'permission-denied' ||
    locationStatus === 'permission-permanently-denied' ||
    locationStatus === 'services-disabled' ||
    locationStatus === 'error';

  const locateLabel = isLocating
    ? 'Acquiring current location'
    : isLocationUnavailable
      ? 'Retry device location'
      : hasLocationFix
        ? 'Recenter map on your location'
        : 'Locate my device';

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

      {/* Top-right circular Profile button + compact Recenter/Locate button */}
      <div className="fixed z-20 flex flex-col items-center gap-2 safe-top-offset safe-right-offset">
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

        {onRecenter ? (
          <IconButton
            surface="floating"
            size="md"
            label={locateLabel}
            aria-busy={isLocating}
            data-testid="map-recenter-btn"
            onClick={onRecenter}
            className="bg-[var(--clipmax-bg-floating-dock)] text-[var(--clipmax-fg-primary)]"
          >
            {isLocating ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" strokeWidth={1.9} />
            ) : isLocationUnavailable ? (
              <LocateOff
                className="h-[18px] w-[18px] text-[var(--clipmax-fg-muted)]"
                strokeWidth={1.9}
              />
            ) : (
              <LocateFixed
                className={`h-[18px] w-[18px] ${
                  hasLocationFix
                    ? 'text-[var(--clipmax-fg-primary)]'
                    : 'text-[var(--clipmax-fg-muted)]'
                }`}
                strokeWidth={1.9}
              />
            )}
          </IconButton>
        ) : null}

        {onAddPin ? (
          <IconButton
            surface="floating"
            size="md"
            label="Add waypoint or observation"
            data-testid="map-add-pin-btn"
            onClick={onAddPin}
            className="bg-[var(--clipmax-bg-floating-dock)] text-[var(--clipmax-fg-primary)]"
          >
            <MapPinPlus className="h-[18px] w-[18px]" strokeWidth={1.9} />
          </IconButton>
        ) : null}
      </div>
    </>
  );
}
