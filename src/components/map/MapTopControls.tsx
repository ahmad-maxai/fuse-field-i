import { CircleUserRound, SlidersHorizontal, Sun } from 'lucide-react';
import { FloatingSurface, IconButton } from '../ui';

export interface MapTopControlsProps {
  dimmedCanvas: boolean;
  onToggleBrightness: () => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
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
            onClick={onOpenSettings}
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
          onClick={onOpenProfile}
          className="bg-[#303134]/95"
        >
          <CircleUserRound className="h-8 w-8 text-[#E8EAED]" strokeWidth={1.5} />
        </IconButton>
      </div>
    </>
  );
}
