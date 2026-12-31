import assert from 'node:assert/strict';
import test from 'node:test';
import { computeFieldAnalytics } from '../src/services/analyticsEngine';
import { createQuickCapturePin } from '../src/services/fieldPins';
import {
  computeInspectionSearchRadiusMeters,
  formatWgs84Coord,
  formatWgs84CoordinatePair,
  inspectGeographicLocation,
} from '../src/services/geographicInspection';
import { createGpsSample } from '../src/services/gpsRecording';
import { resolveAreaCoveredMapStyleSpec } from '../src/services/mapProvider';
import { normalizeStoredNetworkMeasurement } from '../src/services/networkMonitoring';
import {
  completeSessionRecord,
  createSessionRecord,
} from '../src/services/sessionLifecycle';

test('resolveAreaCoveredMapStyleSpec produces genuinely distinct specs for terrain, satellite, street, and default', async () => {
  const satellite = await resolveAreaCoveredMapStyleSpec({
    styleId: 'satellite',
    theme: 'dark',
    viewMode: '2d',
    baseMapVisible: true,
    overrideProvider: 'open',
  });
  assert.equal(satellite.ready, true);
  if (satellite.ready) {
    assert.ok(satellite.style.sources['satellite-raster']);
    const satLayer = satellite.style.layers.find(
      (l) => l.id === 'satellite-imagery',
    );
    assert.ok(satLayer && satLayer.type === 'raster');
    const source = satellite.style.sources['satellite-raster'];
    assert.equal(source.type, 'raster');
    if (source.type === 'raster') {
      assert.equal(source.maxzoom, 18);
    }
  }

  const terrain = await resolveAreaCoveredMapStyleSpec({
    styleId: 'terrain',
    theme: 'dark',
    viewMode: '3d',
    baseMapVisible: true,
    overrideProvider: 'open',
  });
  assert.equal(terrain.ready, true);
  if (terrain.ready) {
    const hillshadeSource = terrain.style.sources['terrain-hillshade'];
    assert.ok(hillshadeSource && hillshadeSource.type === 'raster');
    const hillshade = terrain.style.layers.find(
      (l) => l.id === 'terrain-hillshade-relief',
    );
    assert.ok(hillshade && hillshade.type === 'raster');
    assert.ok(
      terrain.style.layers.some((l) => l.type === 'fill-extrusion'),
      '3d mode should include fill-extrusion buildings',
    );
  }

  // Test remote vector styles ('default' and 'street') with mocked fetch
  const originalFetch = globalThis.fetch;
  const fetchedUrls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    fetchedUrls.push(url);
    return new Response(
      JSON.stringify({
        version: 8,
        name: url.includes('liberty') ? 'Liberty' : 'Dark Base',
        sources: { openmaptiles: { type: 'vector', url: 'https://example.test/tiles' } },
        layers: [
          { id: 'background', type: 'background', paint: { 'background-color': '#202124' } },
          { id: 'road-main', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' },
        ],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  }) as typeof fetch;

  try {
    const street = await resolveAreaCoveredMapStyleSpec({
      styleId: 'street',
      theme: 'dark',
      viewMode: '2d',
      baseMapVisible: true,
      overrideProvider: 'open',
    });
    const def = await resolveAreaCoveredMapStyleSpec({
      styleId: 'default',
      theme: 'dark',
      viewMode: '2d',
      baseMapVisible: false,
      overrideProvider: 'open',
    });

    assert.equal(street.ready, true);
    assert.equal(def.ready, true);
    assert.ok(
      fetchedUrls.some((u) => u.includes('/styles/liberty')),
      'street style must fetch OpenFreeMap Liberty',
    );
    assert.ok(
      fetchedUrls.some((u) => u.includes('/styles/dark')),
      'default dark style must fetch OpenFreeMap Dark',
    );
    if (def.ready) {
      const roadLayer = def.style.layers.find((l) => l.id === 'road-main');
      assert.equal(
        roadLayer?.layout && 'visibility' in roadLayer.layout
          ? roadLayer.layout.visibility
          : undefined,
        'none',
        'baseMapVisible: false should hide non-background base layers',
      );
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('resolveAreaCoveredMapStyleSpec reports style failures honestly without silent substitution', async () => {
  const customMissing = await resolveAreaCoveredMapStyleSpec({
    styleId: 'satellite',
    theme: 'dark',
    viewMode: '2d',
    baseMapVisible: true,
    overrideProvider: 'custom',
  });
  assert.equal(customMissing.ready, false);
  if (!customMissing.ready) {
    assert.equal(customMissing.reason, 'missing-custom-url');
  }

  const maptilerMissing = await resolveAreaCoveredMapStyleSpec({
    styleId: 'terrain',
    theme: 'dark',
    viewMode: '2d',
    baseMapVisible: true,
    overrideProvider: 'maptiler',
  });
  assert.equal(maptilerMissing.ready, false);
  if (!maptilerMissing.ready) {
    assert.equal(maptilerMissing.reason, 'missing-key');
  }
});

test('WGS84 coordinate formatters and search radius scale predictably', () => {
  assert.equal(formatWgs84Coord(9.0765), '9.076500');
  assert.equal(formatWgs84Coord(Number.NaN), '0.000000');
  assert.equal(formatWgs84CoordinatePair(9.0765, 7.3986), '9.076500, 7.398600');
  assert.equal(computeInspectionSearchRadiusMeters(20), 25);
  assert.equal(computeInspectionSearchRadiusMeters(8), 350);
});

test('inspectGeographicLocation returns honest per-layer matches, unverified P.U. labels, and empty states', () => {
  const now = 1_767_171_600_000;
  const session = completeSessionRecord(
    createSessionRecord({
      identity: {
        sequenceNumber: 1,
        id: 'sess-alpha',
        code: '#1',
        defaultTitle: 'Alpha Survey',
      },
      initialStatus: 'active',
      now,
    }),
    now + 600_000,
  );

  const s1 = createGpsSample({
    sessionId: session.id,
    segmentIndex: 0,
    latitude: 9.0765,
    longitude: 7.3986,
    timestamp: now + 10_000,
    accuracyMeters: 5,
    source: 'capacitor-watch',
  });
  const s2 = createGpsSample({
    sessionId: session.id,
    segmentIndex: 0,
    latitude: 9.0772,
    longitude: 7.3986,
    timestamp: now + 30_000,
    accuracyMeters: 5,
    source: 'capacitor-watch',
  });
  assert.ok(s1 && s2);

  const { pin: puPin } = createQuickCapturePin({
    id: 'pu-pin-1',
    note: 'Household cluster A',
    potentialUsers: 6,
    latitude: 9.0768,
    longitude: 7.3989,
    accuracyMeters: 7,
    sessionId: session.id,
    now: now + 40_000,
  });

  const net = normalizeStoredNetworkMeasurement({
    id: 'net-alpha-1',
    sessionId: session.id,
    timestamp: now + 20_000,
    isConnected: true,
    activeTransport: 'cellular',
    networkGeneration: '4G',
    operatorName: 'FieldTel',
    rsrp: -88,
    latitude: 9.07655,
    longitude: 7.39865,
  });
  assert.ok(net);

  const analytics = computeFieldAnalytics({
    sessions: [session],
    samplesBySession: { [session.id]: [s1, s2] },
    pins: [puPin],
    networkMeasurements: [net],
    nowMs: now + 700_000,
  });

  // 1. House Clusters inspection labels estimates as unverified and preserves locationName null when omitted
  const clusterHit = inspectGeographicLocation({
    latitude: 9.0768,
    longitude: 7.3989,
    activeLayerId: 'house-clusters',
    analytics,
    zoom: 16,
  });
  assert.equal(clusterHit.locationName, null);
  assert.ok(clusterHit.feature);
  assert.equal(clusterHit.feature?.layerId, 'house-clusters');
  assert.equal(clusterHit.feature?.isUnverifiedEstimate, true);
  assert.match(clusterHit.feature?.primaryMetricValue ?? '', /unverified/i);
  assert.equal(clusterHit.feature?.sessionName, 'Alpha Survey');

  // 2. Network Strength inspection matches genuine signal sample
  const netHit = inspectGeographicLocation({
    latitude: 9.07656,
    longitude: 7.39865,
    activeLayerId: 'network-strength',
    analytics,
    renderedLocationName: 'Maitama Sector',
    zoom: 16,
  });
  assert.equal(netHit.locationName, 'Maitama Sector');
  assert.equal(netHit.feature?.layerId, 'network-strength');
  assert.match(netHit.feature?.secondaryDetail ?? '', /FieldTel/);

  // 3. Routes inspection matches segment midpoint
  const routeHit = inspectGeographicLocation({
    latitude: 9.07685,
    longitude: 7.3986,
    activeLayerId: 'routes',
    analytics,
    zoom: 16,
  });
  assert.equal(routeHit.feature?.layerId, 'routes');
  assert.equal(routeHit.feature?.sessionName, 'Alpha Survey');

  // 4. Users per Neighbourhood NEVER confuses P.U. estimates with confirmed residents
  const neighbourhoodEmpty = inspectGeographicLocation({
    latitude: 9.0768,
    longitude: 7.3989,
    activeLayerId: 'users-per-neighbourhood',
    analytics,
    zoom: 16,
  });
  assert.equal(neighbourhoodEmpty.feature, null);
  assert.match(
    neighbourhoodEmpty.emptyReason ?? '',
    /No verified neighbourhood dataset/i,
  );

  // 5. Empty ground in Exploded Stack ('all') reports honest empty message
  const emptyPoint = inspectGeographicLocation({
    latitude: 9.5,
    longitude: 7.8,
    activeLayerId: 'all',
    analytics,
    zoom: 16,
  });
  assert.equal(emptyPoint.feature, null);
  assert.equal(
    emptyPoint.emptyReason,
    'No recorded field feature found at this location.',
  );
  assert.equal(emptyPoint.formattedPair, '9.500000, 7.800000');
});
