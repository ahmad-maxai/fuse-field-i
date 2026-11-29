import type { SessionVisualEntry } from '../../data/sessionVisualFixtures';
import { SessionActionButton } from './SessionActionButton';
import { SessionStatusBadge } from './SessionStatusBadge';

export interface SessionCardProps {
  entry: SessionVisualEntry;
}

export function SessionCard({ entry }: SessionCardProps) {
  const hasFooterRow = Boolean(entry.sequenceTag || entry.footerTag);

  return (
    <article className="squircle-card border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] px-4 py-3.5 text-[var(--clipmax-fg-primary)]">
      {/* Header row */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-[16px] font-medium leading-snug text-[var(--clipmax-fg-primary)]">
          {entry.title}
        </h3>
        <SessionStatusBadge label={entry.status} />
      </div>

      {/* Metadata + inline action row when no footer row exists (Session 002) */}
      {hasFooterRow ? (
        <>
          <p className="font-mono-tabular mt-1.5 text-[13px] text-[var(--clipmax-fg-muted)]">
            {entry.metaText}
          </p>

          {/* Footer row (Session 001): #1 | | Shre + View */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5 text-[13px] text-[var(--clipmax-fg-muted)]">
              {entry.sequenceTag ? (
                <span className="font-mono-tabular whitespace-nowrap">
                  {entry.sequenceTag}
                </span>
              ) : null}
              <span
                aria-hidden="true"
                className="h-3.5 w-px bg-[var(--clipmax-border-subtle)]"
              />
              <span
                aria-hidden="true"
                className="h-3.5 w-px bg-[var(--clipmax-border-subtle)]"
              />
              {entry.footerTag ? (
                <span className="truncate">{entry.footerTag}</span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <SessionActionButton label="View" />
              {entry.showSync ? <SessionActionButton label="Sync" /> : null}
            </div>
          </div>
        </>
      ) : (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono-tabular whitespace-nowrap text-[13px] text-[var(--clipmax-fg-muted)]">
            {entry.metaText}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            <SessionActionButton label="View" />
            {entry.showSync ? <SessionActionButton label="Sync" /> : null}
          </div>
        </div>
      )}
    </article>
  );
}
