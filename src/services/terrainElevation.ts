import * as THREE from 'three';
import type { SpatialGeoBounds } from './spatialLayers';

export const TERRAIN_GRID_COLS = 48;
export const TERRAIN_GRID_ROWS = 48;
export const TERRAIN_SKIRT_DEPTH = 0.16;

const TERRARIUM_TILE_TEMPLATE =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export interface TerrainElevationGrid {
  cols: number;
  rows: number;
  bounds: SpatialGeoBounds;
  normalizedHeights: Float32Array;
  elevationsMeters: Float32Array;
  minElevMeters: number;
  maxElevMeters: number;
  reliefMeters: number;
  hasRealDem: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function lngToTileX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * Math.pow(2, zoom);
}

function latToTileY(lat: number, zoom: number): number {
  const clamped = clamp(lat, -85.0511, 85.0511);
  const rad = (clamped * Math.PI) / 180;
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    Math.pow(2, zoom)
  );
}

export function chooseDemZoomForBounds(bounds: SpatialGeoBounds): number {
  const span = Math.max(
    Math.abs(bounds.east - bounds.west),
    Math.abs(bounds.north - bounds.south),
  );
  if (span <= 0.015) return 14;
  if (span <= 0.045) return 13;
  if (span <= 0.12) return 12;
  if (span <= 0.35) return 11;
  return 10;
}

/**
 * Deterministic low-amplitude smooth contour surface used ONLY when offline / DEM tiles fail,
 * keeping 3D topographic legibility clearly flagged as `hasRealDem: false`.
 */
export function buildFallbackTerrainGrid(
  bounds: SpatialGeoBounds,
  cols = TERRAIN_GRID_COLS,
  rows = TERRAIN_GRID_ROWS,
): TerrainElevationGrid {
  const elevationsMeters = new Float32Array(cols * rows);
  const normalizedHeights = new Float32Array(cols * rows);

  // Seed phase deterministically from bounds center so it's stable across renders
  const seed =
    Math.sin((bounds.west + bounds.east) * 7.3) * 1.4 +
    Math.cos((bounds.south + bounds.north) * 5.9) * 1.1;

  let minE = Infinity;
  let maxE = -Infinity;

  for (let r = 0; r < rows; r++) {
    const v = r / Math.max(1, rows - 1);
    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1);
      const ridgeA = Math.sin(u * Math.PI * 2.1 + v * 1.7 + seed) * 14;
      const ridgeB = Math.cos(v * Math.PI * 2.4 - u * 1.3 + seed * 0.6) * 10;
      const valley = Math.exp(-Math.pow((u - 0.52) * 2.2, 2) - Math.pow((v - 0.48) * 1.6, 2)) * -18;
      const elev = 420 + ridgeA + ridgeB + valley;
      const idx = r * cols + c;
      elevationsMeters[idx] = elev;
      if (elev < minE) minE = elev;
      if (elev > maxE) maxE = elev;
    }
  }

  const span = Math.max(1, maxE - minE);
  for (let i = 0; i < elevationsMeters.length; i++) {
    normalizedHeights[i] = clamp((elevationsMeters[i] - minE) / span, 0, 1);
  }

  return {
    cols,
    rows,
    bounds,
    normalizedHeights,
    elevationsMeters,
    minElevMeters: minE,
    maxElevMeters: maxE,
    reliefMeters: span,
    hasRealDem: false,
  };
}

function loadCorsImage(url: string, signal?: AbortSignal): Promise<HTMLImageElement | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    let settled = false;

    const cleanup = () => {
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (settled) return;
      settled = true;
      img.src = '';
      cleanup();
      resolve(null);
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const timeout = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, 5500);

    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      cleanup();
      resolve(null);
    };
    img.src = url;
  });
}

