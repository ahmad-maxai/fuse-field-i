import { useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Camera,
  Clock,
  Layers,
  Map as MapIcon,
  MapPin,
  Navigation,
  Radio,
  Route,
  UserRound,
  X,
} from 'lucide-react';
import {
  formatAnalyticsDistance,
  formatLastActivityLabel,
  type AnalyticsSessionBreakdown,
} from '../../services/analyticsEngine';
import {
  formatSessionDuration,
  getSessionStatusLabel,
} from '../../services/sessionLifecycle';

export interface SessionAnalyticsOverlayProps {
  breakdown: AnalyticsSessionBreakdown;
  nowMs: number;
  onClose: () => void;
  onViewOnAreaCovered: (sessionId: string) => void;
  onViewRouteOnMap: (sessionId: string) => void;
  onOpenSessionDetail: (sessionId: string) => void;
}

export function SessionAnalyticsOverlay({
  breakdown,
  nowMs,
  onClose,
  onViewOnAreaCovered,
  onViewRouteOnMap,
  onOpenSessionDetail,
}: SessionAnalyticsOverlayProps) {
  const shouldReduceMotion = useReducedMotion();
  const { session, networkTierCounts } = breakdown;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const statusLabel = getSessionStatusLabel(session.status, session.interrupted);
  const lastActivityLabel = formatLastActivityLabel(
    breakdown.lastActivityAt,
    nowMs,
  );
  const hasRoute = breakdown.routeBounds !== null;

  const networkBuckets = [
    {
      id: 'strong',
      label: 'Strong',
      count: networkTierCounts.strong,
      dotColor: '#34A853',
    },
    {
      id: 'moderate',
      label: 'Moderate',
      count: networkTierCounts.moderate,
      dotColor: '#FBBC04',
    },
    {
      id: 'weak',
      label: 'Weak',
      count: networkTierCounts.weak,
      dotColor: '#EA4335',
    },
    {
      id: 'loss',
      label: 'Loss',
      count: networkTierCounts.loss,
      dotColor: '#5F6368',
    },
  ] as const;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${session.title} Analytics`}
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-3 pt-[calc(var(--safe-top)+14px)] pb-[calc(var(--safe-bottom)+14px)] backdrop-blur-[2px] sm:items-center"
      onClick={onClose}
    >
      <motion.section
        initial={
          shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.985 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1, transition: { duration: 0.14 } }
            : {
                opacity: 1,
                y: 0,
                scale: 1,
                transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
              }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0, transition: { duration: 0.12 } }
            : { opacity: 0, y: 10, scale: 0.985, transition: { duration: 0.14 } }
        }
        onClick={(event) => event.stopPropagation()}
        className="squircle-panel flex max-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-28px)] w-full max-w-[420px] flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--clipmax-border-subtle)] px-4 pt-3.5 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="font-mono-tabular flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-secondary)] text-[12px] font-semibold">
              {session.code}
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[15.5px] font-semibold leading-tight">
                {session.title}
              </h2>
              <p className="truncate text-[11.5px] text-[var(--clipmax-fg-muted)]">
                {statusLabel} · {lastActivityLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close session analytics"
            onClick={onClose}
            className="circle-control flex h-[40px] w-[40px] shrink-0 items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={2.1} aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="clipmax-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3.5">
          {/* Primary Session Metrics */}
          <div className="grid grid-cols-2 gap-2">
            <div className="squircle-card flex items-center gap-2.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-2.5">
              <Route className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-mono-tabular truncate text-[14px] font-semibold leading-tight">
                  {formatAnalyticsDistance(breakdown.distanceMeters)}
                </p>
                <p className="text-[10.5px] text-[var(--clipmax-fg-muted)]">
                  Distance
                </p>
              </div>
            </div>

            <div className="squircle-card flex items-center gap-2.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-2.5">
              <Clock className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-mono-tabular truncate text-[14px] font-semibold leading-tight">
                  {formatSessionDuration(breakdown.durationMs, {
                    includeSeconds: true,
                  })}
                </p>
                <p className="text-[10.5px] text-[var(--clipmax-fg-muted)]">
                  Field Time
                </p>
              </div>
            </div>

            <div className="squircle-card flex items-center gap-2.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-2.5">
              <MapIcon className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-mono-tabular truncate text-[14px] font-semibold leading-tight">
                  {breakdown.areasVisitedCount}
                </p>
                <p className="text-[10.5px] text-[var(--clipmax-fg-muted)]">
                  Areas Covered
                </p>
              </div>
            </div>

            <div className="squircle-card flex items-center gap-2.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-2.5">
              <Navigation
                className="h-4 w-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="font-mono-tabular truncate text-[14px] font-semibold leading-tight">
                  {breakdown.gpsSampleCount}
                </p>
                <p className="text-[10.5px] text-[var(--clipmax-fg-muted)]">
                  GPS Fixes ({breakdown.routeSegmentCount}{' '}
                  {breakdown.routeSegmentCount === 1 ? 'seg' : 'segs'})
                </p>
              </div>
            </div>
          </div>

          {/* Captures & Potential Users */}
          <section className="squircle-card border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <h3 className="text-[13px] font-semibold">
                  Field Captures
                </h3>
              </div>
              <span className="font-mono-tabular text-[12px] font-semibold">
                {breakdown.pinCount} total
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-[10px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-2 py-1.5">
                <p className="font-mono-tabular text-[13.5px] font-semibold">
                  {breakdown.waypointCount}
                </p>
                <p className="text-[10px] text-[var(--clipmax-fg-muted)]">
                  Waypoints
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-2 py-1.5">
                <p className="font-mono-tabular text-[13.5px] font-semibold">
                  {breakdown.observationCount}
                </p>
                <p className="text-[10px] text-[var(--clipmax-fg-muted)]">
                  Observations
                </p>
              </div>
              <div className="rounded-[10px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-2 py-1.5">
                <p className="font-mono-tabular text-[13.5px] font-semibold">
                  {breakdown.quickCaptureCount}
                </p>
                <p className="text-[10px] text-[var(--clipmax-fg-muted)]">
                  Quick Capture
                </p>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-[var(--clipmax-fg-muted)]">
              <span className="inline-flex items-center gap-1">
                <Camera className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {breakdown.photoCount}
                </span>{' '}
                photos
              </span>
              <span className="inline-flex items-center gap-1">
                <UserRound
                  className="h-3.5 w-3.5"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {breakdown.contactCount}
                </span>{' '}
                contacts
              </span>
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5" strokeWidth={1.85} aria-hidden="true" />
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {breakdown.puObservationCount}
                </span>{' '}
                P.U. obs
                {breakdown.estimatedPuTotalUnverified > 0
                  ? ` (~${breakdown.estimatedPuTotalUnverified} unverified)`
                  : ''}
              </span>
            </div>
          </section>

          {/* Network Intelligence */}
          <section className="squircle-card border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Radio className="h-4 w-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
                <h3 className="text-[13px] font-semibold">
                  Network Measurements
                </h3>
              </div>
              <span className="font-mono-tabular text-[12px] font-semibold">
                {breakdown.networkSampleCount} ({breakdown.locatedNetworkCount}{' '}
                located)
              </span>
            </div>

            {breakdown.networkSampleCount === 0 ? (
              <p className="mt-2 text-[11.5px] text-[var(--clipmax-fg-muted)]">
                No network signal records logged for this session yet.
              </p>
            ) : (
              <div className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
                {networkBuckets.map((bucket) => (
                  <div
                    key={bucket.id}
                    className="rounded-[10px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating)] px-1.5 py-1.5"
                  >
                    <div className="flex items-center justify-center gap-1">
                      <span
                        aria-hidden="true"
                        style={{ backgroundColor: bucket.dotColor }}
                        className="h-2 w-2 rounded-full"
                      />
                      <span className="font-mono-tabular text-[13px] font-semibold">
                        {bucket.count}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-[var(--clipmax-fg-muted)]">
                      {bucket.label}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer Actions */}
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--clipmax-border-subtle)] px-4 py-3">
          <button
            type="button"
            onClick={() => onViewOnAreaCovered(session.id)}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-3 text-[12.5px] font-medium whitespace-nowrap text-[var(--clipmax-cta-inverted-fg)] transition-opacity hover:opacity-90"
          >
            Area Covered
          </button>

          <button
            type="button"
            disabled={!hasRoute}
            onClick={() => onViewRouteOnMap(session.id)}
            className={`inline-flex min-h-[40px] flex-1 items-center justify-center rounded-full border px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors ${
              hasRoute
                ? 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]'
                : 'cursor-not-allowed border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-muted)] opacity-55'
            }`}
          >
            View Route
          </button>

          <button
            type="button"
            onClick={() => onOpenSessionDetail(session.id)}
            className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent px-3 text-[12.5px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-primary)]"
          >
            Open Session
          </button>
        </footer>
      </motion.section>
    </div>
  );
}
