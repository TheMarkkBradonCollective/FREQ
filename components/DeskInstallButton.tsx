import React, { useEffect, useState } from 'react';
import {
  getInstallPrompt,
  initInstallPromptCapture,
  isAppInstalled,
  promptFreqInstall,
  shouldShowInstallButton,
  subscribeInstallPrompt,
} from '../lib/pwa';

/**
 * Small Install button for the desk page. It stays hidden when FREQ Studio is
 * already installed (standalone window) or when the browser cannot install.
 */
const DeskInstallButton: React.FC = () => {
  const [installed, setInstalled] = useState(() => isAppInstalled());
  const [canPrompt, setCanPrompt] = useState(() => Boolean(getInstallPrompt()));

  useEffect(() => {
    initInstallPromptCapture();
    const refresh = () => {
      setInstalled(isAppInstalled());
      setCanPrompt(Boolean(getInstallPrompt()));
    };
    refresh();
    const unsubscribe = subscribeInstallPrompt(refresh);
    window.addEventListener('appinstalled', refresh);
    let media: MediaQueryList | null = null;
    const onMedia = () => refresh();
    try {
      media = window.matchMedia('(display-mode: standalone)');
      media.addEventListener?.('change', onMedia);
    } catch {
      media = null;
    }
    return () => {
      unsubscribe();
      window.removeEventListener('appinstalled', refresh);
      media?.removeEventListener?.('change', onMedia);
    };
  }, []);

  if (!shouldShowInstallButton({ installed, canPrompt })) return null;

  return (
    <button
      type="button"
      onClick={() => void promptFreqInstall()}
      className="freq-btn text-xs"
      aria-label="Install FREQ Studio for Chromebook"
      title="Install FREQ Studio for Chromebook"
    >
      Install FREQ Studio for Chromebook
    </button>
  );
};

export default DeskInstallButton;
