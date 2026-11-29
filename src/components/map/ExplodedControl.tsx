import { Layers } from 'lucide-react';

export interface ExplodedControlProps {
  selected: boolean;
  onToggle: () => void;
}

export function ExplodedControl({ selected, onToggle }: ExplodedControlProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full border px-2 py-1.5 text-xs font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] min-[412px]:gap-1.5 min-[412px]:px-2.5 ${
        selected
          ? 'border-[var(--clipmax-fg-primary)] bg-[var(--clipmax-surface-secondary)]'
          : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] hover:bg-[var(--clipmax-surface-secondary-hover)]'
      }`}
    >
      <Layers
        className="h-3.5 w-3.5 shrink-0 text-[var(--clipmax-fg-primary)]"
        strokeWidth={1.9}
      />
      <span>Exploded</span>
    </button>
  );
}
