import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { listChannels, readSelectedChannelId } from '../services/channelService';
import type { StationChannel } from '../shared/liveBreakdown';
import SongRequestsSwitch from './SongRequestsSwitch';

/** Station settings on the site: pick a channel and turn song requests on or off. */
const SiteSongRequestsCard: React.FC = () => {
  const { user } = useAuth();
  const [channels, setChannels] = useState<StationChannel[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      setChannels([]);
      setSelectedId('');
      return;
    }
    let alive = true;
    setLoading(true);
    setError('');
    void listChannels()
      .then((data) => {
        if (!alive) return;
        const next = Array.isArray(data.channels) ? data.channels : [];
        setChannels(next);
        const stored = readSelectedChannelId();
        const pick =
          next.find((channel) => channel.id === stored) ||
          next.find((channel) => channel.id === data.activeChannelId) ||
          next[0] ||
          null;
        setSelectedId(pick ? pick.id : '');
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : 'Could not load your channels.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [user]);

  return (
    <section className="rounded-xl border border-tw-border bg-tw-card p-6" aria-label="Station song requests">
      <h3 className="text-lg font-bold text-white">Station settings</h3>
      <p className="mt-1 text-sm leading-relaxed text-tw-muted">
        Song requests are off by default. When you turn them on for a channel, listeners can open your music list on the live page and request a song.
      </p>
      {!user ? (
        <p className="mt-4 text-sm text-tw-muted">Sign in and pick a channel to change song requests.</p>
      ) : loading ? (
        <p className="mt-4 text-sm text-tw-muted">Loading your channels…</p>
      ) : error ? (
        <p role="alert" className="mt-4 text-sm text-freq-alert">{error}</p>
      ) : channels.length === 0 ? (
        <p className="mt-4 text-sm text-tw-muted">Make a channel first, then you can turn on song requests here.</p>
      ) : (
        <div className="mt-4 space-y-4">
          {channels.length > 1 && (
            <label className="block max-w-sm">
              <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wider text-tw-muted">Channel</span>
              <select
                value={selectedId}
                onChange={(event) => setSelectedId(event.target.value)}
                className="h-10 w-full rounded border border-tw-border bg-black px-3 text-sm text-white focus:border-freq-neon focus:outline-none"
              >
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>{channel.name}</option>
                ))}
              </select>
            </label>
          )}
          {channels.length === 1 && (
            <p className="text-xs font-bold uppercase tracking-wider text-tw-muted">Channel: <span className="text-white normal-case tracking-normal">{channels[0].name}</span></p>
          )}
          {selectedId && <SongRequestsSwitch stationId={selectedId} />}
        </div>
      )}
    </section>
  );
};

export default SiteSongRequestsCard;
