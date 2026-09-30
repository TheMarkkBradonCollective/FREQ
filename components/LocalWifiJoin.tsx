import React from 'react';
import { Radio, Smartphone } from 'lucide-react';
import { isLocalStudioSession } from '../lib/hostBase';
import { BROADCAST } from '../shared/broadcastLanguage';

/** Shown in the APK / bundled listener before a Studio host is connected. */
const LocalWifiJoin: React.FC<{ onOpenProfile: () => void }> = ({ onOpenProfile }) => {
  if (isLocalStudioSession()) return null;

  return (
    <section className="mb-8 rounded-lg border border-tw-purple/40 bg-tw-purple/10 p-4 sm:p-5">
      <div className="flex gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-tw-purple text-white">
          <Radio className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-tw-text">Beta: listen on your WiFi</h2>
          <p className="mt-1 text-sm leading-relaxed text-tw-muted">
            No FREQ account needed. On a PC, open <strong className="font-semibold text-tw-text">FREQ Host Studio</strong>, press{' '}
            <strong className="font-semibold text-tw-text">{BROADCAST.goOnAir}</strong>, and copy the WiFi link from the top bar. On this phone, paste that link in{' '}
            <button type="button" onClick={onOpenProfile} className="font-semibold text-tw-purple-l hover:underline">
              You → Listener app settings
            </button>{' '}
            (best), or enter it under <strong className="font-semibold text-tw-text">Host on your WiFi</strong> when you tune in.
          </p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-tw-muted">
            <Smartphone className="h-3.5 w-3.5" />
            That is a <strong className="font-semibold text-tw-text">local channel</strong> (same WiFi). Browsing stations here without a host link is the{' '}
            <strong className="font-semibold text-tw-text">satellite channel</strong> experience — online stations from the public site, sign-in to interact, data saved in the cloud.
          </p>
        </div>
      </div>
    </section>
  );
};

export default LocalWifiJoin;
