import type { SessionVisualEntry } from '../../data/sessionVisualFixtures';
import { SessionActionButton } from './SessionActionButton';
import { SessionStatusBadge } from './SessionStatusBadge';

export interface SessionCardProps {
  entry: SessionVisualEntry;
}

export function SessionCard({ entry }: SessionCardProps) {
  const hasFooterRow = Boolean(entry.sequenceTag || entry.footerTag);

  return (
    <article className="rounded-2xl border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-4 py-3.5 text-[#E8EAED]">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-[16px] font-medium leading-snug text-[#E8EAED]">
          {entry.title}
        </h3>
        <SessionStatusBadge label={entry.status} />
      </div>

      {/* Metadata + inline action row when no footer row exists (Session 002) */}
      {hasFooterRow ? (
        <>
          <p className="mt-1.5 text-[13px] text-[rgba(232,234,237,0.78)] font-mono-tabular">
            {entry.metaText}
          </p>

          {/* Footer row (Session 001): #1 | | Shre + View */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-[13px] text-[rgba(232,234,237,0.68)] min-w-0">
              {entry.sequenceTag ? (
                <span className="font-mono-tabular whitespace-nowrap">
                  {entry.sequenceTag}
                </span>
              ) : null}
              <span
                aria-hidden="true"
                className="h-3.5 w-px bg-[rgba(255,255,255,0.18)]"
              />
              <span
                aria-hidden="true"
                className="h-3.5 w-px bg-[rgba(255,255,255,0.18)]"
              />
              {entry.footerTag ? (
                <span className="truncate">{entry.footerTag}</span>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <SessionActionButton label="View" />
              {entry.showSync ? <SessionActionButton label="Sync" /> : null}
            </div>
          </div>
        </>
      ) : (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] text-[rgba(232,234,237,0.78)] font-mono-tabular whitespace-nowrap">
            {entry.metaText}
          </p>
          <div className="flex items-center gap-1.5 shrink-0">
            <SessionActionButton label="View" />
            {entry.showSync ? <SessionActionButton label="Sync" /> : null}
          </div>
        </div>
      )}
    </article>
  );
}
