import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canTeamRunCommand,
  canUseDeck,
  teamCan,
  teamRoleLabel,
  type DeckId,
  type TeamAction,
} from '../shared/channelTeam';
import type { StationChatMessage } from '../shared/cohost';
import type { SongRequest } from '../shared/songRequests';
import { chatAuthorName, sendStationChat, type ChatSendPrompt } from '../shared/stationChat';
import { postStationChat } from '../services/cohostService';
import { fetchHostSongRequests, resolveSongRequest } from '../services/songRequestService';
import {
  clearTeamChat,
  fetchTeamState,
  sendTeamCommand,
  type TeamStateResponse,
} from '../services/teamService';

interface TeamRoomProps {
  stationId: string;
  onExit: () => void;
}

const TeamRoom: React.FC<TeamRoomProps> = ({ stationId, onExit }) => {
  const [state, setState] = useState<TeamStateResponse | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<ChatSendPrompt | null>(null);
  const [pendingChats, setPendingChats] = useState<StationChatMessage[]>([]);
  const [libraryPick, setLibraryPick] = useState<Record<DeckId, string>>({ A: '', B: '' });
  const [requests, setRequests] = useState<SongRequest[]>([]);
  const timerRef = useRef<number>(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const stationRef = useRef(stationId);
  stationRef.current = stationId;

  useEffect(() => {
    setState(null);
    setError('');
    setNotice('');
    setBusy('');
    setChatDraft('');
    setChatSending(false);
    setChatError(null);
    setPendingChats([]);
    setRequests([]);
    setLibraryPick({ A: '', B: '' });
  }, [stationId]);

  const refresh = useCallback(async () => {
    const target = stationId;
    try {
      const next = await fetchTeamState(target);
      if (stationRef.current !== target) return;
      setState(next);
      setError('');
    } catch (e) {
      if (stationRef.current !== target) return;
      setError(e instanceof Error ? e.message : 'Could not load the team room.');
    }
  }, [stationId]);

  useEffect(() => {
    let dead = false;
    const tick = async () => {
      await refresh();
      if (dead) return;
      timerRef.current = window.setTimeout(() => { void tick(); }, 1200);
    };
    void tick();
    return () => {
      dead = true;
      window.clearTimeout(timerRef.current);
    };
  }, [refresh]);

  const canDrop = Boolean(state && teamCan(state.member.role, 'drop_requests', { commandsAllowed: state.member.commandsAllowed }));
  const canClear = Boolean(state && teamCan(state.member.role, 'moderate_chat', { commandsAllowed: state.member.commandsAllowed }));

  const loadRequests = useCallback(async () => {
    if (!canDrop) return;
    const target = stationId;
    try {
      const data = await fetchHostSongRequests(target);
      if (stationRef.current !== target) return;
      setRequests(data.requests.filter((item) => item.status !== 'dismissed'));
    } catch { /* request list is optional here */ }
  }, [canDrop, stationId]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests, state?.revision]);

  const displayMessages = useMemo(
    () => [...(state?.messages ?? []), ...pendingChats],
    [state?.messages, pendingChats],
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: 'end' });
  }, [displayMessages.length, displayMessages[displayMessages.length - 1]?.id]);

  const act = async (key: string, fn: () => Promise<void | string>) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      const result = await fn();
      if (typeof result === 'string') setNotice(result);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That action did not go through.');
    } finally {
      setBusy('');
    }
  };

  const runCommand = (kind: string, payload: Record<string, unknown> = {}) =>
    act(kind, async () => {
      await sendTeamCommand(stationId, kind, payload);
      return '';
    });

  const sendChat = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = chatDraft.trim();
    if (!text || chatSending) return;
    setChatSending(true);
    setChatError(null);
    const result = await sendStationChat({
      signedIn: true,
      stationId,
      text,
      authorName: chatAuthorName({ displayName: state?.member.displayName, handle: state?.member.handle }),
      post: postStationChat,
      onOptimistic: (line) => setPendingChats((current) => (current.some((item) => item.id === line.id) ? current : [...current, line])),
      onConfirm: async (pendingId) => {
        setPendingChats((current) => current.filter((item) => item.id !== pendingId));
        await refresh();
      },
      onRollback: (pendingId) => setPendingChats((current) => current.filter((item) => item.id !== pendingId)),
    });
    setChatSending(false);
    if (!result.ok) {
      setChatError(result.error);
      return;
    }
    setChatDraft('');
  };

  if (!state) {
    return (
      <div className="min-h-screen bg-freq-black p-4 text-white">
        <div className="mx-auto max-w-3xl rounded-lg border border-freq-neon/35 bg-tw-card p-4">
          <p className="text-sm text-tw-muted">{error || 'Loading team room…'}</p>
          <button type="button" onClick={onExit} className="freq-btn mt-3 text-xs">Back to FREQ</button>
        </div>
      </div>
    );
  }

  const role = state.member.role;
  const options = { commandsAllowed: state.member.commandsAllowed };
  const holders = { deckAUserId: state.deckPositions.A?.userId ?? null, deckBUserId: state.deckPositions.B?.userId ?? null };
  const canGoLive = teamCan(role, 'go_live', options);
  const canDesk = canTeamRunCommand(role, 'fx.set', options);
  const canChat = teamCan(role, 'chat', options);
  const abilities = state.member.abilities;

  const deckCard = (deck: DeckId) => {
    const view = state.snapshot.decks[deck];
    const holder = state.deckPositions[deck];
    const allowedByRole = teamCan(role, view.playing ? 'play_deck' : 'load_deck', options);
    const allowedByLock = canUseDeck({ role, userId: state.member.userId, deck, holders });
    const canLoad = allowedByRole && allowedByLock && canTeamRunCommand(role, 'deck.load', options);
    const canPlay = allowedByRole && allowedByLock && canTeamRunCommand(role, view.playing ? 'deck.pause' : 'deck.play', options);
    const canCue = allowedByRole && allowedByLock && canTeamRunCommand(role, 'deck.cue', options);
    const lockText = !holder
      ? (role === 'owner' ? 'Free deck — only the owner can use it until it is assigned.' : 'No one holds this deck yet. Ask the owner to assign it.')
      : holder.userId === state.member.userId
        ? 'You hold this deck.'
        : `Locked to ${holder.name}. Only the holder can load or play it.`;
    const pick = libraryPick[deck] || view.trackId || state.snapshot.library[0]?.id || '';
    return (
      <div key={deck} className="rounded-lg border border-tw-border bg-tw-card p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded border border-freq-neon/60 px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-freq-neon">DECK {deck}</span>
            <span className="font-mono text-[11px] text-tw-muted">{view.playing ? 'PLAYING' : 'STOPPED'}</span>
          </div>
          <span className="text-[11px] text-tw-muted">Held by: <span className="font-semibold text-freq-neon">{holder?.name || 'No one'}</span></span>
        </div>
        <p className="mt-2 truncate text-sm font-bold text-white">{view.hasTrack ? view.title : 'No track loaded'}</p>
        <p className="truncate text-xs text-tw-muted">{view.hasTrack ? view.artist : 'Load a track from the desk library'}</p>
        <p className="mt-1 text-[11px] text-tw-muted">{lockText}</p>
        {holdeIsAllowed(allowedByRole, allowedByLock, role) && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={pick}
              onChange={(e) => setLibraryPick((prev) => ({ ...prev, [deck]: e.target.value }))}
              disabled={!canLoad || state.snapshot.library.length === 0}
              aria-label={`Track for Deck ${deck}`}
              className="h-9 min-w-0 flex-1 rounded border border-tw-border bg-tw-black px-2 text-xs text-white disabled:opacity-40"
            >
              {state.snapshot.library.length === 0 && <option value="">No tracks in desk library</option>}
              {state.snapshot.library.map((track) => (
                <option key={track.id} value={track.id}>{track.title}{track.artist ? ` — ${track.artist}` : ''}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!canLoad || !pick || busy === 'deck.load'}
              onClick={() => void runCommand('deck.load', { deck, trackId: pick })}
              className="h-9 rounded border border-freq-neon/60 px-3 text-xs font-bold text-freq-neon hover:bg-freq-neon/10 disabled:opacity-40"
            >
              Load
            </button>
            <button
              type="button"
              disabled={!canPlay || !view.hasTrack || busy === 'deck.play' || busy === 'deck.pause'}
              onClick={() => void runCommand(view.playing ? 'deck.pause' : 'deck.play', { deck })}
              className="h-9 rounded bg-freq-neon px-3 text-xs font-bold text-black hover:bg-freq-neon-hot disabled:opacity-40"
            >
              {view.playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              disabled={!canCue || !view.hasTrack || busy === 'deck.cue'}
              onClick={() => void runCommand('deck.cue', { deck })}
              className="h-9 rounded border border-tw-border px-3 text-xs font-bold text-tw-text disabled:opacity-40"
            >
              Cue
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full bg-freq-black text-white">
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-tw-border bg-freq-black/95 px-3 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-base font-black tracking-tight text-white sm:text-lg">{state.station.name}</h1>
          <p className="text-[11px] text-tw-muted">
            Team room · You are <span className="font-bold text-freq-neon">{state.member.displayName || state.member.handle || 'Someone'}</span>
            <span className="ml-1 rounded border border-tw-border px-1 text-[9px] font-semibold uppercase tracking-wide text-tw-muted">{state.member.roleLabel}</span>
            {' · '}On air: <span className="text-tw-text">{state.onAirName || state.driver?.name || state.station.name}</span>
            {' · '}<span className={state.live || state.station.isLive ? 'text-freq-neon' : ''}>{state.live || state.station.isLive ? 'Live' : 'Off air'}</span>
          </p>
        </div>
        {canGoLive && (
          <button
            type="button"
            disabled={busy === 'relay.start' || busy === 'relay.stop'}
            onClick={() => void runCommand(state.live ? 'relay.stop' : 'relay.start')}
            className={`h-10 rounded-md px-4 text-sm font-bold disabled:opacity-40 ${
              state.live ? 'border border-[#c48080]/50 text-[#e2b7b7]' : 'bg-freq-neon text-black hover:bg-freq-neon-hot'
            }`}
          >
            {state.live ? 'Stop show' : 'Go Live'}
          </button>
        )}
        <button type="button" onClick={onExit} className="freq-btn h-10 text-xs">Exit room</button>
      </header>

      <main className="mx-auto grid w-full max-w-[1200px] grid-cols-1 gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          {error && <p role="alert" className="rounded border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 text-xs text-[#e2b7b7]">{error}</p>}
          {notice && <p className="rounded border border-freq-neon/40 bg-freq-neon/10 px-3 py-2 text-xs text-freq-neon">{notice}</p>}

          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {deckCard('A')}
            {deckCard('B')}
          </section>

          <section className="rounded-lg border border-tw-border bg-tw-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Mixer</h2>
              <span className="text-[11px] text-tw-muted">
                {canDesk ? (role === 'producer' ? 'Owner allowed you to use the mixer and FX.' : 'You can use the mixer and FX.') : 'Only the deck holders and allowed producers can change the mixer.'}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(['A', 'B'] as DeckId[]).map((deck) => (
                <label key={deck} className="block text-[11px] font-bold uppercase tracking-wider text-tw-muted">
                  Fader {deck} <span className="font-mono text-freq-neon">{Math.round((state.snapshot.fader[deck] ?? 1) * 100)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={state.snapshot.fader[deck] ?? 1}
                    disabled={!canDesk}
                    onChange={(e) => void sendTeamCommand(stationId, 'mix.fader', { deck, value: Number(e.target.value) }).catch(() => undefined)}
                    className="mt-1 w-full"
                    style={{ accentColor: '#7bd88f' }}
                  />
                </label>
              ))}
              <label className="block text-[11px] font-bold uppercase tracking-wider text-tw-muted sm:col-span-3">
                Crossfader A ↔ B <span className="font-mono text-freq-neon">{Math.round(state.snapshot.crossfader * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={state.snapshot.crossfader}
                  disabled={!canDesk}
                  onChange={(e) => void sendTeamCommand(stationId, 'mix.crossfader', { value: Number(e.target.value) }).catch(() => undefined)}
                  className="mt-1 w-full"
                  style={{ accentColor: '#7bd88f' }}
                />
              </label>
            </div>
          </section>

          <section className="rounded-lg border border-tw-border bg-tw-card p-3">
            <h2 className="mb-2 text-sm font-bold text-white">What you can do</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-freq-neon">You can</p>
                <ul className="space-y-1 text-xs text-tw-text">{abilities.can.map((line) => <li key={line}>• {line}</li>)}</ul>
              </div>
              <div>
                <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-tw-muted">You cannot</p>
                <ul className="space-y-1 text-xs text-tw-muted">
                  {abilities.cannot.length === 0 ? <li>Nothing is blocked for you.</li> : abilities.cannot.map((line) => <li key={line}>• {line}</li>)}
                </ul>
              </div>
            </div>
          </section>

          {canDrop && (
            <section className="rounded-lg border border-tw-border bg-tw-card p-3">
              <h2 className="mb-2 text-sm font-bold text-white">Song requests</h2>
              {requests.length === 0 ? (
                <p className="text-xs text-tw-muted">No song requests waiting.</p>
              ) : (
                <ul className="space-y-2">
                  {requests.map((request) => (
                    <li key={request.id} className="flex flex-wrap items-center justify-between gap-2 rounded border border-tw-border px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">{request.trackTitle}</p>
                        <p className="truncate text-[11px] text-tw-muted">{request.requesterName} · {request.status}</p>
                      </div>
                      <div className="flex gap-2">
                        {role === 'owner' && request.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void act(`accept-${request.id}`, async () => {
                              await resolveSongRequest(stationId, request.id, 'accept');
                              await loadRequests();
                              return '';
                            })}
                            className="rounded border border-freq-neon/60 px-2 py-1 text-[11px] font-bold text-freq-neon"
                          >
                            Accept
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void act(`drop-${request.id}`, async () => {
                            const result = await resolveSongRequest(stationId, request.id, 'dismiss');
                            await loadRequests();
                            return `Dropped ${result.request.trackTitle || 'the request'}.`;
                          })}
                          className="rounded border border-[#c48080]/40 px-2 py-1 text-[11px] font-bold text-[#e2b7b7]"
                        >
                          Drop
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>

        <aside className="flex min-h-[360px] min-w-0 flex-col rounded-lg border border-tw-border bg-tw-card lg:sticky lg:top-[84px] lg:h-[calc(100dvh-108px)]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-tw-border px-3 py-2">
            <span className="text-xs font-bold uppercase tracking-wider text-freq-neon">Room chat</span>
            {canClear && (
              <button
                type="button"
                disabled={busy === 'clear'}
                onClick={() => void act('clear', async () => {
                  const result = await clearTeamChat(stationId);
                  return `Cleared ${result.cleared} chat message${result.cleared === 1 ? '' : 's'}.`;
                })}
                className="rounded border border-[#c48080]/40 px-2 py-1 text-[10px] font-bold text-[#e2b7b7] disabled:opacity-40"
              >
                Clear chat
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-2">
            {displayMessages.length === 0 && <p className="py-6 text-center text-xs text-tw-muted">No messages yet.</p>}
            {displayMessages.map((message: StationChatMessage) => {
              const staff = message.kind === 'host' || message.kind === 'cohost' || message.kind === 'producer';
              return (
                <div key={message.id} className={`text-[12px] leading-5 ${message.deleted ? 'opacity-55' : ''}`}>
                  <span className="font-mono text-[10px] text-tw-muted">
                    {new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>{' '}
                  <span className={`font-bold ${staff ? 'text-freq-neon' : 'text-white'}`}>{message.authorName || 'Someone'}</span>
                  <div className={`break-words ${message.deleted ? 'italic text-tw-muted' : 'text-tw-text'}`}>
                    {message.deleted ? 'Message removed' : message.body}
                  </div>
                </div>
              );
            })}
            <div ref={chatEndRef} />
          </div>
          {canChat ? (
            <form onSubmit={(e) => void sendChat(e)} className="shrink-0 border-t border-tw-border p-2">
              <div className="flex items-center gap-1.5 rounded-md border border-tw-border bg-tw-black p-1 focus-within:border-freq-neon">
                <input
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  maxLength={400}
                  placeholder="Say something in chat"
                  aria-label="Team room chat message"
                  className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-white placeholder:text-tw-muted focus:outline-none"
                />
                <button type="submit" disabled={chatSending || !chatDraft.trim()} className="h-9 rounded bg-freq-neon px-3 text-xs font-bold text-black disabled:opacity-40">
                  {chatSending ? 'Sending' : 'Send'}
                </button>
              </div>
              {chatError && (
                <p role="alert" className="mt-1.5 flex flex-wrap items-center gap-2 rounded border border-[#c48080]/45 bg-[#c48080]/10 px-2 py-1.5 text-[11px] font-semibold text-[#e2b7b7]">
                  <span>{chatError.text}</span>
                </p>
              )}
            </form>
          ) : (
            <p className="border-t border-tw-border p-3 text-[11px] text-tw-muted">Your role can watch but cannot post in chat.</p>
          )}
        </aside>
      </main>
    </div>
  );
};

/** Hide deck controls when the role or deck lock does not allow using that deck. */
function holdeIsAllowed(allowedByRole: boolean, allowedByLock: boolean, role: string): boolean {
  const canUse = allowedByLock && (role === 'owner' || role === 'dj');
  return allowedByRole && canUse;
}

export default TeamRoom;
