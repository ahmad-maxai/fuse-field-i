import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  type ExplodedLayerId,
} from '../../data/mapVisualConfig';
import {
  aggregateNetworkStrengthPins,
  buildFlat2dChevronVertices,
  buildFlat2dRouteRibbonData,
  buildPuDistributionCylinders,
  computeDefaultOrbitCameraConfig,
  computeExpandedLayerCameraConfig,
  computePlaneDepthFromBounds,
  computeStackLayerY,
  EXPLODED_3D_LAYER_COUNT,
  EXPLODED_3D_LAYER_SPACING,
  EXPLODED_3D_WORLD_WIDTH,
  geoToWorldXZ,
  worldXZToGeo,
  type OrbitCameraPreset,
} from '../../services/exploded3dScene';
import type { FieldPinRecord } from '../../services/fieldPins';
import type { SessionRouteGeoJson } from '../../services/gpsRecording';
import type {
  HouseClusterAggregationResult,
  HouseClusterGeoJson,
} from '../../services/houseClusters';
import type { NetworkStrengthGeoJson } from '../../services/networkMonitoring';
import type { SpatialGeoBounds } from '../../services/spatialLayers';
import {
  buildDisplacedTerrainSurfaceGeometry,
  buildFallbackTerrainGrid,
  buildTerrainCutawaySkirtGeometry,
  buildTopographicTerrainCanvas,
  computeTerrainReliefAmplitude,
  fetchTerrainElevationGrid,
  sampleWorldTerrainY,
  TERRAIN_SKIRT_DEPTH,
  type TerrainElevationGrid,
} from '../../services/terrainElevation';

export interface Exploded3DViewportProps {
  bounds: SpatialGeoBounds;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  selectedLayerId: ExplodedLayerId | null;
  expandedLayerId?: ExplodedLayerId | null;
  routesGeoJson: SessionRouteGeoJson;
  networkGeoJson: NetworkStrengthGeoJson;
  houseClustersGeoJson: HouseClusterGeoJson;
  houseClustersResult: HouseClusterAggregationResult;
  filteredPins: readonly FieldPinRecord[];
  baseMapSnapshot: HTMLCanvasElement | null;
  baseMapSnapshotNonce: number;
  inspectionCoords: { latitude: number; longitude: number } | null;
  resetOrientationNonce: number;
  routeSegmentCount: number;
  houseClusterCount: number;
  onSelectLayer: (layerId: ExplodedLayerId) => void;
  onExpandLayer: (layerId: ExplodedLayerId) => void;
  onLongPressCoords: (coords: {
    latitude: number;
    longitude: number;
    layerId?: ExplodedLayerId;
  }) => void;
}

interface ProjectedEdgeCallout {
  layerId: ExplodedLayerId;
  order: number;
  label: string;
  sublabel: string;
  x: number;
  y: number;
  alignRightEdge: boolean;
}

const LONG_PRESS_DURATION_MS = 450;
const POINTER_DRIFT_TOLERANCE_PX = 8;
const TEXTURE_RESOLUTION = 512;

const LAYER_ACCENT_HEX: Record<ExplodedLayerId, number> = {
  'base-map': 0x739463,
  'users-per-neighbourhood': 0x38bdf8,
  routes: 0xffffff,
  'network-strength': 0x3b82f6,
  'house-clusters': 0xf97316,
};

const LAYER_DOT_CSS: Record<ExplodedLayerId, string> = {
  'base-map': '#739463',
  'users-per-neighbourhood': '#38BDF8',
  routes: '#FFFFFF',
  'network-strength': '#3B82F6',
  'house-clusters': '#F97316',
};

const STAGE_BG_HEX = 0x161a20;

// Pre-allocated math temporaries to keep interaction & raycast loops GC-free
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3Up = new THREE.Vector3(0, 1, 0);
const _tangent = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _rayHit = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function disposeMaterial(material: THREE.Material) {
  const mat = material as THREE.MeshStandardMaterial;
  if (mat.map) mat.map.dispose();
  if (mat.alphaMap) mat.alphaMap.dispose();
  if (mat.emissiveMap) mat.emissiveMap.dispose();
  material.dispose();
}

function disposeObjectTree(
  root: THREE.Object3D,
  disposedGeos: Set<THREE.BufferGeometry> = new Set(),
  disposedMats: Set<THREE.Material> = new Set(),
) {
  while (root.children.length > 0) {
    const child = root.children[0];
    root.remove(child);
    disposeObjectTree(child, disposedGeos, disposedMats);
  }
  const obj = root as THREE.Mesh;
  if (obj.geometry && !disposedGeos.has(obj.geometry)) {
    disposedGeos.add(obj.geometry);
    obj.geometry.dispose();
  }
  if (obj.material) {
    if (Array.isArray(obj.material)) {
      obj.material.forEach((m) => {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          disposeMaterial(m);
        }
      });
    } else if (!disposedMats.has(obj.material)) {
      disposedMats.add(obj.material);
      disposeMaterial(obj.material);
    }
  }
}

