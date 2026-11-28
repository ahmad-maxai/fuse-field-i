import { useCallback, useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';
import { useReducedMotion } from 'motion/react';
import type { OverlayOriginRect } from '../types/navigation';

export interface MeasuredOverlayGeometry {
  targetRect: OverlayOriginRect | null;
  originRect: OverlayOriginRect;
  originRadius: number;
  targetRadius: number;
  shouldReduceMotion: boolean;
}

function getTargetPanelRadius(): number {
  if (
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('corner-shape', 'squircle')
  ) {
    return 40;
  }
  return 28;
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
  const [targetRadius] = useState<number>(() => getTargetPanelRadius());

  const measureSlot = useCallback(() => {
    const node = slotRef.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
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

  const originRadius = Math.min(resolvedOrigin.width, resolvedOrigin.height) / 2;

  return {
    targetRect,
    originRect: resolvedOrigin,
    originRadius,
    targetRadius,
    shouldReduceMotion,
  };
}
