import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Box,
  Building2,
  Clock,
  Compass,
  Globe,
  Layers,
  MapPin,
  Radio,
  RotateCcw,
  Route as RouteIcon,
  Shield,
  X,
} from 'lucide-react';
import {
  AREA_COVERED_MAP_STYLES,
  AREA_COVERED_OVERLAY_OPTIONS,
  AREA_COVERED_PINS,
  AREA_COVERED_SUMMARY,
  type AreaCoveredActiveToolbar,
  type AreaCoveredMapStyleId,
  type AreaCoveredOverlayId,
} from '../../data/analyticsVisualFixtures';

export interface AreaCoveredScreenProps {
  onBack: () => void;
}

const EXPLODED_LAYERS_SPEC = [
  { order: 1, label: 'Base Map' },
  { order: 2, label: 'Users per Neighbourhood' },
  { order: 3, label: 'Routes' },
  { order: 4, label: 'Network Strength' },
  { order: 5, label: 'House Clusters' },
] as const;

export function AreaCoveredScreen({ onBack }: AreaCoveredScreenProps) {
  const shouldReduceMotion = useReducedMotion();

  // Core toolbar state (mutually exclusive)
  const [activeToolbar, setActiveToolbar] =
    useState<AreaCoveredActiveToolbar>('none');

  // Map Appearance state
  const [mapStyle, setMapStyle] = useState<AreaCoveredMapStyleId>('default');

  // Layers / Data Overlays state (multiple can be toggled simultaneously)
  const [overlayVisibility, setOverlayVisibility] = useState<
    Record<AreaCoveredOverlayId, boolean>
  >({
    routes: true,
    recordedPins: true,
    networkStrength: false,
    houseClusters: false,
    coverageAreas: true,
  });

  // View / Perspective state
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [explodedMode, setExplodedMode] = useState(false);

  // Geographic pin selection
  const [selectedPinNumber, setSelectedPinNumber] = useState<number | null>(
    null,
  );

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (activeToolbar !== 'none') {
          setActiveToolbar('none');
        } else {
          onBack();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeToolbar, onBack]);

  const selectedPin =
    selectedPinNumber !== null
      ? (AREA_COVERED_PINS.find((pin) => pin.number === selectedPinNumber) ??
        null)
      : null;

  function toggleOverlay(id: AreaCoveredOverlayId) {
    setOverlayVisibility((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }

  function handleResetOrientation() {
    setViewMode('2d');
    setExplodedMode(false);
  }

  function handleMapClick() {
    if (activeToolbar !== 'none') {
      setActiveToolbar('none');
    }
  }

  // Derive visual map filter based on active mapStyle
  const mapFilterClass =
    mapStyle === 'street'
      ? 'brightness-[0.48] contrast-[1.3] grayscale invert-[0.08]'
      : mapStyle === 'terrain'
        ? 'sepia-[0.32] brightness-[0.66] contrast-[1.14] hue-rotate-[-10deg]'
        : mapStyle === 'satellite'
          ? 'brightness-[0.76] contrast-[1.06] saturate-[1.08]'
          : 'brightness-[0.60] contrast-[1.08] saturate-[0.7]';

  // Derive effective 3D transform for map canvas
  const effectiveTilt =
    explodedMode
      ? 'perspective(900px) rotateX(24deg) scale(1.08)'
      : viewMode === '3d'
        ? 'perspective(900px) rotateX(18deg) scale(1.08)'
        : undefined;

  const transitionConfig = shouldReduceMotion
    ? { duration: 0.05 }
    : { duration: 0.22, ease: 'easeOut' as const };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Area Covered"
      className="fixed inset-0 z-40 flex flex-col items-center justify-start bg-black/45 pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+16px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] backdrop-blur-[2px]"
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
        {/* Top ~70% region: full-bleed geographic map with transparent overlaid header */}
        <div
          data-area-covered-map-region
          onClick={handleMapClick}
          className="relative h-[70%] min-h-0 w-full shrink-0 overflow-hidden bg-[#202124] select-none cursor-default"
        >
          {/* Map canvas container with perspective tilt support */}
          <div
            className="absolute inset-0 transition-transform duration-300 ease-out"
            style={effectiveTilt ? { transform: effectiveTilt, transformOrigin: '50% 65%' } : undefined}
          >
            <img
              src="/assets/map/satellite-base.jpg"
              alt="Satellite geographic coverage map"
              referrerPolicy="no-referrer"
              className={`h-full w-full object-cover transition-all duration-300 ${mapFilterClass}`}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[#202124]/30"
            />

            {/* Exploded Mode spatial planes (geographically registered stacked layers) */}
            {explodedMode ? (
              <div
                data-exploded-mode-planes
                aria-label="Exploded Mode spatial layers"
                className="pointer-events-none absolute inset-x-0 top-[8%] bottom-[4%] flex items-center justify-center px-4"
              >
                <div className="relative aspect-[400/420] h-full max-h-full w-auto max-w-full">
                  <svg
                    viewBox="0 0 400 420"
                    preserveAspectRatio="none"
                    className="h-full w-full overflow-visible"
                    aria-hidden="true"
                  >
                    {/* Vertical correspondence dashed lines at corner anchors */}
                    <line x1="84" y1="360" x2="84" y2="120" stroke="rgba(232,234,237,0.3)" strokeDasharray="3 3" strokeWidth="1" />
                    <line x1="336" y1="360" x2="336" y2="120" stroke="rgba(232,234,237,0.3)" strokeDasharray="3 3" strokeWidth="1" />
                    <line x1="210" y1="46" x2="210" y2="16" stroke="rgba(232,234,237,0.3)" strokeDasharray="3 3" strokeWidth="1" />

                    {/* Stacked planes representing the 5 approved spatial layers */}
                    {EXPLODED_LAYERS_SPEC.map((layer, idx) => {
                      const offsetY = -idx * 22;
                      return (
                        <g key={layer.order} transform={`translate(0, ${offsetY})`}>
                          <rect
                            x="70"
                            y="70"
                            width="260"
                            height="260"
                            rx="14"
                            fill="rgba(48,49,52,0.22)"
                            stroke="rgba(232,234,237,0.4)"
                            strokeWidth="1.2"
                            strokeDasharray="4 4"
                          />
                          <text
                            x="82"
                            y="94"
                            fill="#E8EAED"
                            fontSize="10"
                            fontWeight="600"
                            fontFamily="'Plus Jakarta Sans', sans-serif"
                            opacity="0.85"
                          >
                            0{layer.order} · {layer.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            ) : null}

            {/* Geographic data overlay SVG canvas */}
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
                  {/* Coverage Areas overlay: coverage boundary polygon */}
                  {overlayVisibility.coverageAreas ? (
                    <>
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
                    </>
                  ) : null}

                  {/* Network Strength overlay: subtle signal coverage contour rings (illustrative) */}
                  {overlayVisibility.networkStrength ? (
                    <g data-overlay-network-strength>
                      <circle cx="126" cy="196" r="32" fill="rgba(60,64,67,0.22)" stroke="rgba(232,234,237,0.38)" strokeDasharray="3 3" strokeWidth="1.2" />
                      <circle cx="126" cy="196" r="16" fill="rgba(95,99,104,0.3)" stroke="rgba(232,234,237,0.5)" strokeWidth="1.4" />
                      <circle cx="222" cy="272" r="36" fill="rgba(60,64,67,0.22)" stroke="rgba(232,234,237,0.38)" strokeDasharray="3 3" strokeWidth="1.2" />
                      <circle cx="222" cy="272" r="18" fill="rgba(95,99,104,0.3)" stroke="rgba(232,234,237,0.5)" strokeWidth="1.4" />
                    </g>
                  ) : null}

                  {/* House Clusters overlay: subtle structure groupings (illustrative) */}
                  {overlayVisibility.houseClusters ? (
                    <g data-overlay-house-clusters>
                      <rect x="156" y="142" width="10" height="8" rx="1.5" fill="rgba(95,99,104,0.45)" stroke="rgba(232,234,237,0.4)" strokeWidth="1" />
                      <rect x="170" y="146" width="9" height="7" rx="1.5" fill="rgba(95,99,104,0.45)" stroke="rgba(232,234,237,0.4)" strokeWidth="1" />
                      <rect x="162" y="156" width="11" height="8" rx="1.5" fill="rgba(95,99,104,0.45)" stroke="rgba(232,234,237,0.4)" strokeWidth="1" />
                      <rect x="264" y="210" width="10" height="8" rx="1.5" fill="rgba(95,99,104,0.45)" stroke="rgba(232,234,237,0.4)" strokeWidth="1" />
                      <rect x="278" y="216" width="9" height="7" rx="1.5" fill="rgba(95,99,104,0.45)" stroke="rgba(232,234,237,0.4)" strokeWidth="1" />
                    </g>
                  ) : null}

                  {/* Routes overlay: restrained route path connecting checkpoints */}
                  {overlayVisibility.routes ? (
                    <path
                      data-coverage-route
                      d="M134 114 C146 146, 174 156, 198 162 C214 166, 236 164, 250 182 M198 162 C176 178, 148 190, 126 196 M250 182 C248 216, 234 246, 222 272 M242 224 C264 234, 282 238, 298 242 M222 272 C202 304, 168 326, 138 338"
                      fill="none"
                      stroke="rgba(232, 234, 237, 0.52)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                </svg>

                {/* Recorded Pins overlay: 5 uniquely numbered pins */}
                {overlayVisibility.recordedPins
                  ? AREA_COVERED_PINS.map((pin) => {
                      const isSelected = selectedPinNumber === pin.number;
                      return (
                        <button
                          key={pin.number}
                          type="button"
                          data-coverage-pin={pin.number}
                          aria-label={`Geographic pin ${pin.number}`}
                          aria-pressed={isSelected}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPinNumber((prev) =>
                              prev === pin.number ? null : pin.number,
                            );
                          }}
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
                    })
                  : null}
              </div>
            </div>
          </div>

          {/* Overlaid secondary-screen header matching Settings/Profile contract */}
          <header
            data-area-covered-header
            className="pointer-events-none relative z-10 grid grid-cols-[44px_1fr_44px] items-center px-4 pt-3.5 pb-2.5"
          >
            <button
              type="button"
              aria-label="Back to Analytics"
              onClick={onBack}
              className="circle-control pointer-events-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#303134]/95 text-[#E8EAED] shadow-[0_4px_14px_rgba(0,0,0,0.3)] transition-colors duration-150 hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
            </button>

            <h1 className="truncate px-2 text-center text-[17px] font-semibold leading-tight text-[#E8EAED] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              Area Covered
            </h1>

            <span aria-hidden="true" className="h-[44px] w-[44px] shrink-0" />
          </header>
        </div>

        {/* Bottom ~30% region: Coverage Summary dock with 3 expanding toolbar pills */}
        <section
          data-area-covered-summary
          aria-label="Coverage Summary"
          className="relative flex h-[30%] min-h-0 w-full shrink-0 items-center overflow-hidden border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-4 py-2.5"
        >
          {/* Inner container with 148px total height (matching the 3 controls of 44dp + 8dp gaps) */}
          <div className="relative flex h-[148px] w-full items-stretch">
            {/* Default Left Summary Information (smoothly fades and collapses when any toolbar pill expands) */}
            <motion.div
              data-area-covered-info-column
              initial={false}
              animate={
                activeToolbar === 'none'
                  ? { opacity: 1, scale: 1, x: 0 }
                  : { opacity: 0, scale: 0.97, x: -10 }
              }
              transition={transitionConfig}
              className={`flex h-full w-[calc(100%-54px)] min-w-0 flex-col justify-between pr-2.5 ${
                activeToolbar !== 'none' ? 'pointer-events-none' : ''
              }`}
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
            </motion.div>

            {/* Expanding Control Rows Layer (Preserves vertical position across all 3 rows) */}
            <div
              data-area-covered-utility-column
              className="absolute inset-0 flex flex-col justify-between pointer-events-none"
            >
              {/* Row 1: Globe / Map Appearance */}
              <div className="flex h-[44px] w-full items-center justify-end">
                {activeToolbar === 'mapAppearance' ? (
                  <motion.div
                    key="pill-map-appearance"
                    layout
                    initial={{ opacity: 0, width: 44 }}
                    animate={{ opacity: 1, width: '100%' }}
                    exit={{ opacity: 0, width: 44 }}
                    transition={transitionConfig}
                    className="pointer-events-auto flex h-[44px] w-full items-center justify-between rounded-full border border-[rgba(255,255,255,0.14)] bg-[#303134] pl-2.5 pr-1 shadow-[0_4px_14px_rgba(0,0,0,0.36)]"
                  >
                    <div className="clipmax-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-1.5 scrollbar-none">
                      {AREA_COVERED_MAP_STYLES.map((style) => {
                        const isSelected = mapStyle === style.id;
                        return (
                          <button
                            key={style.id}
                            type="button"
                            aria-label={`Select ${style.label} map style`}
                            aria-pressed={isSelected}
                            onClick={() => setMapStyle(style.id)}
                            className={`flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
                              isSelected
                                ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className={`h-2 w-2 rounded-full ${
                                style.id === 'street'
                                  ? 'bg-[#78A899]'
                                  : style.id === 'terrain'
                                    ? 'bg-[#B7A98E]'
                                    : style.id === 'satellite'
                                      ? 'bg-[#43484E]'
                                      : 'bg-[#5F6368]'
                              }`}
                            />
                            <span>{style.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      aria-label="Close Map Appearance toolbar"
                      onClick={() => setActiveToolbar('none')}
                      className="circle-control flex h-9 w-9 min-h-[36px] min-w-[36px] shrink-0 items-center justify-center border border-[rgba(255,255,255,0.14)] bg-[#3C4043] text-[#E8EAED] transition-colors duration-150 hover:bg-[#5F6368] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
                    >
                      <X className="h-4 w-4" strokeWidth={2.2} />
                    </button>
                  </motion.div>
                ) : (
                  <button
                    type="button"
                    aria-label="Map Appearance"
                    aria-expanded={false}
                    onClick={() => setActiveToolbar('mapAppearance')}
                    className="circle-control pointer-events-auto ml-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] transition-colors duration-150 hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
                  >
                    <Globe className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Row 2: Layers / Data Overlays */}
              <div className="flex h-[44px] w-full items-center justify-end">
                {activeToolbar === 'layers' ? (
                  <motion.div
                    key="pill-layers"
                    layout
                    initial={{ opacity: 0, width: 44 }}
                    animate={{ opacity: 1, width: '100%' }}
                    exit={{ opacity: 0, width: 44 }}
                    transition={transitionConfig}
                    className="pointer-events-auto flex h-[44px] w-full items-center justify-between rounded-full border border-[rgba(255,255,255,0.14)] bg-[#303134] pl-2 pr-1 shadow-[0_4px_14px_rgba(0,0,0,0.36)]"
                  >
                    <div className="clipmax-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pr-1.5 scrollbar-none">
                      {AREA_COVERED_OVERLAY_OPTIONS.map((overlay) => {
                        const isVisible = overlayVisibility[overlay.id];
                        return (
                          <button
                            key={overlay.id}
                            type="button"
                            aria-label={`Toggle ${overlay.label}`}
                            aria-pressed={isVisible}
                            onClick={() => toggleOverlay(overlay.id)}
                            className={`flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
                              isVisible
                                ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                            }`}
                          >
                            {overlay.id === 'routes' ? (
                              <RouteIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            ) : overlay.id === 'recordedPins' ? (
                              <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            ) : overlay.id === 'networkStrength' ? (
                              <Radio className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            ) : overlay.id === 'houseClusters' ? (
                              <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            ) : (
                              <Shield className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            )}
                            <span>{overlay.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      aria-label="Close Layers toolbar"
                      onClick={() => setActiveToolbar('none')}
                      className="circle-control flex h-9 w-9 min-h-[36px] min-w-[36px] shrink-0 items-center justify-center border border-[rgba(255,255,255,0.14)] bg-[#3C4043] text-[#E8EAED] transition-colors duration-150 hover:bg-[#5F6368] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
                    >
                      <X className="h-4 w-4" strokeWidth={2.2} />
                    </button>
                  </motion.div>
                ) : (
                  <button
                    type="button"
                    aria-label="Layers"
                    aria-expanded={false}
                    onClick={() => setActiveToolbar('layers')}
                    className="circle-control pointer-events-auto ml-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] transition-colors duration-150 hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
                  >
                    <Layers className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Row 3: Cube / View and Perspective */}
              <div className="flex h-[44px] w-full items-center justify-end">
                {activeToolbar === 'view' ? (
                  <motion.div
                    key="pill-view"
                    layout
                    initial={{ opacity: 0, width: 44 }}
                    animate={{ opacity: 1, width: '100%' }}
                    exit={{ opacity: 0, width: 44 }}
                    transition={transitionConfig}
                    className="pointer-events-auto flex h-[44px] w-full items-center justify-between rounded-full border border-[rgba(255,255,255,0.14)] bg-[#303134] pl-2.5 pr-1 shadow-[0_4px_14px_rgba(0,0,0,0.36)]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pr-1.5 scrollbar-none">
                      <span className="text-[11px] font-semibold tracking-wider text-[var(--clipmax-fg-muted)] uppercase shrink-0">
                        View
                      </span>

                      {/* 2D / 3D segmented toggle */}
                      <div
                        role="group"
                        aria-label="Perspective view mode"
                        className="inline-flex h-[32px] shrink-0 items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-0.5"
                      >
                        <button
                          type="button"
                          aria-pressed={viewMode === '2d'}
                          onClick={() => setViewMode('2d')}
                          className={`min-h-[26px] rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
                            viewMode === '2d'
                              ? 'bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]'
                              : 'bg-transparent text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                          }`}
                        >
                          2D
                        </button>
                        <button
                          type="button"
                          aria-pressed={viewMode === '3d'}
                          onClick={() => setViewMode('3d')}
                          className={`min-h-[26px] rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
                            viewMode === '3d'
                              ? 'bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]'
                              : 'bg-transparent text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                          }`}
                        >
                          3D
                        </button>
                      </div>

                      {/* Exploded Mode toggle */}
                      <button
                        type="button"
                        aria-pressed={explodedMode}
                        onClick={() => setExplodedMode((prev) => !prev)}
                        className={`inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
                          explodedMode
                            ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-secondary)] text-[var(--clipmax-fg-primary)]'
                            : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                        }`}
                      >
                        <Layers className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                        <span>Exploded</span>
                      </button>

                      {/* Reset orientation button */}
                      <button
                        type="button"
                        aria-label="Reset Orientation"
                        onClick={handleResetOrientation}
                        className="circle-control flex h-8 w-8 min-h-[32px] min-w-[32px] shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] transition-colors hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-label="Close View toolbar"
                      onClick={() => setActiveToolbar('none')}
                      className="circle-control flex h-9 w-9 min-h-[36px] min-w-[36px] shrink-0 items-center justify-center border border-[rgba(255,255,255,0.14)] bg-[#3C4043] text-[#E8EAED] transition-colors duration-150 hover:bg-[#5F6368] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
                    >
                      <X className="h-4 w-4" strokeWidth={2.2} />
                    </button>
                  </motion.div>
                ) : (
                  <button
                    type="button"
                    aria-label="View / 3D"
                    aria-expanded={false}
                    onClick={() => setActiveToolbar('view')}
                    className="circle-control pointer-events-auto ml-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] transition-colors duration-150 hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
                  >
                    <Box className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      </motion.section>
    </div>
  );
}
