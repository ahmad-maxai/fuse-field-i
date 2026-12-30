import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  HardDrive,
  Pause,
  Pencil,
  Play,
  Square,
  X,
} from 'lucide-react';
import {
  computeSessionDurationMs,
  formatSessionDateTimeLabel,
  formatSessionDuration,
  formatSessionTimeOnly,
  getSessionStatusLabel,
  type SessionRecord,
} from '../../services/sessionLifecycle';
import { FloatingScrollViewport } from '../ui';

export interface SessionDetailOverlayProps {
  session: SessionRecord;
  nowMs: number;
  onClose: () => void;
  onRenameSession: (
    sessionId: string,
    nextTitle: string,
  ) => Promise<boolean> | boolean;
  onStartSession: (sessionId: string) => void;
  onPauseSession: (sessionId: string) => void;
  onResumeSession: (sessionId: string) => void;
  onCompleteSession: (sessionId: string) => void;
  onViewAnalytics: () => void;
}

export function SessionDetailOverlay({
  session,
  nowMs,
  onClose,
  onRenameSession,
  onStartSession,
  onPauseSession,
  onResumeSession,
  onCompleteSession,
  onViewAnalytics,
}: SessionDetailOverlayProps) {
  const shouldReduceMotion = useReducedMotion();
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(session.title);
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingTitle, setIsSavingTitle] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setIsEditing(false);
    setDraftTitle(session.title);
    setEditError(null);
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

  const statusLabel = getSessionStatusLabel(session.status, session.interrupted);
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
  const linkedTotal =
    session.linkedData.gpsSampleCount +
    session.linkedData.routeIds.length +
    session.linkedData.observationIds.length +
    session.linkedData.networkSampleCount;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${session.title} details`}
      onClick={onClose}
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-black/40 pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+20px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] backdrop-blur-[2px]"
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

          {/* 2. Date/time & explicit lifecycle state */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono-tabular text-[13px] font-medium tracking-[0.02em] text-[var(--clipmax-fg-muted)]">
              {dateTimeLabel}
            </p>
            <span className="text-[12.5px] font-semibold text-[var(--clipmax-fg-primary)]">
              {statusLabel}
            </span>
          </div>

          {/* Interrupted session recovery note */}
          {session.status === 'active' && session.interrupted ? (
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
                This session remained active across an app restart. All recorded
                timestamps are preserved — resume, pause, or end it when ready.
              </p>
            </div>
          ) : null}

          {/* 3. Real timestamp-derived duration & lifecycle metadata */}
          <div className="mt-3.5 flex flex-col gap-1.5">
            <p className="text-[15px] leading-snug">
              <span className="text-[var(--clipmax-fg-muted)]">Duration: </span>
              <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                {durationText}
              </span>
            </p>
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
            {linkedTotal > 0 ? (
              <p className="text-[12.5px] leading-snug text-[var(--clipmax-fg-muted)]">
                Linked data: {session.linkedData.gpsSampleCount} GPS ·{' '}
                {session.linkedData.routeIds.length} routes ·{' '}
                {session.linkedData.observationIds.length} observations
              </p>
            ) : null}
          </div>

          {/* 4. Honest local persistence & synchronization status */}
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
                Saved on this device. Cloud sync is not enabled yet, and this
                record will not be deleted automatically.
              </p>
            </div>
          </div>

          {/* 5. Lifecycle actions */}
          <div className="mt-6 flex flex-col items-center gap-2.5">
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
                  <span>Resume Session</span>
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

      {/* 6. Detached 60dp strictly circular close button centered below card */}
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
