import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  HardDrive,
  LocateFixed,
  MapPin,
  Pause,
  Pencil,
  Play,
  Settings,
  Square,
  X,
} from 'lucide-react';
import {
  formatDistanceMeters,
  getRecordingStatusLabel,
  type SessionRecordingStatus,
} from '../../services/gpsRecording';
import type { NativePermissionValue } from '../../services/nativeRecordingBridge';
import type { SessionTelemetrySummary } from '../../hooks/useSessionRecording';
import type {
  NetworkMonitorState,
  SessionNetworkSummary,
} from '../../hooks/useNetworkMonitoring';
import {
  formatConnectivityStateLabel,
  formatNetworkOperatorLabel,
  formatNetworkSignalSummary,
  formatNetworkTypeLabel,
} from '../../services/networkMonitoring';
import {
  computeSessionDurationMs,
  formatSessionDateTimeLabel,
  formatSessionDuration,
  formatSessionTimeOnly,
  type SessionRecord,
} from '../../services/sessionLifecycle';
import { FloatingScrollViewport } from '../ui';

export interface SessionDetailOverlayProps {
  session: SessionRecord;
  nowMs: number;
  recordingStatus: SessionRecordingStatus;
  recordingError: string | null;
  telemetry: SessionTelemetrySummary | null;
  backgroundSupported: boolean;
  backgroundPermission: NativePermissionValue;
  onClose: () => void;
  onRenameSession: (
    sessionId: string,
    nextTitle: string,
  ) => Promise<boolean> | boolean;
  onStartSession: (sessionId: string) => void;
  onPauseSession: (sessionId: string) => void;
  onResumeSession: (sessionId: string) => void;
  onCompleteSession: (sessionId: string) => void;
  onRetryRecordingPermission: (sessionId: string) => void;
  onOpenAppSettings: () => void;
  onViewRouteOnMap: (sessionId: string) => void;
  onViewAnalytics: () => void;
  overlaySupported?: boolean;
  overlayPermissionGranted?: boolean;
  isOverlayEnabled?: boolean;
  onToggleOverlay?: (sessionId: string, nextEnabled: boolean) => void;
  onRequestOverlayPermission?: () => void;
  onOpenQuickCapture?: (sessionId: string) => void;
  networkSummary?: SessionNetworkSummary | null;
  networkMonitorState?: NetworkMonitorState;
  onViewNetworkOnMap?: (sessionId: string) => void;
}

