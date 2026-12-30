import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  type ErrorEvent as MapErrorEvent,
  type MapMouseEvent,
} from 'maplibre-gl';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
  AREA_COVERED_OVERLAY_OPTIONS,
  type AreaCoveredMapStyleId,
  type AreaCoveredOverlayId,
} from '../../data/analyticsVisualFixtures';
import {
  DEFAULT_MAP_CAMERA,
  type MapStyleId,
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
import type { SessionRouteGeoJson } from '../../services/gpsRecording';
import {
  buildHouseClustersGeoJson,
  findInspectableHouseClusterItem,
  type HouseClusterGeoJson,
} from '../../services/houseClusters';
import type { DeviceLocationFix } from '../../services/locationService';
import { resolveMapStyleSpec } from '../../services/mapProvider';
import type { NetworkStrengthGeoJson } from '../../services/networkMonitoring';
import { readStoredUiTheme, type UiTheme } from '../../theme/tokens';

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

function mapAreaStyleToProviderStyle(id: AreaCoveredMapStyleId): MapStyleId {
  if (id === 'street') return 'street';
  if (id === 'terrain') return 'heat';
  return 'satellite';
}

export type AreaCoveredActiveToolbar =
  | 'none'
  | 'mapAppearance'
  | 'layers'
  | 'view';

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

type SelectedAreaSelection =
  | { kind: 'pin'; pin: FieldPinRecord }
  | { kind: 'cluster'; featureId: string; label: string; sublabel: string };

function buildTraySvgPath(
  W: number,
  H: number,
  anchor: Exclude<AreaCoveredActiveToolbar, 'none'>,
): string {
  const Wleft = W - CONTROL_RAIL_WIDTH - GUTTER_WIDTH;
  const Xc = W - CONTROL_RAIL_WIDTH / 2;
  const Rb = SQUIRCLE_RADIUS;
  const Rt = TAB_RADIUS;

  if (anchor === 'layers') {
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
        <rect width="28" height="24" fill="#5D6F52" />
        <path
          d="M0 15 C8 11, 16 19, 28 12 L28 24 L0 24 Z"
          fill="#8C836E"
        />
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
        <path
          d="M0 14 Q9 7, 18 13 T28 9"
          fill="none"
          stroke="#B7B5AC"
          strokeWidth="1.5"
        />
        <path
          d="M0 19 Q10 12, 19 17 T28 14"
          fill="none"
          stroke="#D2D0C8"
          strokeWidth="1.4"
        />
        <path
          d="M0 8 Q11 2, 20 7 T28 4"
          fill="none"
          stroke="#6E6D66"
          strokeWidth="1.2"
        />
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
  analytics,
  deviceLocation = null,
  activeFilterLabel = null,
  nowMs = Date.now(),
}: AreaCoveredScreenProps) {
  const shouldReduceMotion = useReducedMotion();
  const activeTheme = propTheme ?? readStoredUiTheme();

  const [activeToolbar, setActiveToolbar] =
    useState<AreaCoveredActiveToolbar>('none');
  const [mapStyle, setMapStyle] = useState<AreaCoveredMapStyleId>('default');
  const [overlayVisibility, setOverlayVisibility] = useState<
    Record<AreaCoveredOverlayId, boolean>
  >({
    routes: true,
    recordedPins: true,
    networkStrength: false,
    houseClusters: false,
    coverageAreas: true,
  });
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [explodedMode, setExplodedMode] = useState(false);
  const [selectedFeature, setSelectedFeature] =
    useState<SelectedAreaSelection | null>(null);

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

  const mapHostRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<MapLibreMap | null>(null);
  const styleSigRef = useRef('');
  const hasFittedInitialBoundsRef = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [liveMapState, setLiveMapState] = useState<LiveMapState>('loading');
  const [fallbackImageFailed, setFallbackImageFailed] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const coverageRef = useRef<VisitedAreaCellGeoJson>(
    analytics.coverageCellsGeoJson,
  );
  const routesRef = useRef<SessionRouteGeoJson>(analytics.filteredRoutesGeoJson);
  const networkRef = useRef<NetworkStrengthGeoJson>(
    analytics.filteredNetworkGeoJson,
  );
  const clustersRef = useRef<HouseClusterGeoJson>(interactiveClustersGeoJson);
  const pinsRef = useRef<FieldPinGeoJson>(interactivePinsGeoJson);
  const visibilityRef = useRef(overlayVisibility);
  const themeRef = useRef<UiTheme>(activeTheme);
  const analyticsRef = useRef(analytics);

  coverageRef.current = analytics.coverageCellsGeoJson;
  routesRef.current = analytics.filteredRoutesGeoJson;
  networkRef.current = analytics.filteredNetworkGeoJson;
  clustersRef.current = interactiveClustersGeoJson;
  pinsRef.current = interactivePinsGeoJson;
  visibilityRef.current = overlayVisibility;
  themeRef.current = activeTheme;
  analyticsRef.current = analytics;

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

  const syncAllMapLayers = useCallback((map: MapLibreMap) => {
    const isLight = themeRef.current === 'light';
    const vis = visibilityRef.current;

    // 1. Coverage Polygons (real 200m visited WGS84 cells)
    const covVis = vis.coverageAreas ? 'visible' : 'none';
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
    const routeVis = vis.routes ? 'visible' : 'none';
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

    const activeColor = isLight ? '#202124' : '#E8EAED';
    const completedColor = isLight ? '#5F6368' : '#9AA0A6';
    const casingColor = isLight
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
          'line-width': ['case', ['get', 'isFocused'], 7, 5],
          'line-opacity': 0.85,
        },
      });
    } else {
      map.setLayoutProperty(AC_ROUTES_CASING_LAYER_ID, 'visibility', routeVis);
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
          'line-width': ['case', ['get', 'isFocused'], 4.2, 3],
          'line-opacity': 0.92,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_ROUTES_COMPLETED_LAYER_ID,
        'visibility',
        routeVis,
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
          'line-color': activeColor,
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
    }

    if (!map.getLayer(AC_ROUTES_POINTS_LAYER_ID)) {
      map.addLayer({
        id: AC_ROUTES_POINTS_LAYER_ID,
        type: 'circle',
        source: AC_ROUTES_SOURCE_ID,
        filter: ['==', ['geometry-type'], 'Point'],
        layout: { visibility: routeVis },
        paint: {
          'circle-radius': 4.5,
          'circle-color': activeColor,
          'circle-stroke-color': casingColor,
          'circle-stroke-width': 2,
        },
      });
    } else {
      map.setLayoutProperty(AC_ROUTES_POINTS_LAYER_ID, 'visibility', routeVis);
    }

    // 3. Network Strength Measurements
    const netVis = vis.networkStrength ? 'visible' : 'none';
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

    const netStroke = isLight ? '#FFFFFF' : '#202124';
    const unmeasuredStroke = isLight ? '#5F6368' : '#9AA0A6';

    if (!map.getLayer(AC_NETWORK_POINTS_LAYER_ID)) {
      map.addLayer({
        id: AC_NETWORK_POINTS_LAYER_ID,
        type: 'circle',
        source: AC_NETWORK_SOURCE_ID,
        filter: ['!=', ['get', 'signalTier'], 'unmeasured'],
        layout: { visibility: netVis },
        paint: {
          'circle-radius': 6,
          'circle-color': [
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
          ],
          'circle-stroke-color': netStroke,
          'circle-stroke-width': 1.8,
          'circle-opacity': 0.92,
        },
      });
    } else {
      map.setLayoutProperty(AC_NETWORK_POINTS_LAYER_ID, 'visibility', netVis);
    }

    if (!map.getLayer(AC_NETWORK_UNMEASURED_LAYER_ID)) {
      map.addLayer({
        id: AC_NETWORK_UNMEASURED_LAYER_ID,
        type: 'circle',
        source: AC_NETWORK_SOURCE_ID,
        filter: ['==', ['get', 'signalTier'], 'unmeasured'],
        layout: { visibility: netVis },
        paint: {
          'circle-radius': 4.5,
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

    // 4. House Clusters (P.U. observation counts only)
    const clusterVis = vis.houseClusters ? 'visible' : 'none';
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

    const clusterFill = isLight ? '#1D4ED8' : '#2563EB';
    const clusterStrokeBase = isLight ? '#FFFFFF' : '#202124';
    const singleStroke = isLight ? '#1D4ED8' : '#60A5FA';
    const ungroupedStroke = isLight ? '#B45309' : '#FBBF24';

    if (!map.getLayer(AC_CLUSTERS_SINGLE_LAYER_ID)) {
      map.addLayer({
        id: AC_CLUSTERS_SINGLE_LAYER_ID,
        type: 'circle',
        source: AC_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'single-observation'],
        layout: { visibility: clusterVis },
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 14, 11.5],
          'circle-color': isLight
            ? 'rgba(29, 78, 216, 0.14)'
            : 'rgba(96, 165, 250, 0.18)',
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
          'circle-color': isLight
            ? 'rgba(180, 83, 9, 0.12)'
            : 'rgba(251, 191, 36, 0.14)',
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
            '#FACC15',
            clusterStrokeBase,
          ],
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3, 2.2],
          'circle-opacity': 0.94,
        },
      });
    } else {
      map.setLayoutProperty(
        AC_CLUSTERS_CIRCLES_LAYER_ID,
        'visibility',
        clusterVis,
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
          'text-color': '#FFFFFF',
          'text-halo-color': 'rgba(15, 23, 42, 0.35)',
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

    // 5. Recorded Pins
    const pinsVis = vis.recordedPins ? 'visible' : 'none';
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
          padding: { top: 64, right: 32, bottom: 44, left: 32 },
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
      });

      mapInstanceRef.current = instance;

      const handleLoad = () => {
        if (disposed || !instance) return;
        setMapReady(true);
        fitMapToCoverageBounds(instance, true);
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

      const handleInteractiveClick = (event: MapMouseEvent) => {
        if (disposed || !instance) return;
        setActiveToolbar('none');

        const queryLayers: string[] = [];
        if (visibilityRef.current.recordedPins) {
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
        if (visibilityRef.current.houseClusters) {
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
          const clusterItem = findInspectableHouseClusterItem(
            analyticsRef.current.houseClustersResult,
            featureId,
          );
          if (clusterItem) {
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
            return;
          }
        }

        setSelectedFeature(null);
      };

      instance.on('load', handleLoad);
      instance.on('idle', handleIdle);
      instance.on('error', handleError);
      instance.on('click', handleInteractiveClick);
      setMapReady(true);
    } catch {
      if (!disposed) {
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
      mapInstanceRef.current = null;
      setMapReady(false);
      instance?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  // Apply MapLibre styles cleanly and re-attach all live vector layers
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
        syncAllMapLayers(map);
        if (!hasFittedInitialBoundsRef.current) {
          fitMapToCoverageBounds(map, true);
        }
        setLiveMapState('ready');
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    mapStyle,
    activeTheme,
    viewMode,
    mapReady,
    retryNonce,
    syncAllMapLayers,
    fitMapToCoverageBounds,
  ]);

  // Keep live GeoJSON data and visibility synchronized when data or toggles change
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    syncAllMapLayers(map);
  }, [
    mapReady,
    syncAllMapLayers,
    analytics,
    overlayVisibility,
    interactivePinsGeoJson,
    interactiveClustersGeoJson,
    activeTheme,
  ]);

  // Sync 2D Flat / 3D Tilt / Exploded camera pitch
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
      fitMapToCoverageBounds(map, false);
    }
  }, [mapReady, fitMapToCoverageBounds]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (activeToolbar !== 'none') {
          setActiveToolbar('none');
        } else if (selectedFeature) {
          setSelectedFeature(null);
        } else {
          onBack();
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [activeToolbar, selectedFeature, onBack]);

  function toggleOverlay(id: AreaCoveredOverlayId) {
    setOverlayVisibility((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }

  function handleMapContainerClick() {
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

  const hasAnyGeoData =
    analytics.totalGpsSampleCount > 0 ||
    analytics.totalPinsCount > 0 ||
    analytics.filteredNetworkGeoJson.features.length > 0;

  const transitionConfig = shouldReduceMotion
    ? { duration: 0.05 }
    : { duration: 0.21, ease: 'easeOut' as const };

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
      return `${analytics.totalPinsCount} ${analytics.totalPinsCount === 1 ? 'pin' : 'pins'} · Tap map`;
    }
    return 'No selection';
  }, [selectedFeature, analytics.totalPinsCount]);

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
        {/* Expansive Map Region */}
        <div
          data-area-covered-map-region
          onClick={handleMapContainerClick}
          className="relative min-h-0 flex-1 w-full overflow-hidden bg-[var(--clipmax-bg-main)]"
        >
          {/* Real MapLibre GL JS Canvas */}
          <div className="pointer-events-auto absolute inset-0 z-0 h-full w-full overflow-hidden">
            <div
              ref={mapHostRef}
              aria-label="Interactive coverage map"
              className="h-full w-full"
            />
          </div>

          {/* Safe bundled base imagery shown only if live map tiles/WebGL are unavailable */}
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

              <div
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/55 via-black/22 to-transparent"
              />
            </div>
          ) : null}

          {/* Exploded Mode Layer Stack Readout (live feature counts) */}
          {explodedMode ? (
            <div
              data-area-covered-exploded-planes
              className="pointer-events-none absolute inset-x-4 bottom-12 z-[3] flex flex-col gap-1.5"
            >
              {AREA_COVERED_OVERLAY_OPTIONS.map((layer, index) => {
                const countLabel =
                  layer.id === 'routes'
                    ? `${analytics.totalRouteSegmentCount} seg`
                    : layer.id === 'recordedPins'
                      ? `${analytics.totalPinsCount} pins`
                      : layer.id === 'networkStrength'
                        ? `${analytics.filteredNetworkGeoJson.features.length} fixes`
                        : layer.id === 'houseClusters'
                          ? `${analytics.filteredHouseClustersGeoJson.features.length} nodes`
                          : `${analytics.areasVisitedCount} areas`;
                return (
                  <div
                    key={layer.id}
                    className="flex items-center justify-between rounded-[10px] border border-[rgba(255,255,255,0.16)] bg-[#202124]/85 px-3 py-1.5 backdrop-blur-sm"
                  >
                    <span className="font-mono-tabular text-[10px] font-medium text-[#9AA0A6]">
                      Layer {index + 1} · {countLabel}
                    </span>
                    <span className="text-[11.5px] font-medium text-[#E8EAED]">
                      {layer.label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Top legibility scrim */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-10 h-20 bg-gradient-to-b from-[#202124]/65 via-[#202124]/25 to-transparent"
          />

          {/* Floating Header */}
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

          {/* Bottom Map Status Bar */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-center justify-between gap-2 px-3 pb-2.5">
            {liveMapState === 'loading' ? (
              <div
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1.5 rounded-full border border-[rgba(255,255,255,0.14)] bg-[#202124]/82 px-2.5 py-1 text-[11px] font-medium text-[#E8EAED] backdrop-blur-sm"
              >
                <Loader2
                  className="h-3 w-3 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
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
                <RefreshCw
                  className="h-3 w-3 shrink-0"
                  strokeWidth={2}
                  aria-hidden="true"
                />
                <span>Base imagery · Retry live map</span>
              </button>
            ) : (
              <span aria-hidden="true" />
            )}

            {!hasAnyGeoData ? (
              <span className="truncate rounded-full border border-[rgba(255,255,255,0.14)] bg-[#202124]/82 px-2.5 py-1 text-[10.5px] font-medium text-[#E8EAED] backdrop-blur-sm">
                No recorded geographic coverage yet
              </span>
            ) : selectedFeature?.kind === 'pin' ? (
              <span className="font-mono-tabular truncate rounded-full border border-[rgba(255,255,255,0.16)] bg-[#202124]/88 px-2.5 py-1 text-[10.5px] font-medium text-[#E8EAED] backdrop-blur-sm">
                {selectedFeature.pin.latitude.toFixed(5)},{' '}
                {selectedFeature.pin.longitude.toFixed(5)}
              </span>
            ) : selectedFeature?.kind === 'cluster' ? (
              <span className="truncate rounded-full border border-[rgba(255,255,255,0.16)] bg-[#202124]/88 px-2.5 py-1 text-[10.5px] font-medium text-[#E8EAED] backdrop-blur-sm">
                {selectedFeature.sublabel}
              </span>
            ) : null}
          </div>
        </div>

        {/* Docked Coverage Summary Panel */}
        <section
          data-area-covered-summary
          aria-label="Coverage Summary"
          className="relative flex w-full shrink-0 items-center overflow-hidden border-t border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-3 py-3 min-[412px]:px-3.5"
        >
          <div
            ref={containerRef}
            className="relative flex h-[148px] w-full items-stretch"
          >
            {/* LEFT ZONE: Live Coverage Readouts */}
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
                  {activeFilterLabel
                    ? `Coverage Summary · ${activeFilterLabel}`
                    : 'Coverage Summary'}
                </h2>

                <div className="mt-1 grid grid-cols-2 gap-2">
                  <div className="flex h-[56px] flex-col items-center justify-center rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2 py-1.5 text-center">
                    <div className="flex items-baseline justify-center gap-1.5">
                      <span className="font-mono-tabular text-[19px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                        {analytics.totalRouteSegmentCount}
                      </span>
                      <span className="font-mono-tabular text-[10.5px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                        {formatAnalyticsDistance(analytics.totalDistanceMeters)}
                      </span>
                    </div>
                    <span className="mt-1 truncate text-[11px] font-medium leading-none text-[var(--clipmax-fg-muted)]">
                      Routes
                    </span>
                  </div>

                  <div className="flex h-[56px] flex-col items-center justify-center rounded-[14px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2 py-1.5 text-center">
                    <span className="font-mono-tabular text-[19px] font-semibold leading-none text-[var(--clipmax-fg-primary)]">
                      {analytics.areasVisitedCount}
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
                        {lastActivityValue}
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

            {/* RIGHT ZONE: Fixed 48dp Control Rail */}
            <div
              data-area-covered-control-rail
              style={{ width: CONTROL_RAIL_WIDTH }}
              className="relative flex h-full shrink-0 flex-col items-center justify-between"
            >
              {activeToolbar !== 'mapAppearance' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-globe"
                  aria-label="Map Appearance"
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
                  aria-label="Close Map Appearance toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                </button>
              )}

              {activeToolbar !== 'layers' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-layers"
                  aria-label="Layers"
                  aria-expanded={false}
                  onClick={() => setActiveToolbar('layers')}
                  className="circle-control flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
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
                  className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                </button>
              )}

              {activeToolbar !== 'view' ? (
                <button
                  type="button"
                  data-testid="area-covered-btn-cube"
                  aria-label="View / 3D"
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
                  aria-label="Close View toolbar"
                  onClick={() => setActiveToolbar('none')}
                  className="circle-control z-30 flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-5 w-5" strokeWidth={2.2} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* ACTIVE EXPANDED TRAY */}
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

                    {activeToolbar === 'layers' ? (
                      <div
                        data-tray-content="layers"
                        className="flex h-full w-full flex-col justify-between"
                      >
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
                            <RouteIcon
                              className="h-[13px] w-[13px] shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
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
                            <MapPin
                              className="h-[13px] w-[13px] shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="whitespace-nowrap">
                              Recorded Pins
                            </span>
                          </button>
                        </div>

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
                            <Radio
                              className="h-[13px] w-[13px] shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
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
                            <Building2
                              className="h-[13px] w-[13px] shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="whitespace-nowrap">
                              House Clusters
                            </span>
                          </button>
                        </div>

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
                            <Shield
                              className="h-[13px] w-[13px] shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="whitespace-nowrap">Coverage</span>
                          </button>
                        </div>
                      </div>
                    ) : null}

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
                            <Compass
                              className="h-3.5 w-3.5 shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span className="whitespace-nowrap">
                              Reset North
                            </span>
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
                            <Layers
                              className="h-3.5 w-3.5 shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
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
