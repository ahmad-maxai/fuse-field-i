import type { SessionDateGroupData } from '../../services/sessionLifecycle';
import { SessionDateGroup } from './SessionDateGroup';

export interface SessionHistoryProps {
  groups: readonly SessionDateGroupData[];
  nowMs: number;
  onSelectSession: (sessionId: string) => void;
}

export function SessionHistory({
  groups,
  nowMs,
  onSelectSession,
}: SessionHistoryProps) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <SessionDateGroup
          key={group.id}
          group={group}
          nowMs={nowMs}
          onSelectSession={onSelectSession}
        />
      ))}
    </div>
  );
}