export function SessionDetailOverlay({
  session,
  nowMs,
  recordingStatus,
  recordingError,
  telemetry,
  backgroundSupported,
  backgroundPermission,
  onClose,
  onRenameSession,
  onStartSession,
  onPauseSession,
  onResumeSession,
  onCompleteSession,
  onRetryRecordingPermission,
  onOpenAppSettings,
  onViewRouteOnMap,
  onViewAnalytics,
  overlaySupported = false,
  overlayPermissionGranted = false,
  isOverlayEnabled = false,
  onToggleOverlay,
  onRequestOverlayPermission,
  onOpenQuickCapture,
  networkSummary = null,
  networkMonitorState = 'idle',
  onViewNetworkOnMap,
}: SessionDetailOverlayProps) {
  const shouldReduceMotion = useReducedMotion();
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(session.title);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const [showPrecisionDiagnostics, setShowPrecisionDiagnostics] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setIsEditing(false);
    setDraftTitle(session.title);
    setEditError(null);
    setShowPrecisionDiagnostics(false);
  }, [session.id, session.title]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (isEditing) {
          setIsEditing(false);
          setDraftTitle(session.title);
          setEditError(null);
        } else {
          onClose();
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isEditing, onClose, session.title]);

  function handleStartEdit() {
    setDraftTitle(session.title);
    setEditError(null);
    setIsEditing(true);
  }

  function handleCancelEdit() {
    setDraftTitle(session.title);
    setEditError(null);
    setIsEditing(false);
  }

  async function handleSubmitRename(event: FormEvent) {
    event.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setEditError('Session title cannot be empty.');
      return;
    }
    setIsSavingTitle(true);
    const saved = await onRenameSession(session.id, trimmed);
    setIsSavingTitle(false);
    if (saved) {
      setEditError(null);
      setIsEditing(false);
    } else {
      setEditError('Could not save the updated title locally.');
    }
  }

  const effectiveRecordingStatus: SessionRecordingStatus =
    session.status === 'active' && session.interrupted
      ? 'interrupted'
      : recordingStatus;
  const statusLabel = getRecordingStatusLabel(effectiveRecordingStatus);
  const durationMs = computeSessionDurationMs(session, nowMs);
  const showSeconds =
    session.status === 'active' ||
    (session.status === 'paused' && durationMs > 0);
  const durationText =
    session.status === 'draft' && durationMs === 0
      ? 'Not started'
      : formatSessionDuration(durationMs, { includeSeconds: showSeconds });
  const dateTimeLabel = formatSessionDateTimeLabel(
    session.startedAt ?? session.createdAt,
  );
  const sampleCount =
    telemetry?.sampleCount ?? session.linkedData.gpsSampleCount;
  const distanceMeters =
    telemetry?.distanceMeters ?? session.recordedDistanceMeters;
  const latestSample = telemetry?.latestSample ?? null;
  const needsBackgroundSetting =
    backgroundSupported &&
    backgroundPermission === 'denied' &&
    session.status === 'active';
  const networkSampleCount = networkSummary?.sampleCount ?? 0;
  const networkLocatedCount = networkSummary?.locatedCount ?? 0;
  const networkUnlocatedCount = networkSummary?.unlocatedCount ?? 0;
  const latestNetwork = networkSummary?.latest ?? null;
  const networkStateLabel = (() => {
    if (session.status === 'completed') return 'Completed';
    if (session.status === 'paused') return 'Paused';
    if (session.status === 'draft') return 'Not started';
    if (session.interrupted) return 'Interrupted';
    if (networkMonitorState === 'monitoring') return 'Monitoring';
    if (networkMonitorState === 'permission-denied') return 'Permission denied';
    if (networkMonitorState === 'error') return 'Error';
    return 'Idle';
  })();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${session.title} details`}
      onClick={onClose}
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-black/52 pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+20px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)]"
    >
      {/* Session Detail Card */}
      <motion.div
        onClick={(event) => event.stopPropagation()}
        initial={
          shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1, transition: { duration: 0.14 } }
            : {
                opacity: 1,
                scale: 1,
                y: 0,
                transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
              }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0, transition: { duration: 0.12 } }
            : {
                opacity: 0,
                scale: 0.96,
                y: 10,
                transition: { duration: 0.15, ease: 'easeIn' },
              }
        }
        className="squircle-panel flex max-h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-124px)] w-full max-w-[368px] flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        <FloatingScrollViewport
          fadeSurface="sheet"
          className="min-h-0 flex-auto"
          contentClassName="p-6"
        >
          {/* 1. Header — Session identity & inline rename */}
          {isEditing ? (
            <form onSubmit={handleSubmitRename} className="flex flex-col gap-2.5">
              <label
                htmlFor="session-rename-input"
                className="text-xs font-medium text-[var(--clipmax-fg-muted)]"
              >
                Rename session
              </label>
              <input
                ref={inputRef}
                id="session-rename-input"
                type="text"
                value={draftTitle}
                maxLength={80}
                onChange={(event) => {
                  setDraftTitle(event.target.value);
                  if (editError) setEditError(null);
                }}
                aria-invalid={editError ? 'true' : undefined}
                className="min-h-[44px] w-full rounded-xl border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-bg-main)] px-3 py-2 text-[15px] font-medium text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
              />
              {editError ? (
                <p
                  role="alert"
                  className="text-xs font-medium text-[var(--clipmax-fg-primary)]"
                >
                  {editError}
                </p>
              ) : null}
              <div className="flex items-center justify-end gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={isSavingTitle}
                  onClick={handleCancelEdit}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent px-4 py-1.5 text-xs font-medium text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary-hover)] hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] disabled:opacity-60"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingTitle}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-4 py-1.5 text-xs font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  <span>{isSavingTitle ? 'Saving…' : 'Save'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <h2
                  title={session.title}
                  className="truncate text-[21px] font-semibold leading-snug tracking-[-0.01em] text-[var(--clipmax-fg-primary)]"
                >
                  {session.title}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Edit session title"
                onClick={handleStartEdit}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-transparent text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
              >
                <Pencil className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
            </div>
          )}

          {/* 2. Date/time & explicit recording state */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono-tabular text-[13px] font-medium tracking-[0.02em] text-[var(--clipmax-fg-muted)]">
              {dateTimeLabel}
            </p>
            <span className="text-[12.5px] font-semibold text-[var(--clipmax-fg-primary)]">
              {statusLabel}
            </span>
          </div>

          {/* Interrupted / permission / GPS unavailable notice */}
          {effectiveRecordingStatus === 'interrupted' ? (
            <div
              role="status"
              className="squircle-card mt-3 flex items-start gap-2 border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-primary)] px-3 py-2.5"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <p className="text-[12px] leading-snug text-[var(--clipmax-fg-primary)]">
                {recordingError ??
                  'Recording was interrupted across an app restart or system stop. Recorded GPS samples are preserved — resume, pause, or end when ready.'}
              </p>
            </div>
          ) : effectiveRecordingStatus === 'permission-required' ||
            effectiveRecordingStatus === 'gps-unavailable' ? (
            <div
              role="alert"
              className="squircle-card mt-3 flex flex-col gap-2 border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-surface-primary)] px-3 py-2.5"
            >
              <div className="flex items-start gap-2">
                <LocateFixed
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <p className="text-[12px] leading-snug text-[var(--clipmax-fg-primary)]">
                  {recordingError ??
                    (effectiveRecordingStatus === 'permission-required'
                      ? 'Location permission is required to record genuine GPS samples.'
                      : 'GPS/location services are currently unavailable.')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onRetryRecordingPermission(session.id)}
                  className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-3 py-1 text-[11.5px] font-medium text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]"
                >
                  <span>
                    {effectiveRecordingStatus === 'permission-required'
                      ? 'Allow Location'
                      : 'Retry GPS'}
                  </span>
                </button>
                {backgroundSupported ? (
                  <button
                    type="button"
                    onClick={onOpenAppSettings}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent px-3 py-1 text-[11.5px] font-medium text-[var(--clipmax-fg-muted)] hover:bg-[var(--clipmax-bg-main)] hover:text-[var(--clipmax-fg-primary)]"
                  >
                    <Settings className="h-3 w-3" strokeWidth={2} />
                    <span>App Settings</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Honest background permission note on Android */}
          {needsBackgroundSetting ? (
            <div className="squircle-card mt-2.5 flex items-center justify-between gap-2 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-3 py-2">
              <p className="text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)]">
                Allow location &ldquo;all the time&rdquo; in Settings for
                locked-screen recording.
              </p>
              <button
                type="button"
                onClick={onOpenAppSettings}
                className="shrink-0 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-2.5 py-1 text-[11px] font-medium text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]"
              >
                Settings
              </button>
            </div>
          ) : null}

          {/* 3. Real timestamp-derived duration & GPS telemetry (only real values) */}
          <div className="mt-3.5 flex flex-col gap-1.5">
            <p className="text-[15px] leading-snug">
              <span className="text-[var(--clipmax-fg-muted)]">Duration: </span>
              <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                {durationText}
              </span>
            </p>
            <p className="text-[13px] leading-snug">
              <span className="text-[var(--clipmax-fg-muted)]">
                GPS samples:{' '}
              </span>
              <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                {sampleCount}
              </span>
            </p>
            {sampleCount > 0 ? (
              <p className="text-[13px] leading-snug">
                <span className="text-[var(--clipmax-fg-muted)]">
                  Distance:{' '}
                </span>
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {formatDistanceMeters(distanceMeters)}
                </span>
              </p>
            ) : null}
            {latestSample ? (
              <>
                {latestSample.accuracyMeters !== null ? (
                  <p className="text-[13px] leading-snug">
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Accuracy:{' '}
                    </span>
                    <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                      ±{Math.round(latestSample.accuracyMeters)} m
                    </span>
                  </p>
                ) : null}
                {latestSample.altitudeMeters !== null ? (
                  <p className="text-[13px] leading-snug">
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Altitude:{' '}
                    </span>
                    <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                      {Math.round(latestSample.altitudeMeters)} m
                    </span>
                  </p>
                ) : null}
                {latestSample.speedMps !== null ? (
                  <p className="text-[13px] leading-snug">
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Speed:{' '}
                    </span>
                    <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                      {latestSample.speedMps.toFixed(1)} m/s
                    </span>
                  </p>
                ) : null}
                <p className="text-[13px] leading-snug">
                  <span className="text-[var(--clipmax-fg-muted)]">
                    Last fix:{' '}
                  </span>
                  <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                    {formatSessionTimeOnly(latestSample.timestamp)}
                  </span>
                </p>
              </>
            ) : null}
            <p className="text-[13px] leading-snug">
              <span className="text-[var(--clipmax-fg-muted)]">Created: </span>
              <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                {formatSessionTimeOnly(session.createdAt)}
              </span>
            </p>
            {session.startedAt !== null ? (
              <p className="text-[13px] leading-snug">
                <span className="text-[var(--clipmax-fg-muted)]">Started: </span>
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {formatSessionTimeOnly(session.startedAt)}
                </span>
              </p>
            ) : null}
            {session.lastPausedAt !== null ? (
              <p className="text-[13px] leading-snug">
                <span className="text-[var(--clipmax-fg-muted)]">
                  Last paused:{' '}
                </span>
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {formatSessionTimeOnly(session.lastPausedAt)}
                </span>
              </p>
            ) : null}
            {session.completedAt !== null ? (
              <p className="text-[13px] leading-snug">
                <span className="text-[var(--clipmax-fg-muted)]">
                  Completed:{' '}
                </span>
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {formatSessionTimeOnly(session.completedAt)}
                </span>
              </p>
            ) : null}
            {session.endTimeLabel ? (
              <p className="text-[13px] leading-snug">
                <span className="text-[var(--clipmax-fg-muted)]">
                  Planned end:{' '}
                </span>
                <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                  {session.endTimeLabel}
                </span>
              </p>
            ) : null}
            {session.targetLabel ? (
              <p className="text-[13px] leading-snug">
                <span className="text-[var(--clipmax-fg-muted)]">Target: </span>
                <span className="font-medium text-[var(--clipmax-fg-primary)]">
                  {session.targetLabel}
                </span>
              </p>
            ) : null}
          </div>

          {/* 3b. Network monitoring summary (only genuine measured values) */}
          <div className="mt-4 flex flex-col gap-1.5 border-t border-[var(--clipmax-border-subtle)] pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-semibold text-[var(--clipmax-fg-primary)]">
                Network Monitoring
              </p>
              <span className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
                {networkStateLabel}
              </span>
            </div>
            <p className="text-[13px] leading-snug">
              <span className="text-[var(--clipmax-fg-muted)]">
                Measurements:{' '}
              </span>
              <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                {networkSampleCount}
              </span>
              {networkUnlocatedCount > 0 ? (
                <span className="text-[12px] text-[var(--clipmax-fg-muted)]">
                  {' '}
                  ({networkUnlocatedCount} without GPS)
                </span>
              ) : null}
            </p>
            {latestNetwork ? (
              <>
                <p className="text-[13px] leading-snug">
                  <span className="text-[var(--clipmax-fg-muted)]">
                    Network:{' '}
                  </span>
                  <span className="font-medium text-[var(--clipmax-fg-primary)]">
                    {formatNetworkTypeLabel(latestNetwork)}
                  </span>
                </p>
                <p className="text-[13px] leading-snug">
                  <span className="text-[var(--clipmax-fg-muted)]">
                    Signal:{' '}
                  </span>
                  <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                    {formatNetworkSignalSummary(latestNetwork)}
                  </span>
                </p>
                <p className="text-[13px] leading-snug">
                  <span className="text-[var(--clipmax-fg-muted)]">
                    Operator:{' '}
                  </span>
                  <span className="font-medium text-[var(--clipmax-fg-primary)]">
                    {formatNetworkOperatorLabel(latestNetwork.operatorName)}
                  </span>
                </p>
                <p className="text-[13px] leading-snug">
                  <span className="text-[var(--clipmax-fg-muted)]">
                    Connectivity:{' '}
                  </span>
                  <span className="font-medium text-[var(--clipmax-fg-primary)]">
                    {formatConnectivityStateLabel(latestNetwork)}
                  </span>
                </p>
                <p className="text-[13px] leading-snug">
                  <span className="text-[var(--clipmax-fg-muted)]">
                    Last measurement:{' '}
                  </span>
                  <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                    {formatSessionTimeOnly(latestNetwork.timestamp)}
                  </span>
                </p>
              </>
            ) : (
              <p className="text-[12px] leading-snug text-[var(--clipmax-fg-muted)]">
                No network measurements recorded for this session yet.
              </p>
            )}
          </div>

          {/* 3c. Collapsible Internal GPS Precision Diagnostics */}
          {telemetry && telemetry.diagnostics.totalRawFixes > 0 ? (
            <div className="mt-3.5 border-t border-[var(--clipmax-border-subtle)] pt-3">
              <button
                type="button"
                aria-expanded={showPrecisionDiagnostics}
                data-testid="session-precision-diagnostics-toggle"
                onClick={() => setShowPrecisionDiagnostics((prev) => !prev)}
                className="flex min-h-[34px] w-full items-center justify-between gap-2 text-left text-[12px] font-medium text-[var(--clipmax-fg-muted)] transition-colors hover:text-[var(--clipmax-fg-primary)]"
              >
                <span>
                  GPS Precision Diagnostics ({telemetry.diagnostics.acceptedCount}/
                  {telemetry.diagnostics.totalRawFixes} accepted)
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                    showPrecisionDiagnostics ? 'rotate-180' : 'rotate-0'
                  }`}
                  aria-hidden="true"
                />
              </button>
              {showPrecisionDiagnostics ? (
                <div
                  data-testid="session-precision-diagnostics-panel"
                  className="mt-2 space-y-2 rounded-xl border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-2.5 text-[11px]"
                >
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono-tabular">
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Accepted: {telemetry.diagnostics.acceptedCount}
                    </span>
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Uncertain: {telemetry.diagnostics.uncertainCount}
                    </span>
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Rejected: {telemetry.diagnostics.rejectedCount}
                    </span>
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Mode: {telemetry.diagnostics.primarySensorSupport}
                    </span>
                    <span className="text-[var(--clipmax-fg-muted)]">
                      Raw: {formatDistanceMeters(telemetry.diagnostics.rawPathDistanceMeters)}
                    </span>
                    <span className="text-[var(--clipmax-fg-primary)]">
                      Filtered: {formatDistanceMeters(telemetry.diagnostics.filteredRouteDistanceMeters)}
                    </span>
                  </div>
                  {Object.keys(telemetry.diagnostics.rejectionBreakdown).length > 0 ? (
                    <div className="border-t border-[var(--clipmax-border-subtle)] pt-1.5 text-[10.5px] text-[var(--clipmax-fg-muted)]">
                      {Object.entries(telemetry.diagnostics.rejectionBreakdown)
                        .map(([reason, count]) => `${reason}: ${count}`)
                        .join(' · ')}
                    </div>
                  ) : null}
                  <div className="max-h-[132px] space-y-1 overflow-y-auto border-t border-[var(--clipmax-border-subtle)] pt-1.5 font-mono-tabular text-[10px]">
                    {telemetry.diagnostics.entries
                      .slice(-6)
                      .reverse()
                      .map((entry) => (
                        <div
                          key={`${entry.sampleId ?? entry.index}-${entry.timestamp}`}
                          className="rounded-lg border border-[var(--clipmax-border-subtle)]/70 px-2 py-1"
                        >
                          <div className="flex items-center justify-between gap-1 text-[var(--clipmax-fg-primary)]">
                            <span>
                              {entry.validationState} · {entry.routeDecision}
                            </span>
                            <span>
                              {entry.accuracyMeters !== null
                                ? `±${Math.round(entry.accuracyMeters)}m`
                                : '±?'}
                            </span>
                          </div>
                          <p className="text-[var(--clipmax-fg-muted)]">
                            Raw {entry.rawLatitude.toFixed(5)}, {entry.rawLongitude.toFixed(5)} → {entry.smoothedLatitude.toFixed(5)}, {entry.smoothedLongitude.toFixed(5)}
                          </p>
                          <p className="text-[var(--clipmax-fg-muted)]">
                            Δ{entry.distanceDeltaMeters.toFixed(1)}m · {entry.impliedSpeedMps.toFixed(1)} m/s · {entry.movementState} ({entry.sensorSupport})
                            {entry.rejectionReason ? ` · ${entry.rejectionReason}` : ''}
                          </p>
                        </div>
                      ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* 4. Honest local persistence & recording mode */}
          <div className="mt-4 flex items-start gap-2.5 border-t border-[var(--clipmax-border-subtle)] pt-4">
            <HardDrive
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)]"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)]">
                Stored locally · Not synced
              </p>
              <p className="mt-0.5 text-[12px] leading-snug text-[var(--clipmax-fg-muted)]">
                {backgroundSupported
                  ? 'Uses Android foreground location service for continuous recording. Unsynchronized records are never deleted automatically.'
                  : 'Browser preview records in foreground only. Locked-screen recording requires the native Android app.'}
              </p>
            </div>
          </div>

          {/* 5. View on Map when genuine GPS route or network samples exist */}
          {sampleCount > 0 || (networkLocatedCount > 0 && onViewNetworkOnMap) ? (
            <div className="mt-4 flex flex-col gap-2">
              {sampleCount > 0 ? (
                <button
                  type="button"
                  onClick={() => onViewRouteOnMap(session.id)}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-4 py-2 text-[13.5px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                  <span>View Route on Map</span>
                </button>
              ) : null}
              {networkLocatedCount > 0 && onViewNetworkOnMap ? (
                <button
                  type="button"
                  onClick={() => onViewNetworkOnMap(session.id)}
                  className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent px-4 py-2 text-[13px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <MapPin className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                  <span>View Network on Map ({networkLocatedCount})</span>
                </button>
              ) : null}
            </div>
          ) : null}

          {/* 5b. Active-session Quick Capture & floating overlay controls */}
          {session.status === 'active' && onOpenQuickCapture ? (
            <div className="squircle-card mt-4 flex flex-col gap-2.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-[var(--clipmax-fg-primary)]">
                    Session Quick Capture
                  </p>
                  <p className="text-[11.5px] leading-snug text-[var(--clipmax-fg-muted)]">
                    Save a georeferenced note, contact, or photo.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="session-quick-capture-btn"
                  onClick={() => onOpenQuickCapture(session.id)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-3.5 text-[12px] font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)]"
                >
                  <Camera className="h-3.5 w-3.5" strokeWidth={1.9} />
                  <span>Capture</span>
                </button>
              </div>

              {onToggleOverlay ? (
                <div className="flex flex-col gap-2 border-t border-[var(--clipmax-border-subtle)] pt-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium text-[var(--clipmax-fg-primary)]">
                        Floating overlay button
                      </p>
                      <p className="text-[11px] leading-snug text-[var(--clipmax-fg-muted)]">
                        {overlaySupported
                          ? 'Draggable button displayed over other Android apps while this session is active.'
                          : 'System overlay over other apps is available in the native Android app.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isOverlayEnabled}
                      aria-label="Toggle floating Quick Capture overlay"
                      data-testid="session-overlay-toggle"
                      disabled={!overlaySupported && !isOverlayEnabled}
                      onClick={() => onToggleOverlay(session.id, !isOverlayEnabled)}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] disabled:opacity-45 ${
                        isOverlayEnabled
                          ? 'border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)]'
                          : 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-block h-5 w-5 rounded-full transition-transform ${
                          isOverlayEnabled
                            ? 'translate-x-6 bg-[var(--clipmax-cta-inverted-fg)]'
                            : 'translate-x-1 bg-[var(--clipmax-fg-muted)]'
                        }`}
                      />
                    </button>
                  </div>

                  {overlaySupported && !overlayPermissionGranted ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-2">
                      <p className="text-[11px] leading-snug text-[var(--clipmax-fg-muted)]">
                        Allow &ldquo;Display over other apps&rdquo; in Android Settings to show the floating button.
                      </p>
                      {onRequestOverlayPermission ? (
                        <button
                          type="button"
                          onClick={onRequestOverlayPermission}
                          className="shrink-0 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-bg-main)] px-2.5 py-1 text-[11px] font-medium text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]"
                        >
                          Allow
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* 6. Lifecycle actions */}
          <div className="mt-4 flex flex-col items-center gap-2.5">
            {session.status === 'draft' ? (
              <div className="flex w-full items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onStartSession(session.id)}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-5 py-2.5 text-[14px] font-semibold whitespace-nowrap text-[var(--clipmax-cta-inverted-fg)] transition-colors duration-150 hover:bg-[var(--clipmax-cta-inverted-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Play className="h-4 w-4 shrink-0" strokeWidth={2.2} />
                  <span>Start Session</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCompleteSession(session.id)}
                  className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-4 py-2.5 text-[13.5px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span>End</span>
                </button>
              </div>
            ) : null}

            {session.status === 'active' && session.interrupted ? (
              <>
                <button
                  type="button"
                  onClick={() => onResumeSession(session.id)}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-5 py-2.5 text-[14px] font-semibold whitespace-nowrap text-[var(--clipmax-cta-inverted-fg)] transition-colors duration-150 hover:bg-[var(--clipmax-cta-inverted-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Play className="h-4 w-4 shrink-0" strokeWidth={2.2} />
                  <span>Resume Recording</span>
                </button>
                <div className="flex w-full items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onPauseSession(session.id)}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-4 py-2 text-[13.5px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    <Pause className="h-3.5 w-3.5 shrink-0" strokeWidth={2.1} />
                    <span>Pause</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompleteSession(session.id)}
                    className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-4 py-2 text-[13.5px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                  >
                    <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                    <span>End Session</span>
                  </button>
                </div>
              </>
            ) : null}

            {session.status === 'active' && !session.interrupted ? (
              <div className="flex w-full items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onPauseSession(session.id)}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-5 py-2.5 text-[14px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Pause className="h-4 w-4 shrink-0" strokeWidth={2.1} />
                  <span>Pause</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCompleteSession(session.id)}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-5 py-2.5 text-[14px] font-semibold whitespace-nowrap text-[var(--clipmax-cta-inverted-fg)] transition-colors duration-150 hover:bg-[var(--clipmax-cta-inverted-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                  <span>End Session</span>
                </button>
              </div>
            ) : null}

            {session.status === 'paused' ? (
              <div className="flex w-full items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onResumeSession(session.id)}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-5 py-2.5 text-[14px] font-semibold whitespace-nowrap text-[var(--clipmax-cta-inverted-fg)] transition-colors duration-150 hover:bg-[var(--clipmax-cta-inverted-bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Play className="h-4 w-4 shrink-0" strokeWidth={2.2} />
                  <span>Resume</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCompleteSession(session.id)}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-5 py-2.5 text-[14px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
                >
                  <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                  <span>End Session</span>
                </button>
              </div>
            ) : null}

            {session.status === 'completed' ? (
              <button
                type="button"
                onClick={onViewAnalytics}
                className="inline-flex min-h-[46px] min-w-[168px] items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-7 py-2.5 text-[14.5px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] active:bg-[var(--clipmax-surface-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
              >
                <span>View Analytics</span>
              </button>
            ) : null}
          </div>
        </FloatingScrollViewport>
      </motion.div>

      {/* Detached 60dp strictly circular close button centered below card */}
      <motion.button
        type="button"
        aria-label="Close session details"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        initial={
          shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 8 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1, transition: { duration: 0.14 } }
            : {
                opacity: 1,
                scale: 1,
                y: 0,
                transition: { duration: 0.2, delay: 0.04, ease: [0.16, 1, 0.3, 1] },
              }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0, transition: { duration: 0.1 } }
            : { opacity: 0, scale: 0.9, y: 8, transition: { duration: 0.13 } }
        }
        className="circle-control flex h-[60px] w-[60px] shrink-0 items-center justify-center border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] active:bg-[var(--clipmax-surface-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
      >
        <X className="h-6 w-6 text-[var(--clipmax-fg-primary)]" strokeWidth={2} />
      </motion.button>
    </div>
  );
}
