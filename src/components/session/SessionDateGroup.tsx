import type { SessionDateGroupData } from '../../services/sessionLifecycle';
import { Divider } from '../ui';
import { SessionCard } from './SessionCard';

export interface SessionDateGroupProps {
  group: SessionDateGroupData;
  nowMs: number;
  onSelectSession: (sessionId: string) => void;
}

export function SessionDateGroup({
  group,
  nowMs,
  onSelectSession,
}: SessionDateGroupProps) {
  return (
    <section
      aria-labelledby={`session-group-${group.id}`}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-col gap-1.5">
        <h2
          id={`session-group-${group.id}`}
          className="text-[14.5px] font-medium leading-tight text-[var(--clipmax-fg-primary)]"
        >
          {group.label}
        </h2>
        <Divider />
      </div>

      {group.entries.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 pt-0.5 min-[360px]:grid-cols-3 min-[360px]:gap-2.5">
          {group.entries.map((session) => (
            <SessionCard
              key={session.id}
              session={session}
              nowMs={nowMs}
              onSelectSession={onSelectSession}
            />
          ))}
        </div>
      ) : (
        <p className="pt-0.5 text-[11.5px] text-[var(--clipmax-fg-subtle)]">
          No sessions recorded
        </p>
      )}
    </section>
  );
}
