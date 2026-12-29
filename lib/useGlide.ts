import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';

/**
 * Measure the active tab inside a container and return the style for a sliding
 * highlight. Mark the active button with data-glide-active="true".
 */
export function useGlide<T extends HTMLElement>(
  activeKey: string | number | null | undefined,
  mode: 'pill' | 'underline' = 'pill',
) {
  const ref = useRef<T>(null);
  const [style, setStyle] = useState<CSSProperties>({ opacity: 0 });
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const active = el.querySelector<HTMLElement>('[data-glide-active="true"]');
      if (!active) {
        setReady(false);
        setStyle({ opacity: 0 });
        return;
      }
      const rect = active.getBoundingClientRect();
      const parent = el.getBoundingClientRect();
      const x = rect.left - parent.left - el.clientLeft + el.scrollLeft;
      const y = rect.top - parent.top - el.clientTop + el.scrollTop;
      if (mode === 'underline') {
        setStyle({
          opacity: 1,
          width: `${rect.width}px`,
          height: '2px',
          transform: `translate(${x.toFixed(2)}px, ${(y + rect.height - 2).toFixed(2)}px)`,
        });
      } else {
        setStyle({
          opacity: 1,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px)`,
        });
      }
      setReady(true);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [activeKey, mode]);

  return { ref, style, ready };
}
