import { useEffect, useState } from 'react';
import { ChevronDown, Eye, EyeOff, Layers } from 'lucide-react';
import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  type ExplodedLayerId,
} from '../../data/mapVisualConfig';
import { FloatingScrollViewport } from '../ui';

export interface ExplodedLayersDrawerProps {
  layerVisibility: Record<ExplodedLayerId, boolean>;
  onToggleLayer: (layerId: ExplodedLayerId) => void;
  focusedLayerId: ExplodedLayerId | null;
  onFocusLayer: (layerId: ExplodedLayerId | null) => void;
  defaultExpanded?: boolean;
  layerSublabels?: Partial<Record<ExplodedLayerId, string>>;
}

export function ExplodedLayersDrawer({
  layerVisibility,
  onToggleLayer,
  focusedLayerId,
  onFocusLayer,
  defaultExpanded,
  layerSublabels,
}: ExplodedLayersDrawerProps) {
  const [expanded, setExpanded] = useState(() =>
    defaultExpanded !== undefined
      ? defaultExpanded
      : typeof window !== 'undefined'
        ? window.innerHeight >= 600
        : true,
  );

  useEffect(() => {
    const handleResize = () => {
      if (window.innerHeight < 600) {
        setExpanded(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const activeCount = APPROVED_EXPLODED_LAYER_DEFINITIONS.filter(
    (layer) => layerVisibility[layer.id],
  ).length;

  return (
    <section
      aria-label="Exploded Mode layers"
      className="squircle-card pointer-events-auto mb-2 w-full max-w-[480px] overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-floating)]"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <Layers
            className="h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h2 className="truncate text-[12.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
              Exploded Mode Layers
            </h2>
            <p className="truncate text-[10.5px] leading-tight text-[var(--clipmax-fg-muted)]">
              WGS84 aligned · {activeCount}/5 visible
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse layer controls' : 'Expand layer controls'}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <span>{expanded ? 'Hide' : 'Layers'}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-150 ${
              expanded ? 'rotate-180' : 'rotate-0'
            }`}
            strokeWidth={2}
            aria-hidden="true"
          />
        </button>
      </div>

      {expanded ? (
        <FloatingScrollViewport
          fadeSurface="sheet"
          className="max-h-[min(188px,24dvh)] border-t border-[var(--clipmax-border-subtle)]"
        >
          <div className="divide-y divide-[var(--clipmax-border-subtle)]">
          {APPROVED_EXPLODED_LAYER_DEFINITIONS.map((layer) => {
            const visible = layerVisibility[layer.id];
            const focused = focusedLayerId === layer.id;

            return (
              <div
                key={layer.id}
                className={`flex items-center justify-between gap-2 px-3.5 py-2 transition-colors ${
                  focused
                    ? 'bg-[var(--clipmax-surface-primary)]'
                    : 'bg-transparent hover:bg-[var(--clipmax-surface-primary-soft)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onFocusLayer(focused ? null : layer.id)}
                  className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-tabular text-[11px] text-[var(--clipmax-fg-muted)]">
                      {layer.order}.
                    </span>
                    <span className="truncate text-[12.5px] font-medium text-[var(--clipmax-fg-primary)]">
                      {layer.label}
                    </span>
                  </div>
                  <p className="truncate pl-4 text-[10.5px] text-[var(--clipmax-fg-muted)]">
                    {layerSublabels?.[layer.id] ?? layer.emptyState}
                  </p>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={visible}
                  aria-label={`Toggle ${layer.label} visibility`}
                  onClick={() => onToggleLayer(layer.id)}
                  className={`inline-flex min-h-[34px] min-w-[34px] shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                    visible
                      ? 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
                      : 'border-[var(--clipmax-border-subtle)] bg-transparent text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-primary-hover)]'
                  }`}
                >
                  {visible ? (
                    <Eye className="h-3.5 w-3.5" strokeWidth={1.9} />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" strokeWidth={1.9} />
                  )}
                </button>
              </div>
            );
          })}
          </div>
        </FloatingScrollViewport>
      ) : null}
    </section>
  );
}
