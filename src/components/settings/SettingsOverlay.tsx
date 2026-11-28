import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import {
  SETTINGS_PINNED_FOOTER_CATEGORY,
  SETTINGS_SCROLLABLE_CATEGORIES,
} from '../../data/settingsCategories';
import { useOriginOverlayTransition } from '../../hooks/useOriginOverlayTransition';
import type { OverlayOriginRect } from '../../types/navigation';
import { SettingsFooter } from './SettingsFooter';
import { SettingsHeader } from './SettingsHeader';
import { SettingsMenu } from './SettingsMenu';

export interface SettingsOverlayProps {
  originRect: OverlayOriginRect | null;
  onClose: () => void;
}

function getDefaultSettingsOrigin(): OverlayOriginRect {
  return { top: 16, left: 16, width: 44, height: 44 };
}

export function SettingsOverlay({ originRect, onClose }: SettingsOverlayProps) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const {
    targetRect,
    originRect: resolvedOrigin,
    originRadius,
    targetRadius,
    shouldReduceMotion,
  } = useOriginOverlayTransition(
    slotRef,
    originRect,
    getDefaultSettingsOrigin,
  );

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
      aria-label="Settings"
      className="fixed inset-0 z-40 flex flex-col items-center justify-start pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+16px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)]"
    >
      {/* Responsive target geometry slot (measured before paint) */}
      <div
        ref={slotRef}
        aria-hidden="true"
        className="pointer-events-none invisible h-[calc(100dvh-var(--safe-top)-var(--safe-bottom)-32px)] w-full max-w-[440px]"
      />

      {targetRect ? (
        <motion.div
          initial={
            shouldReduceMotion
              ? {
                  x: targetRect.left,
                  y: targetRect.top,
                  width: targetRect.width,
                  height: targetRect.height,
                  borderRadius: targetRadius,
                  opacity: 0,
                }
              : {
                  x: resolvedOrigin.left,
                  y: resolvedOrigin.top,
                  width: resolvedOrigin.width,
                  height: resolvedOrigin.height,
                  borderRadius: originRadius,
                  opacity: 0.92,
                }
          }
          animate={{
            x: targetRect.left,
            y: targetRect.top,
            width: targetRect.width,
            height: targetRect.height,
            borderRadius: targetRadius,
            opacity: 1,
            transition: shouldReduceMotion
              ? { duration: 0.14, ease: 'easeOut' }
              : { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
          }}
          exit={
            shouldReduceMotion
              ? {
                  opacity: 0,
                  transition: { duration: 0.12, ease: 'easeIn' },
                }
              : {
                  x: resolvedOrigin.left,
                  y: resolvedOrigin.top,
                  width: resolvedOrigin.width,
                  height: resolvedOrigin.height,
                  borderRadius: originRadius,
                  opacity: [1, 1, 0],
                  transition: {
                    duration: 0.24,
                    ease: [0.32, 0, 0.2, 1],
                    opacity: {
                      duration: 0.24,
                      times: [0, 0.72, 1],
                      ease: 'linear',
                    },
                  },
                }
          }
          className="squircle-panel fixed top-0 left-0 flex flex-col overflow-hidden border border-[rgba(255,255,255,0.12)] bg-[#303134]/[0.97] text-[#E8EAED] shadow-[0_10px_28px_rgba(0,0,0,0.42)]"
        >
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
            animate={{
              opacity: 1,
              scale: 1,
              transition: shouldReduceMotion
                ? { duration: 0.12 }
                : { duration: 0.18, delay: 0.08, ease: [0.22, 1, 0.36, 1] },
            }}
            exit={{
              opacity: 0,
              scale: shouldReduceMotion ? 1 : 0.97,
              transition: { duration: 0.11, ease: [0.4, 0, 1, 1] },
            }}
            style={{
              width: Math.max(0, targetRect.width - 2),
              height: Math.max(0, targetRect.height - 2),
            }}
            className="flex flex-col overflow-hidden"
          >
            <SettingsHeader onClose={onClose} />
            <SettingsMenu items={SETTINGS_SCROLLABLE_CATEGORIES} />
            <SettingsFooter item={SETTINGS_PINNED_FOOTER_CATEGORY} />
          </motion.div>
        </motion.div>
      ) : null}
    </div>
  );
}
