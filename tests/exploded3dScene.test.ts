import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { computeFieldAnalytics } from '../src/services/analyticsEngine';
import {
  aggregateNetworkStrengthPins,
  buildFlat2dChevronVertices,
  buildFlat2dRouteRibbonData,
  buildPuDistributionCylinders,
  computeDefaultOrbitCameraConfig,
  computeExpandedLayerCameraConfig,
  computeExplodedStackBounds,
  computePlaneDepthFromBounds,
  computeStackLayerY,
  EXPLODED_3D_FOCUS_LIFT,
  EXPLODED_3D_LAYER_COUNT,
  EXPLODED_3D_LAYER_SPACING,
  EXPLODED_3D_WORLD_WIDTH,
  geoToWorldXZ,
  worldXZToGeo,
} from '../src/services/exploded3dScene';
import { createQuickCapturePin } from '../src/services/fieldPins';
import { createGpsSample } from '../src/services/gpsRecording';
import { normalizeStoredNetworkMeasurement } from '../src/services/networkMonitoring';
import { createSessionRecord } from '../src/services/sessionLifecycle';

test('geoToWorldXZ and worldXZToGeo round-trip corners and internal coordinates accurately', () => {
  const bounds = {
    west: 7.39,
    east: 7.41,
    south: 9.07,
    north: 9.086,
  };
  const width = EXPLODED_3D_WORLD_WIDTH;
  const depth = computePlaneDepthFromBounds(bounds, width);

  // NW corner maps to (-W/2, -D/2), SE maps to (+W/2, +D/2)
  const nw = geoToWorldXZ(bounds.west, bounds.north, bounds, width, depth);
  assert.ok(Math.abs(nw.x + width / 2) < 1e-6);
  assert.ok(Math.abs(nw.z + depth / 2) < 1e-6);

  const se = geoToWorldXZ(bounds.east, bounds.south, bounds, width, depth);
  assert.ok(Math.abs(se.x - width / 2) < 1e-6);
  assert.ok(Math.abs(se.z - depth / 2) < 1e-6);

  // Interior coordinate round-trips within floating point precision
  const targetLat = 9.078123;
  const targetLng = 7.402456;
  const worldPt = geoToWorldXZ(targetLng, targetLat, bounds, width, depth);
  const restored = worldXZToGeo(worldPt.x, worldPt.z, bounds, width, depth);
  assert.ok(Math.abs(restored.latitude - targetLat) < 1e-8);
  assert.ok(Math.abs(restored.longitude - targetLng) < 1e-8);
});

