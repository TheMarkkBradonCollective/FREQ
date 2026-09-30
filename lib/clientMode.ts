/** Which product shell is running this web bundle. */
export type FreqClient = 'web' | 'listener';

export function freqClient(): FreqClient {
  const raw = import.meta.env.VITE_FREQ_CLIENT;
  return raw === 'listener' ? 'listener' : 'web';
}

/** APK assets, Studio WiFi share, or Android WebView — not the public website. */
export function isBundledListener(): boolean {
  if (freqClient() === 'listener') return true;
  if (typeof navigator !== 'undefined' && /FREQListener/i.test(navigator.userAgent)) return true;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === 'appassets.androidplatform.net') return true;
  }
  return false;
}
