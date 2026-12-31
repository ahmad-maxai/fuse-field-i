import assert from 'node:assert/strict';
import test from 'node:test';
import { computeFieldAnalytics } from '../src/services/analyticsEngine';
import {
  computeDefaultOrbitCameraConfig,
  computeExplodedStackBounds,
  computePlaneDepthFromBounds,
  computeStackLayerY,
  EXPLODED_3D_FOCUS_LIFT,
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

test('computeDefaultOrbitCameraConfig scales framing safely for narrow Android portrait screens', () => {
  const portrait = computeDefaultOrbitCameraConfig(390, 844, 10, 8.5);
  const desktop = computeDefaultOrbitCameraConfig(1280, 800, 10, 8.5);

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

  // Portrait camera backs away sufficiently so slab diagonals stay inside horizontal FOV
  assert.ok(portraitDist > desktopDist);
  assert.ok(portrait.position[1] > portrait.target[1]);
});
