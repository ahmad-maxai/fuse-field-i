import { Plus } from 'lucide-react';

export interface StartSessionButtonProps {
  onPress?: () => void;
  disabled?: boolean;
}

export function StartSessionButton({
  onPress,
  disabled = false,
}: StartSessionButtonProps) {
  return (
    <div className="flex w-full justify-center">
      <button
        type="button"
        disabled={disabled}
        onClick={onPress}
        className="inline-flex min-h-[48px] w-full max-w-[276px] items-center justify-center gap-2 rounded-full border border-[var(--clipmax-cta-inverted-border)] bg-[var(--clipmax-cta-inverted-bg)] px-5 py-2.5 text-[15px] font-semibold whitespace-nowrap text-[var(--clipmax-cta-inverted-fg)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-cta-inverted-bg-hover)] active:bg-[var(--clipmax-cta-inverted-bg-active)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus
          className="h-4 w-4 shrink-0 text-[var(--clipmax-cta-inverted-fg)]"
          strokeWidth={2.25}
          aria-hidden="true"
        />
        <span>Start New Session</span>
      </button>
    </div>
  );
}
