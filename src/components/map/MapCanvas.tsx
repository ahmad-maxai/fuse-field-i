import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  setWorkerUrl,
  type ErrorEvent as MapErrorEvent,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import type { DeviceLocationFix } from '../../services/locationService';
import type { FieldPinGeoJson } from '../../services/fieldPins';
import type {
  RouteBounds,
  SessionRouteGeoJson,
} from '../../services/gpsRecording';
import type { NetworkStrengthGeoJson } from '../../services/networkMonitoring';
import type { HouseClusterGeoJson } from '../../services/houseClusters';

setWorkerUrl(maplibreWorkerUrl);
import type {
  ExplodedLayerId,
  MapCameraState,
  MapStyleId,
  MapViewMode,
} from '../../data/mapVisualConfig';
import {
  resolveMapStyleSpec,
  type AttributionEntry,
  type MapProviderId,
} from '../../services/mapProvider';
import {
  projectGeoQuadFromMap,
  resolveReferenceGeoBounds,
  type ProjectedGeoQuad,
  type SpatialGeoBounds,
} from '../../services/spatialLayers';
import { queryTileLocationName } from '../../services/geographicInspection';
import type { UiTheme } from '../../theme/tokens';
import { ExplodedSpatialStack } from './ExplodedSpatialStack';

export interface MapRecenterRequest {
  id: number;
  latitude: number;
  longitude: number;
}

export interface MapRouteFocusRequest {
  id: number;
  sessionId: string;
  bounds: RouteBounds;
}

export interface MapPinFocusRequest {
  id: number;
  pinId: string;
  latitude: number;
  longitude: number;
}

export interface MapCanvasProps {
  selectedStyle: MapStyleId;
  viewMode: MapViewMode;
  explodedOpen: boolean;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  focusedLayerId: ExplodedLayerId | null;
  theme: UiTheme;
  camera: MapCameraState;
  onCameraChange: (next: MapCameraState) => void;
  onAttributionChange: (items: readonly AttributionEntry[]) => void;
  deviceLocation?: DeviceLocationFix | null;
  recenterRequest?: MapRecenterRequest | null;
  routesGeoJson?: SessionRouteGeoJson | null;
  routeFocusRequest?: MapRouteFocusRequest | null;
  pinsGeoJson?: FieldPinGeoJson | null;
  pinFocusRequest?: MapPinFocusRequest | null;
  onSelectPin?: (pinId: string) => void;
  networkStrengthGeoJson?: NetworkStrengthGeoJson | null;
  onSelectNetworkMeasurement?: (measurementId: string) => void;
  houseClustersGeoJson?: HouseClusterGeoJson | null;
  houseClusterCount?: number;
  onSelectHouseCluster?: (featureId: string) => void;
  isPickingLocation?: boolean;
  onPickLocation?: (coords: { latitude: number; longitude: number }) => void;
  inspectedCoords?: { latitude: number; longitude: number } | null;
  onLongPressLocation?: (info: {
    latitude: number;
    longitude: number;
    locationName: string | null;
  }) => void;
}

const ROUTES_SOURCE_ID = 'fieldi-session-routes';
const ROUTES_CASING_LAYER_ID = 'fieldi-routes-casing';
const ROUTES_COMPLETED_LAYER_ID = 'fieldi-routes-completed';
const ROUTES_ACTIVE_LAYER_ID = 'fieldi-routes-active';
const ROUTES_INTERRUPTED_LAYER_ID = 'fieldi-routes-interrupted';
const ROUTES_POINTS_LAYER_ID = 'fieldi-routes-points';

const PINS_SOURCE_ID = 'fieldi-field-pins';
const PINS_WAYPOINT_LAYER_ID = 'fieldi-pins-waypoint';
const PINS_OBSERVATION_LAYER_ID = 'fieldi-pins-observation';
const PINS_QUICK_CAPTURE_LAYER_ID = 'fieldi-pins-quick-capture';
const ALL_PIN_LAYER_IDS = [
  PINS_WAYPOINT_LAYER_ID,
  PINS_OBSERVATION_LAYER_ID,
  PINS_QUICK_CAPTURE_LAYER_ID,
];

const NETWORK_SOURCE_ID = 'fieldi-network-strength';
const NETWORK_POINTS_LAYER_ID = 'fieldi-network-points';
const NETWORK_UNMEASURED_LAYER_ID = 'fieldi-network-unmeasured';

const HOUSE_CLUSTERS_SOURCE_ID = 'fieldi-house-clusters';
const HOUSE_CLUSTERS_SINGLE_LAYER_ID = 'fieldi-house-clusters-single';
const HOUSE_CLUSTERS_UNGROUPED_LAYER_ID = 'fieldi-house-clusters-ungrouped';
const HOUSE_CLUSTERS_CIRCLES_LAYER_ID = 'fieldi-house-clusters-circles';
const HOUSE_CLUSTERS_COUNT_LAYER_ID = 'fieldi-house-clusters-count';
const ALL_HOUSE_CLUSTER_LAYER_IDS = [
  HOUSE_CLUSTERS_CIRCLES_LAYER_ID,
  HOUSE_CLUSTERS_COUNT_LAYER_ID,
  HOUSE_CLUSTERS_SINGLE_LAYER_ID,
  HOUSE_CLUSTERS_UNGROUPED_LAYER_ID,
];

const EMPTY_ROUTES_GEOJSON: SessionRouteGeoJson = {
  type: 'FeatureCollection',
  features: [],
};

const EMPTY_PINS_GEOJSON: FieldPinGeoJson = {
  type: 'FeatureCollection',
  features: [],
};

const EMPTY_NETWORK_GEOJSON: NetworkStrengthGeoJson = {
  type: 'FeatureCollection',
  features: [],
};

const EMPTY_HOUSE_CLUSTERS_GEOJSON: HouseClusterGeoJson = {
  type: 'FeatureCollection',
  features: [],
};

type MapStatus = 'loading' | 'ready' | 'error' | 'unavailable';

