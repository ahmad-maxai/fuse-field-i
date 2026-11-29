import type { SessionDateGroupData } from '../../data/sessionVisualFixtures';
import { SessionCard } from './SessionCard';

export interface SessionDateGroupProps {
  group: SessionDateGroupData;
}

export function SessionDateGroup({ group }: SessionDateGroupProps) {
  return (
    <section aria-labelledby={`session-group-${group.id}`} className="flex flex-col gap-2.5">
      <h2
        id={`session-group-${group.id}`}
        className="text-[16px] font-medium leading-tight text-[var(--clipmax-fg-primary)]"
      >
        {group.label}
      </h2>

      {group.entries.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          {group.entries.map((entry) => (
            <SessionCard key={entry.id} entry={entry} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
