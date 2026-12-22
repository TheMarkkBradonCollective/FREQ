import React from 'react';
import { ArrowRight, Mic, Play, Radio } from 'lucide-react';
import type { Station } from '../types';
import { stationThumb } from '../lib/stationArt';
import { compact } from '../lib/format';

interface FreqHeroProps {
  stations: Station[];
  signedIn: boolean;
  onBrowse: () => void;
  onTuneIn: (station: Station) => void;
  onSignIn: () => void;
  onSignUp: () => void;
  onHostWifi?: () => void;
}

const WALL_COLORS = [
  'linear-gradient(135deg,#b8ff3c,#2df59b)',
  'linear-gradient(135deg,#4fe3ff,#3f7bff)',
  'linear-gradient(135deg,#ff4ecd,#ff8a3d)',
  'linear-gradient(135deg,#ffd24f,#ff8a3d)',
  'linear-gradient(135deg,#c07bff,#4fe3ff)',
  'linear-gradient(135deg,#3df5a0,#4fe3ff)',
];

const FreqHero: React.FC<FreqHeroProps> = ({ stations, signedIn, onBrowse, onTuneIn, onSignIn, onSignUp, onHostWifi }) => {
  const live = stations.filter((station) => station.isLive);
  const listeners = live.reduce((sum, station) => sum + station.listeners, 0);
  const featured = live[0];
  const wall = live.length >= 3 ? live.slice(0, 6) : stations.slice(0, 6);

  return (
    <section className="freq-glass relative mb-9 grid items-center gap-8 overflow-hidden rounded-3xl p-6 sm:p-9 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-freq-electric/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 -left-16 h-72 w-72 rounded-full bg-freq-neon/15 blur-3xl" />
      <div className="relative z-10">
        <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/40 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.2em] text-freq-neon">
          <Radio className="h-3.5 w-3.5" /> Radio, live · no video
        </p>
        <h1 className="text-4xl font-black leading-[0.95] tracking-tighter text-white sm:text-5xl xl:text-6xl">
          Own the air.
          <span className="block bg-gradient-to-r from-freq-neon via-freq-electric to-freq-hot bg-clip-text text-transparent">
            One link. Every listener.
          </span>
        </h1>
        <p className="mt-4 max-w-lg text-sm leading-relaxed text-tw-muted sm:text-base">
          FREQ is live radio made simple. Tune in, react, follow your hosts — or go on air yourself in three clicks
          from FREQ Studio on Windows. Share any station anywhere.
        </p>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => (featured ? onTuneIn(featured) : onBrowse())}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-tw-purple px-6 text-sm font-black text-black shadow-[0_10px_30px_rgba(184,255,60,0.3)] transition hover:-translate-y-0.5 hover:bg-tw-purple-hover"
          >
            <Play className="h-4 w-4 fill-current" /> Listen live
          </button>
          <button
            type="button"
            onClick={() => {
              if (!signedIn) onSignUp();
              else if (onHostWifi) onHostWifi();
              else onBrowse();
            }}
            className="inline-flex h-11 items-center gap-2 rounded-full freq-orb px-6 text-sm font-black"
          >
            <Mic className="h-4 w-4" /> Go on air
          </button>
          {!signedIn && (
            <button type="button" onClick={onSignIn} className="inline-flex h-11 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-5 text-sm font-bold text-tw-text transition hover:border-freq-electric hover:bg-freq-electric/10">
              Sign in <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div>
            <p className="font-mono text-2xl font-black text-white">{live.length}</p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tw-muted">Stations on air</p>
          </div>
          <div>
            <p className="font-mono text-2xl font-black text-white">{compact(listeners)}</p>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-tw-muted">Listening now</p>
          </div>
          <div className="freq-eq" aria-hidden="true">
            {Array.from({ length: 16 }).map((_, index) => (
              <span key={index} style={{ animationDelay: `${(index % 7) * 0.1}s` }} />
            ))}
          </div>
        </div>
      </div>

      <div className="freq-wall-stage relative z-10 hidden sm:block" aria-hidden="true">
        <div className="freq-wall">
          {Array.from({ length: 6 }).map((_, index) => {
            const station = wall[index];
            const name = station?.name || ['Night Drive', 'Lofi Hour', 'Talk Radio', 'Soul FM', 'Bassline', 'Old School'][index];
            return (
              <div key={`${name}-${index}`} className="freq-wall-card">
                <div className="freq-wall-art" style={{ background: WALL_COLORS[index % WALL_COLORS.length] }}>
                  {station ? (
                    <img src={stationThumb(station.name)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-85" draggable={false} />
                  ) : (
                    <span>{name.slice(0, 1)}</span>
                  )}
                </div>
                <div className="px-1 pt-2">
                  <p className="truncate text-[12px] font-bold text-white">{name}</p>
                  <p className="truncate text-[10px] text-tw-muted">{station?.isLive ? `${compact(station.listeners)} listening` : station?.genre || 'FREQ station'}</p>
                </div>
                <span className="freq-live-badge absolute right-3 top-3 !text-[8px]">LIVE</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default FreqHero;
