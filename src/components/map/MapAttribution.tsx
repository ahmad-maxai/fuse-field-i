import { useState } from 'react';
import { Info } from 'lucide-react';
import type { MapCameraState } from '../../data/mapVisualConfig';
import type { DeviceLocationFix } from '../../services/locationService';
import type { AttributionEntry } from '../../services/mapProvider';

export interface MapAttributionProps {
  camera: MapCameraState;
  attributionItems: readonly AttributionEntry[];
  deviceLocation?: DeviceLocationFix | null;
}

export function MapAttribution({
  camera,
  attributionItems,
  deviceLocation = null,
}: MapAttributionProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="pointer-events-auto relative mb-1.5 flex w-full max-w-[480px] items-center justify-between gap-2 px-1">
      {/* Camera geographic coordinate & zoom readout (+ real GPS accuracy when live fix exists) */}
      <div className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-2.5 py-1 text-[10px] text-[var(--clipmax-fg-muted)] shadow-[var(--clipmax-shadow-control)] backdrop-blur-sm">
        <span className="font-mono-tabular truncate">
          {camera.center[1].toFixed(4)}, {camera.center[0].toFixed(4)}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tabular shrink-0">
          z{camera.zoom.toFixed(1)}
        </span>
        {deviceLocation && deviceLocation.accuracyMeters !== null ? (
          <>
            <span aria-hidden="true">·</span>
            <span
              data-testid="map-gps-accuracy"
              title="Live GPS horizontal accuracy"
              className="font-mono-tabular shrink-0 text-[var(--clipmax-fg-primary)]"
            >
              ±{Math.round(deviceLocation.accuracyMeters)}m
            </span>
          </>
        ) : null}
      </div>

      {/* Unobtrusive attribution control */}
      <div className="relative shrink-0">
        <button
          type="button"
          aria-expanded={open}
          aria-label="Map attribution and sources"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex min-h-[26px] items-center gap-1 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-2.5 py-1 text-[10px] font-medium whitespace-nowrap text-[var(--clipmax-fg-muted)] shadow-[var(--clipmax-shadow-control)] backdrop-blur-sm transition-colors hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <Info className="h-3 w-3 shrink-0" strokeWidth={1.9} aria-hidden="true" />
          <span>Map data</span>
        </button>

        {open ? (
          <div
            role="region"
            aria-label="Map attribution details"
            className="squircle-card absolute right-0 bottom-full z-40 mb-1.5 w-[240px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] p-2.5 text-[11px] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
          >
            <p className="mb-1.5 text-[10.5px] font-semibold text-[var(--clipmax-fg-muted)]">
              Attribution & Tile Sources
            </p>
            <ul className="flex flex-col gap-1">
              {attributionItems.map((item) => (
                <li key={item.label}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block truncate text-[11px] text-[var(--clipmax-fg-primary)] underline-offset-2 hover:underline"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
