import { MAP_STYLE_OPTIONS, type MapStyleId } from '../../data/mapVisualConfig';

export interface MapStyleSelectorProps {
  selectedStyle: MapStyleId;
  onSelectStyle: (style: MapStyleId) => void;
}

function StyleThumbnailGraphic({ styleId }: { styleId: MapStyleId }) {
  if (styleId === 'satellite') {
    return (
      <svg viewBox="0 0 36 26" className="h-full w-full" aria-hidden="true">
        <rect width="36" height="26" fill="#7D9668" />
        <path d="M0 17 C10 13, 18 22, 36 14 L36 26 L0 26 Z" fill="#B7A98E" />
        <path d="M0 9 L36 20" stroke="#DDD6C3" strokeWidth="2.2" />
        <path d="M21 0 L13 26" stroke="#D3CCB8" strokeWidth="1.8" />
        <rect x="4" y="4" width="9" height="6" rx="1" fill="#678154" />
      </svg>
    );
  }

  if (styleId === 'heat') {
    return (
      <svg viewBox="0 0 36 26" className="h-full w-full" aria-hidden="true">
        <rect width="36" height="26" fill="#B9B8B0" />
        <path d="M0 12 L36 6" stroke="#DCDAD2" strokeWidth="2.6" />
        <path d="M12 0 L24 26" stroke="#DCDAD2" strokeWidth="2.4" />
        <path d="M0 22 L36 17" stroke="#A3A29A" strokeWidth="1.6" />
        <rect x="17" y="10" width="8" height="6" rx="1" fill="#9A9990" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 36 26" className="h-full w-full" aria-hidden="true">
      <rect width="36" height="26" fill="#CADAD3" />
      <path d="M0 7 L36 19" stroke="#78A899" strokeWidth="1.7" />
      <path d="M0 19 L36 7" stroke="#78A899" strokeWidth="1.7" />
      <path d="M18 0 L18 26" stroke="#629384" strokeWidth="1.8" />
      <path d="M0 13 L36 13" stroke="#8EB7AA" strokeWidth="1.2" />
    </svg>
  );
}

export function MapStyleSelector({
  selectedStyle,
  onSelectStyle,
}: MapStyleSelectorProps) {
  return (
    <div className="flex shrink-0 flex-col gap-1">
      <span className="text-[11px] font-medium leading-none whitespace-nowrap text-[var(--clipmax-fg-muted)]">
        Map Styles
      </span>
      <div
        role="group"
        aria-label="Map Styles"
        className="flex items-center gap-1.5"
      >
        {MAP_STYLE_OPTIONS.map((option) => {
          const isSelected = option.id === selectedStyle;
          return (
            <button
              key={option.id}
              type="button"
              aria-label={option.label}
              aria-pressed={isSelected}
              onClick={() => onSelectStyle(option.id)}
              className={`relative h-[24px] w-[32px] overflow-hidden rounded-[6px] transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] min-[412px]:h-[26px] min-[412px]:w-[36px] ${
                isSelected
                  ? 'border border-[var(--clipmax-bg-main)] ring-2 ring-[var(--clipmax-fg-primary)]'
                  : 'border border-[var(--clipmax-border-subtle)] opacity-85 hover:opacity-100'
              }`}
            >
              <StyleThumbnailGraphic styleId={option.id} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
