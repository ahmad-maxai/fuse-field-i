import type { ReactNode } from 'react';

export interface SettingsSectionProps {
  title: string;
  children: ReactNode;
}

export function SettingsSection({ title, children }: SettingsSectionProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="px-1 text-[12px] font-semibold leading-snug tracking-[0.01em] text-[var(--clipmax-fg-muted)]">
        {title}
      </h2>
      <div className="squircle-card overflow-hidden divide-y divide-[var(--clipmax-border-subtle)] border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary-soft)]">
        {children}
      </div>
    </section>
  );
}
