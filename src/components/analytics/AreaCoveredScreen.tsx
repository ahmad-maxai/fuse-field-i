import { useEffect, useRef, useState } from 'react';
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
  Moon,
  Radio,
  RotateCcw,
  Route as RouteIcon,
  Shield,
  Sun,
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
import {
  type UiTheme,
  readStoredUiTheme,
  applyUiThemeToDocument,
} from '../../theme/tokens';

export interface AreaCoveredScreenProps {
  onBack: () => void;
  theme?: UiTheme;
  onToggleTheme?: () => void;
}

const EXPLODED_LAYERS_SPEC = [
  { order: 1, label: 'Base Map' },
  { order: 2, label: 'Users per Neighbourhood' },
  { order: 3, label: 'Routes' },
  { order: 4, label: 'Network Strength' },
  { order: 5, label: 'House Clusters' },
] as const;

/**
 * Generates an SVG path for the squircle tray body seamlessly connecting to the
 * circular close tab on the right side, reproducing the exact geometry from
 * the authoritative 197142.jpg / IMG_20261207_093927_264_41315ab5.jpg sketch.
 */
function buildTraySvgPath(
  width: number,
  height: number,
  anchor: 'mapAppearance' | 'layers' | 'view',
): string {
  const W = Math.max(width, 280);
  const H = height;
  const Rb = 22; // Body corner radius
  const Rt = 22; // Tab radius (44px diameter)
  const Xt = W - 22; // Tab center X
  const Xb = W - 40; // Body right edge (overlaps tab by 4px)

  if (anchor === 'layers') {
    // Symmetrical middle-anchored tray (centered around Y = 74)
    return [
      `M 0,${Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Rb},0`,
      `L ${Xb - Rb},0`,
      `A ${Rb},${Rb} 0 0 1 ${Xb},${Rb}`,
      `L ${Xb},46`,
      `Q ${Xb},52 ${Xb + 6},52`,
      `A ${Rt},${Rt} 0 0 1 ${Xb + 6},96`,
      `Q ${Xb},96 ${Xb},102`,
      `L ${Xb},${H - Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Xb - Rb},${H}`,
      `L ${Rb},${H}`,
      `A ${Rb},${Rb} 0 0 1 0,${H - Rb}`,
      'Z',
    ].join(' ');
  }

  if (anchor === 'mapAppearance') {
    // Top-anchored tray (top edge aligned straight with top control)
    return [
      `M 0,${Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Rb},0`,
      `L ${Xt},0`,
      `A ${Rt},${Rt} 0 0 1 ${Xb + 6},44`,
      `Q ${Xb},44 ${Xb},50`,
      `L ${Xb},${H - Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Xb - Rb},${H}`,
      `L ${Rb},${H}`,
      `A ${Rb},${Rb} 0 0 1 0,${H - Rb}`,
      'Z',
    ].join(' ');
  }

  // Bottom-anchored tray (bottom edge aligned straight with bottom control)
  return [
    `M 0,${Rb}`,
    `A ${Rb},${Rb} 0 0 1 ${Rb},0`,
    `L ${Xb - Rb},0`,
    `A ${Rb},${Rb} 0 0 1 ${Xb},${Rb}`,
    `L ${Xb},98`,
    `Q ${Xb},104 ${Xb + 6},104`,
    `A ${Rt},${Rt} 0 0 1 ${Xt},${H}`,
    `L ${Rb},${H}`,
    `A ${Rb},${Rb} 0 0 1 0,${H - Rb}`,
    'Z',
  ].join(' ');
}

