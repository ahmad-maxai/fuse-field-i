import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { PROFILE_VISUAL_FIXTURE } from '../../data/profileVisualFixtures';
import { useOriginOverlayTransition } from '../../hooks/useOriginOverlayTransition';
import type { OverlayOriginRect } from '../../types/navigation';
import { Divider, FloatingScrollViewport } from '../ui';
import { AccountManagementCard } from './AccountManagementCard';
import { AccountStatusCard } from './AccountStatusCard';
import { ProfileHeader } from './ProfileHeader';
import { ProfileInfoCard } from './ProfileInfoCard';

export interface ProfileOverlayProps {
  originRect: OverlayOriginRect | null;
  onClose: () => void;
}

function getDefaultProfileOrigin(): OverlayOriginRect {
  const viewportWidth =
    typeof window !== 'undefined' ? window.innerWidth : 390;
  return {
    top: 16,
    left: Math.max(16, viewportWidth - 64),
    width: 48,
    height: 48,
  };
}

export function ProfileOverlay({ originRect, onClose }: ProfileOverlayProps) {
  const cardSlotRef = useRef<HTMLDivElement | null>(null);
  const closeSlotRef = useRef<HTMLDivElement | null>(null);
  const [closeTargetRect, setCloseTargetRect] =
    useState<OverlayOriginRect | null>(null);

  const {
    targetRect: cardTargetRect,
    originRect: resolvedOrigin,
    flipFromOrigin,
    shouldReduceMotion,
  } = useOriginOverlayTransition(
    cardSlotRef,
    originRect,
    getDefaultProfileOrigin,
  );

  const measureCloseSlot = useCallback(() => {
    const node = closeSlotRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    setCloseTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, []);

  useLayoutEffect(() => {
    measureCloseSlot();
    window.addEventListener('resize', measureCloseSlot);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', measureCloseSlot);

    return () => {
      window.removeEventListener('resize', measureCloseSlot);
      visualViewport?.removeEventListener('resize', measureCloseSlot);
    };
  }, [measureCloseSlot]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const closeExitOffsetX = closeTargetRect
    ? (resolvedOrigin.left +
        resolvedOrigin.width / 2 -
        (closeTargetRect.left + closeTargetRect.width / 2)) *
      0.24
    : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Profile"
      className="fixed inset-0 z-40 flex flex-col items-center justify-start gap-4 pt-[calc(var(--safe-top)+16px)] pb-[calc(var(--safe-bottom)+24px)] pl-[calc(var(--safe-left)+16px)] pr-[calc(var(--safe-right)+16px)]"
    >
      {/* Responsive target geometry slots (measured before paint) */}
      <div
        ref={cardSlotRef}
        aria-hidden="true"
        className="pointer-events-none invisible h-[min(82dvh,calc(100dvh-var(--safe-top)-var(--safe-bottom)-116px))] w-full max-w-[440px] shrink-0"
      />
      <div
        ref={closeSlotRef}
        aria-hidden="true"
        className="pointer-events-none invisible h-[60px] w-[60px] shrink-0"
      />

      {cardTargetRect && flipFromOrigin ? (
        <motion.div
          style={{
            top: cardTargetRect.top,
            left: cardTargetRect.left,
            width: cardTargetRect.width,
            height: cardTargetRect.height,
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
            <FloatingScrollViewport
              fadeSurface="sheet"
              className="min-h-0 flex-1"
              contentClassName="px-5 py-6 min-[390px]:px-6"
            >
              <div className="flex min-h-full flex-col justify-between gap-5">
                <ProfileHeader userId={PROFILE_VISUAL_FIXTURE.userId} />

                <Divider />

                <ProfileInfoCard
                  name={PROFILE_VISUAL_FIXTURE.name}
                  email={PROFILE_VISUAL_FIXTURE.email}
                />

                <Divider />

                <AccountManagementCard />

                <Divider />

                <AccountStatusCard items={PROFILE_VISUAL_FIXTURE.statusItems} />
              </div>
            </FloatingScrollViewport>
          </motion.div>
        </motion.div>
      ) : null}

      {/* Detached 60dp strictly circular close button outside the scrolling card */}
      {closeTargetRect ? (
        <motion.button
          type="button"
          aria-label="Close Profile"
          onClick={onClose}
          style={{
            top: closeTargetRect.top,
            left: closeTargetRect.left,
            width: 60,
            height: 60,
            willChange: 'transform, opacity',
          }}
          initial={
            shouldReduceMotion
              ? { opacity: 0, x: 0, y: 0, scale: 1, rotate: 0 }
              : { opacity: 0, x: 0, y: -12, scale: 0.86, rotate: -12 }
          }
          animate={{
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
            rotate: 0,
            transition: shouldReduceMotion
              ? { duration: 0.14, ease: 'easeOut' }
              : { duration: 0.22, delay: 0.06, ease: [0.22, 1, 0.36, 1] },
          }}
          exit={
            shouldReduceMotion
              ? {
                  opacity: 0,
                  transition: { duration: 0.12, ease: 'easeIn' },
                }
              : {
                  opacity: 0,
                  x: closeExitOffsetX,
                  y: -36,
                  scale: 0.72,
                  rotate: 15,
                  transition: { duration: 0.17, ease: [0.32, 0, 0.2, 1] },
                }
          }
          className="circle-control fixed flex h-[60px] w-[60px] items-center justify-center border border-[var(--clipmax-border-control)] bg-[var(--clipmax-surface-primary)] text-[var(--clipmax-fg-primary)] shadow-[var(--clipmax-shadow-control)] transition-colors duration-150 hover:bg-[var(--clipmax-surface-secondary)] active:bg-[var(--clipmax-surface-secondary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--clipmax-fg-primary)]"
        >
          <X
            className="h-6 w-6 text-[var(--clipmax-fg-primary)]"
            strokeWidth={2}
          />
        </motion.button>
      ) : null}
    </div>
  );
}
