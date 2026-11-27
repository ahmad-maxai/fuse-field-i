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
      className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-full border px-2 min-[412px]:gap-1.5 min-[412px]:px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED] ${
        selected
          ? 'border-[#E8EAED] bg-[#5F6368] text-[#E8EAED]'
          : 'border-[rgba(255,255,255,0.12)] bg-[#3C4043] text-[#E8EAED] hover:bg-[#5F6368]/80'
      }`}
    >
      <Layers className="h-3.5 w-3.5 shrink-0 text-[#E8EAED]" strokeWidth={1.9} />
      <span>Exploded</span>
    </button>
  );
}
