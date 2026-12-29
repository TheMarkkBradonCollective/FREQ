import { useCallback, useEffect, useRef } from 'react';

/**
 * S8: press and hold for quick actions.
 * Fires after `ms` of a steady press, cancels when the finger or pointer moves
 * more than 10px, and swallows the click that follows a long press.
 */
export function useLongPress(onLongPress: () => void, ms = 480) {
  const timer = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const fired = useRef(false);
  const handler = useRef(onLongPress);
  handler.current = onLongPress;

  const clear = useCallback(() => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  useEffect(() => clear, [clear]);

  const bind = {
    onPointerDown: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      fired.current = false;
      origin.current = { x: event.clientX, y: event.clientY };
      clear();
      timer.current = window.setTimeout(() => {
        timer.current = null;
        fired.current = true;
        try { navigator.vibrate?.(12); } catch { /* no vibration support */ }
        handler.current();
      }, ms);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (timer.current === null) return;
      if (Math.abs(event.clientX - origin.current.x) > 10 || Math.abs(event.clientY - origin.current.y) > 10) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onPointerLeave: clear,
    onContextMenu: (event: React.MouseEvent) => {
      if (fired.current) event.preventDefault();
    },
  };

  const consumeClick = useCallback(() => {
    if (!fired.current) return false;
    fired.current = false;
    return true;
  }, []);

  return { bind, consumeClick };
}
