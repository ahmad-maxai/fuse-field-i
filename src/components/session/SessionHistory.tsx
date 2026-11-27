import type { SessionDateGroupData } from '../../data/sessionVisualFixtures';
import { SessionDateGroup } from './SessionDateGroup';

export interface SessionHistoryProps {
  groups: readonly SessionDateGroupData[];
}

export function SessionHistory({ groups }: SessionHistoryProps) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <SessionDateGroup key={group.id} group={group} />
      ))}
    </div>
  );
}
