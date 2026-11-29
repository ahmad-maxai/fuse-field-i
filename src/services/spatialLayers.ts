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