export function AreaCoveredScreen({
  onBack,
  theme: propTheme,
  onToggleTheme,
}: AreaCoveredScreenProps) {
  const shouldReduceMotion = useReducedMotion();

  // Support app theme mode (light / dark)
  const [themeMode, setThemeMode] = useState<UiTheme>(() => {
    return propTheme ?? readStoredUiTheme();
  });

  useEffect(() => {
    if (propTheme) {
      setThemeMode(propTheme);
    }
  }, [propTheme]);

  const isDark = themeMode === 'dark';

  function handleToggleMode() {
    if (onToggleTheme) {
      onToggleTheme();
    } else {
      const nextTheme = themeMode === 'dark' ? 'light' : 'dark';
      setThemeMode(nextTheme);
      applyUiThemeToDocument(nextTheme);
    }
  }

  // Core toolbar state (mutually exclusive)
  const [activeToolbar, setActiveToolbar] =
    useState<AreaCoveredActiveToolbar>('none');

  // Map Appearance state
  const [mapStyle, setMapStyle] = useState<AreaCoveredMapStyleId>('default');

  // Layers / Data Overlays state (independent multi-toggle)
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

  // Tray container width measurement for accurate responsive SVG neck rendering
  const trayContainerRef = useRef<HTMLDivElement>(null);
  const [trayWidth, setTrayWidth] = useState(360);

  useEffect(() => {
    function updateWidth() {
      if (trayContainerRef.current) {
        setTrayWidth(trayContainerRef.current.clientWidth);
      }
    }
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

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

  // Visual map filter based on active mapStyle and theme
  const mapFilterClass = isDark
    ? mapStyle === 'street'
      ? 'brightness-[0.48] contrast-[1.3] grayscale invert-[0.08]'
      : mapStyle === 'terrain'
        ? 'sepia-[0.32] brightness-[0.66] contrast-[1.14] hue-rotate-[-10deg]'
        : mapStyle === 'satellite'
          ? 'brightness-[0.76] contrast-[1.06] saturate-[1.08]'
          : 'brightness-[0.60] contrast-[1.08] saturate-[0.7]'
    : mapStyle === 'street'
      ? 'brightness-[0.98] contrast-[1.1] saturate-[0.9]'
      : mapStyle === 'terrain'
        ? 'sepia-[0.2] brightness-[0.92] contrast-[1.1]'
        : mapStyle === 'satellite'
          ? 'brightness-[0.95] contrast-[1.05] saturate-[1.1]'
          : 'brightness-[0.96] contrast-[1.02] saturate-[0.85]';

  // 3D transform for map canvas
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
      className="fixed inset-0 z-40 flex flex-col items-center justify-start bg-black/50 pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+16px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] backdrop-blur-[3px]"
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
        className={`squircle-panel flex h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-32px)] w-full max-w-[440px] flex-col overflow-hidden border shadow-[0_16px_48px_rgba(0,0,0,0.4)] ${
          isDark
            ? 'border-[rgba(255,255,255,0.12)] bg-[#202124] text-[#E8EAED]'
            : 'border-[rgba(32,33,36,0.12)] bg-[#F4F5F6] text-[#202124]'
        }`}
      >
        {/* Top ~70% region: full-bleed geographic map with transparent overlaid header */}
        <div
          data-area-covered-map-region
          onClick={handleMapClick}
          className="relative flex h-[70%] min-h-0 w-full flex-col justify-between overflow-hidden cursor-pointer"
        >
          {/* Base Map Graphic */}
          <div className="absolute inset-0 z-0 overflow-hidden bg-[#1B1D1F]">
            <div
              className={`relative h-full w-full transition-[filter,transform] duration-300 ease-out ${mapFilterClass}`}
              style={{
                transform: effectiveTilt,
                transformOrigin: '50% 60%',
              }}
            >
              <img
                src="/assets/satellite-underlay.webp"
                alt=""
                aria-hidden="true"
                className="h-full w-full object-cover select-none"
              />

              {/* Exploded Mode 3D Spatial Stack */}
              {explodedMode ? (
                <div
                  data-area-covered-exploded-planes
                  className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-around p-4"
                  style={{
                    transformStyle: 'preserve-3d',
                  }}
                >
                  {EXPLODED_LAYERS_SPEC.map((layer, index) => (
                    <div
                      key={layer.order}
                      className="flex items-center justify-between rounded-[8px] border border-[rgba(255,255,255,0.24)] bg-[#202124]/75 px-3 py-1.5 backdrop-blur-[2px] shadow-[0_4px_12px_rgba(0,0,0,0.4)]"
                      style={{
                        transform: `translateZ(${index * 18}px)`,
                      }}
                    >
                      <span className="font-mono-tabular text-[10px] font-semibold tracking-wider text-[#BDC1C6] uppercase">
                        L{layer.order}
                      </span>
                      <span className="text-[11px] font-medium text-[#E8EAED]">
                        {layer.label}
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Vector Data Overlays (Toggled via Layers tray) */}
              <div className="pointer-events-none absolute inset-0">
                {/* 1. Coverage Areas boundary polygon */}
                {overlayVisibility.coverageAreas ? (
                  <svg
                    data-area-covered-overlay="coverageAreas"
                    className="absolute inset-0 h-full w-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <polygon
                      points="20,18 78,22 84,65 60,82 24,76"
                      fill={isDark ? 'rgba(74, 222, 128, 0.12)' : 'rgba(34, 197, 94, 0.16)'}
                      stroke={isDark ? '#4ADE80' : '#16A34A'}
                      strokeWidth="1.2"
                      strokeDasharray="3 2"
                    />
                  </svg>
                ) : null}

                {/* 2. Routes polyline */}
                {overlayVisibility.routes ? (
                  <svg
                    data-area-covered-overlay="routes"
                    className="absolute inset-0 h-full w-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <polyline
                      points="33.5,27.14 31.5,46.67 62.5,43.33 55.5,64.76 74.5,57.62"
                      fill="none"
                      stroke={isDark ? '#E8EAED' : '#202124'}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                ) : null}

                {/* 3. Network Strength concentric signal arcs */}
                {overlayVisibility.networkStrength ? (
                  <svg
                    data-area-covered-overlay="networkStrength"
                    className="absolute inset-0 h-full w-full"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <circle
                      cx="33.5"
                      cy="27.14"
                      r="10"
                      fill="none"
                      stroke="rgba(96, 165, 250, 0.45)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="33.5"
                      cy="27.14"
                      r="18"
                      fill="none"
                      stroke="rgba(96, 165, 250, 0.25)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="62.5"
                      cy="43.33"
                      r="12"
                      fill="none"
                      stroke="rgba(96, 165, 250, 0.45)"
                      strokeWidth="1"
                    />
                    <circle
                      cx="62.5"
                      cy="43.33"
                      r="22"
                      fill="none"
                      stroke="rgba(96, 165, 250, 0.2)"
                      strokeWidth="1"
                    />
                  </svg>
                ) : null}

                {/* 4. House Clusters markers */}
                {overlayVisibility.houseClusters ? (
                  <div
                    data-area-covered-overlay="houseClusters"
                    className="absolute inset-0"
                  >
                    {[
                      { x: '29%', y: '44%' },
                      { x: '35%', y: '48%' },
                      { x: '58%', y: '61%' },
                      { x: '63%', y: '67%' },
                      { x: '72%', y: '54%' },
                    ].map((cluster, i) => (
                      <div
                        key={i}
                        className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/60 bg-amber-400/80 shadow-[0_0_8px_rgba(251,191,36,0.6)]"
                        style={{ left: cluster.x, top: cluster.y }}
                      />
                    ))}
                  </div>
                ) : null}

                {/* 5. Recorded Pins (Interactive checkpoints 1-5) */}
                {overlayVisibility.recordedPins
                  ? AREA_COVERED_PINS.map((pin) => {
                      const isSelected = selectedPinNumber === pin.number;
                      return (
                        <button
                          key={pin.number}
                          type="button"
                          aria-label={`Geographic pin ${pin.number}: ${pin.areaLabel}`}
                          aria-pressed={isSelected}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedPinNumber(
                              isSelected ? null : pin.number,
                            );
                          }}
                          className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                          style={{
                            left: `${pin.xPct}%`,
                            top: `${pin.yPct}%`,
                          }}
                        >
                          <svg
                            width="28"
                            height="34"
                            viewBox="0 0 28 34"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                            className="drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]"
                          >
                            <path
                              d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 34 14 34C14 34 28 24.5 28 14C28 6.268 21.732 0 14 0Z"
                              fill={isSelected ? '#FFFFFF' : '#303134'}
                              stroke={isSelected ? '#202124' : '#E8EAED'}
                              strokeWidth="1.8"
                            />
                            <text
                              x="14"
                              y="16.5"
                              textAnchor="middle"
                              fill={isSelected ? '#202124' : '#E8EAED'}
                              fontSize="11"
                              fontWeight="700"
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
              data-testid="area-covered-back"
              aria-label="Back to Analytics"
              onClick={onBack}
              className={`circle-control pointer-events-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border shadow-[0_4px_14px_rgba(0,0,0,0.3)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                isDark
                  ? 'border-[rgba(255,255,255,0.12)] bg-[#303134]/95 text-[#E8EAED] hover:bg-[#3C4043] focus-visible:outline-[#E8EAED]'
                  : 'border-[rgba(32,33,36,0.12)] bg-[#FFFFFF]/95 text-[#202124] hover:bg-[#F1F3F4] focus-visible:outline-[#202124]'
              }`}
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
            </button>

            <h1
              className={`truncate px-2 text-center text-[17px] font-semibold leading-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)] ${
                isDark ? 'text-[#E8EAED]' : 'text-[#FFFFFF]'
              }`}
            >
              Area Covered
            </h1>

            {/* Quick theme toggle in upper-right slot */}
            <button
              type="button"
              data-testid="area-covered-theme-toggle"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={handleToggleMode}
              className={`circle-control pointer-events-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border shadow-[0_4px_14px_rgba(0,0,0,0.3)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                isDark
                  ? 'border-[rgba(255,255,255,0.12)] bg-[#303134]/95 text-[#E8EAED] hover:bg-[#3C4043] focus-visible:outline-[#E8EAED]'
                  : 'border-[rgba(32,33,36,0.12)] bg-[#FFFFFF]/95 text-[#202124] hover:bg-[#F1F3F4] focus-visible:outline-[#202124]'
              }`}
            >
              {isDark ? (
                <Sun className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </header>
        </div>

        {/* Bottom ~30% region: Coverage Summary dock with 3 expanding squircle trays */}
        <section
          data-area-covered-summary
          aria-label="Coverage Summary"
          className={`relative flex h-[30%] min-h-0 w-full shrink-0 items-center overflow-hidden border-t px-3.5 py-2.5 transition-colors duration-200 ${
            isDark
              ? 'border-[rgba(255,255,255,0.12)] bg-[#242528]'
              : 'border-[rgba(32,33,36,0.12)] bg-[#F4F5F6]'
          }`}
        >
          {/* Inner container with 148px height matching the 3 controls of 44dp + 8dp gaps */}
          <div
            ref={trayContainerRef}
            className="relative flex h-[148px] w-full items-stretch"
          >
            {/* 1. Default Left Summary Information (fades & collapses when any tray expands) */}
            <motion.div
              data-area-covered-info-column
              initial={false}
              animate={
                activeToolbar === 'none'
                  ? { opacity: 1, scale: 1, x: 0 }
                  : { opacity: 0, scale: 0.96, x: -12 }
              }
              transition={transitionConfig}
              className={`flex h-full w-[calc(100%-54px)] min-w-0 flex-col justify-between pr-2 ${
                activeToolbar !== 'none' ? 'pointer-events-none' : ''
              }`}
            >
              <h2
                className={`text-[14px] font-semibold leading-tight tracking-[-0.01em] ${
                  isDark ? 'text-[#E8EAED]' : 'text-[#202124]'
                }`}
              >
                {AREA_COVERED_SUMMARY.heading}
              </h2>

              {/* Two compact metric cards side by side */}
              <div className="mt-1.5 grid grid-cols-2 gap-[8px]">
                <div
                  className={`flex h-[56px] flex-col items-center justify-center rounded-[12px] border px-[8px] py-[6px] text-center ${
                    isDark
                      ? 'border-[rgba(255,255,255,0.1)] bg-[#303134]'
                      : 'border-[rgba(32,33,36,0.1)] bg-[#FFFFFF]'
                  }`}
                >
                  <div className="flex items-baseline justify-center gap-1.5">
                    <span
                      className={`font-mono-tabular text-[19px] font-semibold leading-none ${
                        isDark ? 'text-[#E8EAED]' : 'text-[#202124]'
                      }`}
                    >
                      {AREA_COVERED_SUMMARY.routesCount}
                    </span>
                    <span
                      className={`font-mono-tabular text-[10px] font-medium leading-none ${
                        isDark ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                      }`}
                    >
                      {AREA_COVERED_SUMMARY.routesSubreadout}
                    </span>
                  </div>
                  <span
                    className={`mt-1 truncate text-[11px] font-medium leading-none ${
                      isDark ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                    }`}
                  >
                    Routes
                  </span>
                </div>

                <div
                  className={`flex h-[56px] flex-col items-center justify-center rounded-[12px] border px-[8px] py-[6px] text-center ${
                    isDark
                      ? 'border-[rgba(255,255,255,0.1)] bg-[#303134]'
                      : 'border-[rgba(32,33,36,0.1)] bg-[#FFFFFF]'
                  }`}
                >
                  <span
                    className={`font-mono-tabular text-[19px] font-semibold leading-none ${
                      isDark ? 'text-[#E8EAED]' : 'text-[#202124]'
                    }`}
                  >
                    {AREA_COVERED_SUMMARY.areasVisitedCount}
                  </span>
                  <span
                    className={`mt-1 truncate text-[11px] font-medium leading-none ${
                      isDark ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                    }`}
                  >
                    Areas Visited
                  </span>
                </div>
              </div>

              {/* Activity information row */}
              <div
                className={`mt-[6px] grid h-[52px] grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] items-center gap-2 rounded-[12px] border p-[8px] ${
                  isDark
                    ? 'border-[rgba(255,255,255,0.1)] bg-[#303134]'
                    : 'border-[rgba(32,33,36,0.1)] bg-[#FFFFFF]'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <Clock
                    className={`h-4 w-4 shrink-0 ${
                      isDark ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                    }`}
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span
                      className={`truncate text-[10px] font-medium leading-tight ${
                        isDark ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                      }`}
                    >
                      Last Activity
                    </span>
                    <span
                      className={`truncate text-[12px] font-semibold leading-tight ${
                        isDark ? 'text-[#E8EAED]' : 'text-[#202124]'
                      }`}
                    >
                      {AREA_COVERED_SUMMARY.lastActivityValue}
                    </span>
                  </div>
                </div>

                <div
                  aria-hidden="true"
                  className={`h-7 w-px ${
                    isDark
                      ? 'bg-[rgba(255,255,255,0.1)]'
                      : 'bg-[rgba(32,33,36,0.1)]'
                  }`}
                />

                <div className="flex min-w-0 items-center gap-1.5">
                  <MapPin
                    className={`h-4 w-4 shrink-0 ${
                      isDark ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                    }`}
                    strokeWidth={1.85}
                    aria-hidden="true"
                  />
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span
                      className={`truncate text-[10px] font-medium leading-tight ${
                        isDark ? 'text-[#9AA0A6]' : 'text-[#5F6368]'
                      }`}
                    >
                      Selected Area
                    </span>
                    <span
                      className={`font-mono-tabular truncate text-[12px] font-semibold leading-tight ${
                        isDark ? 'text-[#E8EAED]' : 'text-[#202124]'
                      }`}
                    >
                      {selectedPin
                        ? selectedPin.areaLabel
                        : AREA_COVERED_SUMMARY.unselectedAreaValue}
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* 2. Three Stationary Circular Controls on the Far Right */}
            <div
              data-area-covered-controls-column
              className="absolute right-0 top-0 bottom-0 flex w-[44px] flex-col justify-between"
            >
              {/* Button 1: Globe / Map Appearance */}
              {activeToolbar !== 'mapAppearance' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-globe"
                  aria-label="Map Appearance"
                  aria-expanded={false}
                  onClick={() => setActiveToolbar('mapAppearance')}
                  className={`circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-full border shadow-[0_2px_8px_rgba(0,0,0,0.2)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    isDark
                      ? 'border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] hover:bg-[#3C4043] focus-visible:outline-[#E8EAED]'
                      : 'border-[rgba(32,33,36,0.12)] bg-[#FFFFFF] text-[#202124] hover:bg-[#F1F3F4] focus-visible:outline-[#202124]'
                  }`}
                >
                  <Globe
                    className="h-[19px] w-[19px]"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <div className="h-[44px] w-[44px]" aria-hidden="true" />
              )}

              {/* Button 2: Layers / Field Intelligence Overlays */}
              {activeToolbar !== 'layers' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-layers"
                  aria-label="Layers"
                  aria-expanded={false}
                  onClick={() => setActiveToolbar('layers')}
                  className={`circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-full border shadow-[0_2px_8px_rgba(0,0,0,0.2)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    isDark
                      ? 'border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] hover:bg-[#3C4043] focus-visible:outline-[#E8EAED]'
                      : 'border-[rgba(32,33,36,0.12)] bg-[#FFFFFF] text-[#202124] hover:bg-[#F1F3F4] focus-visible:outline-[#202124]'
                  }`}
                >
                  <Layers
                    className="h-[19px] w-[19px]"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <div className="h-[44px] w-[44px]" aria-hidden="true" />
              )}

              {/* Button 3: Cube / View and Perspective */}
              {activeToolbar !== 'view' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-cube"
                  aria-label="View / 3D"
                  aria-expanded={false}
                  onClick={() => setActiveToolbar('view')}
                  className={`circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-full border shadow-[0_2px_8px_rgba(0,0,0,0.2)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    isDark
                      ? 'border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] hover:bg-[#3C4043] focus-visible:outline-[#E8EAED]'
                      : 'border-[rgba(32,33,36,0.12)] bg-[#FFFFFF] text-[#202124] hover:bg-[#F1F3F4] focus-visible:outline-[#202124]'
                  }`}
                >
                  <Box
                    className="h-[19px] w-[19px]"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </button>
              ) : (
                <div className="h-[44px] w-[44px]" aria-hidden="true" />
              )}
            </div>

            {/* 3. The Active Expanding Squircle Tray with Integrated Circular Close Tab */}
            <AnimatePresence initial={false}>
              {activeToolbar !== 'none' ? (
                <motion.div
                  key={`tray-${activeToolbar}`}
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={transitionConfig}
                  className="absolute inset-0 z-20 flex"
                >
                  {/* Unified SVG backdrop creating the continuous squircle + neck + circular tab */}
                  <svg
                    className="absolute inset-0 h-full w-full pointer-events-none drop-shadow-[0_4px_16px_rgba(0,0,0,0.35)]"
                    viewBox={`0 0 ${trayWidth} 148`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path
                      d={buildTraySvgPath(trayWidth, 148, activeToolbar)}
                      fill={isDark ? '#28292D' : '#FFFFFF'}
                      stroke={
                        isDark
                          ? 'rgba(255, 255, 255, 0.14)'
                          : 'rgba(32, 33, 36, 0.14)'
                      }
                      strokeWidth="1.2"
                    />
                  </svg>

                  {/* Tray Content Region inside the squircle body (left 0 to right 46px) */}
                  <div className="relative z-10 flex h-full w-[calc(100%-46px)] flex-col justify-center px-3 py-2">
                    {/* A. Globe — Top-Anchored Tray: 2×2 Map Appearance Grid */}
                    {activeToolbar === 'mapAppearance' ? (
                      <div
                        data-tray-content="mapAppearance"
                        className="grid h-full w-full grid-cols-2 gap-2 py-0.5"
                      >
                        {AREA_COVERED_MAP_STYLES.map((style) => {
                          const isSelected = mapStyle === style.id;
                          return (
                            <button
                              key={style.id}
                              type="button"
                              aria-label={`Select ${style.label} map style`}
                              aria-pressed={isSelected}
                              onClick={() => setMapStyle(style.id)}
                              className={`flex h-[58px] items-center gap-2.5 rounded-[14px] border px-3 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 ${
                                isSelected
                                  ? isDark
                                    ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                    : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                  : isDark
                                    ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043] hover:text-[#E8EAED]'
                                    : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF] hover:text-[#202124]'
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`h-3 w-3 shrink-0 rounded-full ${
                                  style.id === 'street'
                                    ? 'bg-[#48BB78]'
                                    : style.id === 'terrain'
                                      ? 'bg-[#ED8936]'
                                      : style.id === 'satellite'
                                        ? 'bg-[#4299E1]'
                                        : 'bg-[#9AA0A6]'
                                }`}
                              />
                              <div className="flex flex-col text-left">
                                <span className="text-[12px] font-semibold leading-tight">
                                  {style.label}
                                </span>
                                <span
                                  className={`text-[10px] leading-tight ${
                                    isSelected
                                      ? isDark
                                        ? 'text-[#3C4043]'
                                        : 'text-[#DDE1E5]'
                                      : isDark
                                        ? 'text-[#9AA0A6]'
                                        : 'text-[#80868B]'
                                  }`}
                                >
                                  {style.id === 'satellite'
                                    ? 'Imagery'
                                    : style.id === 'terrain'
                                      ? 'Elevation'
                                      : style.id === 'street'
                                        ? 'Roadmap'
                                        : 'Standard'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}

                    {/* B. Layers — Middle-Anchored Tray: 5 Overlay Options exactly arranged */}
                    {activeToolbar === 'layers' ? (
                      <div
                        data-tray-content="layers"
                        className="flex h-full w-full flex-col justify-between py-0.5"
                      >
                        {/* Row 1: Routes | Recorded Pins */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            aria-label="Toggle Routes"
                            aria-pressed={overlayVisibility.routes}
                            onClick={() => toggleOverlay('routes')}
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[11px] font-semibold transition-colors duration-150 ${
                              overlayVisibility.routes
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <RouteIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                            <span className="truncate">Routes</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle Recorded Pins"
                            aria-pressed={overlayVisibility.recordedPins}
                            onClick={() => toggleOverlay('recordedPins')}
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[11px] font-semibold transition-colors duration-150 ${
                              overlayVisibility.recordedPins
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                            <span className="truncate">Recorded Pins</span>
                          </button>
                        </div>

                        {/* Row 2: Network | House Clusters */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            aria-label="Toggle Network"
                            aria-pressed={overlayVisibility.networkStrength}
                            onClick={() => toggleOverlay('networkStrength')}
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[11px] font-semibold transition-colors duration-150 ${
                              overlayVisibility.networkStrength
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <Radio className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                            <span className="truncate">Network</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle House Clusters"
                            aria-pressed={overlayVisibility.houseClusters}
                            onClick={() => toggleOverlay('houseClusters')}
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[11px] font-semibold transition-colors duration-150 ${
                              overlayVisibility.houseClusters
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                            <span className="truncate">House Clusters</span>
                          </button>
                        </div>

                        {/* Row 3: Coverage centered below first two rows */}
                        <div className="flex justify-center">
                          <button
                            type="button"
                            aria-label="Toggle Coverage"
                            aria-pressed={overlayVisibility.coverageAreas}
                            onClick={() => toggleOverlay('coverageAreas')}
                            className={`flex h-[38px] w-1/2 items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[11px] font-semibold transition-colors duration-150 ${
                              overlayVisibility.coverageAreas
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <Shield className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                            <span className="truncate">Coverage</span>
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* C. Cube — Bottom-Anchored Tray: View & Perspective Controls */}
                    {activeToolbar === 'view' ? (
                      <div
                        data-tray-content="view"
                        className="flex h-full w-full flex-col justify-between py-1"
                      >
                        {/* Row 1: View Label & 2D Flat / 3D Tilt Segmented Selector */}
                        <div
                          className={`flex h-[56px] items-center justify-between rounded-[14px] border px-3 ${
                            isDark
                              ? 'border-[rgba(255,255,255,0.08)] bg-[#303134]'
                              : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <Box
                              className={`h-4 w-4 ${
                                isDark ? 'text-[#BDC1C6]' : 'text-[#5F6368]'
                              }`}
                              strokeWidth={2}
                            />
                            <span
                              className={`text-[12px] font-semibold uppercase tracking-wider ${
                                isDark ? 'text-[#E8EAED]' : 'text-[#202124]'
                              }`}
                            >
                              View
                            </span>
                          </div>

                          <div
                            role="group"
                            aria-label="Perspective view mode"
                            className={`inline-flex h-[36px] items-center rounded-full border p-0.5 ${
                              isDark
                                ? 'border-[rgba(255,255,255,0.1)] bg-[#202124]'
                                : 'border-[rgba(32,33,36,0.1)] bg-[#FFFFFF]'
                            }`}
                          >
                            <button
                              type="button"
                              aria-pressed={viewMode === '2d'}
                              onClick={() => setViewMode('2d')}
                              className={`h-[30px] rounded-full px-3 text-[11px] font-semibold transition-colors duration-150 ${
                                viewMode === '2d'
                                  ? isDark
                                    ? 'bg-[#E8EAED] text-[#202124]'
                                    : 'bg-[#202124] text-[#FFFFFF]'
                                  : isDark
                                    ? 'text-[#9AA0A6] hover:text-[#E8EAED]'
                                    : 'text-[#5F6368] hover:text-[#202124]'
                              }`}
                            >
                              2D Flat
                            </button>
                            <button
                              type="button"
                              aria-pressed={viewMode === '3d'}
                              onClick={() => setViewMode('3d')}
                              className={`h-[30px] rounded-full px-3 text-[11px] font-semibold transition-colors duration-150 ${
                                viewMode === '3d'
                                  ? isDark
                                    ? 'bg-[#E8EAED] text-[#202124]'
                                    : 'bg-[#202124] text-[#FFFFFF]'
                                  : isDark
                                    ? 'text-[#9AA0A6] hover:text-[#E8EAED]'
                                    : 'text-[#5F6368] hover:text-[#202124]'
                              }`}
                            >
                              3D Tilt
                            </button>
                          </div>
                        </div>

                        {/* Row 2: Additional Controls: Reset North & Exploded Mode */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            aria-label="Reset North"
                            onClick={handleResetOrientation}
                            className={`flex h-[42px] items-center justify-center gap-1.5 rounded-[12px] border px-3 text-[11px] font-semibold transition-colors duration-150 ${
                              isDark
                                ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043] hover:text-[#E8EAED]'
                                : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF] hover:text-[#202124]'
                            }`}
                          >
                            <Compass className="h-4 w-4 shrink-0" strokeWidth={2} />
                            <span>Reset North</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle Exploded Mode"
                            aria-pressed={explodedMode}
                            onClick={() => setExplodedMode((prev) => !prev)}
                            className={`flex h-[42px] items-center justify-center gap-1.5 rounded-[12px] border px-3 text-[11px] font-semibold transition-colors duration-150 ${
                              explodedMode
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043] hover:text-[#E8EAED]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF] hover:text-[#202124]'
                            }`}
                          >
                            <Layers className="h-4 w-4 shrink-0" strokeWidth={2} />
                            <span>Exploded</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Integrated Circular Close Tab on the Far Right */}
                  <div
                    className="absolute right-0 flex w-[44px] items-center justify-center"
                    style={{
                      top:
                        activeToolbar === 'mapAppearance'
                          ? 0
                          : activeToolbar === 'layers'
                            ? 52
                            : 104,
                      height: 44,
                    }}
                  >
                    <button
                      type="button"
                      data-testid={`close-${activeToolbar}`}
                      aria-label="Close toolbar"
                      onClick={() => setActiveToolbar('none')}
                      className={`circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                        isDark
                          ? 'text-[#E8EAED] hover:bg-[#3C4043]/50 focus-visible:outline-[#E8EAED]'
                          : 'text-[#202124] hover:bg-[#E9ECEF]/50 focus-visible:outline-[#202124]'
                      }`}
                    >
                      <X className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
                    </button>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
        </section>
      </motion.section>
    </div>
  );
}
