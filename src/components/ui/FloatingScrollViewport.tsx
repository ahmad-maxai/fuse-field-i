import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';

export type FloatingScrollSurface = 'sheet' | 'dock' | 'modal';

export interface FloatingScrollViewportProps {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  fadeSurface?: FloatingScrollSurface;
  scrollDataAttr?: string;
}

const SURFACE_VAR_MAP: Record<FloatingScrollSurface, string> = {
  sheet: 'var(--clipmax-sheet-fade-surface)',
  dock: 'var(--clipmax-dock-fade-surface)',
  modal: 'var(--clipmax-modal-fade-surface)',
};

const SCROLL_EDGE_THRESHOLD_PX = 2;

export function FloatingScrollViewport({
  children,
  className = '',
  contentClassName = '',
  fadeSurface = 'sheet',
  scrollDataAttr,
}: FloatingScrollViewportProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const [fadeState, setFadeState] = useState<{
    top: boolean;
    bottom: boolean;
  }>({
    top: false,
    bottom: false,
  });

  const measureEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const { scrollTop, scrollHeight, clientHeight } = el;
    const hasScrollableOverflow =
      scrollHeight > clientHeight + SCROLL_EDGE_THRESHOLD_PX;

    const nextTop =
      hasScrollableOverflow && scrollTop > SCROLL_EDGE_THRESHOLD_PX;
    const nextBottom =
      hasScrollableOverflow &&
      scrollTop + clientHeight < scrollHeight - SCROLL_EDGE_THRESHOLD_PX;

    setFadeState((prev) =>
      prev.top === nextTop && prev.bottom === nextBottom
        ? prev
        : { top: nextTop, bottom: nextBottom },
    );
  }, []);

  useLayoutEffect(() => {
    const scrollEl = scrollRef.current;
    const contentEl = contentRef.current;
    if (!scrollEl) return;

    measureEdges();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            measureEdges();
          })
        : null;

    if (resizeObserver) {
      resizeObserver.observe(scrollEl);
      if (contentEl) {
        resizeObserver.observe(contentEl);
      }
    }

    window.addEventListener('resize', measureEdges);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measureEdges);
    };
  }, [measureEdges, children]);

  const fadeStyle = {
    '--scroll-fade-bg': SURFACE_VAR_MAP[fadeSurface],
  } as CSSProperties;

  return (
    <div
      className={`relative flex min-h-0 flex-col overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        data-scroll-fade="top"
        data-visible={fadeState.top ? 'true' : 'false'}
        style={fadeStyle}
        className={`clipmax-scroll-fade-top absolute inset-x-0 top-0 z-10 ${
          fadeState.top ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div
        ref={scrollRef}
        onScroll={measureEdges}
        {...(scrollDataAttr ? { [scrollDataAttr]: 'true' } : {})}
        className={`clipmax-scroll min-h-0 flex-auto overflow-y-auto ${contentClassName}`}
      >
        <div ref={contentRef} className="min-h-full">
          {children}
        </div>
      </div>

      <div
        aria-hidden="true"
        data-scroll-fade="bottom"
        data-visible={fadeState.bottom ? 'true' : 'false'}
        style={fadeStyle}
        className={`clipmax-scroll-fade-bottom absolute inset-x-0 bottom-0 z-10 ${
          fadeState.bottom ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}
