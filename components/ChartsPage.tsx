import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, Music2, RefreshCw, Users } from 'lucide-react';
import { fetchCharts, type ChartsData } from '../services/socialService';
import type { Station } from '../types';
import { compact } from '../lib/format';
import { dedupeStations } from '../shared/stationList';
import RetryButton from './RetryButton';
import { useGlide } from '../lib/useGlide';

const RANGES = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
];

interface Props {
  stations: Station[];
  onTuneIn: (station: Station) => void;
  onHistory: () => void;
}

const ChartsPage: React.FC<Props> = ({ stations, onTuneIn, onHistory }) => {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<ChartsData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  const load = useCallback(() => {
    setState('loading');
    fetchCharts(days)
      .then((next) => { setData(next); setState('ready'); })
      .catch(() => setState('error'));
  }, [days]);

  useEffect(() => { load(); }, [load]);

  const live = dedupeStations<Station>(stations).filter((s) => s.isLive).sort((a, b) => b.listeners - a.listeners);
  const maxPlays = Math.max(1, data?.topTracks?.[0]?.plays || 1);
  const rangeGlide = useGlide<HTMLDivElement>(days);

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-tw-border pb-5">
        <div>
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.2em] text-freq-neon">Charts</p>
          <h1 className="text-[30px] font-extrabold leading-none tracking-tight text-white">What FREQ is playing</h1>
          <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-tw-muted">Most played tracks and artists from real station plays. Updates when stations publish songs and listeners tune in.</p>
        </div>
        <div
          ref={rangeGlide.ref}
          className="relative flex items-center gap-1 rounded-md border border-tw-border bg-tw-card p-1"
          role="group"
          aria-label="Chart range"
        >
          <span aria-hidden="true" className="freq-glide !rounded-[4px]" style={rangeGlide.style} data-ready={rangeGlide.ready} />
          {RANGES.map((range) => (
            <button
              key={range.days}
              type="button"
              aria-pressed={days === range.days}
              data-glide-active={days === range.days}
              onClick={() => setDays(range.days)}
              className={`relative z-10 h-8 rounded px-3 text-xs font-bold transition-colors ${days === range.days ? 'text-black' : 'text-tw-muted hover:text-white'}`}
            >
              {range.label}
            </button>
          ))}
        </div>
      </header>

      {state === 'loading' && !data && (
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div className="freq-skeleton h-96 rounded-lg" />
          <div className="freq-skeleton h-96 rounded-lg" />
        </div>
      )}
      {state === 'error' && (
        <div className="freq-empty" role="alert">
          <BarChart3 className="h-8 w-8 text-freq-neon" />
          <h2 className="mt-3 text-lg font-bold text-white">Could not load charts</h2>
          <p className="mt-1 max-w-md text-sm text-tw-muted">Check your connection and try again. Charts fill from real station plays, with no fake rows.</p>
          <RetryButton onRetry={load} className="freq-btn mt-4 min-h-[44px]"><RefreshCw className="h-4 w-4" aria-hidden="true" /></RetryButton>
        </div>
      )}
      {state === 'ready' && data && (
        <>
          <div className="mb-5 flex flex-wrap gap-3 text-xs text-tw-muted">
            <span className="freq-chip"><Music2 className="h-3.5 w-3.5 text-freq-neon" /> {data.totalPlays} plays</span>
            <span className="freq-chip"><Clock className="h-3.5 w-3.5 text-freq-neon" /> Last {data.days} days</span>
            <span className="freq-chip"><Users className="h-3.5 w-3.5 text-freq-neon" /> {live.length} stations on air</span>
          </div>

          {data.topTracks.length === 0 ? (
            <div className="freq-empty">
              <BarChart3 className="h-8 w-8 text-freq-neon" />
              <h2 className="mt-3 text-lg font-bold text-white">No plays in this range yet</h2>
              <p className="mt-1 max-w-md text-sm text-tw-muted">When a station goes on air and publishes a track, it lands here. Choose a longer range or listen now.</p>
              <button type="button" onClick={onHistory} className="freq-btn mt-4">Open listening history</button>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <section className="freq-panel overflow-hidden">
                <div className="freq-panel-head">
                  <h2 className="freq-panel-title">Most played tracks</h2>
                  <span className="freq-panel-note">by plays</span>
                </div>
                <ol className="divide-y divide-tw-border">
                  {data.topTracks.map((track) => (
                    <li key={`${track.fullTitle}-${track.rank}`} className="grid grid-cols-[28px_40px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 hover:bg-tw-hover">
                      <span className="freq-chart-rank">{track.rank}</span>
                      <span className="grid h-10 w-10 place-items-center rounded bg-tw-side text-freq-neon"><Music2 className="h-4 w-4" /></span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px] font-semibold text-tw-text">{track.title || track.fullTitle}</span>
                        <span className="block truncate text-[11.5px] text-tw-muted">{track.artist || track.station || 'Various artists'}</span>
                        <span className="mt-1 block h-1 overflow-hidden rounded bg-tw-border">
                          <i className="block h-full rounded bg-freq-neon" style={{ width: `${Math.max(4, Math.round((track.plays / maxPlays) * 100))}%` }} />
                        </span>
                      </span>
                      <span className="text-right font-mono text-xs text-tw-muted">{track.plays} plays</span>
                    </li>
                  ))}
                </ol>
              </section>

              <div className="space-y-6">
                <section className="freq-panel overflow-hidden">
                  <div className="freq-panel-head">
                    <h2 className="freq-panel-title">Top artists</h2>
                    <span className="freq-panel-note">by plays</span>
                  </div>
                  {data.topArtists.length === 0 ? (
                    <p className="p-4 text-sm text-tw-muted">Tracks need an “Artist - Title” name to list artists.</p>
                  ) : (
                    <ol className="divide-y divide-tw-border">
                      {data.topArtists.map((artist) => (
                        <li key={artist.artist} className="flex items-center gap-3 px-4 py-2.5">
                          <span className="freq-chart-rank w-5">{artist.rank}</span>
                          <span className="grid h-8 w-8 place-items-center rounded-full bg-tw-side text-xs font-bold text-freq-neon">{artist.artist.slice(0, 1).toUpperCase()}</span>
                          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-tw-text">{artist.artist}</span>
                          <span className="font-mono text-[11.5px] text-tw-muted">{artist.plays}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>

                <section className="freq-panel overflow-hidden">
                  <div className="freq-panel-head">
                    <h2 className="freq-panel-title">Stations on air now</h2>
                  </div>
                  {live.length === 0 ? (
                    <p className="p-4 text-sm text-tw-muted">No station is on air right now.</p>
                  ) : (
                    <ul className="divide-y divide-tw-border">
                      {live.slice(0, 6).map((station) => (
                        <li key={station.id} className="flex items-center gap-3 px-4 py-2.5">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-semibold text-tw-text">{station.name}</span>
                            <span className="block truncate text-[11.5px] text-tw-muted">{station.currentTrack || station.genre || `@${station.host}`}</span>
                          </span>
                          <span className="font-mono text-[11px] text-freq-neon">{compact(station.listeners)} listening</span>
                          <button type="button" onClick={() => onTuneIn(station)} className="h-7 rounded bg-freq-neon px-2.5 text-xs font-bold text-black hover:bg-freq-neon-hot">Play</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ChartsPage;
