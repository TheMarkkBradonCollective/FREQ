import React, { useEffect, useState } from 'react';
import { Wifi } from 'lucide-react';
import type { WifiShareStatus } from '../lib/desktopHost';
import { isDesktopHost } from '../lib/desktopHost';

const WifiShareBar: React.FC = () => {
  const [status, setStatus] = useState<WifiShareStatus | null>(null);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    if (!isDesktopHost() || !window.freqStream?.startWifiShare) return;
    let active = true;
    window.freqStream
      .startWifiShare()
      .then((next) => {
        if (active) setStatus(next);
      })
      .catch(() => {
        if (active) setStatus({ running: false, port: 0, urls: [], error: 'Could not open a WiFi port.' });
      });
    return () => {
      active = false;
    };
  }, []);

  if (!isDesktopHost()) {
    const host = window.location.hostname;
    const onLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (!onLoopback) return null;
    return (
      <div className="bg-zinc-900 border-b border-zinc-800 text-xs text-gray-400 px-4 py-2 text-center">
        Phones on this WiFi cannot open localhost. From the project folder run{' '}
        <span className="font-mono text-freq-neon">npm run share</span> and send them the Network link Vite prints.
      </div>
    );
  }

  if (!status) return null;

  return (
    <div className="bg-zinc-900 border-b border-freq-electric/30 text-sm px-4 py-3">
      <div className="max-w-7xl mx-auto flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2 text-white">
          <Wifi className="w-4 h-4 text-freq-electric" />
          <span className="font-bold">WiFi test</span>
          <span className="text-gray-400 text-xs">
            Same WiFi can open this link, tune in, and press play. They hear the mix while this PC is live.
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {status.urls.length === 0 && (
            <span className="text-xs text-gray-500">No WiFi address yet. Connect to WiFi and reopen FREQ.</span>
          )}
          {status.urls.map((url) => (
            <button
              key={url}
              type="button"
              className="font-mono text-xs px-3 py-1 rounded-full border border-freq-electric/40 text-freq-electric hover:bg-freq-electric/10"
              onClick={() => {
                void navigator.clipboard?.writeText(url);
                setCopied(url);
              }}
            >
              {copied === url ? 'Copied' : url}
            </button>
          ))}
        </div>
      </div>
      {status.error && <p className="text-xs text-freq-alert mt-2">{status.error}</p>}
    </div>
  );
};

export default WifiShareBar;
