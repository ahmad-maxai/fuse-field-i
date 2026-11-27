import type { SessionStatusLabel } from '../../data/sessionVisualFixtures';

export interface SessionStatusBadgeProps {
  label: SessionStatusLabel;
}

export function SessionStatusBadge({ label }: SessionStatusBadgeProps) {
  return (
    <span className="inline-flex items-center rounded-full border border-[rgba(255,255,255,0.12)] bg-[#5F6368]/65 px-2.5 py-0.5 text-[11px] font-medium text-[#E8EAED] whitespace-nowrap shrink-0">
      {label}
    </span>
  );
}