function buildPerimeterRimGeometry(
  grid: TerrainElevationGrid,
  width: number,
  depth: number,
  amplitude: number,
  yOffset = 0.008,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const cols = grid.cols;
  const rows = grid.rows;
  for (let c = 0; c < cols; c++) {
    const u = c / (cols - 1);
    pts.push(
      new THREE.Vector3(
        (u - 0.5) * width,
        sampleWorldTerrainY(grid, u, 0, amplitude) + yOffset,
        -depth * 0.5,
      ),
    );
  }
  for (let r = 1; r < rows; r++) {
    const v = r / (rows - 1);
    pts.push(
      new THREE.Vector3(
        width * 0.5,
        sampleWorldTerrainY(grid, 1, v, amplitude) + yOffset,
        (v - 0.5) * depth,
      ),
    );
  }
  for (let c = cols - 2; c >= 0; c--) {
    const u = c / (cols - 1);
    pts.push(
      new THREE.Vector3(
        (u - 0.5) * width,
        sampleWorldTerrainY(grid, u, 1, amplitude) + yOffset,
        depth * 0.5,
      ),
    );
  }
  for (let r = rows - 2; r >= 0; r--) {
    const v = r / (rows - 1);
    pts.push(
      new THREE.Vector3(
        -width * 0.5,
        sampleWorldTerrainY(grid, 0, v, amplitude) + yOffset,
        (v - 0.5) * depth,
      ),
    );
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

function blitCachedTerrain(
  targetCanvas: HTMLCanvasElement,
  topoSource: HTMLCanvasElement,
  borderStroke: string,
) {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return null;
  const size = targetCanvas.width;
  ctx.clearRect(0, 0, size, size);
  ctx.drawImage(topoSource, 0, 0, size, size);

  ctx.save();
  ctx.strokeStyle = borderStroke;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.restore();
  return ctx;
}

function drawSubtleNoticeTag(
  ctx: CanvasRenderingContext2D,
  size: number,
  text: string,
) {
  ctx.save();
  ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 12;
  const boxW = Math.min(size - 32, metrics.width + padX * 2);
  const boxH = 26;
  const x = 14;
  const y = size - boxH - 14;

  ctx.fillStyle = 'rgba(15, 23, 32, 0.82)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.2)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + boxH / 2 + 0.5, boxW - padX * 2);
  ctx.restore();
}

function paintBaseMapLayer(
  canvas: HTMLCanvasElement,
  baseTopoCanvas: HTMLCanvasElement,
) {
  blitCachedTerrain(canvas, baseTopoCanvas, 'rgba(154, 179, 127, 0.35)');
}

function paintPuDistributionOverlayTexture(
  canvas: HTMLCanvasElement,
  darkTopoCanvas: HTMLCanvasElement,
  houseClustersResult: HouseClusterAggregationResult,
  pins: readonly FieldPinRecord[],
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
) {
  const ctx = blitCachedTerrain(
    canvas,
    darkTopoCanvas,
    'rgba(56, 189, 248, 0.32)',
  );
  if (!ctx) return;
  const size = canvas.width;
  const cylinders = buildPuDistributionCylinders(houseClustersResult, pins);

  if (cylinders.length === 0) {
    drawSubtleNoticeTag(ctx, size, 'No P.U. observations · No boundaries loaded');
    return;
  }

  for (const cyl of cylinders) {
    const xz = geoToWorldXZ(
      cyl.longitude,
      cyl.latitude,
      bounds,
      planeWidth,
      planeDepth,
    );
    const px = xz.u * size;
    const py = xz.v * size;
    const r = Math.max(12, cyl.radiusWorld * 92);
    const grad = ctx.createRadialGradient(px, py, 2, px, py, r * 1.9);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.55)');
    grad.addColorStop(0.55, 'rgba(14, 165, 233, 0.22)');
    grad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

function paintRoutesOverlayTexture(
  canvas: HTMLCanvasElement,
  darkTopoCanvas: HTMLCanvasElement,
  routesGeoJson: SessionRouteGeoJson,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
) {
  const ctx = blitCachedTerrain(
    canvas,
    darkTopoCanvas,
    'rgba(255, 255, 255, 0.26)',
  );
  if (!ctx) return;
  const size = canvas.width;

  if (routesGeoJson.features.length === 0) {
    drawSubtleNoticeTag(ctx, size, 'No recorded GPS routes');
    return;
  }

  // Soft white shadow ground track under 3D white draped tubes for crisp surface coupling
  for (const feature of routesGeoJson.features) {
    if (feature.geometry.type !== 'LineString') continue;
    const coords = feature.geometry.coordinates;
    if (coords.length < 2) continue;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    coords.forEach(([lng, lat], idx) => {
      const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
      const px = xz.u * size;
      const py = xz.v * size;
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    if (feature.properties.interrupted) {
      ctx.setLineDash([8, 7]);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.42)';
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
    }
    ctx.lineWidth = feature.properties.isFocused ? 8 : 6;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

function paintNetworkOverlayTexture(
  canvas: HTMLCanvasElement,
  darkTopoCanvas: HTMLCanvasElement,
  networkGeoJson: NetworkStrengthGeoJson,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
) {
  const ctx = blitCachedTerrain(
    canvas,
    darkTopoCanvas,
    'rgba(59, 130, 246, 0.34)',
  );
  if (!ctx) return;
  const size = canvas.width;

  if (networkGeoJson.features.length === 0) {
    drawSubtleNoticeTag(ctx, size, 'No located network measurements');
    return;
  }

  // Pass 1: Subtle localized blue signal halos strictly at measured points
  for (const feature of networkGeoJson.features) {
    const tier = feature.properties.signalTier;
    if (tier === 'unmeasured') continue;
    const [lng, lat] = feature.geometry.coordinates;
    const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
    const px = xz.u * size;
    const py = xz.v * size;

    const rgb =
      tier === 'strong'
        ? '96, 165, 250'
        : tier === 'moderate'
          ? '59, 130, 246'
          : tier === 'weak'
            ? '37, 99, 235'
            : '30, 58, 138';

    const grad = ctx.createRadialGradient(px, py, 1, px, py, 16);
    grad.addColorStop(0, `rgba(${rgb}, 0.55)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, 16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pass 2: Individual dotted observations preserved on the terrain surface
  for (const feature of networkGeoJson.features) {
    const [lng, lat] = feature.geometry.coordinates;
    const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
    const px = xz.u * size;
    const py = xz.v * size;
    const tier = feature.properties.signalTier;

    ctx.save();
    if (tier === 'unmeasured') {
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else {
      const fill =
        tier === 'strong'
          ? '#60A5FA'
          : tier === 'moderate'
            ? '#3B82F6'
            : tier === 'weak'
              ? '#2563EB'
              : '#1E3A8A';
      ctx.beginPath();
      ctx.arc(px, py, 4.0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Multi-band thermal density ramp (`cyan/teal -> green -> amber -> coral-red`)
 * keeping terrain hills/contours visible beneath, strictly localized to actual observations.
 */
function thermalColorAtDensity(d: number): [number, number, number, number] {
  if (d <= 0.04) return [0, 0, 0, 0];
  if (d < 0.25) {
    const t = (d - 0.04) / 0.21;
    // Cyan/teal edge
    return [20 + t * 22, 184 - t * 6, 166 - t * 40, Math.round(65 + t * 75)];
  }
  if (d < 0.52) {
    const t = (d - 0.25) / 0.27;
    // Teal -> green-lime
    return [42 + t * 90, 178 + t * 24, 126 - t * 68, Math.round(140 + t * 45)];
  }
  if (d < 0.78) {
    const t = (d - 0.52) / 0.26;
    // Green -> warm amber
    return [132 + t * 116, 202 - t * 44, 58 - t * 34, Math.round(185 + t * 28)];
  }
  const t = Math.min(1, (d - 0.78) / 0.22);
  // Amber -> coral-red core
  return [248 - t * 9, 158 - t * 90, 24 + t * 44, Math.round(213 + t * 25)];
}

function paintHouseClustersThermalOverlay(
  canvas: HTMLCanvasElement,
  darkTopoCanvas: HTMLCanvasElement,
  houseClustersResult: HouseClusterAggregationResult,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
) {
  const ctx = blitCachedTerrain(
    canvas,
    darkTopoCanvas,
    'rgba(249, 115, 22, 0.34)',
  );
  if (!ctx) return;
  const size = canvas.width;

  const sources: Array<{
    u: number;
    v: number;
    weight: number;
    radiusPx: number;
  }> = [];

  for (const cluster of houseClustersResult.clusters) {
    const xz = geoToWorldXZ(
      cluster.centroidLongitude,
      cluster.centroidLatitude,
      bounds,
      planeWidth,
      planeDepth,
    );
    sources.push({
      u: xz.u,
      v: xz.v,
      weight: Math.max(1, cluster.estimatedPuTotal || cluster.puObservationCount),
      radiusPx: Math.min(68, 34 + Math.sqrt(cluster.puObservationCount) * 10),
    });
  }
  for (const obs of houseClustersResult.ungroupedObservations) {
    const xz = geoToWorldXZ(
      obs.longitude,
      obs.latitude,
      bounds,
      planeWidth,
      planeDepth,
    );
    sources.push({
      u: xz.u,
      v: xz.v,
      weight: Math.max(1, obs.estimatedCount * 0.8),
      radiusPx: 26,
    });
  }

  if (sources.length === 0) {
    drawSubtleNoticeTag(ctx, size, 'No P.U. observations for thermal clusters');
    return;
  }

  // Render localized intensity buffer at half resolution for fast crisp multi-band contours
  const heatRes = 256;
  const field = new Float32Array(heatRes * heatRes);
  const scaleFactor = heatRes / size;
  let maxVal = 0.001;

  for (const s of sources) {
    const cx = s.u * heatRes;
    const cy = s.v * heatRes;
    const rad = Math.max(6, s.radiusPx * scaleFactor);
    const invTwoSigmaSq = 1 / (2 * Math.pow(rad * 0.42, 2));
    const minX = Math.max(0, Math.floor(cx - rad));
    const maxX = Math.min(heatRes - 1, Math.ceil(cx + rad));
    const minY = Math.max(0, Math.floor(cy - rad));
    const maxY = Math.min(heatRes - 1, Math.ceil(cy + rad));

    for (let py = minY; py <= maxY; py++) {
      const dy = py - cy;
      for (let px = minX; px <= maxX; px++) {
        const dx = px - cx;
        const dSq = dx * dx + dy * dy;
        if (dSq > rad * rad) continue;
        const contrib = s.weight * Math.exp(-dSq * invTwoSigmaSq);
        const idx = py * heatRes + px;
        const next = field[idx] + contrib;
        field[idx] = next;
        if (next > maxVal) maxVal = next;
      }
    }
  }

  const heatCanvas = document.createElement('canvas');
  heatCanvas.width = heatRes;
  heatCanvas.height = heatRes;
  const hctx = heatCanvas.getContext('2d');
  if (hctx) {
    const imgData = hctx.createImageData(heatRes, heatRes);
    const pxData = imgData.data;
    for (let i = 0; i < field.length; i++) {
      const norm = Math.min(1, Math.pow(field[i] / maxVal, 0.72));
      const [r, g, b, a] = thermalColorAtDensity(norm);
      const off = i * 4;
      pxData[off] = r;
      pxData[off + 1] = g;
      pxData[off + 2] = b;
      pxData[off + 3] = a;
    }
    hctx.putImageData(imgData, 0, 0);

    // Blend over dark-slate terrain keeping underlying relief contours legible
    ctx.save();
    ctx.globalAlpha = 0.82;
    ctx.drawImage(heatCanvas, 0, 0, size, size);
    ctx.restore();
  }

  // Subtle crisp cluster centroid rings & counts
  for (const cluster of houseClustersResult.clusters) {
    const xz = geoToWorldXZ(
      cluster.centroidLongitude,
      cluster.centroidLatitude,
      bounds,
      planeWidth,
      planeDepth,
    );
    const px = xz.u * size;
    const py = xz.v * size;
    const isCluster = cluster.kind === 'observation-cluster';

    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, isCluster ? 9 : 6, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = isCluster ? 2 : 1.5;
    ctx.stroke();

    if (isCluster) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(cluster.puObservationCount), px, py + 0.5);
    }
    ctx.restore();
  }
}

export function Exploded3DViewport({
  bounds,
  layerVisibility,
  selectedLayerId,
  expandedLayerId = null,
  routesGeoJson,
  networkGeoJson,
  houseClustersGeoJson,
  houseClustersResult,
  filteredPins,
  baseMapSnapshot,
  baseMapSnapshotNonce,
  inspectionCoords,
  resetOrientationNonce,
  routeSegmentCount,
  houseClusterCount,
  onSelectLayer,
  onExpandLayer,
  onLongPressCoords,
}: Exploded3DViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const calloutElRefs = useRef<Record<ExplodedLayerId, HTMLButtonElement | null>>({
    'base-map': null,
    'users-per-neighbourhood': null,
    routes: null,
    'network-strength': null,
    'house-clusters': null,
  });
  const [demReadyFlag, setDemReadyFlag] = useState(false);

  const boundsSig = useMemo(
    () =>
      `${bounds.west.toFixed(5)},${bounds.south.toFixed(5)},${bounds.east.toFixed(5)},${bounds.north.toFixed(5)}`,
    [bounds.west, bounds.south, bounds.east, bounds.north],
  );

  const planeDepth = useMemo(
    () => computePlaneDepthFromBounds(bounds, EXPLODED_3D_WORLD_WIDTH),
    [bounds],
  );

  // Refs bridging React props into imperative Three.js scene cleanly without tearing down renderer
  const boundsRef = useRef(bounds);
  const planeDepthRef = useRef(planeDepth);
  const layerVisibilityRef = useRef(layerVisibility);
  const selectedLayerIdRef = useRef(selectedLayerId);
  const expandedLayerIdRef = useRef<ExplodedLayerId | null>(expandedLayerId);
  const prevExpandedLayerIdRef = useRef<ExplodedLayerId | null>(expandedLayerId);
  const savedStackCameraRef = useRef<OrbitCameraPreset | null>(null);
  const routesGeoJsonRef = useRef(routesGeoJson);
  const networkGeoJsonRef = useRef(networkGeoJson);
  const houseClustersGeoJsonRef = useRef(houseClustersGeoJson);
  const houseClustersResultRef = useRef(houseClustersResult);
  const filteredPinsRef = useRef(filteredPins);
  const baseMapSnapshotRef = useRef(baseMapSnapshot);
  const inspectionCoordsRef = useRef(inspectionCoords);
  const onSelectLayerRef = useRef(onSelectLayer);
  const onExpandLayerRef = useRef(onExpandLayer);
  const onLongPressCoordsRef = useRef(onLongPressCoords);
  const routeSegmentCountRef = useRef(routeSegmentCount);
  const houseClusterCountRef = useRef(houseClusterCount);

  boundsRef.current = bounds;
  planeDepthRef.current = planeDepth;
  layerVisibilityRef.current = layerVisibility;
  selectedLayerIdRef.current = selectedLayerId;
  expandedLayerIdRef.current = expandedLayerId;
  routesGeoJsonRef.current = routesGeoJson;
  networkGeoJsonRef.current = networkGeoJson;
  houseClustersGeoJsonRef.current = houseClustersGeoJson;
  houseClustersResultRef.current = houseClustersResult;
  filteredPinsRef.current = filteredPins;
  baseMapSnapshotRef.current = baseMapSnapshot;
  inspectionCoordsRef.current = inspectionCoords;
  onSelectLayerRef.current = onSelectLayer;
  onExpandLayerRef.current = onExpandLayer;
  onLongPressCoordsRef.current = onLongPressCoords;
  routeSegmentCountRef.current = routeSegmentCount;
  houseClusterCountRef.current = houseClusterCount;

  const terrainGridRef = useRef<TerrainElevationGrid>(
    buildFallbackTerrainGrid(bounds),
  );
  const topoCacheRef = useRef<{
    baseCanvas: HTMLCanvasElement;
    darkCanvas: HTMLCanvasElement;
  } | null>(null);

  const sceneHandlesRef = useRef<{
    requestRender: () => void;
    rebuildGeometryAndData: () => void;
    repaintAllSurfaces: () => void;
    updateInspectionPin: () => void;
    triggerResetCamera: () => void;
    animateToCameraPreset: (preset: OrbitCameraPreset) => void;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    pickMeshes: THREE.Mesh[];
    layerY: Record<ExplodedLayerId, number>;
    getViewportSize: () => { width: number; height: number };
  } | null>(null);

  const activePointersRef = useRef<Set<number>>(new Set());
  const longPressTimerRef = useRef<number | null>(null);
  const pointerDownRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    timestamp: number;
    moved: boolean;
  } | null>(null);

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  // Initialize Three.js WebGL scene once on mount
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(320, mount.clientWidth || window.innerWidth);
    const height = Math.max(480, mount.clientHeight || window.innerHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(STAGE_BG_HEX, 1);

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(STAGE_BG_HEX);
    scene.fog = new THREE.FogExp2(STAGE_BG_HEX, 0.0085);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    const initialPreset = computeDefaultOrbitCameraConfig(
      width,
      height,
      EXPLODED_3D_WORLD_WIDTH,
      planeDepthRef.current,
    );
    const camera = new THREE.PerspectiveCamera(
      initialPreset.fov,
      width / height,
      0.2,
      160,
    );
    camera.position.set(...initialPreset.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialPreset.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    controls.screenSpacePanning = false;
    controls.minPolarAngle = 0.14;
    controls.maxPolarAngle = Math.PI * 0.47;
    controls.minDistance = 4.5;
    controls.maxDistance = 38;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xdce7f5, 0x1a1f26, 1.08);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.65);
    keyLight.position.set(11, 20, 12);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -10;
    keyLight.shadow.camera.right = 10;
    keyLight.shadow.camera.top = 10;
    keyLight.shadow.camera.bottom = -10;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9fc5f0, 0.62);
    rimLight.position.set(-12, 10, -11);
    scene.add(rimLight);

    const stackGroup = new THREE.Group();
    scene.add(stackGroup);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const layerGroups: Record<ExplodedLayerId, THREE.Group> = {
      'base-map': new THREE.Group(),
      'users-per-neighbourhood': new THREE.Group(),
      routes: new THREE.Group(),
      'network-strength': new THREE.Group(),
      'house-clusters': new THREE.Group(),
    };
    const layerTopCanvases: Record<ExplodedLayerId, HTMLCanvasElement> = {
      'base-map': document.createElement('canvas'),
      'users-per-neighbourhood': document.createElement('canvas'),
      routes: document.createElement('canvas'),
      'network-strength': document.createElement('canvas'),
      'house-clusters': document.createElement('canvas'),
    };
    const layerTopTextures: Record<ExplodedLayerId, THREE.CanvasTexture> =
      {} as Record<ExplodedLayerId, THREE.CanvasTexture>;
    const layerTopMats: Record<ExplodedLayerId, THREE.MeshStandardMaterial> =
      {} as Record<ExplodedLayerId, THREE.MeshStandardMaterial>;
    const layerSkirtMats: Record<ExplodedLayerId, THREE.MeshStandardMaterial> =
      {} as Record<ExplodedLayerId, THREE.MeshStandardMaterial>;
    const layerRimMats: Record<ExplodedLayerId, THREE.LineBasicMaterial> =
      {} as Record<ExplodedLayerId, THREE.LineBasicMaterial>;
    const layerY: Record<ExplodedLayerId, number> = {
      'base-map': 0,
      'users-per-neighbourhood': EXPLODED_3D_LAYER_SPACING,
      routes: EXPLODED_3D_LAYER_SPACING * 2,
      'network-strength': EXPLODED_3D_LAYER_SPACING * 3,
      'house-clusters': EXPLODED_3D_LAYER_SPACING * 4,
    };

    const pickMeshes: THREE.Mesh[] = [];
    const terrainMeshesGroup = new Map<ExplodedLayerId, THREE.Group>();
    const overlayDataGroup = new Map<ExplodedLayerId, THREE.Group>();
    const guidePostsGroup = new THREE.Group();
    stackGroup.add(guidePostsGroup);

    const inspectionGroup = new THREE.Group();
    inspectionGroup.visible = false;
    stackGroup.add(inspectionGroup);

    // Subtle soft shadow under Layer 01 geological cutaway block
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sctx = shadowCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(128, 128, 14, 128, 128, 124);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.64)');
      grad.addColorStop(0.68, 'rgba(0, 0, 0, 0.25)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 256, 256);
    }
    const groundShadowTex = new THREE.CanvasTexture(shadowCanvas);
    groundShadowTex.colorSpace = THREE.SRGBColorSpace;
    const groundShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(14.5, 14.5),
      new THREE.MeshBasicMaterial({
        map: groundShadowTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    groundShadowMesh.rotation.x = -Math.PI / 2;
    groundShadowMesh.position.y = -TERRAIN_SKIRT_DEPTH - 0.14;
    stackGroup.add(groundShadowMesh);

    APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def, idx) => {
      const canvas = layerTopCanvases[def.id];
      canvas.width = TEXTURE_RESOLUTION;
      canvas.height = TEXTURE_RESOLUTION;

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      layerTopTextures[def.id] = tex;

      const grp = layerGroups[def.id];
      grp.position.y = idx * EXPLODED_3D_LAYER_SPACING;
      stackGroup.add(grp);

      const terrainGrp = new THREE.Group();
      terrainMeshesGroup.set(def.id, terrainGrp);
      grp.add(terrainGrp);

      const dataGrp = new THREE.Group();
      overlayDataGroup.set(def.id, dataGrp);
      grp.add(dataGrp);

      layerSkirtMats[def.id] = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.04,
      });

      layerTopMats[def.id] = new THREE.MeshStandardMaterial({
        map: tex,
        color: 0xffffff,
        roughness: def.id === 'base-map' ? 0.92 : 0.86,
        metalness: 0.02,
      });

      layerRimMats[def.id] = new THREE.LineBasicMaterial({
        color: LAYER_ACCENT_HEX[def.id],
        transparent: true,
        opacity: def.id === 'routes' ? 0.36 : 0.45,
      });
    });

    function rebuildTopoCache() {
      const grid = terrainGridRef.current;
      const snap = baseMapSnapshotRef.current;
      topoCacheRef.current = {
        baseCanvas: buildTopographicTerrainCanvas(
          grid,
          'base-map',
          snap,
          TEXTURE_RESOLUTION,
        ),
        darkCanvas: buildTopographicTerrainCanvas(
          grid,
          'overlay-dark',
          snap,
          TEXTURE_RESOLUTION,
        ),
      };
    }

    function repaintAllSurfaces() {
      rebuildTopoCache();
      const cache = topoCacheRef.current;
      if (!cache) return;
      const b = boundsRef.current;
      const w = EXPLODED_3D_WORLD_WIDTH;
      const d = planeDepthRef.current;

      paintBaseMapLayer(layerTopCanvases['base-map'], cache.baseCanvas);
      layerTopTextures['base-map'].needsUpdate = true;

      paintPuDistributionOverlayTexture(
        layerTopCanvases['users-per-neighbourhood'],
        cache.darkCanvas,
        houseClustersResultRef.current,
        filteredPinsRef.current,
        b,
        w,
        d,
      );
      layerTopTextures['users-per-neighbourhood'].needsUpdate = true;

      paintRoutesOverlayTexture(
        layerTopCanvases.routes,
        cache.darkCanvas,
        routesGeoJsonRef.current,
        b,
        w,
        d,
      );
      layerTopTextures.routes.needsUpdate = true;

      paintNetworkOverlayTexture(
        layerTopCanvases['network-strength'],
        cache.darkCanvas,
        networkGeoJsonRef.current,
        b,
        w,
        d,
      );
      layerTopTextures['network-strength'].needsUpdate = true;

      paintHouseClustersThermalOverlay(
        layerTopCanvases['house-clusters'],
        cache.darkCanvas,
        houseClustersResultRef.current,
        b,
        w,
        d,
      );
      layerTopTextures['house-clusters'].needsUpdate = true;

      requestRender();
    }

    function buildLayer02PuCylinders(
      container: THREE.Group,
      grid: TerrainElevationGrid,
      b: SpatialGeoBounds,
      w: number,
      d: number,
      amp: number,
    ) {
      const specs = buildPuDistributionCylinders(
        houseClustersResultRef.current,
        filteredPinsRef.current,
      );
      if (specs.length === 0) return;

      const capRingGeo = new THREE.RingGeometry(0.68, 1.0, 20);
      capRingGeo.rotateX(-Math.PI / 2);
      const baseRingGeo = new THREE.RingGeometry(1.0, 1.32, 20);
      baseRingGeo.rotateX(-Math.PI / 2);

      const capMat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      const baseMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });

      for (const spec of specs) {
        const xz = geoToWorldXZ(spec.longitude, spec.latitude, b, w, d);
        const groundY = sampleWorldTerrainY(grid, xz.u, xz.v, amp);
        const cylGeo = new THREE.CylinderGeometry(
          spec.radiusWorld * 0.92,
          spec.radiusWorld,
          spec.heightWorld,
          20,
        );
        const cylColor = spec.isCluster ? 0x0ea5e9 : 0x38bdf8;
        const cylMat = new THREE.MeshStandardMaterial({
          color: cylColor,
          emissive: spec.isCluster ? 0x0284c7 : 0x0ea5e9,
          emissiveIntensity: 0.36,
          roughness: 0.32,
          metalness: 0.14,
          transparent: true,
          opacity: 0.92,
        });
        const cyl = new THREE.Mesh(cylGeo, cylMat);
        cyl.position.set(xz.x, groundY + spec.heightWorld / 2, xz.z);
        cyl.castShadow = !isSoftwareGl;
        container.add(cyl);

        const cap = new THREE.Mesh(capRingGeo, capMat);
        cap.scale.setScalar(spec.radiusWorld * 0.94);
        cap.position.set(xz.x, groundY + spec.heightWorld + 0.008, xz.z);
        container.add(cap);

        const base = new THREE.Mesh(baseRingGeo, baseMat);
        base.scale.setScalar(spec.radiusWorld);
        base.position.set(xz.x, groundY + 0.015, xz.z);
        container.add(base);
      }
    }

    function buildLayer03WhiteRoutes(
      container: THREE.Group,
      _grid: TerrainElevationGrid,
      b: SpatialGeoBounds,
      w: number,
      d: number,
      _amp: number,
    ) {
      const geo = routesGeoJsonRef.current;
      if (geo.features.length === 0) return;

      // Layer 03 routes stay strictly 2D planar on the separated Routes layer slab (zero extrusion / zero tubes)
      const ROUTE_PLANE_Y = 0.018;
      const CHEVRON_Y = 0.022;
      const MARKER_Y = 0.024;

      const whiteFlatMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const interruptedFlatMat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const startDiscMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const endDiscMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const endRingMat = new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      for (const feature of geo.features) {
        if (feature.geometry.type !== 'LineString') continue;
        const coords = feature.geometry.coordinates;
        if (coords.length < 2) continue;

        // Preserve exact recorded WGS84 [lng, lat] vertices without spline rounding
        const ptsXZ: { x: number; z: number }[] = [];
        for (const [lng, lat] of coords) {
          const xz = geoToWorldXZ(lng, lat, b, w, d);
          if (
            ptsXZ.length === 0 ||
            Math.hypot(
              xz.x - ptsXZ[ptsXZ.length - 1].x,
              xz.z - ptsXZ[ptsXZ.length - 1].z,
            ) > 0.008
          ) {
            ptsXZ.push({ x: xz.x, z: xz.z });
          }
        }
        if (ptsXZ.length < 2) continue;

        const isInterrupted = Boolean(feature.properties.interrupted);
        const halfWidth = feature.properties.isFocused ? 0.024 : 0.017;

        if (isInterrupted) {
          // Flat dashed segments without bridging across recording gaps
          for (let i = 1; i < ptsXZ.length; i += 1) {
            const a = ptsXZ[i - 1];
            const bPt = ptsXZ[i];
            const dx = bPt.x - a.x;
            const dz = bPt.z - a.z;
            const segLen = Math.hypot(dx, dz);
            if (segLen < 0.01) continue;
            const dashLen = 0.14;
            const gapLen = 0.11;
            const stride = dashLen + gapLen;
            for (let dist = 0; dist < segLen; dist += stride) {
              const t0 = dist / segLen;
              const t1 = Math.min(1, (dist + dashLen) / segLen);
              const ribbon = buildFlat2dRouteRibbonData(
                [
                  { x: a.x + dx * t0, z: a.z + dz * t0 },
                  { x: a.x + dx * t1, z: a.z + dz * t1 },
                ],
                halfWidth * 0.9,
                ROUTE_PLANE_Y,
              );
              if (ribbon.positions.length === 0) continue;
              const dashGeo = new THREE.BufferGeometry();
              dashGeo.setAttribute(
                'position',
                new THREE.BufferAttribute(ribbon.positions, 3),
              );
              dashGeo.setAttribute(
                'normal',
                new THREE.BufferAttribute(ribbon.normals, 3),
              );
              container.add(new THREE.Mesh(dashGeo, interruptedFlatMat));
            }
          }
        } else {
          const ribbon = buildFlat2dRouteRibbonData(
            ptsXZ,
            halfWidth,
            ROUTE_PLANE_Y,
          );
          if (ribbon.positions.length > 0) {
            const ribbonGeo = new THREE.BufferGeometry();
            ribbonGeo.setAttribute(
              'position',
              new THREE.BufferAttribute(ribbon.positions, 3),
            );
            ribbonGeo.setAttribute(
              'normal',
              new THREE.BufferAttribute(ribbon.normals, 3),
            );
            container.add(new THREE.Mesh(ribbonGeo, whiteFlatMat));
          }

          // Crisp flat 2D directional chevrons lying flush along true segment headings
          let cumulativeLen = 0;
          const totalLen = ptsXZ.reduce((acc, pt, idx) => {
            if (idx === 0) return 0;
            return acc + Math.hypot(pt.x - ptsXZ[idx - 1].x, pt.z - ptsXZ[idx - 1].z);
          }, 0);
          const spacing = Math.max(1.35, totalLen / 5);
          let nextArrowAt = spacing * 0.5;
          let placedArrows = 0;

          for (let i = 1; i < ptsXZ.length && placedArrows < 5; i += 1) {
            const a = ptsXZ[i - 1];
            const bPt = ptsXZ[i];
            const dx = bPt.x - a.x;
            const dz = bPt.z - a.z;
            const segLen = Math.hypot(dx, dz);
            if (segLen < 0.02) continue;

            while (nextArrowAt <= cumulativeLen + segLen && placedArrows < 5) {
              const localT = (nextArrowAt - cumulativeLen) / segLen;
              const ox = a.x + dx * localT;
              const oz = a.z + dz * localT;
              const verts = buildFlat2dChevronVertices(
                ox,
                oz,
                dx,
                dz,
                0.15,
                0.06,
                CHEVRON_Y,
              );
              if (verts.length > 0) {
                const arrowGeo = new THREE.BufferGeometry();
                arrowGeo.setAttribute(
                  'position',
                  new THREE.BufferAttribute(verts, 3),
                );
                arrowGeo.computeVertexNormals();
                container.add(new THREE.Mesh(arrowGeo, whiteFlatMat));
                placedArrows += 1;
              }
              nextArrowAt += spacing;
            }
            cumulativeLen += segLen;
          }
        }
      }

      // Flat 2D circular start/end/single route markers on the Routes plane
      const startDiscGeo = new THREE.CircleGeometry(0.056, 16);
      startDiscGeo.rotateX(-Math.PI / 2);
      const endDiscGeo = new THREE.CircleGeometry(0.052, 16);
      endDiscGeo.rotateX(-Math.PI / 2);
      const endRingGeo = new THREE.RingGeometry(0.05, 0.072, 18);
      endRingGeo.rotateX(-Math.PI / 2);

      for (const feature of geo.features) {
        if (feature.geometry.type !== 'Point') continue;
        const [lng, lat] = feature.geometry.coordinates;
        const xz = geoToWorldXZ(lng, lat, b, w, d);
        const kind = 'kind' in feature.properties ? feature.properties.kind : 'single';
        if (kind === 'start') {
          const disc = new THREE.Mesh(startDiscGeo, startDiscMat);
          disc.position.set(xz.x, MARKER_Y, xz.z);
          container.add(disc);
        } else {
          const ring = new THREE.Mesh(endRingGeo, endRingMat);
          ring.position.set(xz.x, MARKER_Y - 0.001, xz.z);
          container.add(ring);
          const disc = new THREE.Mesh(endDiscGeo, endDiscMat);
          disc.position.set(xz.x, MARKER_Y, xz.z);
          container.add(disc);
        }
      }
    }

    function buildLayer04NetworkPins(
      container: THREE.Group,
      grid: TerrainElevationGrid,
      b: SpatialGeoBounds,
      w: number,
      d: number,
      amp: number,
    ) {
      const pins = aggregateNetworkStrengthPins(networkGeoJsonRef.current, b, 5);
      if (pins.length === 0) return;

      const headGeo = new THREE.SphereGeometry(0.115, 16, 16);
      const ringGeo = new THREE.RingGeometry(0.08, 0.14, 18);
      ringGeo.rotateX(-Math.PI / 2);

      for (const pin of pins) {
        const xz = geoToWorldXZ(pin.longitude, pin.latitude, b, w, d);
        const groundY = sampleWorldTerrainY(grid, xz.u, xz.v, amp);

        const stemGeo = new THREE.CylinderGeometry(
          0.022,
          0.022,
          pin.pinHeightWorld,
          10,
        );
        const stemMat = new THREE.MeshStandardMaterial({
          color: 0xbfdbfe,
          emissive: pin.colorHex,
          emissiveIntensity: 0.25,
          roughness: 0.35,
          metalness: 0.2,
        });
        const stem = new THREE.Mesh(stemGeo, stemMat);
        stem.position.set(xz.x, groundY + pin.pinHeightWorld / 2, xz.z);
        container.add(stem);

        const headMat = new THREE.MeshStandardMaterial({
          color: pin.colorHex,
          emissive: pin.colorHex,
          emissiveIntensity: 0.45,
          roughness: 0.24,
          metalness: 0.1,
        });
        const head = new THREE.Mesh(headGeo, headMat);
        head.position.set(xz.x, groundY + pin.pinHeightWorld + 0.04, xz.z);
        head.castShadow = !isSoftwareGl;
        container.add(head);

        const ringMat = new THREE.MeshBasicMaterial({
          color: pin.colorHex,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(xz.x, groundY + 0.018, xz.z);
        container.add(ring);
      }
    }

    function buildLayer05ClusterRings(
      container: THREE.Group,
      grid: TerrainElevationGrid,
      b: SpatialGeoBounds,
      w: number,
      d: number,
      amp: number,
    ) {
      const clusters = houseClustersResultRef.current.clusters;
      if (clusters.length === 0) return;

      for (const cluster of clusters) {
        const xz = geoToWorldXZ(
          cluster.centroidLongitude,
          cluster.centroidLatitude,
          b,
          w,
          d,
        );
        const groundY = sampleWorldTerrainY(grid, xz.u, xz.v, amp);
        const isCluster = cluster.kind === 'observation-cluster';
        const innerR = isCluster ? 0.14 : 0.08;
        const outerR = isCluster ? 0.21 : 0.13;
        const ringGeo = new THREE.RingGeometry(innerR, outerR, 24);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: isCluster ? 0xfb923c : 0x2dd4bf,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(xz.x, groundY + 0.028, xz.z);
        container.add(ring);
      }
    }

    function rebuildGeometryAndData() {
      const grid = terrainGridRef.current;
      const b = boundsRef.current;
      const w = EXPLODED_3D_WORLD_WIDTH;
      const d = planeDepthRef.current;
      const amp = computeTerrainReliefAmplitude(grid);
      pickMeshes.length = 0;

      APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def) => {
        const terrainGrp = terrainMeshesGroup.get(def.id);
        const dataGrp = overlayDataGroup.get(def.id);
        if (!terrainGrp || !dataGrp) return;

        disposeObjectTree(terrainGrp);
        disposeObjectTree(dataGrp);

        // Layer 03 (Routes) remains strictly planar 2D for distortion-free GPS line alignment;
        // other layers share the sculpted 3D DEM terrain mesh with identical WGS84 bounds.
        const layerAmp = def.id === 'routes' ? 0 : amp;
        const surfGeo = buildDisplacedTerrainSurfaceGeometry(grid, w, d, layerAmp);
        const surfMesh = new THREE.Mesh(surfGeo, layerTopMats[def.id]);
        surfMesh.receiveShadow = !isSoftwareGl;
        surfMesh.castShadow = !isSoftwareGl && def.id !== 'base-map';
        surfMesh.userData.layerId = def.id;
        terrainGrp.add(surfMesh);
        pickMeshes.push(surfMesh);

        // Stratified geological cutaway skirt stitching perimeter down cleanly
        const skirtGeo = buildTerrainCutawaySkirtGeometry(
          grid,
          w,
          d,
          layerAmp,
          def.id === 'routes' ? 0.045 : TERRAIN_SKIRT_DEPTH,
          def.id === 'base-map',
        );
        const skirtMesh = new THREE.Mesh(skirtGeo, layerSkirtMats[def.id]);
        terrainGrp.add(skirtMesh);

        // Fine perimeter edge highlight following the actual surface profile
        const rimGeo = buildPerimeterRimGeometry(grid, w, d, layerAmp, 0.008);
        const rimLine = new THREE.LineLoop(rimGeo, layerRimMats[def.id]);
        terrainGrp.add(rimLine);

        // Layer-specific spatial features anchored directly on their layer surface
        if (def.id === 'users-per-neighbourhood') {
          buildLayer02PuCylinders(dataGrp, grid, b, w, d, layerAmp);
        } else if (def.id === 'routes') {
          buildLayer03WhiteRoutes(dataGrp, grid, b, w, d, 0);
        } else if (def.id === 'network-strength') {
          buildLayer04NetworkPins(dataGrp, grid, b, w, d, layerAmp);
        } else if (def.id === 'house-clusters') {
          buildLayer05ClusterRings(dataGrp, grid, b, w, d, layerAmp);
        }
      });

      // Subtle dashed WGS84 corner registration guides linking all 5 terrain strata
      disposeObjectTree(guidePostsGroup);
      const stackMaxH =
        (EXPLODED_3D_LAYER_COUNT - 1) * EXPLODED_3D_LAYER_SPACING + amp + 0.16;
      const postMat = new THREE.LineDashedMaterial({
        color: 0x64748b,
        dashSize: 0.14,
        gapSize: 0.16,
        transparent: true,
        opacity: 0.28,
      });
      const corners: [number, number][] = [
        [-w / 2, -d / 2],
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
      ];
      corners.forEach(([cx, cz]) => {
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(cx, 0, cz),
          new THREE.Vector3(cx, stackMaxH, cz),
        ]);
        const line = new THREE.Line(lineGeo, postMat);
        line.computeLineDistances();
        guidePostsGroup.add(line);
      });

      // 3D long-press inspection beacon
      disposeObjectTree(inspectionGroup);
      const spineHeight = stackMaxH + 0.35;
      const spine = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, spineHeight, 10),
        new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          emissive: 0xe2e8f0,
          emissiveIntensity: 0.4,
          roughness: 0.2,
        }),
      );
      spine.position.y = spineHeight / 2;
      inspectionGroup.add(spine);

      const baseRing = new THREE.Mesh(
        new THREE.RingGeometry(0.14, 0.24, 24),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          side: THREE.DoubleSide,
        }),
      );
      baseRing.rotation.x = -Math.PI / 2;
      baseRing.position.y = 0.03;
      inspectionGroup.add(baseRing);

      const headBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 14, 14),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xe2e8f0,
          emissiveIntensity: 0.5,
          roughness: 0.2,
        }),
      );
      headBall.position.y = spineHeight;
      inspectionGroup.add(headBall);

      repaintAllSurfaces();
    }

    function updateInspectionPin() {
      const coords = inspectionCoordsRef.current;
      if (!coords) {
        inspectionGroup.visible = false;
        requestRender();
        return;
      }
      const xz = geoToWorldXZ(
        coords.longitude,
        coords.latitude,
        boundsRef.current,
        EXPLODED_3D_WORLD_WIDTH,
        planeDepthRef.current,
      );
      const expandedId = expandedLayerIdRef.current;
      const baseY = expandedId ? layerY[expandedId] ?? 0 : 0;
      const grid = terrainGridRef.current;
      const amp = computeTerrainReliefAmplitude(grid);
      const reliefY =
        expandedId && expandedId !== 'routes'
          ? sampleWorldTerrainY(grid, xz.u, xz.v, amp)
          : 0;
      inspectionGroup.position.set(xz.x, baseY + reliefY, xz.z);
      inspectionGroup.visible = true;
      requestRender();
    }

    function projectLayerEdgeCallouts(
      viewW: number,
      viewH: number,
    ): ProjectedEdgeCallout[] {
      const w = EXPLODED_3D_WORLD_WIDTH;
      const d = planeDepthRef.current;
      const corners: [number, number][] = [
        [w / 2, -d / 2],
        [w / 2, d / 2],
        [-w / 2, d / 2],
        [-w / 2, -d / 2],
      ];
      let bestCorner = corners[0];
      let bestScreenX = -Infinity;
      corners.forEach(([cx, cz]) => {
        _vec3A.set(cx, 0, cz).project(camera);
        if (_vec3A.x > bestScreenX) {
          bestScreenX = _vec3A.x;
          bestCorner = [cx, cz];
        }
      });

      const grid = terrainGridRef.current;
      const netCount = networkGeoJsonRef.current.features.length;
      const puObs =
        houseClustersResultRef.current.stats.deduplicatedObservationCount;
      const getSublabel = (id: ExplodedLayerId): string => {
        switch (id) {
          case 'base-map':
            return grid.hasRealDem ? 'DEM relief' : 'Topo base';
          case 'users-per-neighbourhood':
            return puObs > 0 ? `${puObs} P.U. obs` : 'No P.U.';
          case 'routes':
            return routeSegmentCountRef.current > 0
              ? `${routeSegmentCountRef.current} tracks`
              : 'Empty';
          case 'network-strength':
            return netCount > 0 ? `${netCount} pts` : 'Empty';
          case 'house-clusters':
            return puObs > 0
              ? `${houseClusterCountRef.current || puObs} heat`
              : 'Empty';
        }
      };

      const raw = APPROVED_EXPLODED_LAYER_DEFINITIONS.filter(
        (def) => layerVisibilityRef.current[def.id],
      ).map((def) => {
        _vec3A.set(bestCorner[0], layerY[def.id], bestCorner[1]);
        _vec3A.project(camera);
        const sx = ((_vec3A.x + 1) / 2) * viewW;
        const sy = ((-_vec3A.y + 1) / 2) * viewH;
        return {
          layerId: def.id,
          order: def.order,
          label: def.label,
          sublabel: getSublabel(def.id),
          x: sx,
          y: sy,
        };
      });

      raw.sort((a, b) => a.y - b.y);
      const safeTop = 74;
      const safeBottom = Math.max(safeTop + 120, viewH - 135);
      const minGap = 27;

      const placed: ProjectedEdgeCallout[] = [];
      for (const item of raw) {
        let cy = Math.max(safeTop, Math.min(safeBottom, item.y));
        if (placed.length > 0) {
          const prevY = placed[placed.length - 1].y;
          if (cy < prevY + minGap) {
            cy = Math.min(safeBottom, prevY + minGap);
          }
        }
        const clampedX = Math.max(120, Math.min(viewW - 8, item.x + 4));
        placed.push({
          ...item,
          x: clampedX,
          y: cy,
          alignRightEdge: clampedX >= viewW - 145,
        });
      }
      return placed;
    }

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTimeMs = performance.now();
    let activeResetTarget: ReturnType<
      typeof computeDefaultOrbitCameraConfig
    > | null = null;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTimeMs) / 1000));
        lastTimeMs = now;

        let needsMoreFrames = false;

        const expandedId = expandedLayerIdRef.current;
        const isExpanded = expandedId !== null;
        guidePostsGroup.visible = !isExpanded;
        if (expandedId) {
          groundShadowMesh.position.y =
            layerY[expandedId] - TERRAIN_SKIRT_DEPTH - 0.14;
        } else {
          groundShadowMesh.position.y = -TERRAIN_SKIRT_DEPTH - 0.14;
        }

        const selectedIdx =
          !isExpanded && selectedLayerIdRef.current
            ? APPROVED_EXPLODED_LAYER_DEFINITIONS.findIndex(
                (l) => l.id === selectedLayerIdRef.current,
              )
            : -1;
        const focusedIdx = selectedIdx >= 0 ? selectedIdx : null;

        APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def, idx) => {
          const grp = layerGroups[def.id];
          grp.visible = isExpanded
            ? def.id === expandedId
            : layerVisibilityRef.current[def.id];

          const targetY = isExpanded
            ? def.id === expandedId
              ? idx * EXPLODED_3D_LAYER_SPACING
              : layerY[def.id]
            : computeStackLayerY(idx, focusedIdx);
          const nextY = THREE.MathUtils.damp(layerY[def.id], targetY, 9, dt);
          if (Math.abs(nextY - targetY) > 0.002) {
            needsMoreFrames = true;
          }
          layerY[def.id] = nextY;
          grp.position.y = nextY;

          const isSelected = isExpanded
            ? def.id === expandedId
            : selectedLayerIdRef.current === def.id;
          const rimMat = layerRimMats[def.id];
          rimMat.color.setHex(
            isSelected ? 0xffffff : LAYER_ACCENT_HEX[def.id],
          );
          rimMat.opacity = isExpanded
            ? 0.58
            : isSelected
              ? 0.96
              : 0.42;

          const topMat = layerTopMats[def.id];
          topMat.color.setHex(
            isExpanded || focusedIdx === null || isSelected
              ? 0xffffff
              : 0x94a3b8,
          );
        });

        if (activeResetTarget) {
          _vec3A.set(...activeResetTarget.position);
          _vec3B.set(...activeResetTarget.target);
          camera.position.x = THREE.MathUtils.damp(
            camera.position.x,
            _vec3A.x,
            8,
            dt,
          );
          camera.position.y = THREE.MathUtils.damp(
            camera.position.y,
            _vec3A.y,
            8,
            dt,
          );
          camera.position.z = THREE.MathUtils.damp(
            camera.position.z,
            _vec3A.z,
            8,
            dt,
          );
          controls.target.x = THREE.MathUtils.damp(
            controls.target.x,
            _vec3B.x,
            8,
            dt,
          );
          controls.target.y = THREE.MathUtils.damp(
            controls.target.y,
            _vec3B.y,
            8,
            dt,
          );
          controls.target.z = THREE.MathUtils.damp(
            controls.target.z,
            _vec3B.z,
            8,
            dt,
          );
          if (Math.abs(camera.fov - activeResetTarget.fov) > 0.05) {
            camera.fov = THREE.MathUtils.damp(
              camera.fov,
              activeResetTarget.fov,
              8,
              dt,
            );
            camera.updateProjectionMatrix();
            needsMoreFrames = true;
          }
          if (
            camera.position.distanceTo(_vec3A) < 0.025 &&
            controls.target.distanceTo(_vec3B) < 0.025
          ) {
            camera.position.copy(_vec3A);
            controls.target.copy(_vec3B);
            camera.fov = activeResetTarget.fov;
            camera.updateProjectionMatrix();
            activeResetTarget = null;
          } else {
            needsMoreFrames = true;
          }
        }

        if (controls.update()) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);

        // Mutate DOM callout transforms directly via refs (zero React re-renders at 60fps)
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          if (expandedLayerIdRef.current !== null) {
            APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def) => {
              const el = calloutElRefs.current[def.id];
              if (el) el.style.display = 'none';
            });
          } else {
            const placed = projectLayerEdgeCallouts(rect.width, rect.height);
            const visibleIds = new Set<ExplodedLayerId>();
            for (const tag of placed) {
              visibleIds.add(tag.layerId);
              const el = calloutElRefs.current[tag.layerId];
              if (!el) continue;
              el.style.display = 'inline-flex';
              el.style.transform = `translate3d(${tag.x.toFixed(1)}px, ${tag.y.toFixed(1)}px, 0) ${
                tag.alignRightEdge ? 'translateX(-100%)' : 'translateX(-10%)'
              } translateY(-50%)`;
            }
            APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def) => {
              if (!visibleIds.has(def.id)) {
                const el = calloutElRefs.current[def.id];
                if (el) el.style.display = 'none';
              }
            });
          }
        }

        const done = () => {
          renderBusy = false;
          if (renderDirty || needsMoreFrames) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const handleControlStart = () => {
      activeResetTarget = null;
      cancelLongPress();
      requestRender();
    };
    const handleControlChange = () => {
      cancelLongPress();
      requestRender();
    };

    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    const handleResize = () => {
      const nextW = Math.max(320, mount.clientWidth || window.innerWidth);
      const nextH = Math.max(480, mount.clientHeight || window.innerHeight);
      const preset = computeDefaultOrbitCameraConfig(
        nextW,
        nextH,
        EXPLODED_3D_WORLD_WIDTH,
        planeDepthRef.current,
      );
      camera.aspect = nextW / nextH;
      camera.fov = preset.fov;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH);
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
      );
      requestRender();
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(handleResize)
        : null;
    resizeObserver?.observe(mount);
    window.addEventListener('resize', handleResize);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    sceneHandlesRef.current = {
      requestRender,
      rebuildGeometryAndData,
      repaintAllSurfaces,
      updateInspectionPin,
      triggerResetCamera: () => {
        const w = Math.max(320, mount.clientWidth || window.innerWidth);
        const h = Math.max(480, mount.clientHeight || window.innerHeight);
        const expandedId = expandedLayerIdRef.current;
        if (expandedId) {
          const idx = APPROVED_EXPLODED_LAYER_DEFINITIONS.findIndex(
            (l) => l.id === expandedId,
          );
          activeResetTarget = computeExpandedLayerCameraConfig(
            w,
            h,
            EXPLODED_3D_WORLD_WIDTH,
            planeDepthRef.current,
            Math.max(0, idx) * EXPLODED_3D_LAYER_SPACING,
          );
        } else {
          activeResetTarget = computeDefaultOrbitCameraConfig(
            w,
            h,
            EXPLODED_3D_WORLD_WIDTH,
            planeDepthRef.current,
          );
        }
        requestRender();
      },
      animateToCameraPreset: (preset: OrbitCameraPreset) => {
        activeResetTarget = preset;
        requestRender();
      },
      camera,
      controls,
      pickMeshes,
      layerY,
      getViewportSize: () => ({
        width: Math.max(320, mount.clientWidth || window.innerWidth),
        height: Math.max(480, mount.clientHeight || window.innerHeight),
      }),
    };

    rebuildGeometryAndData();
    updateInspectionPin();
    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      cancelLongPress();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      sceneHandlesRef.current = null;

      disposeObjectTree(stackGroup);
      Object.values(layerTopTextures).forEach((t) => t.dispose());
      Object.values(layerTopMats).forEach((m) => m.dispose());
      Object.values(layerSkirtMats).forEach((m) => m.dispose());
      Object.values(layerRimMats).forEach((m) => m.dispose());
      groundShadowTex.dispose();
      if (scene.environment) scene.environment.dispose();
      renderer.dispose();
    };
  }, [cancelLongPress]);

  // Fetch genuine Terrarium DEM elevation grid asynchronously only when rounded bounds actually change
  useEffect(() => {
    const controller = new AbortController();
    const currentBounds = boundsRef.current;
    setDemReadyFlag(false);
    terrainGridRef.current = buildFallbackTerrainGrid(currentBounds);
    sceneHandlesRef.current?.rebuildGeometryAndData();

    fetchTerrainElevationGrid(currentBounds, controller.signal)
      .then((demGrid) => {
        if (controller.signal.aborted) return;
        terrainGridRef.current = demGrid;
        setDemReadyFlag(demGrid.hasRealDem);
        sceneHandlesRef.current?.rebuildGeometryAndData();
      })
      .catch(() => {
        // Fallback relief grid already displayed cleanly
      });

    return () => {
      controller.abort();
    };
  }, [boundsSig]);

  // Smoothly preserve & restore 3D camera across stack <-> expanded layer transitions
  useEffect(() => {
    const handles = sceneHandlesRef.current;
    const prev = prevExpandedLayerIdRef.current;
    prevExpandedLayerIdRef.current = expandedLayerId;
    if (!handles) return;

    const { width, height } = handles.getViewportSize();

    if (prev === null && expandedLayerId !== null) {
      // Save exact user stack camera state before focusing expanded 3D layer
      savedStackCameraRef.current = {
        position: [
          handles.camera.position.x,
          handles.camera.position.y,
          handles.camera.position.z,
        ],
        target: [
          handles.controls.target.x,
          handles.controls.target.y,
          handles.controls.target.z,
        ],
        fov: handles.camera.fov,
      };
      const idx = APPROVED_EXPLODED_LAYER_DEFINITIONS.findIndex(
        (l) => l.id === expandedLayerId,
      );
      const targetLayerY = Math.max(0, idx) * EXPLODED_3D_LAYER_SPACING;
      handles.animateToCameraPreset(
        computeExpandedLayerCameraConfig(
          width,
          height,
          EXPLODED_3D_WORLD_WIDTH,
          planeDepthRef.current,
          targetLayerY,
        ),
      );
      handles.updateInspectionPin();
      return;
    }

    if (prev !== null && expandedLayerId !== null && prev !== expandedLayerId) {
      // Preserve user's expanded 3D orientation/tilt/distance relative to the newly selected stratum
      const prevIdx = APPROVED_EXPLODED_LAYER_DEFINITIONS.findIndex(
        (l) => l.id === prev,
      );
      const nextIdx = APPROVED_EXPLODED_LAYER_DEFINITIONS.findIndex(
        (l) => l.id === expandedLayerId,
      );
      const deltaY =
        (Math.max(0, nextIdx) - Math.max(0, prevIdx)) *
        EXPLODED_3D_LAYER_SPACING;
      handles.animateToCameraPreset({
        position: [
          handles.camera.position.x,
          handles.camera.position.y + deltaY,
          handles.camera.position.z,
        ],
        target: [
          handles.controls.target.x,
          handles.controls.target.y + deltaY,
          handles.controls.target.z,
        ],
        fov: handles.camera.fov,
      });
      handles.updateInspectionPin();
      return;
    }

    if (prev !== null && expandedLayerId === null) {
      // Smoothly restore saved stack camera instead of resetting user's orientation
      const restored =
        savedStackCameraRef.current ??
        computeDefaultOrbitCameraConfig(
          width,
          height,
          EXPLODED_3D_WORLD_WIDTH,
          planeDepthRef.current,
        );
      savedStackCameraRef.current = null;
      handles.animateToCameraPreset(restored);
      handles.updateInspectionPin();
    }
  }, [expandedLayerId]);

  // Rebuild 3D meshes & overlay textures when field data changes
  useEffect(() => {
    sceneHandlesRef.current?.rebuildGeometryAndData();
  }, [
    routesGeoJson,
    networkGeoJson,
    houseClustersGeoJson,
    houseClustersResult,
    filteredPins,
  ]);

  // Repaint all 5 topographic terrain textures when MapLibre base snapshot updates
  useEffect(() => {
    sceneHandlesRef.current?.repaintAllSurfaces();
  }, [baseMapSnapshot, baseMapSnapshotNonce]);

  useEffect(() => {
    sceneHandlesRef.current?.requestRender();
  }, [layerVisibility, selectedLayerId, expandedLayerId]);

  useEffect(() => {
    sceneHandlesRef.current?.updateInspectionPin();
  }, [inspectionCoords]);

  useEffect(() => {
    if (resetOrientationNonce > 0) {
      sceneHandlesRef.current?.triggerResetCamera();
    }
  }, [resetOrientationNonce]);

  const raycastFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const mount = mountRef.current;
      const handles = sceneHandlesRef.current;
      if (!mount || !handles) return null;

      const rect = mount.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      _ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );

      _raycaster.setFromCamera(_ndc, handles.camera);

      const expandedId = expandedLayerIdRef.current;
      handles.camera.updateMatrixWorld();
      const visiblePickMeshes = handles.pickMeshes.filter((mesh) => {
        const lid = mesh.userData.layerId as ExplodedLayerId | undefined;
        if (!lid) return false;
        return expandedId !== null
          ? lid === expandedId
          : layerVisibilityRef.current[lid];
      });
      for (const mesh of visiblePickMeshes) {
        mesh.parent?.updateMatrixWorld(true);
      }
      const hits = _raycaster.intersectObjects(visiblePickMeshes, false);

      if (hits.length > 0) {
        const preferred =
          expandedId !== null
            ? hits[0]
            : selectedLayerIdRef.current !== null
              ? hits.find(
                  (h) => h.object.userData.layerId === selectedLayerIdRef.current,
                ) ?? hits[0]
              : hits[0];
        return {
          layerId: preferred.object.userData.layerId as ExplodedLayerId,
          point: preferred.point,
        };
      }

      const fallbackLayerId = expandedId ?? selectedLayerIdRef.current;
      const fallbackY = fallbackLayerId
        ? handles.layerY[fallbackLayerId] ?? 0
        : 0;
      _rayPlane.constant = -fallbackY;
      if (_raycaster.ray.intersectPlane(_rayPlane, _rayHit)) {
        return {
          layerId: fallbackLayerId ?? ('base-map' as ExplodedLayerId),
          point: _rayHit.clone(),
        };
      }
      return null;
    },
    [],
  );

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    activePointersRef.current.add(event.pointerId);
    if (activePointersRef.current.size > 1) {
      cancelLongPress();
      pointerDownRef.current = null;
      return;
    }
    if (!event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;

    const info = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      timestamp: performance.now(),
      moved: false,
    };
    pointerDownRef.current = info;

    cancelLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      const cur = pointerDownRef.current;
      if (!cur || cur.moved || activePointersRef.current.size > 1) return;
      const hit = raycastFromClientPoint(cur.clientX, cur.clientY);
      if (!hit) return;
      const geo = worldXZToGeo(
        hit.point.x,
        hit.point.z,
        boundsRef.current,
        EXPLODED_3D_WORLD_WIDTH,
        planeDepthRef.current,
      );
      pointerDownRef.current = { ...cur, moved: true };
      onLongPressCoordsRef.current({
        latitude: geo.latitude,
        longitude: geo.longitude,
        layerId: hit.layerId,
      });
    }, LONG_PRESS_DURATION_MS);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const down = pointerDownRef.current;
    if (!down || down.pointerId !== event.pointerId) return;
    const dist = Math.hypot(
      event.clientX - down.clientX,
      event.clientY - down.clientY,
    );
    if (dist > POINTER_DRIFT_TOLERANCE_PX) {
      down.moved = true;
      cancelLongPress();
    }
  }

  function handlePointerUpOrCancel(event: ReactPointerEvent<HTMLDivElement>) {
    activePointersRef.current.delete(event.pointerId);
    const down = pointerDownRef.current;
    cancelLongPress();

    if (
      event.type === 'pointerup' &&
      down &&
      down.pointerId === event.pointerId &&
      !down.moved &&
      performance.now() - down.timestamp < LONG_PRESS_DURATION_MS &&
      expandedLayerIdRef.current === null
    ) {
      const hit = raycastFromClientPoint(event.clientX, event.clientY);
      if (hit) {
        if (selectedLayerIdRef.current === hit.layerId) {
          onExpandLayerRef.current(hit.layerId);
        } else {
          onSelectLayerRef.current(hit.layerId);
        }
      }
    }

    if (down?.pointerId === event.pointerId) {
      pointerDownRef.current = null;
    }
  }

  const staticTagSublabels = useMemo(() => {
    const netCount = networkGeoJson.features.length;
    const puObs = houseClustersResult.stats.deduplicatedObservationCount;
    return {
      'base-map': demReadyFlag ? 'DEM relief' : 'Topo base',
      'users-per-neighbourhood': puObs > 0 ? `${puObs} P.U. obs` : 'No P.U.',
      routes: routeSegmentCount > 0 ? `${routeSegmentCount} tracks` : 'Empty',
      'network-strength': netCount > 0 ? `${netCount} pts` : 'Empty',
      'house-clusters':
        puObs > 0 ? `${houseClusterCount || puObs} heat` : 'Empty',
    } satisfies Record<ExplodedLayerId, string>;
  }, [
    demReadyFlag,
    networkGeoJson.features.length,
    houseClustersResult.stats.deduplicatedObservationCount,
    routeSegmentCount,
    houseClusterCount,
  ]);

  return (
    <div
      data-exploded-3d-viewport
      aria-label={
        expandedLayerId
          ? `Interactive 3D Expanded Layer: ${expandedLayerId}`
          : 'Interactive 3D Exploded Spatial Stack'
      }
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      className="fixed inset-0 z-10 overflow-hidden bg-[#161A20] touch-none select-none"
    >
      <div
        ref={mountRef}
        data-testid="exploded-3d-canvas-host"
        className="h-full w-full touch-none"
      />

      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {APPROVED_EXPLODED_LAYER_DEFINITIONS.map((def) => {
          const isSelected = selectedLayerId === def.id;
          return (
            <button
              key={`3d-edge-tag-${def.id}`}
              ref={(node) => {
                calloutElRefs.current[def.id] = node;
              }}
              type="button"
              data-testid={`exploded-3d-tag-${def.id}`}
              onClick={(e) => {
                e.stopPropagation();
                if (selectedLayerId === def.id) {
                  onExpandLayer(def.id);
                } else {
                  onSelectLayer(def.id);
                }
              }}
              style={{ display: 'none' }}
              className={`pointer-events-auto fixed top-0 left-0 items-center gap-1.5 rounded-[7px] border px-2 py-0.5 text-[10px] font-medium whitespace-nowrap transition-colors ${
                isSelected
                  ? 'border-[#E8EAED] bg-[#2D333B] text-[#F8FAFC] shadow-[0_2px_10px_rgba(0,0,0,0.48)]'
                  : 'border-[rgba(255,255,255,0.14)] bg-[#1F242C]/92 text-[#E2E8F0] hover:bg-[#2D333B]'
              }`}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: LAYER_DOT_CSS[def.id] }}
              />
              <span className="font-mono-tabular text-[#94A3B8]">
                0{def.order}
              </span>
              <span>{def.label}</span>
              <span className="hidden text-[9px] text-[#94A3B8] min-[390px]:inline">
                · {staticTagSublabels[def.id]}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
