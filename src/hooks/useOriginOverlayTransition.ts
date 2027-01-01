import { useCallback, useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';
import { useReducedMotion } from 'motion/react';
import type { OverlayOriginRect } from '../types/navigation';

export interface OriginFlipTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
}

export interface MeasuredOverlayGeometry {
  targetRect: OverlayOriginRect | null;
  originRect: OverlayOriginRect;
  flipFromOrigin: OriginFlipTransform | null;
  shouldReduceMotion: boolean;
}

export function useOriginOverlayTransition(
  slotRef: RefObject<HTMLDivElement | null>,
  capturedOrigin: OverlayOriginRect | null,
  getFallbackOrigin: () => OverlayOriginRect,
): MeasuredOverlayGeometry {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [targetRect, setTargetRect] = useState<OverlayOriginRect | null>(null);
  const [resolvedOrigin] = useState<OverlayOriginRect>(
    () => capturedOrigin ?? getFallbackOrigin(),
  );

  const measureSlot = useCallback(() => {
    const node = slotRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    setTargetRect((prev) => {
      if (
        prev &&
        Math.abs(prev.top - rect.top) < 0.5 &&
        Math.abs(prev.left - rect.left) < 0.5 &&
        Math.abs(prev.width - rect.width) < 0.5 &&
        Math.abs(prev.height - rect.height) < 0.5
      ) {
        return prev;
      }
      return {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      };
    });
  }, [slotRef]);

  useLayoutEffect(() => {
    measureSlot();

    window.addEventListener('resize', measureSlot);
    const visualViewport = window.visualViewport;
    visualViewport?.addEventListener('resize', measureSlot);

    return () => {
      window.removeEventListener('resize', measureSlot);
      visualViewport?.removeEventListener('resize', measureSlot);
    };
  }, [measureSlot]);

  let flipFromOrigin: OriginFlipTransform | null = null;
  if (targetRect) {
    const originCenterX = resolvedOrigin.left + resolvedOrigin.width / 2;
    const originCenterY = resolvedOrigin.top + resolvedOrigin.height / 2;
    const targetCenterX = targetRect.left + targetRect.width / 2;
    const targetCenterY = targetRect.top + targetRect.height / 2;

    flipFromOrigin = {
      x: originCenterX - targetCenterX,
      y: originCenterY - targetCenterY,
      scaleX: Math.max(
        0.08,
        resolvedOrigin.width / Math.max(1, targetRect.width),
      ),
      scaleY: Math.max(
        0.04,
        resolvedOrigin.height / Math.max(1, targetRect.height),
      ),
    };
  }

  return {
    targetRect,
    originRect: resolvedOrigin,
    flipFromOrigin,
    shouldReduceMotion,
  };
}