test('computeExplodedStackBounds encloses genuine field records with conformal padding and handles empty data', () => {
  const emptyAnalytics = computeFieldAnalytics({
    sessions: [],
    samplesBySession: {},
    pins: [],
    networkMeasurements: [],
  });
  const emptyBounds = computeExplodedStackBounds(
    emptyAnalytics,
    {
      latitude: 9.0765,
      longitude: 7.3986,
      accuracyMeters: 6,
      altitudeMeters: null,
      headingDegrees: null,
      speedMps: null,
      timestamp: 1000,
    },
    [0, 0],
  );
  assert.ok(emptyBounds.east > 7.3986 && emptyBounds.west < 7.3986);
  assert.ok(emptyBounds.north > 9.0765 && emptyBounds.south < 9.0765);

  const now = 1_767_171_600_000;
  const session = createSessionRecord({
    identity: {
      sequenceNumber: 1,
      id: 's1',
      code: '#1',
      defaultTitle: 'Session #1',
    },
    initialStatus: 'active',
    now,
  });
  const sampleA = createGpsSample({
    sessionId: 's1',
    segmentIndex: 0,
    latitude: 9.07,
    longitude: 7.39,
    timestamp: now + 5000,
    source: 'capacitor-watch',
  });
  const sampleB = createGpsSample({
    sessionId: 's1',
    segmentIndex: 0,
    latitude: 9.082,
    longitude: 7.406,
    timestamp: now + 20000,
    source: 'capacitor-watch',
  });
  const net = normalizeStoredNetworkMeasurement({
    id: 'net1',
    sessionId: 's1',
    timestamp: now + 10000,
    isConnected: true,
    activeTransport: 'cellular',
    rsrp: -84,
    latitude: 9.075,
    longitude: 7.4,
  });
  const { pin } = createQuickCapturePin({
    id: 'pin1',
    note: 'Cluster anchor',
    potentialUsers: 4,
    latitude: 9.079,
    longitude: 7.401,
    sessionId: 's1',
    now: now + 15000,
  });
  assert.ok(sampleA && sampleB && net);

  const analytics = computeFieldAnalytics({
    sessions: [session],
    samplesBySession: { s1: [sampleA, sampleB] },
    pins: [pin],
    networkMeasurements: [net],
    nowMs: now + 30000,
  });

  const dataBounds = computeExplodedStackBounds(analytics, null, [0, 0]);
  assert.ok(dataBounds.west <= 7.39 && dataBounds.east >= 7.406);
  assert.ok(dataBounds.south <= 9.07 && dataBounds.north >= 9.082);
  const depth = computePlaneDepthFromBounds(dataBounds);
  assert.ok(depth >= EXPLODED_3D_WORLD_WIDTH * 0.5);
  assert.ok(depth <= EXPLODED_3D_WORLD_WIDTH * 1.4);
});

test('computeStackLayerY maintains distinct physical vertical planes and focus lift', () => {
  const unfocused = [0, 1, 2, 3, 4].map((i) => computeStackLayerY(i, null));
  for (let i = 1; i < unfocused.length; i++) {
    assert.ok(
      unfocused[i] - unfocused[i - 1] - EXPLODED_3D_LAYER_SPACING < 1e-6,
    );
    assert.ok(unfocused[i] > unfocused[i - 1]);
  }

  // Highlighting layer index 2 lifts index 2 visibly relative to index 1
  const focused2 = computeStackLayerY(2, 2);
  assert.equal(focused2, 2 * EXPLODED_3D_LAYER_SPACING + EXPLODED_3D_FOCUS_LIFT);
});

test('computeDefaultOrbitCameraConfig keeps all 4 corners of the 5-layer stack inside NDC [-1, 1] on 390x844', () => {
  const planeW = 10;
  const planeD = 8.5;
  const portrait = computeDefaultOrbitCameraConfig(390, 844, planeW, planeD);
  const desktop = computeDefaultOrbitCameraConfig(1280, 800, planeW, planeD);

  const portraitDist = Math.hypot(
    portrait.position[0] - portrait.target[0],
    portrait.position[1] - portrait.target[1],
    portrait.position[2] - portrait.target[2],
  );
  const desktopDist = Math.hypot(
    desktop.position[0] - desktop.target[0],
    desktop.position[1] - desktop.target[1],
    desktop.position[2] - desktop.target[2],
  );

  assert.ok(portraitDist > desktopDist);
  assert.ok(portrait.position[1] > portrait.target[1]);
  assert.equal(portrait.fov, 48);
  assert.equal(desktop.fov, 42);

  // Project all 8 corners of the 5-layer stack bounding box using Three.js PerspectiveCamera
  const cam = new THREE.PerspectiveCamera(portrait.fov, 390 / 844, 0.2, 160);
  cam.position.set(...portrait.position);
  cam.lookAt(...portrait.target);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();

  const stackTopY = (EXPLODED_3D_LAYER_COUNT - 1) * EXPLODED_3D_LAYER_SPACING + 0.5;
  const xs = [-planeW / 2, planeW / 2];
  const zs = [-planeD / 2, planeD / 2];
  const ys = [-0.16, stackTopY];

  for (const x of xs) {
    for (const z of zs) {
      for (const y of ys) {
        const p = new THREE.Vector3(x, y, z).project(cam);
        assert.ok(
          p.x >= -1.0 && p.x <= 1.0,
          `Corner (${x},${y},${z}) clipped horizontally: ndc.x=${p.x.toFixed(3)}`,
        );
        assert.ok(
          p.y >= -1.0 && p.y <= 1.0,
          `Corner (${x},${y},${z}) clipped vertically: ndc.y=${p.y.toFixed(3)}`,
        );
      }
    }
  }
});

