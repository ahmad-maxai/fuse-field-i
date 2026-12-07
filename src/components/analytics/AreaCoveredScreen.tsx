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
import { type UiTheme, readStoredUiTheme } from '../../theme/tokens';

export interface AreaCoveredScreenProps {
  onBack: () => void;
  theme?: UiTheme;
}

const EXPLODED_LAYERS_SPEC = [
  { order: 1, label: 'Base Map' },
  { order: 2, label: 'Users per Neighbourhood' },
  { order: 3, label: 'Routes' },
  { order: 4, label: 'Network Strength' },
  { order: 5, label: 'House Clusters' },
] as const;

const CONTROL_RAIL_WIDTH = 48;
const GUTTER_WIDTH = 10;
const BUTTON_DIAMETER = 44;
const TAB_RADIUS = 22;
const SQUIRCLE_RADIUS = 22;

/**
 * Builds the continuous SVG path bridging the left squircle tray across the 10dp gutter
 * to the circular close tab anchored in the 48dp right control rail.
 *
 * Left zone width = containerWidth - CONTROL_RAIL_WIDTH - GUTTER_WIDTH.
 *
 * For all three expansion directions, the squircle body stays strictly inside
 * the left zone. Only the connecting neck reaches across the gutter into the active
 * button slot, ensuring the two inactive circular buttons are never overlapped.
 */
function buildTraySvgPath(
  containerWidth: number,
  containerHeight: number,
  anchor: 'mapAppearance' | 'layers' | 'view',
): string {
  const W = Math.max(containerWidth, 280);
  const H = containerHeight;
  const Wleft = W - CONTROL_RAIL_WIDTH - GUTTER_WIDTH;
  const Xc = W - 24; // Centre of 44dp button in 48dp rail (W - 48 + 24)
  const Rb = SQUIRCLE_RADIUS;
  const Rt = TAB_RADIUS;

  if (anchor === 'layers') {
    // Symmetrical middle-anchored tray (centred on middle slot Y = 74)
    return [
      `M 0,${Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Rb},0`,
      `L ${Wleft - Rb},0`,
      `A ${Rb},${Rb} 0 0 1 ${Wleft},${Rb}`,
      `L ${Wleft},44`,
      `Q ${Wleft},52 ${Wleft + 6},52`,
      `L ${Xc},52`,
      `A ${Rt},${Rt} 0 0 1 ${Xc},96`,
      `L ${Wleft + 6},96`,
      `Q ${Wleft},96 ${Wleft},104`,
      `L ${Wleft},${H - Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Wleft - Rb},${H}`,
      `L ${Rb},${H}`,
      `A ${Rb},${Rb} 0 0 1 0,${H - Rb}`,
      'Z',
    ].join(' ');
  }

  if (anchor === 'mapAppearance') {
    // Top-anchored tray (expands leftward and downward; top edge aligned straight with top slot Y = 0)
    return [
      `M 0,${Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Rb},0`,
      `L ${Xc},0`,
      `A ${Rt},${Rt} 0 0 1 ${Xc},44`,
      `L ${Wleft + 6},44`,
      `Q ${Wleft},44 ${Wleft},52`,
      `L ${Wleft},${H - Rb}`,
      `A ${Rb},${Rb} 0 0 1 ${Wleft - Rb},${H}`,
      `L ${Rb},${H}`,
      `A ${Rb},${Rb} 0 0 1 0,${H - Rb}`,
      'Z',
    ].join(' ');
  }

  // Bottom-anchored tray (expands leftward and upward; bottom edge aligned straight with bottom slot Y = 148)
  return [
    `M 0,${Rb}`,
    `A ${Rb},${Rb} 0 0 1 ${Rb},0`,
    `L ${Wleft - Rb},0`,
    `A ${Rb},${Rb} 0 0 1 ${Wleft},${Rb}`,
    `L ${Wleft},96`,
    `Q ${Wleft},104 ${Wleft + 6},104`,
    `L ${Xc},104`,
    `A ${Rt},${Rt} 0 0 1 ${Xc},148`,
    `L ${Rb},${H}`,
    `A ${Rb},${Rb} 0 0 1 0,${H - Rb}`,
    'Z',
  ].join(' ');
}

