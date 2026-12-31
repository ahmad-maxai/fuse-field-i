import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Map as MapLibreMap,
  type ErrorEvent as MapErrorEvent,
  type MapMouseEvent,
} from 'maplibre-gl';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  Box,
  Clock,
  Compass,
  Globe,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  AREA_COVERED_MAP_STYLES,
  readStoredAreaCoveredMapStyle,
  writeStoredAreaCoveredMapStyle,
  type AreaCoveredMapStyleId,
} from '../../data/analyticsVisualFixtures';
import {
  DEFAULT_MAP_CAMERA,
  INITIAL_EXPLODED_LAYER_VISIBILITY,
  type ExplodedLayerId,
} from '../../data/mapVisualConfig';
import {
  formatAnalyticsDistance,
  formatLastActivityLabel,
  type AnalyticsComputationResult,
  type VisitedAreaCellGeoJson,
} from '../../services/analyticsEngine';
import {
  buildFieldPinsGeoJson,
  type FieldPinGeoJson,
  type FieldPinRecord,
} from '../../services/fieldPins';
import {
  inspectGeographicLocation,
  type GeographicInspectionResult,
} from '../../services/geographicInspection';
import type { SessionRouteGeoJson } from '../../services/gpsRecording';
import {
  buildHouseClustersGeoJson,
  findInspectableHouseClusterItem,
  type HouseClusterGeoJson,
} from '../../services/houseClusters';
import {
  computeExplodedStackBounds,
} from '../../services/exploded3dScene';
import type { DeviceLocationFix } from '../../services/locationService';
import { resolveAreaCoveredMapStyleSpec } from '../../services/mapProvider';
import type { NetworkStrengthGeoJson } from '../../services/networkMonitoring';
import type { ScreenPoint, SpatialGeoBounds } from '../../services/spatialLayers';
import { readStoredUiTheme, type UiTheme } from '../../theme/tokens';
import { FloatingSurface } from '../ui';
import { Exploded3DViewport } from './Exploded3DViewport';
import { ExplodedInspectionOverlay } from './ExplodedInspectionOverlay';

const BUNDLED_SATELLITE_BASE = '/assets/map/satellite-base.jpg';

const AC_COVERAGE_SOURCE_ID = 'ac-coverage-source';
const AC_COVERAGE_FILL_LAYER_ID = 'ac-coverage-fill';
const AC_COVERAGE_OUTLINE_LAYER_ID = 'ac-coverage-outline';

const AC_ROUTES_SOURCE_ID = 'ac-routes-source';
const AC_ROUTES_CASING_LAYER_ID = 'ac-routes-casing';
const AC_ROUTES_COMPLETED_LAYER_ID = 'ac-routes-completed';
const AC_ROUTES_ACTIVE_LAYER_ID = 'ac-routes-active';
const AC_ROUTES_INTERRUPTED_LAYER_ID = 'ac-routes-interrupted';
const AC_ROUTES_POINTS_LAYER_ID = 'ac-routes-points';

const AC_NETWORK_SOURCE_ID = 'ac-network-source';
const AC_NETWORK_HEATMAP_LAYER_ID = 'ac-network-heatmap';
const AC_NETWORK_POINTS_LAYER_ID = 'ac-network-points';
const AC_NETWORK_UNMEASURED_LAYER_ID = 'ac-network-unmeasured';

const AC_CLUSTERS_SOURCE_ID = 'ac-clusters-source';
const AC_CLUSTERS_SINGLE_LAYER_ID = 'ac-clusters-single';
const AC_CLUSTERS_UNGROUPED_LAYER_ID = 'ac-clusters-ungrouped';
const AC_CLUSTERS_CIRCLES_LAYER_ID = 'ac-clusters-circles';
const AC_CLUSTERS_COUNT_LAYER_ID = 'ac-clusters-count';

const AC_PINS_SOURCE_ID = 'ac-pins-source';
const AC_PINS_WAYPOINT_LAYER_ID = 'ac-pins-waypoint';
const AC_PINS_OBSERVATION_LAYER_ID = 'ac-pins-observation';
const AC_PINS_QUICK_CAPTURE_LAYER_ID = 'ac-pins-quick-capture';

type LiveMapState = 'loading' | 'ready' | 'fallback';

export type AreaCoveredActiveToolbar = 'none' | 'mapAppearance' | 'view';

export interface AreaCoveredScreenProps {
  onBack: () => void;
  theme?: UiTheme;
  analytics: AnalyticsComputationResult;
  deviceLocation?: DeviceLocationFix | null;
  activeFilterLabel?: string | null;
  nowMs?: number;
}

const RAIL_HEIGHT = 148;
const CONTROL_RAIL_WIDTH = 48;
const GUTTER_WIDTH = 8;
const SQUIRCLE_RADIUS = 18;
const TAB_RADIUS = 22;
const LONG_PRESS_DURATION_MS = 450;
const LONG_PRESS_MOVE_TOLERANCE_PX = 8;

type SelectedAreaSelection =
  | { kind: 'pin'; pin: FieldPinRecord }
  | { kind: 'cluster'; featureId: string; label: string; sublabel: string };

interface InspectionTargetCoords {
  latitude: number;
  longitude: number;
  locationName: string | null;
}

function buildTraySvgPath(
  W: number,
  H: number,
  anchor: Exclude<AreaCoveredActiveToolbar, 'none'>,
): string {
  const Wleft = W - CONTROL_RAIL_WIDTH - GUTTER_WIDTH;
  const Xc = W - CONTROL_RAIL_WIDTH / 2;
  const Rb = SQUIRCLE_RADIUS;
  const Rt = TAB_RADIUS;

  if (anchor === 'mapAppearance') {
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
        <rect width="28" height="24" fill="#465A43" />
        <path
          d="M0 15 C8 11, 16 19, 28 12 L28 24 L0 24 Z"
          fill="#6C6A54"
        />
        <path d="M0 8 L28 18" stroke="#D5D2C7" strokeWidth="1.6" />
        <path d="M16 0 L10 24" stroke="#B7B3A4" strokeWidth="1.3" />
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
        <rect width="28" height="24" fill="#C9C5B5" />
        <path
          d="M0 17 Q7 10, 15 15 T28 11"
          fill="none"
          stroke="#6A6A58"
          strokeWidth="1.5"
        />
        <path
          d="M0 21 Q9 14, 18 18 T28 15"
          fill="none"
          stroke="#4F4F40"
          strokeWidth="1.3"
        />
        <path
          d="M0 9 Q10 3, 19 8 T28 5"
          fill="none"
          stroke="#8D8B78"
          strokeWidth="1.2"
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 28 24"
      className="h-6 w-7 shrink-0 rounded-[6px] border border-white/15"
      aria-hidden="true"
    >
      <rect width="28" height="24" fill="#1D2025" />
      <path d="M0 14 L28 10" stroke="#373C44" strokeWidth="1.3" />
      <circle cx="11" cy="11" r="6.5" fill="rgba(52, 168, 83, 0.36)" />
      <circle cx="11" cy="11" r="3.4" fill="#34A853" />
      <circle cx="19" cy="15" r="5" fill="rgba(251, 188, 4, 0.42)" />
      <circle cx="19" cy="15" r="2.2" fill="#FBBC04" />
    </svg>
  );
}

function queryTileLocationName(
  map: MapLibreMap,
  point: [number, number],
): string | null {
  try {
    const bbox: [[number, number], [number, number]] = [
      [point[0] - 14, point[1] - 14],
      [point[0] + 14, point[1] + 14],
    ];
    const features = map.queryRenderedFeatures(bbox);
    for (const feature of features) {
      const sourceLayer =
        typeof feature.sourceLayer === 'string' ? feature.sourceLayer : '';
      if (
        sourceLayer !== 'place' &&
        sourceLayer !== 'transportation_name' &&
        sourceLayer !== 'poi' &&
        sourceLayer !== 'water_name'
      ) {
        continue;
      }
      const props = feature.properties as Record<string, unknown> | undefined;
      const nameCandidate = props?.['name:en'] ?? props?.name;
      if (typeof nameCandidate === 'string' && nameCandidate.trim().length > 0) {
        return nameCandidate.trim();
      }
    }
  } catch {
    // Ignore tile query failures gracefully
  }
  return null;
}

