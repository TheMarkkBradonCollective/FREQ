import { isBundledListener } from './clientMode.ts';

/** Chrome's install prompt event (not in the standard DOM typings). */
export type FreqInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: 'accepted' | 'dismissed'; platform?: string }>;
};

let deferredPrompt: FreqInstallPromptEvent | null = null;
let captureStarted = false;
const installListeners = new Set<() => void>();

function notifyInstallListeners(): void {
  installListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      /* one listener must not block the rest */
    }
  });
}

/**
 * Register the service worker so the FREQ Studio desk installs and opens
 * offline. It never caches streams; audio, API calls and live relays go
 * straight to the network.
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

/** True when FREQ Studio is already open as an installed Chromebook app. */
export function isAppInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia !== 'function') return false;
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches
    );
  } catch {
    return false;
  }
}

/** Single rule for showing the desk Install button. */
export function shouldShowInstallButton(state: { installed: boolean; canPrompt: boolean }): boolean {
  return !state.installed && state.canPrompt;
}

/**
 * Start listening for the browser install prompt before React mounts so a
 * prompt fired early is not lost.
 */
export function initInstallPromptCapture(): void {
  if (captureStarted || typeof window === 'undefined') return;
  captureStarted = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as FreqInstallPromptEvent;
    notifyInstallListeners();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notifyInstallListeners();
  });
}

export function getInstallPrompt(): FreqInstallPromptEvent | null {
  return deferredPrompt;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  initInstallPromptCapture();
  installListeners.add(listener);
  return () => {
    installListeners.delete(listener);
  };
}

export async function promptFreqInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const prompt = deferredPrompt;
  if (!prompt) return 'unavailable';
  deferredPrompt = null;
  notifyInstallListeners();
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    return choice?.outcome === 'dismissed' ? 'dismissed' : 'accepted';
  } catch {
    return 'dismissed';
  }
}
