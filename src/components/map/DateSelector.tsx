import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import { MAP_DATE_OPTIONS } from '../../data/mapVisualConfig';

export interface DateSelectorProps {
  selectedDateId: string;
  onSelectDate: (id: string) => void;
}

export function DateSelector({
  selectedDateId,
  onSelectDate,
}: DateSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption =
    MAP_DATE_OPTIONS.find((item) => item.id === selectedDateId) ??
    MAP_DATE_OPTIONS[0];

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[rgba(255,255,255,0.12)] bg-[#3C4043] px-2 min-[412px]:gap-1.5 min-[412px]:px-2.5 py-1.5 text-xs font-medium text-[#E8EAED] whitespace-nowrap transition-colors duration-150 hover:bg-[#5F6368]/80 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED]"
      >
        <Calendar className="h-3.5 w-3.5 shrink-0 text-[#E8EAED]" strokeWidth={1.9} />
        <span className="max-w-[72px] truncate">{selectedOption.label}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[rgba(232,234,237,0.8)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
        />
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Select date filter"
          className="absolute bottom-full left-0 z-40 mb-2 min-w-[136px] rounded-2xl border border-[rgba(255,255,255,0.12)] bg-[#303134] p-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          {MAP_DATE_OPTIONS.map((option) => {
            const selected = option.id === selectedOption.id;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onSelectDate(option.id);
                  setOpen(false);
                }}
                className={`flex w-full min-h-[38px] items-center rounded-xl px-3 py-1.5 text-left text-xs font-medium whitespace-nowrap transition-colors ${
                  selected
                    ? 'bg-[#3C4043] text-[#E8EAED]'
                    : 'text-[rgba(232,234,237,0.78)] hover:bg-[#3C4043]/60 hover:text-[#E8EAED]'
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
