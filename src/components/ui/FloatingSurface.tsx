import type { HTMLAttributes, ReactNode } from 'react';

export interface FloatingSurfaceProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  elevation?: 'base' | 'raised';
  rounded?: 'pill' | 'panel' | 'card';
}

const ROUNDED_MAP = {
  pill: 'rounded-full',
  panel: 'rounded-[26px]',
  card: 'rounded-2xl',
} as const;

const SURFACE_MAP = {
  base: 'bg-[#303134]',
  raised: 'bg-[#3C4043]',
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
      className={`${SURFACE_MAP[elevation]} ${ROUNDED_MAP[rounded]} border border-[rgba(255,255,255,0.12)] text-[#E8EAED] shadow-[0_6px_20px_rgba(0,0,0,0.36)] ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
