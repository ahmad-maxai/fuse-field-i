import type { Map as MapLibreMap } from 'maplibre-gl';
import type { ExplodedLayerId } from '../data/mapVisualConfig';

export interface SpatialGeoBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface SpatialFeatureCollection {
  type: 'FeatureCollection';
  crs: 'EPSG:4326';
  features: readonly unknown[];
}

export interface SpatialLayerDataset {
  layerId: ExplodedLayerId;
  status: 'empty' | 'ready';
  geojson: SpatialFeatureCollection;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface ProjectedGeoQuad {
  nw: ScreenPoint;
  ne: ScreenPoint;
  se: ScreenPoint;
  sw: ScreenPoint;
  center: ScreenPoint;
  gridLines: readonly [ScreenPoint, ScreenPoint][];
  bounds: SpatialGeoBounds;
  crs: 'EPSG:4326';
}

export function createEmptySpatialDataset(
  layerId: ExplodedLayerId,
): SpatialLayerDataset {
  return {
    layerId,
    status: 'empty',
    geojson: {
      type: 'FeatureCollection',
      crs: 'EPSG:4326',
      features: [],
    },
  };
}

/**
 * Computes a quantized WGS84 geographic reference bounding box around the current
 * camera center when no explicit bounds are locked, keeping the spatial reference
 * frame tied to real latitude/longitude grid coordinates across pan, zoom, and rotation.
 */
export function resolveReferenceGeoBounds(
  centerLng: number,
  centerLat: number,
  zoom: number,
  previousBounds: SpatialGeoBounds | null,
): SpatialGeoBounds {
  const targetSpanLng = Math.min(0.32, Math.max(0.006, 1.55 / Math.pow(2, zoom - 8)));
  const targetSpanLat = targetSpanLng * 0.62;

  if (previousBounds) {
    const prevCenterLng = (previousBounds.west + previousBounds.east) / 2;
    const prevCenterLat = (previousBounds.south + previousBounds.north) / 2;
    const prevSpanLng = previousBounds.east - previousBounds.west;
    const prevSpanLat = previousBounds.north - previousBounds.south;

    const withinLng =
      Math.abs(centerLng - prevCenterLng) <= Math.max(prevSpanLng, targetSpanLng) * 0.85;
    const withinLat =
      Math.abs(centerLat - prevCenterLat) <= Math.max(prevSpanLat, targetSpanLat) * 0.85;
    const scaleReasonable =
      targetSpanLng / Math.max(1e-6, prevSpanLng) > 0.32 &&
      targetSpanLng / Math.max(1e-6, prevSpanLng) < 3.1;

    if (withinLng && withinLat && scaleReasonable) {
      return previousBounds;
    }
  }

  const snapLng = targetSpanLng * 0.25;
  const snapLat = targetSpanLat * 0.25;
  const snappedLng = Math.round(centerLng / snapLng) * snapLng;
  const snappedLat = Math.round(centerLat / snapLat) * snapLat;

  return {
    west: snappedLng - targetSpanLng / 2,
    east: snappedLng + targetSpanLng / 2,
    south: snappedLat - targetSpanLat / 2,
    north: snappedLat + targetSpanLat / 2,
  };
}

/**
 * Projects a WGS84 bounding box and internal 3x3 geographic graticule directly through
 * the live MapLibre camera (`map.project`) so all stacked Exploded Mode planes share the
 * exact coordinate reference system, scale, orientation, and perspective foreshortening.
 */
export function projectGeoQuadFromMap(
  map: MapLibreMap,
  bounds: SpatialGeoBounds,
): ProjectedGeoQuad {
  const nw = map.project([bounds.west, bounds.north]);
  const ne = map.project([bounds.east, bounds.north]);
  const se = map.project([bounds.east, bounds.south]);
  const sw = map.project([bounds.west, bounds.south]);
  const center = map.project([
    (bounds.west + bounds.east) / 2,
    (bounds.south + bounds.north) / 2,
  ]);

  const gridLines: [ScreenPoint, ScreenPoint][] = [];
  for (const fraction of [1 / 3, 2 / 3]) {
    const lng = bounds.west + (bounds.east - bounds.west) * fraction;
    const top = map.project([lng, bounds.north]);
    const bottom = map.project([lng, bounds.south]);
    gridLines.push([
      { x: top.x, y: top.y },
      { x: bottom.x, y: bottom.y },
    ]);

    const lat = bounds.south + (bounds.north - bounds.south) * fraction;
    const left = map.project([bounds.west, lat]);
    const right = map.project([bounds.east, lat]);
    gridLines.push([
      { x: left.x, y: left.y },
      { x: right.x, y: right.y },
    ]);
  }

  return {
    nw: { x: nw.x, y: nw.y },
    ne: { x: ne.x, y: ne.y },
    se: { x: se.x, y: se.y },
    sw: { x: sw.x, y: sw.y },
    center: { x: center.x, y: center.y },
    gridLines,
    bounds,
    crs: 'EPSG:4326',
  };
}

export interface Wgs84MapProjector {
  project: (lngLat: [number, number]) => ScreenPoint;
}

export interface ProjectedExplodedPolyline {
  id: string;
  points: readonly ScreenPoint[];
  groundStart: ScreenPoint;
  groundEnd: ScreenPoint;
  elevatedStart: ScreenPoint;
  elevatedEnd: ScreenPoint;
  sessionStatus: string;
  interrupted: boolean;
}

export interface ProjectedExplodedPoint {
  id: string;
  ground: ScreenPoint;
  elevated: ScreenPoint;
  properties: Record<string, unknown>;
}

export function computeExplodedLayerStepPx(viewportHeight: number): number {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) return 26;
  if (viewportHeight < 620) return 18;
  if (viewportHeight < 740) return 22;
  return 26;
}

