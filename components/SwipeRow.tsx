import React, { useCallback, useRef, useState } from 'react';

interface SwipeRowProps {
  children: React.ReactNode;
  /** Buttons shown in the trailing panel after a left swipe. */
  actions: React.ReactNode;
  actionsLabel: string;
  className?: string;
  /** Panel width in pixels. Keep the actions inside this width. */
  width?: number;
}

/**
 * Mobile swipe row: drag left to reveal trailing actions, drag right or tap
 * the row to close. Mouse drag works too. Keyboard focus into the actions
 * opens the row, and reduced motion snaps without a slide.
 */
const SwipeRow: React.FC<SwipeRowProps> = ({ children, actions, actionsLabel, className = '', width = 136 }) => {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const offsetRef = useRef(0);
  const drag = useRef({ active: false, startX: 0, startY: 0, base: 0, locked: false });
  const rootRef = useRef<HTMLDivElement>(null);

  const applyOffset = useCallback((next: number) => {
    offsetRef.current = next;
    setOffset(next);
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as Element).closest('.freq-swipe-actions')) return;
    drag.current = { active: true, startX: event.clientX, startY: event.clientY, base: offsetRef.current, locked: false };
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state.active) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        state.active = false;
        return;
      }
      state.locked = true;
      try {
        rootRef.current?.setPointerCapture(event.pointerId);
      } catch {
        /* capture is optional */
      }
      setDragging(true);
    }
    const next = Math.min(0, Math.max(-width, state.base + dx));
    applyOffset(next);
  };

  const finish = () => {
    const state = drag.current;
    if (!state.active) return;
    state.active = false;
    setDragging(false);
    applyOffset(offsetRef.current <= -width * 0.35 ? -width : 0);
  };

  const onClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (offsetRef.current >= 0) return;
    if ((event.target as Element).closest('.freq-swipe-actions')) return;
    event.preventDefault();
    event.stopPropagation();
    applyOffset(0);
  };

  return (
    <div
      ref={rootRef}
      className={`freq-swipe-row ${dragging ? 'is-dragging' : ''} ${offset < -1 ? 'is-open' : ''} ${className}`.trim()}
      style={{ '--swipe-w': `${width}px` } as React.CSSProperties}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onPointerLeave={finish}
      onClickCapture={onClickCapture}
      onFocusCapture={(event) => {
        if ((event.target as Element).closest('.freq-swipe-actions')) applyOffset(-width);
      }}
      onBlurCapture={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) applyOffset(0);
      }}
    >
      <div className="freq-swipe-actions" role="group" aria-label={actionsLabel}>
        {actions}
      </div>
      <div
        className="freq-swipe-front"
        style={dragging ? { transform: `translateX(${offset}px)`, transition: 'none' } : undefined}
      >
        {children}
      </div>
    </div>
  );
};

export default SwipeRow;