export function AreaCoveredScreen({
  onBack,
  theme: propTheme,
}: AreaCoveredScreenProps) {
  const shouldReduceMotion = useReducedMotion();

  // Active theme based on props or stored theme
  const activeTheme = propTheme ?? readStoredUiTheme();
  const isDark = activeTheme === 'dark';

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

  // Dynamic layout measurement to enforce strict two-column sizing
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(360);

  useEffect(() => {
    function updateMeasurements() {
      if (containerRef.current) {
        setContainerWidth(containerRef.current.clientWidth);
      }
    }
    updateMeasurements();
    window.addEventListener('resize', updateMeasurements);
    return () => window.removeEventListener('resize', updateMeasurements);
  }, []);

  const leftZoneWidth = Math.max(
    containerWidth - CONTROL_RAIL_WIDTH - GUTTER_WIDTH,
    180,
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

          {/* Overlaid secondary-screen header — strictly back button, title, and blank spacer */}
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

            <h1 className="truncate px-2 text-center text-[17px] font-semibold leading-tight text-[#E8EAED] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              Area Covered
            </h1>

            {/* Empty spacer maintaining header geometry without unrequested controls */}
            <span aria-hidden="true" className="h-[44px] w-[44px] shrink-0" />
          </header>
        </div>

        {/* Bottom ~30% region: Coverage Summary dock with strictly separated two horizontal zones */}
        <section
          data-area-covered-summary
          aria-label="Coverage Summary"
          className={`relative flex h-[30%] min-h-0 w-full shrink-0 items-center overflow-hidden border-t px-3.5 py-2.5 transition-colors duration-200 ${
            isDark
              ? 'border-[rgba(255,255,255,0.12)] bg-[#242528]'
              : 'border-[rgba(32,33,36,0.12)] bg-[#F4F5F6]'
          }`}
        >
          {/* Main parent container */}
          <div
            ref={containerRef}
            className="relative flex h-[148px] w-full items-stretch"
          >
            {/* 1. LEFT ZONE: Expanding tray body & summary information (strictly bounded by leftZoneWidth) */}
            <div
              data-area-covered-left-zone
              className="relative flex-1 min-w-0 h-full"
            >
              {/* Default Left Summary Information (smoothly fades when tray expands) */}
              <motion.div
                data-area-covered-info-column
                initial={false}
                animate={
                  activeToolbar === 'none'
                    ? { opacity: 1, scale: 1, x: 0 }
                    : { opacity: 0, scale: 0.96, x: -12 }
                }
                transition={transitionConfig}
                className={`flex h-full w-full flex-col justify-between ${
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
            </div>

            {/* GUTTER: Strictly enforces 10dp horizontal separation between left body and right rail */}
            <div
              className="w-[10px] shrink-0"
              style={{ width: GUTTER_WIDTH }}
              aria-hidden="true"
            />

            {/* 2. RIGHT ZONE: Fixed 48dp Control Rail maintaining original button positions & centres */}
            <div
              data-area-covered-control-rail
              className="relative w-[48px] shrink-0 h-full flex flex-col justify-between items-center"
              style={{ width: CONTROL_RAIL_WIDTH }}
            >
              {/* Slot 1: Globe / Map Appearance */}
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
                <button
                  type="button"
                  data-testid="close-mapAppearance"
                  aria-label="Close Map Appearance toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className={`circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    isDark
                      ? 'text-[#E8EAED] hover:bg-[#3C4043]/50 focus-visible:outline-[#E8EAED]'
                      : 'text-[#202124] hover:bg-[#E9ECEF]/50 focus-visible:outline-[#202124]'
                  }`}
                >
                  <X className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
                </button>
              )}

              {/* Slot 2: Layers / Field Intelligence Overlays */}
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
                <button
                  type="button"
                  data-testid="close-layers"
                  aria-label="Close Layers toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className={`circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    isDark
                      ? 'text-[#E8EAED] hover:bg-[#3C4043]/50 focus-visible:outline-[#E8EAED]'
                      : 'text-[#202124] hover:bg-[#E9ECEF]/50 focus-visible:outline-[#202124]'
                  }`}
                >
                  <X className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
                </button>
              )}

              {/* Slot 3: Cube / View and Perspective */}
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
                <button
                  type="button"
                  data-testid="close-view"
                  aria-label="Close View toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className={`circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 ${
                    isDark
                      ? 'text-[#E8EAED] hover:bg-[#3C4043]/50 focus-visible:outline-[#E8EAED]'
                      : 'text-[#202124] hover:bg-[#E9ECEF]/50 focus-visible:outline-[#202124]'
                  }`}
                >
                  <X className="h-5 w-5" strokeWidth={2.4} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* 3. ACTIVE EXPANDED TRAY (Continuous component: Left body → Connecting neck → Circular × tab) */}
            <AnimatePresence initial={false}>
              {activeToolbar !== 'none' ? (
                <motion.div
                  key={`tray-${activeToolbar}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={transitionConfig}
                  className="absolute inset-0 z-20 pointer-events-none"
                >
                  {/* Continuous SVG background containing body, neck, and close tab outline */}
                  <svg
                    className="absolute inset-0 h-full w-full pointer-events-none drop-shadow-[0_4px_16px_rgba(0,0,0,0.3)]"
                    viewBox={`0 0 ${containerWidth} 148`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path
                      d={buildTraySvgPath(containerWidth, 148, activeToolbar)}
                      fill={isDark ? '#28292D' : '#FFFFFF'}
                      stroke={
                        isDark
                          ? 'rgba(255, 255, 255, 0.14)'
                          : 'rgba(32, 33, 36, 0.14)'
                      }
                      strokeWidth="1.2"
                    />
                  </svg>

                  {/* Tray Content Region strictly restricted to leftZoneWidth */}
                  <div
                    className="pointer-events-auto absolute left-0 top-0 bottom-0 flex flex-col justify-center px-2.5 py-2"
                    style={{ width: leftZoneWidth }}
                  >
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
                              className={`flex h-[58px] items-center gap-2.5 rounded-[14px] border px-2.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 ${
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
                              <div className="flex flex-col text-left min-w-0">
                                <span className="text-[12px] font-semibold leading-tight whitespace-nowrap">
                                  {style.label}
                                </span>
                                <span
                                  className={`text-[10px] leading-tight whitespace-nowrap ${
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

                    {/* B. Layers — Middle-Anchored Tray: 5 Overlay Options (zero text truncation) */}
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
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 ${
                              overlayVisibility.routes
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <RouteIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            <span className="whitespace-nowrap shrink-0">Routes</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle Recorded Pins"
                            aria-pressed={overlayVisibility.recordedPins}
                            onClick={() => toggleOverlay('recordedPins')}
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 ${
                              overlayVisibility.recordedPins
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            <span className="whitespace-nowrap shrink-0">Recorded Pins</span>
                          </button>
                        </div>

                        {/* Row 2: Network | House Clusters */}
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            aria-label="Toggle Network"
                            aria-pressed={overlayVisibility.networkStrength}
                            onClick={() => toggleOverlay('networkStrength')}
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 ${
                              overlayVisibility.networkStrength
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <Radio className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            <span className="whitespace-nowrap shrink-0">Network</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle House Clusters"
                            aria-pressed={overlayVisibility.houseClusters}
                            onClick={() => toggleOverlay('houseClusters')}
                            className={`flex h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 ${
                              overlayVisibility.houseClusters
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <Building2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            <span className="whitespace-nowrap shrink-0">House Clusters</span>
                          </button>
                        </div>

                        {/* Row 3: Coverage centered below first two rows */}
                        <div className="flex justify-center">
                          <button
                            type="button"
                            aria-label="Toggle Coverage"
                            aria-pressed={overlayVisibility.coverageAreas}
                            onClick={() => toggleOverlay('coverageAreas')}
                            className={`flex h-[38px] w-1/2 items-center justify-center gap-1.5 rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 ${
                              overlayVisibility.coverageAreas
                                ? isDark
                                  ? 'border-[#E8EAED] bg-[#E8EAED] text-[#202124]'
                                  : 'border-[#202124] bg-[#202124] text-[#FFFFFF]'
                                : isDark
                                  ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043]'
                                  : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF]'
                            }`}
                          >
                            <Shield className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                            <span className="whitespace-nowrap shrink-0">Coverage</span>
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
                            className={`flex h-[42px] items-center justify-center gap-1.5 rounded-[12px] border px-2.5 text-[11px] font-semibold transition-colors duration-150 ${
                              isDark
                                ? 'border-[rgba(255,255,255,0.08)] bg-[#303134] text-[#BDC1C6] hover:bg-[#3C4043] hover:text-[#E8EAED]'
                                : 'border-[rgba(32,33,36,0.08)] bg-[#F1F3F4] text-[#5F6368] hover:bg-[#E9ECEF] hover:text-[#202124]'
                            }`}
                          >
                            <Compass className="h-4 w-4 shrink-0" strokeWidth={2} />
                            <span className="whitespace-nowrap">Reset North</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle Exploded Mode"
                            aria-pressed={explodedMode}
                            onClick={() => setExplodedMode((prev) => !prev)}
                            className={`flex h-[42px] items-center justify-center gap-1.5 rounded-[12px] border px-2.5 text-[11px] font-semibold transition-colors duration-150 ${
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
                            <span className="whitespace-nowrap">Exploded</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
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
