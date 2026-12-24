import React, { useEffect, useState } from 'react';
import { BarChart3, Headphones, Music2, Radio, RefreshCw, Users } from 'lucide-react';
import { fetchStationStats, timeAgo, type StationStats } from '../services/socialService';

export const StationStatsPanel: React.FC<{ stationId: string; compact?: boolean; title?: string }> = ({ stationId, compact = false, title = 'Station stats' }) => {
  const [stats, setStats] = useState<StationStats | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let live = true;
    if (!/^[0-9a-f-]{36}$/i.test(stationId)) {
      setState('error');
      return;
    }
    setState('loading');
    fetchStationStats(stationId)
      .then((next) => { if (live) { setStats(next); setState('ready'); } })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [stationId, reloadKey]);

  if (state === 'loading') return <div className="freq-skeleton h-40 rounded-lg" aria-busy="true" />;
  if (state === 'error' || !stats) {
    return (
      <section className="freq-panel p-4" role="alert">
        <h3 className="freq-panel-title">{title}</h3>
        <p className="mt-2 text-sm text-tw-muted">Could not load listening stats right now. Check your connection and try again.</p>
        {/^[0-9a-f-]{36}$/i.test(stationId) && (
          <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="freq-btn mt-3 min-h-[44px]">
            <RefreshCw className="h-4 w-4" /> Retry
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="freq-panel overflow-hidden">
      <div className="freq-panel-head">
        <h3 className="freq-panel-title flex items-center gap-2"><BarChart3 className="h-4 w-4 text-freq-neon" /> {title}</h3>
        <span className="freq-panel-note">real play history</span>
      </div>
      <div className="grid grid-cols-3 divide-x divide-tw-border border-b border-tw-border">
        <div className="px-4 py-3">
          <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-tw-muted"><Headphones className="h-3.5 w-3.5" /> Plays</span>
          <b className="mt-1 block font-mono text-xl text-white">{stats.plays}</b>
        </div>
        <div className="px-4 py-3">
          <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-tw-muted"><Users className="h-3.5 w-3.5" /> Listeners</span>
          <b className="mt-1 block font-mono text-xl text-freq-neon">{stats.listeners}</b>
        </div>
        <div className="px-4 py-3">
          <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-tw-muted"><Radio className="h-3.5 w-3.5" /> Unique</span>
          <b className="mt-1 block font-mono text-xl text-white">{stats.uniqueListeners}</b>
        </div>
      </div>
      <div className={compact ? 'p-4' : 'grid gap-0 md:grid-cols-2 md:divide-x md:divide-tw-border'}>
        <div className={compact ? '' : 'p-4'}>
          <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-tw-muted">Top tracks</h4>
          {stats.topTracks.length === 0 ? (
            <p className="text-sm text-tw-muted">No plays recorded yet.</p>
          ) : (
            <ol className="space-y-1.5">
              {stats.topTracks.slice(0, compact ? 5 : 8).map((track) => (
                <li key={`${track.rank}-${track.fullTitle}`} className="flex items-center gap-2.5 text-[13px]">
                  <span className="freq-chart-rank w-5">{track.rank}</span>
                  <Music2 className="h-3.5 w-3.5 shrink-0 text-freq-neon" />
                  <span className="min-w-0 flex-1 truncate text-tw-text">{track.fullTitle}</span>
                  <span className="font-mono text-[11px] text-tw-muted">{track.plays}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        {!compact && (
          <div className="p-4">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-tw-muted">Recent plays</h4>
            {stats.recent.length === 0 ? (
              <p className="text-sm text-tw-muted">No recent plays.</p>
            ) : (
              <ul className="space-y-1.5">
                {stats.recent.slice(0, 8).map((play) => (
                  <li key={play.id} className="flex items-center gap-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate text-tw-text">{play.fullTitle}</span>
                    <span className="shrink-0 text-[11px] text-tw-muted">{timeAgo(play.playedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default StationStatsPanel;
