import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { PROFILE_VISUAL_FIXTURE } from '../../data/profileVisualFixtures';
import { useOriginOverlayTransition } from '../../hooks/useOriginOverlayTransition';
import type { OverlayOriginRect } from '../../types/navigation';
import { Divider } from '../ui';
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
    originRadius,
    targetRadius,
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

      {cardTargetRect ? (
        <motion.div
          initial={
            shouldReduceMotion
              ? {
                  x: cardTargetRect.left,
                  y: cardTargetRect.top,
                  width: cardTargetRect.width,
                  height: cardTargetRect.height,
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
            x: cardTargetRect.left,
            y: cardTargetRect.top,
            width: cardTargetRect.width,
            height: cardTargetRect.height,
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
              width: Math.max(0, cardTargetRect.width - 2),
              height: Math.max(0, cardTargetRect.height - 2),
            }}
            className="flex flex-col overflow-hidden"
          >
            <div className="clipmax-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6 min-[390px]:px-6">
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
            </div>
          </motion.div>
        </motion.div>
      ) : null}

      {/* Detached 60dp circular squircle close button outside the scrolling card */}
      {closeTargetRect ? (
        <motion.button
          type="button"
          aria-label="Close Profile"
          onClick={onClose}
          initial={
            shouldReduceMotion
              ? {
                  x: closeTargetRect.left,
                  y: closeTargetRect.top,
                  scale: 1,
                  opacity: 0,
                }
              : {
                  x: closeTargetRect.left,
                  y: closeTargetRect.top - 18,
                  scale: 0.72,
                  opacity: 0,
                }
          }
          animate={{
            x: closeTargetRect.left,
            y: closeTargetRect.top,
            scale: 1,
            opacity: 1,
            transition: shouldReduceMotion
              ? { duration: 0.14, ease: 'easeOut' }
              : { duration: 0.22, delay: 0.08, ease: [0.22, 1, 0.36, 1] },
          }}
          exit={
            shouldReduceMotion
              ? {
                  opacity: 0,
                  transition: { duration: 0.12, ease: 'easeIn' },
                }
              : {
                  x: closeTargetRect.left,
                  y: closeTargetRect.top - 28,
                  scale: 0.65,
                  opacity: 0,
                  transition: { duration: 0.16, ease: [0.4, 0, 1, 1] },
                }
          }
          className="squircle-circle fixed top-0 left-0 flex h-[60px] w-[60px] items-center justify-center border border-[rgba(255,255,255,0.14)] bg-[#3C4043] text-[#E8EAED] shadow-[0_6px_18px_rgba(0,0,0,0.34)] transition-colors duration-150 hover:bg-[#5F6368] active:bg-[#5F6368]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EAED]"
        >
          <X className="h-6 w-6 text-[#E8EAED]" strokeWidth={2} />
        </motion.button>
      ) : null}
    </div>
  );
}
