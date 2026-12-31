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
  computeDefaultOrbitCameraConfig,
  computePlaneDepthFromBounds,
  computeStackLayerY,
  EXPLODED_3D_BASE_THICKNESS,
  EXPLODED_3D_LAYER_COUNT,
  EXPLODED_3D_LAYER_SPACING,
  EXPLODED_3D_SLAB_THICKNESS,
  EXPLODED_3D_WORLD_WIDTH,
  geoToWorldXZ,
  worldXZToGeo,
} from '../../services/exploded3dScene';
import type { SessionRouteGeoJson } from '../../services/gpsRecording';
import type { HouseClusterGeoJson } from '../../services/houseClusters';
import type { NetworkStrengthGeoJson } from '../../services/networkMonitoring';
import type { SpatialGeoBounds } from '../../services/spatialLayers';

export interface Exploded3DViewportProps {
  bounds: SpatialGeoBounds;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  selectedLayerId: ExplodedLayerId | null;
  routesGeoJson: SessionRouteGeoJson;
  networkGeoJson: NetworkStrengthGeoJson;
  houseClustersGeoJson: HouseClusterGeoJson;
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

const LAYER_ACCENT_HEX: Record<ExplodedLayerId, number> = {
  'base-map': 0x9aa0a6,
  'users-per-neighbourhood': 0x8ab4f8,
  routes: 0x38bdf8,
  'network-strength': 0x34a853,
  'house-clusters': 0xf59e0b,
};

const LAYER_DOT_CSS: Record<ExplodedLayerId, string> = {
  'base-map': '#9AA0A6',
  'users-per-neighbourhood': '#8AB4F8',
  routes: '#38BDF8',
  'network-strength': '#34A853',
  'house-clusters': '#F59E0B',
};

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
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

function disposeObjectTree(root: THREE.Object3D) {
  while (root.children.length > 0) {
    const child = root.children[0];
    root.remove(child);
    disposeObjectTree(child);
  }
  const mesh = root as THREE.Mesh;
  if (mesh.geometry) {
    mesh.geometry.dispose();
  }
  if (mesh.material) {
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach(disposeMaterial);
    } else {
      disposeMaterial(mesh.material);
    }
  }
}

