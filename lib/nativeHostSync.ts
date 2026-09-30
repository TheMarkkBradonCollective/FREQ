import { saveHost } from './hostBase';

declare global {
  interface Window {
    FreqNative?: {
      openSettings: () => void;
      /** Android APK: Studio URL from Listener app settings (may be empty). */
      getListenerUrl?: () => string;
    };
  }
}

/** Copy native Studio URL into web storage so bundled UI can reach `/live.mp3` on the LAN. */
export function syncNativeListenerUrl(): string {
  const raw = typeof window !== 'undefined' ? window.FreqNative?.getListenerUrl?.() : undefined;
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';
  return saveHost(trimmed);
}
