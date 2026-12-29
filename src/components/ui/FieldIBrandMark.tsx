import { useState } from 'react';
import fieldILogoAsset from '../../assets/field-i-logo.png';

export const FIELD_I_LOGO_ASSET = fieldILogoAsset;

export interface FieldIBrandMarkProps {
  /** Pixel dimension (square) preserving the logo's original proportions. */
  size?: number;
  className?: string;
  alt?: string;
}

/**
 * Displays the official supplied FIELD-I brand symbol bundled directly via ES
 * import so it renders reliably across web preview, production builds, and
 * Capacitor Android without substituting generic icons or text badges.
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
          onError={() => setFailed(true)}
          className="h-full w-full object-contain select-none"
        />
      ) : null}
    </span>
  );
}
