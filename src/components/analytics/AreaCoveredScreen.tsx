import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Box, Clock, Globe, Layers, MapPin } from 'lucide-react';
import {
  AREA_COVERED_PINS,
  AREA_COVERED_SUMMARY,
} from '../../data/analyticsVisualFixtures';

export interface AreaCoveredScreenProps {
  onBack: () => void;
}

/**
 * Area Covered secondary screen opened from Analytics -> Geographic Intelligence -> Area Covered.
 * Refined as a floating secondary panel matching Settings and Profile conventions:
 * - Centered floating panel with balanced safe margins, max-width ~440px, rounded corners.
 * - Map region (~70%) meeting Coverage Summary (~30%).
 * - Summary divided into 82% information area (Routes, Areas Visited, Last Activity, Selected Area)
 * - and 18% utility-control column (3 stacked 44dp circular controls: Map Appearance, Layers, View/3D).
 */
export function AreaCoveredScreen({ onBack }: AreaCoveredScreenProps) {
  const shouldReduceMotion = useReducedMotion();
  const [selectedPinNumber, setSelectedPinNumber] = useState<number | null>(
    null,
  );
  const [monochromeMap, setMonochromeMap] = useState(false);
  const [layersVisible, setLayersVisible] = useState(true);
  const [tiltedView, setTiltedView] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onBack();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onBack]);

  const selectedPin =
    selectedPinNumber !== null
      ? (AREA_COVERED_PINS.find((pin) => pin.number === selectedPinNumber) ??
        null)
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Area Covered"
      className="fixed inset-0 z-40 flex flex-col items-center justify-start pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+16px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] bg-black/45 backdrop-blur-[2px]"
    >
      <motion.section
        data-area-covered-panel
        initial={
          shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.985 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1, transition: { duration: 0.14 } }
            : {
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] },
              }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0, transition: { duration: 0.12 } }
            : { opacity: 0, y: 8, scale: 0.985, transition: { duration: 0.14 } }
        }
        className="squircle-panel flex h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-32px)] w-full max-w-[440px] flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        {/* Top ~70% region: full-bleed geographic satellite map + transparent overlaid header */}
        <div
          data-area-covered-map-region
          className="relative h-[70%] min-h-0 w-full shrink-0 overflow-hidden bg-[#202124]"
        >
          {/* Full-bleed dark satellite imagery */}
          <div
            className="absolute inset-0 transition-transform duration-300 ease-out"
            style={
              tiltedView
                ? {
                    transform: 'perspective(900px) rotateX(18deg) scale(1.1)',
                    transformOrigin: '50% 65%',
                  }
                : undefined
            }
          >
            <img
              src="/assets/map/satellite-base.jpg"
              alt="Satellite geographic coverage map"
              referrerPolicy="no-referrer"
              className={`h-full w-full object-cover transition-all duration-300 ${
                monochromeMap
                  ? 'brightness-[0.52] contrast-[1.2] grayscale'
                  : 'brightness-[0.60] contrast-[1.08] saturate-[0.7]'
              }`}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[#202124]/30"
            />

            {/* Geographic coverage boundary, restrained route paths, and 5 uniquely numbered pins */}
            {layersVisible ? (
              <div className="pointer-events-none absolute inset-x-0 top-[13%] bottom-[2%] flex items-center justify-center px-3">
                <div
                  data-area-covered-overlay
                  className="relative aspect-[400/420] h-full max-h-full w-auto max-w-full"
                >
                  <svg
                    viewBox="0 0 400 420"
                    preserveAspectRatio="none"
                    className="h-full w-full overflow-visible"
                    aria-hidden="true"
                  >
                    <path
                      data-coverage-polygon
                      d="M118 46 C158 34, 212 36, 266 56 C312 72, 344 102, 326 134 C308 164, 342 184, 354 214 C366 244, 344 268, 320 292 C298 314, 316 346, 286 368 C252 392, 184 388, 134 364 C92 344, 72 302, 86 254 C96 220, 62 198, 72 162 C80 132, 62 94, 88 68 C98 58, 108 50, 118 46 Z"
                      fill="rgba(48, 53, 59, 0.52)"
                      stroke="rgba(232, 234, 237, 0.54)"
                      strokeWidth="1.75"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M84 150 C128 140, 160 154, 188 162 M214 78 C222 124, 232 154, 248 184 M164 252 C194 260, 216 278, 224 316 M258 176 C284 186, 308 182, 332 168"
                      fill="none"
                      stroke="rgba(232, 234, 237, 0.22)"
                      strokeWidth="1.25"
                      strokeLinecap="round"
                    />
                    <path
                      data-coverage-route
                      d="M134 114 C146 146, 174 156, 198 162 C214 166, 236 164, 250 182 M198 162 C176 178, 148 190, 126 196 M250 182 C248 216, 234 246, 222 272 M242 224 C264 234, 282 238, 298 242 M222 272 C202 304, 168 326, 138 338"
                      fill="none"
                      stroke="rgba(232, 234, 237, 0.52)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>

                  {AREA_COVERED_PINS.map((pin) => {
                    const isSelected = selectedPinNumber === pin.number;
                    return (
                      <button
                        key={pin.number}
                        type="button"
                        data-coverage-pin={pin.number}
                        aria-label={`Geographic pin ${pin.number}`}
                        aria-pressed={isSelected}
                        onClick={() =>
                          setSelectedPinNumber((prev) =>
                            prev === pin.number ? null : pin.number,
                          )
                        }
                        style={{
                          left: `${pin.xPct}%`,
                          top: `${pin.yPct}%`,
                        }}
                        className="pointer-events-auto absolute -translate-x-1/2 -translate-y-full p-1 transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
                      >
                        <svg
                          viewBox="0 0 32 42"
                          className="h-[34px] w-[27px] drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]"
                          aria-hidden="true"
                        >
                          <path
                            d="M16 1.5C8.27 1.5 2 7.77 2 15.5C2 25.35 13.75 37.9 15.32 39.53C15.69 39.92 16.31 39.92 16.68 39.53C18.25 37.9 30 25.35 30 15.5C30 7.77 23.73 1.5 16 1.5Z"
                            fill={isSelected ? '#5F6368' : '#3C4043'}
                            stroke={
                              isSelected
                                ? '#E8EAED'
                                : 'rgba(232, 234, 237, 0.55)'
                            }
                            strokeWidth={isSelected ? '2' : '1.4'}
                          />
                          <text
                            x="16"
                            y="19.5"
                            textAnchor="middle"
                            fill="#E8EAED"
                            fontSize="13"
                            fontWeight="600"
                            fontFamily="'Plus Jakarta Sans', sans-serif"
                          >
                            {pin.number}
                          </text>
                        </svg>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          {/* Header matching SettingsHeader contract */}
          <header
            data-area-covered-header
            className="relative z-10 grid grid-cols-[44px_1fr_44px] items-center px-4 pt-3.5 pb-2.5"
          >
            <button
              type="button"
              aria-label="Back to Analytics"
              onClick={onBack}
              className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#303134]/95 text-[#E8EAED] shadow-[0_4px_14px_rgba(0,0,0,0.3)] transition-colors duration-150 hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
            </button>

            <h1 className="truncate px-2 text-center text-[17px] font-semibold leading-tight text-[#E8EAED] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              Area Covered
            </h1>

            <span aria-hidden="true" className="h-[44px] w-[44px] shrink-0" />
          </header>
        </div>

        {/* Bottom ~30% region: Coverage Summary dock */}
        <section
          data-area-covered-summary
          aria-label="Coverage Summary"
          className="clipmax-scroll flex h-[30%] min-h-0 w-full shrink-0 items-center overflow-x-hidden overflow-y-auto border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-4 py-2.5"
        >
          <div className="flex w-full items-stretch gap-2.5">
            {/* Information area: ~82% width */}
            <div
              data-area-covered-info-column
              className="flex w-[82%] min-w-0 flex-col justify-between pr-1"
            >
              <h2 className="text-[14px] font-semibold leading-tight tracking-[-0.01em] text-[var(--clipmax-fg-primary)]">
                {AREA_COVERED_SUMMARY.heading}
              </h2>

              {/* Two compact metric cards side by side (58dp height, 8dp gap, 9dp/7dp padding, 12dp radius) */}
              <div className="mt-1.5 grid grid-cols-2 gap-[8px]">
                <div className="flex h-[58px] flex-col items-center justify-center rounded-[12px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-[9px] py-[7px] text-center">
                  <div className="flex items-baseline justify-center gap-1.5">
                    <span className="font-mono-tabular text-[20px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                      {AREA_COVERED_SUMMARY.routesCount}
                    </span>
                    <span className="font-mono-tabular text-[10px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                      {AREA_COVERED_SUMMARY.routesSubreadout}
                    </span>
                  </div>
                  <span className="mt-1 truncate text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                    Routes
                  </span>
                </div>

                <div className="flex h-[58px] flex-col items-center justify-center rounded-[12px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-[9px] py-[7px] text-center">
                  <span className="font-mono-tabular text-[20px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                    {AREA_COVERED_SUMMARY.areasVisitedCount}
                  </span>
                  <span className="mt-1 truncate text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                    Areas Visited
                  </span>
                </div>
              </div>

              {/* Activity information row (54dp height, 9dp padding, 12dp radius, hairline vertical divider) */}
              <div className="mt-[8px] grid h-[54px] grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] items-center gap-2 rounded-[12px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] p-[9px]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Clock
                    className="h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)]"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[10px] font-medium leading-tight text-[var(--clipmax-fg-muted)]">
                      Last Activity
                    </span>
                    <span className="truncate text-[12px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
                      {AREA_COVERED_SUMMARY.lastActivityValue}
                    </span>
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className="h-7 w-px bg-[var(--clipmax-border-subtle)]"
                />

                <div className="flex min-w-0 items-center gap-1.5">
                  <MapPin
                    className="h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)]"
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[10px] font-medium leading-tight text-[var(--clipmax-fg-muted)]">
                      Selected Area
                    </span>
                    <span className="font-mono-tabular truncate text-[12px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
                      {selectedPin
                        ? selectedPin.areaLabel
                        : AREA_COVERED_SUMMARY.unselectedAreaValue}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Utility-control column: ~18% width, three vertically stacked 44dp circular controls with 8dp spacing */}
            <div
              data-area-covered-utility-column
              className="flex w-[18%] shrink-0 flex-col items-end justify-between py-0.5"
            >
              <button
                type="button"
                aria-label="Map Appearance"
                aria-pressed={monochromeMap}
                onClick={() => setMonochromeMap((prev) => !prev)}
                className={`circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                  monochromeMap
                    ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                    : 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
                }`}
              >
                <Globe className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
              </button>

              <button
                type="button"
                aria-label="Layers"
                aria-pressed={layersVisible}
                onClick={() => setLayersVisible((prev) => !prev)}
                className={`circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                  layersVisible
                    ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                    : 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-secondary)]'
                }`}
              >
                <Layers className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
              </button>

              <button
                type="button"
                aria-label="View / 3D"
                aria-pressed={tiltedView}
                onClick={() => setTiltedView((prev) => !prev)}
                className={`circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                  tiltedView
                    ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                    : 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
                }`}
              >
                <Box className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      </motion.section>
    </div>
  );
}