export function MapCanvas({
  selectedStyle,
  viewMode,
  explodedOpen,
  layerVisibility,
  focusedLayerId,
  theme,
  camera,
  onCameraChange,
  onAttributionChange,
  deviceLocation = null,
  recenterRequest = null,
  routesGeoJson = null,
  routeFocusRequest = null,
  pinsGeoJson = null,
  pinFocusRequest = null,
  onSelectPin,
  networkStrengthGeoJson = null,
  onSelectNetworkMeasurement,
  houseClustersGeoJson = null,
  houseClusterCount = 0,
  onSelectHouseCluster,
  isPickingLocation = false,
  onPickLocation,
  inspectedCoords = null,
  onLongPressLocation,
}: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const boundsRef = useRef<SpatialGeoBounds | null>(null);
  const cameraRef = useRef<MapCameraState>(camera);
  const onCameraChangeRef = useRef(onCameraChange);
  const styleSignatureRef = useRef<string>('');
  const locationMarkerRef = useRef<MapLibreMarker | null>(null);
  const accuracyMarkerRef = useRef<MapLibreMarker | null>(null);
  const accuracyRingElRef = useRef<HTMLDivElement | null>(null);
  const deviceLocationRef = useRef<DeviceLocationFix | null>(deviceLocation);
  const routesGeoJsonRef = useRef<SessionRouteGeoJson>(
    routesGeoJson ?? EMPTY_ROUTES_GEOJSON,
  );
  const pinsGeoJsonRef = useRef<FieldPinGeoJson>(
    pinsGeoJson ?? EMPTY_PINS_GEOJSON,
  );
  const networkGeoJsonRef = useRef<NetworkStrengthGeoJson>(
    networkStrengthGeoJson ?? EMPTY_NETWORK_GEOJSON,
  );
  const networkLayerVisibleRef = useRef<boolean>(
    layerVisibility['network-strength'],
  );
  const houseClustersGeoJsonRef = useRef<HouseClusterGeoJson>(
    houseClustersGeoJson ?? EMPTY_HOUSE_CLUSTERS_GEOJSON,
  );
  const houseClustersLayerVisibleRef = useRef<boolean>(
    layerVisibility['house-clusters'],
  );
  const onSelectPinRef = useRef(onSelectPin);
  const onSelectNetworkRef = useRef(onSelectNetworkMeasurement);
  const onSelectHouseClusterRef = useRef(onSelectHouseCluster);
  const isPickingLocationRef = useRef(isPickingLocation);
  const onPickLocationRef = useRef(onPickLocation);
  const onLongPressLocationRef = useRef(onLongPressLocation);
  const inspectedMarkerRef = useRef<MapLibreMarker | null>(null);
  const themeRef = useRef<UiTheme>(theme);
  const hasAutoCenteredRef = useRef(false);
  const lastRecenterIdRef = useRef<number | null>(null);
  const lastRouteFocusIdRef = useRef<number | null>(null);
  const lastPinFocusIdRef = useRef<number | null>(null);
  const targetPitchRef = useRef<number>(
    explodedOpen ? 52 : viewMode === '3d' ? 50 : 0,
  );
  const explodedOpenRef = useRef<boolean>(explodedOpen);
  const moveRafRef = useRef<number | null>(null);

  deviceLocationRef.current = deviceLocation;
  routesGeoJsonRef.current = routesGeoJson ?? EMPTY_ROUTES_GEOJSON;
  pinsGeoJsonRef.current = pinsGeoJson ?? EMPTY_PINS_GEOJSON;
  networkGeoJsonRef.current = networkStrengthGeoJson ?? EMPTY_NETWORK_GEOJSON;
  networkLayerVisibleRef.current = layerVisibility['network-strength'];
  houseClustersGeoJsonRef.current =
    houseClustersGeoJson ?? EMPTY_HOUSE_CLUSTERS_GEOJSON;
  houseClustersLayerVisibleRef.current = layerVisibility['house-clusters'];
  onSelectPinRef.current = onSelectPin;
  onSelectNetworkRef.current = onSelectNetworkMeasurement;
  onSelectHouseClusterRef.current = onSelectHouseCluster;
  isPickingLocationRef.current = isPickingLocation;
  onPickLocationRef.current = onPickLocation;
  onLongPressLocationRef.current = onLongPressLocation;
  themeRef.current = theme;

  cameraRef.current = camera;
  onCameraChangeRef.current = onCameraChange;
  explodedOpenRef.current = explodedOpen;
  targetPitchRef.current = explodedOpen ? 52 : viewMode === '3d' ? 50 : 0;

  const [status, setStatus] = useState<MapStatus>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [overrideProvider, setOverrideProvider] = useState<
    MapProviderId | undefined
  >(undefined);
  const [retryNonce, setRetryNonce] = useState(0);
  const [projectedQuad, setProjectedQuad] = useState<ProjectedGeoQuad | null>(
    null,
  );
  const [mapReady, setMapReady] = useState(false);

  const syncAccuracyRingScale = useCallback((map: MapLibreMap) => {
    const ringEl = accuracyRingElRef.current;
    const fix = deviceLocationRef.current;
    if (!ringEl || !fix || fix.accuracyMeters === null || fix.accuracyMeters <= 0) {
      if (ringEl) ringEl.style.display = 'none';
      return;
    }
    const zoom = map.getZoom();
    const metersPerPixel =
      (156543.03392 * Math.cos((fix.latitude * Math.PI) / 180)) /
      Math.pow(2, zoom);
    if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) {
      ringEl.style.display = 'none';
      return;
    }
    const diameterPx = Math.min(
      260,
      Math.max(24, (fix.accuracyMeters * 2) / metersPerPixel),
    );
    ringEl.style.display = 'block';
    ringEl.style.width = `${diameterPx}px`;
    ringEl.style.height = `${diameterPx}px`;
  }, []);

  const syncProjectedGeometry = useCallback((map: MapLibreMap) => {
    if (explodedOpenRef.current) {
      const center = map.getCenter();
      const zoom = map.getZoom();
      const nextBounds = resolveReferenceGeoBounds(
        center.lng,
        center.lat,
        zoom,
        boundsRef.current,
      );
      boundsRef.current = nextBounds;
      setProjectedQuad(projectGeoQuadFromMap(map, nextBounds));
    }
    syncAccuracyRingScale(map);
  }, [syncAccuracyRingScale]);

  const syncRouteLayers = useCallback((map: MapLibreMap) => {
    const data = routesGeoJsonRef.current;
    const isLight = themeRef.current === 'light';
    const existingSource = map.getSource(ROUTES_SOURCE_ID) as
      | { setData?: (next: SessionRouteGeoJson) => void }
      | undefined;

    if (existingSource && typeof existingSource.setData === 'function') {
      existingSource.setData(data);
    } else {
      map.addSource(ROUTES_SOURCE_ID, {
        type: 'geojson',
        data: data as never,
      });
    }

    const activeColor = isLight ? '#202124' : '#E8EAED';
    const completedColor = isLight ? '#5F6368' : '#9AA0A6';
    const casingColor = isLight ? 'rgba(255,255,255,0.75)' : 'rgba(32,33,36,0.85)';

    if (!map.getLayer(ROUTES_CASING_LAYER_ID)) {
      map.addLayer({
        id: ROUTES_CASING_LAYER_ID,
        type: 'line',
        source: ROUTES_SOURCE_ID,
        filter: ['==', ['geometry-type'], 'LineString'],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': casingColor,
          'line-width': ['case', ['get', 'isFocused'], 7, 5],
          'line-opacity': 0.85,
        },
      });
    }

    if (!map.getLayer(ROUTES_COMPLETED_LAYER_ID)) {
      map.addLayer({
        id: ROUTES_COMPLETED_LAYER_ID,
        type: 'line',
        source: ROUTES_SOURCE_ID,
        filter: [
          'all',
          ['==', ['geometry-type'], 'LineString'],
          ['!=', ['get', 'sessionStatus'], 'active'],
          ['!=', ['get', 'interrupted'], true],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': completedColor,
          'line-width': ['case', ['get', 'isFocused'], 4.2, 2.8],
          'line-opacity': 0.9,
        },
      });
    }

    if (!map.getLayer(ROUTES_ACTIVE_LAYER_ID)) {
      map.addLayer({
        id: ROUTES_ACTIVE_LAYER_ID,
        type: 'line',
        source: ROUTES_SOURCE_ID,
        filter: [
          'all',
          ['==', ['geometry-type'], 'LineString'],
          ['==', ['get', 'sessionStatus'], 'active'],
          ['!=', ['get', 'interrupted'], true],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': activeColor,
          'line-width': ['case', ['get', 'isFocused'], 4.6, 3.4],
          'line-opacity': 0.98,
        },
      });
    }

    if (!map.getLayer(ROUTES_INTERRUPTED_LAYER_ID)) {
      map.addLayer({
        id: ROUTES_INTERRUPTED_LAYER_ID,
        type: 'line',
        source: ROUTES_SOURCE_ID,
        filter: [
          'all',
          ['==', ['geometry-type'], 'LineString'],
          ['==', ['get', 'interrupted'], true],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': activeColor,
          'line-width': ['case', ['get', 'isFocused'], 4, 3],
          'line-dasharray': [2, 2],
          'line-opacity': 0.85,
        },
      });
    }

    if (!map.getLayer(ROUTES_POINTS_LAYER_ID)) {
      map.addLayer({
        id: ROUTES_POINTS_LAYER_ID,
        type: 'circle',
        source: ROUTES_SOURCE_ID,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: {
          'circle-radius': [
            'case',
            ['==', ['get', 'kind'], 'single'],
            5,
            ['get', 'isFocused'],
            5.5,
            4,
          ],
          'circle-color': activeColor,
          'circle-stroke-color': casingColor,
          'circle-stroke-width': 2,
        },
      });
    }
  }, []);

  const syncPinLayers = useCallback((map: MapLibreMap) => {
    const data = pinsGeoJsonRef.current;
    const isLight = themeRef.current === 'light';
    const existingSource = map.getSource(PINS_SOURCE_ID) as
      | { setData?: (next: FieldPinGeoJson) => void }
      | undefined;

    if (existingSource && typeof existingSource.setData === 'function') {
      existingSource.setData(data);
    } else {
      map.addSource(PINS_SOURCE_ID, {
        type: 'geojson',
        data: data as never,
      });
    }

    const fg = isLight ? '#202124' : '#E8EAED';
    const bg = isLight ? '#FFFFFF' : '#202124';
    const obsFill = isLight ? '#3C4043' : '#9AA0A6';
    const qcFill = isLight ? '#202124' : '#E8EAED';

    // Waypoint: crisp hollow ring marker
    if (!map.getLayer(PINS_WAYPOINT_LAYER_ID)) {
      map.addLayer({
        id: PINS_WAYPOINT_LAYER_ID,
        type: 'circle',
        source: PINS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'waypoint'],
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 9, 6.5],
          'circle-color': bg,
          'circle-stroke-color': fg,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3.5, 2.5],
        },
      });
    }

    // Observation: solid neutral marker with crisp border
    if (!map.getLayer(PINS_OBSERVATION_LAYER_ID)) {
      map.addLayer({
        id: PINS_OBSERVATION_LAYER_ID,
        type: 'circle',
        source: PINS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'observation'],
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 9.5, 7],
          'circle-color': obsFill,
          'circle-stroke-color': bg,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3, 2],
        },
      });
    }

    // Quick Capture: larger high-contrast ringed marker
    if (!map.getLayer(PINS_QUICK_CAPTURE_LAYER_ID)) {
      map.addLayer({
        id: PINS_QUICK_CAPTURE_LAYER_ID,
        type: 'circle',
        source: PINS_SOURCE_ID,
        filter: ['==', ['get', 'kind'], 'quick-capture'],
        paint: {
          'circle-radius': ['case', ['get', 'isFocused'], 11, 8.5],
          'circle-color': qcFill,
          'circle-stroke-color': bg,
          'circle-stroke-width': ['case', ['get', 'isFocused'], 3.5, 2.5],
        },
      });
    }
  }, []);

  const syncNetworkStrengthLayers = useCallback((map: MapLibreMap) => {
    const data = networkGeoJsonRef.current;
    const isLight = themeRef.current === 'light';
    const visibility = networkLayerVisibleRef.current ? 'visible' : 'none';
    const existingSource = map.getSource(NETWORK_SOURCE_ID) as
      | { setData?: (next: NetworkStrengthGeoJson) => void }
      | undefined;

    if (existingSource && typeof existingSource.setData === 'function') {
      existingSource.setData(data);
    } else {
      map.addSource(NETWORK_SOURCE_ID, {
        type: 'geojson',
        data: data as never,
      });
    }

    const strokeBase = isLight ? '#FFFFFF' : '#202124';
    const unmeasuredStroke = isLight ? '#5F6368' : '#9AA0A6';

    // Real measured signal points (strong / moderate / weak / loss)
    // Distinct semantic palette strictly on genuine radio measurements — no fake heatmaps
    if (!map.getLayer(NETWORK_POINTS_LAYER_ID)) {
      map.addLayer({
        id: NETWORK_POINTS_LAYER_ID,
        type: 'circle',
        source: NETWORK_SOURCE_ID,
        filter: ['!=', ['get', 'signalTier'], 'unmeasured'],
        layout: { visibility },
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
          'circle-stroke-color': strokeBase,
          'circle-stroke-width': 1.8,
          'circle-opacity': 0.92,
        },
      });
    } else {
      map.setLayoutProperty(NETWORK_POINTS_LAYER_ID, 'visibility', visibility);
    }

    // Connectivity-only points lacking radio dBm (rendered as subtle hollow rings, never weak/strong)
    if (!map.getLayer(NETWORK_UNMEASURED_LAYER_ID)) {
      map.addLayer({
        id: NETWORK_UNMEASURED_LAYER_ID,
        type: 'circle',
        source: NETWORK_SOURCE_ID,
        filter: ['==', ['get', 'signalTier'], 'unmeasured'],
        layout: { visibility },
        paint: {
          'circle-radius': 4.5,
          'circle-color': 'rgba(0,0,0,0)',
          'circle-stroke-color': unmeasuredStroke,
          'circle-stroke-width': 1.6,
          'circle-opacity': 0.85,
        },
      });
    } else {
      map.setLayoutProperty(NETWORK_UNMEASURED_LAYER_ID, 'visibility', visibility);
    }
  }, []);

  const syncHouseClusterLayers = useCallback((map: MapLibreMap) => {
    const data = houseClustersGeoJsonRef.current;
    const isLight = themeRef.current === 'light';
    const visibility = houseClustersLayerVisibleRef.current ? 'visible' : 'none';
    const existingSource = map.getSource(HOUSE_CLUSTERS_SOURCE_ID) as
      | { setData?: (next: HouseClusterGeoJson) => void }
      | undefined;

    if (existingSource && typeof existingSource.setData === 'function') {
      existingSource.setData(data);
    } else {
      map.addSource(HOUSE_CLUSTERS_SOURCE_ID, {
        type: 'geojson',
        data: data as never,
      });
    }

    const clusterFill = isLight ? '#1D4ED8' : '#2563EB';
    const clusterStrokeBase = isLight ? '#FFFFFF' : '#202124';
    const singleStroke = isLight ? '#1D4ED8' : '#60A5FA';
    const ungroupedStroke = isLight ? '#B45309' : '#FBBF24';

    // Single eligible P.U. observation outer halo (distinct from clusters; clickable for inspection)
    if (!map.getLayer(HOUSE_CLUSTERS_SINGLE_LAYER_ID)) {
      map.addLayer({
        id: HOUSE_CLUSTERS_SINGLE_LAYER_ID,
        type: 'circle',
        source: HOUSE_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'single-observation'],
        layout: { visibility },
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
      map.setLayoutProperty(HOUSE_CLUSTERS_SINGLE_LAYER_ID, 'visibility', visibility);
    }

    // Low/unknown-accuracy P.U. observations retained ungrouped (honest amber halo)
    if (!map.getLayer(HOUSE_CLUSTERS_UNGROUPED_LAYER_ID)) {
      map.addLayer({
        id: HOUSE_CLUSTERS_UNGROUPED_LAYER_ID,
        type: 'circle',
        source: HOUSE_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'ungrouped-observation'],
        layout: { visibility },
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
        HOUSE_CLUSTERS_UNGROUPED_LAYER_ID,
        'visibility',
        visibility,
      );
    }

    // Multi-observation cluster circle (2+ P.U. observations within centroid-bounded 20m radius)
    if (!map.getLayer(HOUSE_CLUSTERS_CIRCLES_LAYER_ID)) {
      map.addLayer({
        id: HOUSE_CLUSTERS_CIRCLES_LAYER_ID,
        type: 'circle',
        source: HOUSE_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'observation-cluster'],
        layout: { visibility },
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
        HOUSE_CLUSTERS_CIRCLES_LAYER_ID,
        'visibility',
        visibility,
      );
    }

    // Cluster marker label: displays strictly P.U. observation count, NEVER estimated P.U. total
    if (!map.getLayer(HOUSE_CLUSTERS_COUNT_LAYER_ID)) {
      map.addLayer({
        id: HOUSE_CLUSTERS_COUNT_LAYER_ID,
        type: 'symbol',
        source: HOUSE_CLUSTERS_SOURCE_ID,
        filter: ['==', ['get', 'featureKind'], 'observation-cluster'],
        layout: {
          visibility,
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
      map.setLayoutProperty(HOUSE_CLUSTERS_COUNT_LAYER_ID, 'visibility', visibility);
    }
  }, []);

  // Initialize MapLibre GL JS WebGL engine once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let map: MapLibreMap | null = null;

    try {
      const instance = new MapLibreMap({
        container,
        style: {
          version: 8,
          sources: {},
          layers: [
            {
              id: 'initial-backdrop',
              type: 'background',
              paint: {
                'background-color': theme === 'dark' ? '#202124' : '#F4F5F6',
              },
            },
          ],
        },
        center: cameraRef.current.center,
        zoom: cameraRef.current.zoom,
        bearing: cameraRef.current.bearing,
        pitch: cameraRef.current.pitch,
        maxPitch: 62,
        attributionControl: false,
      });

      map = instance;
      mapRef.current = instance;

      const handleMove = () => {
        if (disposed) return;
        syncAccuracyRingScale(instance);
        if (moveRafRef.current !== null) return;
        moveRafRef.current = window.requestAnimationFrame(() => {
          moveRafRef.current = null;
          if (disposed) return;
          const c = instance.getCenter();
          onCameraChangeRef.current({
            center: [c.lng, c.lat],
            zoom: instance.getZoom(),
            bearing: instance.getBearing(),
            pitch: instance.getPitch(),
          });
          if (explodedOpenRef.current) {
            syncProjectedGeometry(instance);
          }
        });
      };

      const handleLoad = () => {
        if (disposed) return;
        setMapReady(true);
        syncProjectedGeometry(instance);
      };

      const handleIdle = () => {
        if (disposed) return;
        setStatus((prev) =>
          prev === 'error' || prev === 'unavailable' ? prev : 'ready',
        );
      };

      const handleError = (event: MapErrorEvent) => {
        if (disposed) return;
        const message =
          event?.error instanceof Error ? event.error.message : '';
        // Surface real provider/network/WebGL failures when tiles fail cleanly
        if (
          message.includes('Failed to fetch') ||
          message.includes('NetworkError') ||
          message.includes('401') ||
          message.includes('403') ||
          message.includes('WebGL')
        ) {
          setErrorMessage(
            message || 'Map tile provider request failed.',
          );
          setStatus('error');
        }
      };

      const handleMapClick = (event: {
        point: { x: number; y: number };
        lngLat: { lng: number; lat: number };
      }) => {
        if (disposed) return;
        if (isPickingLocationRef.current && onPickLocationRef.current) {
          onPickLocationRef.current({
            latitude: event.lngLat.lat,
            longitude: event.lngLat.lng,
          });
          return;
        }

        if (
          houseClustersLayerVisibleRef.current &&
          onSelectHouseClusterRef.current
        ) {
          const clusterLayers = [
            HOUSE_CLUSTERS_CIRCLES_LAYER_ID,
            HOUSE_CLUSTERS_COUNT_LAYER_ID,
          ].filter((id) => Boolean(instance.getLayer(id)));
          if (clusterLayers.length > 0) {
            const clusterFeatures = instance.queryRenderedFeatures(
              [event.point.x, event.point.y],
              { layers: clusterLayers },
            );
            const featureId = clusterFeatures?.[0]?.properties?.featureId;
            if (typeof featureId === 'string' && featureId) {
              onSelectHouseClusterRef.current(featureId);
              return;
            }
          }
        }

        const activeLayers = ALL_PIN_LAYER_IDS.filter((id) =>
          Boolean(instance.getLayer(id)),
        );
        if (activeLayers.length > 0 && onSelectPinRef.current) {
          const features = instance.queryRenderedFeatures(
            [event.point.x, event.point.y],
            { layers: activeLayers },
          );
          const pinId = features?.[0]?.properties?.pinId;
          if (typeof pinId === 'string' && pinId) {
            onSelectPinRef.current(pinId);
            return;
          }
        }

        if (
          houseClustersLayerVisibleRef.current &&
          onSelectHouseClusterRef.current
        ) {
          const singleOrUngroupedLayers = [
            HOUSE_CLUSTERS_SINGLE_LAYER_ID,
            HOUSE_CLUSTERS_UNGROUPED_LAYER_ID,
          ].filter((id) => Boolean(instance.getLayer(id)));
          if (singleOrUngroupedLayers.length > 0) {
            const singleFeatures = instance.queryRenderedFeatures(
              [event.point.x, event.point.y],
              { layers: singleOrUngroupedLayers },
            );
            const featureId = singleFeatures?.[0]?.properties?.featureId;
            if (typeof featureId === 'string' && featureId) {
              onSelectHouseClusterRef.current(featureId);
              return;
            }
          }
        }

        const netLayers = [NETWORK_POINTS_LAYER_ID, NETWORK_UNMEASURED_LAYER_ID].filter(
          (id) => Boolean(instance.getLayer(id)),
        );
        if (netLayers.length > 0 && onSelectNetworkRef.current) {
          const netFeatures = instance.queryRenderedFeatures(
            [event.point.x, event.point.y],
            { layers: netLayers },
          );
          const measurementId = netFeatures?.[0]?.properties?.measurementId;
          if (typeof measurementId === 'string' && measurementId) {
            onSelectNetworkRef.current(measurementId);
          }
        }
      };

      const handlePointerMove = (event: { point: { x: number; y: number } }) => {
        if (disposed) return;
        const canvas = instance.getCanvas();
        if (isPickingLocationRef.current) {
          canvas.style.cursor = 'crosshair';
          return;
        }
        const interactiveLayers = [
          ...ALL_PIN_LAYER_IDS,
          ...(houseClustersLayerVisibleRef.current
            ? ALL_HOUSE_CLUSTER_LAYER_IDS
            : []),
          ...(networkLayerVisibleRef.current
            ? [NETWORK_POINTS_LAYER_ID, NETWORK_UNMEASURED_LAYER_ID]
            : []),
        ].filter((id) => Boolean(instance.getLayer(id)));

        if (interactiveLayers.length === 0) {
          canvas.style.cursor = '';
          return;
        }
        const features = instance.queryRenderedFeatures(
          [event.point.x, event.point.y],
          { layers: interactiveLayers },
        );
        canvas.style.cursor = features && features.length > 0 ? 'pointer' : '';
      };

      instance.on('load', handleLoad);
      instance.on('idle', handleIdle);
      instance.on('move', handleMove);
      instance.on('resize', handleMove);
      instance.on('error', handleError);
      instance.on('click', handleMapClick as never);
      instance.on('mousemove', handlePointerMove as never);

      // Keep MapLibre canvas dimensions aligned cleanly on Android cold-start WebView resizes
      let resizeRafId: number | null = null;
      const resizeObserver =
        typeof ResizeObserver !== 'undefined'
          ? new ResizeObserver(() => {
              if (disposed || resizeRafId !== null) return;
              resizeRafId = window.requestAnimationFrame(() => {
                resizeRafId = null;
                if (disposed || !mapRef.current) return;
                mapRef.current.resize();
              });
            })
          : null;
      resizeObserver?.observe(container);

      // Non-intrusive long-press WGS84 coordinate inspection (never intercepts drag/pinch/rotate/click)
      const LONG_PRESS_DURATION_MS = 520;
      const LONG_PRESS_MOVE_TOLERANCE_PX = 10;
      const activePointers = new Set<number>();
      let longPressTimer: number | null = null;
      let longPressOrigin: {
        pointerId: number;
        clientX: number;
        clientY: number;
      } | null = null;

      const cancelLongPress = () => {
        if (longPressTimer !== null) {
          window.clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        longPressOrigin = null;
      };

      const onContainerPointerDown = (event: PointerEvent) => {
        activePointers.add(event.pointerId);
        if (activePointers.size > 1) {
          cancelLongPress();
          return;
        }
        if (
          !event.isPrimary ||
          isPickingLocationRef.current ||
          !onLongPressLocationRef.current
        ) {
          return;
        }
        if (event.pointerType === 'mouse' && event.button !== 0) return;

        const origin = {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
        };
        longPressOrigin = origin;
        if (longPressTimer !== null) {
          window.clearTimeout(longPressTimer);
        }
        longPressTimer = window.setTimeout(() => {
          longPressTimer = null;
          if (
            disposed ||
            !longPressOrigin ||
            activePointers.size > 1 ||
            isPickingLocationRef.current ||
            !onLongPressLocationRef.current
          ) {
            return;
          }
          const rect = container.getBoundingClientRect();
          const localX = longPressOrigin.clientX - rect.left;
          const localY = longPressOrigin.clientY - rect.top;
          longPressOrigin = null;
          if (
            localX < 0 ||
            localY < 0 ||
            localX > rect.width ||
            localY > rect.height
          ) {
            return;
          }
          const lngLat = instance.unproject([localX, localY]);
          const locationName = queryTileLocationName(instance, [localX, localY]);
          onLongPressLocationRef.current({
            latitude: lngLat.lat,
            longitude: lngLat.lng,
            locationName,
          });
        }, LONG_PRESS_DURATION_MS);
      };

      const onContainerPointerMove = (event: PointerEvent) => {
        if (!longPressOrigin || longPressOrigin.pointerId !== event.pointerId) {
          return;
        }
        const dist = Math.hypot(
          event.clientX - longPressOrigin.clientX,
          event.clientY - longPressOrigin.clientY,
        );
        if (dist > LONG_PRESS_MOVE_TOLERANCE_PX) {
          cancelLongPress();
        }
      };

      const onContainerPointerEnd = (event: PointerEvent) => {
        activePointers.delete(event.pointerId);
        if (longPressOrigin?.pointerId === event.pointerId) {
          cancelLongPress();
        }
      };

      const onContainerWheel = () => {
        cancelLongPress();
      };

      container.addEventListener('pointerdown', onContainerPointerDown, {
        passive: true,
      });
      container.addEventListener('pointermove', onContainerPointerMove, {
        passive: true,
      });
      container.addEventListener('pointerup', onContainerPointerEnd, {
        passive: true,
      });
      container.addEventListener('pointercancel', onContainerPointerEnd, {
        passive: true,
      });
      container.addEventListener('wheel', onContainerWheel, { passive: true });

      setMapReady(true);
      syncProjectedGeometry(instance);

      return () => {
        disposed = true;
        cancelLongPress();
        resizeObserver?.disconnect();
        if (resizeRafId !== null) {
          window.cancelAnimationFrame(resizeRafId);
          resizeRafId = null;
        }
        container.removeEventListener('pointerdown', onContainerPointerDown);
        container.removeEventListener('pointermove', onContainerPointerMove);
        container.removeEventListener('pointerup', onContainerPointerEnd);
        container.removeEventListener('pointercancel', onContainerPointerEnd);
        container.removeEventListener('wheel', onContainerWheel);
        if (moveRafRef.current !== null) {
          window.cancelAnimationFrame(moveRafRef.current);
          moveRafRef.current = null;
        }
        inspectedMarkerRef.current?.remove();
        inspectedMarkerRef.current = null;
        locationMarkerRef.current?.remove();
        locationMarkerRef.current = null;
        accuracyMarkerRef.current?.remove();
        accuracyMarkerRef.current = null;
        accuracyRingElRef.current = null;
        mapRef.current = null;
        setMapReady(false);
        map?.remove();
      };
    } catch (error) {
      setStatus('unavailable');
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'WebGL geographic map renderer could not be initialized.',
      );
    }

    return () => {
      disposed = true;
      if (moveRafRef.current !== null) {
        window.cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      inspectedMarkerRef.current?.remove();
      inspectedMarkerRef.current = null;
      locationMarkerRef.current?.remove();
      locationMarkerRef.current = null;
      accuracyMarkerRef.current?.remove();
      accuracyMarkerRef.current = null;
      accuracyRingElRef.current = null;
      mapRef.current = null;
      setMapReady(false);
      map?.remove();
    };
    // Initialize engine once cleanly; style, theme, and camera updates are handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce]);

  // Apply decoupled provider style while preserving live camera state (center/zoom/bearing/pitch)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    let cancelled = false;
    const baseVisible = layerVisibility['base-map'];
    const signature = `${overrideProvider || 'env'}:${selectedStyle}:${theme}:${viewMode}:${baseVisible}:${retryNonce}`;

    if (styleSignatureRef.current === signature) return;

    setStatus((prev) => (prev === 'unavailable' ? prev : 'loading'));
    setErrorMessage(null);

    resolveMapStyleSpec({
      styleId: selectedStyle,
      theme,
      viewMode,
      baseMapVisible: baseVisible,
      overrideProvider,
    }).then((result) => {
      if (cancelled || !mapRef.current) return;

      onAttributionChange(result.attributionItems);

      if (!result.ready) {
        setStatus('unavailable');
        setErrorMessage(result.message);
        return;
      }

      // Snapshot exact camera before style swap to guarantee preservation
      const preservedCenter = map.getCenter();
      const preservedZoom = map.getZoom();
      const preservedBearing = map.getBearing();
      const preservedPitch = map.getPitch();

      styleSignatureRef.current = signature;
      map.setStyle(result.style, { diff: false });

      map.once('style.load', () => {
        if (cancelled || !mapRef.current) return;
        map.jumpTo({
          center: preservedCenter,
          zoom: preservedZoom,
          bearing: preservedBearing,
          pitch: preservedPitch,
        });
        const desiredPitch = targetPitchRef.current;
        if (Math.abs(preservedPitch - desiredPitch) >= 1) {
          map.easeTo({
            pitch: desiredPitch,
            duration: 280,
            essential: true,
          });
        }
        syncProjectedGeometry(map);
        syncRouteLayers(map);
        syncPinLayers(map);
        syncNetworkStrengthLayers(map);
        syncHouseClusterLayers(map);
        setStatus('ready');
      });
    });

    return () => {
      cancelled = true;
    };
  }, [
    selectedStyle,
    theme,
    viewMode,
    layerVisibility,
    mapReady,
    overrideProvider,
    retryNonce,
    onAttributionChange,
    syncProjectedGeometry,
    syncRouteLayers,
    syncPinLayers,
    syncNetworkStrengthLayers,
    syncHouseClusterLayers,
  ]);

  // Synchronize 2D/3D & Exploded Mode oblique camera tilt smoothly without resetting center/zoom
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    const targetPitch = explodedOpen ? 52 : viewMode === '3d' ? 50 : 0;
    const currentPitch = map.getPitch();
    if (Math.abs(currentPitch - targetPitch) < 1) return;

    map.easeTo({
      pitch: targetPitch,
      duration: 320,
      essential: true,
    });
  }, [viewMode, explodedOpen, mapReady]);

  // Ensure projected quad refreshes when Exploded Mode opens/closes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    syncProjectedGeometry(map);
  }, [explodedOpen, layerVisibility, mapReady, syncProjectedGeometry]);

  // Keep native MapLibre device-location Marker and metric accuracy ring synced to real GPS fix
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;

    if (!deviceLocation) {
      locationMarkerRef.current?.remove();
      locationMarkerRef.current = null;
      accuracyMarkerRef.current?.remove();
      accuracyMarkerRef.current = null;
      accuracyRingElRef.current = null;
      return;
    }

    const lngLat: [number, number] = [
      deviceLocation.longitude,
      deviceLocation.latitude,
    ];

    // Accuracy halo marker (rendered beneath the crisp device puck)
    if (!accuracyMarkerRef.current) {
      const ringEl = document.createElement('div');
      ringEl.setAttribute('aria-hidden', 'true');
      ringEl.dataset.testid = 'device-location-accuracy-ring';
      ringEl.className =
        'pointer-events-none rounded-full border border-[rgba(232,234,237,0.55)] bg-[rgba(232,234,237,0.14)]';
      accuracyRingElRef.current = ringEl;

      accuracyMarkerRef.current = new MapLibreMarker({
        element: ringEl,
        anchor: 'center',
        pitchAlignment: 'map',
        rotationAlignment: 'map',
      })
        .setLngLat(lngLat)
        .addTo(map);
    } else {
      accuracyMarkerRef.current.setLngLat(lngLat);
    }

    // Device position puck marker (monochrome FIELD-I style, clearly distinct from teardrop pins)
    if (!locationMarkerRef.current) {
      const puckWrapper = document.createElement('div');
      puckWrapper.setAttribute('role', 'img');
      puckWrapper.setAttribute('aria-label', 'Current device location');
      puckWrapper.dataset.testid = 'device-location-marker';
      puckWrapper.className =
        'pointer-events-none relative flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#202124] bg-[#E8EAED] shadow-[0_2px_10px_rgba(0,0,0,0.55)]';

      const innerCore = document.createElement('span');
      innerCore.className = 'h-2 w-2 rounded-full bg-[#303134]';
      puckWrapper.appendChild(innerCore);

      locationMarkerRef.current = new MapLibreMarker({
        element: puckWrapper,
        anchor: 'center',
      })
        .setLngLat(lngLat)
        .addTo(map);
    } else {
      locationMarkerRef.current.setLngLat(lngLat);
    }

    syncAccuracyRingScale(map);

    // Smoothly center on the user's real device location once on initial fix acquisition
    if (!hasAutoCenteredRef.current) {
      hasAutoCenteredRef.current = true;
      map.easeTo({
        center: lngLat,
        zoom: Math.max(map.getZoom(), 15),
        duration: 600,
        essential: true,
      });
    }
  }, [deviceLocation, mapReady, syncAccuracyRingScale]);

  // Honor explicit user-initiated recenter requests
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !recenterRequest) return;
    if (lastRecenterIdRef.current === recenterRequest.id) return;
    lastRecenterIdRef.current = recenterRequest.id;

    map.easeTo({
      center: [recenterRequest.longitude, recenterRequest.latitude],
      zoom: Math.max(map.getZoom(), 15),
      duration: 500,
      essential: true,
    });
  }, [recenterRequest, mapReady]);

  // Keep recorded GPS session routes synchronized with live GeoJSON data
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    syncRouteLayers(map);
  }, [routesGeoJson, theme, mapReady, syncRouteLayers]);

  // Honor explicit "View on Map" route focus requests
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !routeFocusRequest) return;
    if (lastRouteFocusIdRef.current === routeFocusRequest.id) return;
    lastRouteFocusIdRef.current = routeFocusRequest.id;

    const { west, south, east, north } = routeFocusRequest.bounds;
    if (west === east && south === north) {
      map.easeTo({
        center: [west, south],
        zoom: Math.max(map.getZoom(), 16),
        duration: 550,
        essential: true,
      });
      return;
    }

    map.fitBounds(
      [
        [west, south],
        [east, north],
      ],
      {
        padding: { top: 96, right: 48, bottom: 220, left: 48 },
        maxZoom: 17,
        duration: 600,
        essential: true,
      },
    );
  }, [routeFocusRequest, mapReady]);

  // Keep field pins synchronized with live GeoJSON data
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    syncPinLayers(map);
  }, [pinsGeoJson, theme, mapReady, syncPinLayers]);

  // Keep real Network Strength measurements synced to MapLibre & layer visibility toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    syncNetworkStrengthLayers(map);
  }, [networkStrengthGeoJson, layerVisibility, theme, mapReady, syncNetworkStrengthLayers]);

  // Keep Phase 1 House Clusters synced to MapLibre & layer visibility toggle (Routes & Pins unchanged)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !map.isStyleLoaded()) return;
    syncHouseClusterLayers(map);
  }, [houseClustersGeoJson, layerVisibility, theme, mapReady, syncHouseClusterLayers]);

  // Keep crosshair cursor updated immediately when entering/exiting location pick mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.getCanvas().style.cursor = isPickingLocation ? 'crosshair' : '';
  }, [isPickingLocation, mapReady]);

  // Honor explicit "View on Map" pin focus requests
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !pinFocusRequest) return;
    if (lastPinFocusIdRef.current === pinFocusRequest.id) return;
    lastPinFocusIdRef.current = pinFocusRequest.id;

    map.easeTo({
      center: [pinFocusRequest.longitude, pinFocusRequest.latitude],
      zoom: Math.max(map.getZoom(), 16),
      duration: 550,
      essential: true,
    });
  }, [pinFocusRequest, mapReady]);

  // Render non-interactive crosshair marker at inspected WGS84 coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !inspectedCoords) {
      inspectedMarkerRef.current?.remove();
      inspectedMarkerRef.current = null;
      return;
    }

    const lngLat: [number, number] = [
      inspectedCoords.longitude,
      inspectedCoords.latitude,
    ];

    if (!inspectedMarkerRef.current) {
      const el = document.createElement('div');
      el.setAttribute('aria-hidden', 'true');
      el.dataset.testid = 'main-map-inspection-marker';
      el.className =
        'pointer-events-none flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#FFFFFF] bg-[#202124]/65 shadow-[0_2px_10px_rgba(0,0,0,0.45)]';
      const inner = document.createElement('span');
      inner.className = 'h-2 w-2 rounded-full bg-[#FFFFFF]';
      el.appendChild(inner);

      inspectedMarkerRef.current = new MapLibreMarker({
        element: el,
        anchor: 'center',
      })
        .setLngLat(lngLat)
        .addTo(map);
    } else {
      inspectedMarkerRef.current.setLngLat(lngLat);
    }
  }, [inspectedCoords, mapReady]);

  return (
    <div
      aria-label="Geographic map workspace"
      className="fixed inset-0 z-0 overflow-hidden bg-[var(--clipmax-bg-main)]"
    >
      {/* WebGL MapLibre GL JS viewport */}
      <div ref={containerRef} className="h-full w-full" />

      {/* Geographically projected Exploded Mode layers (2..5) anchored above Base Map */}
      <ExplodedSpatialStack
        explodedOpen={explodedOpen}
        projectedQuad={projectedQuad}
        layerVisibility={layerVisibility}
        focusedLayerId={focusedLayerId}
        theme={theme}
        networkMeasurementCount={networkStrengthGeoJson?.features.length ?? 0}
        houseClusterCount={houseClusterCount}
        housePuPointCount={houseClustersGeoJson?.features.length ?? 0}
      />

      {/* Non-intrusive loading state */}
      {status === 'loading' ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-[74px] left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-3 py-1.5 text-[11px] font-medium text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)]"
        >
          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
          <span>Loading map…</span>
        </div>
      ) : null}

      {/* Authentic provider-unavailable or tile-error state */}
      {status === 'error' || status === 'unavailable' ? (
        <div
          role="alert"
          className="pointer-events-auto fixed inset-x-4 top-28 z-20 mx-auto max-w-[360px] rounded-2xl border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] p-4 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-[13.5px] font-semibold">
                {status === 'unavailable'
                  ? 'Map Provider Unavailable'
                  : 'Map Tile Loading Error'}
              </h2>
              <p className="mt-1 text-[12px] leading-relaxed text-[var(--clipmax-fg-muted)]">
                {errorMessage ||
                  'Unable to load geographic tiles from the configured provider.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    styleSignatureRef.current = '';
                    setRetryNonce((n) => n + 1);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-1.5 text-xs font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.9} />
                  <span>Retry</span>
                </button>
                {overrideProvider !== 'open' ? (
                  <button
                    type="button"
                    onClick={() => {
                      styleSignatureRef.current = '';
                      setOverrideProvider('open');
                      setRetryNonce((n) => n + 1);
                    }}
                    className="inline-flex min-h-[36px] items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent px-3 py-1.5 text-xs font-medium text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary-hover)] hover:text-[var(--clipmax-fg-primary)]"
                  >
                    Use Open Provider
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
