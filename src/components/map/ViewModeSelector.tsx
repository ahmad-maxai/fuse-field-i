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
    <div className="flex shrink-0 flex-col gap-1">
      <span className="text-[11px] font-medium leading-none whitespace-nowrap text-[var(--clipmax-fg-muted)]">
        View
      </span>
      <div
        role="group"
        aria-label="View mode"
        className="inline-flex h-[34px] items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-0.5"
      >
        {VIEW_MODES.map((mode) => {
          const isSelected = viewMode === mode.value;
          return (
            <button
              key={mode.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onChangeViewMode(mode.value)}
              className={`min-h-[28px] rounded-full px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                isSelected
                  ? 'bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]'
                  : 'bg-transparent text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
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
