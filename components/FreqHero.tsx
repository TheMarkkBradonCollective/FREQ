import React from 'react';
import { ArrowRight, Play, Radio } from 'lucide-react';
import type { Station } from '../types';
import { compact } from '../lib/format';
import DecodeText from './DecodeText';
import RollingNumber from './RollingNumber';

interface FreqHeroProps {
  stations: Station[];
  signedIn: boolean;
  onBrowse: () => void;
  onTuneIn: (station: Station) => void;
  onSignIn: () => void;
  onSignUp: () => void;
}

const FreqHero: React.FC<FreqHeroProps> = ({ stations, signedIn, onBrowse, onTuneIn, onSignIn }) => {
  const live = stations.filter((station) => station.isLive);
  const listeners = live.reduce((sum, station) => sum + station.listeners, 0);
  const featured = live[0];

  return (
    <section className="freq-glass relative mb-9 overflow-hidden rounded-3xl p-6 sm:p-9">
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-freq-electric/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-16 h-72 w-72 rounded-full bg-freq-neon/15 blur-3xl" />
      <div className="relative z-10">
        <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">
          <Radio className="h-3.5 w-3.5" /> Radio, live · no video
        </p>
        <h1 className="text-4xl font-black leading-[0.95] tracking-tighter text-white sm:text-5xl xl:text-6xl">
          <DecodeText text="Own the air." />
          <span className="block text-freq-neon">
            One link. Every listener.
          </span>
        </h1>
        <p className="mt-4 max-w-lg text-sm leading-relaxed text-tw-muted sm:text-base">
          FREQ is live radio made simple. Tune in, react, follow your hosts and request songs.
          Share any station with one link.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-magnetic
            onClick={() => (featured ? onTuneIn(featured) : onBrowse())}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-tw-purple px-6 text-sm font-black text-black shadow-none transition hover:-translate-y-0.5 hover:bg-tw-purple-hover"
          >
            <Play className="h-4 w-4 fill-current" /> {featured ? 'Listen live' : 'Browse stations'}
          </button>
          {!signedIn && (
            <button type="button" onClick={onSignIn} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-bold text-tw-text transition hover:border-freq-electric hover:bg-freq-electric/10">
              Log in <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div>
            <p className="font-mono text-2xl font-black text-white"><RollingNumber value={live.length} ariaLabel={`${live.length} stations on air`} /></p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tw-muted">Stations on air</p>
          </div>
          <div>
            <p className="font-mono text-2xl font-black text-white"><RollingNumber value={compact(listeners)} ariaLabel={`${compact(listeners)} listening now`} /></p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tw-muted">Listening now</p>
          </div>
          {live.length > 0 && (
            <div className="freq-eq" aria-hidden="true">
              {Array.from({ length: 16 }).map((_, index) => (
                <span key={index} style={{ animationDelay: `${(index % 7) * 0.1}s` }} />
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default FreqHero;
