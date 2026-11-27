import { Plus } from 'lucide-react';

export interface StartSessionButtonProps {
  onPress?: () => void;
}

export function StartSessionButton({ onPress }: StartSessionButtonProps) {
  return (
    <div className="flex justify-center">
      <button
        type="button"
        onClick={onPress}
        className="inline-flex min-h-[44px] w-full max-w-[276px] items-center justify-center gap-2 rounded-full border border-[#E8EAED]/75 bg-[#202124]/60 px-5 py-2.5 text-[15px] font-medium text-[#E8EAED] whitespace-nowrap transition-colors duration-150 hover:bg-[#3C4043]/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
      >
        <Plus className="h-4 w-4 shrink-0 text-[#E8EAED]" strokeWidth={2} />
        <span>Start New Session</span>
      </button>
    </div>
  );
}
