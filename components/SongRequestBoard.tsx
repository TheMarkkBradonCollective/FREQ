import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ListMusic, Loader2, RefreshCw, X } from 'lucide-react';
import {
  nextSongRequestVote,
  rankSongRequests,
  type SongRequest,
  type SongRequestBoard as BoardData,
  type SongRequestVote,
} from '../shared/songRequests';
import {
  fetchSongRequestBoard,
  removeSongRequestVote,
  resolveSongRequest,
  voteSongRequest,
} from '../services/songRequestService';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BOARD_POLL_MS = 3000;
const LOAD_ERROR = 'Could not load song requests. Check your connection and try again.';
const VOTE_ERROR = 'Could not save your vote. Try again.';
const RESOLVE_ERROR = 'Could not update that request. Try again.';

interface Props {
  stationId: string;
  signedIn: boolean;
  onNeedSignIn?: () => void;
  /** The station page already shows the quiet off line above the tabs. */
  hideWhenOff?: boolean;
  /** Render inside an existing panel instead of adding another panel frame. */
  embedded?: boolean;
  className?: string;
  onChanged?: () => void;
}

/** Ranked listener board: one vote per person, host and moderators can accept or dismiss. */
const SongRequestBoard: React.FC<Props> = ({
  stationId,
  signedIn,
  onNeedSignIn,
  hideWhenOff = false,
  embedded = false,
  className = '',
  onChanged,
}) => {
  const [board, setBoard] = useState<BoardData | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyVote, setBusyVote] = useState('');
  const [busyResolve, setBusyResolve] = useState('');
  const stationRef = useRef(stationId);
  stationRef.current = stationId;

  const load = useCallback(
    async (quiet = false) => {
      const target = stationId;
      if (!UUID_RE.test(target)) {
        setBoard(null);
        setStatus('error');
        setError(LOAD_ERROR);
        return;
      }
      if (!quiet) setStatus('loading');
      try {
        const next = await fetchSongRequestBoard(target);
        if (stationRef.current !== target) return;
        setBoard(next);
        setStatus('ready');
        setError('');
      } catch (e) {
        if (stationRef.current !== target) return;
        setError(e instanceof Error && e.message ? e.message : LOAD_ERROR);
        setStatus((previous) => (previous === 'ready' ? 'ready' : 'error'));
      }
    },
    [stationId],
  );

  useEffect(() => {
    setBoard(null);
    setStatus(UUID_RE.test(stationId) ? 'loading' : 'error');
    setError(UUID_RE.test(stationId) ? '' : LOAD_ERROR);
    setNotice('');
    setBusyVote('');
    setBusyResolve('');
    if (!UUID_RE.test(stationId)) return;
    void load(false);
    const timer = window.setInterval(() => void load(true), BOARD_POLL_MS);
    const refresh = () => void load(true);
    window.addEventListener('freq:song-request-changed', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('freq:song-request-changed', refresh);
    };
  }, [stationId, signedIn, load]);

  const handleVote = async (request: SongRequest, arrow: SongRequestVote) => {
    if (!signedIn) {
      setNotice('Sign in to vote on song requests.');
      onNeedSignIn?.();
      return;
    }
    if (busyVote || busyResolve) return;
    const target = stationId;
    const current = request.myVote === 1 || request.myVote === -1 ? request.myVote : null;
    const next = nextSongRequestVote(current, arrow);
    setBusyVote(`${arrow}:${request.id}`);
    setError('');
    setNotice('');
    try {
      const result = next === null
        ? await removeSongRequestVote(target, request.id)
        : await voteSongRequest(target, request.id, next);
      if (stationRef.current !== target) return;
      const updated = result.request;
      setBoard((existing) => {
        if (!existing) return existing;
        return {
          ...existing,
          requests: rankSongRequests(existing.requests.map((item) => {
            if (item.id !== request.id) return item;
            const myVote = updated.myVote === 1 || updated.myVote === -1 ? updated.myVote : null;
            return { ...item, score: updated.score, myVote };
          })),
        };
      });
    } catch (e) {
      if (stationRef.current !== target) return;
      setError(e instanceof Error && e.message ? e.message : VOTE_ERROR);
    } finally {
      setBusyVote('');
    }
  };

  const handleResolve = async (request: SongRequest, action: 'accept' | 'dismiss') => {
    if (busyResolve || busyVote) return;
    const target = stationId;
    setBusyResolve(`${action}:${request.id}`);
    setError('');
    setNotice('');
    try {
      await resolveSongRequest(target, request.id, action);
      if (stationRef.current !== target) return;
      setBoard((existing) => (
        existing ? { ...existing, requests: existing.requests.filter((item) => item.id !== request.id) } : existing
      ));
      setNotice(action === 'accept' ? `Accepted ${request.trackTitle}.` : `Dismissed ${request.trackTitle}.`);
      onChanged?.();
    } catch (e) {
      if (stationRef.current !== target) return;
      setError(e instanceof Error && e.message ? e.message : RESOLVE_ERROR);
    } finally {
      setBusyResolve('');
    }
  };

  if (!UUID_RE.test(stationId)) return null;
  if (board && !board.enabled && hideWhenOff) return null;

  const anyBusy = Boolean(busyVote || busyResolve);

  return (
    <section
      className={`${embedded ? '' : 'freq-panel overflow-hidden'} ${className}`.trim()}
      aria-label="Song request board"
      data-testid="song-request-board"
    >
      {!embedded && (
        <div className="freq-panel-head">
          <h3 className="freq-panel-title flex items-center gap-2">
            <ListMusic className="h-4 w-4 text-freq-neon" /> Song requests
          </h3>
          <span className="freq-panel-note">ranked by votes</span>
        </div>
      )}

      {status === 'loading' && !board ? (
        <p className="flex items-center gap-2 px-4 py-5 text-sm text-tw-muted" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading song requests…
        </p>
      ) : status === 'error' && !board ? (
        <div className="px-4 py-5" role="alert">
          <p className="text-sm text-tw-muted">{error || LOAD_ERROR}</p>
          <button type="button" onClick={() => void load(false)} className="freq-btn mt-3 min-h-[40px]">
            <RefreshCw className="h-4 w-4" /> Try again
          </button>
        </div>
      ) : board && !board.enabled ? (
        <p className="px-4 py-3 text-xs text-tw-muted">Song requests are off.</p>
      ) : board ? (
        <>
          {error && <p role="alert" className="px-4 pt-3 text-xs text-freq-alert">{error}</p>}
          {notice && <p role="status" className="px-4 pt-3 text-xs font-semibold text-freq-neon">{notice}</p>}
          {board.requests.length === 0 ? (
            <p className="px-4 py-6 text-sm text-tw-muted">No song requests yet.</p>
          ) : (
            <ol className="divide-y divide-tw-border" data-testid="song-request-list">
              {board.requests.map((request) => {
                const myVote = request.myVote === 1 || request.myVote === -1 ? request.myVote : null;
                const voting = busyVote === `1:${request.id}` || busyVote === `-1:${request.id}`;
                const resolving = busyResolve === `accept:${request.id}` || busyResolve === `dismiss:${request.id}`;
                const askSignIn = !signedIn;
                return (
                  <li
                    key={request.id}
                    data-testid="song-request-row"
                    data-request-id={request.id}
                    data-score={request.score}
                    className="flex flex-wrap items-start gap-3 px-3 py-3 sm:px-4"
                  >
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleVote(request, 1)}
                        disabled={!askSignIn && anyBusy}
                        aria-pressed={myVote === 1}
                        aria-label={askSignIn ? `Sign in to upvote ${request.trackTitle}` : `Upvote ${request.trackTitle}`}
                        title={askSignIn ? 'Sign in to vote' : myVote === 1 ? 'Remove your upvote' : 'Upvote'}
                        className={`grid h-9 w-9 place-items-center rounded-md border transition-colors disabled:opacity-50 ${
                          myVote === 1
                            ? 'border-freq-neon bg-freq-neon/15 text-freq-neon'
                            : 'border-tw-border text-tw-muted hover:border-freq-neon/50 hover:text-freq-neon'
                        }`}
                      >
                        {busyVote === `1:${request.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" />}
                      </button>
                      <span
                        className="min-w-[2.25rem] text-center font-mono text-sm font-bold text-white"
                        aria-label={`Score ${request.score}`}
                        data-testid="song-request-score"
                      >
                        {request.score}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleVote(request, -1)}
                        disabled={!askSignIn && anyBusy}
                        aria-pressed={myVote === -1}
                        aria-label={askSignIn ? `Sign in to downvote ${request.trackTitle}` : `Downvote ${request.trackTitle}`}
                        title={askSignIn ? 'Sign in to vote' : myVote === -1 ? 'Remove your downvote' : 'Downvote'}
                        className={`grid h-9 w-9 place-items-center rounded-md border transition-colors disabled:opacity-50 ${
                          myVote === -1
                            ? 'border-freq-neon bg-freq-neon/15 text-freq-neon'
                            : 'border-tw-border text-tw-muted hover:border-freq-neon/50 hover:text-freq-neon'
                        }`}
                      >
                        {busyVote === `-1:${request.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowDown className="h-4 w-4" />}
                      </button>
                    </div>

                    <div className="min-w-[150px] flex-1">
                      <p className="break-words text-sm font-semibold text-white">{request.trackTitle}</p>
                      {request.trackArtist && <p className="break-words text-xs text-tw-muted">{request.trackArtist}</p>}
                      <p className="mt-1 text-[11px] text-tw-muted">
                        Asked by <span className="font-semibold text-tw-text">{request.requesterName}</span>
                      </p>
                    </div>

                    {board.canManage && (
                      <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
                        <button
                          type="button"
                          onClick={() => void handleResolve(request, 'accept')}
                          disabled={anyBusy}
                          aria-label={`Accept ${request.trackTitle}`}
                          className="flex h-8 items-center gap-1 rounded bg-freq-neon px-2.5 text-[11px] font-bold text-black hover:bg-freq-neon-hot disabled:opacity-50"
                        >
                          {busyResolve === `accept:${request.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleResolve(request, 'dismiss')}
                          disabled={anyBusy}
                          aria-label={`Dismiss ${request.trackTitle}`}
                          className="flex h-8 items-center gap-1 rounded border border-tw-border px-2.5 text-[11px] font-bold text-tw-muted hover:text-white disabled:opacity-50"
                        >
                          {busyResolve === `dismiss:${request.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />} Dismiss
                        </button>
                      </div>
                    )}
                    {voting && <span className="sr-only">Saving vote…</span>}
                    {resolving && <span className="sr-only">Updating request…</span>}
                  </li>
                );
              })}
            </ol>
          )}
          {!signedIn && <p className="px-4 pb-3 text-[11px] text-tw-muted">Sign in to vote on song requests.</p>}
        </>
      ) : null}
    </section>
  );
};

export default SongRequestBoard;
