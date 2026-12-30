export type SessionActionLabel =
  | 'View'
  | 'Active'
  | 'Paused'
  | 'Draft'
  | 'Review';

export interface SessionActionButtonProps {
  label: SessionActionLabel;
  ariaLabel?: string;
  onPress?: () => void;
}

export function SessionActionButton({
  label,
  ariaLabel,
  onPress,
}: SessionActionButtonProps) {
  const isMuted = label === 'Draft' || label === 'Paused';
  const isHighlighted = label === 'Active' || label === 'Review';

  return (
    <button
      type="button"
      aria-label={ariaLabel ?? label}
      onClick={onPress}
      className={`inline-flex min-h-[30px] w-full items-center justify-center rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
        isHighlighted
          ? 'border-[var(--clipmax-border-strong)] bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary-hover)]'
          : isMuted
            ? 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary-hover)]'
            : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary-hover)]'
      }`}
    >
      {label}
    </button>
  );
}
