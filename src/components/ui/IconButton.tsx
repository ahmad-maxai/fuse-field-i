import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  label: string;
  surface?: 'transparent' | 'floating' | 'primary';
  size?: 'md' | 'lg';
}

const SURFACE_STYLES = {
  transparent: 'bg-transparent hover:bg-[#3C4043]/70 active:bg-[#5F6368]/60',
  floating:
    'bg-[#303134] border border-[rgba(255,255,255,0.12)] shadow-[0_4px_14px_rgba(0,0,0,0.32)] hover:bg-[#3C4043] active:bg-[#5F6368]',
  primary:
    'bg-[#3C4043] border border-[rgba(255,255,255,0.12)] hover:bg-[#5F6368]',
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
      className={`inline-flex items-center justify-center rounded-full text-[#E8EAED] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED] disabled:opacity-50 ${SURFACE_STYLES[surface]} ${SIZE_STYLES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
