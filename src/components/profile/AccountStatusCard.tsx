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
      className="rounded-2xl border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-4 py-3.5 text-[#E8EAED]"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED] ${
          expanded
            ? 'border-b border-[rgba(255,255,255,0.12)] pb-2.5'
            : 'pb-0'
        }`}
      >
        <span
          id="account-status-heading"
          className="text-[15px] font-medium leading-snug text-[#E8EAED]"
        >
          Account status
        </span>
        <ChevronRight
          className={`h-4 w-4 shrink-0 text-[rgba(232,234,237,0.8)] transition-transform duration-150 ${
            expanded ? 'rotate-0' : 'rotate-90'
          }`}
          strokeWidth={2}
        />
      </button>

      {expanded ? (
        <ul className="flex flex-col gap-1.5 pt-2.5 text-[14px] leading-snug text-[#E8EAED]">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span aria-hidden="true" className="text-[#E8EAED]">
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
