import React from 'react';
import { Radio, Sparkles } from 'lucide-react';
import { BROADCAST } from '../shared/broadcastLanguage';
import type { Station } from '../types';
import { compact } from '../lib/format';

interface SideRailProps {
  stations: Station[];
  activeId?: string;
  onSelect: (station: Station) => void;
}

/** Desktop-only station sidebar for the wide web console. */
const SideRail: React.FC<SideRailProps> = ({ stations, activeId, onSelect }) => (
  <aside className="desktop-side hidden h-full w-[248px] shrink-0 flex-col border-r border-white/10 bg-[#070b13]/70 backdrop-blur-xl lg:flex xl:w-[264px]">
    <div className="flex items-center justify-between px-4 pb-3 pt-4">
      <div>
        <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-freq-neon">Console</p>
        <h2 className="text-[15px] font-extrabold tracking-tight text-white">Stations</h2>
      </div>
      <span className="freq-eq !h-5" aria-hidden="true">
        {Array.from({ length: 4 }).map((_, index) => (
          <span key={index} style={{ animationDelay: `${index * 0.14}s` }} />
        ))}
      </span>
    </div>
    {stations.length === 0 ? (
      <div className="mx-3 rounded-2xl border border-dashed border-white/10 p-4 text-xs leading-relaxed text-tw-muted">
        <Radio className="mb-2 h-4 w-4 text-freq-neon" />
        No stations yet. Tune in when a host goes on air.
      </div>
    ) : (
      <ul className="tw-scroll min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {stations.map((station) => {
          const active = activeId === station.id;
          return (
            <li key={station.id} className="mb-0.5">
              <button
                type="button"
                onClick={() => onSelect(station)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                  active ? 'bg-freq-neon/12 ring-1 ring-freq-neon/35' : 'hover:bg-white/5'
                }`}
              >
                <span className="relative shrink-0">
                  <img src={station.avatarUrl} alt="" className={`h-9 w-9 rounded-full object-cover ${station.isLive ? 'ring-2 ring-freq-live/60' : 'opacity-45 grayscale'}`} />
                  {station.isLive && <i className="freq-live-dot absolute -bottom-0 -right-0 border-2 border-[#070b13]" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[13px] font-bold leading-4 ${station.isLive ? 'text-white' : 'text-tw-muted'}`}>{station.name}</span>
                  <span className="block truncate text-[11px] leading-4 text-tw-muted">{station.genre || `@${station.host}`}</span>
                </span>
                {station.isLive ? (
                  <span className="flex flex-col items-end text-[10.5px] font-bold text-white">
                    <span className="font-mono">{compact(station.listeners)}</span>
                    <span className="text-[9px] font-bold uppercase tracking-wide text-tw-muted">live</span>
                  </span>
                ) : station.phase === 'pre-stream' ? (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-tw-muted">{BROADCAST.preStream}</span>
                ) : (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-tw-muted">{BROADCAST.offAirChannel}</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    )}
    <div className="m-3 rounded-2xl border border-white/10 bg-gradient-to-br from-freq-neon/12 via-freq-electric/8 to-transparent p-3.5">
      <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-freq-neon">
        <Sparkles className="h-3.5 w-3.5" /> Radio only
      </p>
      <p className="mt-1.5 text-[11.5px] leading-relaxed text-tw-muted">
        No video. Just live stations, listener reactions and one share link for every social app.
      </p>
    </div>
  </aside>
);

export default SideRail;
