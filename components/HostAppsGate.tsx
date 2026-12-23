import React from 'react';
import { ArrowLeft, CheckCircle2, Download, Mic, Monitor, Radio, Share2 } from 'lucide-react';
import { PLATFORM } from '../constants/platform';
import { BROADCAST } from '../shared/broadcastLanguage';

interface HostAppsGateProps {
  onBack: () => void;
  channelName?: string;
}

const STEPS = [
  { title: 'Open FREQ Studio', body: 'Download FREQ Studio for Windows from GitHub Releases and sign in once.' },
  { title: 'Pick your channel, then press Go Live', body: 'Choose the channel you made here in the channel picker, then press Go Live. No stream keys to paste.' },
  { title: 'Share one link', body: 'Send your channel link to listeners. They can listen in any browser on any device.' },
];

/** Friendly web page for listeners who want to go on air from the FREQ Studio app. */
const HostAppsGate: React.FC<HostAppsGateProps> = ({ onBack, channelName }) => {
  const windowsClient = PLATFORM.broadcastClients.find((client) => client.id === 'freq-stream-win') ?? PLATFORM.broadcastClients[0];
  const androidClient = PLATFORM.broadcastClients.find((client) => client.id === 'freq-listener-android');

  return (
    <div className="mx-auto w-full max-w-3xl animate-fade-in p-4 pb-24 sm:p-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex h-9 items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 text-sm font-bold text-tw-text transition hover:border-freq-neon"
      >
        <ArrowLeft className="h-4 w-4" /> Back to listening
      </button>

      <div className="freq-glass rounded-3xl p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="freq-orb grid h-14 w-14 shrink-0 place-items-center rounded-2xl">
            <Mic className="h-7 w-7" />
          </span>
          <div>
            <p className="text-[10.5px] font-extrabold uppercase tracking-[0.22em] text-freq-neon">Go on air</p>
            <h1 className="text-3xl font-black tracking-tight text-white">Start your station from FREQ Studio</h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-tw-muted">
              The website is made for listening. To go on air, open FREQ Studio on Windows. No account and no stream keys are needed for WiFi hosting.
            </p>
          </div>
        </div>

        {channelName && (
          <p className="mt-5 inline-flex items-center gap-2 rounded-xl border border-freq-neon/35 bg-freq-neon/10 px-4 py-2.5 text-sm font-bold text-freq-neon">
            <CheckCircle2 className="h-4 w-4" /> Channel selected: {channelName}. Pick it in Studio, then press Go Live.
          </p>
        )}

        <ol className="mt-7 grid gap-3 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="rounded-2xl border border-white/10 bg-black/30 p-4">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-freq-neon/15 font-mono text-xs font-bold text-freq-neon">{index + 1}</span>
              <h2 className="mt-3 text-sm font-extrabold text-white">{step.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-tw-muted">{step.body}</p>
            </li>
          ))}
        </ol>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
          {windowsClient && (
            <a
              href={windowsClient.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-tw-purple px-6 text-sm font-black text-black transition hover:-translate-y-0.5 hover:bg-tw-purple-hover"
            >
              <Download className="h-4 w-4" /> Download FREQ Studio for Windows
            </a>
          )}
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-tw-muted">
            <CheckCircle2 className="h-4 w-4 text-freq-neon" /> Opens GitHub Releases in a new tab
          </span>
        </div>

        <div className="mt-8 grid gap-3 border-t border-white/10 pt-6 text-sm text-tw-muted sm:grid-cols-2">
          <p className="flex items-start gap-2">
            <Monitor className="mt-0.5 h-4 w-4 shrink-0 text-freq-neon" />
            FREQ Studio runs on Windows and handles your microphone, chat and listener reactions in one window.
          </p>
          <p className="flex items-start gap-2">
            <Share2 className="mt-0.5 h-4 w-4 shrink-0 text-freq-neon" />
            Every station has one share link. Send it anywhere, and listeners can open it on phone, tablet or desktop.
          </p>
        </div>
      </div>

      {androidClient && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/25 px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/5 text-freq-electric">
              <Radio className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-white">Want to listen on Android?</p>
              <p className="text-xs text-tw-muted">FREQ Listener is for phones, not for broadcasting.</p>
            </div>
          </div>
          <a
            href={androidClient.href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 text-xs font-bold text-tw-text transition hover:border-freq-neon"
          >
            <Download className="h-3.5 w-3.5" /> Get the Android app
          </a>
        </div>
      )}
    </div>
  );
};

export default HostAppsGate;
