import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  type ExplodedLayerId,
} from '../../data/mapVisualConfig';
import {
  computeExplodedLayerStepPx,
  offsetScreenPointVertical,
  projectGeoJsonLinesToExplodedPlane,
  projectGeoJsonPointsToExplodedPlane,
  type ProjectedExplodedPoint,
  type ProjectedExplodedPolyline,
  type ProjectedGeoQuad,
  type ScreenPoint,
  type Wgs84MapProjector,
} from '../../services/spatialLayers';
import type { SessionRouteGeoJson } from '../../services/gpsRecording';
import type { NetworkStrengthGeoJson } from '../../services/networkMonitoring';
import type { HouseClusterGeoJson } from '../../services/houseClusters';

export interface AreaCoveredExplodedStackProps {
  explodedMode: boolean;
  pulledLayerId: ExplodedLayerId | null;
  projector: Wgs84MapProjector | null;
  projectedQuad: ProjectedGeoQuad | null;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  focusedLayerId: ExplodedLayerId | null;
  routesGeoJson: SessionRouteGeoJson;
  networkGeoJson: NetworkStrengthGeoJson;
  houseClustersGeoJson: HouseClusterGeoJson;
  routeSegmentCount: number;
  houseClusterCount: number;
  onPullOutLayer?: (layerId: ExplodedLayerId) => void;
  onSelectHouseCluster?: (featureId: string) => void;
}

function pointsToAttr(points: readonly ScreenPoint[]): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

function resolveNetworkTierFill(tier: unknown): string {
  switch (tier) {
    case 'strong':
      return '#34A853';
    case 'moderate':
      return '#FBBC04';
    case 'weak':
      return '#EA4335';
    case 'loss':
      return '#5F6368';
    default:
      return 'none';
  }
}

