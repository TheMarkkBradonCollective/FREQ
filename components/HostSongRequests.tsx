import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Music2, X } from 'lucide-react';
import SongRequestsSwitch from './SongRequestsSwitch';
import { fetchHostSongRequests, resolveSongRequest } from '../services/songRequestService';
import { timeAgo } from '../services/socialService';
import type { SongRequest } from '../shared/songRequests';

interface Props {
  stationId: string;
  /** Load an accepted request on the desk. Omit when the host has no desk here. */
  onLoadTrack?: (request: SongRequest) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  showSwitch?: boolean;
  title?: string;
}

/** Host requests list for Go Live / on-air: switch, requester name, track, accept or dismiss. */
const HostSongRequests: React.FC<Props> = ({ stationId, onLoadTrack, showSwitch = true, title = 'Song requests' }) => {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [requests, setRequests] = useState<SongRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [loaded, setLoaded] = useState<Record<string, boolean>>({});
  const stationRef = useRef(stationId);
  stationRef.current = stationId;

  const load = useCallback(
    async (quiet = false) => {
      if (!stationId) return;
      const target = stationId;
      if (!quiet) setLoading(true);
      try {
        const data = await fetchHostSongRequests(target);
        if (stationRef.current !== target) return;
        setEnabled(data.enabled);
        setRequests(data.requests);
        setError('');
      } catch (e) {
        if (stationRef.current !== target) return;
        if (!quiet) setError(e instanceof Error ? e.message : 'Could not load song requests.');
      } finally {
        if (!quiet && stationRef.current === target) setLoading(false);
      }
    },
    [stationId],
  );

  useEffect(() => {
    setEnabled(null);
    setRequests([]);
    setLoaded({});
    setNotice('');
    setError('');
    setBusy('');
    void load();
    const timer = window.setInterval(() => void load(true), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  const onSwitched = (next: boolean) => {
    setEnabled(next);
    setNotice(next ? 'Song requests are on.' : 'Song requests are off.');
    void load(true);
  };

  const resolve = async (request: SongRequest, action: 'accept' | 'dismiss') => {
    if (busy) return;
    setBusy(`${action}:${request.id}`);
    setError('');
    setNotice('');
    try {
      const result = await resolveSongRequest(stationId, request.id, action);
      setRequests((current) => current.map((item) => (item.id === request.id ? result.request : item)));
      setNotice(action === 'accept' ? `Accepted ${request.trackTitle}.` : `Dismissed ${request.trackTitle}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update that request.');
    } finally {
      setBusy('');
    }
  };

  const loadOnDesk = async (request: SongRequest) => {
    if (!onLoadTrack || busy) return;
    setBusy(`load:${request.id}`);
    setError('');
    setNotice('');
    try {
      const result = await onLoadTrack(request);
      if (result && result.ok === false) {
        setError(result.error || 'Could not load that track on the desk.');
        return;
      }
      setLoaded((current) => ({ ...current, [request.id]: true }));
      setNotice(`Loaded ${request.trackTitle} on the desk.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load that track on the desk.');
    } finally {
      setBusy('');
    }
  };

  const pending = requests.filter((item) => item.status === 'pending');
  const accepted = requests.filter((item) => item.status === 'accepted');

  const trackLine = (request: SongRequest) =>
    `${request.trackTitle}${request.trackArtist ? ` — ${request.trackArtist}` : ''}`;

  return (
    <section className="rounded-lg border border-tw-border bg-black/30 p-3" aria-label="Song requests for the host">
      {showSwitch ? (
        <SongRequestsSwitch stationId={stationId} onEnabledChange={onSwitched} />
      ) : (
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-white">{title}</h3>
          <span className={`text-[10px] font-bold uppercase tracking-wider ${enabled ? 'text-freq-neon' : 'text-tw-muted'}`}>
            {enabled ? 'On' : 'Off'}
          </span>
        </div>
      )}

      {showSwitch && <div className="my-3 border-t border-tw-border" />}

      {enabled === false ? (
        <p className="text-[11px] leading-relaxed text-tw-muted">
          Song requests are off. Turn them on so listeners can see the host music list and request a song.
        </p>
      ) : loading && requests.length === 0 ? (
        <p className="text-[11px] text-tw-muted">Checking for song requests…</p>
      ) : pending.length === 0 && accepted.length === 0 ? (
        <p className="text-[11px] text-tw-muted">No song requests yet.</p>
      ) : (
        <div className="space-y-3">
          {pending.length > 0 && (
            <div>
              <h4 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-tw-muted">Waiting for you</h4>
              <ul className="space-y-2">
                {pending.map((request) => (
                  <li key={request.id} className="rounded-md border border-tw-border bg-tw-card/60 p-2.5">
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded bg-tw-side text-freq-neon"><Music2 className="h-3.5 w-3.5" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-white">{trackLine(request)}</p>
                        <p className="truncate text-[11px] text-tw-muted">
                          {request.requesterName} · {request.createdAt ? timeAgo(request.createdAt) : 'just now'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => void resolve(request, 'accept')}
                        disabled={Boolean(busy)}
                        className="flex h-7 items-center gap-1 rounded bg-freq-neon px-2.5 text-[11px] font-bold text-black hover:bg-freq-neon-hot disabled:opacity-50"
                      >
                        {busy === `accept:${request.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => void resolve(request, 'dismiss')}
                        disabled={Boolean(busy)}
                        className="flex h-7 items-center gap-1 rounded border border-tw-border px-2.5 text-[11px] font-bold text-tw-muted hover:text-white disabled:opacity-50"
                      >
                        {busy === `dismiss:${request.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />} Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {accepted.length > 0 && (
            <div>
              <h4 className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-tw-muted">Accepted</h4>
              <ul className="space-y-2">
                {accepted.map((request) => (
                  <li key={request.id} className="rounded-md border border-freq-neon/30 bg-freq-neon/5 p-2.5">
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded bg-freq-neon/15 text-freq-neon"><Music2 className="h-3.5 w-3.5" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-white">{trackLine(request)}</p>
                        <p className="truncate text-[11px] text-tw-muted">
                          {request.requesterName}{loaded[request.id] ? ' · loaded on desk' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {onLoadTrack && (
                        <button
                          type="button"
                          onClick={() => void loadOnDesk(request)}
                          disabled={Boolean(busy)}
                          className="flex h-7 items-center gap-1 rounded bg-freq-neon px-2.5 text-[11px] font-bold text-black hover:bg-freq-neon-hot disabled:opacity-50"
                        >
                          {busy === `load:${request.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                          {loaded[request.id] ? 'Load again' : 'Load on desk'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void resolve(request, 'dismiss')}
                        disabled={Boolean(busy)}
                        className="flex h-7 items-center gap-1 rounded border border-tw-border px-2.5 text-[11px] font-bold text-tw-muted hover:text-white disabled:opacity-50"
                      >
                        {busy === `dismiss:${request.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />} Dismiss
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {notice && <p role="status" className="mt-2 text-[11px] font-semibold text-freq-neon">{notice}</p>}
      {error && <p role="alert" className="mt-2 text-[11px] text-freq-alert">{error}</p>}
    </section>
  );
};

export default HostSongRequests;
