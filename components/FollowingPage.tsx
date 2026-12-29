import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, Heart, Radio } from 'lucide-react';
import type { Station } from '../types';
import { followedStations, readFollows } from '../lib/follows';
import { dedupeStations } from '../shared/stationList';
import { fetchHistory, timeAgo, type PlayItem } from '../services/socialService';
import { compact } from '../lib/format';
import StationCard from './StationCard';
import RetryButton from './RetryButton';

interface Props {
  stations: Station[];
  onTuneIn: (station: Station) => void;
  onBrowse: () => void;
  onSignIn?: () => void;
  onOpenDj?: (station: Station) => void;
}

const FollowingPage: React.FC<Props> = ({ stations, onTuneIn, onBrowse }) => {
  const [activity, setActivity] = useState<PlayItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const followedIds = readFollows();
  const followed = useMemo(() => followedStations(stations), [stations, followedIds.join(',')]);
  const followedNames = useMemo(() => new Set(followed.map((station) => station.name.toLowerCase())), [followed]);
  const followedUuids = useMemo(() => new Set(followed.filter((s) => /^[0-9a-f-]{36}$/i.test(s.id)).map((s) => s.id)), [followed]);

  const load = useCallback(() => {
    setState('loading');
    fetchHistory(80)
      .then((rows) => { setActivity(rows); setState('ready'); })
      .catch(() => setState('error'));
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 20000);
    return () => window.clearInterval(timer);
  }, [load]);

  const filtered = activity.filter((play) => (play.stationId && followedUuids.has(play.stationId)) || followedNames.has(play.stationName.toLowerCase()));
  const suggestions = dedupeStations<Station>(stations).filter((s) => !followedIds.includes(s.id)).sort((a, b) => Number(b.isLive) - Number(a.isLive) || b.listeners - a.listeners).slice(0, 4);

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <header className="mb-6 border-b border-tw-border pb-5">
        <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.2em] text-freq-neon">Following</p>
        <h1 className="text-[30px] font-extrabold leading-none tracking-tight text-white">Your stations and their activity</h1>
        <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-tw-muted">Stations you follow, live first, and the tracks they played recently.</p>
      </header>

      <section className="mb-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[18px] font-bold text-white">Stations you follow</h2>
          <button type="button" onClick={onBrowse} className="text-xs font-bold text-freq-neon hover:underline">Find more stations</button>
        </div>
        {followed.length === 0 ? (
          <div className="freq-empty">
            <Heart className="h-8 w-8 text-freq-neon" />
            <h2 className="mt-3 text-[17px] font-bold text-white">You are not following any stations yet</h2>
            <p className="mt-1 max-w-md text-sm text-tw-muted">Open a station and press Follow. It will show here with its latest activity.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {followed.map((station) => <StationCard key={station.id} station={station} onClick={() => onTuneIn(station)} />)}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="freq-panel overflow-hidden">
          <div className="freq-panel-head">
            <h2 className="freq-panel-title flex items-center gap-2"><Activity className="h-4 w-4 text-freq-neon" /> Activity feed</h2>
            <span className="freq-panel-note">from followed stations</span>
          </div>
          {followed.length === 0 ? (
            <p className="p-5 text-sm text-tw-muted">Follow a station to see its plays here.</p>
          ) : state === 'loading' && filtered.length === 0 ? (
            <div className="space-y-2 p-4">{[0, 1, 2].map((row) => <div key={row} className="freq-skeleton h-12 rounded" />)}</div>
          ) : state === 'error' && filtered.length === 0 ? (
            <div className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <p role="alert" className="text-sm text-tw-muted">Could not load station activity. Check your connection and try again.</p>
              <RetryButton onRetry={load} className="inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-freq-neon/50 bg-freq-neon/10 px-4 text-xs font-bold text-freq-neon" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-5 text-sm text-tw-muted">No recent plays from your stations yet. When they publish a track, it shows here.</p>
          ) : (
            <ol className="divide-y divide-tw-border">
              {filtered.slice(0, 20).map((play) => {
                const station = stations.find((s) => s.name.toLowerCase() === play.stationName.toLowerCase());
                return (
                  <li key={play.id || `${play.stationId}-${play.playedAt}`} className="flex items-center gap-3 px-4 py-3 hover:bg-tw-hover">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-tw-side text-freq-neon"><Radio className="h-4 w-4" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] text-tw-muted"><b className="text-tw-text">{play.stationName}</b> played</span>
                      <span className="block truncate text-[13.5px] font-semibold text-white">{play.fullTitle}</span>
                    </span>
                    <span className="text-[11px] text-tw-muted">{timeAgo(play.playedAt)}</span>
                    {station?.isLive && <button type="button" onClick={() => onTuneIn(station)} className="h-7 rounded bg-freq-neon px-2.5 text-xs font-bold text-black">Play</button>}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="freq-panel overflow-hidden">
          <div className="freq-panel-head"><h2 className="freq-panel-title">Suggested stations</h2><span className="freq-panel-note">live first</span></div>
          {suggestions.length === 0 ? (
            <p className="p-4 text-sm text-tw-muted">No other stations to suggest right now.</p>
          ) : (
            <ul className="divide-y divide-tw-border">
              {suggestions.map((station) => (
                <li key={station.id} className="flex items-center gap-3 px-4 py-3">
                  <img src={station.avatarUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
                  <span className="min-w-0 flex-1">
                    <button type="button" onClick={() => onTuneIn(station)} className="block truncate text-[13px] font-semibold text-white hover:text-freq-neon">{station.name}</button>
                    <span className="block truncate text-[11px] text-tw-muted">{station.isLive ? `${compact(station.listeners)} listening` : station.genre || `@${station.host}`}</span>
                  </span>
                  {station.isLive && <i className="freq-live-dot" />}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

export default FollowingPage;
