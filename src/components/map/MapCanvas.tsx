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
import type {
  RouteBounds,
  SessionRouteGeoJson,
} from '../../services/gpsRecording';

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
}

const ROUTES_SOURCE_ID = 'fieldi-session-routes';
const ROUTES_CASING_LAYER_ID = 'fieldi-routes-casing';
const ROUTES_COMPLETED_LAYER_ID = 'fieldi-routes-completed';
const ROUTES_ACTIVE_LAYER_ID = 'fieldi-routes-active';
const ROUTES_INTERRUPTED_LAYER_ID = 'fieldi-routes-interrupted';
const ROUTES_POINTS_LAYER_ID = 'fieldi-routes-points';

const EMPTY_ROUTES_GEOJSON: SessionRouteGeoJson = {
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
  const themeRef = useRef<UiTheme>(theme);
  const hasAutoCenteredRef = useRef(false);
  const lastRecenterIdRef = useRef<number | null>(null);
  const lastRouteFocusIdRef = useRef<number | null>(null);
  const targetPitchRef = useRef<number>(
    explodedOpen ? 52 : viewMode === '3d' ? 50 : 0,
  );

  deviceLocationRef.current = deviceLocation;
  routesGeoJsonRef.current = routesGeoJson ?? EMPTY_ROUTES_GEOJSON;
  themeRef.current = theme;

  cameraRef.current = camera;
  onCameraChangeRef.current = onCameraChange;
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
        const c = instance.getCenter();
        onCameraChangeRef.current({
          center: [c.lng, c.lat],
          zoom: instance.getZoom(),
          bearing: instance.getBearing(),
          pitch: instance.getPitch(),
        });
        syncProjectedGeometry(instance);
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

      instance.on('load', handleLoad);
      instance.on('idle', handleIdle);
      instance.on('move', handleMove);
      instance.on('resize', handleMove);
      instance.on('error', handleError);

      setMapReady(true);
      syncProjectedGeometry(instance);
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
      />

      {/* Non-intrusive loading state */}
      {status === 'loading' ? (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-[74px] left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] px-3 py-1.5 text-[11px] font-medium text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] backdrop-blur-sm"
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
