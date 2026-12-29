import React from 'react';
import { Play } from './FreqIcons';
import type { Station } from '../types';
import { compact } from '../lib/format';
import { stationThumb } from '../lib/stationArt';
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

const FreqHero: React.FC<FreqHeroProps> = ({ stations, signedIn, onBrowse, onTuneIn, onSignIn, onSignUp }) => {
  const live = stations.filter((station) => station.isLive);
  const listeners = live.reduce((sum, station) => sum + station.listeners, 0);
  const featured = live[0];
  const art = featured ? (featured.artworkUrl || stationThumb(featured.name)) : '';

  return (
    <section className="freq-hero-scene freq-glass relative mb-9 overflow-hidden rounded-3xl p-6 sm:p-9">
      {art && (
        <img
          src={art}
          alt=""
          aria-hidden="true"
          className="freq-hero-art"
          draggable={false}
        />
      )}
      <div className="freq-hero-light" aria-hidden="true" />
      <div className="relative z-10 mx-auto w-full max-w-[1180px]">
        <p className="mb-3 text-xs font-bold text-freq-neon">Live radio, no video</p>
        <h1 className="text-4xl font-black leading-[0.95] tracking-tighter text-white sm:text-5xl xl:text-6xl">
          <DecodeText text="Own the air." />
          <span className="block text-freq-neon">
            One link. Every listener.
          </span>
        </h1>
        <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#c6d2bf] sm:text-base">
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
            <button type="button" onClick={onSignIn} className="inline-flex h-11 items-center rounded-full border border-white/15 bg-white/5 px-5 text-sm font-bold text-tw-text transition hover:border-freq-electric hover:bg-freq-electric/10">
              Log in
            </button>
          )}
        </div>

        <div className="freq-scene-glass mt-6 inline-flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl px-4 py-3">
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
