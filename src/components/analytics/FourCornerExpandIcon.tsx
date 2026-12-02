export interface FourCornerExpandIconProps {
  className?: string;
}

/**
 * Bold outward-spreading four-direction Expand vector sized to 44x44dp with 3dp stroke.
 */
export function FourCornerExpandIcon({
  className = 'h-11 w-11',
}: FourCornerExpandIconProps) {
  return (
    <svg
      viewBox="0 0 44 44"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Top-left arrow */}
      <path d="M17 17L5.5 5.5" />
      <path d="M5.5 14.5V5.5H14.5" />

      {/* Top-right arrow */}
      <path d="M27 17L38.5 5.5" />
      <path d="M29.5 5.5H38.5V14.5" />

      {/* Bottom-left arrow */}
      <path d="M17 27L5.5 38.5" />
      <path d="M14.5 38.5H5.5V29.5" />

      {/* Bottom-right arrow */}
      <path d="M27 27L38.5 38.5" />
      <path d="M38.5 29.5V38.5H29.5" />
    </svg>
  );
}
