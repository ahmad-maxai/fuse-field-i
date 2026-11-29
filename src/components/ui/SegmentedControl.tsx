export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-full border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-main)] p-1"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`min-h-[36px] min-w-[44px] shrink-0 rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--clipmax-fg-primary)] ${
              selected
                ? 'bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)]'
                : 'bg-transparent text-[var(--clipmax-fg-muted)] hover:text-[var(--clipmax-fg-primary)]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
