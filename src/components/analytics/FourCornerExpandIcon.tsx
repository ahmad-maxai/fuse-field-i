export interface FourCornerExpandIconProps {
  className?: string;
}

/**
 * Large outward-spreading four-leg expand symbol originating around a common center point.
 */
export function FourCornerExpandIcon({
  className = 'h-12 w-12',
}: FourCornerExpandIconProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Top-left leg */}
      <path d="M19 19L9 9" />
      <path d="M9 17V9H17" />

      {/* Top-right leg */}
      <path d="M29 19L39 9" />
      <path d="M31 9H39V17" />

      {/* Bottom-left leg */}
      <path d="M19 29L9 39" />
      <path d="M17 39H9V31" />

      {/* Bottom-right leg */}
      <path d="M29 29L39 39" />
      <path d="M39 31V39H31" />
    </svg>
  );
}
