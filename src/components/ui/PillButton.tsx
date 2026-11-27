import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface PillButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'outlineLight';
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  fullWidth?: boolean;
}

const VARIANT_STYLES = {
  primary:
    'bg-[#3C4043] text-[#E8EAED] border border-[rgba(255,255,255,0.12)] hover:bg-[#5F6368]',
  secondary:
    'bg-[#5F6368] text-[#E8EAED] border border-[rgba(255,255,255,0.12)] hover:bg-[#5F6368]/85',
  outlineLight:
    'bg-transparent text-[#E8EAED] border border-[#E8EAED] hover:bg-[#3C4043]/60',
} as const;

export function PillButton({
  children,
  variant = 'primary',
  leadingIcon,
  trailingIcon,
  fullWidth = false,
  className = '',
  type = 'button',
  ...rest
}: PillButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED] disabled:opacity-50 ${VARIANT_STYLES[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {leadingIcon ? <span className="inline-flex shrink-0">{leadingIcon}</span> : null}
      <span className="truncate">{children}</span>
      {trailingIcon ? <span className="inline-flex shrink-0">{trailingIcon}</span> : null}
    </button>
  );
}