test('buildPuDistributionCylinders scales heights strictly by estimated P.U. total and separates observation counts', () => {
  const now = 1_767_171_600_000;
  const { pin: pSmall } = createQuickCapturePin({
    id: 'pu-small',
    note: 'Small house group',
    potentialUsers: 4,
    latitude: 9.075,
    longitude: 7.395,
    accuracyMeters: 6,
    sessionId: 's-pu',
    now,
  });
  const { pin: pLarge } = createQuickCapturePin({
    id: 'pu-large',
    note: 'Large compound',
    potentialUsers: 20,
    latitude: 9.08,
    longitude: 7.405,
    accuracyMeters: 6,
    sessionId: 's-pu',
    now: now + 1000,
  });

  const analytics = computeFieldAnalytics({
    sessions: [],
    samplesBySession: {},
    pins: [pSmall, pLarge],
    networkMeasurements: [],
    nowMs: now + 5000,
  });

  const cylinders = buildPuDistributionCylinders(
    analytics.houseClustersResult,
    analytics.filteredPins,
  );
  assert.equal(cylinders.length, 2);

  const small = cylinders.find((c) => c.estimatedPuTotal === 4);
  const large = cylinders.find((c) => c.estimatedPuTotal === 20);
  assert.ok(small && large);
  assert.equal(small.isUnverifiedEstimate, true);
  assert.equal(large.isUnverifiedEstimate, true);
  assert.equal(small.observationCount, 1);
  assert.equal(large.observationCount, 1);
  assert.ok(large.heightWorld > small.heightWorld);
  assert.ok(Math.abs(large.heightWorld - 0.98) < 1e-6);
  assert.ok(Math.abs(small.heightWorld - (0.14 + (4 / 20) * 0.84)) < 1e-6);
});

test('aggregateNetworkStrengthPins computes exact averages, omits empty cells, and uses blue palette', () => {
  const now = 1_767_171_600_000;
  const bounds = { west: 7.39, east: 7.41, south: 9.07, north: 9.09 };

  // Two strong measurements inside the same cell + one weak measurement in a different cell
  const m1 = normalizeStoredNetworkMeasurement({
    id: 'n1',
    sessionId: 's1',
    timestamp: now,
    isConnected: true,
    activeTransport: 'cellular',
    rsrp: -80,
    latitude: 9.071,
    longitude: 7.391,
  });
  const m2 = normalizeStoredNetworkMeasurement({
    id: 'n2',
    sessionId: 's1',
    timestamp: now + 2000,
    isConnected: true,
    activeTransport: 'cellular',
    rsrp: -90,
    latitude: 9.0715,
    longitude: 7.3915,
  });
  const m3 = normalizeStoredNetworkMeasurement({
    id: 'n3',
    sessionId: 's1',
    timestamp: now + 4000,
    isConnected: true,
    activeTransport: 'cellular',
    rsrp: -112,
    latitude: 9.088,
    longitude: 7.408,
  });
  assert.ok(m1 && m2 && m3);

  const analytics = computeFieldAnalytics({
    sessions: [],
    samplesBySession: {},
    pins: [],
    networkMeasurements: [m1, m2, m3],
    nowMs: now + 10000,
  });

  const pins = aggregateNetworkStrengthPins(
    analytics.filteredNetworkGeoJson,
    bounds,
    5,
  );
  // Only 2 occupied cells out of 25 — empty cells are NEVER invented
  assert.equal(pins.length, 2);

  const cellA = pins.find((p) => p.observationCount === 2);
  const cellB = pins.find((p) => p.observationCount === 1);
  assert.ok(cellA && cellB);
  assert.equal(cellA.avgRsrpDbm, -85);
  assert.equal(cellB.avgRsrpDbm, -112);
  assert.ok(cellA.pinHeightWorld > cellB.pinHeightWorld);
  // Strictly blue palette hex colors
  const allowedBlues = new Set(['#60A5FA', '#3B82F6', '#2563EB', '#1E3A8A']);
  assert.ok(allowedBlues.has(cellA.cssColor));
  assert.ok(allowedBlues.has(cellB.cssColor));
});

