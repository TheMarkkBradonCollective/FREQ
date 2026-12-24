import React from 'react';
import { ArrowRight, Headphones } from 'lucide-react';
import type { Station } from '../types';
import { dedupeStations } from '../shared/stationList';

interface LiveNowRowProps {
  stations: Station[];
  onTuneIn: (station: Station) => void;
}

/** One obvious row of every live channel with listener counts. One tap opens and listens. */
export const LiveNowRow: React.FC<LiveNowRowProps> = ({ stations, onTuneIn }) => {
  const live = dedupeStations<Station>(stations).filter((station) => station.isLive).sort((a, b) => b.listeners - a.listeners);
  return (
    <section className="freq-glass rounded-2xl p-4 sm:p-5" aria-label="Live channels">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-black tracking-tight text-white sm:text-lg">
          <span className="flex items-center gap-1.5 rounded-full bg-tw-live/15 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest text-[#f0b8b8]">
            <i className="freq-live-dot" /> Live now
          </span>
          <span className="text-sm font-bold text-tw-muted">{live.length} {live.length === 1 ? 'channel' : 'channels'} on air</span>
        </h2>
        <span className="hidden text-[11px] font-bold uppercase tracking-wider text-tw-muted sm:inline">Tap a channel to listen</span>
      </div>
      {live.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 bg-black/25 px-4 py-4 text-sm text-tw-muted">
          No channels are live right now. Check back soon.
        </p>
      ) : (
        <div className="tw-scroll flex gap-2.5 overflow-x-auto pb-1">
          {live.map((station) => (
            <button
              key={station.id}
              type="button"
              onClick={() => onTuneIn(station)}
              className="group flex min-w-[215px] max-w-[260px] flex-1 items-center gap-3 rounded-2xl border border-white/10 bg-black/35 p-3 text-left transition hover:border-freq-neon hover:bg-freq-neon/10"
            >
              <span className="relative shrink-0">
                <img src={station.avatarUrl} alt="" className="h-11 w-11 rounded-xl object-cover ring-1 ring-white/10" draggable={false} />
                <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-[#0b0f0b] bg-tw-live" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-extrabold text-white group-hover:text-freq-neon">{station.name}</span>
                <span className="block truncate text-[11px] text-tw-muted">@{station.host}{station.genre ? ` · ${station.genre}` : ''}</span>
                <span className="mt-1 flex items-center gap-1 text-[11px] font-bold text-freq-neon">
                  <Headphones className="h-3 w-3" /> {station.listeners} {station.listeners === 1 ? 'listener' : 'listeners'}
                </span>
              </span>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-freq-neon/15 text-freq-neon transition group-hover:bg-freq-neon group-hover:text-black">
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
