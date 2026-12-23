import React, { useCallback, useEffect, useState } from 'react';
import { Activity, History, Music2, Play, Radio } from 'lucide-react';
import type { Station } from '../types';
import { fetchHistory, timeAgo, type PlayItem } from '../services/socialService';
import { compact } from '../lib/format';

interface Props {
  stations: Station[];
  onTuneIn: (station: Station) => void;
  onHistory?: () => void;
}

/** Last.fm-style centre column: what is playing across channels + recently played. */
const FeedPanels: React.FC<Props> = ({ stations, onTuneIn, onHistory }) => {
  const [plays, setPlays] = useState<PlayItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const live = stations.filter((station) => station.isLive).sort((a, b) => b.listeners - a.listeners).slice(0, 5);

  const load = useCallback(() => {
    fetchHistory(12)
      .then((rows) => { setPlays(rows); setState('ready'); })
      .catch(() => setState('error'));
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <div className="mx-auto grid w-full max-w-[1180px] gap-4 px-4 pt-5 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:px-8">
      <section className="freq-panel overflow-hidden">
        <div className="freq-panel-head">
          <h2 className="freq-panel-title flex items-center gap-2"><Radio className="h-4 w-4 text-freq-neon" /> Playing across channels</h2>
          <span className="freq-panel-note">{live.length} on air</span>
        </div>
        {live.length === 0 ? (
          <p className="p-5 text-sm text-tw-muted">No station is on air right now. Recently played is still below.</p>
        ) : (
          <ul className="divide-y divide-tw-border">
            {live.map((station) => (
              <li key={station.id} className="flex items-center gap-3 px-4 py-3 hover:bg-tw-hover">
                <button type="button" onClick={() => onTuneIn(station)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-freq-neon text-black hover:bg-freq-neon-hot" aria-label={`Play ${station.name}`}>
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </button>
                <span className="min-w-0 flex-1">
                  <button type="button" onClick={() => onTuneIn(station)} className="block max-w-full truncate text-left text-[13.5px] font-semibold text-white hover:text-freq-neon">
                    {station.currentTrack || station.showTitle || station.name}
                  </button>
                  <span className="block truncate text-[11.5px] text-tw-muted">{station.name}{station.host ? ` · @${station.host}` : ''}{station.genre ? ` · ${station.genre}` : ''}</span>
                </span>
                <span className="hidden shrink-0 text-right text-[11px] text-freq-neon sm:block">{compact(station.listeners)}<span className="block text-[10px] font-bold uppercase tracking-wider text-tw-muted">listening</span></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="freq-panel overflow-hidden">
        <div className="freq-panel-head">
          <h2 className="freq-panel-title flex items-center gap-2"><History className="h-4 w-4 text-freq-neon" /> Recently played</h2>
          <button type="button" onClick={onHistory} className="text-[11px] font-bold text-freq-neon hover:underline">View all</button>
        </div>
        {state === 'loading' && plays.length === 0 ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((row) => <div key={row} className="freq-skeleton h-10 rounded" />)}</div>
        ) : state === 'error' ? (
          <p className="flex items-start gap-2 p-5 text-sm text-tw-muted"><Activity className="mt-0.5 h-4 w-4 shrink-0 text-freq-neon" /> Recently played loads from the FREQ station API. Check your connection.</p>
        ) : plays.length === 0 ? (
          <p className="p-5 text-sm text-tw-muted">No plays recorded yet. Tune in and the history starts here.</p>
        ) : (
          <ol className="divide-y divide-tw-border">
            {plays.slice(0, 7).map((play) => (
              <li key={play.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-tw-hover">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded bg-tw-side text-freq-neon"><Music2 className="h-3.5 w-3.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-white">{play.title || play.fullTitle}</span>
                  <span className="block truncate text-[11px] text-tw-muted">{play.artist ? `${play.artist} · ` : ''}{play.stationName}</span>
                </span>
                <span className="shrink-0 text-[10.5px] text-tw-muted">{timeAgo(play.playedAt)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
};

export default FeedPanels;
