import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Map as MapLibreMap,
  setWorkerUrl,
  type ErrorEvent as MapErrorEvent,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import {
  ArrowLeft,
  Box,
  Building2,
  Clock,
  Compass,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Radio,
  RefreshCw,
  Route as RouteIcon,
  Shield,
  X,
} from 'lucide-react';
import {
  AREA_COVERED_MAP_STYLES,
  AREA_COVERED_PINS,
  AREA_COVERED_SUMMARY,
  type AreaCoveredActiveToolbar,
  type AreaCoveredMapStyleId,
  type AreaCoveredOverlayId,
} from '../../data/analyticsVisualFixtures';
import { DEFAULT_MAP_CAMERA, type MapStyleId } from '../../data/mapVisualConfig';
import { resolveMapStyleSpec } from '../../services/mapProvider';
import { type UiTheme, readStoredUiTheme } from '../../theme/tokens';

setWorkerUrl(maplibreWorkerUrl);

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
const GUTTER_WIDTH = 8;
const RAIL_HEIGHT = 148;
const TAB_RADIUS = 22;
const SQUIRCLE_RADIUS = 24;
const BUNDLED_SATELLITE_BASE = '/assets/map/satellite-base.jpg';

type LiveMapState = 'loading' | 'ready' | 'fallback';

function mapAreaStyleToProviderStyle(
  styleId: AreaCoveredMapStyleId,
): MapStyleId {
  if (styleId === 'street') return 'street';
  if (styleId === 'terrain') return 'heat';
  return 'satellite';
}

/**
 * Builds one continuous SVG silhouette: left squircle tray body → full-reach
 * connecting neck across the 8dp gutter → circular close tab centred directly
 * inside the selected slot of the 48dp right control rail.
 */
