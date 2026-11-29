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
  const { targetRect, flipFromOrigin, shouldReduceMotion } =
    useOriginOverlayTransition(slotRef, originRect, getDefaultSettingsOrigin);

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

      {targetRect && flipFromOrigin ? (
        <motion.div
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            transformOrigin: 'center center',
            willChange: 'transform, opacity',
          }}
          initial={
            shouldReduceMotion
              ? { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 0 }
              : {
                  x: flipFromOrigin.x,
                  y: flipFromOrigin.y,
                  scaleX: flipFromOrigin.scaleX,
                  scaleY: flipFromOrigin.scaleY,
                  opacity: 0.9,
                }
          }
          animate={{
            x: 0,
            y: 0,
            scaleX: 1,
            scaleY: 1,
            opacity: 1,
            transition: shouldReduceMotion
              ? { duration: 0.14, ease: 'easeOut' }
              : { duration: 0.24, ease: [0.22, 1, 0.36, 1] },
          }}
          exit={
            shouldReduceMotion
              ? {
                  opacity: 0,
                  transition: { duration: 0.12, ease: 'easeIn' },
                }
              : {
                  x: flipFromOrigin.x,
                  y: flipFromOrigin.y,
                  scaleX: flipFromOrigin.scaleX,
                  scaleY: flipFromOrigin.scaleY,
                  opacity: [1, 1, 0],
                  transition: {
                    duration: 0.21,
                    ease: [0.32, 0, 0.2, 1],
                    opacity: {
                      duration: 0.21,
                      times: [0, 0.72, 1],
                      ease: 'linear',
                    },
                  },
                }
          }
          className="squircle-panel fixed flex flex-col overflow-hidden border border-[var(--clipmax-border-subtle)] bg-[var(--clipmax-bg-floating-overlay)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-panel)]"
        >
          <motion.div
            style={{ willChange: 'opacity' }}
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: shouldReduceMotion
                ? { duration: 0.12 }
                : { duration: 0.14, delay: 0.06, ease: 'easeOut' },
            }}
            exit={{
              opacity: 0,
              transition: {
                duration: shouldReduceMotion ? 0.1 : 0.08,
                ease: 'easeIn',
              },
            }}
            className="flex min-h-0 flex-1 flex-col overflow-hidden"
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