interface DecodedTileData {
  x: number;
  y: number;
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/**
 * Fetches real Mapzen Terrarium elevation tiles over AWS S3 and builds a 48x48
 * georeferenced terrain elevation grid matching `bounds` 1:1.
 */
export async function fetchTerrainElevationGrid(
  bounds: SpatialGeoBounds,
  signal?: AbortSignal,
): Promise<TerrainElevationGrid> {
  if (typeof document === 'undefined') {
    return buildFallbackTerrainGrid(bounds);
  }

  let zoom = chooseDemZoomForBounds(bounds);
  let xMin = Math.floor(lngToTileX(bounds.west, zoom));
  let xMax = Math.floor(lngToTileX(bounds.east, zoom));
  let yMin = Math.floor(latToTileY(bounds.north, zoom));
  let yMax = Math.floor(latToTileY(bounds.south, zoom));

  while ((xMax - xMin + 1) * (yMax - yMin + 1) > 9 && zoom > 9) {
    zoom -= 1;
    xMin = Math.floor(lngToTileX(bounds.west, zoom));
    xMax = Math.floor(lngToTileX(bounds.east, zoom));
    yMin = Math.floor(latToTileY(bounds.north, zoom));
    yMax = Math.floor(latToTileY(bounds.south, zoom));
  }

  const maxTileIdx = Math.pow(2, zoom) - 1;
  const tileCoords: Array<{ x: number; y: number }> = [];
  for (let ty = clamp(yMin, 0, maxTileIdx); ty <= clamp(yMax, 0, maxTileIdx); ty++) {
    for (let tx = clamp(xMin, 0, maxTileIdx); tx <= clamp(xMax, 0, maxTileIdx); tx++) {
      tileCoords.push({ x: tx, y: ty });
    }
  }

  const loadedTiles = await Promise.all(
    tileCoords.map(async ({ x, y }) => {
      const url = TERRARIUM_TILE_TEMPLATE.replace('{z}', String(zoom))
        .replace('{x}', String(x))
        .replace('{y}', String(y));
      const img = await loadCorsImage(url, signal);
      if (!img || signal?.aborted) return null;
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 256;
      c.height = img.naturalHeight || 256;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      try {
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        return {
          x,
          y,
          data: imgData.data,
          width: c.width,
          height: c.height,
        } satisfies DecodedTileData;
      } catch {
        return null;
      }
    }),
  );

  const tileMap = new Map<string, DecodedTileData>();
  for (const t of loadedTiles) {
    if (t) tileMap.set(`${t.x}:${t.y}`, t);
  }

  if (tileMap.size === 0 || signal?.aborted) {
    return buildFallbackTerrainGrid(bounds);
  }

  const cols = TERRAIN_GRID_COLS;
  const rows = TERRAIN_GRID_ROWS;
  const elevationsMeters = new Float32Array(cols * rows);
  const normalizedHeights = new Float32Array(cols * rows);

  let minE = Infinity;
  let maxE = -Infinity;
  let validCount = 0;

  for (let r = 0; r < rows; r++) {
    const v = r / Math.max(1, rows - 1);
    const lat = bounds.north - v * (bounds.north - bounds.south);
    const tyFloat = latToTileY(lat, zoom);
    const ty = clamp(Math.floor(tyFloat), 0, maxTileIdx);

    for (let c = 0; c < cols; c++) {
      const u = c / Math.max(1, cols - 1);
      const lng = bounds.west + u * (bounds.east - bounds.west);
      const txFloat = lngToTileX(lng, zoom);
      const tx = clamp(Math.floor(txFloat), 0, maxTileIdx);

      const tile = tileMap.get(`${tx}:${ty}`);
      let elev = 0;
      if (tile) {
        const px = clamp(Math.floor((txFloat - tx) * tile.width), 0, tile.width - 1);
        const py = clamp(Math.floor((tyFloat - ty) * tile.height), 0, tile.height - 1);
        const off = (py * tile.width + px) * 4;
        const rr = tile.data[off];
        const gg = tile.data[off + 1];
        const bb = tile.data[off + 2];
        // Mapzen Terrarium formula: (R * 256 + G + B / 256) - 32768
        elev = rr * 256 + gg + bb / 256 - 32768;
        validCount += 1;
      }

      const idx = r * cols + c;
      elevationsMeters[idx] = elev;
      if (tile) {
        if (elev < minE) minE = elev;
        if (elev > maxE) maxE = elev;
      }
    }
  }

  if (validCount === 0 || !Number.isFinite(minE) || !Number.isFinite(maxE)) {
    return buildFallbackTerrainGrid(bounds);
  }

  const reliefMeters = Math.max(1, maxE - minE);
  for (let i = 0; i < elevationsMeters.length; i++) {
    normalizedHeights[i] = clamp((elevationsMeters[i] - minE) / reliefMeters, 0, 1);
  }

  return {
    cols,
    rows,
    bounds,
    normalizedHeights,
    elevationsMeters,
    minElevMeters: minE,
    maxElevMeters: maxE,
    reliefMeters: maxE - minE,
    hasRealDem: true,
  };
}

/**
 * Computes appropriate Three.js vertical elevation exaggeration so hills & valleys
 * look sculptural without ever colliding with neighboring exploded strata (`spacing = 1.65`).
 */
export function computeTerrainReliefAmplitude(grid: TerrainElevationGrid): number {
  if (!grid.hasRealDem) return 0.34;
  // Smooth curve: flat basins get gentle ~0.26m micro-relief, mountains rise up to 0.88 units
  const t = clamp(grid.reliefMeters / 320, 0, 1);
  return 0.26 + Math.pow(t, 0.72) * 0.62;
}

/**
 * Bilinear interpolation of normalized elevation `[0..1]` at UV `(u: W->E, v: N->S)`.
 */
export function sampleNormalizedElevation(
  grid: TerrainElevationGrid,
  u: number,
  v: number,
): number {
  const cu = clamp(u, 0, 1) * (grid.cols - 1);
  const cv = clamp(v, 0, 1) * (grid.rows - 1);

  const c0 = Math.floor(cu);
  const r0 = Math.floor(cv);
  const c1 = Math.min(grid.cols - 1, c0 + 1);
  const r1 = Math.min(grid.rows - 1, r0 + 1);

  const tx = cu - c0;
  const ty = cv - r0;

  const h00 = grid.normalizedHeights[r0 * grid.cols + c0];
  const h10 = grid.normalizedHeights[r0 * grid.cols + c1];
  const h01 = grid.normalizedHeights[r1 * grid.cols + c0];
  const h11 = grid.normalizedHeights[r1 * grid.cols + c1];

  const top = h00 + (h10 - h00) * tx;
  const bottom = h01 + (h11 - h01) * tx;
  return top + (bottom - top) * ty;
}

export function sampleWorldTerrainY(
  grid: TerrainElevationGrid,
  u: number,
  v: number,
  amplitude = computeTerrainReliefAmplitude(grid),
): number {
  return sampleNormalizedElevation(grid, u, v) * amplitude;
}

/**
 * Builds a displaced 3D PlaneGeometry (`XZ` plane, Y = terrain relief) matching UV orientation:
 * PlaneGeometry rotated `-PI/2` on X maps `v=0` at North (`-Z`), `v=1` at South (`+Z`),
 * `u=0` at West (`-X`), `u=1` at East (`+X`).
 */
export function buildDisplacedTerrainSurfaceGeometry(
  grid: TerrainElevationGrid,
  width: number,
  depth: number,
  amplitude: number,
): THREE.BufferGeometry {
  const segX = grid.cols - 1;
  const segZ = grid.rows - 1;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const u = x / width + 0.5;
    const v = z / depth + 0.5;
    pos.setY(i, sampleWorldTerrainY(grid, u, v, amplitude));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a closed geological cutaway rock/earth wall stitching all 4 edges of the displaced
 * terrain surface down to `y = -skirtDepth`, with stratified earth vertex colors.
 */
export function buildTerrainCutawaySkirtGeometry(
  grid: TerrainElevationGrid,
  width: number,
  depth: number,
  amplitude: number,
  skirtDepth = TERRAIN_SKIRT_DEPTH,
  isBaseMap = false,
): THREE.BufferGeometry {
  const cols = grid.cols;
  const rows = grid.rows;

  // Walk perimeter ring clockwise in grid coordinates: North (W->E), East (N->S), South (E->W), West (S->N)
  const perimeter: Array<{ u: number; v: number }> = [];
  for (let c = 0; c < cols; c++) {
    perimeter.push({ u: c / (cols - 1), v: 0 });
  }
  for (let r = 1; r < rows; r++) {
    perimeter.push({ u: 1, v: r / (rows - 1) });
  }
  for (let c = cols - 2; c >= 0; c--) {
    perimeter.push({ u: c / (cols - 1), v: 1 });
  }
  for (let r = rows - 2; r >= 0; r--) {
    perimeter.push({ u: 0, v: r / (rows - 1) });
  }

  const count = perimeter.length - 1;
  const positions = new Float32Array(count * 6 * 3);
  const colors = new Float32Array(count * 6 * 3);

  // Geological strata colors (soil topsoil -> warm sediment/dark slate -> basalt bottom)
  const topCol = new THREE.Color(isBaseMap ? 0x6b6049 : 0x3b4854);
  const botCol = new THREE.Color(isBaseMap ? 0x2f2920 : 0x182026);
  let ptr = 0;

  const pushVertex = (x: number, y: number, z: number, col: THREE.Color) => {
    positions[ptr] = x;
    positions[ptr + 1] = y;
    positions[ptr + 2] = z;
    colors[ptr] = col.r;
    colors[ptr + 1] = col.g;
    colors[ptr + 2] = col.b;
    ptr += 3;
  };

  for (let i = 0; i < count; i++) {
    const a = perimeter[i];
    const b = perimeter[i + 1];

    const ax = (a.u - 0.5) * width;
    const az = (a.v - 0.5) * depth;
    const ay = sampleWorldTerrainY(grid, a.u, a.v, amplitude);

    const bx = (b.u - 0.5) * width;
    const bz = (b.v - 0.5) * depth;
    const by = sampleWorldTerrainY(grid, b.u, b.v, amplitude);

    const bottomY = -skirtDepth;

    // Outward-facing triangle winding for clockwise XZ perimeter
    pushVertex(ax, ay, az, topCol);
    pushVertex(ax, bottomY, az, botCol);
    pushVertex(bx, ay, bz, topCol);

    pushVertex(bx, ay, bz, topCol);
    pushVertex(ax, bottomY, az, botCol);
    pushVertex(bx, bottomY, bz, botCol);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

interface RgbStop {
  t: number;
  r: number;
  g: number;
  b: number;
}

const NATURAL_HYPSOMETRIC_STOPS: readonly RgbStop[] = [
  { t: 0.0, r: 42, g: 76, b: 48 },   // Lush riparian valley green
  { t: 0.25, r: 74, g: 112, b: 63 }, // Woodland green
  { t: 0.52, r: 126, g: 152, b: 84 }, // Savanna upland olive
  { t: 0.78, r: 174, g: 162, b: 108 }, // Warm highland ochre
  { t: 1.0, r: 204, g: 186, b: 138 }, // Sunlit rocky ridge
];

const DARK_SLATE_TOPO_STOPS: readonly RgbStop[] = [
  { t: 0.0, r: 20, g: 28, b: 35 },  // Deep basin slate
  { t: 0.35, r: 28, g: 39, b: 48 }, // Mid valley basalt
  { t: 0.72, r: 39, g: 53, b: 64 }, // Upland granite
  { t: 1.0, r: 53, g: 71, b: 84 },  // Ridge crest blue-slate
];

function sampleRgbStops(stops: readonly RgbStop[], t: number): [number, number, number] {
  const ct = clamp(t, 0, 1);
  for (let i = 1; i < stops.length; i++) {
    const prev = stops[i - 1];
    const next = stops[i];
    if (ct <= next.t) {
      const f = (ct - prev.t) / Math.max(1e-6, next.t - prev.t);
      return [
        prev.r + (next.r - prev.r) * f,
        prev.g + (next.g - prev.g) * f,
        prev.b + (next.b - prev.b) * f,
      ];
    }
  }
  const last = stops[stops.length - 1];
  return [last.r, last.g, last.b];
}

/**
 * Generates an offscreen topographic shaded-relief & contour ImageData/Canvas from `TerrainElevationGrid`.
 * Cached once per terrain grid + visual tone so panning/repainting overlays stays instant.
 */
export function buildTopographicTerrainCanvas(
  grid: TerrainElevationGrid,
  tone: 'base-map' | 'overlay-dark',
  snapshot: HTMLCanvasElement | null,
  resolution = 512,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = resolution;
  canvas.height = resolution;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const imgData = ctx.createImageData(resolution, resolution);
  const data = imgData.data;
  const stops = tone === 'base-map' ? NATURAL_HYPSOMETRIC_STOPS : DARK_SLATE_TOPO_STOPS;
  const contourBands = 12;
  const eps = 1 / (grid.cols - 1);

  for (let py = 0; py < resolution; py++) {
    const v = py / Math.max(1, resolution - 1);
    for (let px = 0; px < resolution; px++) {
      const u = px / Math.max(1, resolution - 1);
      const h = sampleNormalizedElevation(grid, u, v);
      const hx0 = sampleNormalizedElevation(grid, u - eps, v);
      const hx1 = sampleNormalizedElevation(grid, u + eps, v);
      const hy0 = sampleNormalizedElevation(grid, u, v - eps);
      const hy1 = sampleNormalizedElevation(grid, u, v + eps);

      // Finite difference slope + NW sun azimuth hillshade
      const dx = (hx1 - hx0) * 3.4;
      const dy = (hy1 - hy0) * 3.4;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const shade = clamp((nx * -0.58 + ny * -0.54 + nz * 0.61) * invLen, 0.25, 1.28);

      // Subtle topographic contour iso-lines
      const contourPos = h * contourBands;
      const contourFrac = Math.abs(contourPos - Math.round(contourPos));
      const contourDarken = contourFrac < 0.055 ? 0.84 : 1.0;

      const [br, bg, bb] = sampleRgbStops(stops, h);
      const factor = shade * contourDarken;

      const off = (py * resolution + px) * 4;
      data[off] = clamp(Math.round(br * factor), 0, 255);
      data[off + 1] = clamp(Math.round(bg * factor), 0, 255);
      data[off + 2] = clamp(Math.round(bb * factor), 0, 255);
      data[off + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  // Blend MapLibre vector roads/waterways/labels cleanly onto the topographic terrain
  if (snapshot && snapshot.width > 0 && snapshot.height > 0) {
    try {
      ctx.save();
      if (tone === 'base-map') {
        // Multiply blends rich map lines/water/hillshade naturally onto hypsometric greens & ochres
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = 0.72;
        ctx.drawImage(snapshot, 0, 0, resolution, resolution);
        // Subtle crisp road/label lift
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.28;
        ctx.drawImage(snapshot, 0, 0, resolution, resolution);
      } else {
        // For overlay layers: multiply map features onto dark mineral slate so terrain valleys & roads stay unmistakable without brightening to white
        ctx.globalCompositeOperation = 'multiply';
        ctx.globalAlpha = 0.65;
        ctx.drawImage(snapshot, 0, 0, resolution, resolution);
      }
      ctx.restore();
    } catch {
      // Preserve pure DEM shaded relief safely
    }
  }

  return canvas;
}
