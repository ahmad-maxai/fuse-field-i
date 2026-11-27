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
      className="inline-flex items-center rounded-full bg-[#202124] p-1 border border-[rgba(255,255,255,0.12)]"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`min-h-[36px] min-w-[44px] rounded-full px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
              selected
                ? 'bg-[#3C4043] text-[#E8EAED]'
                : 'bg-transparent text-[rgba(232,234,237,0.72)] hover:text-[#E8EAED]'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
