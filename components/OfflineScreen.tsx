import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import RetryButton from './RetryButton';

interface OfflineScreenProps {
  online: boolean;
  error?: string;
  retrying?: boolean;
  onRetry: () => void;
}

/** Friendly full screen shown on the listener app when no stations can load. */
const OfflineScreen: React.FC<OfflineScreenProps> = ({ online, error, retrying = false, onRetry }) => (
  <div className="freq-offline-screen mx-auto flex min-h-full w-full max-w-md flex-col items-center justify-center px-6 py-14 text-center">
    <span className="grid h-20 w-20 place-items-center rounded-full border border-freq-neon/30 bg-freq-neon/10 text-freq-neon">
      {online ? <RefreshCw className="h-9 w-9" /> : <WifiOff className="h-9 w-9" />}
    </span>
    <h1 className="mt-5 text-2xl font-black tracking-tight text-white">
      {online ? 'FREQ is not answering' : 'You are offline'}
    </h1>
    <p className="mt-2 max-w-xs text-sm leading-relaxed text-[#9aa394]">
      {online
        ? 'The station list did not load. Check the connection, then try again.'
        : 'No network right now. FREQ will load your stations and reconnect the stream as soon as the signal is back.'}
    </p>
    {error && online && (
      <p role="alert" className="mt-3 rounded-xl border border-[#c48080]/40 bg-[#c48080]/10 px-3 py-2 text-xs font-semibold text-[#e2b7b7]">
        {error}
      </p>
    )}
    <RetryButton
      onRetry={onRetry}
      busy={retrying}
      countdown={4}
      className="mt-6 inline-flex h-12 min-w-[160px] items-center justify-center gap-2 rounded-full bg-freq-neon px-6 text-sm font-black text-black transition active:scale-95 disabled:opacity-60"
    >
      <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} aria-hidden="true" />
    </RetryButton>
    <p className="mt-4 text-xs font-semibold text-[#8b9a80]">
      {online ? 'Listening resumes when the station list loads.' : 'It will retry on its own when the network comes back.'}
    </p>
  </div>
);

export default OfflineScreen;
