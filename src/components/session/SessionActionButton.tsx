export interface SessionActionButtonProps {
  label: 'View' | 'Sync';
  onPress?: () => void;
}

export function SessionActionButton({
  label,
  onPress,
}: SessionActionButtonProps) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="inline-flex min-h-[34px] shrink-0 items-center justify-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] px-3.5 py-1 text-xs font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)]"
    >
      {label}
    </button>
  );
}
