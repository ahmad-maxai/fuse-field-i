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
import type { UiTheme } from '../../theme/tokens';

export interface AreaCoveredExplodedStackProps {
  explodedMode: boolean;
  projector: Wgs84MapProjector | null;
  projectedQuad: ProjectedGeoQuad | null;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  focusedLayerId: ExplodedLayerId | null;
  theme: UiTheme;
  routesGeoJson: SessionRouteGeoJson;
  networkGeoJson: NetworkStrengthGeoJson;
  houseClustersGeoJson: HouseClusterGeoJson;
  routeSegmentCount: number;
  houseClusterCount: number;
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
  projector,
  projectedQuad,
  layerVisibility,
  focusedLayerId,
  theme,
  routesGeoJson,
  networkGeoJson,
  houseClustersGeoJson,
  routeSegmentCount,
  houseClusterCount,
  onSelectHouseCluster,
}: AreaCoveredExplodedStackProps) {
  if (!explodedMode || !projectedQuad || !projector) {
    return null;
  }

  const isDark = theme === 'dark';
  const viewportHeight =
    typeof window !== 'undefined' ? window.innerHeight : 844;
  const viewportWidth =
    typeof window !== 'undefined' ? window.innerWidth : 390;
  const layerStepPx = computeExplodedLayerStepPx(viewportHeight);

  const groundCorners: readonly ScreenPoint[] = [
    projectedQuad.nw,
    projectedQuad.ne,
    projectedQuad.se,
    projectedQuad.sw,
  ];

  // Layers 2..5 stacked cleanly above Layer 1 (Base Map at offset = 0)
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

  const strokePrimary = isDark
    ? 'rgba(232, 234, 237, 0.56)'
    : 'rgba(32, 33, 36, 0.52)';
  const strokeSubtle = isDark
    ? 'rgba(232, 234, 237, 0.2)'
    : 'rgba(32, 33, 36, 0.18)';
  const fillPlane = isDark
    ? 'rgba(48, 49, 52, 0.24)'
    : 'rgba(255, 255, 255, 0.34)';
  const fillPlaneFocused = isDark
    ? 'rgba(60, 64, 67, 0.42)'
    : 'rgba(233, 236, 239, 0.54)';
  const fgColor = isDark ? '#E8EAED' : '#202124';
  const mutedLineColor = isDark ? '#9AA0A6' : '#5F6368';
  const bgSurface = isDark ? '#303134' : '#FFFFFF';
  const clusterFill = isDark ? '#3C4043' : '#202124';
  const clusterText = '#E8EAED';

  const getPlaneOpacity = (layerId: ExplodedLayerId): number => {
    if (!focusedLayerId) return 1;
    return focusedLayerId === layerId ? 1 : 0.32;
  };

  // Non-overlapping badge coordinates anchored to each visible plane's NW edge
  const visibleLayersForBadges = APPROVED_EXPLODED_LAYER_DEFINITIONS.map(
    (layer, idx) => ({
      layer,
      stackIndex: idx, // 0 = base-map, 1..4 = upper planes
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
      const anchorX = Math.max(12, Math.min(viewportWidth - 236, rawX));
      const maxBottomY = Math.max(180, viewportHeight - 250);
      const rawY = Math.min(maxBottomY, projectedQuad.nw.y + offsetY - 12);
      const minY = acc.length > 0 ? acc[acc.length - 1].anchorY + 25 : 74;
      const anchorY = Math.max(minY, rawY);
      acc.push({ layer: entry.layer, anchorX, anchorY });
      return acc;
    }, []);

  const getLayerBadgeSublabel = (layerId: ExplodedLayerId): string => {
    switch (layerId) {
      case 'base-map':
        return 'WGS84 ref';
      case 'users-per-neighbourhood':
        return 'No verified dataset';
      case 'routes':
        return routeSegmentCount > 0
          ? `${routeSegmentCount} ${routeSegmentCount === 1 ? 'track' : 'tracks'}`
          : 'No routes';
      case 'network-strength':
        return projectedNetworkPoints.length > 0
          ? `${projectedNetworkPoints.length} measured`
          : 'No located data';
      case 'house-clusters': {
        const totalNodes = projectedHouseNodes.length;
        if (totalNodes === 0) return 'No P.U. obs';
        return houseClusterCount > 0
          ? `${houseClusterCount} ${houseClusterCount === 1 ? 'cluster' : 'clusters'} · unverified`
          : `${totalNodes} ungrouped P.U.`;
      }
    }
  };

  // Thin network stem drop-lines when dense so geography stays clean
  const networkStemStride =
    projectedNetworkPoints.length > 48
      ? Math.ceil(projectedNetworkPoints.length / 48)
      : 1;

  return (
    <div
      data-area-covered-exploded-stack
      aria-label="Exploded Mode geographic spatial layers"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      <svg className="h-full w-full" aria-hidden="true">
        {/* Layer 1: Base Map ground boundary (zOffset = 0) */}
        <polygon
          points={pointsToAttr(groundCorners)}
          fill="none"
          stroke={strokePrimary}
          strokeWidth={focusedLayerId === 'base-map' ? 1.8 : 1.2}
          strokeDasharray="4 4"
          opacity={getPlaneOpacity('base-map')}
        />

        {/* Corner vertical alignment guides tying all separated planes to Base Map WGS84 corners */}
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
                strokeDasharray="2 3"
              />
            ))
          : null}

        {/* Layers 2..5 planes + projected WGS84 geometry */}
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
              {/* Layer plane boundary */}
              <polygon
                points={pointsToAttr(shiftedCorners)}
                fill={isFocused ? fillPlaneFocused : fillPlane}
                stroke={isFocused ? fgColor : strokePrimary}
                strokeWidth={isFocused ? 1.8 : 1.1}
              />

              {/* Identical WGS84 3x3 graticule */}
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

              {/* Corner coordinate locks */}
              {shiftedCorners.map((pt, ptIdx) => (
                <circle
                  key={`corner-${layer.id}-${ptIdx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isFocused ? 2.6 : 1.8}
                  fill={fgColor}
                />
              ))}

              {/* Layer 3: Projected GPS Routes */}
              {layer.id === 'routes' ? (
                <g data-exploded-layer="routes">
                  {projectedRoutes.map((route) => {
                    const isActive = route.sessionStatus === 'active';
                    return (
                      <g key={route.id}>
                        {/* Drop anchors linking route start/end down to ground WGS84 coordinates */}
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
                          stroke={isDark ? 'rgba(32,33,36,0.85)' : 'rgba(255,255,255,0.8)'}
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

              {/* Layer 4: Projected Network Strength Measurements */}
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

              {/* Layer 5: Projected P.U.-based House Clusters */}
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
                            isCluster
                              ? clusterFill
                              : isDark
                                ? 'rgba(60, 64, 67, 0.45)'
                                : 'rgba(233, 236, 239, 0.72)'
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
                            fill={clusterText}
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

      {/* Interactive click targets for elevated House Cluster nodes in Exploded Mode */}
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
                className="pointer-events-auto fixed rounded-full bg-transparent focus-visible:outline-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
              />
            );
          })
        : null}

      {/* Geographically anchored layer badges aligned to each plane's NW edge */}
      {placedBadges.map(({ layer, anchorX, anchorY }) => {
        const isFocused = focusedLayerId === layer.id;
        return (
          <div
            key={`exploded-badge-${layer.id}`}
            style={{
              transform: `translate3d(${anchorX.toFixed(1)}px, ${anchorY.toFixed(1)}px, 0)`,
              opacity: getPlaneOpacity(layer.id),
            }}
            className={`fixed top-0 left-0 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-medium leading-tight shadow-[var(--clipmax-shadow-control)] ${
              isFocused
                ? 'border-[var(--clipmax-fg-primary)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)]'
                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] text-[var(--clipmax-fg-primary)]'
            }`}
          >
            <span className="font-mono-tabular text-[var(--clipmax-fg-muted)]">
              0{layer.order}
            </span>
            <span className="whitespace-nowrap">{layer.label}</span>
            <span className="hidden text-[9.5px] text-[var(--clipmax-fg-muted)] min-[360px]:inline">
              · {getLayerBadgeSublabel(layer.id)}
            </span>
          </div>
        );
      })}
    </div>
  );
}
