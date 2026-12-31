import assert from 'node:assert/strict';
import test from 'node:test';
import { APPROVED_EXPLODED_LAYER_DEFINITIONS } from '../src/data/mapVisualConfig';
import {
  computeExplodedLayerStepPx,
  createEmptySpatialDataset,
  offsetScreenPointVertical,
  projectGeoJsonLinesToExplodedPlane,
  projectGeoJsonPointsToExplodedPlane,
  resolveReferenceGeoBounds,
  type Wgs84MapProjector,
} from '../src/services/spatialLayers';

// Deterministic linear WGS84 (EPSG:4326) camera projector simulating [lng, lat] -> [x, y]
const mockProjector: Wgs84MapProjector = {
  project([lng, lat]: [number, number]) {
    return {
      x: (lng - 9.0) * 10_000 + 200,
      y: (10.1 - lat) * 10_000 + 300,
    };
  },
};

test('APPROVED_EXPLODED_LAYER_DEFINITIONS enforces exact 5-layer stack order', () => {
  assert.deepEqual(
    APPROVED_EXPLODED_LAYER_DEFINITIONS.map((layer) => ({
      id: layer.id,
      order: layer.order,
      label: layer.label,
    })),
    [
      { id: 'base-map', order: 1, label: 'Base Map' },
      {
        id: 'users-per-neighbourhood',
        order: 2,
        label: 'Users per Neighbourhood',
      },
      { id: 'routes', order: 3, label: 'Routes' },
      { id: 'network-strength', order: 4, label: 'Network Strength' },
      { id: 'house-clusters', order: 5, label: 'House Clusters' },
    ],
  );
});

test('createEmptySpatialDataset initializes EPSG:4326 empty collections', () => {
  const ds = createEmptySpatialDataset('users-per-neighbourhood');
  assert.equal(ds.layerId, 'users-per-neighbourhood');
  assert.equal(ds.status, 'empty');
  assert.equal(ds.geojson.type, 'FeatureCollection');
  assert.equal(ds.geojson.crs, 'EPSG:4326');
  assert.equal(ds.geojson.features.length, 0);
});

test('computeExplodedLayerStepPx scales responsively across compact and standard screens', () => {
  assert.equal(computeExplodedLayerStepPx(560), 18);
  assert.equal(computeExplodedLayerStepPx(680), 22);
  assert.equal(computeExplodedLayerStepPx(844), 26);
  assert.equal(computeExplodedLayerStepPx(Number.NaN), 26);
});

test('offsetScreenPointVertical maintains strict horizontal alignment and exact vertical separation', () => {
  const ground = { x: 184.5, y: 412.25 };
  const shifted = offsetScreenPointVertical(ground, 4, 26);
  assert.equal(shifted.x, ground.x);
  assert.equal(shifted.y, ground.y - 104);
});

test('projectGeoJsonLinesToExplodedPlane preserves WGS84 anchor alignment and filters invalid coordinates', () => {
  const routesGeoJson = {
    features: [
      {
        geometry: {
          type: 'LineString',
          coordinates: [
            [9.05, 10.05],
            [9.06, 10.06],
            ['bad', 10.07],
            [9.07, 10.07],
          ],
        },
        properties: {
          sessionId: 'sess-1',
          segmentIndex: 0,
          sessionStatus: 'active',
          interrupted: false,
        },
      },
      {
        geometry: {
          type: 'LineString',
          coordinates: [[9.05, 10.05]], // fewer than 2 valid coordinates -> skipped
        },
        properties: { sessionId: 'sess-short' },
      },
      {
        geometry: {
          type: 'Point',
          coordinates: [9.05, 10.05], // Point ignored by line projector
        },
      },
    ],
  };

  const projected = projectGeoJsonLinesToExplodedPlane(
    mockProjector,
    routesGeoJson,
    2,
    26,
  );

  assert.equal(projected.length, 1);
  const track = projected[0];
  assert.equal(track.points.length, 3);
  assert.equal(track.sessionStatus, 'active');
  assert.equal(track.interrupted, false);

  // Horizontal X must remain aligned with ground Base Map coordinate
  assert.equal(track.elevatedStart.x, track.groundStart.x);
  assert.equal(track.elevatedStart.y, track.groundStart.y - 52);
  assert.equal(track.elevatedEnd.x, track.groundEnd.x);
  assert.equal(track.elevatedEnd.y, track.groundEnd.y - 52);
});

test('projectGeoJsonPointsToExplodedPlane preserves WGS84 alignment and feature properties across planes', () => {
  const houseClustersGeoJson = {
    features: [
      {
        geometry: {
          type: 'Point',
          coordinates: [9.0696, 10.0591],
        },
        properties: {
          featureId: 'cluster-1',
          featureKind: 'observation-cluster',
          puObservationCount: 5,
          markerLabel: '5',
        },
      },
      {
        geometry: {
          type: 'Point',
          coordinates: [Number.NaN, 10.06],
        },
        properties: {
          featureId: 'invalid-point',
        },
      },
    ],
  };

  const projected = projectGeoJsonPointsToExplodedPlane(
    mockProjector,
    houseClustersGeoJson,
    4,
    26,
    'featureId',
  );

  assert.equal(projected.length, 1);
  const node = projected[0];
  assert.equal(node.id, 'cluster-1');
  assert.equal(node.elevated.x, node.ground.x);
  assert.equal(node.elevated.y, node.ground.y - 4 * 26);
  assert.equal(node.properties.puObservationCount, 5);
  assert.equal(node.properties.markerLabel, '5');
});

test('resolveReferenceGeoBounds preserves stable bounds during small pan adjustments', () => {
  const initial = resolveReferenceGeoBounds(9.0696, 10.0591, 13.6, null);
  assert.ok(initial.east > initial.west);
  assert.ok(initial.north > initial.south);

  const minorPan = resolveReferenceGeoBounds(9.0702, 10.0594, 13.6, initial);
  assert.deepEqual(minorPan, initial);
});
