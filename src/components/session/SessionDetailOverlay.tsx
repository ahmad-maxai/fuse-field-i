import { useEffect, useRef, useState, type FormEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Pencil,
  X,
} from 'lucide-react';
import type {
  SessionRecord,
  SessionSyncState,
} from '../../data/sessionVisualFixtures';
import { FloatingScrollViewport } from '../ui';

export interface SessionDetailOverlayProps {
  session: SessionRecord;
  onClose: () => void;
  onRenameSession: (sessionId: string, nextTitle: string) => void;
  onTriggerSync: (sessionId: string) => void;
  onViewAnalytics: () => void;
}

interface SyncPresentation {
  label: string;
  helper: string;
  actionLabel: string;
  actionDisabled: boolean;
}

function getSyncPresentation(status: SessionSyncState): SyncPresentation {
  switch (status) {
    case 'not-synced':
      return {
        label: 'Not synced',
        helper: 'Awaiting synchronization (UI prototype)',
        actionLabel: 'Sync',
        actionDisabled: false,
      };
    case 'syncing':
      return {
        label: 'Syncing…',
        helper: 'Updating prototype synchronization state…',
        actionLabel: 'Syncing…',
        actionDisabled: true,
      };
    case 'synced':
      return {
        label: 'Synced',
        helper: 'Marked synced in prototype preview (no server upload)',
        actionLabel: 'View Analytics',
        actionDisabled: false,
      };
    case 'sync-failed':
      return {
        label: 'Sync failed',
        helper: 'Prototype sync did not complete — retry available',
        actionLabel: 'Retry Sync',
        actionDisabled: false,
      };
  }
}

function SyncStatusIcon({ status }: { status: SessionSyncState }) {
  switch (status) {
    case 'not-synced':
      return (
        <Clock
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)]"
          strokeWidth={1.9}
          aria-hidden="true"
        />
      );
    case 'syncing':
      return (
        <Loader2
          className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[var(--clipmax-fg-primary)]"
          strokeWidth={2}
          aria-hidden="true"
        />
      );
    case 'synced':
      return (
        <CheckCircle2
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
          strokeWidth={1.9}
          aria-hidden="true"
        />
      );
    case 'sync-failed':
      return (
        <AlertCircle
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
          strokeWidth={1.9}
          aria-hidden="true"
        />
      );
  }
}

export function SessionDetailOverlay({
  session,
  onClose,
  onRenameSession,
  onTriggerSync,
  onViewAnalytics,
}: SessionDetailOverlayProps) {
  const shouldReduceMotion = useReducedMotion();
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(session.title);
  const [editError, setEditError] = useState<string | null>(null);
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

  function handleSubmitRename(event: FormEvent) {
    event.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setEditError('Session title cannot be empty.');
      return;
    }
    onRenameSession(session.id, trimmed);
    setEditError(null);
    setIsEditing(false);
  }

  const syncInfo = getSyncPresentation(session.syncStatus);

  function handlePrimaryAction() {
    if (session.syncStatus === 'syncing') return;
    if (session.syncStatus === 'synced') {
      onViewAnalytics();
      return;
    }
    onTriggerSync(session.id);
  }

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
                onClick={handleCancelEdit}
                className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-transparent px-4 py-1.5 text-xs font-medium text-[var(--clipmax-fg-muted)] transition-colors hover:bg-[var(--clipmax-surface-primary-hover)] hover:text-[var(--clipmax-fg-primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-4 py-1.5 text-xs font-medium text-[var(--clipmax-fg-primary)] transition-colors hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
              >
                <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                <span>Save</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <h2
              title={session.title}
              className="min-w-0 flex-1 truncate text-[21px] font-semibold leading-snug tracking-[-0.01em] text-[var(--clipmax-fg-primary)]"
            >
              {session.title}
            </h2>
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

        {/* 2. Date & start time */}
        <p className="font-mono-tabular mt-2.5 text-[13.5px] font-medium tracking-[0.02em] text-[var(--clipmax-fg-muted)]">
          {session.dateTimeLabel}
        </p>

        {/* 3. Duration & optional scheduled metadata */}
        <div className="mt-3 flex flex-col gap-1">
          <p className="text-[15px] leading-snug">
            <span className="text-[var(--clipmax-fg-muted)]">Duration: </span>
            <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
              {session.durationLabel}
            </span>
          </p>
          {session.endTimeLabel ? (
            <p className="text-[13.5px] leading-snug">
              <span className="text-[var(--clipmax-fg-muted)]">End at: </span>
              <span className="font-mono-tabular font-medium text-[var(--clipmax-fg-primary)]">
                {session.endTimeLabel}
              </span>
            </p>
          ) : null}
          {session.targetLabel ? (
            <p className="text-[13.5px] leading-snug">
              <span className="text-[var(--clipmax-fg-muted)]">Target: </span>
              <span className="font-medium text-[var(--clipmax-fg-primary)]">
                {session.targetLabel}
              </span>
            </p>
          ) : null}
          {session.inProgress ? (
            <p className="text-[12.5px] font-medium text-[var(--clipmax-fg-muted)]">
              In progress (UI prototype)
            </p>
          ) : null}
        </div>

        {/* 4. Synchronization status */}
        <div className="mt-4 flex items-start gap-2.5 border-t border-[var(--clipmax-border-subtle)] pt-4">
          <SyncStatusIcon status={session.syncStatus} />
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-medium leading-snug text-[var(--clipmax-fg-primary)]">
              {syncInfo.label}
            </p>
            <p className="mt-0.5 text-[12px] leading-snug text-[var(--clipmax-fg-muted)]">
              {syncInfo.helper}
            </p>
          </div>
        </div>

        {/* 5. Primary action button */}
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={syncInfo.actionDisabled}
            aria-busy={session.syncStatus === 'syncing' ? 'true' : undefined}
            onClick={handlePrimaryAction}
            className="inline-flex min-h-[46px] min-w-[168px] items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-7 py-2.5 text-[14.5px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] active:bg-[var(--clipmax-surface-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] disabled:cursor-not-allowed disabled:opacity-65"
          >
            {session.syncStatus === 'syncing' ? (
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : null}
            <span>{syncInfo.actionLabel}</span>
          </button>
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
