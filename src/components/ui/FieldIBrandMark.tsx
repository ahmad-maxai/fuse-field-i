import { useState } from 'react';
import fieldILockupAsset from '../../assets/field-i-lockup.png';
import fieldILogoAsset from '../../assets/field-i-logo.png';

export const FIELD_I_LOGO_ASSET = fieldILogoAsset;
export const FIELD_I_LOCKUP_ASSET = fieldILockupAsset;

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
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] bg-[#111216] ${className}`}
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

export interface FieldIBrandLockupProps {
  /** Pixel height; width scales proportionally to the lockup's 1077x358 ratio. */
  height?: number;
  className?: string;
  alt?: string;
}

/**
 * Displays the official horizontal FIELD-I emblem + wordmark lockup asset.
 */
export function FieldIBrandLockup({
  height = 28,
  className = '',
  alt = 'FIELD-I',
}: FieldIBrandLockupProps) {
  const [failed, setFailed] = useState(false);
  const width = Math.round((height * 1077) / 358);

  if (failed) {
    return (
      <span className={`font-semibold tracking-wider text-white ${className}`}>
        FIELD-I
      </span>
    );
  }

  return (
    <img
      src={FIELD_I_LOCKUP_ASSET}
      alt={alt}
      width={width}
      height={height}
      style={{ height, width }}
      onError={() => setFailed(true)}
      className={`shrink-0 object-contain select-none ${className}`}
    />
  );
}
