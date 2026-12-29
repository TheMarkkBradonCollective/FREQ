/**
 * H2: expand the same element.
 * Uses the View Transitions API so a clicked station card morphs into the
 * station page hero. Falls back to an instant switch when unsupported or when
 * the user prefers reduced motion.
 */
export const STATION_HERO_VT = 'freq-station-hero';

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void) => { finished?: Promise<void> };
};

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function runViewTransition(update: () => void): void {
  if (typeof document === 'undefined') {
    update();
    return;
  }
  const doc = document as ViewTransitionDocument;
  if (prefersReducedMotion() || typeof doc.startViewTransition !== 'function') {
    update();
    return;
  }
  try {
    doc.startViewTransition(() => update());
  } catch {
    update();
  }
}

/** Marks the clicked card artwork as the shared element origin. */
export function markStationOrigin(root: Element | null): void {
  if (!root) return;
  const art = root.querySelector<HTMLElement>('[data-vt-art]');
  if (!art) return;
  if (prefersReducedMotion()) return;
  art.style.viewTransitionName = STATION_HERO_VT;
  window.setTimeout(() => {
    if (art.isConnected) art.style.viewTransitionName = '';
  }, 600);
}
