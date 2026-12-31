import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildDisplacedTerrainSurfaceGeometry,
  buildFallbackTerrainGrid,
  buildTerrainCutawaySkirtGeometry,
  computeTerrainReliefAmplitude,
  sampleNormalizedElevation,
  sampleWorldTerrainY,
  TERRAIN_SKIRT_DEPTH,
} from '../src/services/terrainElevation';

const SAMPLE_BOUNDS = {
  west: 7.39,
  east: 7.41,
  south: 9.07,
  north: 9.09,
};

test('buildFallbackTerrainGrid generates deterministic finite relief heights flagged as non-DEM', () => {
  const gridA = buildFallbackTerrainGrid(SAMPLE_BOUNDS, 24, 24);
  const gridB = buildFallbackTerrainGrid(SAMPLE_BOUNDS, 24, 24);

  assert.equal(gridA.hasRealDem, false);
  assert.equal(gridA.cols, 24);
  assert.equal(gridA.rows, 24);
  assert.ok(gridA.reliefMeters > 0);
  assert.ok(Number.isFinite(gridA.minElevMeters) && Number.isFinite(gridA.maxElevMeters));

  for (let i = 0; i < gridA.normalizedHeights.length; i++) {
    const h = gridA.normalizedHeights[i];
    assert.ok(Number.isFinite(h) && h >= 0 && h <= 1);
    assert.equal(h, gridB.normalizedHeights[i]);
  }
});

test('computeTerrainReliefAmplitude scales safely for DEM vs fallback grids', () => {
  const fallback = buildFallbackTerrainGrid(SAMPLE_BOUNDS, 16, 16);
  const fallbackAmp = computeTerrainReliefAmplitude(fallback);
  assert.ok(fallbackAmp > 0.2 && fallbackAmp < 0.5);

  const flatDem = { ...fallback, hasRealDem: true, reliefMeters: 12 };
  const mountainDem = { ...fallback, hasRealDem: true, reliefMeters: 420 };
  const flatAmp = computeTerrainReliefAmplitude(flatDem);
  const mtnAmp = computeTerrainReliefAmplitude(mountainDem);

  assert.ok(mtnAmp > flatAmp);
  assert.ok(mtnAmp <= 0.9, 'Relief must never collide with neighboring strata');
});

test('sampleNormalizedElevation and buildDisplacedTerrainSurfaceGeometry match seams with zero NaNs', () => {
  const grid = buildFallbackTerrainGrid(SAMPLE_BOUNDS, 16, 16);
  const amp = computeTerrainReliefAmplitude(grid);

  const hCenter = sampleNormalizedElevation(grid, 0.5, 0.5);
  assert.ok(Number.isFinite(hCenter) && hCenter >= 0 && hCenter <= 1);
  assert.equal(
    sampleWorldTerrainY(grid, 0.5, 0.5, amp),
    hCenter * amp,
  );

  const surf = buildDisplacedTerrainSurfaceGeometry(grid, 10, 8, amp);
  const pos = surf.attributes.position;
  assert.equal(pos.count, 16 * 16);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)));
    assert.ok(Number.isFinite(pos.getY(i)));
    assert.ok(Number.isFinite(pos.getZ(i)));
  }

  const skirt = buildTerrainCutawaySkirtGeometry(
    grid,
    10,
    8,
    amp,
    TERRAIN_SKIRT_DEPTH,
    true,
  );
  const sPos = skirt.attributes.position;
  const sCol = skirt.attributes.color;
  assert.ok(sPos.count > 0);
  assert.equal(sPos.count, sCol.count);

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i);
    const y = sPos.getY(i);
    const z = sPos.getZ(i);
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  assert.ok(Math.abs(minY - -TERRAIN_SKIRT_DEPTH) < 1e-5);
  assert.ok(maxY > 0);

  // NW corner top vertex in skirt matches NW surface corner height exactly
  const expectedNwY = sampleWorldTerrainY(grid, 0, 0, amp);
  assert.ok(Math.abs(sPos.getY(0) - expectedNwY) < 1e-5);

  surf.dispose();
  skirt.dispose();
});
