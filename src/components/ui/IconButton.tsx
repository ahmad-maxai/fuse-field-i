import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  label: string;
  surface?: 'transparent' | 'floating' | 'primary';
  size?: 'md' | 'lg';
}

const SURFACE_STYLES = {
  transparent:
    'bg-transparent hover:bg-[var(--clipmax-surface-primary-hover)] active:bg-[var(--clipmax-surface-secondary-soft)]',
  floating:
    'bg-[var(--clipmax-bg-floating)] border border-[var(--clipmax-border-subtle)] shadow-[var(--clipmax-shadow-control)] hover:bg-[var(--clipmax-surface-primary)] active:bg-[var(--clipmax-surface-secondary)]',
  primary:
    'bg-[var(--clipmax-surface-primary)] border border-[var(--clipmax-border-subtle)] hover:bg-[var(--clipmax-surface-secondary)]',
} as const;

const SIZE_STYLES = {
  md: 'min-h-[44px] min-w-[44px] h-11 w-11',
  lg: 'min-h-[48px] min-w-[48px] h-12 w-12',
} as const;

export function IconButton({
  children,
  label,
  surface = 'floating',
  size = 'md',
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      className={`circle-control inline-flex items-center justify-center text-[var(--clipmax-fg-primary)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] disabled:opacity-50 ${SURFACE_STYLES[surface]} ${SIZE_STYLES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
