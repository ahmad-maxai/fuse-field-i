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
  const toneClass = tone === 'secondary' ? 'bg-[#5F6368]' : 'bg-[#3C4043]';
  return (
    <div
      className={`${toneClass} rounded-2xl border border-[rgba(255,255,255,0.12)] px-4 py-3 text-[#E8EAED] ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
}
