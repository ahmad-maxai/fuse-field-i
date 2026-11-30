import type { SessionDateGroupData } from '../../data/sessionVisualFixtures';
import { SessionDateGroup } from './SessionDateGroup';

export interface SessionHistoryProps {
  groups: readonly SessionDateGroupData[];
  onSelectSession: (sessionId: string) => void;
}

export function SessionHistory({
  groups,
  onSelectSession,
}: SessionHistoryProps) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <SessionDateGroup
          key={group.id}
          group={group}
          onSelectSession={onSelectSession}
        />
      ))}
    </div>
  );
}
