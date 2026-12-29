/**
 * Small, dependency-free interaction layer shared by the web app and the
 * Chromebook desk: blur-up images, magnetic primary buttons, scroll reveals
 * and the class that turns on motion only when JavaScript is running.
 */

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function markLoaded(img: HTMLImageElement): void {
  img.setAttribute('data-loaded', '1');
}

function upgradeImage(img: HTMLImageElement): void {
  if (img.hasAttribute('data-no-blur') || img.classList.contains('freq-img-in')) return;
  img.classList.add('freq-img-in');
  if (img.complete) {
    markLoaded(img);
    return;
  }
  img.addEventListener('load', () => markLoaded(img), { once: true });
  img.addEventListener('error', () => markLoaded(img), { once: true });
}

export function installCraft(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => undefined;
  const root = document.documentElement;
  root.classList.add('freq-craft');

  // 1. Blur-up images: sharpen when the real picture arrives.
  const scanImages = (scope: ParentNode) => {
    scope.querySelectorAll<HTMLImageElement>('img').forEach(upgradeImage);
  };
  scanImages(document);

  // 2. Scroll reveal for [data-reveal] blocks (short stagger, one time).
  const revealTargets = new WeakSet<Element>();
  const revealObserver = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-visible');
          revealObserver?.unobserve(entry.target);
        }
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 })
    : null;
  const scanReveals = (scope: ParentNode) => {
    scope.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-visible)').forEach((node) => {
      if (revealTargets.has(node)) return;
      revealTargets.add(node);
      if (revealObserver) revealObserver.observe(node);
      else node.classList.add('is-visible');
    });
  };
  scanReveals(document);

  const mutationObserver = typeof MutationObserver !== 'undefined'
    ? new MutationObserver((records) => {
        for (const record of records) {
          record.addedNodes.forEach((node) => {
            if (!(node instanceof HTMLElement)) return;
            if (node.tagName === 'IMG') upgradeImage(node as HTMLImageElement);
            scanImages(node);
            scanReveals(node);
            if (node.matches?.('[data-reveal]:not(.is-visible)')) scanReveals(node.parentElement ?? node);
          });
        }
      })
    : null;
  mutationObserver?.observe(document.body, { childList: true, subtree: true });

  // 3. Magnetic primary buttons: a small pull toward the pointer.
  const finePointer = typeof window.matchMedia === 'function'
    ? window.matchMedia('(hover: hover) and (pointer: fine)')
    : null;
  let magnetic: HTMLElement | null = null;
  const resetMagnetic = () => {
    if (!magnetic) return;
    magnetic.style.setProperty('--mag-x', '0px');
    magnetic.style.setProperty('--mag-y', '0px');
    magnetic = null;
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || prefersReducedMotion() || (finePointer && !finePointer.matches)) {
      resetMagnetic();
      return;
    }
    const target = event.target instanceof Element
      ? (event.target.closest('.freq-btn-primary, [data-magnetic]') as HTMLElement | null)
      : null;
    if (target !== magnetic) {
      resetMagnetic();
      magnetic = target;
    }
    if (!magnetic) return;
    const rect = magnetic.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const max = 6;
    const x = Math.max(-max, Math.min(max, dx * 0.16));
    const y = Math.max(-max, Math.min(max, dy * 0.24));
    magnetic.style.setProperty('--mag-x', `${x.toFixed(2)}px`);
    magnetic.style.setProperty('--mag-y', `${y.toFixed(2)}px`);
  };
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', resetMagnetic);
  window.addEventListener('blur', resetMagnetic);

  return () => {
    mutationObserver?.disconnect();
    revealObserver?.disconnect();
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerleave', resetMagnetic);
    window.removeEventListener('blur', resetMagnetic);
  };
}
