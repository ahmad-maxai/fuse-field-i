import { AlertTriangle, LocateOff, RefreshCw, X } from 'lucide-react';
import type {
  LocationError,
  LocationServiceStatus,
} from '../../services/locationService';

export interface LocationStatusPillProps {
  status: LocationServiceStatus;
  error: LocationError | null;
  dismissed: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}

/**
 * Compact, non-intrusive FIELD-I notice shown over the map only when real
 * device location requires user attention (denied, permanently denied,
 * location services disabled, or acquisition error/timeout).
 */
export function LocationStatusPill({
  status,
  error,
  dismissed,
  onRetry,
  onDismiss,
}: LocationStatusPillProps) {
  const shouldShow =
    !dismissed &&
    error !== null &&
    (status === 'permission-denied' ||
      status === 'permission-permanently-denied' ||
      status === 'services-disabled' ||
      status === 'error');

  if (!shouldShow || !error) {
    return null;
  }

  const isPermissionState =
    status === 'permission-denied' || status === 'permission-permanently-denied';
  const title =
    status === 'services-disabled'
      ? 'Location services off'
      : status === 'permission-permanently-denied'
        ? 'Location blocked in Settings'
        : status === 'permission-denied'
          ? 'Location permission needed'
          : error.code === 'timeout'
            ? 'GPS signal timeout'
            : 'Location unavailable';

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="location-status-notice"
      className="squircle-card pointer-events-auto fixed inset-x-3 top-[122px] z-20 mx-auto max-w-[360px] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] px-3 py-2.5 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-floating)] backdrop-blur-sm min-[412px]:top-[78px]"
    >
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden="true"
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]"
        >
          {isPermissionState || status === 'services-disabled' ? (
            <LocateOff className="h-3.5 w-3.5" strokeWidth={1.9} />
          ) : (
            <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.9} />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)]">
            {title}
          </p>
          <p className="mt-0.5 text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)]">
            {error.message}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <button
              type="button"
              data-testid="location-retry-btn"
              onClick={onRetry}
              className="inline-flex min-h-[30px] items-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
            >
              <RefreshCw className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          aria-label="Dismiss location notice"
          onClick={onDismiss}
          className="circle-control flex h-7 w-7 shrink-0 items-center justify-center text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary)] hover:text-[var(--clipmax-fg-primary)]"
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
