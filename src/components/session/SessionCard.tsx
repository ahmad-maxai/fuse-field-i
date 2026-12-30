import {
  computeSessionDurationMs,
  formatSessionDurationCompact,
  getSessionStatusLabel,
  type SessionRecord,
} from '../../services/sessionLifecycle';
import {
  SessionActionButton,
  type SessionActionLabel,
} from './SessionActionButton';

export interface SessionCardProps {
  session: SessionRecord;
  nowMs: number;
  onSelectSession: (sessionId: string) => void;
}

function getActionLabel(session: SessionRecord): SessionActionLabel {
  if (session.status === 'active' && session.interrupted) {
    return 'Review';
  }
  switch (session.status) {
    case 'draft':
      return 'Draft';
    case 'active':
      return 'Active';
    case 'paused':
      return 'Paused';
    case 'completed':
      return 'View';
  }
}

export function SessionCard({
  session,
  nowMs,
  onSelectSession,
}: SessionCardProps) {
  const isRenamed = session.title !== session.defaultTitle;
  const displayLabel = isRenamed ? session.title : session.code;
  const actionLabel = getActionLabel(session);
  const statusLabel = getSessionStatusLabel(session.status, session.interrupted);
  const durationMs = computeSessionDurationMs(session, nowMs);
  const metaLabel =
    session.status === 'draft'
      ? 'Not started'
      : formatSessionDurationCompact(durationMs);

  return (
    <article className="squircle-card flex min-w-0 flex-col items-center justify-between gap-1.5 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-2.5 text-center text-[var(--clipmax-fg-primary)]">
      <div className="flex w-full min-w-0 flex-col items-center gap-0.5">
        <h3
          title={session.title}
          className={`w-full truncate text-[13.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)] ${
            isRenamed ? '' : 'font-mono-tabular'
          }`}
        >
          {displayLabel}
        </h3>
        <span className="font-mono-tabular w-full truncate text-[10.5px] leading-tight text-[var(--clipmax-fg-muted)]">
          {metaLabel}
        </span>
      </div>

      <SessionActionButton
        label={actionLabel}
        ariaLabel={`View ${session.title} (${statusLabel})`}
        onPress={() => onSelectSession(session.id)}
      />
    </article>
  );
}
