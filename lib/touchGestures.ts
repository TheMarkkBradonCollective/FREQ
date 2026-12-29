import { useRef } from 'react';

interface SwipeOptions {
  enabled: boolean;
  canEdgeBack: boolean;
  onTabSwipe: (direction: 'next' | 'prev') => void;
  onEdgeBack: () => void;
}

const IGNORE_SELECTOR = 'input, textarea, select, [contenteditable="true"], [role="slider"], [data-no-tab-swipe], .freq-swipe-row, .freq-shelf-stage';

/**
 * S4 / S10: phone touch gestures.
 * - Swipe left or right on a tab page to move to the next or previous tab.
 * - Swipe right from the left screen edge to go back.
 * Inner sliders, swipe rows, inputs and shelves opt out.
 */
export function useSwipeNavigation(options: SwipeOptions) {
  const opts = useRef(options);
  opts.current = options;
  const start = useRef<{ x: number; y: number; time: number; edge: boolean; ignore: boolean } | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    if (event.touches.length !== 1) {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    const target = event.target as Element | null;
    const ignore = Boolean(target && typeof target.closest === 'function' && target.closest(IGNORE_SELECTOR));
    start.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      edge: touch.clientX <= 24,
      ignore,
    };
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const first = start.current;
    start.current = null;
    if (!first || first.ignore || !opts.current.enabled) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    if (Date.now() - first.time > 650) return;
    const dx = touch.clientX - first.x;
    const dy = touch.clientY - first.y;
    if (first.edge && dx > 70 && Math.abs(dy) < 60 && opts.current.canEdgeBack) {
      opts.current.onEdgeBack();
      return;
    }
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    opts.current.onTabSwipe(dx < 0 ? 'next' : 'prev');
  };

  return { onTouchStart, onTouchEnd };
}
