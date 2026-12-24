import { useCallback, useRef, useState } from 'react';

function scrollTopNear(target: EventTarget | null, root: HTMLElement): number {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== root && el !== document.body) {
    const style = window.getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 2) {
      return el.scrollTop;
    }
    el = el.parentElement;
  }
  return root.scrollTop;
}

/**
 * Pull-to-refresh for the listener app's scroll views.
 * Only starts when the visible list is already at the top, uses a short drag
 * threshold and never blocks normal scrolling.
 */
export function usePullToRefresh(onRefresh: () => Promise<unknown> | void, enabled = true) {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const busy = useRef(false);

  const onTouchStart = useCallback((event: React.TouchEvent<HTMLElement>) => {
    if (!enabled || busy.current) return;
    if (scrollTopNear(event.target, event.currentTarget) > 2) {
      start.current = null;
      return;
    }
    const touch = event.touches[0];
    start.current = { x: touch.clientX, y: touch.clientY, active: true };
  }, [enabled]);

  const onTouchMove = useCallback((event: React.TouchEvent<HTMLElement>) => {
    const state = start.current;
    if (!state?.active || busy.current) return;
    if (scrollTopNear(event.target, event.currentTarget) > 2) {
      start.current = null;
      setPull(0);
      return;
    }
    const touch = event.touches[0];
    const dy = touch.clientY - state.y;
    const dx = Math.abs(touch.clientX - state.x);
    if (dy <= 0 || dx > dy) {
      if (dy < 0) setPull(0);
      return;
    }
    // Resistance makes the pull feel light and deliberate.
    setPull(Math.min(96, Math.round(dy * 0.45)));
  }, []);

  const finish = useCallback(async () => {
    const state = start.current;
    start.current = null;
    if (!state?.active || busy.current) return;
    if (pull < 58) {
      setPull(0);
      return;
    }
    busy.current = true;
    setRefreshing(true);
    setPull(58);
    try {
      await onRefresh();
    } catch {
      /* the page shows its own plain error */
    } finally {
      busy.current = false;
      setRefreshing(false);
      setPull(0);
    }
  }, [onRefresh, pull]);

  const onTouchEnd = useCallback(() => {
    void finish();
  }, [finish]);

  const onTouchCancel = useCallback(() => {
    start.current = null;
    if (!busy.current) setPull(0);
  }, []);

  return {
    pull,
    refreshing,
    ready: pull >= 58,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
  };
}
