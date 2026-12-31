import {
  APPROVED_EXPLODED_LAYER_DEFINITIONS,
  type ExplodedLayerId,
} from '../../data/mapVisualConfig';
import type { ProjectedGeoQuad, ScreenPoint } from '../../services/spatialLayers';
import type { UiTheme } from '../../theme/tokens';

export interface ExplodedSpatialStackProps {
  explodedOpen: boolean;
  projectedQuad: ProjectedGeoQuad | null;
  layerVisibility: Record<ExplodedLayerId, boolean>;
  focusedLayerId: ExplodedLayerId | null;
  theme: UiTheme;
  networkMeasurementCount?: number;
  houseClusterCount?: number;
  housePuPointCount?: number;
}

function pointsToPolygonAttr(points: readonly ScreenPoint[]): string {
  return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function ExplodedSpatialStack({
  explodedOpen,
  projectedQuad,
  layerVisibility,
  focusedLayerId,
  theme,
  networkMeasurementCount = 0,
  houseClusterCount = 0,
  housePuPointCount = 0,
}: ExplodedSpatialStackProps) {
  if (!explodedOpen || !projectedQuad) {
    return null;
  }

  const isDark = theme === 'dark';
  const viewportHeight =
    typeof window !== 'undefined' ? window.innerHeight : 844;
  const viewportWidth =
    typeof window !== 'undefined' ? window.innerWidth : 390;
  const layerStepPx = viewportHeight < 620 ? 18 : 28;

  const corners: readonly ScreenPoint[] = [
    projectedQuad.nw,
    projectedQuad.ne,
    projectedQuad.se,
    projectedQuad.sw,
  ];

  const stackedLayers = APPROVED_EXPLODED_LAYER_DEFINITIONS.filter(
    (layer) => layer.id !== 'base-map',
  );

  const highestVisibleIndex = stackedLayers.reduce(
    (maxIdx, layer, idx) => (layerVisibility[layer.id] ? idx + 1 : maxIdx),
    0,
  );

  const strokePrimary = isDark
    ? 'rgba(232, 234, 237, 0.56)'
    : 'rgba(32, 33, 36, 0.52)';
  const strokeSubtle = isDark
    ? 'rgba(232, 234, 237, 0.22)'
    : 'rgba(32, 33, 36, 0.2)';
  const fillNormal = isDark
    ? 'rgba(48, 49, 52, 0.24)'
    : 'rgba(255, 255, 255, 0.34)';
  const fillFocused = isDark
    ? 'rgba(60, 64, 67, 0.42)'
    : 'rgba(233, 236, 239, 0.56)';

  const visibleStackedEntries = stackedLayers
    .map((layer, idx) => ({ layer, stackIndex: idx + 1 }))
    .filter((entry) => layerVisibility[entry.layer.id]);

  // Compute non-overlapping badge Y coordinates descending from upper plane (05) to lower (02)
  const placedBadges = [...visibleStackedEntries]
    .reverse()
    .reduce<
      Array<{
        layer: (typeof stackedLayers)[number];
        anchorX: number;
        anchorY: number;
      }>
    >((acc, entry) => {
      const offsetY = -entry.stackIndex * layerStepPx;
      const rawX = projectedQuad.nw.x + 8;
      const anchorX = Math.max(14, Math.min(viewportWidth - 205, rawX));
      const maxBottomY = Math.max(160, viewportHeight - 280);
      const rawY = Math.min(maxBottomY, projectedQuad.nw.y + offsetY - 10);
      const minY = acc.length > 0 ? acc[acc.length - 1].anchorY + 24 : 76;
      const anchorY = Math.max(minY, rawY);
      acc.push({ layer: entry.layer, anchorX, anchorY });
      return acc;
    }, []);

  return (
    <div
      aria-label="Exploded Mode geographic spatial layers"
      className="pointer-events-none fixed inset-0 z-10 overflow-hidden"
    >
      <svg
        className="h-full w-full"
        aria-hidden="true"
      >
        {/* Base Map geographic reference boundary at ground level (zOffset = 0) */}
        <polygon
          points={pointsToPolygonAttr(corners)}
          fill="none"
          stroke={strokePrimary}
          strokeWidth={1.25}
          strokeDasharray="4 4"
        />

        {/* Vertical spatial correspondence guides connecting Base Map corners upward */}
        {highestVisibleIndex > 0
          ? corners.map((corner, cornerIdx) => (
              <line
                key={`guide-${cornerIdx}`}
                x1={corner.x}
                y1={corner.y}
                x2={corner.x}
                y2={corner.y - highestVisibleIndex * layerStepPx}
                stroke={strokeSubtle}
                strokeWidth={1}
                strokeDasharray="2 3"
              />
            ))
          : null}

        {/* Stacked layers 2..5 projected from identical WGS84 coordinates */}
        {stackedLayers.map((layer, idx) => {
          if (!layerVisibility[layer.id]) return null;
          const stackIndex = idx + 1;
          const offsetY = -stackIndex * layerStepPx;
          const isFocused = focusedLayerId === layer.id;

          const shiftedCorners = corners.map((pt) => ({
            x: pt.x,
            y: pt.y + offsetY,
          }));

          return (
            <g key={layer.id}>
              <polygon
                points={pointsToPolygonAttr(shiftedCorners)}
                fill={isFocused ? fillFocused : fillNormal}
                stroke={strokePrimary}
                strokeWidth={isFocused ? 1.8 : 1.15}
              />

              {/* Identical projected WGS84 graticule lines */}
              {projectedQuad.gridLines.map(([a, b], lineIdx) => (
                <line
                  key={`grid-${layer.id}-${lineIdx}`}
                  x1={a.x}
                  y1={a.y + offsetY}
                  x2={b.x}
                  y2={b.y + offsetY}
                  stroke={strokeSubtle}
                  strokeWidth={0.85}
                />
              ))}

              {/* Corner coordinate lock markers */}
              {shiftedCorners.map((pt, ptIdx) => (
                <circle
                  key={`anchor-${layer.id}-${ptIdx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={isFocused ? 2.8 : 2}
                  fill={isDark ? '#E8EAED' : '#202124'}
                />
              ))}
            </g>
          );
        })}
      </svg>

      {/* Geographically anchored layer badges aligned to each plane's NW edge */}
      {placedBadges.map(({ layer, anchorX, anchorY }) => {
        const isFocused = focusedLayerId === layer.id;

        return (
          <div
            key={`label-${layer.id}`}
            style={{
              transform: `translate3d(${anchorX.toFixed(1)}px, ${anchorY.toFixed(1)}px, 0)`,
            }}
            className={`fixed top-0 left-0 inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-tight shadow-[var(--clipmax-shadow-control)] backdrop-blur-sm ${
              isFocused
                ? 'border-[var(--clipmax-fg-primary)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)]'
                : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-dock)] text-[var(--clipmax-fg-primary)]'
            }`}
          >
            <span className="font-mono-tabular text-[var(--clipmax-fg-muted)]">
              0{layer.order}
            </span>
            <span className="whitespace-nowrap">{layer.label}</span>
            {isFocused ? (
              <span className="hidden text-[9.5px] text-[var(--clipmax-fg-muted)] min-[375px]:inline">
                ·{' '}
                {layer.id === 'network-strength' && networkMeasurementCount > 0
                  ? `${networkMeasurementCount} measured`
                  : layer.id === 'house-clusters' && houseClusterCount > 0
                    ? `${houseClusterCount} ${houseClusterCount === 1 ? 'cluster' : 'clusters'}`
                    : layer.id === 'house-clusters' && housePuPointCount > 0
                      ? `${housePuPointCount} ungrouped P.U.`
                      : layer.emptyState}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
