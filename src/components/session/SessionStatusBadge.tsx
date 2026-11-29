import type { SessionStatusLabel } from '../../data/sessionVisualFixtures';

export interface SessionStatusBadgeProps {
  label: SessionStatusLabel;
}

export function SessionStatusBadge({ label }: SessionStatusBadgeProps) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-secondary-soft)] px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)]">
      {label}
    </span>
  );
}
