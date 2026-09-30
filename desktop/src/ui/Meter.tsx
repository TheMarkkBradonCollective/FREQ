import React, { useEffect, useRef } from 'react';

interface MeterProps {
  read: () => number;
  horizontal?: boolean;
  className?: string;
}

/** Segmented LED meter with a falling peak hold, driven by an animation frame. */
export function Meter({ read, horizontal = false, className = '' }: MeterProps) {
  const cover = useRef<HTMLDivElement>(null);
  const peak = useRef<HTMLDivElement>(null);
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    let raf = 0;
    let held = 0;
    const tick = () => {
      const value = readRef.current();
      held = Math.max(value, held - 0.008);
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
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [horizontal]);

  return (
    <div className={`meter ${horizontal ? 'meter-h' : ''} ${className}`}>
      <div className="meter-cover" ref={cover} />
      <div className="meter-peak" ref={peak} />
      <div className="meter-grid" />
    </div>
  );
}
