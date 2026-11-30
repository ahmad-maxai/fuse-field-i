import type { SessionRecord } from '../../data/sessionVisualFixtures';
import { SessionActionButton } from './SessionActionButton';

export interface SessionCardProps {
  session: SessionRecord;
  onSelectSession: (sessionId: string) => void;
}

export function SessionCard({ session, onSelectSession }: SessionCardProps) {
  const isRenamed = session.title !== session.defaultTitle;
  const displayLabel = isRenamed ? session.title : session.code;

  return (
    <article className="squircle-card flex min-w-0 flex-col items-center justify-between gap-2 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-2.5 py-2.5 text-center text-[var(--clipmax-fg-primary)]">
      <h3
        title={session.title}
        className={`w-full truncate text-[13.5px] font-semibold leading-tight text-[var(--clipmax-fg-primary)] ${
          isRenamed ? '' : 'font-mono-tabular'
        }`}
      >
        {displayLabel}
      </h3>

      <SessionActionButton
        label={session.inProgress ? 'In Progress' : 'View'}
        ariaLabel={
          session.inProgress
            ? `View ${session.title} (In Progress)`
            : `View ${session.title}`
        }
        onPress={() => onSelectSession(session.id)}
      />
    </article>
  );
}
