import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check, Copy, MapPin, X } from 'lucide-react';
import type { GeographicInspectionResult } from '../../services/geographicInspection';

export interface GeographicInspectionSheetProps {
  inspectionResult: GeographicInspectionResult;
  onClose: () => void;
  /** 'dark' matches Exploded Mode chrome; 'adaptive' follows light/dark UI theme tokens. */
  tone?: 'dark' | 'adaptive';
  className?: string;
}

type CopyActionKind = 'lat' | 'lng' | 'pair';

async function copyTextSafe(value: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('textarea');
    el.value = value;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function formatInspectionTimestamp(timestampMs: number | null): string | null {
  if (timestampMs === null || !Number.isFinite(timestampMs)) return null;
  try {
    return new Date(timestampMs).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

export function GeographicInspectionSheet({
  inspectionResult,
  onClose,
  tone = 'dark',
  className = '',
}: GeographicInspectionSheetProps) {
  const shouldReduceMotion = useReducedMotion();
  const [copiedKind, setCopiedKind] = useState<CopyActionKind | null>(null);

  useEffect(() => {
    if (!copiedKind) return;
    const timer = window.setTimeout(() => setCopiedKind(null), 1800);
    return () => window.clearTimeout(timer);
  }, [copiedKind]);

  async function handleCopy(kind: CopyActionKind) {
    const text =
      kind === 'lat'
        ? inspectionResult.formattedLatitude
        : kind === 'lng'
          ? inspectionResult.formattedLongitude
          : inspectionResult.formattedPair;
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKind(kind);
    }
  }

  const transition = shouldReduceMotion
    ? { duration: 0.06 }
    : { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const };

  const isDark = tone === 'dark';

  const cardClass = isDark
    ? 'border-[rgba(255,255,255,0.12)] bg-[#303134] text-[#E8EAED] shadow-[0_8px_22px_rgba(0,0,0,0.42)]'
    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]';

  const mutedText = isDark
    ? 'text-[#E8EAED]/70'
    : 'text-[var(--clipmax-fg-muted)]';

  const dividerClass = isDark
    ? 'border-[rgba(255,255,255,0.12)] divide-[rgba(255,255,255,0.12)]'
    : 'border-[var(--clipmax-border-subtle)] divide-[var(--clipmax-border-subtle)]';

  const controlBtnClass = isDark
    ? 'border-[rgba(255,255,255,0.12)] bg-[#3C4043] text-[#E8EAED] hover:bg-[#5F6368] focus-visible:outline-[#E8EAED]'
    : 'border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-[var(--clipmax-fg-primary)]';

  const closeBtnClass = isDark
    ? 'border-[rgba(255,255,255,0.12)] bg-[#3C4043] text-[#E8EAED] hover:bg-[#5F6368]'
    : 'border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] hover:bg-[var(--clipmax-surface-secondary)]';

  return (
    <motion.section
      key="geographic-inspection-card"
      data-testid="geographic-inspection-panel"
      aria-label="Geographic Location Inspection"
      initial={
        shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.985 }
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={
        shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }
      }
      transition={transition}
      className={`squircle-panel pointer-events-auto w-full max-w-[480px] overflow-hidden border px-3.5 py-3 ${cardClass} ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <MapPin
              className={`h-3.5 w-3.5 shrink-0 ${mutedText}`}
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span className={`truncate text-[11.5px] font-medium ${mutedText}`}>
              {inspectionResult.feature
                ? `${inspectionResult.feature.layerName} · ${inspectionResult.feature.featureKindLabel}`
                : `${inspectionResult.activeLayerName} · Coordinates`}
            </span>
          </div>
          {inspectionResult.locationName ? (
            <p className="mt-0.5 truncate text-[14px] font-semibold">
              {inspectionResult.locationName}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          aria-label="Close location inspection"
          onClick={onClose}
          className={`circle-control flex h-8 w-8 min-h-[32px] min-w-[32px] shrink-0 items-center justify-center border transition-colors ${closeBtnClass}`}
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      </div>

      <div className={`mt-2.5 grid grid-cols-2 divide-x border-y py-2 ${dividerClass}`}>
        <div className="pr-3">
          <p className={`text-[10.5px] ${mutedText}`}>Latitude (WGS84)</p>
          <p
            data-testid="inspected-lat"
            className="font-mono-tabular mt-0.5 text-[13.5px] font-semibold"
          >
            {inspectionResult.formattedLatitude}
          </p>
        </div>
        <div className="pl-3">
          <p className={`text-[10.5px] ${mutedText}`}>Longitude (WGS84)</p>
          <p
            data-testid="inspected-lng"
            className="font-mono-tabular mt-0.5 text-[13.5px] font-semibold"
          >
            {inspectionResult.formattedLongitude}
          </p>
        </div>
      </div>

      {inspectionResult.feature ? (
        <div className="mt-2 space-y-1 text-[12px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className={mutedText}>
              {inspectionResult.feature.primaryMetricLabel}
            </span>
            <span className="text-right font-semibold">
              {inspectionResult.feature.primaryMetricValue}
            </span>
          </div>
          <p className={`text-[11px] leading-snug ${mutedText}`}>
            {[
              formatInspectionTimestamp(inspectionResult.feature.recordedAt),
              inspectionResult.feature.sessionName
                ? `Session: ${inspectionResult.feature.sessionName}`
                : null,
              inspectionResult.feature.gpsAccuracyMeters !== null
                ? `GPS ±${Math.round(inspectionResult.feature.gpsAccuracyMeters)} m`
                : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Recorded field observation'}
          </p>
          {inspectionResult.feature.secondaryDetail ? (
            <p className={`text-[11px] leading-snug ${mutedText}`}>
              {inspectionResult.feature.secondaryDetail}
            </p>
          ) : null}
        </div>
      ) : (
        <p
          data-testid="inspection-empty-feature"
          className={`mt-2 text-[11.5px] leading-snug ${mutedText}`}
        >
          {inspectionResult.emptyReason ??
            'No recorded feature found at this location.'}
        </p>
      )}

      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          data-testid="copy-lat-btn"
          onClick={() => {
            void handleCopy('lat');
          }}
          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-[10px] border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 ${controlBtnClass}`}
        >
          {copiedKind === 'lat' ? (
            <Check className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">
            {copiedKind === 'lat' ? 'Copied' : 'Copy Lat'}
          </span>
        </button>

        <button
          type="button"
          data-testid="copy-lng-btn"
          onClick={() => {
            void handleCopy('lng');
          }}
          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-[10px] border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 ${controlBtnClass}`}
        >
          {copiedKind === 'lng' ? (
            <Check className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">
            {copiedKind === 'lng' ? 'Copied' : 'Copy Lng'}
          </span>
        </button>

        <button
          type="button"
          data-testid="copy-pair-btn"
          onClick={() => {
            void handleCopy('pair');
          }}
          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-[10px] border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 ${controlBtnClass}`}
        >
          {copiedKind === 'pair' ? (
            <Check className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0" />
          )}
          <span className="truncate">
            {copiedKind === 'pair' ? 'Copied' : 'Copy Pair'}
          </span>
        </button>
      </div>
    </motion.section>
  );
}
