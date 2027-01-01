import type { AnalyticsComputationResult } from './analyticsEngine';
import type { FieldPinRecord } from './fieldPins';
import type { HouseClusterAggregationResult } from './houseClusters';
import type { DeviceLocationFix } from './locationService';
import type { NetworkSignalTier, NetworkStrengthGeoJson } from './networkMonitoring';
import type { SpatialGeoBounds } from './spatialLayers';

export const EXPLODED_3D_WORLD_WIDTH = 10;
export const EXPLODED_3D_SLAB_THICKNESS = 0.085;
export const EXPLODED_3D_BASE_THICKNESS = 0.14;
export const EXPLODED_3D_LAYER_SPACING = 1.68;
export const EXPLODED_3D_FOCUS_LIFT = 0.28;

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
  fov: number;
}

export interface PuCylinderSpec {
  id: string;
  latitude: number;
  longitude: number;
  observationCount: number;
  estimatedPuTotal: number;
  heightWorld: number;
  radiusWorld: number;
  isCluster: boolean;
  isUnverifiedEstimate: true;
  label: string;
}

export interface AggregatedNetworkPinSpec {
  id: string;
  cellKey: string;
  latitude: number;
  longitude: number;
  observationCount: number;
  avgScore: number;
  avgRsrpDbm: number | null;
  dominantTier: Exclude<NetworkSignalTier, 'unmeasured'>;
  pinHeightWorld: number;
  colorHex: number;
  cssColor: string;
  label: string;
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
 * and balanced aspect ratio so horizontal 3D terrain planes preserve true local geometry).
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
 * Converts WGS84 [lng, lat] into local XZ coordinates on a horizontal terrain plane centered at (0, 0):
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
 * Exact frustum-based responsive camera framing so ALL four corners of the 5-layer
 * sculpted terrain stack stay inside NDC [-1, 1] on narrow portrait Android phones (390x844)
 * as well as landscape tablets and desktop viewports.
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

  const isPortrait = aspect < 0.72;
  const fovDeg = isPortrait ? 48 : 42;
  const halfFovV = ((fovDeg * 0.5) * Math.PI) / 180;
  const tanHalfV = Math.tan(halfFovV);
  const tanHalfH = tanHalfV * aspect;

  // Stack spans Y = [-0.16 .. 7.65] including geological skirts & top layer peaks/cylinders
  const stackSpanY = (EXPLODED_3D_LAYER_COUNT - 1) * EXPLODED_3D_LAYER_SPACING + 1.1;
  const stackMidY = ((EXPLODED_3D_LAYER_COUNT - 1) * EXPLODED_3D_LAYER_SPACING) / 2 - 0.08;

  const azimuthRad = (34 * Math.PI) / 180;
  const elevationRad = (28 * Math.PI) / 180;

  // Projected half-extents of the terrain footprint & vertical stack in camera right/up/forward axes
  const cosA = Math.cos(azimuthRad);
  const sinA = Math.sin(azimuthRad);
  const sinE = Math.sin(elevationRad);
  const cosE = Math.cos(elevationRad);

  const halfW = planeWidth * 0.5;
  const halfD = planeDepth * 0.5;
  const halfStackY = stackSpanY * 0.5;

  // Max horizontal width projected onto camera X-axis across 4 corners
  const projHalfX = halfW * cosA + halfD * sinA;
  // Max vertical half-extent projected onto camera Y-axis (stack height + angled slab depth)
  const projHalfY = halfStackY * cosE + (halfW * sinA + halfD * cosA) * sinE;
  // Front corner depth offset toward camera so the nearest corner still fits inside frustum
  const frontDepthOffset = (halfW * sinA + halfD * cosA) * cosE + halfStackY * sinE;

  // Leave comfortable margin for top header bar, right callout badges, and bottom dock
  const horizMargin = isPortrait ? 0.78 : 0.8;
  const vertMargin = isPortrait ? 0.72 : 0.78;

  const distForWidth = projHalfX / Math.max(1e-4, tanHalfH * horizMargin) + frontDepthOffset;
  const distForHeight = projHalfY / Math.max(1e-4, tanHalfV * vertMargin) + frontDepthOffset;
  const distance = Math.max(15.5, distForWidth, distForHeight);

  const horizDist = cosE * distance;
  const camY = stackMidY + sinE * distance;

  return {
    position: [sinA * horizDist, camY, cosA * horizDist],
    target: [0, stackMidY, 0],
    fov: fovDeg,
  };
}