export function offsetScreenPointVertical(
  point: ScreenPoint,
  stackIndex: number,
  layerStepPx: number,
): ScreenPoint {
  return {
    x: point.x,
    y: point.y - stackIndex * layerStepPx,
  };
}

export function projectGeoJsonLinesToExplodedPlane(
  projector: Wgs84MapProjector,
  geojson: {
    features: ReadonlyArray<{
      geometry: { type: string; coordinates: unknown };
      properties?: object | null;
    }>;
  },
  stackIndex: number,
  layerStepPx: number,
): ProjectedExplodedPolyline[] {
  const result: ProjectedExplodedPolyline[] = [];
  let seq = 0;

  for (const feature of geojson.features) {
    if (feature.geometry.type !== 'LineString') continue;
    const rawCoords = feature.geometry.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) continue;

    const elevatedPoints: ScreenPoint[] = [];
    let groundStart: ScreenPoint | null = null;
    let groundEnd: ScreenPoint | null = null;

    for (const coord of rawCoords) {
      if (
        !Array.isArray(coord) ||
        coord.length < 2 ||
        typeof coord[0] !== 'number' ||
        typeof coord[1] !== 'number' ||
        !Number.isFinite(coord[0]) ||
        !Number.isFinite(coord[1])
      ) {
        continue;
      }
      const projected = projector.project([coord[0], coord[1]]);
      const ground = { x: projected.x, y: projected.y };
      if (!groundStart) groundStart = ground;
      groundEnd = ground;
      elevatedPoints.push(
        offsetScreenPointVertical(ground, stackIndex, layerStepPx),
      );
    }

    if (elevatedPoints.length < 2 || !groundStart || !groundEnd) continue;

    const props = (feature.properties ?? {}) as Record<string, unknown>;
    const sessionId =
      typeof props.sessionId === 'string' ? props.sessionId : 'route';
    const segmentIdx =
      typeof props.segmentIndex === 'number' ? props.segmentIndex : seq;
    seq += 1;

    result.push({
      id: `${sessionId}-${segmentIdx}-${seq}`,
      points: elevatedPoints,
      groundStart,
      groundEnd,
      elevatedStart: elevatedPoints[0],
      elevatedEnd: elevatedPoints[elevatedPoints.length - 1],
      sessionStatus:
        typeof props.sessionStatus === 'string'
          ? props.sessionStatus
          : 'completed',
      interrupted: Boolean(props.interrupted),
    });
  }

  return result;
}

export function projectGeoJsonPointsToExplodedPlane(
  projector: Wgs84MapProjector,
  geojson: {
    features: ReadonlyArray<{
      geometry: { type: string; coordinates: unknown };
      properties?: object | null;
    }>;
  },
  stackIndex: number,
  layerStepPx: number,
  idKey: string,
): ProjectedExplodedPoint[] {
  const result: ProjectedExplodedPoint[] = [];
  let seq = 0;

  for (const feature of geojson.features) {
    if (feature.geometry.type !== 'Point') continue;
    const rawCoord = feature.geometry.coordinates;
    if (
      !Array.isArray(rawCoord) ||
      rawCoord.length < 2 ||
      typeof rawCoord[0] !== 'number' ||
      typeof rawCoord[1] !== 'number' ||
      !Number.isFinite(rawCoord[0]) ||
      !Number.isFinite(rawCoord[1])
    ) {
      continue;
    }

    const projected = projector.project([rawCoord[0], rawCoord[1]]);
    const ground = { x: projected.x, y: projected.y };
    const elevated = offsetScreenPointVertical(ground, stackIndex, layerStepPx);
    const props = (feature.properties ?? {}) as Record<string, unknown>;
    const idVal = props[idKey];
    const id =
      typeof idVal === 'string' && idVal.trim().length > 0
        ? idVal
        : `pt-${seq}`;
    seq += 1;

    result.push({
      id,
      ground,
      elevated,
      properties: props,
    });
  }

  return result;
}

