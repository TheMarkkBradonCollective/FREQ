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

  if (!isDesktopHost()) return null;

  if (!status) return null;

  return (
    <div className="border-b border-freq-neon/25 bg-gradient-to-r from-freq-neon/10 via-freq-electric/10 to-freq-hot/10 px-4 py-3 text-sm backdrop-blur">
      <div className="max-w-7xl mx-auto flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2 text-white">
          <Wifi className="w-4 h-4 text-freq-neon" />
          <span className="font-black uppercase tracking-wide">On air</span>
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-freq-electric">Share this station</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {status.urls.length === 0 && (
            <span className="text-xs text-tw-muted">No WiFi address yet. Connect to WiFi and reopen FREQ.</span>
          )}
          {status.urls.map((url) => (
            <button
              key={url}
              type="button"
              className="font-mono text-xs px-3 py-1 rounded-full border border-freq-neon/40 bg-black/40 text-freq-neon hover:bg-freq-neon/10"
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