/**
 * Computes a responsive 3D terrain camera framing a single expanded layer slab
 * with full elevation relief, perspective tilt, and orbit/zoom/pan room.
 */
export function computeExpandedLayerCameraConfig(
  viewportWidth: number,
  viewportHeight: number,
  planeWidth = EXPLODED_3D_WORLD_WIDTH,
  planeDepth = EXPLODED_3D_WORLD_WIDTH * 0.85,
  targetLayerY = 0,
): OrbitCameraPreset {
  const safeW = Math.max(320, viewportWidth);
  const safeH = Math.max(480, viewportHeight);
  const aspect = safeW / safeH;

  const isPortrait = aspect < 0.72;
  const fovDeg = isPortrait ? 44 : 40;
  const halfFovV = ((fovDeg * 0.5) * Math.PI) / 180;
  const tanHalfV = Math.tan(halfFovV);
  const tanHalfH = tanHalfV * aspect;

  const azimuthRad = (24 * Math.PI) / 180;
  const elevationRad = (42 * Math.PI) / 180;
  const cosA = Math.cos(azimuthRad);
  const sinA = Math.sin(azimuthRad);
  const sinE = Math.sin(elevationRad);
  const cosE = Math.cos(elevationRad);

  const halfW = planeWidth * 0.5;
  const halfD = planeDepth * 0.5;
  const projHalfX = halfW * cosA + halfD * sinA;
  const projHalfY = (halfW * sinA + halfD * cosA) * sinE + 0.6;
  const frontDepthOffset = (halfW * sinA + halfD * cosA) * cosE + 0.5;

  const horizMargin = isPortrait ? 0.84 : 0.86;
  const vertMargin = isPortrait ? 0.74 : 0.8;

  const distForWidth =
    projHalfX / Math.max(1e-4, tanHalfH * horizMargin) + frontDepthOffset;
  const distForHeight =
    projHalfY / Math.max(1e-4, tanHalfV * vertMargin) + frontDepthOffset;
  const distance = Math.max(11.5, Math.min(26, Math.max(distForWidth, distForHeight)));

  const horizDist = cosE * distance;
  const targetY = targetLayerY + 0.14;
  return {
    position: [sinA * horizDist, targetY + sinE * distance, cosA * horizDist],
    target: [0, targetY, 0],
    fov: fovDeg,
  };
}

/**
 * Builds elevated blue/cyan 3D cylinder specs for Layer 02 (Spatial P.U. Distribution)
 * using real P.U. observations from `houseClustersResult` (and optional standalone P.U. pins).
 * Never invents neighbourhood boundaries or census population figures.
 */
export function buildPuDistributionCylinders(
  houseClustersResult: HouseClusterAggregationResult,
  pins: readonly FieldPinRecord[] = [],
): PuCylinderSpec[] {
  const rawItems: Array<{
    id: string;
    latitude: number;
    longitude: number;
    observationCount: number;
    estimatedPuTotal: number;
    isCluster: boolean;
    label: string;
  }> = [];

  const coveredPinIds = new Set<string>();

  for (const cluster of houseClustersResult.clusters) {
    if (!isValidCoord(cluster.centroidLongitude, cluster.centroidLatitude)) continue;
    for (const pinId of cluster.memberPinIds) {
      coveredPinIds.add(pinId);
    }
    const obsCount = Math.max(1, cluster.puObservationCount);
    const estTotal = Math.max(0, cluster.estimatedPuTotal);
    rawItems.push({
      id: cluster.id,
      latitude: cluster.centroidLatitude,
      longitude: cluster.centroidLongitude,
      observationCount: obsCount,
      estimatedPuTotal: estTotal,
      isCluster: cluster.kind === 'observation-cluster',
      label: `${obsCount} obs · ~${estTotal} P.U.`,
    });
  }

  for (const obs of houseClustersResult.ungroupedObservations) {
    if (!isValidCoord(obs.longitude, obs.latitude)) continue;
    coveredPinIds.add(obs.pinId);
    const estTotal = Math.max(0, obs.estimatedCount);
    rawItems.push({
      id: obs.id,
      latitude: obs.latitude,
      longitude: obs.longitude,
      observationCount: 1,
      estimatedPuTotal: estTotal,
      isCluster: false,
      label: `1 obs · ~${estTotal} P.U.`,
    });
  }

  for (const pin of pins) {
    if (coveredPinIds.has(pin.id)) continue;
    if (pin.potentialUsers === null || !Number.isFinite(pin.potentialUsers) || pin.potentialUsers <= 0) {
      continue;
    }
    if (!isValidCoord(pin.longitude, pin.latitude)) continue;
    const estTotal = Math.max(0, pin.potentialUsers);
    rawItems.push({
      id: `pin-pu-${pin.id}`,
      latitude: pin.latitude,
      longitude: pin.longitude,
      observationCount: 1,
      estimatedPuTotal: estTotal,
      isCluster: false,
      label: `1 obs · ~${estTotal} P.U.`,
    });
  }

  if (rawItems.length === 0) return [];

  let maxEstimated = 1;
  for (const item of rawItems) {
    if (item.estimatedPuTotal > maxEstimated) {
      maxEstimated = item.estimatedPuTotal;
    }
  }

  return rawItems.map((item) => {
    const ratio = Math.max(0, item.estimatedPuTotal) / maxEstimated;
    // Cylinder height strictly proportional to actual estimated P.U. total (within 0.14..0.98 world clearance)
    const heightWorld = 0.14 + ratio * 0.84;
    const radiusWorld = item.isCluster
      ? Math.min(0.28, 0.15 + Math.sqrt(item.observationCount) * 0.032)
      : 0.11;

    return {
      ...item,
      heightWorld,
      radiusWorld,
      isUnverifiedEstimate: true as const,
    };
  });
}

