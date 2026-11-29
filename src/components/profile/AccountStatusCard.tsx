import { useState } from 'react';
import { ChevronRight } from 'lucide-react';

export interface AccountStatusCardProps {
  items: readonly string[];
}

export function AccountStatusCard({ items }: AccountStatusCardProps) {
  const [expanded, setExpanded] = useState(true);

  return (
    <section
      aria-labelledby="account-status-heading"
      className="pb-1 text-[var(--clipmax-fg-primary)]"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="squircle-row -mx-2.5 flex min-h-[44px] w-[calc(100%+20px)] items-center justify-between gap-2 px-2.5 text-left transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-primary)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
      >
        <span
          id="account-status-heading"
          className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-[var(--clipmax-fg-primary)]"
        >
          Account status
        </span>
        <ChevronRight
          className={`h-4 w-4 shrink-0 text-[var(--clipmax-fg-muted)] transition-transform duration-150 ${
            expanded ? 'rotate-0' : 'rotate-90'
          }`}
          strokeWidth={2}
        />
      </button>

      {expanded ? (
        <ul className="mt-1.5 flex flex-col gap-2 text-[14px] leading-snug text-[var(--clipmax-fg-primary)]">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span aria-hidden="true" className="text-[var(--clipmax-fg-primary)]">
                •
              </span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
