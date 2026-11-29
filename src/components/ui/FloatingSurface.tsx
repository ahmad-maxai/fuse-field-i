import type { HTMLAttributes, ReactNode } from 'react';

export interface FloatingSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  elevation?: 'base' | 'raised';
  rounded?: 'pill' | 'panel' | 'card';
}

const ROUNDED_MAP = {
  pill: 'rounded-full',
  panel: 'squircle-panel',
  card: 'squircle-card',
} as const;

const SURFACE_MAP = {
  base: 'bg-[var(--clipmax-bg-floating)]',
  raised: 'bg-[var(--clipmax-surface-primary)]',
} as const;

export function FloatingSurface({
  children,
  elevation = 'base',
  rounded = 'panel',
  className = '',
  ...rest
}: FloatingSurfaceProps) {
  return (
    <div
      className={`${SURFACE_MAP[elevation]} ${ROUNDED_MAP[rounded]} border border-[var(--clipmax-border-subtle)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-floating)] ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