function signalTierScore(tier: NetworkSignalTier): number | null {
  switch (tier) {
    case 'strong':
      return 1.0;
    case 'moderate':
      return 0.68;
    case 'weak':
      return 0.36;
    case 'loss':
      return 0.1;
    default:
      return null;
  }
}

function tierFromAvgScore(score: number): Exclude<NetworkSignalTier, 'unmeasured'> {
  if (score >= 0.82) return 'strong';
  if (score >= 0.52) return 'moderate';
  if (score >= 0.24) return 'weak';
  return 'loss';
}

function blueStyleForTier(tier: Exclude<NetworkSignalTier, 'unmeasured'>): {
  colorHex: number;
  cssColor: string;
} {
  switch (tier) {
    case 'strong':
      return { colorHex: 0x60a5fa, cssColor: '#60A5FA' };
    case 'moderate':
      return { colorHex: 0x3b82f6, cssColor: '#3B82F6' };
    case 'weak':
      return { colorHex: 0x2563eb, cssColor: '#2563EB' };
    case 'loss':
      return { colorHex: 0x1e3a8a, cssColor: '#1E3A8A' };
  }
}

/**
 * Spatially aggregates genuine measured network observations into blue 3D pin centroids
 * showing calculated average signal strength. Empty cells are omitted so unmeasured areas
 * never imply coverage.
 */
export function aggregateNetworkStrengthPins(
  networkGeoJson: NetworkStrengthGeoJson,
  bounds: SpatialGeoBounds,
  gridSize = 5,
): AggregatedNetworkPinSpec[] {
  const safeGrid = Math.max(2, Math.min(10, Math.trunc(gridSize)));
  const lngSpan = Math.max(1e-9, bounds.east - bounds.west);
  const latSpan = Math.max(1e-9, bounds.north - bounds.south);

  interface Bucket {
    cellKey: string;
    latSum: number;
    lngSum: number;
    scoreSum: number;
    rsrpSum: number;
    rsrpCount: number;
    count: number;
  }

  const buckets = new Map<string, Bucket>();

  for (const feature of networkGeoJson.features) {
    const score = signalTierScore(feature.properties.signalTier);
    if (score === null) continue;
    const [lng, lat] = feature.geometry.coordinates;
    if (!isValidCoord(lng, lat)) continue;

    const u = Math.max(0, Math.min(0.999999, (lng - bounds.west) / lngSpan));
    const v = Math.max(0, Math.min(0.999999, (bounds.north - lat) / latSpan));
    const col = Math.floor(u * safeGrid);
    const row = Math.floor(v * safeGrid);
    const cellKey = `${col}:${row}`;

    let bucket = buckets.get(cellKey);
    if (!bucket) {
      bucket = {
        cellKey,
        latSum: 0,
        lngSum: 0,
        scoreSum: 0,
        rsrpSum: 0,
        rsrpCount: 0,
        count: 0,
      };
      buckets.set(cellKey, bucket);
    }

    bucket.latSum += lat;
    bucket.lngSum += lng;
    bucket.scoreSum += score;
    bucket.count += 1;

    if (
      typeof feature.properties.rsrp === 'number' &&
      Number.isFinite(feature.properties.rsrp)
    ) {
      bucket.rsrpSum += feature.properties.rsrp;
      bucket.rsrpCount += 1;
    }
  }

  const pins: AggregatedNetworkPinSpec[] = [];
  for (const bucket of buckets.values()) {
    const avgScore = bucket.scoreSum / bucket.count;
    const dominantTier = tierFromAvgScore(avgScore);
    const avgRsrpDbm =
      bucket.rsrpCount > 0 ? Math.round(bucket.rsrpSum / bucket.rsrpCount) : null;
    const { colorHex, cssColor } = blueStyleForTier(dominantTier);
    const pinHeightWorld = 0.24 + avgScore * 0.48;

    pins.push({
      id: `net-pin-${bucket.cellKey}`,
      cellKey: bucket.cellKey,
      latitude: bucket.latSum / bucket.count,
      longitude: bucket.lngSum / bucket.count,
      observationCount: bucket.count,
      avgScore,
      avgRsrpDbm,
      dominantTier,
      pinHeightWorld,
      colorHex,
      cssColor,
      label:
        avgRsrpDbm !== null
          ? `Avg ${avgRsrpDbm} dBm (${bucket.count})`
          : `Avg ${dominantTier} (${bucket.count})`,
    });
  }

  pins.sort((a, b) => a.cellKey.localeCompare(b.cellKey));
  return pins;
}

