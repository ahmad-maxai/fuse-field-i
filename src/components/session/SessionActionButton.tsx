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
      className="inline-flex min-h-[34px] items-center justify-center rounded-full border border-[rgba(255,255,255,0.12)] bg-[#202124] px-3.5 py-1 text-xs font-medium text-[#E8EAED] whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-[#5F6368]/80 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#E8EAED]"
    >
      {label}
    </button>
  );
}
