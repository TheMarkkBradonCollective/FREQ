import React, { useEffect, useRef, useState } from 'react';

/** Sits still when the line fits. Scrolls when it is longer than the frame. */
export function ShowTicker({ text }: { text: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  const [scroll, setScroll] = useState(false);

  useEffect(() => {
    const measure = () => {
      const width = frame.current?.clientWidth ?? 0;
      const need = line.current?.scrollWidth ?? 0;
      setScroll(width > 0 && need > width + 8);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (frame.current) observer.observe(frame.current);
    document.fonts?.ready.then(measure).catch(() => undefined);
    return () => observer.disconnect();
  }, [text]);

  if (!text.trim()) return null;

  return (
    <div className="ticker" ref={frame}>
      <span ref={line} className="ticker-measure">{text}</span>
      <div className={scroll ? 'ticker-track ticker-scroll' : 'ticker-track'}>
        <span>{text}</span>
        {scroll && <span>{text}</span>}
      </div>
    </div>
  );
}