export interface Flat2dRouteRibbonData {
  positions: Float32Array;
  normals: Float32Array;
  y: number;
}

/**
 * Generates a strictly planar 2D horizontal line ribbon (zero vertical extrusion,
 * constant Y across every vertex, upward normal [0, 1, 0]) from exact recorded
 * world (x, z) route vertices without spline smoothing or gap bridging.
 */
export function buildFlat2dRouteRibbonData(
  pointsXZ: readonly { x: number; z: number }[],
  halfWidth: number,
  planeY: number,
): Flat2dRouteRibbonData {
  const segCount = Math.max(0, pointsXZ.length - 1);
  if (segCount === 0 || !Number.isFinite(halfWidth) || halfWidth <= 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      y: planeY,
    };
  }

  const posOut: number[] = [];
  const normOut: number[] = [];

  for (let i = 0; i < segCount; i += 1) {
    const a = pointsXZ[i];
    const b = pointsXZ[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;

    // Perpendicular unit vector strictly in horizontal XZ plane
    const nx = (-dz / len) * halfWidth;
    const nz = (dx / len) * halfWidth;

    const axL = a.x + nx;
    const azL = a.z + nz;
    const axR = a.x - nx;
    const azR = a.z - nz;
    const bxL = b.x + nx;
    const bzL = b.z + nz;
    const bxR = b.x - nx;
    const bzR = b.z - nz;

    // Two flat triangles lying strictly on y = planeY (zero thickness / zero extrusion)
    posOut.push(
      axL, planeY, azL,
      axR, planeY, azR,
      bxL, planeY, bzL,
      axR, planeY, azR,
      bxR, planeY, bzR,
      bxL, planeY, bzL,
    );
    for (let v = 0; v < 6; v += 1) {
      normOut.push(0, 1, 0);
    }
  }

  return {
    positions: new Float32Array(posOut),
    normals: new Float32Array(normOut),
    y: planeY,
  };
}

/**
 * Generates a strictly planar 2D directional chevron (flat triangle on y = planeY)
 * pointing along normalized horizontal segment tangent (dirX, dirZ).
 */
export function buildFlat2dChevronVertices(
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  length: number,
  halfWidth: number,
  planeY: number,
): Float32Array {
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-6) return new Float32Array(0);
  const ux = dirX / len;
  const uz = dirZ / len;
  const px = -uz;
  const pz = ux;

  const tipX = originX + ux * length * 0.6;
  const tipZ = originZ + uz * length * 0.6;
  const baseX = originX - ux * length * 0.4;
  const baseZ = originZ - uz * length * 0.4;

  return new Float32Array([
    tipX, planeY, tipZ,
    baseX + px * halfWidth, planeY, baseZ + pz * halfWidth,
    baseX - px * halfWidth, planeY, baseZ - pz * halfWidth,
  ]);
}

