import React, { useEffect, useState } from 'react';
import { BarChart3, Clock, Headphones, Music2, Radio, Users } from 'lucide-react';
import { fetchProfileStats, readChannelHistory, type ProfileData } from '../services/socialService';
import { formatChannelVisit, type ChannelVisit } from '../shared/channelHistory';
import { useAuth } from '../context/AuthContext';

/** Profile stats card: station API stats for the account + this device's channel visits. */
const ProfileStats: React.FC = () => {
  const { user } = useAuth();
  const [data, setData] = useState<ProfileData | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [visits, setVisits] = useState<ChannelVisit[]>(() => readChannelHistory());

  useEffect(() => {
    let live = true;
    setState('loading');
    fetchProfileStats()
      .then((next) => { if (live) { setData(next); setState('ready'); } })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [user?.id]);

  useEffect(() => {
    const refresh = () => setVisits(readChannelHistory());
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const stats = data?.stats;
  const hasServerStats = state === 'ready' && data?.profile && ((stats?.plays || 0) > 0 || data.station);

  return (
    <div className="space-y-4">
      <section className="freq-panel overflow-hidden">
        <div className="freq-panel-head">
          <h2 className="freq-panel-title flex items-center gap-2"><Clock className="h-4 w-4 text-freq-neon" /> Your listening on this device</h2>
          <span className="freq-panel-note">{visits.length} {visits.length === 1 ? 'visit' : 'visits'}</span>
        </div>
        {visits.length === 0 ? (
          <p className="p-4 text-sm text-tw-muted">Tune in to a channel and it shows here with who was on air. No songs are saved.</p>
        ) : (
          <ul className="divide-y divide-tw-border">
            {visits.slice(0, 8).map((visit, index) => (
              <li key={`${visit.at}-${index}`} className="flex items-center gap-2 px-4 py-2.5 text-[13px]">
                <Radio className="h-3.5 w-3.5 shrink-0 text-freq-neon" />
                <span className="min-w-0 flex-1 truncate text-tw-text">{formatChannelVisit(visit)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {user && (
        <section className="freq-panel overflow-hidden">
          <div className="freq-panel-head">
            <h2 className="freq-panel-title flex items-center gap-2"><BarChart3 className="h-4 w-4 text-freq-neon" /> Your stats</h2>
            <span className="freq-panel-note">from FREQ station plays</span>
          </div>
          {state === 'loading' ? (
            <div className="grid grid-cols-3 gap-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="freq-skeleton h-16 rounded" />)}</div>
          ) : !hasServerStats ? (
            <p className="p-4 text-sm text-tw-muted">{state === 'error' ? 'Stats need the FREQ server. Check your connection and reload.' : 'Go on air from FREQ Studio to start your station stats and top tracks.'}</p>
          ) : (
            <>
              <div className="grid grid-cols-3 divide-x divide-tw-border border-b border-tw-border">
                <div className="px-4 py-3">
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-tw-muted"><Headphones className="h-3.5 w-3.5" /> Plays</span>
                  <b className="mt-1 block font-mono text-xl text-white">{stats?.plays ?? 0}</b>
                </div>
                <div className="px-4 py-3">
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-tw-muted"><Users className="h-3.5 w-3.5" /> Listeners</span>
                  <b className="mt-1 block font-mono text-xl text-freq-neon">{stats?.listeners ?? 0}</b>
                </div>
                <div className="px-4 py-3">
                  <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-tw-muted"><Radio className="h-3.5 w-3.5" /> Station</span>
                  <b className="mt-1 block truncate text-sm font-bold text-white">{data?.station?.name || 'Off air'}</b>
                </div>
              </div>
              <div className="grid gap-0 sm:grid-cols-2 sm:divide-x sm:divide-tw-border">
                <div className="p-4">
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-tw-muted">Top tracks</h3>
                  {(stats?.topTracks || []).length === 0 ? (
                    <p className="text-sm text-tw-muted">No tracks played yet.</p>
                  ) : (
                    <ol className="space-y-1.5">
                      {(stats?.topTracks || []).slice(0, 5).map((track) => (
                        <li key={`${track.rank}-${track.fullTitle}`} className="flex items-center gap-2 text-[13px]">
                          <span className="freq-chart-rank w-5">{track.rank}</span>
                          <Music2 className="h-3.5 w-3.5 shrink-0 text-freq-neon" />
                          <span className="min-w-0 flex-1 truncate text-tw-text">{track.fullTitle}</span>
                          <span className="font-mono text-[11px] text-tw-muted">{track.plays}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
                <div className="p-4">
                  <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-tw-muted">Top artists</h3>
                  {(stats?.topArtists || []).length === 0 ? (
                    <p className="text-sm text-tw-muted">No artists yet.</p>
                  ) : (
                    <ol className="space-y-1.5">
                      {(stats?.topArtists || []).slice(0, 5).map((artist) => (
                        <li key={artist.artist} className="flex items-center gap-2 text-[13px]">
                          <span className="freq-chart-rank w-5">{artist.rank}</span>
                          <span className="min-w-0 flex-1 truncate text-tw-text">{artist.artist}</span>
                          <span className="font-mono text-[11px] text-tw-muted">{artist.plays}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};

export default ProfileStats;
