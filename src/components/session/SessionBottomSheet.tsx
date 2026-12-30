import { AlertCircle, RotateCcw, X } from 'lucide-react';
import type { SessionRecordingStatus } from '../../services/gpsRecording';
import type { SessionDateGroupData } from '../../services/sessionLifecycle';
import { DragHandle, FloatingScrollViewport } from '../ui';
import { SessionHistory } from './SessionHistory';
import { StartSessionButton } from './StartSessionButton';

export interface SessionBottomSheetProps {
  groups: readonly SessionDateGroupData[];
  totalCount: number;
  activeCount: number;
  recordingCount: number;
  pausedCount: number;
  draftCount: number;
  interruptedCount: number;
  totalSampleCount: number;
  totalNetworkCount?: number;
  isLoaded: boolean;
  storageError: string | null;
  nowMs: number;
  recordingStatusBySession: Readonly<Record<string, SessionRecordingStatus>>;
  sampleCountBySession: Readonly<Record<string, number>>;
  distanceBySession: Readonly<Record<string, number>>;
  onSelectSession: (sessionId: string) => void;
  onOpenNewSession: () => void;
  onRetryLoad?: () => void;
  onDismissStorageError?: () => void;
}

export function SessionBottomSheet({
  groups,
  totalCount,
  activeCount,
  recordingCount,
  pausedCount,
  draftCount,
  interruptedCount,
  totalSampleCount,
  totalNetworkCount = 0,
  isLoaded,
  storageError,
  nowMs,
  recordingStatusBySession,
  sampleCountBySession,
  distanceBySession,
  onSelectSession,
  onOpenNewSession,
  onRetryLoad,
  onDismissStorageError,
}: SessionBottomSheetProps) {
  const summaryParts: string[] = [];
  if (recordingCount > 0) summaryParts.push(`${recordingCount} recording`);
  else if (activeCount > 0) summaryParts.push(`${activeCount} active`);
  if (pausedCount > 0) summaryParts.push(`${pausedCount} paused`);
  if (draftCount > 0) summaryParts.push(`${draftCount} draft`);
  if (interruptedCount > 0) {
    summaryParts.push(`${interruptedCount} interrupted`);
  }
  if (totalSampleCount > 0) {
    summaryParts.push(
      `${totalSampleCount} GPS ${totalSampleCount === 1 ? 'pt' : 'pts'}`,
    );
  }
  if (totalNetworkCount > 0) {
    summaryParts.push(
      `${totalNetworkCount} net ${totalNetworkCount === 1 ? 'pt' : 'pts'}`,
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Fixed drag-handle region */}
      <div className="shrink-0 pt-2.5 pb-2">
        <DragHandle />
      </div>

      {/* Independently scrollable content area with scroll-edge fades */}
      <FloatingScrollViewport
        fadeSurface="dock"
        className="min-h-0 flex-1"
        contentClassName="px-3.5 pb-5 pt-1 min-[412px]:px-4"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <StartSessionButton onPress={onOpenNewSession} />

            {summaryParts.length > 0 ? (
              <p className="text-center text-[11.5px] font-medium text-[var(--clipmax-fg-muted)]">
                {summaryParts.join(' · ')}
              </p>
            ) : null}
          </div>

          {storageError ? (
            <div
              role="alert"
              className="squircle-card flex items-start gap-2.5 border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-primary)] px-3 py-2.5 text-[var(--clipmax-fg-primary)]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-medium leading-snug">
                  {storageError}
                </p>
                {onRetryLoad ? (
                  <button
                    type="button"
                    onClick={onRetryLoad}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-2.5 py-1 text-[11px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    <RotateCcw className="h-3 w-3" strokeWidth={2} />
                    <span>Retry</span>
                  </button>
                ) : null}
              </div>
              {onDismissStorageError ? (
                <button
                  type="button"
                  aria-label="Dismiss storage warning"
                  onClick={onDismissStorageError}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] hover:text-[var(--clipmax-fg-primary)]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              ) : null}
            </div>
          ) : null}

          {!isLoaded ? (
            <p className="py-6 text-center text-[12.5px] text-[var(--clipmax-fg-muted)]">
              Loading saved sessions…
            </p>
          ) : totalCount === 0 ? (
            <div className="squircle-card flex flex-col items-center gap-1 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-4 py-6 text-center">
              <p className="text-[13.5px] font-medium text-[var(--clipmax-fg-primary)]">
                No local sessions yet
              </p>
              <p className="text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)]">
                Create a session to record GPS positions locally on this device.
                Records are never deleted automatically.
              </p>
            </div>
          ) : (
            <SessionHistory
              groups={groups}
              nowMs={nowMs}
              recordingStatusBySession={recordingStatusBySession}
              sampleCountBySession={sampleCountBySession}
              distanceBySession={distanceBySession}
              onSelectSession={onSelectSession}
            />
          )}
        </div>
      </FloatingScrollViewport>
    </div>
  );
}
