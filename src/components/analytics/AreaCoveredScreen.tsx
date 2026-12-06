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
 * Features a full-bleed dark geographic map with transparent overlaid header (~66% height)
 * meeting a docked dark charcoal Coverage Summary panel (~34% height).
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
    <motion.section
      role="dialog"
      aria-modal="true"
      aria-label="Area Covered"
      initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
      animate={
        shouldReduceMotion
          ? { opacity: 1, transition: { duration: 0.14 } }
          : {
              opacity: 1,
              y: 0,
              transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
            }
      }
      exit={
        shouldReduceMotion
          ? { opacity: 0, transition: { duration: 0.12 } }
          : { opacity: 0, y: 10, transition: { duration: 0.15 } }
      }
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-[#202124] text-[#E8EAED]"
    >
      {/* Top 65-70% region: full-bleed geographic satellite map + transparent overlaid header */}
      <div
        data-area-covered-map-region
        className="relative min-h-0 flex-1 overflow-hidden bg-[#202124]"
      >
        {/* Full-bleed dark satellite imagery (no nested charcoal frame or card) */}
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

          {/* Subtle dark charcoal tone integration without hiding urban/suburban imagery */}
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
                {/* Semi-transparent slate/charcoal coverage boundary */}
                <path
                  data-coverage-polygon
                  d="M118 46 C158 34, 212 36, 266 56 C312 72, 344 102, 326 134 C308 164, 342 184, 354 214 C366 244, 344 268, 320 292 C298 314, 316 346, 286 368 C252 392, 184 388, 134 364 C92 344, 72 302, 86 254 C96 220, 62 198, 72 162 C80 132, 62 94, 88 68 C98 58, 108 50, 118 46 Z"
                  fill="rgba(48, 53, 59, 0.52)"
                  stroke="rgba(232, 234, 237, 0.54)"
                  strokeWidth="1.75"
                  strokeLinejoin="round"
                />

                {/* Subtle internal sector subdivision lines */}
                <path
                  d="M84 150 C128 140, 160 154, 188 162 M214 78 C222 124, 232 154, 248 184 M164 252 C194 260, 216 278, 224 316 M258 176 C284 186, 308 182, 332 168"
                  fill="none"
                  stroke="rgba(232, 234, 237, 0.22)"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                />

                {/* Restrained route line connecting checkpoints 1 -> 2 -> 3 -> 4 -> 5 */}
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

              {/* Five uniquely numbered geographic pins (1 through 5) */}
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
                      className="h-[38px] w-[30px] drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]"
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
                        fontSize="13.5"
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

        {/* 2. Header (~11-13% of screen height) overlaid transparently over map */}
        <header
          data-area-covered-header
          className="relative z-10 mx-auto flex w-full max-w-[480px] items-center justify-between px-4 pt-[max(16px,calc(var(--safe-top)+14px))] pb-3"
        >
          <button
            type="button"
            aria-label="Back to Analytics"
            onClick={onBack}
            className="circle-control flex h-[44px] w-[44px] shrink-0 items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#303134]/95 text-[#E8EAED] shadow-[0_4px_14px_rgba(0,0,0,0.3)] transition-colors duration-150 hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
          >
            <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
          </button>

          <h1 className="truncate px-3 text-center text-[19px] font-semibold leading-tight text-[#E8EAED] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
            Area Covered
          </h1>

          {/* Symmetrical right spacer keeping Area Covered horizontally centered with zero overflow menu */}
          <span aria-hidden="true" className="h-[44px] w-[44px] shrink-0" />
        </header>
      </div>

      {/* 3. Docked dark charcoal Coverage Summary panel (~32-35% of screen height) */}
      <div
        data-area-covered-dock
        className="relative z-20 shrink-0 rounded-t-[28px] border-t border-[rgba(255,255,255,0.12)] bg-[#202124]"
      >
        <div className="mx-auto flex w-full max-w-[480px] items-stretch gap-3 px-4 pt-6 pb-[max(26px,calc(var(--safe-bottom)+24px))] min-[390px]:gap-3.5">
          {/* Left information column (~78-82% width) */}
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <h2 className="text-[19px] font-medium leading-snug tracking-[-0.01em] text-[#E8EAED]">
              {AREA_COVERED_SUMMARY.heading}
            </h2>

            {/* First row — two compact equal-height metric cards */}
            <div className="mt-4 grid grid-cols-2 gap-3">
              {/* Left card: Routes */}
              <div className="flex min-h-[86px] flex-col items-center justify-center rounded-[20px] border border-[rgba(255,255,255,0.12)] bg-[#303134] px-2.5 py-3 text-center">
                <div className="flex items-center justify-center gap-1.5">
                  <span className="font-mono-tabular text-[19px] font-semibold leading-none text-[#E8EAED]">
                    {AREA_COVERED_SUMMARY.routesCount}
                  </span>
                  <span className="font-mono-tabular rounded-full border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[#E8EAED]/85">
                    {AREA_COVERED_SUMMARY.routesSubreadout}
                  </span>
                </div>
                <span className="mt-2 text-[13px] font-normal leading-none text-[#E8EAED]/75">
                  Routes
                </span>
              </div>

              {/* Right card: Areas Visited */}
              <div className="flex min-h-[86px] flex-col items-center justify-center rounded-[20px] border border-[rgba(255,255,255,0.12)] bg-[#303134] px-2.5 py-3 text-center">
                <span className="font-mono-tabular text-[19px] font-semibold leading-none text-[#E8EAED]">
                  {AREA_COVERED_SUMMARY.areasVisitedCount}
                </span>
                <span className="mt-2 text-[13px] font-normal leading-none text-[#E8EAED]/75">
                  Areas Visited
                </span>
              </div>
            </div>

            {/* Second row — split activity and selection card with vertical hairline divider */}
            <div className="mt-4 grid min-h-[94px] grid-cols-[1fr_1px_1fr] items-center gap-2 rounded-[22px] border border-[rgba(255,255,255,0.12)] bg-[#303134] px-2.5 py-3.5 min-[390px]:gap-2.5 min-[390px]:px-3.5">
              {/* Left section: Last Activity */}
              <div className="flex min-w-0 items-center gap-1.5 min-[390px]:gap-2">
                <Clock
                  className="h-[18px] w-[18px] shrink-0 text-[#E8EAED]/80 min-[390px]:h-[19px] min-[390px]:w-[19px]"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="whitespace-nowrap text-[11.5px] font-medium leading-tight text-[#E8EAED] min-[390px]:text-[12.5px]">
                    Last Activity
                  </span>
                  <span className="truncate text-[11.5px] font-normal leading-tight text-[#E8EAED]/70 min-[390px]:text-[12px]">
                    {AREA_COVERED_SUMMARY.lastActivityValue}
                  </span>
                </div>
              </div>

              {/* Subtle vertical hairline divider */}
              <div
                aria-hidden="true"
                className="h-10 w-px bg-[rgba(255,255,255,0.12)]"
              />

              {/* Right section: Selected Area */}
              <div className="flex min-w-0 items-center gap-1.5 pl-0.5 min-[390px]:gap-2">
                <MapPin
                  className="h-[18px] w-[18px] shrink-0 text-[#E8EAED]/80 min-[390px]:h-[19px] min-[390px]:w-[19px]"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="whitespace-nowrap text-[11.5px] font-medium leading-tight text-[#E8EAED] min-[390px]:text-[12.5px]">
                    Selected Area
                  </span>
                  <span className="truncate text-[11.5px] font-semibold tracking-wider leading-tight text-[#E8EAED]/75 min-[390px]:text-[12px]">
                    {selectedPin
                      ? selectedPin.areaLabel
                      : AREA_COVERED_SUMMARY.unselectedAreaValue}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right floating utility-control stack (~18-22% column, 3 equal circular buttons) */}
          <div
            data-area-covered-utility-stack
            className="flex shrink-0 flex-col items-center justify-between pt-0.5"
          >
            <button
              type="button"
              aria-label="Map Appearance"
              aria-pressed={monochromeMap}
              onClick={() => setMonochromeMap((prev) => !prev)}
              className={`circle-control flex h-[50px] w-[50px] items-center justify-center border border-[rgba(255,255,255,0.12)] text-[#E8EAED] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED] ${
                monochromeMap
                  ? 'bg-[#3C4043]'
                  : 'bg-[#303134] hover:bg-[#3C4043]'
              }`}
            >
              <Globe className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="Layers"
              aria-pressed={layersVisible}
              onClick={() => setLayersVisible((prev) => !prev)}
              className={`circle-control flex h-[50px] w-[50px] items-center justify-center border border-[rgba(255,255,255,0.12)] text-[#E8EAED] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED] ${
                layersVisible
                  ? 'bg-[#303134] hover:bg-[#3C4043]'
                  : 'bg-[#28292C] text-[#E8EAED]/55 hover:bg-[#3C4043]'
              }`}
            >
              <Layers className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="View"
              aria-pressed={tiltedView}
              onClick={() => setTiltedView((prev) => !prev)}
              className={`circle-control flex h-[50px] w-[50px] items-center justify-center border border-[rgba(255,255,255,0.12)] text-[#E8EAED] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED] ${
                tiltedView
                  ? 'bg-[#3C4043]'
                  : 'bg-[#303134] hover:bg-[#3C4043]'
              }`}
            >
              <Box className="h-[22px] w-[22px]" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </motion.section>
  );
}
