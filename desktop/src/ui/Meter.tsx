import React, { useEffect, useRef } from 'react';

interface MeterProps {
  read: () => number;
  horizontal?: boolean;
  className?: string;
}

/** Segmented LED meter with a falling peak hold. Throttled to ~30 fps and paused while the tab is hidden. */
export function Meter({ read, horizontal = false, className = '' }: MeterProps) {
  const cover = useRef<HTMLDivElement>(null);
  const peak = useRef<HTMLDivElement>(null);
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    let raf = 0;
    let held = 0;
    let lastAt = 0;
    let lastValue = -1;
    let lastHeld = -1;
    const FRAME_MS = 32;
    const tick = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      if (now - lastAt >= FRAME_MS) {
        lastAt = now;
        const value = readRef.current();
        held = Math.max(value, held - 0.016);
        if (Math.abs(value - lastValue) > 0.002 || Math.abs(held - lastHeld) > 0.002) {
          lastValue = value;
          lastHeld = held;
          const empty = `${(1 - value) * 100}%`;
          if (cover.current) {
            if (horizontal) cover.current.style.width = empty;
            else cover.current.style.height = empty;
          }
          if (peak.current) {
            const at = `${Math.min(0.985, held) * 100}%`;
            if (horizontal) peak.current.style.left = at;
            else peak.current.style.bottom = at;
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (!raf && !document.hidden) {
        lastAt = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    const onVisibility = () => {
      if (document.hidden && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      } else {
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [horizontal]);

  return (
    <div className={`meter ${horizontal ? 'meter-h' : ''} ${className}`}>
      <div className="meter-cover" ref={cover} />
      <div className="meter-peak" ref={peak} />
      <div className="meter-grid" />
    </div>
  );
}
