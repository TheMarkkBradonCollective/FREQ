import { isBundledListener } from './clientMode';

/**
 * Register the tiny network-only service worker so phones offer "Install app"
 * for the FREQ site. It never caches streams; audio and API calls go straight
 * to the network.
 */
export function registerFreqServiceWorker(): void {
  if (!import.meta.env.PROD || isBundledListener()) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  if (typeof window === 'undefined' || !window.isSecureContext) return;
  const start = () => {
    try {
      const swUrl = new URL('sw.js', document.baseURI).href;
      void navigator.serviceWorker.register(swUrl).catch(() => undefined);
    } catch {
      /* install still works from the manifest in browsers without a worker URL */
    }
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
