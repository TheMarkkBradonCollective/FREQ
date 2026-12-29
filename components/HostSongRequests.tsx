import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Music2, X } from 'lucide-react';
import SongRequestsSwitch from './SongRequestsSwitch';
import SongRequestBoard from './SongRequestBoard';
import { fetchHostSongRequests, resolveSongRequest } from '../services/songRequestService';
import type { SongRequest } from '../shared/songRequests';

interface Props {
  stationId: string;
  /** Load an accepted request on the desk. Omit when the host has no desk here. */
  onLoadTrack?: (request: SongRequest) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string } | void;
  showSwitch?: boolean;
  title?: string;
}

/** Host requests panel: same ranked board as listeners, with the switch and accepted tracks for the desk. */
const HostSongRequests: React.FC<Props> = ({ stationId, onLoadTrack, showSwitch = true, title = 'Song requests' }) => {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [accepted, setAccepted] = useState<SongRequest[]>([]);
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
      try {
        const data = await fetchHostSongRequests(target);
        if (stationRef.current !== target) return;
        setEnabled(data.enabled);
        setAccepted(data.enabled ? data.requests.filter((item) => item.status === 'accepted') : []);
        if (!quiet) setError('');
      } catch (e) {
        if (stationRef.current !== target) return;
        if (!quiet) setError(e instanceof Error ? e.message : 'Could not load song requests.');
      }
    },
    [stationId],
  );

  useEffect(() => {
    setEnabled(null);
    setAccepted([]);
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
    if (!next) setAccepted([]);
    setNotice(next ? 'Song requests are on.' : 'Song requests are off.');
    window.dispatchEvent(new Event('freq:song-request-changed'));
    void load(true);
  };

  const resolveAccepted = async (request: SongRequest) => {
    if (busy) return;
    setBusy(`dismiss:${request.id}`);
    setError('');
    setNotice('');
    try {
      await resolveSongRequest(stationId, request.id, 'dismiss');
      setAccepted((current) => current.filter((item) => item.id !== request.id));
      setNotice(`Dismissed ${request.trackTitle}.`);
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

  const trackLine = (request: SongRequest) =>
    `${request.trackTitle}${request.trackArtist ? ` by ${request.trackArtist}` : ''}`;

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

      <SongRequestBoard
        stationId={stationId}
        signedIn
        embedded
        onChanged={() => void load(true)}
      />

      {enabled !== false && accepted.length > 0 && (
        <div className="mt-3 border-t border-tw-border pt-3">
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
                    onClick={() => void resolveAccepted(request)}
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

      {notice && <p role="status" className="mt-2 text-[11px] font-semibold text-freq-neon">{notice}</p>}
      {error && <p role="alert" className="mt-2 text-[11px] text-freq-alert">{error}</p>}
    </section>
  );
};

export default HostSongRequests;
