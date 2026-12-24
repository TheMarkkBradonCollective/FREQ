import React, { useEffect, useState } from 'react';
import { Loader2, Music2 } from 'lucide-react';
import { fetchSongRequests, postSongRequest } from '../services/songRequestService';
import type { SongRequestTrack } from '../shared/songRequests';

interface Props {
  stationId: string;
  live: boolean;
  signedIn: boolean;
  onNeedSignIn: () => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Listener song requests: host music list only when the host turned requests on. */
const SongRequestsPanel: React.FC<Props> = ({ stationId, live, signedIn, onNeedSignIn }) => {
  const [data, setData] = useState<{ enabled: boolean; tracks: SongRequestTrack[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState<Record<string, boolean>>({});
  const [busyTrack, setBusyTrack] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!live || !UUID_RE.test(stationId)) {
      setData(null);
      return;
    }
    let alive = true;
    setRequested({});
    setMessage('');
    setError('');
    const load = () => {
      void fetchSongRequests(stationId)
        .then((next) => {
          if (alive) setData(next);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 8000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [stationId, live]);

  if (!live || !UUID_RE.test(stationId) || !data) return null;
  if (!data.enabled) {
    return <p className="px-4 pt-3 text-[11px] text-tw-muted sm:px-6 lg:px-7">Song requests are off.</p>;
  }

  const request = async (track: SongRequestTrack) => {
    if (!signedIn) {
      onNeedSignIn();
      return;
    }
    if (busyTrack || requested[track.id]) return;
    setBusyTrack(track.id);
    setMessage('');
    setError('');
    try {
      const result = await postSongRequest(stationId, track.id);
      setRequested((current) => ({ ...current, [track.id]: true }));
      setMessage(result.message || `Request sent for ${track.title}.`);
      window.dispatchEvent(new Event('freq:song-request-changed'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send that request.');
    } finally {
      setBusyTrack('');
    }
  };

  const count = data.tracks.length;

  return (
    <section className="mx-4 mt-3 rounded-xl border border-tw-border bg-tw-card/70 px-4 py-3 sm:mx-6 lg:mx-7" aria-label="Song requests">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.18em] text-freq-neon">Song requests</p>
          <p className="mt-0.5 text-xs text-tw-muted">
            {count === 0 ? 'The host has not loaded a music list yet.' : "Open the host's music list and request a song."}
          </p>
        </div>
        {count > 0 && (
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            className="freq-btn shrink-0 px-3 py-1.5 text-xs font-bold"
          >
            {open ? 'Hide music list' : `Show music list (${count})`}
          </button>
        )}
      </div>

      {open && count > 0 && (
        <ul className="mt-3 divide-y divide-tw-border rounded-lg border border-tw-border bg-black/25">
          {data.tracks.map((track) => {
            const done = Boolean(requested[track.id]);
            const busy = busyTrack === track.id;
            return (
              <li key={track.id} className="flex items-center gap-3 px-3 py-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded bg-tw-side text-freq-neon"><Music2 className="h-3.5 w-3.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-white">{track.title}</span>
                  {track.artist && <span className="block truncate text-[11px] text-tw-muted">{track.artist}</span>}
                </span>
                <button
                  type="button"
                  onClick={() => void request(track)}
                  disabled={done || busy}
                  className="flex h-8 shrink-0 items-center gap-1 rounded bg-freq-neon px-3 text-xs font-bold text-black hover:bg-freq-neon-hot disabled:cursor-default disabled:opacity-60"
                >
                  {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                  {done ? 'Requested' : busy ? 'Sending…' : 'Request'}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {message && <p role="status" className="mt-2 text-[11px] font-semibold text-freq-neon">{message}</p>}
      {error && <p role="alert" className="mt-2 text-[11px] text-freq-alert">{error}</p>}
    </section>
  );
};

export default SongRequestsPanel;
