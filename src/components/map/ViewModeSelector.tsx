import type { MapViewMode } from '../../data/mapVisualConfig';

export interface ViewModeSelectorProps {
  viewMode: MapViewMode;
  onChangeViewMode: (mode: MapViewMode) => void;
}

const VIEW_MODES: readonly { value: MapViewMode; label: string }[] = [
  { value: '2d', label: '2D' },
  { value: '3d', label: '3D' },
] as const;

export function ViewModeSelector({
  viewMode,
  onChangeViewMode,
}: ViewModeSelectorProps) {
  return (
    <div className="flex flex-col gap-1 shrink-0">
      <span className="text-[11px] font-medium leading-none text-[rgba(232,234,237,0.84)] whitespace-nowrap">
        View
      </span>
      <div
        role="group"
        aria-label="View mode"
        className="inline-flex h-[32px] items-center rounded-full border border-[rgba(255,255,255,0.12)] bg-[#202124] p-0.5"
      >
        {VIEW_MODES.map((mode) => {
          const isSelected = viewMode === mode.value;
          return (
            <button
              key={mode.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChangeViewMode(mode.value)}
              className={`min-h-[26px] rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
                isSelected
                  ? 'bg-[#3C4043] text-[#E8EAED]'
                  : 'bg-transparent text-[rgba(232,234,237,0.72)] hover:text-[#E8EAED]'
              }`}
            >
              {mode.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
