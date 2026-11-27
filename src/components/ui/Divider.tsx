export function Divider({ className = '' }: { className?: string }) {
  return (
    <div
      role="separator"
      className={`h-px w-full bg-[rgba(255,255,255,0.12)] ${className}`}
    />
  );
}

export function DragHandle({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`mx-auto h-1 w-9 rounded-full bg-[#5F6368] ${className}`}
    />
  );
}
