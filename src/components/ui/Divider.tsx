export function Divider({ className = '' }: { className?: string }) {
  return (
    <div
      role="separator"
      className={`h-px w-full bg-[var(--clipmax-border-subtle)] ${className}`}
    />
  );
}

export function DragHandle({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`mx-auto h-1 w-9 rounded-full bg-[var(--clipmax-surface-secondary)] ${className}`}
    />
  );
}
