import { useLayoutEffect, useRef, type RefObject } from 'react';

interface Box { x: number; y: number; width: number; height: number }

/**
 * FLIP reflow: when key changes, children marked data-flip-id glide from their
 * old position to the new one instead of jumping. Reduced motion skips it.
 */
export function useFlip<T extends HTMLElement>(ref: RefObject<T | null>, key: string): void {
  const previous = useRef<Map<string, Box>>(new Map());
  const first = useRef(true);

  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const reduce = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nodes = Array.from(root.querySelectorAll<HTMLElement>('[data-flip-id]'));
    const next = new Map<string, Box>();
    for (const node of nodes) {
      const id = node.getAttribute('data-flip-id');
      if (!id) continue;
      const rect = node.getBoundingClientRect();
      const box = { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
      next.set(id, box);
      const before = previous.current.get(id);
      if (!first.current && before && !reduce && typeof node.animate === 'function') {
        const dx = before.x - box.x;
        const dy = before.y - box.y;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          node.animate(
            [{ transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` }, { transform: 'none' }],
            { duration: 240, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
          );
        }
      }
    }
    previous.current = next;
    first.current = false;
  }, [ref, key]);
}