function buildTraySvgPath(
  containerWidth: number,
  containerHeight: number,
  anchor: 'mapAppearance' | 'layers' | 'view',
): string {
  const W = Math.max(containerWidth, 260);
  const H = containerHeight;
  const Wleft = W - CONTROL_RAIL_WIDTH - GUTTER_WIDTH;
  const Xc = W - CONTROL_RAIL_WIDTH / 2;
  const Rb = SQUIRCLE_RADIUS;
  const Rt = TAB_RADIUS;

  if (anchor === 'layers') {
    // Symmetrical middle-anchored tray (centred around Y = 74)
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
    // Top-anchored tray (top edge straight with Globe slot Y = 0)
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

  // Bottom-anchored tray (bottom edge straight with Cube slot Y = 148)
  return [
    `M 0,${Rb}`,
    `A ${Rb},${Rb} 0 0 1 ${Rb},0`,
    `L ${Wleft - Rb},0`,
    `A ${Rb},${Rb} 0 0 1 ${Wleft},${Rb}`,
    `L ${Wleft},96`,
    `Q ${Wleft},104 ${Wleft + 6},104`,
    `L ${Xc},104`,
    `A ${Rt},${Rt} 0 0 1 ${Xc},${H}`,
    `L ${Rb},${H}`,
    `A ${Rb},${Rb} 0 0 1 0,${H - Rb}`,
    'Z',
  ].join(' ');
}

function MapStyleMiniSwatch({ styleId }: { styleId: AreaCoveredMapStyleId }) {
  if (styleId === 'satellite') {
    return (
      <svg
        viewBox="0 0 28 24"
        className="h-6 w-7 shrink-0 rounded-[6px] border border-black/15"
        aria-hidden="true"
      >
        <rect width="28" height="24" fill="#5D6F52" />
        <path d="M0 15 C8 11, 16 19, 28 12 L28 24 L0 24 Z" fill="#8C836E" />
        <path d="M0 8 L28 18" stroke="#CFC8B7" strokeWidth="1.8" />
        <path d="M16 0 L10 24" stroke="#C4BDAE" strokeWidth="1.4" />
      </svg>
    );
  }
  if (styleId === 'terrain') {
    return (
      <svg
        viewBox="0 0 28 24"
        className="h-6 w-7 shrink-0 rounded-[6px] border border-black/15"
        aria-hidden="true"
      >
        <rect width="28" height="24" fill="#8E8D86" />
        <path d="M0 14 Q9 7, 18 13 T28 9" fill="none" stroke="#B7B5AC" strokeWidth="1.5" />
        <path d="M0 19 Q10 12, 19 17 T28 14" fill="none" stroke="#D2D0C8" strokeWidth="1.4" />
        <path d="M0 8 Q11 2, 20 7 T28 4" fill="none" stroke="#6E6D66" strokeWidth="1.2" />
      </svg>
    );
  }
  if (styleId === 'street') {
    return (
      <svg
        viewBox="0 0 28 24"
        className="h-6 w-7 shrink-0 rounded-[6px] border border-black/15"
        aria-hidden="true"
      >
        <rect width="28" height="24" fill="#BFC7C4" />
        <path d="M0 6 L28 17" stroke="#5F6B68" strokeWidth="1.6" />
        <path d="M14 0 L14 24" stroke="#4D5754" strokeWidth="1.8" />
        <path d="M0 18 L28 8" stroke="#7A8683" strokeWidth="1.2" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 28 24"
      className="h-6 w-7 shrink-0 rounded-[6px] border border-white/15"
      aria-hidden="true"
    >
      <rect width="28" height="24" fill="#2A2D31" />
      <path d="M0 8 L28 18" stroke="#4D5156" strokeWidth="1.6" />
      <path d="M12 0 L16 24" stroke="#5F6368" strokeWidth="1.8" />
      <path d="M0 18 L28 6" stroke="#3C4043" strokeWidth="1.2" />
    </svg>
  );
}

export function AreaCoveredScreen({
  onBack,
  theme: propTheme,
}: AreaCoveredScreenProps) {
  const shouldReduceMotion = useReducedMotion();
  const activeTheme = propTheme ?? readStoredUiTheme();

  // Mutually exclusive toolbar tray state
  const [activeToolbar, setActiveToolbar] =
    useState<AreaCoveredActiveToolbar>('none');

  // Map appearance
  const [mapStyle, setMapStyle] = useState<AreaCoveredMapStyleId>('default');

  // Independent overlay toggles
  const [overlayVisibility, setOverlayVisibility] = useState<
    Record<AreaCoveredOverlayId, boolean>
  >({
    routes: true,
    recordedPins: true,
    networkStrength: false,
    houseClusters: false,
    coverageAreas: true,
  });

  // View / perspective
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [explodedMode, setExplodedMode] = useState(false);

  // Selected checkpoint pin (1-5)
  const [selectedPinNumber, setSelectedPinNumber] = useState<number | null>(
    null,
  );

  // Real MapLibre GL JS engine state + safe bundled imagery fallback
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const styleSigRef = useRef('');
  const [mapReady, setMapReady] = useState(false);
  const [liveMapState, setLiveMapState] = useState<LiveMapState>('loading');
  const [fallbackImageFailed, setFallbackImageFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  // Strict two-column width tracking via ResizeObserver
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(336);

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const updateWidth = () => {
      if (node.clientWidth > 0) {
        setContainerWidth(node.clientWidth);
      }
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(node);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const leftZoneWidth = Math.max(
    containerWidth - CONTROL_RAIL_WIDTH - GUTTER_WIDTH,
    180,
  );

  // Initialize existing MapLibre GL JS engine once inside the map region
  useEffect(() => {
    const host = mapHostRef.current;
    if (!host) return;

    let disposed = false;
    let instance: MapLibreMap | null = null;
    styleSigRef.current = '';
    setLiveMapState('loading');

    try {
      instance = new MapLibreMap({
        container: host,
        style: {
          version: 8,
          sources: {},
          layers: [
            {
              id: 'area-covered-init-bg',
              type: 'background',
              paint: {
                'background-color':
                  activeTheme === 'dark' ? '#202124' : '#E5E8EC',
              },
            },
          ],
        },
        center: DEFAULT_MAP_CAMERA.center,
        zoom: DEFAULT_MAP_CAMERA.zoom,
        bearing: DEFAULT_MAP_CAMERA.bearing,
        pitch: 0,
        maxPitch: 60,
        attributionControl: false,
      });

      mapInstanceRef.current = instance;

      const handleLoad = () => {
        if (disposed) return;
        setMapReady(true);
      };

      const handleIdle = () => {
        if (disposed) return;
        setLiveMapState((prev) => (prev === 'fallback' ? prev : 'ready'));
      };

      const handleError = (event: MapErrorEvent) => {
        if (disposed) return;
        const msg = event?.error instanceof Error ? event.error.message : '';
        if (
          msg.includes('Failed to fetch') ||
          msg.includes('NetworkError') ||
          msg.includes('401') ||
          msg.includes('403') ||
          msg.includes('WebGL')
        ) {
          setLiveMapState('fallback');
        }
      };

      instance.on('load', handleLoad);
      instance.on('idle', handleIdle);
      instance.on('error', handleError);
      setMapReady(true);
    } catch {
      if (!disposed) {
        setLiveMapState('fallback');
      }
    }

    // If tiles stall completely in offline/restricted contexts, surface the bundled base imagery cleanly
    const timeoutId = window.setTimeout(() => {
      if (!disposed) {
        setLiveMapState((prev) => (prev === 'loading' ? 'fallback' : prev));
      }
    }, 6500);

    return () => {
      disposed = true;
      window.clearTimeout(timeoutId);
      mapInstanceRef.current = null;
      setMapReady(false);
      instance?.remove();
    };
    // Re-init only on explicit retry
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  // Apply real supported MapLibre styles when style or theme changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;

    let cancelled = false;
    const providerStyle = mapAreaStyleToProviderStyle(mapStyle);
    const sig = `${providerStyle}:${activeTheme}:${viewMode}:${retryNonce}`;
    if (styleSigRef.current === sig) return;

    resolveMapStyleSpec({
      styleId: providerStyle,
      theme: activeTheme,
      viewMode,
      baseMapVisible: true,
    }).then((result) => {
      if (cancelled || !mapInstanceRef.current) return;
      if (!result.ready) {
        setLiveMapState('fallback');
        return;
      }

      const center = map.getCenter();
      const zoom = map.getZoom();
      const bearing = map.getBearing();
      const pitch = map.getPitch();

      styleSigRef.current = sig;
      map.setStyle(result.style, { diff: false });
      map.once('style.load', () => {
        if (cancelled || !mapInstanceRef.current) return;
        map.jumpTo({ center, zoom, bearing, pitch });
        setLiveMapState('ready');
      });
    });

    return () => {
      cancelled = true;
    };
  }, [mapStyle, activeTheme, viewMode, mapReady, retryNonce]);

  // Sync 2D Flat / 3D Tilt / Exploded camera pitch on the real MapLibre map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;
    const targetPitch = explodedMode ? 52 : viewMode === '3d' ? 48 : 0;
    if (Math.abs(map.getPitch() - targetPitch) < 1) return;
    map.easeTo({ pitch: targetPitch, duration: 280, essential: true });
  }, [viewMode, explodedMode, mapReady]);

  const handleResetOrientation = useCallback(() => {
    setViewMode('2d');
    setExplodedMode(false);
    const map = mapInstanceRef.current;
    if (map && mapReady) {
      map.easeTo({ bearing: 0, pitch: 0, duration: 260, essential: true });
    }
  }, [mapReady]);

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

  function handleMapClick() {
    if (activeToolbar !== 'none') {
      setActiveToolbar('none');
    }
  }

  const fallbackFilterClass =
    mapStyle === 'street'
      ? 'grayscale brightness-[0.88] contrast-[1.15]'
      : mapStyle === 'terrain'
        ? 'sepia-[0.25] brightness-[0.82] contrast-[1.12]'
        : mapStyle === 'satellite'
          ? 'brightness-[0.9] contrast-[1.06] saturate-[1.08]'
          : activeTheme === 'dark'
            ? 'brightness-[0.72] contrast-[1.08] saturate-[0.78]'
            : 'brightness-[0.92] contrast-[1.05] saturate-[0.9]';

  const fallbackTilt = explodedMode
    ? 'perspective(900px) rotateX(24deg) scale(1.12)'
    : viewMode === '3d'
      ? 'perspective(900px) rotateX(18deg) scale(1.1)'
      : undefined;

  const hasIllustrativeOverlayActive =
    overlayVisibility.networkStrength || overlayVisibility.houseClusters;

  const transitionConfig = shouldReduceMotion
    ? { duration: 0.05 }
    : { duration: 0.21, ease: 'easeOut' as const };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Area Covered"
      className="fixed inset-0 z-40 flex flex-col items-center justify-start bg-black/50 pt-[calc(var(--safe-top)+12px)] pb-[calc(var(--safe-bottom)+12px)] pl-[calc(var(--safe-left)+12px)] pr-[calc(var(--safe-right)+12px)] min-[412px]:p-[calc(16px)] backdrop-blur-[2px]"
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
        className="squircle-panel flex h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-24px)] min-[412px]:h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-32px)] w-full max-w-[440px] flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        {/* Expansive Map Region (fills remaining height above the compact summary dock) */}
        <div
          data-area-covered-map-region
          onClick={handleMapClick}
          className="relative min-h-0 flex-1 w-full overflow-hidden bg-[var(--clipmax-bg-main)]"
        >
          {/* Real MapLibre GL JS Canvas (wrapped so .maplibregl-map { position: relative } stays inside the map box) */}
          <div className="pointer-events-auto absolute inset-0 z-0 h-full w-full overflow-hidden">
            <div
              ref={mapHostRef}
              aria-label="Interactive coverage map"
              className="h-full w-full"
            />
          </div>

          {/* Safe bundled geographic base imagery shown only if live map tiles/WebGL are unavailable */}
          {liveMapState !== 'ready' ? (
            <div
              data-area-covered-fallback-map
              className="pointer-events-none absolute inset-0 z-[1] overflow-hidden bg-[var(--clipmax-bg-main)]"
            >
              {!fallbackImageFailed ? (
                <div
                  className={`h-full w-full transition-[filter,transform] duration-300 ease-out ${fallbackFilterClass}`}
                  style={{
                    transform: fallbackTilt,
                    transformOrigin: '50% 60%',
                  }}
                >
                  <img
                    src={BUNDLED_SATELLITE_BASE}
                    alt="Sacramento Valley satellite base imagery"
                    referrerPolicy="no-referrer"
                    onError={() => setFallbackImageFailed(true)}
                    className="h-full w-full object-cover select-none"
                  />
                </div>
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-[var(--clipmax-fg-muted)]">
                  <MapPin className="h-7 w-7 opacity-60" strokeWidth={1.6} aria-hidden="true" />
                  <p className="text-[13px] font-medium text-[var(--clipmax-fg-primary)]">
                    Map imagery unavailable
                  </p>
                  <p className="text-[11.5px] leading-relaxed">
                    Check your network connection or retry loading live map tiles.
                  </p>
                </div>
              )}

              {/* Subtle scrim for crisp header & overlay legibility */}
              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/55 via-black/22 to-transparent"
              />
            </div>
          ) : null}

          {/* Restrained neutral cartographic overlays (explicitly illustrative, no neon colors) */}
          <div className="pointer-events-none absolute inset-0 z-[2]">
            {/* Exploded Mode Spatial Stack Indicator */}
            {explodedMode ? (
              <div
                data-area-covered-exploded-planes
                className="absolute inset-x-4 bottom-12 z-10 flex flex-col gap-1.5"
              >
                {EXPLODED_LAYERS_SPEC.map((layer) => (
                  <div
                    key={layer.order}
                    className="flex items-center justify-between rounded-[10px] border border-[rgba(255,255,255,0.16)] bg-[#202124]/82 px-3 py-1.5 backdrop-blur-sm"
                  >
                    <span className="font-mono-tabular text-[10px] font-medium text-[#9AA0A6]">
                      Layer {layer.order}
                    </span>
                    <span className="text-[11.5px] font-medium text-[#E8EAED]">
                      {layer.label}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Coverage Areas boundary (neutral restrained dashed perimeter) */}
            {overlayVisibility.coverageAreas && !explodedMode ? (
              <svg
                data-area-covered-overlay="coverageAreas"
                className="absolute inset-0 h-full w-full"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <polygon
                  points="20,20 77,23 82,66 59,82 23,75"
                  fill="rgba(232, 234, 237, 0.12)"
                  stroke="rgba(232, 234, 237, 0.78)"
                  strokeWidth="0.65"
                  strokeDasharray="2.4 1.8"
                />
              </svg>
            ) : null}

            {/* Routes polyline */}
            {overlayVisibility.routes && !explodedMode ? (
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
                  stroke="rgba(32, 33, 36, 0.65)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <polyline
                  points="33.5,27.14 31.5,46.67 62.5,43.33 55.5,64.76 74.5,57.62"
                  fill="none"
                  stroke="#E8EAED"
                  strokeWidth="0.85"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : null}

            {/* Network Strength (neutral concentric rings — preview state only) */}
            {overlayVisibility.networkStrength && !explodedMode ? (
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
                  r="9"
                  fill="rgba(232, 234, 237, 0.08)"
                  stroke="rgba(232, 234, 237, 0.45)"
                  strokeWidth="0.5"
                />
                <circle
                  cx="33.5"
                  cy="27.14"
                  r="16"
                  fill="none"
                  stroke="rgba(232, 234, 237, 0.28)"
                  strokeWidth="0.45"
                  strokeDasharray="1.5 1.5"
                />
                <circle
                  cx="62.5"
                  cy="43.33"
                  r="11"
                  fill="rgba(232, 234, 237, 0.08)"
                  stroke="rgba(232, 234, 237, 0.45)"
                  strokeWidth="0.5"
                />
              </svg>
            ) : null}

            {/* House Clusters markers (neutral charcoal/light markers) */}
            {overlayVisibility.houseClusters && !explodedMode ? (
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
                ].map((cluster, idx) => (
                  <div
                    key={idx}
                    className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#202124] bg-[#E8EAED] shadow-[0_2px_6px_rgba(0,0,0,0.45)]"
                    style={{ left: cluster.x, top: cluster.y }}
                  />
                ))}
              </div>
            ) : null}

            {/* Recorded Pins (interactive checkpoints 1-5) */}
            {overlayVisibility.recordedPins && !explodedMode
              ? AREA_COVERED_PINS.map((pin) => {
                  const isSelected = selectedPinNumber === pin.number;
                  return (
                    <button
                      key={pin.number}
                      type="button"
                      aria-label={`Geographic pin ${pin.number}: ${pin.areaLabel}`}
                      aria-pressed={isSelected}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedPinNumber(isSelected ? null : pin.number);
                      }}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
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
                        className="drop-shadow-[0_3px_6px_rgba(0,0,0,0.55)]"
                      >
                        <path
                          d="M14 0C6.268 0 0 6.268 0 14C0 24.5 14 34 14 34C14 34 28 24.5 28 14C28 6.268 21.732 0 14 0Z"
                          fill={isSelected ? '#E8EAED' : '#303134'}
                          stroke={isSelected ? '#202124' : '#E8EAED'}
                          strokeWidth="1.6"
                        />
                        <text
                          x="14"
                          y="17"
                          textAnchor="middle"
                          fill={isSelected ? '#202124' : '#E8EAED'}
                          fontSize="11"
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

          {/* Restrained top legibility scrim for overlaid header on live satellite/street tiles */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-20 bg-gradient-to-b from-[#202124]/65 via-[#202124]/25 to-transparent"
          />

          {/* Floating Overlaid Secondary-Screen Header — Back button & centered title fixed over top of map */}
          <header
            data-area-covered-header
            className="pointer-events-none absolute inset-x-0 top-0 z-20 grid grid-cols-[44px_1fr_44px] items-center px-3.5 pt-3.5 pb-2"
          >
            <button
              type="button"
              data-testid="area-covered-back"
              aria-label="Back to Analytics"
              onClick={onBack}
              className="circle-control pointer-events-auto flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[rgba(255,255,255,0.14)] bg-[#303134]/95 text-[#E8EAED] shadow-[0_4px_14px_rgba(0,0,0,0.32)] transition-colors duration-150 hover:bg-[#3C4043] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
            </button>

            <h1 className="truncate px-2 text-center text-[17px] font-semibold leading-tight text-[#E8EAED] drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              Area Covered
            </h1>

            <span aria-hidden="true" className="h-[44px] w-[44px] shrink-0" />
          </header>

          {/* Bottom Map Status Bar — anchored cleanly over the lower edge of the map */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-2 px-3 pb-2.5">
            {liveMapState === 'loading' ? (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(255,255,255,0.14)] bg-[#202124]/82 px-2.5 py-1 text-[11px] font-medium text-[#E8EAED] backdrop-blur-sm"
              >
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} aria-hidden="true" />
                <span>Loading map…</span>
              </div>
            ) : liveMapState === 'fallback' ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setFallbackImageFailed(false);
                  setRetryNonce((n) => n + 1);
                }}
                className="pointer-events-auto inline-flex min-h-[28px] items-center gap-1.5 rounded-full border border-[rgba(255,255,255,0.16)] bg-[#202124]/82 px-2.5 py-1 text-[11px] font-medium text-[#E8EAED] backdrop-blur-sm transition-colors hover:bg-[#303134]"
              >
                <RefreshCw className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
                <span>Base imagery · Retry live map</span>
              </button>
            ) : (
              <span aria-hidden="true" />
            )}

            {hasIllustrativeOverlayActive ? (
              <span className="truncate rounded-full border border-[rgba(255,255,255,0.14)] bg-[#202124]/82 px-2.5 py-1 text-[10.5px] font-medium text-[#E8EAED] backdrop-blur-sm">
                Preview overlay · No live telemetry
              </span>
            ) : null}
          </div>
        </div>

        {/* Docked Coverage Summary Panel — compact height, strictly separated 2-column layout */}
        <section
          data-area-covered-summary
          aria-label="Coverage Summary"
          className="relative flex w-full shrink-0 items-center overflow-hidden border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-3 py-3 min-[412px]:px-3.5"
        >
          <div
            ref={containerRef}
            className="relative flex h-[148px] w-full items-stretch"
          >
            {/* LEFT ZONE: Summary Info (fades cleanly when any toolbar tray expands) */}
            <div
              data-area-covered-left-zone
              className="relative h-full min-w-0 flex-1"
            >
              <motion.div
                data-area-covered-info-column
                initial={false}
                animate={
                  activeToolbar === 'none'
                    ? { opacity: 1, scale: 1, x: 0 }
                    : { opacity: 0, scale: 0.97, x: -10 }
                }
                transition={transitionConfig}
                className={`flex h-full w-full flex-col justify-between ${
                  activeToolbar !== 'none' ? 'pointer-events-none' : ''
                }`}
              >
                <h2 className="truncate text-[14px] font-semibold leading-tight tracking-[-0.01em] text-[var(--clipmax-fg-primary)]">
                  {AREA_COVERED_SUMMARY.heading}
                </h2>

                <div className="mt-1 grid grid-cols-2 gap-2">
                  <div className="flex h-[56px] flex-col items-center justify-center rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2 py-1.5 text-center">
                    <div className="flex items-baseline justify-center gap-1.5">
                      <span className="font-mono-tabular text-[19px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                        {AREA_COVERED_SUMMARY.routesCount}
                      </span>
                      <span className="font-mono-tabular text-[10.5px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                        {AREA_COVERED_SUMMARY.routesSubreadout}
                      </span>
                    </div>
                    <span className="mt-1 truncate text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                      Routes
                    </span>
                  </div>

                  <div className="flex h-[56px] flex-col items-center justify-center rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2 py-1.5 text-center">
                    <span className="font-mono-tabular text-[19px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                      {AREA_COVERED_SUMMARY.areasVisitedCount}
                    </span>
                    <span className="mt-1 truncate text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                      Areas Visited
                    </span>
                  </div>
                </div>

                <div className="mt-1.5 grid h-[52px] grid-cols-[minmax(0,1fr)_1px_minmax(0,1fr)] items-center gap-2 rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-2">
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
            </div>

            {/* GUTTER: Fixed 8dp separation between left tray body and right control rail */}
            <div
              style={{ width: GUTTER_WIDTH }}
              className="shrink-0"
              aria-hidden="true"
            />

            {/* RIGHT ZONE: Fixed 48dp Control Rail preserving original button centres */}
            <div
              data-area-covered-control-rail
              style={{ width: CONTROL_RAIL_WIDTH }}
              className="relative flex h-full shrink-0 flex-col items-center justify-between"
            >
              {/* Slot 1: Globe / Map Appearance */}
              {activeToolbar !== 'mapAppearance' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-globe"
                  aria-label="Map Appearance"
                  aria-expanded={false}
                  onClick={() => setActiveToolbar('mapAppearance')}
                  className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Globe className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="close-mapAppearance"
                  aria-label="Close Map Appearance toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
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
                  className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Layers className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="close-layers"
                  aria-label="Close Layers toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                </button>
              )}

              {/* Slot 3: Cube / View & Perspective */}
              {activeToolbar !== 'view' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-cube"
                  aria-label="View / 3D"
                  aria-expanded={false}
                  onClick={() => setActiveToolbar('view')}
                  className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Box className="h-[19px] w-[19px]" strokeWidth={1.8} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="close-view"
                  aria-label="Close View toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* ACTIVE EXPANDED TRAY: Continuous squircle → neck → integrated × tab */}
            <AnimatePresence initial={false}>
              {activeToolbar !== 'none' ? (
                <motion.div
                  key={`tray-${activeToolbar}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={transitionConfig}
                  className="pointer-events-none absolute inset-0 z-20"
                >
                  <svg
                    className="pointer-events-none absolute inset-0 h-full w-full drop-shadow-[0_4px_14px_rgba(0,0,0,0.22)]"
                    viewBox={`0 0 ${containerWidth} ${RAIL_HEIGHT}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path
                      d={buildTraySvgPath(
                        containerWidth,
                        RAIL_HEIGHT,
                        activeToolbar,
                      )}
                      style={{
                        fill: 'var(--clipmax-surface-primary)',
                        stroke: 'var(--clipmax-border-control)',
                      }}
                      strokeWidth="1.2"
                    />
                  </svg>

                  {/* Tray Content strictly inside leftZoneWidth */}
                  <div
                    className="pointer-events-auto absolute top-0 bottom-0 left-0 flex flex-col justify-center overflow-hidden px-2.5 py-2.5"
                    style={{ width: leftZoneWidth }}
                  >
                    {/* A. Globe — Top-Anchored 2×2 Map Appearance Grid */}
                    {activeToolbar === 'mapAppearance' ? (
                      <div
                        data-tray-content="mapAppearance"
                        className="grid h-full w-full grid-cols-2 gap-2"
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
                                className={`flex h-full items-center gap-1.5 overflow-hidden rounded-[14px] border px-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                                  isSelected
                                    ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
                                }`}
                              >
                                <MapStyleMiniSwatch styleId={style.id} />
                                <div className="flex min-w-0 flex-col text-left">
                                  <span className="whitespace-nowrap text-[11.5px] font-semibold leading-tight">
                                    {style.label}
                                  </span>
                                  <span
                                    className={`whitespace-nowrap text-[9.5px] leading-tight ${
                                      isSelected
                                        ? 'opacity-75'
                                        : 'text-[var(--clipmax-fg-muted)]'
                                    }`}
                                  >
                                    {style.id === 'satellite'
                                      ? 'Imagery'
                                      : style.id === 'terrain'
                                        ? 'Density'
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

                    {/* B. Layers — Middle-Anchored 2×2 + Centred 5th Option (zero clipping at 360px & 412px) */}
                    {activeToolbar === 'layers' ? (
                      <div
                        data-tray-content="layers"
                        className="flex h-full w-full flex-col justify-between"
                      >
                        {/* Row 1: Routes | Recorded Pins (proportional widths so both fit comfortably) */}
                        <div className="grid grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] gap-1.5">
                          <button
                            type="button"
                            aria-label="Toggle Routes"
                            aria-pressed={overlayVisibility.routes}
                            onClick={() => toggleOverlay('routes')}
                            className={`flex h-[38px] items-center justify-center gap-1 overflow-hidden rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                              overlayVisibility.routes
                                ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                            }`}
                          >
                            <RouteIcon className="h-[13px] w-[13px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                            <span className="whitespace-nowrap">Routes</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle Recorded Pins"
                            aria-pressed={overlayVisibility.recordedPins}
                            onClick={() => toggleOverlay('recordedPins')}
                            className={`flex h-[38px] items-center justify-center gap-1 overflow-hidden rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                              overlayVisibility.recordedPins
                                ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                            }`}
                          >
                            <MapPin className="h-[13px] w-[13px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                            <span className="whitespace-nowrap">Recorded Pins</span>
                          </button>
                        </div>

                        {/* Row 2: Network | House Clusters */}
                        <div className="grid grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)] gap-1.5">
                          <button
                            type="button"
                            aria-label="Toggle Network"
                            aria-pressed={overlayVisibility.networkStrength}
                            onClick={() => toggleOverlay('networkStrength')}
                            className={`flex h-[38px] items-center justify-center gap-1 overflow-hidden rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                              overlayVisibility.networkStrength
                                ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                            }`}
                          >
                            <Radio className="h-[13px] w-[13px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                            <span className="whitespace-nowrap">Network</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle House Clusters"
                            aria-pressed={overlayVisibility.houseClusters}
                            onClick={() => toggleOverlay('houseClusters')}
                            className={`flex h-[38px] items-center justify-center gap-1 overflow-hidden rounded-[12px] border px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                              overlayVisibility.houseClusters
                                ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                            }`}
                          >
                            <Building2 className="h-[13px] w-[13px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                            <span className="whitespace-nowrap">House Clusters</span>
                          </button>
                        </div>

                        {/* Row 3: Coverage centred */}
                        <div className="flex justify-center">
                          <button
                            type="button"
                            aria-label="Toggle Coverage"
                            aria-pressed={overlayVisibility.coverageAreas}
                            onClick={() => toggleOverlay('coverageAreas')}
                            className={`flex h-[38px] w-[52%] min-w-[112px] items-center justify-center gap-1 overflow-hidden rounded-[12px] border px-2.5 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                              overlayVisibility.coverageAreas
                                ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                            }`}
                          >
                            <Shield className="h-[13px] w-[13px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                            <span className="whitespace-nowrap">Coverage</span>
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* C. Cube — Bottom-Anchored View & Perspective Controls */}
                    {activeToolbar === 'view' ? (
                      <div
                        data-tray-content="view"
                        className="flex h-full w-full flex-col justify-between py-0.5"
                      >
                        <div className="flex h-[58px] items-center justify-between gap-2 rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-2.5">
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Box
                              className="h-4 w-4 text-[var(--clipmax-fg-muted)]"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="whitespace-nowrap text-[12px] font-semibold text-[var(--clipmax-fg-primary)]">
                              View
                            </span>
                          </div>

                          <div
                            role="group"
                            aria-label="Perspective view mode"
                            className="inline-flex h-[36px] shrink-0 items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] p-0.5"
                          >
                            <button
                              type="button"
                              aria-pressed={viewMode === '2d'}
                              onClick={() => setViewMode('2d')}
                              className={`h-[30px] whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                                viewMode === '2d'
                                  ? 'bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                  : 'text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                              }`}
                            >
                              2D Flat
                            </button>
                            <button
                              type="button"
                              aria-pressed={viewMode === '3d'}
                              onClick={() => setViewMode('3d')}
                              className={`h-[30px] whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                                viewMode === '3d'
                                  ? 'bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                  : 'text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                              }`}
                            >
                              3D Tilt
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            aria-label="Reset North"
                            onClick={handleResetOrientation}
                            className="flex h-[46px] items-center justify-center gap-1.5 overflow-hidden rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-2 text-[12px] font-medium text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                          >
                            <Compass className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                            <span className="whitespace-nowrap">Reset North</span>
                          </button>

                          <button
                            type="button"
                            aria-label="Toggle Exploded Mode"
                            aria-pressed={explodedMode}
                            onClick={() => setExplodedMode((prev) => !prev)}
                            className={`flex h-[46px] items-center justify-center gap-1.5 overflow-hidden rounded-[14px] border px-2 text-[12px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
                              explodedMode
                                ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] text-[var(--clipmax-cta-inverted-fg)]'
                                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
                            }`}
                          >
                            <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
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