export function AreaCoveredScreen({
  onBack,
  theme: propTheme,
  analytics,
  deviceLocation = null,
  activeFilterLabel = null,
  nowMs = Date.now(),
}: AreaCoveredScreenProps) {
  const shouldReduceMotion = useReducedMotion();
  const activeTheme = propTheme ?? readStoredUiTheme();

  const [activeToolbar, setActiveToolbar] =
    useState<AreaCoveredActiveToolbar>('none');
  const [mapStyle, setMapStyle] = useState<AreaCoveredMapStyleId>(() =>
    readStoredAreaCoveredMapStyle(),
  );
  const [styleErrorMessage, setStyleErrorMessage] = useState<string | null>(
    null,
  );
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');

  useEffect(() => {
    writeStoredAreaCoveredMapStyle(mapStyle);
  }, [mapStyle]);

  // Exploded Mode state (CTA 2 direct entry)
  const [explodedMode, setExplodedMode] = useState(false);
  const [pulledLayerId, setPulledLayerId] = useState<ExplodedLayerId | null>(
    null,
  );
  const [explodedLayerVisibility, setExplodedLayerVisibility] = useState<
    Record<ExplodedLayerId, boolean>
  >(() => ({ ...INITIAL_EXPLODED_LAYER_VISIBILITY }));
  const [focusedLayerId, setFocusedLayerId] = useState<ExplodedLayerId | null>(
    null,
  );

  // Geographic long-press inspection state
  const [inspectionTarget, setInspectionTarget] =
    useState<InspectionTargetCoords | null>(null);
  const [inspectedScreenPoint, setInspectedScreenPoint] =
    useState<ScreenPoint | null>(null);
  const [currentZoom, setCurrentZoom] = useState(15);

  const [selectedFeature, setSelectedFeature] =
    useState<SelectedAreaSelection | null>(null);

  const effectiveBaseMapVisible = explodedMode
    ? pulledLayerId !== null
      ? true
      : explodedLayerVisibility['base-map']
    : true;

  const selectedPinId =
    selectedFeature?.kind === 'pin' ? selectedFeature.pin.id : null;
  const selectedClusterFeatureId =
    selectedFeature?.kind === 'cluster' ? selectedFeature.featureId : null;

  const interactivePinsGeoJson = useMemo(
    () => buildFieldPinsGeoJson(analytics.filteredPins, selectedPinId),
    [analytics.filteredPins, selectedPinId],
  );

  const interactiveClustersGeoJson = useMemo(
    () =>
      buildHouseClustersGeoJson(
        analytics.houseClustersResult,
        selectedClusterFeatureId,
      ),
    [analytics.houseClustersResult, selectedClusterFeatureId],
  );

  const explodedBounds = useMemo(
    () =>
      computeExplodedStackBounds(
        analytics,
        deviceLocation,
        DEFAULT_MAP_CAMERA.center,
      ),
    [analytics, deviceLocation],
  );

  const mapRegionRef = useRef<HTMLDivElement | null>(null);
  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const styleSigRef = useRef('');
  const hasFittedInitialBoundsRef = useRef(false);
  const activeStyleRequestRef = useRef(0);
  const baseMapCropCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const savedAreaCameraRef = useRef<{
    center: [number, number];
    zoom: number;
    bearing: number;
    pitch: number;
  } | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [liveMapState, setLiveMapState] = useState<LiveMapState>('loading');
  const [fallbackImageFailed, setFallbackImageFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [baseMapSnapshotNonce, setBaseMapSnapshotNonce] = useState(0);
  const [resetOrientationNonce, setResetOrientationNonce] = useState(0);

  // Long-press pointer tracking refs
  const activePointersRef = useRef<Set<number>>(new Set());
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  const coverageRef = useRef<VisitedAreaCellGeoJson>(
    analytics.coverageCellsGeoJson,
  );
  const routesRef = useRef<SessionRouteGeoJson>(analytics.filteredRoutesGeoJson);
  const networkRef = useRef<NetworkStrengthGeoJson>(
    analytics.filteredNetworkGeoJson,
  );
  const clustersRef = useRef<HouseClusterGeoJson>(interactiveClustersGeoJson);
  const pinsRef = useRef<FieldPinGeoJson>(interactivePinsGeoJson);
  const explodedModeRef = useRef(explodedMode);
  const pulledLayerIdRef = useRef(pulledLayerId);
  const themeRef = useRef<UiTheme>(activeTheme);
  const analyticsRef = useRef(analytics);
  const inspectionTargetRef = useRef<InspectionTargetCoords | null>(
    inspectionTarget,
  );
  const mapStyleRef = useRef<AreaCoveredMapStyleId>(mapStyle);
  const explodedBoundsRef = useRef<SpatialGeoBounds>(explodedBounds);

  coverageRef.current = analytics.coverageCellsGeoJson;
  routesRef.current = analytics.filteredRoutesGeoJson;
  networkRef.current = analytics.filteredNetworkGeoJson;
  clustersRef.current = interactiveClustersGeoJson;
  pinsRef.current = interactivePinsGeoJson;
  explodedModeRef.current = explodedMode;
  pulledLayerIdRef.current = pulledLayerId;
  themeRef.current = activeTheme;
  analyticsRef.current = analytics;
  inspectionTargetRef.current = inspectionTarget;
  mapStyleRef.current = mapStyle;
  explodedBoundsRef.current = explodedBounds;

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

  const cancelPendingLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const selectClusterByFeatureId = useCallback((featureId: string) => {
    const clusterItem = findInspectableHouseClusterItem(
      analyticsRef.current.houseClustersResult,
      featureId,
    );
    if (!clusterItem) return;
    if (clusterItem.kind === 'ungrouped-observation') {
      setSelectedFeature({
        kind: 'cluster',
        featureId,
        label: `Ungrouped P.U. (~${clusterItem.estimatedCount} unverified)`,
        sublabel: clusterItem.reasonLabel,
      });
    } else {
      setSelectedFeature({
        kind: 'cluster',
        featureId,
        label: `${clusterItem.puObservationCount} P.U. obs`,
        sublabel: `~${clusterItem.estimatedPuTotal} est. (unverified)`,
      });
    }
  }, []);

  const captureBaseMapSnapshot = useCallback(
    (map: MapLibreMap, targetBounds: SpatialGeoBounds) => {
      if (!explodedModeRef.current || pulledLayerIdRef.current !== null) {
        return;
      }
      // Snapshot cleanly only when MapLibre is north-up flat so bounds map 1:1 to slab UVs
      if (Math.abs(map.getPitch()) > 1 || Math.abs(map.getBearing()) > 1) {
        return;
      }
      try {
        const srcCanvas = map.getCanvas();
        const rect = srcCanvas.getBoundingClientRect();
        if (
          srcCanvas.width <= 0 ||
          srcCanvas.height <= 0 ||
          rect.width <= 0 ||
          rect.height <= 0
        ) {
          return;
        }
        const scaleX = srcCanvas.width / rect.width;
        const scaleY = srcCanvas.height / rect.height;
        const nw = map.project([targetBounds.west, targetBounds.north]);
        const se = map.project([targetBounds.east, targetBounds.south]);

        const sx = Math.max(0, Math.min(nw.x, se.x) * scaleX);
        const sy = Math.max(0, Math.min(nw.y, se.y) * scaleY);
        const sw = Math.min(
          srcCanvas.width - sx,
          Math.abs(se.x - nw.x) * scaleX,
        );
        const sh = Math.min(
          srcCanvas.height - sy,
          Math.abs(se.y - nw.y) * scaleY,
        );

        if (sw < 16 || sh < 16) return;

        let out = baseMapCropCanvasRef.current;
        if (!out) {
          out = document.createElement('canvas');
          out.width = 1024;
          out.height = 1024;
          baseMapCropCanvasRef.current = out;
        }
        const ctx = out.getContext('2d');
        if (!ctx) return;
        ctx.clearRect(0, 0, out.width, out.height);
        ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
        setBaseMapSnapshotNonce((n) => n + 1);
      } catch {
        // Guard safely against WebGL / CORS canvas export issues without crashing UI
      }
    },
    [],
  );

  const syncProjectedGeometry = useCallback((map: MapLibreMap) => {
    setCurrentZoom(map.getZoom());
    const target = inspectionTargetRef.current;
    if (target) {
      const pt = map.project([target.longitude, target.latitude]);
      setInspectedScreenPoint({ x: pt.x, y: pt.y });
    }
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !inspectionTarget) {
      setInspectedScreenPoint(null);
      return;
    }
    const pt = map.project([
      inspectionTarget.longitude,
      inspectionTarget.latitude,
    ]);
    setInspectedScreenPoint({ x: pt.x, y: pt.y });
  }, [inspectionTarget]);

  const syncAllMapLayers = useCallback((map: MapLibreMap) => {
    const isLight = themeRef.current === 'light';
    const inExploded = explodedModeRef.current;
    const pulled = pulledLayerIdRef.current;

    // Layer visibility matrix across ordinary Area Covered, Exploded Stack, and Pulled-Out Layer
    const showCoverage = !inExploded;
    const showRoutes = !inExploded || pulled === 'routes';
    const showNetwork = !inExploded || pulled === 'network-strength';
    const showClusters =
      !inExploded ||
      pulled === 'house-clusters' ||
      pulled === 'users-per-neighbourhood';
    const showPins = !inExploded;

    // 1. Coverage Polygons (real 200m visited WGS84 cells)
    const covVis = showCoverage ? 'visible' : 'none';
    const covSource = map.getSource(AC_COVERAGE_SOURCE_ID) as
      | { setData?: (d: VisitedAreaCellGeoJson) => void }
      | undefined;
    if (covSource?.setData) {
      covSource.setData(coverageRef.current);
    } else {
      map.addSource(AC_COVERAGE_SOURCE_ID, {
        type: 'geojson',
        data: coverageRef.current as never,
      });
    }

    if (!map.getLayer(AC_COVERAGE_FILL_LAYER_ID)) {
      map.addLayer({
        id: AC_COVERAGE_FILL_LAYER_ID,
        type: 'fill',
        source: AC_COVERAGE_SOURCE_ID,
        layout: { visibility: covVis },
        paint: {
          'fill-color': isLight ? '#202124' : '#E8EAED',
          'fill-opacity': isLight ? 0.14 : 0.16,
        },
      });
    } else {
      map.setLayoutProperty(AC_COVERAGE_FILL_LAYER_ID, 'visibility', covVis);
    }

    if (!map.getLayer(AC_COVERAGE_OUTLINE_LAYER_ID)) {
      map.addLayer({
        id: AC_COVERAGE_OUTLINE_LAYER_ID,
        type: 'line',
        source: AC_COVERAGE_SOURCE_ID,
        layout: { visibility: covVis },
        paint: {
          'line-color': isLight ? '#202124' : '#E8EAED',
          'line-width': 1.2,
          'line-dasharray': [2, 2],
          'line-opacity': 0.55,
        },
      });
    } else {
      map.setLayoutProperty(AC_COVERAGE_OUTLINE_LAYER_ID, 'visibility', covVis);
    }

    // 2. GPS Routes
    const routeVis = showRoutes ? 'visible' : 'none';
    const routesSource = map.getSource(AC_ROUTES_SOURCE_ID) as
      | { setData?: (d: SessionRouteGeoJson) => void }
      | undefined;
    if (routesSource?.setData) {
      routesSource.setData(routesRef.current);
    } else {
      map.addSource(AC_ROUTES_SOURCE_ID, {
        type: 'geojson',
        data: routesRef.current as never,
      });
    }

    const activeColor = inExploded ? '#FFFFFF' : isLight ? '#202124' : '#E8EAED';
    const completedColor = inExploded
      ? '#F1F5F9'
      : isLight
        ? '#5F6368'
        : '#9AA0A6';
    const interruptedColor = inExploded ? '#CBD5E1' : activeColor;
    const casingColor = inExploded
      ? 'rgba(15,23,42,0.92)'
      : isLight
        ? 'rgba(255,255,255,0.78)'
        : 'rgba(32,33,36,0.85)';

    if (!map.getLayer(AC_ROUTES_CASING_LAYER_ID)) {
      map.addLayer({
        id: AC_ROUTES_CASING_LAYER_ID,
        type: 'line',
        source: AC_ROUTES_SOURCE_ID,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: {
          visibility: routeVis,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['get', 'isFocused'], 7, 5.5],
          'line-opacity': 0.88,
        },
      });
    } else {
      map.setLayoutProperty(AC_ROUTES_CASING_LAYER_ID, 'visibility', routeVis);
      map.setPaintProperty(AC_ROUTES_CASING_LAYER_ID, 'line-color', casingColor);
    }

    if (!map.getLayer(AC_ROUTES_COMPLETED_LAYER_ID)) {
      map.addLayer({
        id: AC_ROUTES_COMPLETED_LAYER_ID,
        type: 'line',
        source: AC_ROUTES_SOURCE_ID,
        filter: [
          'all',
          ['==', ['geometry-type'], 'LineString'],
          ['!=', ['get', 'sessionStatus'], 'active'],
          ['!=', ['get', 'interrupted'], true],
        ],
        layout: {
          visibility: routeVis,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': completedColor,
          'line-width': ['case', ['get', 'isFocused'], 4.2, 3.2],
          'line-opacity': 0.94,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_ROUTES_COMPLETED_LAYER_ID,
        'visibility',
        routeVis,
      );
      map.setPaintProperty(
        AC_ROUTES_COMPLETED_LAYER_ID,
        'line-color',
        completedColor,
      );
    }

    if (!map.getLayer(AC_ROUTES_ACTIVE_LAYER_ID)) {
      map.addLayer({
        id: AC_ROUTES_ACTIVE_LAYER_ID,
        type: 'line',
        source: AC_ROUTES_SOURCE_ID,
        filter: [
          'all',
          ['==', ['geometry-type'], 'LineString'],
          ['==', ['get', 'sessionStatus'], 'active'],
          ['!=', ['get', 'interrupted'], true],
        ],
        layout: {
          visibility: routeVis,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': activeColor,
          'line-width': ['case', ['get', 'isFocused'], 4.6, 3.6],
          'line-opacity': 0.98,
        },
      });
    } else {
      map.setLayoutProperty(AC_ROUTES_ACTIVE_LAYER_ID, 'visibility', routeVis);
      map.setPaintProperty(AC_ROUTES_ACTIVE_LAYER_ID, 'line-color', activeColor);
    }

    if (!map.getLayer(AC_ROUTES_INTERRUPTED_LAYER_ID)) {
      map.addLayer({
        id: AC_ROUTES_INTERRUPTED_LAYER_ID,
        type: 'line',
        source: AC_ROUTES_SOURCE_ID,
        filter: [
          'all',
          ['==', ['geometry-type'], 'LineString'],
          ['==', ['get', 'interrupted'], true],
        ],
        layout: {
          visibility: routeVis,
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': interruptedColor,
          'line-width': 3.2,
          'line-dasharray': [2, 2],
          'line-opacity': 0.85,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_ROUTES_INTERRUPTED_LAYER_ID,
        'visibility',
        routeVis,
      );
      map.setPaintProperty(
        AC_ROUTES_INTERRUPTED_LAYER_ID,
        'line-color',
        interruptedColor,
      );
    }

    if (!map.getLayer(AC_ROUTES_POINTS_LAYER_ID)) {
      map.addLayer({
        id: AC_ROUTES_POINTS_LAYER_ID,
        type: 'circle',
        source: AC_ROUTES_SOURCE_ID,
        filter: ['==', ['geometry-type'], 'Point'],
        layout: { visibility: routeVis },
        paint: {
          'circle-radius': 4.8,
          'circle-color': activeColor,
          'circle-stroke-color': casingColor,
          'circle-stroke-width': 2,
        },
      });
    } else {
      map.setLayoutProperty(AC_ROUTES_POINTS_LAYER_ID, 'visibility', routeVis);
      map.setPaintProperty(AC_ROUTES_POINTS_LAYER_ID, 'circle-color', activeColor);
      map.setPaintProperty(
        AC_ROUTES_POINTS_LAYER_ID,
        'circle-stroke-color',
        casingColor,
      );
    }

    // 3. Network Strength Measurements & Genuine Measurement Heat Overlay
    const netVis = showNetwork ? 'visible' : 'none';
    const heatVis =
      !inExploded && mapStyleRef.current === 'heat' ? 'visible' : 'none';
    const netSource = map.getSource(AC_NETWORK_SOURCE_ID) as
      | { setData?: (d: NetworkStrengthGeoJson) => void }
      | undefined;
    if (netSource?.setData) {
      netSource.setData(networkRef.current);
    } else {
      map.addSource(AC_NETWORK_SOURCE_ID, {
        type: 'geojson',
        data: networkRef.current as never,
      });
    }

    if (!map.getLayer(AC_NETWORK_HEATMAP_LAYER_ID)) {
      map.addLayer({
        id: AC_NETWORK_HEATMAP_LAYER_ID,
        type: 'heatmap',
        source: AC_NETWORK_SOURCE_ID,
        filter: ['!=', ['get', 'signalTier'], 'unmeasured'],
        layout: { visibility: heatVis },
        paint: {
          'heatmap-weight': [
            'match',
            ['get', 'signalTier'],
            'strong',
            1.0,
            'moderate',
            0.68,
            'weak',
            0.38,
            'loss',
            0.14,
            0,
          ],
          'heatmap-intensity': [
            'interpolate',
            ['linear'],
            ['zoom'],
            9,
            0.9,
            16,
            1.55,
          ],
          'heatmap-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            9,
            14,
            16,
            28,
          ],
          'heatmap-opacity': 0.86,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(0, 0, 0, 0)',
            0.18,
            'rgba(107, 114, 128, 0.55)',
            0.42,
            'rgba(234, 67, 53, 0.78)',
            0.7,
            'rgba(251, 188, 4, 0.88)',
            1.0,
            'rgba(52, 168, 83, 0.96)',
          ],
        },
      });
    } else {
      map.setLayoutProperty(
        AC_NETWORK_HEATMAP_LAYER_ID,
        'visibility',
        heatVis,
      );
    }

    const netStroke = inExploded ? '#0F172A' : isLight ? '#FFFFFF' : '#202124';
    const unmeasuredStroke = inExploded
      ? '#9AA0A6'
      : isLight
        ? '#5F6368'
        : '#9AA0A6';
    const networkColorExpr = inExploded
      ? [
          'match',
          ['get', 'signalTier'],
          'strong',
          '#60A5FA',
          'moderate',
          '#3B82F6',
          'weak',
          '#2563EB',
          'loss',
          '#1E3A8A',
          unmeasuredStroke,
        ]
      : [
          'match',
          ['get', 'signalTier'],
          'strong',
          '#34A853',
          'moderate',
          '#FBBC04',
          'weak',
          '#EA4335',
          'loss',
          '#5F6368',
          unmeasuredStroke,
        ];
    const networkRadius = inExploded ? 7.5 : 6;
    const networkOpacity =
      !inExploded && mapStyleRef.current === 'heat' ? 0.85 : 0.94;

    if (!map.getLayer(AC_NETWORK_POINTS_LAYER_ID)) {
      map.addLayer({
        id: AC_NETWORK_POINTS_LAYER_ID,
        type: 'circle',
        source: AC_NETWORK_SOURCE_ID,
        filter: ['!=', ['get', 'signalTier'], 'unmeasured'],
        layout: { visibility: netVis },
        paint: {
          'circle-radius': networkRadius,
          'circle-color': networkColorExpr as never,
          'circle-stroke-color': netStroke,
          'circle-stroke-width': 1.8,
          'circle-opacity': networkOpacity,
        },
      });
    } else {
      map.setLayoutProperty(AC_NETWORK_POINTS_LAYER_ID, 'visibility', netVis);
      map.setPaintProperty(
        AC_NETWORK_POINTS_LAYER_ID,
        'circle-radius',
        networkRadius,
      );
      map.setPaintProperty(
        AC_NETWORK_POINTS_LAYER_ID,
        'circle-color',
        networkColorExpr as never,
      );
      map.setPaintProperty(
        AC_NETWORK_POINTS_LAYER_ID,
        'circle-stroke-color',
        netStroke,
      );
      map.setPaintProperty(
        AC_NETWORK_POINTS_LAYER_ID,
        'circle-opacity',
        networkOpacity,
      );
    }

    if (!map.getLayer(AC_NETWORK_UNMEASURED_LAYER_ID)) {
      map.addLayer({
        id: AC_NETWORK_UNMEASURED_LAYER_ID,
        type: 'circle',
        source: AC_NETWORK_SOURCE_ID,
        filter: ['==', ['get', 'signalTier'], 'unmeasured'],
        layout: { visibility: netVis },
        paint: {
          'circle-radius': 5,
          'circle-color': 'rgba(0,0,0,0)',
          'circle-stroke-color': unmeasuredStroke,
          'circle-stroke-width': 1.6,
          'circle-opacity': 0.85,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_NETWORK_UNMEASURED_LAYER_ID,
        'visibility',
        netVis,
      );
    }

    // 4. House Clusters (P.U. observation counts only — neutral FIELD-I palette)
    const clusterVis = showClusters ? 'visible' : 'none';
    const clusterSource = map.getSource(AC_CLUSTERS_SOURCE_ID) as
      | { setData?: (d: HouseClusterGeoJson) => void }
      | undefined;
    if (clusterSource?.setData) {
      clusterSource.setData(clustersRef.current);
    } else {
      map.addSource(AC_CLUSTERS_SOURCE_ID, {
        type: 'geojson',
        data: clustersRef.current as never,
      });
    }

    const isPulledPu = inExploded && pulled === 'users-per-neighbourhood';
    const clusterFill = isPulledPu
      ? '#0284C7'
      : inExploded
        ? '#EA580C'
        : isLight
          ? '#202124'
          : '#3C4043';
    const clusterStrokeBase = isPulledPu
      ? '#BAE6FD'
      : inExploded
        ? '#FED7AA'
        : isLight
          ? '#FFFFFF'
          : '#E8EAED';
    const singleFill = isPulledPu
      ? 'rgba(56, 189, 248, 0.28)'
      : inExploded
        ? 'rgba(249, 115, 22, 0.25)'
        : isLight
          ? 'rgba(32, 33, 36, 0.12)'
          : 'rgba(232, 234, 237, 0.16)';
    const singleStroke = isPulledPu
      ? '#38BDF8'
      : inExploded
        ? '#F97316'
        : isLight
          ? '#3C4043'
          : '#E8EAED';
    const ungroupedFill = inExploded
      ? 'rgba(154, 160, 166, 0.18)'
      : isLight
        ? 'rgba(95, 99, 104, 0.12)'
        : 'rgba(154, 160, 166, 0.16)';
    const ungroupedStroke = inExploded
      ? '#9AA0A6'
      : isLight
        ? '#5F6368'
        : '#9AA0A6';
    const focusBorder = isLight && !inExploded ? '#202124' : '#FFFFFF';

    if (!map.getLayer(AC_CLUSTERS_SINGLE_LAYER_ID)) {
      map.addLayer({
        id: AC_CLUSTERS_SINGLE_LAYER_ID,
        type: 'circle',
        source: AC_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'single-observation'],
        layout: { visibility: clusterVis },
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 14, 11.5],
          'circle-color': singleFill,
          'circle-stroke-color': singleStroke,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 2.8, 1.9],
          'circle-opacity': 0.95,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_CLUSTERS_SINGLE_LAYER_ID,
        'visibility',
        clusterVis,
      );
      map.setPaintProperty(
        AC_CLUSTERS_SINGLE_LAYER_ID,
        'circle-color',
        singleFill,
      );
      map.setPaintProperty(
        AC_CLUSTERS_SINGLE_LAYER_ID,
        'circle-stroke-color',
        singleStroke,
      );
    }

    if (!map.getLayer(AC_CLUSTERS_UNGROUPED_LAYER_ID)) {
      map.addLayer({
        id: AC_CLUSTERS_UNGROUPED_LAYER_ID,
        type: 'circle',
        source: AC_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'ungrouped-observation'],
        layout: { visibility: clusterVis },
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 13.5, 11],
          'circle-color': ungroupedFill,
          'circle-stroke-color': ungroupedStroke,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 2.6, 1.8],
          'circle-opacity': 0.92,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_CLUSTERS_UNGROUPED_LAYER_ID,
        'visibility',
        clusterVis,
      );
      map.setPaintProperty(
        AC_CLUSTERS_UNGROUPED_LAYER_ID,
        'circle-color',
        ungroupedFill,
      );
      map.setPaintProperty(
        AC_CLUSTERS_UNGROUPED_LAYER_ID,
        'circle-stroke-color',
        ungroupedStroke,
      );
    }

    if (!map.getLayer(AC_CLUSTERS_CIRCLES_LAYER_ID)) {
      map.addLayer({
        id: AC_CLUSTERS_CIRCLES_LAYER_ID,
        type: 'circle',
        source: AC_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'observation-cluster'],
        layout: { visibility: clusterVis },
        paint: {
          'circle-radius': [
            'case',
            ['get', 'isFocused'],
            ['+', 16, ['min', 8, ['*', 1.4, ['get', 'puObservationCount']]]],
            ['+', 13, ['min', 7, ['*', 1.1, ['get', 'puObservationCount']]]],
          ],
          'circle-color': clusterFill,
          'circle-stroke-color': [
            'case',
            ['get', 'isFocused'],
            focusBorder,
            clusterStrokeBase,
          ],
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3, 2],
          'circle-opacity': 0.94,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_CLUSTERS_CIRCLES_LAYER_ID,
        'visibility',
        clusterVis,
      );
      map.setPaintProperty(
        AC_CLUSTERS_CIRCLES_LAYER_ID,
        'circle-color',
        clusterFill,
      );
      map.setPaintProperty(
        AC_CLUSTERS_CIRCLES_LAYER_ID,
        'circle-stroke-color',
        ['case', ['get', 'isFocused'], focusBorder, clusterStrokeBase] as never,
      );
    }

    if (!map.getLayer(AC_CLUSTERS_COUNT_LAYER_ID)) {
      map.addLayer({
        id: AC_CLUSTERS_COUNT_LAYER_ID,
        type: 'symbol',
        source: AC_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'observation-cluster'],
        layout: {
          visibility: clusterVis,
          'text-field': ['get', 'markerLabel'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 12,
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': '#E8EAED',
          'text-halo-color': 'rgba(32, 33, 36, 0.5)',
          'text-halo-width': 0.8,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_CLUSTERS_COUNT_LAYER_ID,
        'visibility',
        clusterVis,
      );
    }

    // 5. Recorded Pins (Area Covered view)
    const pinsVis = showPins ? 'visible' : 'none';
    const pinsSource = map.getSource(AC_PINS_SOURCE_ID) as
      | { setData?: (d: FieldPinGeoJson) => void }
      | undefined;
    if (pinsSource?.setData) {
      pinsSource.setData(pinsRef.current);
    } else {
      map.addSource(AC_PINS_SOURCE_ID, {
        type: 'geojson',
        data: pinsRef.current as never,
      });
    }

    const fg = isLight ? '#202124' : '#E8EAED';
    const bg = isLight ? '#FFFFFF' : '#202124';
    const obsFill = isLight ? '#3C4043' : '#9AA0A6';
    const qcFill = isLight ? '#202124' : '#E8EAED';

    if (!map.getLayer(AC_PINS_WAYPOINT_LAYER_ID)) {
      map.addLayer({
        id: AC_PINS_WAYPOINT_LAYER_ID,
        type: 'circle',
        source: AC_PINS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'waypoint'],
        layout: { visibility: pinsVis },
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 9, 6.5],
          'circle-color': bg,
          'circle-stroke-color': fg,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3.5, 2.5],
        },
      });
    } else {
      map.setLayoutProperty(AC_PINS_WAYPOINT_LAYER_ID, 'visibility', pinsVis);
    }

    if (!map.getLayer(AC_PINS_OBSERVATION_LAYER_ID)) {
      map.addLayer({
        id: AC_PINS_OBSERVATION_LAYER_ID,
        type: 'circle',
        source: AC_PINS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'observation'],
        layout: { visibility: pinsVis },
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 9.5, 7],
          'circle-color': obsFill,
          'circle-stroke-color': bg,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3, 2],
        },
      });
    } else {
      map.setLayoutProperty(
        AC_PINS_OBSERVATION_LAYER_ID,
        'visibility',
        pinsVis,
      );
    }

    if (!map.getLayer(AC_PINS_QUICK_CAPTURE_LAYER_ID)) {
      map.addLayer({
        id: AC_PINS_QUICK_CAPTURE_LAYER_ID,
        type: 'circle',
        source: AC_PINS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'quick-capture'],
        layout: { visibility: pinsVis },
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 11, 8.5],
          'circle-color': qcFill,
          'circle-stroke-color': bg,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3.5, 2.5],
        },
      });
    } else {
      map.setLayoutProperty(
        AC_PINS_QUICK_CAPTURE_LAYER_ID,
        'visibility',
        pinsVis,
      );
    }
  }, []);

  const fitMapToCoverageBounds = useCallback(
    (map: MapLibreMap, immediate = false) => {
      const bounds = analyticsRef.current.areaCoveredBounds;
      if (!bounds) {
        if (deviceLocation && !hasFittedInitialBoundsRef.current) {
          hasFittedInitialBoundsRef.current = true;
          map.jumpTo({
            center: [deviceLocation.longitude, deviceLocation.latitude],
            zoom: 15,
          });
        }
        return;
      }

      hasFittedInitialBoundsRef.current = true;
      const isSinglePoint =
        Math.abs(bounds.east - bounds.west) < 0.0002 &&
        Math.abs(bounds.north - bounds.south) < 0.0002;
      if (isSinglePoint) {
        const center: [number, number] = [
          (bounds.west + bounds.east) / 2,
          (bounds.south + bounds.north) / 2,
        ];
        if (immediate) {
          map.jumpTo({ center, zoom: 15.5 });
        } else {
          map.easeTo({ center, zoom: 15.5, duration: 350, essential: true });
        }
        return;
      }

      map.fitBounds(
        [
          [bounds.west, bounds.south],
          [bounds.east, bounds.north],
        ],
        {
          padding: { top: 88, right: 32, bottom: 230, left: 32 },
          maxZoom: 16.5,
          duration: immediate ? 0 : 350,
        },
      );
    },
    [deviceLocation],
  );

  // Initialize MapLibre GL JS once
  useEffect(() => {
    const host = mapHostRef.current;
    if (!host) return;

    let disposed = false;
    let instance: MapLibreMap | null = null;
    styleSigRef.current = '';
    hasFittedInitialBoundsRef.current = false;
    setLiveMapState('loading');
    setStyleErrorMessage(null);

    const initialCenter: [number, number] = deviceLocation
      ? [deviceLocation.longitude, deviceLocation.latitude]
      : DEFAULT_MAP_CAMERA.center;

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
        center: initialCenter,
        zoom: deviceLocation ? 14.5 : DEFAULT_MAP_CAMERA.zoom,
        bearing: DEFAULT_MAP_CAMERA.bearing,
        pitch: 0,
        maxPitch: 60,
        attributionControl: false,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });

      mapInstanceRef.current = instance;

      const handleLoad = () => {
        if (disposed || !instance) return;
        setMapReady(true);
        fitMapToCoverageBounds(instance, true);
        syncProjectedGeometry(instance);
      };

      const handleMoveOrResize = () => {
        if (disposed || !instance) return;
        syncProjectedGeometry(instance);
      };

      const handleMoveStart = () => {
        cancelPendingLongPress();
      };

      const handleIdle = () => {
        if (disposed || !instance) return;
        setLiveMapState((prev) => (prev === 'fallback' ? prev : 'ready'));
        if (explodedModeRef.current && pulledLayerIdRef.current === null) {
          captureBaseMapSnapshot(instance, explodedBoundsRef.current);
        }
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
          setStyleErrorMessage(
            `Unable to load "${mapStyleRef.current}" map style (${msg || 'network error'}).`,
          );
          setLiveMapState('fallback');
        }
      };

      const handleInteractiveClick = (event: MapMouseEvent) => {
        if (disposed || !instance) return;
        setActiveToolbar('none');

        if (explodedModeRef.current && pulledLayerIdRef.current === null) {
          return;
        }

        const queryLayers: string[] = [];
        if (!explodedModeRef.current) {
          if (instance.getLayer(AC_PINS_QUICK_CAPTURE_LAYER_ID)) {
            queryLayers.push(AC_PINS_QUICK_CAPTURE_LAYER_ID);
          }
          if (instance.getLayer(AC_PINS_OBSERVATION_LAYER_ID)) {
            queryLayers.push(AC_PINS_OBSERVATION_LAYER_ID);
          }
          if (instance.getLayer(AC_PINS_WAYPOINT_LAYER_ID)) {
            queryLayers.push(AC_PINS_WAYPOINT_LAYER_ID);
          }
        }
        if (
          !explodedModeRef.current ||
          pulledLayerIdRef.current === 'house-clusters' ||
          pulledLayerIdRef.current === 'users-per-neighbourhood'
        ) {
          if (instance.getLayer(AC_CLUSTERS_CIRCLES_LAYER_ID)) {
            queryLayers.push(AC_CLUSTERS_CIRCLES_LAYER_ID);
          }
          if (instance.getLayer(AC_CLUSTERS_SINGLE_LAYER_ID)) {
            queryLayers.push(AC_CLUSTERS_SINGLE_LAYER_ID);
          }
          if (instance.getLayer(AC_CLUSTERS_UNGROUPED_LAYER_ID)) {
            queryLayers.push(AC_CLUSTERS_UNGROUPED_LAYER_ID);
          }
        }

        if (queryLayers.length === 0) {
          setSelectedFeature(null);
          return;
        }

        const hits = instance.queryRenderedFeatures(event.point, {
          layers: queryLayers,
        });
        if (hits.length === 0) {
          setSelectedFeature(null);
          return;
        }

        const top = hits[0];
        const pinId = top.properties?.pinId;
        if (typeof pinId === 'string') {
          const matchedPin = analyticsRef.current.filteredPins.find(
            (p) => p.id === pinId,
          );
          if (matchedPin) {
            setSelectedFeature({ kind: 'pin', pin: matchedPin });
            return;
          }
        }

        const featureId = top.properties?.featureId;
        if (typeof featureId === 'string') {
          selectClusterByFeatureId(featureId);
          return;
        }

        setSelectedFeature(null);
      };

      instance.on('load', handleLoad);
      instance.on('move', handleMoveOrResize);
      instance.on('resize', handleMoveOrResize);
      instance.on('movestart', handleMoveStart);
      instance.on('zoomstart', handleMoveStart);
      instance.on('idle', handleIdle);
      instance.on('error', handleError);
      instance.on('click', handleInteractiveClick);
      setMapReady(true);
      syncProjectedGeometry(instance);
    } catch {
      if (!disposed) {
        setStyleErrorMessage(
          `Unable to initialize "${mapStyleRef.current}" map renderer.`,
        );
        setLiveMapState('fallback');
      }
    }

    const timeoutId = window.setTimeout(() => {
      if (!disposed) {
        setLiveMapState((prev) => (prev === 'loading' ? 'fallback' : prev));
      }
    }, 6500);

    return () => {
      disposed = true;
      window.clearTimeout(timeoutId);
      cancelPendingLongPress();
      mapInstanceRef.current = null;
      setMapReady(false);
      instance?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  // Apply genuine Area Covered map styles (`satellite`, `terrain`, `heat`), and lock Exploded Mode foundation to daylight Terrain relief
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;

    let cancelled = false;
    const effectiveStyleId: AreaCoveredMapStyleId = explodedMode
      ? 'terrain'
      : mapStyle;
    const styleTheme: UiTheme = explodedMode ? 'light' : activeTheme;
    const effectiveView = explodedMode && pulledLayerId === null ? '2d' : viewMode;
    const sig = `${effectiveStyleId}:${styleTheme}:${effectiveView}:${effectiveBaseMapVisible}:${retryNonce}`;
    if (styleSigRef.current === sig) return;

    const reqId = ++activeStyleRequestRef.current;
    setStyleErrorMessage(null);
    setLiveMapState((prev) => (prev === 'fallback' ? 'loading' : prev));

    resolveAreaCoveredMapStyleSpec({
      styleId: effectiveStyleId,
      theme: styleTheme,
      viewMode: effectiveView,
      baseMapVisible: effectiveBaseMapVisible,
    }).then((result) => {
      if (cancelled || !mapInstanceRef.current || reqId !== activeStyleRequestRef.current) {
        return;
      }
      if (!result.ready) {
        setStyleErrorMessage(
          result.message || `Unable to load "${effectiveStyleId}" map style.`,
        );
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
        if (cancelled || !mapInstanceRef.current || reqId !== activeStyleRequestRef.current) {
          return;
        }
        if (explodedModeRef.current && pulledLayerIdRef.current === null) {
          const b = explodedBoundsRef.current;
          map.fitBounds(
            [
              [b.west, b.south],
              [b.east, b.north],
            ],
            {
              padding: 20,
              bearing: 0,
              pitch: 0,
              maxZoom: 17,
              duration: 0,
            },
          );
          syncAllMapLayers(map);
          captureBaseMapSnapshot(map, b);
          map.once('idle', () => {
            if (!cancelled && mapInstanceRef.current) {
              captureBaseMapSnapshot(mapInstanceRef.current, explodedBoundsRef.current);
            }
          });
        } else {
          map.jumpTo({ center, zoom, bearing, pitch });
          syncAllMapLayers(map);
          if (!hasFittedInitialBoundsRef.current) {
            fitMapToCoverageBounds(map, true);
          }
        }
        syncProjectedGeometry(map);
        setStyleErrorMessage(null);
        setLiveMapState('ready');
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    mapStyle,
    activeTheme,
    explodedMode,
    pulledLayerId,
    viewMode,
    effectiveBaseMapVisible,
    mapReady,
    retryNonce,
    syncAllMapLayers,
    fitMapToCoverageBounds,
    syncProjectedGeometry,
    captureBaseMapSnapshot,
  ]);

  // Keep live GeoJSON data and layer visibility synchronized across Area Covered and Exploded modes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    syncAllMapLayers(map);
    syncProjectedGeometry(map);
  }, [
    mapReady,
    syncAllMapLayers,
    syncProjectedGeometry,
    analytics,
    explodedMode,
    pulledLayerId,
    interactivePinsGeoJson,
    interactiveClustersGeoJson,
    activeTheme,
  ]);

  // Fit background MapLibre strictly north-up for Base Map UV capture in 3D Stack, and restore camera on exit
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady) return;

    if (explodedMode && pulledLayerId === null) {
      map.fitBounds(
        [
          [explodedBounds.west, explodedBounds.south],
          [explodedBounds.east, explodedBounds.north],
        ],
        {
          padding: 20,
          bearing: 0,
          pitch: 0,
          maxZoom: 17,
          duration: 0,
        },
      );
      syncAllMapLayers(map);
      captureBaseMapSnapshot(map, explodedBounds);
      const t1 = window.setTimeout(
        () => captureBaseMapSnapshot(map, explodedBounds),
        360,
      );
      const t2 = window.setTimeout(
        () => captureBaseMapSnapshot(map, explodedBounds),
        1050,
      );
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }

    if (explodedMode && pulledLayerId !== null) {
      map.fitBounds(
        [
          [explodedBounds.west, explodedBounds.south],
          [explodedBounds.east, explodedBounds.north],
        ],
        {
          padding: { top: 88, right: 28, bottom: 200, left: 28 },
          pitch: viewMode === '3d' ? 50 : 0,
          bearing: 0,
          maxZoom: 17,
          duration: 280,
        },
      );
      return;
    }

    if (!explodedMode) {
      const targetPitch = viewMode === '3d' ? 50 : 0;
      const saved = savedAreaCameraRef.current;
      if (saved) {
        savedAreaCameraRef.current = null;
        map.jumpTo({
          center: saved.center,
          zoom: saved.zoom,
          bearing: saved.bearing,
          pitch: saved.pitch,
        });
      } else if (Math.abs(map.getPitch() - targetPitch) >= 1) {
        map.easeTo({ pitch: targetPitch, duration: 260, essential: true });
      }
    }
  }, [
    viewMode,
    explodedMode,
    pulledLayerId,
    mapReady,
    explodedBounds,
    syncAllMapLayers,
    captureBaseMapSnapshot,
  ]);

  const handleResetOrientation = useCallback(() => {
    setViewMode('2d');
    const map = mapInstanceRef.current;
    if (map && mapReady) {
      map.easeTo({ bearing: 0, pitch: 0, duration: 260, essential: true });
    }
  }, [mapReady]);

  const handleEnterExplodedMode = useCallback(() => {
    const map = mapInstanceRef.current;
    if (map && mapReady) {
      const c = map.getCenter();
      savedAreaCameraRef.current = {
        center: [c.lng, c.lat],
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      };
    }
    setActiveToolbar('none');
    setSelectedFeature(null);
    setPulledLayerId(null);
    setFocusedLayerId(null);
    setInspectionTarget(null);
    setExplodedMode(true);
  }, [mapReady]);

  const handleExitExplodedMode = useCallback(() => {
    setExplodedMode(false);
    setPulledLayerId(null);
    setFocusedLayerId(null);
    setInspectionTarget(null);
  }, []);

  const handlePullOutLayer = useCallback((layerId: ExplodedLayerId) => {
    setPulledLayerId(layerId);
    setFocusedLayerId(layerId);
    setInspectionTarget(null);
    setExplodedLayerVisibility((prev) =>
      prev[layerId] ? prev : { ...prev, [layerId]: true },
    );
  }, []);

  const handleReturnToStack = useCallback(() => {
    setPulledLayerId(null);
    setFocusedLayerId(null);
    setInspectionTarget(null);
  }, []);

  const handleToggleExplodedLayerVisibility = useCallback(
    (layerId: ExplodedLayerId) => {
      setExplodedLayerVisibility((prev) => ({
        ...prev,
        [layerId]: !prev[layerId],
      }));
    },
    [],
  );

  // Keyboard Escape hierarchy
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      if (inspectionTarget) {
        setInspectionTarget(null);
      } else if (pulledLayerId !== null) {
        handleReturnToStack();
      } else if (explodedMode) {
        handleExitExplodedMode();
      } else if (activeToolbar !== 'none') {
        setActiveToolbar('none');
      } else if (selectedFeature) {
        setSelectedFeature(null);
      } else {
        onBack();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    inspectionTarget,
    pulledLayerId,
    explodedMode,
    activeToolbar,
    selectedFeature,
    onBack,
    handleReturnToStack,
    handleExitExplodedMode,
  ]);

  // Long-press pointer handlers (active in Exploded Mode — never interfere with multi-touch or pan/zoom)
  function handleRegionPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    activePointersRef.current.add(event.pointerId);

    if (activePointersRef.current.size > 1) {
      cancelPendingLongPress();
      return;
    }

    // In 3D stack overview (pulledLayerId === null), Exploded3DViewport handles 3D raycast long-press directly
    if (!explodedMode || pulledLayerId === null || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const clientX = event.clientX;
    const clientY = event.clientY;
    const pointerId = event.pointerId;
    longPressOriginRef.current = { pointerId, clientX, clientY };

    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      const origin = longPressOriginRef.current;
      const map = mapInstanceRef.current;
      const region = mapRegionRef.current;
      if (!origin || !map || !region || activePointersRef.current.size > 1) {
        return;
      }

      const rect = region.getBoundingClientRect();
      const localX = origin.clientX - rect.left;
      const localY = origin.clientY - rect.top;
      if (
        localX < 0 ||
        localY < 0 ||
        localX > rect.width ||
        localY > rect.height
      ) {
        return;
      }

      const lngLat = map.unproject([localX, localY]);
      const locationName = queryTileLocationName(map, [localX, localY]);
      setInspectionTarget({
        latitude: lngLat.lat,
        longitude: lngLat.lng,
        locationName,
      });
      setInspectedScreenPoint({ x: localX, y: localY });
      longPressOriginRef.current = null;
    }, LONG_PRESS_DURATION_MS);
  }

  function handleRegionPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const origin = longPressOriginRef.current;
    if (!origin || origin.pointerId !== event.pointerId) return;
    const dist = Math.hypot(
      event.clientX - origin.clientX,
      event.clientY - origin.clientY,
    );
    if (dist > LONG_PRESS_MOVE_TOLERANCE_PX) {
      cancelPendingLongPress();
    }
  }

  function handleRegionPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    activePointersRef.current.delete(event.pointerId);
    if (longPressOriginRef.current?.pointerId === event.pointerId) {
      cancelPendingLongPress();
    }
  }

  function handleMapContainerClick() {
    if (activeToolbar !== 'none') {
      setActiveToolbar('none');
    }
  }

  const inspectionResult: GeographicInspectionResult | null = useMemo(() => {
    if (!inspectionTarget) return null;
    return inspectGeographicLocation({
      latitude: inspectionTarget.latitude,
      longitude: inspectionTarget.longitude,
      activeLayerId: pulledLayerId ?? 'all',
      analytics,
      renderedLocationName: inspectionTarget.locationName,
      zoom: currentZoom,
    });
  }, [inspectionTarget, pulledLayerId, analytics, currentZoom]);

  const fallbackFilterClass =
    mapStyle === 'terrain'
      ? 'sepia-[0.25] brightness-[0.82] contrast-[1.12]'
      : mapStyle === 'satellite'
        ? 'brightness-[0.9] contrast-[1.06] saturate-[1.08]'
        : activeTheme === 'dark'
          ? 'grayscale brightness-[0.68] contrast-[1.12]'
          : 'grayscale brightness-[0.9] contrast-[1.08]';

  const fallbackTilt =
    viewMode === '3d'
      ? 'perspective(900px) rotateX(18deg) scale(1.1)'
      : undefined;

  const measuredNetworkPointCount = useMemo(
    () =>
      analytics.filteredNetworkGeoJson.features.filter(
        (feature) => feature.properties.signalTier !== 'unmeasured',
      ).length,
    [analytics.filteredNetworkGeoJson.features],
  );

  const hasAnyGeoData =
    analytics.totalGpsSampleCount > 0 ||
    analytics.totalPinsCount > 0 ||
    analytics.filteredNetworkGeoJson.features.length > 0;

  const transitionConfig = shouldReduceMotion
    ? { duration: 0.05 }
    : { duration: 0.19, ease: 'easeOut' as const };

  const lastActivityValue = formatLastActivityLabel(
    analytics.lastActivityAt,
    nowMs,
  );

  const selectedAreaLabel = useMemo(() => {
    if (selectedFeature?.kind === 'pin') {
      return selectedFeature.pin.title;
    }
    if (selectedFeature?.kind === 'cluster') {
      return selectedFeature.label;
    }
    if (analytics.totalPinsCount > 0) {
      return `${analytics.totalPinsCount} ${analytics.totalPinsCount === 1 ? 'pin' : 'pins'}`;
    }
    return 'None';
  }, [selectedFeature, analytics.totalPinsCount]);

  const explodedSublabels: Partial<Record<ExplodedLayerId, string>> =
    useMemo(() => {
      const clusterCount = analytics.houseClustersResult.clusters.length;
      const netCount = analytics.filteredNetworkGeoJson.features.length;
      const puCount = analytics.totalPuObservationCount;
      const estPuTotal =
        analytics.houseClustersResult.stats.totalClusteredEstimatedPuUnverified +
        analytics.houseClustersResult.stats.totalUngroupedEstimatedPuUnverified;
      return {
        'base-map': 'Sculpted terrain relief foundation',
        'users-per-neighbourhood':
          puCount > 0
            ? `${puCount} obs · ~${estPuTotal} est. (unverified)`
            : 'No P.U. observations · No boundaries',
        routes:
          analytics.totalRouteSegmentCount > 0
            ? `${analytics.totalRouteSegmentCount} GPS ${analytics.totalRouteSegmentCount === 1 ? 'track' : 'tracks'}`
            : 'No recorded GPS routes',
        'network-strength':
          netCount > 0
            ? `${netCount} located ${netCount === 1 ? 'measurement' : 'measurements'}`
            : 'No located telemetry',
        'house-clusters':
          puCount > 0
            ? `${clusterCount} thermal clusters · ${puCount} P.U. obs`
            : 'No P.U. observations',
      };
    }, [analytics]);

  const explodedLayerHasData: Record<ExplodedLayerId, boolean> = useMemo(
    () => ({
      'base-map': effectiveBaseMapVisible,
      'users-per-neighbourhood': analytics.totalPuObservationCount > 0,
      routes: analytics.totalRouteSegmentCount > 0,
      'network-strength': analytics.filteredNetworkGeoJson.features.length > 0,
      'house-clusters': analytics.totalPuObservationCount > 0,
    }),
    [effectiveBaseMapVisible, analytics],
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={explodedMode ? 'Exploded Mode' : 'Area Covered'}
      data-area-covered-screen
      className={`fixed inset-0 z-40 overflow-hidden ${
        explodedMode
          ? 'bg-[#202124] text-[#E8EAED]'
          : 'bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-primary)]'
      }`}
    >
      {/* Persistent Full-Screen MapLibre Canvas (reused seamlessly across Area Covered & Exploded Mode) */}
      <div
        ref={mapRegionRef}
        data-area-covered-map-region
        onClick={handleMapContainerClick}
        onPointerDown={handleRegionPointerDown}
        onPointerMove={handleRegionPointerMove}
        onPointerUp={handleRegionPointerEnd}
        onPointerCancel={handleRegionPointerEnd}
        onContextMenu={(e) => {
          if (explodedMode) e.preventDefault();
        }}
        className="relative h-full w-full overflow-hidden"
      >
        <div className="pointer-events-auto absolute inset-0 z-0 h-full w-full overflow-hidden">
          <div
            ref={mapHostRef}
            aria-label="Interactive coverage map"
            className="h-full w-full"
          />
        </div>

        {/* Subtle dark technical veil when inspecting pulled-out overlay layers on bright basemaps */}
        {explodedMode &&
        pulledLayerId !== null &&
        pulledLayerId !== 'base-map' ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] bg-[#202124]/45"
          />
        ) : null}

        {/* Offline / Fallback Base Imagery (hidden honestly if styleErrorMessage reports a style-specific failure unless retrying) */}
        {liveMapState !== 'ready' &&
        effectiveBaseMapVisible &&
        !styleErrorMessage ? (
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
                  alt="Coverage base imagery"
                  referrerPolicy="no-referrer"
                  onError={() => setFallbackImageFailed(true)}
                  className="h-full w-full object-cover select-none"
                />
              </div>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-6 text-center text-[var(--clipmax-fg-muted)]">
                <MapPin
                  className="h-7 w-7 opacity-60"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <p className="text-[13px] font-medium text-[var(--clipmax-fg-primary)]">
                  Map imagery unavailable
                </p>
                <p className="text-[11.5px] leading-relaxed">
                  Check your network connection or retry loading live map tiles.
                </p>
              </div>
            )}
          </div>
        ) : null}

        {/* True Interactive 3D Five-Layer Exploded Stack */}
        {explodedMode && pulledLayerId === null ? (
          <Exploded3DViewport
            bounds={explodedBounds}
            layerVisibility={explodedLayerVisibility}
            selectedLayerId={focusedLayerId}
            routesGeoJson={analytics.filteredRoutesGeoJson}
            networkGeoJson={analytics.filteredNetworkGeoJson}
            houseClustersGeoJson={interactiveClustersGeoJson}
            houseClustersResult={analytics.houseClustersResult}
            filteredPins={analytics.filteredPins}
            baseMapSnapshot={baseMapCropCanvasRef.current}
            baseMapSnapshotNonce={baseMapSnapshotNonce}
            inspectionCoords={inspectionTarget}
            resetOrientationNonce={resetOrientationNonce}
            routeSegmentCount={analytics.totalRouteSegmentCount}
            houseClusterCount={analytics.houseClustersResult.clusters.length}
            onSelectLayer={(layerId) => {
              setFocusedLayerId((prev) => (prev === layerId ? null : layerId));
            }}
            onExpandLayer={handlePullOutLayer}
            onLongPressCoords={({ latitude, longitude, layerId }) => {
              if (layerId) {
                setFocusedLayerId(layerId);
              }
              const map = mapInstanceRef.current;
              let locationName: string | null = null;
              if (map) {
                try {
                  const pt = map.project([longitude, latitude]);
                  locationName = queryTileLocationName(map, [pt.x, pt.y]);
                } catch {
                  locationName = null;
                }
              }
              setInspectionTarget({
                latitude,
                longitude,
                locationName,
              });
            }}
          />
        ) : null}

        {/* Ordinary Area Covered Floating Header (hidden when Full-Screen Exploded Mode is active) */}
        {!explodedMode ? (
          <header data-area-covered-header>
            <div className="fixed z-20 safe-top-offset safe-left-offset">
              <button
                type="button"
                data-testid="area-covered-back"
                aria-label="Back to Analytics"
                onClick={onBack}
                className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
              >
                <ArrowLeft
                  className="h-5 w-5"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="pointer-events-none fixed inset-x-0 z-20 flex justify-center safe-top-offset">
              <div className="pointer-events-auto inline-flex h-[44px] max-w-[calc(100vw-136px)] items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-5 shadow-[var(--clipmax-shadow-control)]">
                <h1 className="truncate text-[15px] font-semibold leading-none tracking-[-0.01em] text-[var(--clipmax-fg-primary)]">
                  Area Covered
                </h1>
              </div>
            </div>
          </header>
        ) : null}
      </div>

      {/* Dedicated Full-Screen Exploded Mode Chrome OR Ordinary Area Covered Floating Bottom Panel */}
      {explodedMode ? (
        <ExplodedInspectionOverlay
          pulledLayerId={pulledLayerId}
          layerVisibility={explodedLayerVisibility}
          focusedLayerId={focusedLayerId}
          layerSublabels={explodedSublabels}
          layerHasData={explodedLayerHasData}
          inspectionResult={inspectionResult}
          inspectedScreenPoint={inspectedScreenPoint}
          onExitExplodedMode={handleExitExplodedMode}
          onPullOutLayer={handlePullOutLayer}
          onReturnToStack={handleReturnToStack}
          onResetOrientation={() => setResetOrientationNonce((n) => n + 1)}
          onToggleLayerVisibility={handleToggleExplodedLayerVisibility}
          onFocusLayer={setFocusedLayerId}
          onClearInspection={() => setInspectionTarget(null)}
        />
      ) : (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center px-2 min-[412px]:px-3 safe-bottom-padding">
          {/* Status / Error / Selection / Heat Empty Chip Row above Dock */}
          {liveMapState === 'loading' ||
          liveMapState === 'fallback' ||
          styleErrorMessage ||
          (mapStyle === 'heat' && measuredNetworkPointCount === 0) ||
          !hasAnyGeoData ||
          selectedFeature ? (
            <div className="mb-2 flex w-full max-w-[480px] flex-wrap items-center justify-between gap-2 px-0.5">
              {liveMapState === 'loading' ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-3 py-1 text-[11px] font-medium text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)]"
                >
                  <Loader2
                    className="h-3 w-3 animate-spin"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span>Loading {mapStyle} map…</span>
                </div>
              ) : styleErrorMessage || liveMapState === 'fallback' ? (
                <button
                  type="button"
                  data-testid="area-covered-style-retry"
                  onClick={(event) => {
                    event.stopPropagation();
                    setStyleErrorMessage(null);
                    setFallbackImageFailed(false);
                    styleSigRef.current = '';
                    setRetryNonce((n) => n + 1);
                  }}
                  className="pointer-events-auto inline-flex min-h-[28px] max-w-full items-center gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-3 py-1 text-[11px] font-medium text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors hover:bg-[var(--clipmax-surface-primary)]"
                >
                  <RefreshCw
                    className="h-3 w-3 shrink-0"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {styleErrorMessage
                      ? `${styleErrorMessage} Tap to retry`
                      : 'Base imagery · Retry live map'}
                  </span>
                </button>
              ) : (
                <span aria-hidden="true" />
              )}

              {selectedFeature ? (
                <div className="pointer-events-auto inline-flex max-w-full items-center gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] py-1 pr-1.5 pl-3 text-[11px] font-medium text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)]">
                  <span className="font-mono-tabular truncate">
                    {selectedFeature.kind === 'pin'
                      ? `${selectedFeature.pin.title} · ${selectedFeature.pin.latitude.toFixed(5)}, ${selectedFeature.pin.longitude.toFixed(5)}`
                      : `${selectedFeature.label} · ${selectedFeature.sublabel}`}
                  </span>
                  <button
                    type="button"
                    aria-label="Clear map selection"
                    onClick={() => setSelectedFeature(null)}
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)]"
                  >
                    <X className="h-3 w-3" strokeWidth={2.2} />
                  </button>
                </div>
              ) : mapStyle === 'heat' && measuredNetworkPointCount === 0 ? (
                <span className="truncate rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-3 py-1 text-[10.5px] font-medium text-[var(--clipmax-fg-muted)] shadow-[var(--clipmax-shadow-control)]">
                  No measured signal data for heat layer
                </span>
              ) : !hasAnyGeoData ? (
                <span className="truncate rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-3 py-1 text-[10.5px] font-medium text-[var(--clipmax-fg-muted)] shadow-[var(--clipmax-shadow-control)]">
                  No recorded geographic coverage yet
                </span>
              ) : null}
            </div>
          ) : null}

          {/* Continuous Floating Squircle Coverage Summary + 3 Separated Utility CTAs */}
          <FloatingSurface
            data-area-covered-summary
            role="region"
            aria-label="Coverage Summary"
            rounded="panel"
            className="pointer-events-auto w-full max-w-[480px] overflow-hidden bg-[var(--clipmax-bg-floating-dock)] px-3.5 py-3"
          >
            <div
              ref={containerRef}
              className="relative flex h-[148px] w-full items-stretch"
            >
              {/* LEFT ZONE: Continuous Live Coverage Summary */}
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
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="truncate text-[14px] font-semibold leading-tight tracking-[-0.01em] text-[var(--clipmax-fg-primary)]">
                      Coverage Summary
                    </h2>
                    {activeFilterLabel ? (
                      <span className="truncate text-[10.5px] font-medium text-[var(--clipmax-fg-muted)]">
                        {activeFilterLabel}
                      </span>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-2 items-center divide-x divide-[var(--clipmax-border-subtle)] py-1">
                    <div className="flex flex-col items-start pr-2.5">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono-tabular text-[22px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                          {analytics.totalRouteSegmentCount}
                        </span>
                        <span className="font-mono-tabular text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                          {formatAnalyticsDistance(analytics.totalDistanceMeters)}
                        </span>
                      </div>
                      <span className="mt-1.5 text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                        Routes
                      </span>
                    </div>

                    <div className="flex flex-col items-start pl-3">
                      <span className="font-mono-tabular text-[22px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                        {analytics.areasVisitedCount}
                      </span>
                      <span className="mt-1.5 text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                        Areas Visited
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 border-t border-[var(--clipmax-border-subtle)] pt-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Clock
                        className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-muted)]"
                        strokeWidth={1.85}
                        aria-hidden="true"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[10px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                          Last Activity
                        </span>
                        <span className="truncate text-[11.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
                          {lastActivityValue}
                        </span>
                      </div>
                    </div>

                    <div className="flex min-w-0 items-center gap-1.5">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-muted)]"
                        strokeWidth={1.85}
                        aria-hidden="true"
                      />
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="text-[10px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                          Selected Area
                        </span>
                        <span className="font-mono-tabular truncate text-[11.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
                          {selectedAreaLabel}
                        </span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </div>

              <div
                style={{ width: GUTTER_WIDTH }}
                className="shrink-0"
                aria-hidden="true"
              />

              {/* RIGHT ZONE: 3 Clearly Separated Floating CTAs */}
              <div
                data-area-covered-control-rail
                style={{ width: CONTROL_RAIL_WIDTH }}
                className="relative flex h-full shrink-0 flex-col items-center justify-between"
              >
                {/* CTA 1: Globe — Map Styles (`Default`, `Street`, `Terrain`, `Satellite`) */}
                {activeToolbar !== 'mapAppearance' ? (
                  <button
                    type="button"
                    data-testid="area-covered-btn-globe"
                    aria-label="Map Styles"
                    aria-expanded={false}
                    onClick={() => setActiveToolbar('mapAppearance')}
                    className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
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
                    aria-label="Close Map Styles toolbar"
                    onClick={() => setActiveToolbar('none')}
                    className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                  </button>
                )}

                {/* CTA 2: Layers — Direct Entry into Full-Screen Exploded Mode */}
                <button
                  type="button"
                  data-testid="area-covered-btn-layers"
                  aria-label="Enter Exploded Mode"
                  aria-pressed={explodedMode}
                  onClick={handleEnterExplodedMode}
                  className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Layers
                    className="h-[19px] w-[19px]"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                </button>

                {/* CTA 3: Cube — Strictly View Controls (`2D Flat`, `3D Tilt`, `Reset North`) */}
                {activeToolbar !== 'view' ? (
                  <button
                    type="button"
                    data-testid="area-covered-btn-cube"
                    aria-label="View Controls"
                    aria-expanded={false}
                    onClick={() => setActiveToolbar('view')}
                    className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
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
                    aria-label="Close View Controls toolbar"
                    onClick={() => setActiveToolbar('none')}
                    className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* ACTIVE EXPANDED TRAY (`mapAppearance` OR `view`) */}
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

                    <div
                      className="pointer-events-auto absolute top-0 bottom-0 left-0 flex flex-col justify-center overflow-hidden px-2.5 py-2.5"
                      style={{ width: leftZoneWidth }}
                    >
                      {activeToolbar === 'mapAppearance' ? (
                        <div
                          data-tray-content="mapAppearance"
                          className="grid h-full w-full grid-cols-3 gap-2"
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
                                className={`flex h-full flex-col items-start justify-between overflow-hidden rounded-[14px] border px-2.5 py-2.5 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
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
                                        ? 'Relief'
                                        : 'Signal'}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}

                      {activeToolbar === 'view' ? (
                        <div
                          data-tray-content="view"
                          className="flex h-full w-full flex-col justify-between py-1"
                        >
                          <div className="flex h-[58px] items-center justify-between gap-2 rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-2.5">
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Box
                                className="h-4 w-4 text-[var(--clipmax-fg-muted)]"
                                strokeWidth={1.9}
                                aria-hidden="true"
                              />
                              <span className="whitespace-nowrap text-[12px] font-semibold text-[var(--clipmax-fg-primary)]">
                                Perspective
                              </span>
                            </div>

                            <div
                              role="group"
                              aria-label="Perspective view mode"
                              className="inline-flex h-[36px] shrink-0 items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] p-0.5"
                            >
                              <button
                                type="button"
                                data-testid="area-covered-view-2d"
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
                                data-testid="area-covered-view-3d"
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

                          <button
                            type="button"
                            data-testid="area-covered-reset-north"
                            aria-label="Reset North"
                            onClick={handleResetOrientation}
                            className="flex h-[54px] w-full items-center justify-center gap-2 overflow-hidden rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-3 text-[12.5px] font-medium text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                          >
                            <Compass
                              className="h-4 w-4 shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="whitespace-nowrap">Reset North</span>
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          </FloatingSurface>
        </div>
      )}
    </div>
  );
}
