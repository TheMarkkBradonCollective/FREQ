import React from 'react';
import { Radio, Smartphone } from 'lucide-react';
import ChannelKindBadge from './ChannelKindBadge';
import { CHANNEL_SPECS } from '../lib/channelKind';
import { BROADCAST, CATALOG } from '../shared/broadcastLanguage';

interface ListenerLocalConnectProps {
  onOpenProfile: () => void;
}

/** APK / listener build: no satellite catalog — only hosts on this network. */
const ListenerLocalConnect: React.FC<ListenerLocalConnectProps> = ({ onOpenProfile }) => {
  const spec = CHANNEL_SPECS.local;

  return (
    <section className="mb-8 space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#6e8a5e]/35 bg-[#6e8a5e]/10 px-4 py-3 text-sm text-tw-text">
        <ChannelKindBadge kind="local" />
        <span>
          <strong className="font-semibold">Station link.</strong> Connect to FREQ Producer Studio to open the pre-stream page or listen to the station on air. Scroll down for{' '}
          <strong className="font-semibold">{CATALOG.onlineStationsOnAir.toLowerCase()}</strong> from the public site.
        </span>
      </div>

      <div className="rounded-lg border border-tw-purple/40 bg-tw-purple/10 p-4 sm:p-5">
        <div className="flex gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-tw-purple text-white">
            <Radio className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold text-tw-text">Connect to FREQ Host Studio (EXE → APK)</h2>
            <p className="mt-1 text-sm leading-relaxed text-tw-muted">
              On the host PC, open <strong className="text-tw-text">FREQ Host Studio</strong> and press{' '}
              <strong className="text-tw-text">{BROADCAST.goOnAir}</strong>. Copy the Wi‑Fi link from the top bar (for example{' '}
              <span className="font-mono text-freq-neon">http://192.168.1.10:8787</span>).
            </p>
            <p className="mt-2 text-sm leading-relaxed text-tw-muted">
              <strong className="text-tw-text">Recommended:</strong> paste that link in{' '}
              <button type="button" onClick={onOpenProfile} className="font-semibold text-tw-purple-l hover:underline">
                You → Listener app settings
              </button>
              . The app reloads from the host computer on your network. Audio and chat use that PC only ({spec.persistence.toLowerCase()}).
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-tw-muted">
              <Smartphone className="h-3.5 w-3.5" />
              Same Wi‑Fi as the host PC. Sign-in not required.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ListenerLocalConnect;
