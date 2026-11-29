import { Plus } from 'lucide-react';

export interface StartSessionButtonProps {
  onPress?: () => void;
}

export function StartSessionButton({ onPress }: StartSessionButtonProps) {
  return (
    <div className="flex justify-center">
      <button
        type="button"
        onClick={onPress}
        className="inline-flex min-h-[44px] w-full max-w-[276px] items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-strong)] bg-[var(--clipmax-bg-main-translucent)] px-5 py-2.5 text-[15px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
      >
        <Plus
          className="h-4 w-4 shrink-0 text-[var(--clipmax-fg-primary)]"
          strokeWidth={2}
        />
        <span>Start New Session</span>
      </button>
    </div>
  );
}
