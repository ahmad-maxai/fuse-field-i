import { useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, X } from 'lucide-react';
import {
  ANALYTICS_SECONDARY_PREVIEW_COPY,
  type AnalyticsSecondaryPreviewTarget,
} from '../../data/analyticsVisualFixtures';

export interface AnalyticsPlaceholderOverlayProps {
  target: AnalyticsSecondaryPreviewTarget;
  onClose: () => void;
}

/**
 * Minimal placeholder sheet opened by Area Covered, Pins, or View without inventing
 * unapproved secondary Analytics content.
 */
export function AnalyticsPlaceholderOverlay({
  target,
  onClose,
}: AnalyticsPlaceholderOverlayProps) {
  const shouldReduceMotion = useReducedMotion();
  const copy = ANALYTICS_SECONDARY_PREVIEW_COPY[target];

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      onClick={onClose}
      className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-black/45 pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+20px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)] backdrop-blur-[2px]"
    >
      <motion.div
        onClick={(event) => event.stopPropagation()}
        initial={
          shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1, transition: { duration: 0.14 } }
            : {
                opacity: 1,
                scale: 1,
                y: 0,
                transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] },
              }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0, transition: { duration: 0.1 } }
            : { opacity: 0, scale: 0.96, y: 10, transition: { duration: 0.14 } }
        }
        className="squircle-panel flex w-full max-w-[368px] flex-col gap-4 border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] p-6 text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
      >
        <div className="flex flex-col gap-1.5">
          <p className="text-[12px] font-medium text-[var(--clipmax-fg-muted)]">
            Analytics
          </p>
          <h2 className="text-[18px] font-semibold leading-snug text-[var(--clipmax-fg-primary)]">
            {copy.title}
          </h2>
        </div>

        <p className="text-[13.5px] leading-relaxed text-[var(--clipmax-fg-muted)]">
          {copy.subtitle}
        </p>

        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-[44px] min-h-[44px] w-auto items-center justify-center gap-2 rounded-full border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] px-[18px] text-[14px] font-medium whitespace-nowrap text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
          >
            <ArrowLeft className="h-[17px] w-[17px] shrink-0" strokeWidth={2} aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
      </motion.div>

      <motion.button
        type="button"
        aria-label={`Close ${copy.title}`}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
        initial={
          shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 8 }
        }
        animate={
          shouldReduceMotion
            ? { opacity: 1, transition: { duration: 0.14 } }
            : {
                opacity: 1,
                scale: 1,
                y: 0,
                transition: { duration: 0.2, delay: 0.04, ease: [0.16, 1, 0.3, 1] },
              }
        }
        exit={
          shouldReduceMotion
            ? { opacity: 0, transition: { duration: 0.1 } }
            : { opacity: 0, scale: 0.9, y: 8, transition: { duration: 0.13 } }
        }
        className="circle-control flex h-[56px] w-[56px] shrink-0 items-center justify-center border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
      >
        <X className="h-6 w-6 text-[var(--clipmax-fg-primary)]" strokeWidth={2} />
      </motion.button>
    </div>
  );
}
