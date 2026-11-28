import type { OverlayOriginRect } from '../../types/navigation';
import { CircleUserRound, SlidersHorizontal, Sun } from 'lucide-react';
import { FloatingSurface, IconButton } from '../ui';

export interface MapTopControlsProps {
  dimmedCanvas: boolean;
  onToggleBrightness: () => void;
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
  dimmedCanvas,
  onToggleBrightness,
  onOpenSettings,
  onOpenProfile,
}: MapTopControlsProps) {
  return (
    <>
      {/* Top-left vertical rounded floating container */}
      <div className="fixed z-20 safe-top-offset safe-left-offset">
        <FloatingSurface
          rounded="pill"
          className="flex flex-col items-center gap-0.5 p-1 bg-[#303134]/95"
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
            label="Toggle map brightness"
            aria-pressed={dimmedCanvas}
            onClick={onToggleBrightness}
            className={dimmedCanvas ? 'bg-[#3C4043]' : ''}
          >
            <Sun className="h-[19px] w-[19px]" strokeWidth={1.9} />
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
          className="bg-[#303134]/95"
        >
          <CircleUserRound className="h-8 w-8 text-[#E8EAED]" strokeWidth={1.5} />
        </IconButton>
      </div>
    </>
  );
}