export function AreaCoveredExplodedStack({
  explodedMode,
  pulledLayerId,
  projector,
  projectedQuad,
  layerVisibility,
  focusedLayerId,
  routesGeoJson,
  networkGeoJson,
  houseClustersGeoJson,
  routeSegmentCount,
  houseClusterCount,
  onPullOutLayer,
  onSelectHouseCluster,
}: AreaCoveredExplodedStackProps) {
  // In full-size pulled-out mode, render the real MapLibre layer natively without SVG plane overlays
  if (!explodedMode || pulledLayerId !== null || !projectedQuad || !projector) {
    return null;
  }

  const viewportHeight =
    typeof window !== 'undefined' ? window.innerHeight : 844;
  const viewportWidth =
    typeof window !== 'undefined' ? window.innerWidth : 390;

  // Full-screen Exploded Mode enjoys larger vertical separation than docked drawer mode
  const baseStep = computeExplodedLayerStepPx(viewportHeight);
  const layerStepPx = Math.min(44, Math.round(baseStep * 1.45));

  const groundCorners: readonly ScreenPoint[] = [
    projectedQuad.nw,
    projectedQuad.ne,
    projectedQuad.se,
    projectedQuad.sw,
  ];

  // Dark #202124 void outside the WGS84 Base Map quad so Plane 1 cleanly frames live map imagery
  const outerVoidMaskPath = [
    `M 0 0 H ${viewportWidth} V ${viewportHeight} H 0 Z`,
    `M ${groundCorners[0].x.toFixed(1)} ${groundCorners[0].y.toFixed(1)}`,
    `L ${groundCorners[1].x.toFixed(1)} ${groundCorners[1].y.toFixed(1)}`,
    `L ${groundCorners[2].x.toFixed(1)} ${groundCorners[2].y.toFixed(1)}`,
    `L ${groundCorners[3].x.toFixed(1)} ${groundCorners[3].y.toFixed(1)} Z`,
  ].join(' ');

  const stackedLayers = APPROVED_EXPLODED_LAYER_DEFINITIONS.filter(
    (layer) => layer.id !== 'base-map',
  );

  const highestVisibleStackIndex = stackedLayers.reduce(
    (maxIdx, layer, idx) => (layerVisibility[layer.id] ? idx + 1 : maxIdx),
    0,
  );

  const projectedRoutes: ProjectedExplodedPolyline[] = layerVisibility.routes
    ? projectGeoJsonLinesToExplodedPlane(
        projector,
        routesGeoJson,
        2,
        layerStepPx,
      )
    : [];

  const projectedRoutePoints: ProjectedExplodedPoint[] = layerVisibility.routes
    ? projectGeoJsonPointsToExplodedPlane(
        projector,
        routesGeoJson,
        2,
        layerStepPx,
        'sessionId',
      )
    : [];

  const projectedNetworkPoints: ProjectedExplodedPoint[] =
    layerVisibility['network-strength']
      ? projectGeoJsonPointsToExplodedPlane(
          projector,
          networkGeoJson,
          3,
          layerStepPx,
          'measurementId',
        )
      : [];

  const projectedHouseNodes: ProjectedExplodedPoint[] =
    layerVisibility['house-clusters']
      ? projectGeoJsonPointsToExplodedPlane(
          projector,
          houseClustersGeoJson,
          4,
          layerStepPx,
          'featureId',
        )
      : [];

  const strokePrimary = 'rgba(232, 234, 237, 0.56)';
  const strokeSubtle = 'rgba(232, 234, 237, 0.2)';
  const fillPlane = 'rgba(48, 49, 52, 0.34)';
  const fillPlaneFocused = 'rgba(60, 64, 67, 0.54)';
  const fgColor = '#E8EAED';
  const mutedLineColor = '#9AA0A6';
  const bgSurface = '#303134';
  const clusterFill = '#3C4043';

  const getPlaneOpacity = (layerId: ExplodedLayerId): number => {
    if (!focusedLayerId) return 1;
    return focusedLayerId === layerId ? 1 : 0.35;
  };

  const visibleLayersForBadges = APPROVED_EXPLODED_LAYER_DEFINITIONS.map(
    (layer, idx) => ({
      layer,
      stackIndex: idx,
    }),
  ).filter((entry) => layerVisibility[entry.layer.id]);

  const placedBadges = [...visibleLayersForBadges]
    .reverse()
    .reduce<
      Array<{
        layer: (typeof APPROVED_EXPLODED_LAYER_DEFINITIONS)[number];
        anchorX: number;
        anchorY: number;
      }>
    >((acc, entry) => {
      const offsetY = -entry.stackIndex * layerStepPx;
      const rawX = projectedQuad.nw.x + 8;
      const anchorX = Math.max(14, Math.min(viewportWidth - 220, rawX));
      const maxBottomY = Math.max(220, viewportHeight - 190);
      const rawY = Math.min(maxBottomY, projectedQuad.nw.y + offsetY - 12);
      const minY = acc.length > 0 ? acc[acc.length - 1].anchorY + 28 : 74;
      const anchorY = Math.max(minY, rawY);
      acc.push({ layer: entry.layer, anchorX, anchorY });
      return acc;
    }, []);

  const getLayerBadgeSublabel = (layerId: ExplodedLayerId): string => {
    switch (layerId) {
      case 'base-map':
        return 'WGS84 surface';
      case 'users-per-neighbourhood':
        return 'No verified dataset';
      case 'routes':
        return routeSegmentCount > 0
          ? `${routeSegmentCount} ${routeSegmentCount === 1 ? 'track' : 'tracks'}`
          : 'No tracks';
      case 'network-strength':
        return projectedNetworkPoints.length > 0
          ? `${projectedNetworkPoints.length} measured`
          : 'No telemetry';
      case 'house-clusters': {
        const totalNodes = projectedHouseNodes.length;
        if (totalNodes === 0) return 'No P.U. obs';
        return houseClusterCount > 0
          ? `${houseClusterCount} clusters · unverified`
          : `${totalNodes} ungrouped`;
      }
    }
  };

  const networkStemStride =
    projectedNetworkPoints.length > 48
      ? Math.ceil(projectedNetworkPoints.length / 48)
      : 1;

  return (
    <div
      data-area-covered-exploded-stack
      aria-label="Exploded Mode 5-layer geographic stack"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      <svg className="h-full w-full" aria-hidden="true">
        {/* Dark #202124 spatial framing outside the live WGS84 Base Map quad */}
        <path
          d={outerVoidMaskPath}
          fillRule="evenodd"
          fill={layerVisibility['base-map'] ? 'rgba(32, 33, 36, 0.84)' : '#202124'}
        />

        {/* Layer 1: Base Map ground boundary + clickable region */}
        <polygon
          points={pointsToAttr(groundCorners)}
          fill={
            layerVisibility['base-map']
              ? 'transparent'
              : 'rgba(48, 49, 52, 0.25)'
          }
          stroke={focusedLayerId === 'base-map' ? fgColor : strokePrimary}
          strokeWidth={focusedLayerId === 'base-map' ? 2 : 1.4}
          opacity={getPlaneOpacity('base-map')}
          onClick={
            onPullOutLayer ? () => onPullOutLayer('base-map') : undefined
          }
          className={onPullOutLayer ? 'pointer-events-auto cursor-pointer' : undefined}
        />

        {/* Corner vertical alignment guides tying all 5 planes to the same WGS84 extent */}
        {highestVisibleStackIndex > 0
          ? groundCorners.map((corner, idx) => (
              <line
                key={`exploded-guide-${idx}`}
                x1={corner.x}
                y1={corner.y}
                x2={corner.x}
                y2={corner.y - highestVisibleStackIndex * layerStepPx}
                stroke={strokeSubtle}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ))
          : null}

        {/* Layers 2..5 physical geographic planes + aligned WGS84 features */}
        {stackedLayers.map((layer, idx) => {
          if (!layerVisibility[layer.id]) return null;
          const stackIndex = idx + 1;
          const isFocused = focusedLayerId === layer.id;
          const planeOpacity = getPlaneOpacity(layer.id);
          const shiftedCorners = groundCorners.map((pt) =>
            offsetScreenPointVertical(pt, stackIndex, layerStepPx),
          );

          return (
            <g key={layer.id} opacity={planeOpacity}>
              <polygon
                points={pointsToAttr(shiftedCorners)}
                fill={isFocused ? fillPlaneFocused : fillPlane}
                stroke={isFocused ? fgColor : strokePrimary}
                strokeWidth={isFocused ? 1.8 : 1.1}
                onClick={
                  onPullOutLayer ? () => onPullOutLayer(layer.id) : undefined
                }
                className={
                  onPullOutLayer
                    ? 'pointer-events-auto cursor-pointer'
                    : undefined
                }
              />

              {projectedQuad.gridLines.map(([a, b], lineIdx) => {
                const sa = offsetScreenPointVertical(a, stackIndex, layerStepPx);
                const sb = offsetScreenPointVertical(b, stackIndex, layerStepPx);
                return (
                  <line
                    key={`grid-${layer.id}-${lineIdx}`}
                    x1={sa.x}
                    y1={sa.y}
                    x2={sb.x}
                    y2={sb.y}
                    stroke={strokeSubtle}
                    strokeWidth={0.8}
                  />
                );
              })}

              {shiftedCorners.map((pt, ptIdx) => (
                <circle
                  key={`corner-${layer.id}-${ptIdx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isFocused ? 2.6 : 1.8}
                  fill={fgColor}
                />
              ))}

              {/* Layer 2: Users per Neighbourhood honest unavailable cue */}
              {layer.id === 'users-per-neighbourhood' ? (
                <text
                  x={projectedQuad.center.x}
                  y={projectedQuad.center.y - stackIndex * layerStepPx + 4}
                  textAnchor="middle"
                  fill="rgba(232, 234, 237, 0.56)"
                  fontSize="10.5"
                  fontWeight="500"
                >
                  No verified neighbourhood dataset
                </text>
              ) : null}

              {/* Layer 3: Routes */}
              {layer.id === 'routes' ? (
                <g data-exploded-layer="routes">
                  {projectedRoutes.map((route) => {
                    const isActive = route.sessionStatus === 'active';
                    return (
                      <g key={route.id}>
                        <line
                          x1={route.groundStart.x}
                          y1={route.groundStart.y}
                          x2={route.elevatedStart.x}
                          y2={route.elevatedStart.y}
                          stroke={strokeSubtle}
                          strokeWidth={1}
                          strokeDasharray="2 2"
                        />
                        <line
                          x1={route.groundEnd.x}
                          y1={route.groundEnd.y}
                          x2={route.elevatedEnd.x}
                          y2={route.elevatedEnd.y}
                          stroke={strokeSubtle}
                          strokeWidth={1}
                          strokeDasharray="2 2"
                        />
                        <polyline
                          points={pointsToAttr(route.points)}
                          fill="none"
                          stroke="rgba(32,33,36,0.88)"
                          strokeWidth={5}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <polyline
                          points={pointsToAttr(route.points)}
                          fill="none"
                          stroke={isActive ? fgColor : mutedLineColor}
                          strokeWidth={isActive ? 3 : 2.4}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeDasharray={route.interrupted ? '4 3' : undefined}
                        />
                      </g>
                    );
                  })}

                  {projectedRoutePoints.map((pt, pIdx) => (
                    <g key={`rpt-${pt.id}-${pIdx}`}>
                      <line
                        x1={pt.ground.x}
                        y1={pt.ground.y}
                        x2={pt.elevated.x}
                        y2={pt.elevated.y}
                        stroke={strokeSubtle}
                        strokeWidth={0.9}
                        strokeDasharray="2 2"
                      />
                      <circle
                        cx={pt.elevated.x}
                        cy={pt.elevated.y}
                        r={3.8}
                        fill={fgColor}
                        stroke={bgSurface}
                        strokeWidth={1.6}
                      />
                    </g>
                  ))}
                </g>
              ) : null}

              {/* Layer 4: Network Strength */}
              {layer.id === 'network-strength' ? (
                <g data-exploded-layer="network-strength">
                  {projectedNetworkPoints.map((pt, nIdx) => {
                    const tier = pt.properties.signalTier;
                    const fill = resolveNetworkTierFill(tier);
                    const isUnmeasured = tier === 'unmeasured' || fill === 'none';
                    return (
                      <g key={pt.id}>
                        {nIdx % networkStemStride === 0 ? (
                          <line
                            x1={pt.ground.x}
                            y1={pt.ground.y}
                            x2={pt.elevated.x}
                            y2={pt.elevated.y}
                            stroke={strokeSubtle}
                            strokeWidth={0.75}
                            strokeDasharray="2 2"
                          />
                        ) : null}
                        <circle
                          cx={pt.elevated.x}
                          cy={pt.elevated.y}
                          r={isUnmeasured ? 4 : 5}
                          fill={isUnmeasured ? 'transparent' : fill}
                          stroke={isUnmeasured ? mutedLineColor : bgSurface}
                          strokeWidth={1.6}
                        />
                      </g>
                    );
                  })}
                </g>
              ) : null}

              {/* Layer 5: House Clusters (P.U. observations only) */}
              {layer.id === 'house-clusters' ? (
                <g data-exploded-layer="house-clusters">
                  {projectedHouseNodes.map((node) => {
                    const kind = node.properties.featureKind;
                    const label =
                      typeof node.properties.markerLabel === 'string'
                        ? node.properties.markerLabel
                        : '';
                    const obsCount =
                      typeof node.properties.puObservationCount === 'number'
                        ? node.properties.puObservationCount
                        : 1;
                    const focusedNode = Boolean(node.properties.isFocused);
                    const isCluster = kind === 'observation-cluster';
                    const isUngrouped = kind === 'ungrouped-observation';
                    const radius = isCluster
                      ? Math.min(20, 12 + obsCount * 1.1)
                      : 9.5;

                    return (
                      <g key={node.id}>
                        <line
                          x1={node.ground.x}
                          y1={node.ground.y}
                          x2={node.elevated.x}
                          y2={node.elevated.y}
                          stroke={strokePrimary}
                          strokeWidth={1}
                          strokeDasharray="2 2"
                        />
                        <circle
                          cx={node.ground.x}
                          cy={node.ground.y}
                          r={2.2}
                          fill={fgColor}
                        />
                        <circle
                          cx={node.elevated.x}
                          cy={node.elevated.y}
                          r={radius}
                          fill={
                            isCluster ? clusterFill : 'rgba(60, 64, 67, 0.45)'
                          }
                          stroke={focusedNode ? fgColor : strokePrimary}
                          strokeWidth={focusedNode ? 2.6 : 1.8}
                          strokeDasharray={isUngrouped ? '3 2' : undefined}
                        />
                        {isCluster && label ? (
                          <text
                            x={node.elevated.x}
                            y={node.elevated.y + 4}
                            textAnchor="middle"
                            fill="#E8EAED"
                            fontSize="11"
                            fontWeight="600"
                            fontFamily="'JetBrains Mono', monospace"
                          >
                            {label}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>

      {/* Interactive hit targets for elevated House Cluster nodes */}
      {layerVisibility['house-clusters'] && onSelectHouseCluster
        ? projectedHouseNodes.map((node) => {
            const radius =
              node.properties.featureKind === 'observation-cluster' ? 18 : 14;
            return (
              <button
                key={`hc-hit-${node.id}`}
                type="button"
                aria-label={`Inspect P.U. cluster node ${node.id}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectHouseCluster(node.id);
                }}
                style={{
                  left: `${(node.elevated.x - radius).toFixed(1)}px`,
                  top: `${(node.elevated.y - radius).toFixed(1)}px`,
                  width: `${radius * 2}px`,
                  height: `${radius * 2}px`,
                }}
                className="pointer-events-auto fixed rounded-full bg-transparent focus-visible:outline-2 focus-visible:outline-[#E8EAED]"
              />
            );
          })
        : null}

      {/* Interactive plane labels along NW edges (tapping expands/pulls out that layer) */}
      {placedBadges.map(({ layer, anchorX, anchorY }) => {
        const isFocused = focusedLayerId === layer.id;
        return (
          <button
            key={`exploded-badge-${layer.id}`}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onPullOutLayer?.(layer.id);
            }}
            style={{
              transform: `translate3d(${anchorX.toFixed(1)}px, ${anchorY.toFixed(1)}px, 0)`,
              opacity: getPlaneOpacity(layer.id),
            }}
            className={`pointer-events-auto fixed top-0 left-0 inline-flex min-h-[26px] items-center gap-1.5 rounded-[8px] border px-2.5 py-0.5 text-[10.5px] font-medium leading-tight transition-colors ${
              isFocused
                ? 'border-[rgba(232,234,237,0.72)] bg-[#3C4043] text-[#E8EAED]'
                : 'border-[rgba(255,255,255,0.12)] bg-[#303134]/95 text-[#E8EAED] hover:bg-[#3C4043]'
            }`}
          >
            <span className="font-mono-tabular text-[rgba(232,234,237,0.68)]">
              0{layer.order}
            </span>
            <span className="whitespace-nowrap">{layer.label}</span>
            <span className="hidden text-[9.5px] text-[rgba(232,234,237,0.64)] min-[360px]:inline">
              · {getLayerBadgeSublabel(layer.id)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
