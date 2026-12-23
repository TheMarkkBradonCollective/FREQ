import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, History, Music2, RefreshCw } from 'lucide-react';
import { fetchHistory, readLocalHistory, timeAgo, type PlayItem } from '../services/socialService';
import type { Station } from '../types';

interface Props {
  stations: Station[];
  onTuneIn: (station: Station) => void;
  onSelectStation?: (name: string) => void;
}

const HistoryPage: React.FC<Props> = ({ stations, onTuneIn, onSelectStation }) => {
  const [plays, setPlays] = useState<PlayItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [scope, setScope] = useState<'all' | 'mine'>('all');
  const [stationFilter, setStationFilter] = useState('');
  const local = useMemo(() => readLocalHistory(), []);

  const load = useCallback(() => {
    setState('loading');
    fetchHistory(80)
      .then((rows) => { setPlays(rows); setState('ready'); })
      .catch(() => setState('error'));
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  const stationNames = useMemo(() => Array.from(new Set(plays.map((play) => play.stationName).filter(Boolean))).sort(), [plays]);
  const visible = useMemo(() => plays.filter((play) => !stationFilter || play.stationName === stationFilter), [plays, stationFilter]);
  const findStation = (play: PlayItem) => stations.find((station) => (play.stationId && station.id === play.stationId) || station.name === play.stationName);

  return (
    <div className="mx-auto w-full max-w-[1080px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-tw-border pb-5">
        <div>
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.2em] text-freq-neon">Listening history</p>
          <h1 className="text-[30px] font-extrabold leading-none tracking-tight text-white">Recently played</h1>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-tw-muted">Every song stations publish and listeners hear, newest first. Real play records from the FREQ station API.</p>
        </div>
        <div className="flex items-center gap-1 rounded-md border border-tw-border bg-tw-card p-1">
          <button type="button" onClick={() => setScope('all')} className={`h-8 rounded px-3 text-xs font-bold ${scope === 'all' ? 'bg-freq-neon text-black' : 'text-tw-muted hover:text-white'}`}>All stations</button>
          <button type="button" onClick={() => setScope('mine')} className={`h-8 rounded px-3 text-xs font-bold ${scope === 'mine' ? 'bg-freq-neon text-black' : 'text-tw-muted hover:text-white'}`}>My history</button>
        </div>
      </header>

      {scope === 'mine' ? (
        local.length === 0 ? (
          <div className="freq-empty">
            <History className="h-8 w-8 text-freq-neon" />
            <h2 className="mt-3 text-lg font-bold text-white">Your history starts when you listen</h2>
            <p className="mt-1 max-w-md text-sm text-tw-muted">Play a station and every track you hear is saved here on this device.</p>
          </div>
        ) : (
          <section className="freq-panel overflow-hidden">
            <div className="freq-panel-head"><h2 className="freq-panel-title">On this device</h2><span className="freq-panel-note">{local.length} plays</span></div>
            <ol className="divide-y divide-tw-border">
              {local.map((play, index) => (
                <li key={`${play.at}-${index}`} className="grid grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 hover:bg-tw-hover">
                  <span className="grid h-8 w-8 place-items-center rounded bg-tw-side text-freq-neon"><Music2 className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-tw-text">{play.track}</span>
                    <span className="block truncate text-[11.5px] text-tw-muted">{play.stationName}{play.hostName ? ` · @${play.hostName}` : ''}</span>
                  </span>
                  <span className="text-[11px] text-tw-muted">{timeAgo(play.at)}</span>
                </li>
              ))}
            </ol>
          </section>
        )
      ) : state === 'loading' && plays.length === 0 ? (
        <div className="space-y-2">{[0, 1, 2, 3, 4, 5].map((row) => <div key={row} className="freq-skeleton h-14 rounded-md" />)}</div>
      ) : state === 'error' ? (
        <div className="freq-empty">
          <Clock className="h-8 w-8 text-freq-neon" />
          <h2 className="mt-3 text-lg font-bold text-white">History needs the FREQ server</h2>
          <p className="mt-1 max-w-md text-sm text-tw-muted">The listening history comes from the FREQ station API. Check your connection, then try again.</p>
          <button type="button" onClick={load} className="freq-btn mt-4"><RefreshCw className="h-4 w-4" /> Try again</button>
        </div>
      ) : plays.length === 0 ? (
        <div className="freq-empty">
          <History className="h-8 w-8 text-freq-neon" />
          <h2 className="mt-3 text-lg font-bold text-white">Nothing played yet</h2>
          <p className="mt-1 max-w-md text-sm text-tw-muted">When a station publishes a song or a listener tunes in, the play shows here.</p>
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setStationFilter('')} className={`freq-chip ${stationFilter === '' ? 'freq-chip-on' : ''}`}>All stations</button>
            {stationNames.slice(0, 8).map((name) => (
              <button key={name} type="button" onClick={() => setStationFilter(name === stationFilter ? '' : name)} className={`freq-chip ${stationFilter === name ? 'freq-chip-on' : ''}`}>{name}</button>
            ))}
            <span className="ml-auto text-[11px] text-tw-muted">{visible.length} plays</span>
          </div>
          <section className="freq-panel overflow-hidden">
            <div className="freq-panel-head"><h2 className="freq-panel-title">Latest plays</h2><span className="freq-panel-note">auto-refreshes every 20 s</span></div>
            <ol className="divide-y divide-tw-border">
              {visible.map((play) => {
                const station = findStation(play);
                return (
                  <li key={play.id} className="grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 hover:bg-tw-hover">
                    <span className="grid h-9 w-9 place-items-center rounded bg-tw-side text-freq-neon"><Music2 className="h-4 w-4" /></span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-semibold text-tw-text">{play.title || play.fullTitle}</span>
                      <span className="block truncate text-[11.5px] text-tw-muted">
                        {play.artist && <span>{play.artist} · </span>}
                        {station ? (
                          <button type="button" onClick={() => onSelectStation?.(play.stationName)} className="text-freq-neon hover:underline">{play.stationName}</button>
                        ) : <span>{play.stationName}</span>}
                        {play.genre ? ` · ${play.genre}` : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-right text-[11px] text-tw-muted">{timeAgo(play.playedAt)}</span>
                      {station?.isLive && <button type="button" onClick={() => onTuneIn(station)} className="h-7 rounded bg-freq-neon px-2.5 text-xs font-bold text-black hover:bg-freq-neon-hot">Play</button>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        </>
      )}
    </div>
  );
};

export default HistoryPage;
