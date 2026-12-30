import { X } from 'lucide-react';
import { formatCoordinates } from '../../services/fieldPins';
import type { InspectableHouseClusterItem } from '../../services/houseClusters';
import { formatSessionTimeOnly } from '../../services/sessionLifecycle';

export interface HouseClusterInspectionCardProps {
  item: InspectableHouseClusterItem;
  groupingRadiusMeters: number;
  sessionTitleResolver?: (sessionId: string) => string | null;
  onChangeGroupingRadius?: (radiusMeters: number) => void;
  onClose: () => void;
}

const RADIUS_PRESETS_METERS = [15, 20, 30] as const;

export function HouseClusterInspectionCard({
  item,
  groupingRadiusMeters,
  sessionTitleResolver,
  onChangeGroupingRadius,
  onClose,
}: HouseClusterInspectionCardProps) {
  if (item.kind === 'ungrouped-observation') {
    const sessionLabel = item.sessionId
      ? (sessionTitleResolver?.(item.sessionId) ?? 'Field session')
      : 'Unlinked session';

    return (
      <div
        role="dialog"
        aria-label="Ungrouped P.U. observation details"
        data-testid="house-cluster-inspection-card"
        className="squircle-card fixed inset-x-3 bottom-[calc(var(--safe-bottom)+172px)] z-30 mx-auto w-auto max-w-[368px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-4 py-3.5 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-[13.5px] font-semibold leading-snug">
              Ungrouped P.U. Observation
            </h3>
            <p className="truncate text-[11.5px] text-[var(--clipmax-fg-muted)]">
              {sessionLabel} · {formatSessionTimeOnly(item.recordedAt)}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close house cluster details"
            onClick={onClose}
            className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-full text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <p className="mt-2 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)]">
          {item.reasonLabel}
        </p>

        <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px]">
          <p>
            <span className="text-[var(--clipmax-fg-muted)]">
              Estimated P.U.:{' '}
            </span>
            <span className="font-mono-tabular font-semibold">
              ~{item.estimatedCount} (unverified)
            </span>
          </p>
          <p>
            <span className="text-[var(--clipmax-fg-muted)]">
              GPS accuracy:{' '}
            </span>
            <span className="font-mono-tabular font-medium">
              {item.accuracyMeters !== null
                ? `±${Math.round(item.accuracyMeters)} m`
                : 'Unknown'}
            </span>
          </p>
          <p className="col-span-2 truncate">
            <span className="text-[var(--clipmax-fg-muted)]">Position: </span>
            <span className="font-mono-tabular font-medium">
              {formatCoordinates(item.latitude, item.longitude)}
            </span>
          </p>
          <p className="col-span-2 truncate text-[10.5px] text-[var(--clipmax-fg-muted)]">
            Traceability · Obs {item.observationId} · Pin {item.pinId}
          </p>
        </div>
      </div>
    );
  }

  const timeSpanLabel =
    item.firstRecordedAt === item.lastRecordedAt
      ? formatSessionTimeOnly(item.lastRecordedAt)
      : `${formatSessionTimeOnly(item.firstRecordedAt)} – ${formatSessionTimeOnly(item.lastRecordedAt)}`;

  return (
    <div
      role="dialog"
      aria-label="House Cluster inspection details"
      data-testid="house-cluster-inspection-card"
      className="squircle-card fixed inset-x-3 bottom-[calc(var(--safe-bottom)+172px)] z-30 mx-auto w-auto max-w-[368px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-4 py-3.5 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-[13.5px] font-semibold leading-snug">
            {item.kind === 'observation-cluster'
              ? 'House Cluster'
              : 'Single P.U. Observation'}
          </h3>
          <p className="truncate text-[11.5px] text-[var(--clipmax-fg-muted)]">
            <span className="font-mono-tabular">{item.puObservationCount}</span>{' '}
            P.U.{' '}
            {item.puObservationCount === 1 ? 'observation' : 'observations'} ·{' '}
            <span className="font-mono-tabular">{item.sessionIds.length}</span>{' '}
            {item.sessionIds.length === 1 ? 'session' : 'sessions'} ·{' '}
            {timeSpanLabel}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close house cluster details"
          onClick={onClose}
          className="inline-flex min-h-[36px] min-w-[36px] shrink-0 items-center justify-center rounded-full text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px]">
        <p className="col-span-2">
          <span className="text-[var(--clipmax-fg-muted)]">
            Estimated P.U.:{' '}
          </span>
          <span className="font-mono-tabular font-semibold">
            ~{item.estimatedPuTotal} unverified
          </span>
          <span className="text-[var(--clipmax-fg-muted)]">
            {' '}
            (field estimate sum)
          </span>
        </p>

        <p>
          <span className="text-[var(--clipmax-fg-muted)]">
            P.U. observations:{' '}
          </span>
          <span className="font-mono-tabular font-medium">
            {item.puObservationCount}
          </span>
        </p>

        <p>
          <span className="text-[var(--clipmax-fg-muted)]">
            Possible revisits:{' '}
          </span>
          <span className="font-mono-tabular font-medium">
            {item.possibleRevisitCount}
          </span>
        </p>

        <p>
          <span className="text-[var(--clipmax-fg-muted)]">
            Observed spread:{' '}
          </span>
          <span className="font-mono-tabular font-medium">
            {item.observedSpreadMeters.toFixed(1)} m
          </span>
        </p>

        <p>
          <span className="text-[var(--clipmax-fg-muted)]">
            Mean GPS acc:{' '}
          </span>
          <span className="font-mono-tabular font-medium">
            {item.meanAccuracyMeters !== null
              ? `±${Math.round(item.meanAccuracyMeters)} m`
              : 'Unknown'}
          </span>
        </p>

        <p className="col-span-2 truncate">
          <span className="text-[var(--clipmax-fg-muted)]">Centroid: </span>
          <span className="font-mono-tabular font-medium">
            {formatCoordinates(item.centroidLatitude, item.centroidLongitude)}
          </span>
        </p>
      </div>

      {item.possibleRevisitCount > 0 ? (
        <p className="mt-2 text-[11px] leading-snug text-[var(--clipmax-fg-muted)]">
          Includes {item.possibleRevisitCount}{' '}
          {item.possibleRevisitCount === 1
            ? 'possible revisit'
            : 'possible revisits'}{' '}
          (co-located or overlapping GPS fixes). All raw observations remain
          preserved.
        </p>
      ) : null}

      {onChangeGroupingRadius ? (
        <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--clipmax-border-subtle)] pt-2">
          <span className="text-[11px] text-[var(--clipmax-fg-muted)]">
            Grouping radius
          </span>
          <div className="flex items-center gap-1 rounded-lg bg-[var(--clipmax-surface-primary)] p-0.5">
            {RADIUS_PRESETS_METERS.map((radius) => {
              const active = groupingRadiusMeters === radius;
              return (
                <button
                  key={radius}
                  type="button"
                  onClick={() => onChangeGroupingRadius(radius)}
                  className={`min-h-[28px] rounded-md px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-primary)] shadow-xs'
                      : 'text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
                  }`}
                >
                  {radius} m
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <p className="mt-2 truncate text-[10.5px] text-[var(--clipmax-fg-muted)]">
        Traceability · {item.memberPinIds.length}{' '}
        {item.memberPinIds.length === 1 ? 'pin' : 'pins'} · Obs{' '}
        {item.memberObservationIds.slice(0, 3).join(', ')}
        {item.memberObservationIds.length > 3
          ? ` (+${item.memberObservationIds.length - 3})`
          : ''}
      </p>
    </div>
  );
}
