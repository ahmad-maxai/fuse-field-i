export interface SessionActionButtonProps {
  label: 'View' | 'In Progress';
  ariaLabel?: string;
  onPress?: () => void;
}

export function SessionActionButton({
  label,
  ariaLabel,
  onPress,
}: SessionActionButtonProps) {
  const isInProgress = label === 'In Progress';

  return (
    <button
      type="button"
      aria-label={ariaLabel ?? label}
      onClick={onPress}
      className={`inline-flex min-h-[30px] w-full items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
        isInProgress
          ? 'bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary-hover)]'
          : 'bg-[var(--clipmax-bg-main)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary-hover)]'
      }`}
    >
      {label}
    </button>
  );
}