function drawTerrainFallbackSurface(
  ctx: CanvasRenderingContext2D,
  size: number,
) {
  // Neutral paper-terrain base matching daylight topographic canvas before tiles finish arriving
  ctx.fillStyle = '#EAE6DA';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(116, 107, 88, 0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 8; i++) {
    const p = (size * i) / 8;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Soft topographic contour arcs (purely decorative reference elevation lines until live map snapshot renders)
  ctx.strokeStyle = 'rgba(128, 120, 98, 0.18)';
  ctx.lineWidth = 2;
  for (let r = 140; r <= 680; r += 135) {
    ctx.beginPath();
    ctx.ellipse(size * 0.42, size * 0.56, r * 1.15, r * 0.72, -0.35, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * Draws the shared daylight Terrain map foundation onto every Exploded Mode layer,
 * preserving identical WGS84 bounds, orientation, and geographic context across the stack.
 */
function paintTerrainFoundation(
  ctx: CanvasRenderingContext2D,
  size: number,
  snapshot: HTMLCanvasElement | null,
  contrastGlazeAlpha = 0,
) {
  ctx.clearRect(0, 0, size, size);

  if (snapshot && snapshot.width > 0 && snapshot.height > 0) {
    try {
      ctx.drawImage(snapshot, 0, 0, size, size);
    } catch {
      drawTerrainFallbackSurface(ctx, size);
    }
  } else {
    drawTerrainFallbackSurface(ctx, size);
  }

  if (contrastGlazeAlpha > 0) {
    ctx.fillStyle = `rgba(18, 22, 28, ${contrastGlazeAlpha.toFixed(2)})`;
    ctx.fillRect(0, 0, size, size);
  }

  // Crisp cartographic border & north corner tick
  ctx.save();
  ctx.strokeStyle = 'rgba(32, 33, 36, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.restore();
}

function drawDiscreetCornerNotice(
  ctx: CanvasRenderingContext2D,
  size: number,
  text: string,
) {
  ctx.save();
  ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 16;
  const boxW = Math.min(size - 48, metrics.width + padX * 2);
  const boxH = 38;
  const x = 22;
  const y = size - boxH - 22;

  ctx.fillStyle = 'rgba(24, 26, 30, 0.84)';
  ctx.beginPath();
  ctx.roundRect(x, y, boxW, boxH, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 234, 237, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#E8EAED';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + padX, y + boxH / 2 + 1, boxW - padX * 2);
  ctx.restore();
}

function paintBaseMapTexture(
  canvas: HTMLCanvasElement,
  snapshot: HTMLCanvasElement | null,
) {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  paintTerrainFoundation(ctx, size, snapshot, 0);
}

function paintNeighbourhoodTexture(
  canvas: HTMLCanvasElement,
  snapshot: HTMLCanvasElement | null,
) {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Keep actual Terrain geographic foundation completely clear and unobstructed
  paintTerrainFoundation(ctx, size, snapshot, 0.08);
  drawDiscreetCornerNotice(
    ctx,
    size,
    'No verified neighbourhood dataset · P.U. estimates excluded',
  );
}

function drawDirectionArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angleRad: number,
  color: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(-7, 7);
  ctx.lineTo(-3.5, 0);
  ctx.lineTo(-7, -7);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-5.5, 5.2);
  ctx.lineTo(-2.5, 0);
  ctx.lineTo(-5.5, -5.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function paintRoutesSurfaceTexture(
  canvas: HTMLCanvasElement,
  snapshot: HTMLCanvasElement | null,
  routesGeoJson: SessionRouteGeoJson,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
) {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  paintTerrainFoundation(ctx, size, snapshot, 0.18);

  if (routesGeoJson.features.length === 0) {
    drawDiscreetCornerNotice(ctx, size, 'No recorded GPS routes');
    return;
  }

  for (const feature of routesGeoJson.features) {
    if (feature.geometry.type !== 'LineString') continue;
    const coords = feature.geometry.coordinates;
    if (coords.length < 2) continue;

    const pts = coords.map(([lng, lat]) => {
      const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
      return { x: xz.u * size, y: xz.v * size };
    });

    const props = feature.properties;
    const lineColor = props.interrupted
      ? '#F59E0B'
      : props.sessionStatus === 'active'
        ? '#00E5FF'
        : '#0284C7';

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });

    // Dark outer casing ensures high readability directly over daylight terrain
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.lineWidth = props.isFocused ? 18 : 15;
    if (props.interrupted) ctx.setLineDash([16, 12]);
    ctx.stroke();

    // Vibrant core track
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = props.isFocused ? 10 : 8;
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw directional arrowheads spaced along path
    let accum = 0;
    const spacing = 85;
    for (let i = 1; i < pts.length; i++) {
      const dx = pts[i].x - pts[i - 1].x;
      const dy = pts[i].y - pts[i - 1].y;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 4) continue;
      accum += segLen;
      if (accum >= spacing) {
        accum = 0;
        const midX = (pts[i - 1].x + pts[i].x) / 2;
        const midY = (pts[i - 1].y + pts[i].y) / 2;
        drawDirectionArrow(ctx, midX, midY, Math.atan2(dy, dx), '#FFFFFF');
      }
    }
    ctx.restore();
  }

  // Paint crisp flat start/end/single point markers anchored on the terrain surface
  for (const feature of routesGeoJson.features) {
    if (feature.geometry.type !== 'Point') continue;
    const [lng, lat] = feature.geometry.coordinates;
    const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
    const px = xz.u * size;
    const py = xz.v * size;
    const props = feature.properties;
    const kind = 'kind' in props ? props.kind : 'single';

    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.fillStyle =
      kind === 'start' ? '#22C55E' : kind === 'end' ? '#0F172A' : '#00E5FF';
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.restore();
  }
}

function paintNetworkSurfaceTexture(
  canvas: HTMLCanvasElement,
  snapshot: HTMLCanvasElement | null,
  networkGeoJson: NetworkStrengthGeoJson,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
) {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  paintTerrainFoundation(ctx, size, snapshot, 0.22);

  if (networkGeoJson.features.length === 0) {
    drawDiscreetCornerNotice(ctx, size, 'No located network telemetry');
    return;
  }

  // Pass 1: Strictly local heatmap plumes at measured coordinates (never extrapolated across voids)
  for (const feature of networkGeoJson.features) {
    const [lng, lat] = feature.geometry.coordinates;
    const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
    const px = xz.u * size;
    const py = xz.v * size;
    const tier = feature.properties.signalTier;

    const rgb =
      tier === 'strong'
        ? '34, 197, 94'
        : tier === 'moderate'
          ? '250, 204, 21'
          : tier === 'weak'
            ? '239, 68, 68'
            : tier === 'loss'
              ? '100, 116, 139'
              : null;

    if (!rgb) continue;
    const radius = 44;
    const grad = ctx.createRadialGradient(px, py, 3, px, py, radius);
    grad.addColorStop(0, `rgba(${rgb}, 0.85)`);
    grad.addColorStop(0.55, `rgba(${rgb}, 0.36)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pass 2: Sharp cartographic measurement nodes cleanly framed against terrain
  for (const feature of networkGeoJson.features) {
    const [lng, lat] = feature.geometry.coordinates;
    const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
    const px = xz.u * size;
    const py = xz.v * size;
    const tier = feature.properties.signalTier;

    ctx.save();
    if (tier === 'unmeasured') {
      ctx.beginPath();
      ctx.arc(px, py, 7.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2.8;
      ctx.stroke();
    } else {
      const hex =
        tier === 'strong'
          ? '#22C55E'
          : tier === 'moderate'
            ? '#FACC15'
            : tier === 'weak'
              ? '#EF4444'
              : '#64748B';
      ctx.beginPath();
      ctx.arc(px, py, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = hex;
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();
    }
    ctx.restore();
  }
}

function paintHouseClustersSurfaceTexture(
  canvas: HTMLCanvasElement,
  snapshot: HTMLCanvasElement | null,
  houseClustersGeoJson: HouseClusterGeoJson,
  bounds: SpatialGeoBounds,
  planeWidth: number,
  planeDepth: number,
) {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  paintTerrainFoundation(ctx, size, snapshot, 0.16);

  if (houseClustersGeoJson.features.length === 0) {
    drawDiscreetCornerNotice(ctx, size, 'No P.U. observations recorded');
    return;
  }

  // Subtle local footprint halos directly under cluster anchors
  for (const feature of houseClustersGeoJson.features) {
    const [lng, lat] = feature.geometry.coordinates;
    const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
    const px = xz.u * size;
    const py = xz.v * size;
    const isCluster = feature.properties.featureKind === 'observation-cluster';
    const haloRadius = isCluster ? 44 : 26;

    const grad = ctx.createRadialGradient(px, py, 4, px, py, haloRadius);
    grad.addColorStop(
      0,
      isCluster ? 'rgba(234, 88, 12, 0.48)' : 'rgba(2, 132, 199, 0.34)',
    );
    grad.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, haloRadius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp flat geospatial cluster discs + observation counts on top of the terrain map
  for (const feature of houseClustersGeoJson.features) {
    const [lng, lat] = feature.geometry.coordinates;
    const xz = geoToWorldXZ(lng, lat, bounds, planeWidth, planeDepth);
    const px = xz.u * size;
    const py = xz.v * size;
    const isCluster = feature.properties.featureKind === 'observation-cluster';
    const isUngrouped = feature.properties.featureKind === 'ungrouped-observation';
    const focused = Boolean(feature.properties.isFocused);
    const obsCount = feature.properties.puObservationCount ?? 1;

    ctx.save();
    if (isCluster) {
      const r = Math.min(34, 21 + obsCount * 2.2);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = focused ? '#F59E0B' : '#EA580C';
      ctx.fill();
      ctx.lineWidth = focused ? 4.5 : 3.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      if (feature.properties.markerLabel) {
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 22px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(feature.properties.markerLabel, px, py + 1);
      }
    } else if (isUngrouped) {
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.78)';
      ctx.fill();
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FBBF24';
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.beginPath();
      ctx.arc(px, py, 14, 0, Math.PI * 2);
      ctx.fillStyle = '#0284C7';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function Exploded3DViewport({
  bounds,
  layerVisibility,
  selectedLayerId,
  routesGeoJson,
  networkGeoJson,
  houseClustersGeoJson,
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
  const [edgeCallouts, setEdgeCallouts] = useState<ProjectedEdgeCallout[]>([]);

  const planeDepth = useMemo(
    () => computePlaneDepthFromBounds(bounds, EXPLODED_3D_WORLD_WIDTH),
    [bounds],
  );

  // Refs bridging React props into imperative Three.js scene without tearing down WebGLRenderer
  const boundsRef = useRef(bounds);
  const planeDepthRef = useRef(planeDepth);
  const layerVisibilityRef = useRef(layerVisibility);
  const selectedLayerIdRef = useRef(selectedLayerId);
  const routesGeoJsonRef = useRef(routesGeoJson);
  const networkGeoJsonRef = useRef(networkGeoJson);
  const houseClustersGeoJsonRef = useRef(houseClustersGeoJson);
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
  routesGeoJsonRef.current = routesGeoJson;
  networkGeoJsonRef.current = networkGeoJson;
  houseClustersGeoJsonRef.current = houseClustersGeoJson;
  baseMapSnapshotRef.current = baseMapSnapshot;
  inspectionCoordsRef.current = inspectionCoords;
  onSelectLayerRef.current = onSelectLayer;
  onExpandLayerRef.current = onExpandLayer;
  onLongPressCoordsRef.current = onLongPressCoords;
  routeSegmentCountRef.current = routeSegmentCount;
  houseClusterCountRef.current = houseClusterCount;

  // Imperative scene controllers stored cleanly across effect updates
  const sceneHandlesRef = useRef<{
    requestRender: () => void;
    rebuildGeometryForData: () => void;
    repaintAllSurfaces: () => void;
    updateInspectionPin: () => void;
    triggerResetCamera: () => void;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    pickMeshes: THREE.Mesh[];
    layerY: Record<ExplodedLayerId, number>;
  } | null>(null);

  // Pointer tracking refs for Tap / Long-Press without blocking OrbitControls drag/pinch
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
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x202124, 1);

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x202124);
    scene.fog = new THREE.FogExp2(0x202124, 0.009);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 140);
    const initialPreset = computeDefaultOrbitCameraConfig(
      width,
      height,
      EXPLODED_3D_WORLD_WIDTH,
      planeDepthRef.current,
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
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.minDistance = 4.2;
    controls.maxDistance = 30;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(0xf3f6fa, 0x26292e, 1.15);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff9f2, 1.45);
    keyLight.position.set(10, 18, 11);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.025;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdce8f5, 0.52);
    rimLight.position.set(-11, 9, -10);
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
    const layerTopTextures: Record<ExplodedLayerId, THREE.CanvasTexture> = {} as Record<
      ExplodedLayerId,
      THREE.CanvasTexture
    >;
    const layerTopMats: Record<ExplodedLayerId, THREE.MeshStandardMaterial> = {} as Record<
      ExplodedLayerId,
      THREE.MeshStandardMaterial
    >;
    const layerBorderMats: Record<ExplodedLayerId, THREE.LineBasicMaterial> = {} as Record<
      ExplodedLayerId,
      THREE.LineBasicMaterial
    >;
    const layerSlabMats: Record<ExplodedLayerId, THREE.MeshStandardMaterial> = {} as Record<
      ExplodedLayerId,
      THREE.MeshStandardMaterial
    >;
    const layerY: Record<ExplodedLayerId, number> = {
      'base-map': 0,
      'users-per-neighbourhood': EXPLODED_3D_LAYER_SPACING,
      routes: EXPLODED_3D_LAYER_SPACING * 2,
      'network-strength': EXPLODED_3D_LAYER_SPACING * 3,
      'house-clusters': EXPLODED_3D_LAYER_SPACING * 4,
    };

    const pickMeshes: THREE.Mesh[] = [];
    const structureMeshesGroup = new Map<ExplodedLayerId, THREE.Group>();
    const guidePostsGroup = new THREE.Group();
    stackGroup.add(guidePostsGroup);

    const inspectionGroup = new THREE.Group();
    inspectionGroup.visible = false;
    stackGroup.add(inspectionGroup);

    // Subtle ground contact shadow disc below Plane 01
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sctx = shadowCanvas.getContext('2d');
    if (sctx) {
      const grad = sctx.createRadialGradient(128, 128, 16, 128, 128, 124);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
      grad.addColorStop(0.7, 'rgba(0, 0, 0, 0.24)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, 256, 256);
    }
    const groundShadowTex = new THREE.CanvasTexture(shadowCanvas);
    groundShadowTex.colorSpace = THREE.SRGBColorSpace;
    const groundShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 13.5),
      new THREE.MeshBasicMaterial({
        map: groundShadowTex,
        transparent: true,
        depthWrite: false,
      }),
    );
    groundShadowMesh.rotation.x = -Math.PI / 2;
    groundShadowMesh.position.y = -0.22;
    stackGroup.add(groundShadowMesh);

    APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def, idx) => {
      const canvas = layerTopCanvases[def.id];
      canvas.width = 1024;
      canvas.height = 1024;

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAniso;
      layerTopTextures[def.id] = tex;

      const grp = layerGroups[def.id];
      grp.position.y = idx * EXPLODED_3D_LAYER_SPACING;
      stackGroup.add(grp);

      const structGrp = new THREE.Group();
      structureMeshesGroup.set(def.id, structGrp);
      grp.add(structGrp);

      // Solid opaque architectural stone-slate plinth for all 5 cartographic layers
      layerSlabMats[def.id] = new THREE.MeshStandardMaterial({
        color: def.id === 'base-map' ? 0x35383e : 0x2c2f35,
        roughness: 0.72,
        metalness: 0.08,
        transparent: false,
        opacity: 1,
      });

      layerTopMats[def.id] = new THREE.MeshStandardMaterial({
        map: tex,
        color: 0xffffff,
        transparent: false,
        roughness: 0.85,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });

      layerBorderMats[def.id] = new THREE.LineBasicMaterial({
        color: LAYER_ACCENT_HEX[def.id],
        transparent: true,
        opacity: 0.65,
      });
    });

    function rebuildSlabFrames() {
      const w = EXPLODED_3D_WORLD_WIDTH;
      const d = planeDepthRef.current;
      pickMeshes.length = 0;

      APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def) => {
        const structGrp = structureMeshesGroup.get(def.id);
        if (!structGrp) return;
        disposeObjectTree(structGrp);

        const thickness =
          def.id === 'base-map'
            ? EXPLODED_3D_BASE_THICKNESS
            : EXPLODED_3D_SLAB_THICKNESS;

        const slabGeo = new THREE.BoxGeometry(w, thickness, d);
        const slabMesh = new THREE.Mesh(slabGeo, layerSlabMats[def.id]);
        slabMesh.position.y = -thickness / 2;
        slabMesh.castShadow = !isSoftwareGl && def.id !== 'base-map';
        slabMesh.receiveShadow = !isSoftwareGl;
        slabMesh.userData.layerId = def.id;
        structGrp.add(slabMesh);

        const topGeo = new THREE.PlaneGeometry(w, d);
        const topMesh = new THREE.Mesh(topGeo, layerTopMats[def.id]);
        topMesh.rotation.x = -Math.PI / 2;
        topMesh.position.y = 0.004;
        topMesh.receiveShadow = !isSoftwareGl;
        topMesh.userData.layerId = def.id;
        structGrp.add(topMesh);
        pickMeshes.push(topMesh);

        const edgeGeo = new THREE.EdgesGeometry(slabGeo);
        const edgeLines = new THREE.LineSegments(edgeGeo, layerBorderMats[def.id]);
        edgeLines.position.y = -thickness / 2;
        structGrp.add(edgeLines);
      });

      // Faint WGS84 corner registration lines linking all 5 horizontal map slabs
      disposeObjectTree(guidePostsGroup);
      const stackMaxH = (EXPLODED_3D_LAYER_COUNT - 1) * EXPLODED_3D_LAYER_SPACING + 0.12;
      const postMat = new THREE.LineDashedMaterial({
        color: 0x9aa0a6,
        dashSize: 0.14,
        gapSize: 0.14,
        transparent: true,
        opacity: 0.3,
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
      const spineHeight = stackMaxH + 0.45;
      const spineGeo = new THREE.CylinderGeometry(0.024, 0.024, spineHeight, 10);
      const spineMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xe8eaed,
        emissiveIntensity: 0.35,
        roughness: 0.2,
      });
      const spine = new THREE.Mesh(spineGeo, spineMat);
      spine.position.y = spineHeight / 2;
      inspectionGroup.add(spine);

      const ringGeo = new THREE.RingGeometry(0.14, 0.24, 28);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
      });
      const baseRing = new THREE.Mesh(ringGeo, ringMat);
      baseRing.rotation.x = -Math.PI / 2;
      baseRing.position.y = 0.025;
      inspectionGroup.add(baseRing);

      const headBall = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 16, 16),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xe8eaed,
          emissiveIntensity: 0.45,
          roughness: 0.2,
        }),
      );
      headBall.position.y = spineHeight;
      inspectionGroup.add(headBall);
    }

    function repaintAllSurfaces() {
      const snap = baseMapSnapshotRef.current;
      const b = boundsRef.current;
      const w = EXPLODED_3D_WORLD_WIDTH;
      const d = planeDepthRef.current;

      paintBaseMapTexture(layerTopCanvases['base-map'], snap);
      layerTopTextures['base-map'].needsUpdate = true;

      paintNeighbourhoodTexture(layerTopCanvases['users-per-neighbourhood'], snap);
      layerTopTextures['users-per-neighbourhood'].needsUpdate = true;

      paintRoutesSurfaceTexture(
        layerTopCanvases.routes,
        snap,
        routesGeoJsonRef.current,
        b,
        w,
        d,
      );
      layerTopTextures.routes.needsUpdate = true;

      paintNetworkSurfaceTexture(
        layerTopCanvases['network-strength'],
        snap,
        networkGeoJsonRef.current,
        b,
        w,
        d,
      );
      layerTopTextures['network-strength'].needsUpdate = true;

      paintHouseClustersSurfaceTexture(
        layerTopCanvases['house-clusters'],
        snap,
        houseClustersGeoJsonRef.current,
        b,
        w,
        d,
      );
      layerTopTextures['house-clusters'].needsUpdate = true;

      requestRender();
    }

    function rebuildGeometryForData() {
      rebuildSlabFrames();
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
      inspectionGroup.position.set(xz.x, 0, xz.z);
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

      const netCount = networkGeoJsonRef.current.features.length;
      const hcCount = houseClustersGeoJsonRef.current.features.length;
      const getSublabel = (id: ExplodedLayerId): string => {
        switch (id) {
          case 'base-map':
            return 'Terrain foundation';
          case 'users-per-neighbourhood':
            return 'No dataset';
          case 'routes':
            return routeSegmentCountRef.current > 0
              ? `${routeSegmentCountRef.current} tracks`
              : 'Empty';
          case 'network-strength':
            return netCount > 0 ? `${netCount} pts` : 'Empty';
          case 'house-clusters':
            return hcCount > 0
              ? `${houseClusterCountRef.current || hcCount} nodes`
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
      const safeTop = 76;
      const safeBottom = Math.max(safeTop + 120, viewH - 220);
      const minGap = 28;

      const placed: ProjectedEdgeCallout[] = [];
      for (const item of raw) {
        let cy = Math.max(safeTop, Math.min(safeBottom, item.y));
        if (placed.length > 0) {
          const prevY = placed[placed.length - 1].y;
          if (cy < prevY + minGap) {
            cy = Math.min(safeBottom, prevY + minGap);
          }
        }
        const clampedX = Math.max(120, Math.min(viewW - 10, item.x + 8));
        placed.push({
          ...item,
          x: clampedX,
          y: cy,
          alignRightEdge: clampedX >= viewW - 140,
        });
      }
      return placed;
    }

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let lastTimeMs = performance.now();
    let activeResetTarget: ReturnType<typeof computeDefaultOrbitCameraConfig> | null =
      null;
    let calloutFrameSkip = 0;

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

        const selectedIdx = selectedLayerIdRef.current
          ? APPROVED_EXPLODED_LAYER_DEFINITIONS.findIndex(
              (l) => l.id === selectedLayerIdRef.current,
            )
          : -1;
        const focusedIdx = selectedIdx >= 0 ? selectedIdx : null;

        APPROVED_EXPLODED_LAYER_DEFINITIONS.forEach((def, idx) => {
          const grp = layerGroups[def.id];
          const isVis = layerVisibilityRef.current[def.id];
          grp.visible = isVis;

          const targetY = computeStackLayerY(idx, focusedIdx);
          const nextY = THREE.MathUtils.damp(layerY[def.id], targetY, 9, dt);
          if (Math.abs(nextY - targetY) > 0.002) {
            needsMoreFrames = true;
          }
          layerY[def.id] = nextY;
          grp.position.y = nextY;

          const isSelected = selectedLayerIdRef.current === def.id;
          const borderMat = layerBorderMats[def.id];
          borderMat.color.setHex(
            isSelected ? 0xffffff : LAYER_ACCENT_HEX[def.id],
          );
          borderMat.opacity = isSelected ? 0.98 : 0.6;

          // Keep all terrain slabs solid & legible; gently dim unfocused siblings when one layer is isolated
          const topMat = layerTopMats[def.id];
          topMat.color.setHex(
            focusedIdx === null || isSelected ? 0xffffff : 0xb8bec6,
          );
        });

        if (activeResetTarget) {
          _vec3A.set(...activeResetTarget.position);
          _vec3B.set(...activeResetTarget.target);
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _vec3A.x, 8, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _vec3A.y, 8, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _vec3A.z, 8, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _vec3B.x, 8, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _vec3B.y, 8, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _vec3B.z, 8, dt);
          if (
            camera.position.distanceTo(_vec3A) < 0.025 &&
            controls.target.distanceTo(_vec3B) < 0.025
          ) {
            camera.position.copy(_vec3A);
            controls.target.copy(_vec3B);
            activeResetTarget = null;
          } else {
            needsMoreFrames = true;
          }
        }

        const controlsChanged = controls.update();
        if (controlsChanged) {
          needsMoreFrames = true;
        }

        renderer.render(scene, camera);

        calloutFrameSkip += 1;
        if (calloutFrameSkip % 2 === 1 || !needsMoreFrames) {
          const rect = renderer.domElement.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            setEdgeCallouts(projectLayerEdgeCallouts(rect.width, rect.height));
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
      camera.aspect = nextW / nextH;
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
      rebuildGeometryForData,
      repaintAllSurfaces,
      updateInspectionPin,
      triggerResetCamera: () => {
        const w = Math.max(320, mount.clientWidth || window.innerWidth);
        const h = Math.max(480, mount.clientHeight || window.innerHeight);
        activeResetTarget = computeDefaultOrbitCameraConfig(
          w,
          h,
          EXPLODED_3D_WORLD_WIDTH,
          planeDepthRef.current,
        );
        requestRender();
      },
      camera,
      controls,
      pickMeshes,
      layerY,
    };

    rebuildGeometryForData();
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
      Object.values(layerSlabMats).forEach((m) => m.dispose());
      Object.values(layerBorderMats).forEach((m) => m.dispose());
      groundShadowTex.dispose();
      if (scene.environment) scene.environment.dispose();
      renderer.dispose();
    };
  }, [cancelLongPress]);

  // Trigger geometry/data rebuild when GeoJSON or bounds update
  useEffect(() => {
    sceneHandlesRef.current?.rebuildGeometryForData();
  }, [bounds, routesGeoJson, networkGeoJson, houseClustersGeoJson]);

  // Repaint ALL 5 terrain-backed layer textures when MapLibre Terrain snapshot updates
  useEffect(() => {
    sceneHandlesRef.current?.repaintAllSurfaces();
  }, [baseMapSnapshot, baseMapSnapshotNonce]);

  // Trigger render when layer visibility or focus changes
  useEffect(() => {
    sceneHandlesRef.current?.requestRender();
  }, [layerVisibility, selectedLayerId]);

  // Update 3D crosshair inspection beacon position
  useEffect(() => {
    sceneHandlesRef.current?.updateInspectionPin();
  }, [inspectionCoords]);

  // Smooth Reset Orientation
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
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      );

      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(ndc, handles.camera);

      const visiblePickMeshes = handles.pickMeshes.filter((mesh) => {
        const lid = mesh.userData.layerId as ExplodedLayerId | undefined;
        return lid ? layerVisibilityRef.current[lid] : false;
      });
      const hits = raycaster.intersectObjects(visiblePickMeshes, false);

      if (hits.length > 0) {
        const preferred =
          selectedLayerIdRef.current !== null
            ? hits.find(
                (h) => h.object.userData.layerId === selectedLayerIdRef.current,
              ) ?? hits[0]
            : hits[0];
        return {
          layerId: preferred.object.userData.layerId as ExplodedLayerId,
          point: preferred.point,
        };
      }

      const fallbackY = selectedLayerIdRef.current
        ? handles.layerY[selectedLayerIdRef.current] ?? 0
        : 0;
      _rayPlane.constant = -fallbackY;
      if (raycaster.ray.intersectPlane(_rayPlane, _rayHit)) {
        return {
          layerId: selectedLayerIdRef.current ?? ('base-map' as ExplodedLayerId),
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
      performance.now() - down.timestamp < LONG_PRESS_DURATION_MS
    ) {
      const mount = mountRef.current;
      const handles = sceneHandlesRef.current;
      if (mount && handles) {
        const rect = mount.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1,
        );
        const raycaster = new THREE.Raycaster();
        raycaster.setFromCamera(ndc, handles.camera);
        const visiblePickMeshes = handles.pickMeshes.filter((mesh) => {
          const lid = mesh.userData.layerId as ExplodedLayerId | undefined;
          return lid ? layerVisibilityRef.current[lid] : false;
        });
        const hits = raycaster.intersectObjects(visiblePickMeshes, false);
        if (hits.length > 0) {
          const hitId = hits[0].object.userData.layerId as ExplodedLayerId;
          if (selectedLayerIdRef.current === hitId) {
            onExpandLayerRef.current(hitId);
          } else {
            onSelectLayerRef.current(hitId);
          }
        }
      }
    }

    if (down?.pointerId === event.pointerId) {
      pointerDownRef.current = null;
    }
  }

  return (
    <div
      data-exploded-3d-viewport
      aria-label="Interactive 3D Exploded Spatial Stack"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      className="fixed inset-0 z-10 overflow-hidden bg-[#202124] touch-none select-none"
    >
      <div
        ref={mountRef}
        data-testid="exploded-3d-canvas-host"
        className="h-full w-full touch-none"
      />

      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {edgeCallouts.map((tag) => {
          const isSelected = selectedLayerId === tag.layerId;
          return (
            <button
              key={`3d-edge-tag-${tag.layerId}`}
              type="button"
              data-testid={`exploded-3d-tag-${tag.layerId}`}
              onClick={(e) => {
                e.stopPropagation();
                if (selectedLayerId === tag.layerId) {
                  onExpandLayer(tag.layerId);
                } else {
                  onSelectLayer(tag.layerId);
                }
              }}
              style={{
                transform: `translate3d(${tag.x.toFixed(1)}px, ${tag.y.toFixed(1)}px, 0) ${
                  tag.alignRightEdge ? 'translateX(-100%)' : 'translateX(-10%)'
                } translateY(-50%)`,
              }}
              className={`pointer-events-auto fixed top-0 left-0 inline-flex min-h-[26px] items-center gap-1.5 rounded-[8px] border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap transition-colors ${
                isSelected
                  ? 'border-[#E8EAED] bg-[#3C4043] text-[#E8EAED] shadow-[0_2px_10px_rgba(0,0,0,0.45)]'
                  : 'border-[rgba(255,255,255,0.14)] bg-[#303134]/90 text-[#E8EAED]/90 hover:bg-[#3C4043]'
              }`}
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: LAYER_DOT_CSS[tag.layerId] }}
              />
              <span className="font-mono-tabular text-[#E8EAED]/65">
                0{tag.order}
              </span>
              <span>{tag.label}</span>
              <span className="hidden text-[9.5px] text-[#E8EAED]/60 min-[390px]:inline">
                · {tag.sublabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