test('computeExpandedLayerCameraConfig centers on the active layer slab with valid framing in portrait and landscape', () => {
  const planeW = 10;
  const planeD = 8;
  const targetY = 2.4;

  const portrait = computeExpandedLayerCameraConfig(390, 844, planeW, planeD, targetY);
  const landscape = computeExpandedLayerCameraConfig(1280, 720, planeW, planeD, targetY);

  assert.ok(Math.abs(portrait.target[1] - (targetY + 0.14)) < 1e-6);
  assert.ok(Math.abs(landscape.target[1] - (targetY + 0.14)) < 1e-6);

  const portraitDist = Math.hypot(
    portrait.position[0] - portrait.target[0],
    portrait.position[1] - portrait.target[1],
    portrait.position[2] - portrait.target[2],
  );
  const landscapeDist = Math.hypot(
    landscape.position[0] - landscape.target[0],
    landscape.position[1] - landscape.target[1],
    landscape.position[2] - landscape.target[2],
  );

  assert.ok(portraitDist > 0 && Number.isFinite(portraitDist));
  assert.ok(landscapeDist > 0 && Number.isFinite(landscapeDist));
  assert.ok(portrait.position[1] > targetY);
  assert.ok(landscape.position[1] > targetY);
  assert.ok(portraitDist > landscapeDist);
});

test('buildFlat2dRouteRibbonData generates strictly planar 2D horizontal triangles with zero extrusion', () => {
  const empty = buildFlat2dRouteRibbonData([{ x: 0, z: 0 }], 0.02, 0.018);
  assert.equal(empty.positions.length, 0);
  assert.equal(empty.normals.length, 0);

  const ribbon = buildFlat2dRouteRibbonData(
    [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 1.5 },
    ],
    0.02,
    0.018,
  );
  // 2 segments * 2 triangles * 3 vertices * 3 floats = 36 floats
  assert.equal(ribbon.positions.length, 36);
  assert.equal(ribbon.normals.length, 36);
  assert.equal(ribbon.y, 0.018);

  for (let i = 0; i < ribbon.positions.length; i += 3) {
    assert.ok(
      Math.abs(ribbon.positions[i + 1] - 0.018) < 1e-6,
      'Every ribbon vertex must lie strictly on planeY',
    );
    assert.equal(ribbon.normals[i], 0);
    assert.equal(ribbon.normals[i + 1], 1);
    assert.equal(ribbon.normals[i + 2], 0);
  }
});

test('buildFlat2dChevronVertices generates flat directional triangle along exact segment heading', () => {
  const zero = buildFlat2dChevronVertices(0, 0, 0, 0, 0.14, 0.05, 0.022);
  assert.equal(zero.length, 0);

  const chevron = buildFlat2dChevronVertices(1, 2, 1, 0, 0.2, 0.05, 0.022);
  assert.equal(chevron.length, 9);
  for (let i = 0; i < chevron.length; i += 3) {
    assert.ok(Math.abs(chevron[i + 1] - 0.022) < 1e-6);
  }
  // Tip must point ahead along +X relative to the base
  const tipX = chevron[0];
  const baseAX = chevron[3];
  const baseBX = chevron[6];
  assert.ok(tipX > baseAX && tipX > baseBX);
});
