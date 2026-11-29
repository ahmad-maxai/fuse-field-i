import { Copy } from 'lucide-react';

export interface ProfileHeaderProps {
  userId: string;
}

export function ProfileHeader({ userId }: ProfileHeaderProps) {
  return (
    <div className="flex flex-col items-center pt-1 text-center">
      <div
        aria-hidden="true"
        className="circle-control flex h-[80px] w-[80px] items-center justify-center border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)]"
      >
        <svg viewBox="0 0 24 24" className="h-11 w-11" aria-hidden="true">
          <circle cx="12" cy="8.5" r="3.6" fill="var(--clipmax-fg-subtle)" />
          <path
            d="M5.2 19.2c.6-3.1 3.3-5 6.8-5s6.2 1.9 6.8 5"
            fill="var(--clipmax-fg-subtle)"
          />
        </svg>
      </div>

      <div className="mt-3.5 flex items-center justify-center gap-2">
        <span className="font-mono-tabular text-[15px] font-medium text-[var(--clipmax-fg-primary)]">
          User ID: {userId}
        </span>
        <span
          aria-label="Copy User ID"
          role="img"
          className="inline-flex items-center justify-center text-[var(--clipmax-fg-muted)]"
        >
          <Copy className="h-4 w-4" strokeWidth={1.85} />
        </span>
      </div>
    </div>
  );
}
