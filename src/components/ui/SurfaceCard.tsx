import type { HTMLAttributes, ReactNode } from 'react';

export interface SurfaceCardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  tone?: 'primary' | 'secondary';
}

export function SurfaceCard({
  children,
  tone = 'primary',
  className = '',
  ...rest
}: SurfaceCardProps) {
  const toneClass =
    tone === 'secondary'
      ? 'bg-[var(--clipmax-surface-secondary)]'
      : 'bg-[var(--clipmax-surface-primary)]';
  return (
    <div
      className={`${toneClass} squircle-card border border-[var(--clipmax-border-subtle)] px-4 py-3 text-[var(--clipmax-fg-primary)] ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
