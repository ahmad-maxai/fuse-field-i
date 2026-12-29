import { useState } from 'react';

export const FIELD_I_LOGO_ASSET =
  '/assets/aistudio/IMG_20261201_161118_072_9c7c6368.png';

export interface FieldIBrandMarkProps {
  /** Pixel dimension (square) preserving the logo's original proportions. */
  size?: number;
  className?: string;
  alt?: string;
}

/**
 * Displays the official supplied FIELD-I brand symbol without redrawing,
 * distorting, or replacing its geometry and negative space.
 */
export function FieldIBrandMark({
  size = 28,
  className = '',
  alt = 'FIELD-I logo',
}: FieldIBrandMarkProps) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      style={{ width: size, height: size }}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] bg-[#202124] ${className}`}
    >
      {!failed ? (
        <img
          src={FIELD_I_LOGO_ASSET}
          alt={alt}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain select-none"
        />
      ) : (
        <span
          aria-hidden="true"
          className="text-[10px] font-semibold tracking-tight text-[#E8EAED]"
        >
          FI
        </span>
      )}
    </span>
  );
}
