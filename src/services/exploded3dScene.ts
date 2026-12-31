import type { AnalyticsComputationResult } from './analyticsEngine';
import type { DeviceLocationFix } from './locationService';
import type { SpatialGeoBounds } from './spatialLayers';

export const EXPLODED_3D_WORLD_WIDTH = 10;
export const EXPLODED_3D_SLAB_THICKNESS = 0.085;
export const EXPLODED_3D_BASE_THICKNESS = 0.14;
export const EXPLODED_3D_LAYER_SPACING = 1.44;
export const EXPLODED_3D_FOCUS_LIFT = 0.24;

export const EXPLODED_3D_LAYER_COUNT = 5;

const MIN_LNG_SPAN = 0.0085;
const MIN_LAT_SPAN = 0.0068;
const MAX_LNG_SPAN = 0.42;
const MAX_LAT_SPAN = 0.36;

export interface WorldXZPoint {
  x: number;
  z: number;
  u: number;
  v: number;
}

export interface OrbitCameraPreset {
  position: [number, number, number];
  target: [number, number, number];
}

function isValidCoord(lng: unknown, lat: unknown): boolean {
  return (
    typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    lat >= -85 &&
    lat <= 85 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Computes conformal WGS84 extent enclosing actual field records (with breathing padding
 * and balanced aspect ratio so horizontal 3D slabs preserve true local geometry).
 */
export function computeExplodedStackBounds(
  analytics: AnalyticsComputationResult,
  deviceLocation: DeviceLocationFix | null,
  fallbackCenter: [number, number],
): SpatialGeoBounds {
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;

  const includeCoord = (lng: number, lat: number) => {
    if (!isValidCoord(lng, lat)) return;
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  };

  for (const feature of analytics.filteredRoutesGeoJson.features) {
    if (feature.geometry.type === 'LineString') {
      for (const pt of feature.geometry.coordinates) {
        includeCoord(pt[0], pt[1]);
      }
    } else if (feature.geometry.type === 'Point') {
      includeCoord(feature.geometry.coordinates[0], feature.geometry.coordinates[1]);
    }
  }

  for (const feature of analytics.filteredNetworkGeoJson.features) {
    includeCoord(
      feature.geometry.coordinates[0],
      feature.geometry.coordinates[1],
    );
  }

  for (const cluster of analytics.houseClustersResult.clusters) {
    includeCoord(cluster.centroidLongitude, cluster.centroidLatitude);
  }
  for (const obs of analytics.houseClustersResult.ungroupedObservations) {
    includeCoord(obs.longitude, obs.latitude);
  }

  for (const pin of analytics.filteredPins) {
    includeCoord(pin.longitude, pin.latitude);
  }

  if (!Number.isFinite(west) && analytics.areaCoveredBounds) {
    const b = analytics.areaCoveredBounds;
    includeCoord(b.west, b.south);
    includeCoord(b.east, b.north);
  }

  if (!Number.isFinite(west)) {
    const centerLng =
      deviceLocation && isValidCoord(deviceLocation.longitude, deviceLocation.latitude)
        ? deviceLocation.longitude
        : fallbackCenter[0];
    const centerLat =
      deviceLocation && isValidCoord(deviceLocation.longitude, deviceLocation.latitude)
        ? deviceLocation.latitude
        : fallbackCenter[1];
    west = centerLng - MIN_LNG_SPAN / 2;
    east = centerLng + MIN_LNG_SPAN / 2;
    south = centerLat - MIN_LAT_SPAN / 2;
    north = centerLat + MIN_LAT_SPAN / 2;
  }

  const centerLng = (west + east) / 2;
  const centerLat = (south + north) / 2;
  const cosLat = Math.max(0.25, Math.cos((centerLat * Math.PI) / 180));

  let lngSpan = Math.min(
    MAX_LNG_SPAN,
    Math.max(MIN_LNG_SPAN, (east - west) * 1.45),
  );
  let latSpan = Math.min(
    MAX_LAT_SPAN,
    Math.max(MIN_LAT_SPAN, (north - south) * 1.45),
  );

  // Keep geographic aspect balanced [0.68..1.18] for clean isometric framing
  const metricLng = lngSpan * cosLat;
  const aspect = latSpan / Math.max(1e-6, metricLng);
  if (aspect < 0.68) {
    latSpan = Math.min(MAX_LAT_SPAN, metricLng * 0.78);
  } else if (aspect > 1.18) {
    lngSpan = Math.min(MAX_LNG_SPAN, latSpan / (1.05 * cosLat));
  }

  return {
    west: centerLng - lngSpan / 2,
    east: centerLng + lngSpan / 2,
    south: centerLat - latSpan / 2,
    north: centerLat + latSpan / 2,
  };
}

/**
 * Computes exact conformal depth in Three.js world units matching bounds aspect ratio.
 */
export function computePlaneDepthFromBounds(
  bounds: SpatialGeoBounds,
  planeWidth = EXPLODED_3D_WORLD_WIDTH,
): number {
  const midLat = (bounds.south + bounds.north) / 2;
  const cosLat = Math.max(0.25, Math.cos((midLat * Math.PI) / 180));
  const metricLngSpan = Math.max(1e-6, (bounds.east - bounds.west) * cosLat);
  const latSpan = Math.max(1e-6, bounds.north - bounds.south);
  const depth = planeWidth * (latSpan / metricLngSpan);
  return Math.max(planeWidth * 0.5, Math.min(planeWidth * 1.4, depth));
}

/**
 * Converts WGS84 [lng, lat] into local XZ coordinates on a horizontal slab centered at (0, 0):
 * -X = West, +X = East, -Z = North, +Z = South.
 */
export function geoToWorldXZ(
  lng: number,
  lat: number,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
): WorldXZPoint {
  const lngSpan = Math.max(1e-9, bounds.east - bounds.west);
  const latSpan = Math.max(1e-9, bounds.north - bounds.south);
  const u = (lng - bounds.west) / lngSpan;
  const v = (bounds.north - lat) / latSpan;
  return {
    x: (u - 0.5) * planeWidth,
    z: (v - 0.5) * planeDepth,
    u,
    v,
  };
}

/**
 * Exact inverse of geoToWorldXZ for raycast/long-press coordinate inspection.
 */
export function worldXZToGeo(
  x: number,
  z: number,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
): { latitude: number; longitude: number } {
  const u = x / Math.max(1e-6, planeWidth) + 0.5;
  const v = z / Math.max(1e-6, planeDepth) + 0.5;
  const longitude = bounds.west + u * (bounds.east - bounds.west);
  const latitude = bounds.north - v * (bounds.north - bounds.south);
  return {
    latitude: Math.max(-85, Math.min(85, latitude)),
    longitude: Math.max(-180, Math.min(180, longitude)),
  };
}

export function computeStackLayerY(
  layerIndex: number,
  focusedLayerIndex: number | null,
): number {
  const baseY = layerIndex * EXPLODED_3D_LAYER_SPACING;
  if (focusedLayerIndex === null) return baseY;
  if (layerIndex === focusedLayerIndex) return baseY + EXPLODED_3D_FOCUS_LIFT;
  if (layerIndex > focusedLayerIndex) return baseY + EXPLODED_3D_FOCUS_LIFT * 0.55;
  return baseY;
}

/**
 * Computes responsive isometric camera framing that keeps the entire 5-layer stack
 * cleanly between the top header bar and the bottom dock on mobile & desktop screens.
 */
export function computeDefaultOrbitCameraConfig(
  viewportWidth: number,
  viewportHeight: number,
  planeWidth = EXPLODED_3D_WORLD_WIDTH,
  planeDepth = EXPLODED_3D_WORLD_WIDTH * 0.85,
): OrbitCameraPreset {
  const safeW = Math.max(320, viewportWidth);
  const safeH = Math.max(480, viewportHeight);
  const aspect = safeW / safeH;

  // Stack extends Y = [0 .. 5.76], target slightly below vertical center to keep below header
  const stackMidY = ((EXPLODED_3D_LAYER_COUNT - 1) * EXPLODED_3D_LAYER_SPACING) / 2 - 0.12;
  const diag = Math.hypot(planeWidth, planeDepth);

  // Pull distance back gracefully on tall narrow portrait screens so slab corners don't clip
  const narrowBoost = aspect < 0.72 ? Math.min(1.85, 0.72 / Math.max(0.38, aspect)) : 1;
  const distance = Math.max(13.5, diag * 0.92 * narrowBoost);

  // ~34° horizontal azimuth, ~28° elevation angle above horizon -> clear separation + readable top faces
  const azimuthRad = (34 * Math.PI) / 180;
  const elevationRad = (28 * Math.PI) / 180;
  const horiz = Math.cos(elevationRad) * distance;
  const camY = stackMidY + Math.sin(elevationRad) * distance;

  return {
    position: [
      Math.sin(azimuthRad) * horiz,
      camY,
      Math.cos(azimuthRad) * horiz,
    ],
    target: [0, stackMidY, 0],
  };
}
