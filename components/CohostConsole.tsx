import React, { useEffect, useRef, useState } from 'react';
import {
  CohostApiError,
  clearCohostSession,
  fetchCohostState,
  moderateCohostChat,
  postCohostChat,
  sendCohostCommand,
  type CohostSession,
  type CohostStateResponse,
} from '../services/cohostService';
import {
  FX_TYPES,
  canModerateChat,
  canPostChat,
  canRunCommand,
  describeCommand,
  roleLabel,
  type CohostRole,
  type DeckView,
  type StationChatMessage,
} from '../shared/cohost';

function fmtTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtWhen(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function chatKindLabel(kind: StationChatMessage['kind']): string {
  if (kind === 'host') return 'Owner';
  if (kind === 'cohost') return 'Co-host';
  if (kind === 'producer') return 'Producer';
  return '';
}

const ControlSlider: React.FC<{
  label: string;
  value: number;
  disabled?: boolean;
  onCommit: (value: number) => void;
}> = ({ label, value, disabled, onCommit }) => {
  const [draft, setDraft] = useState<number | null>(null);
  const draftRef = useRef<number | null>(null);
  useEffect(() => {
    if (draft !== null && Math.abs(draft - value) < 0.015) {
      setDraft(null);
      draftRef.current = null;
    }
  }, [value, draft]);
  useEffect(() => {
    if (draft === null) return;
    const timer = window.setTimeout(() => {
      setDraft(null);
      draftRef.current = null;
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const commit = (next: number) => {
    setDraft(next);
    draftRef.current = next;
    onCommit(next);
  };
  const shown = draft ?? value;
  return (
    <label className="block select-none">
      <span className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-tw-muted">
        <span>{label}</span>
        <b className="font-mono text-freq-neon">{Math.round(Math.max(0, Math.min(1, shown)) * 100)}%</b>
      </span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={Math.max(0, Math.min(1, shown))}
        disabled={disabled}
        onChange={(event) => setDraft(Number(event.target.value))}
        onPointerUp={(event) => commit(Number(event.currentTarget.value))}
        onTouchEnd={(event) => commit(Number(event.currentTarget.value))}
        onKeyUp={(event) => commit(Number(event.currentTarget.value))}
        onBlur={(event) => {
          if (draftRef.current !== null && Math.abs(draftRef.current - value) > 0.015) commit(Number(event.currentTarget.value));
        }}
        className="h-6 w-full cursor-pointer accent-[#8fae7b] disabled:cursor-not-allowed disabled:opacity-50"
        aria-label={label}
      />
    </label>
  );
};

const DeckCard: React.FC<{
  id: 'A' | 'B';
  deck: DeckView;
  role: CohostRole;
  disabled: boolean;
  busy: string;
  library: CohostStateResponse['snapshot']['library'];
  onCommand: (kind: string, payload?: Record<string, unknown>) => void;
}> = ({ id, deck, role, disabled, busy, library, onCommand }) => {
  const [pick, setPick] = useState('');
  const [tempo, setTempo] = useState(0);
  const sentTempo = useRef(0);
  const sendTempo = () => {
    if (Math.abs(tempo - sentTempo.current) < 0.001) return;
    sentTempo.current = tempo;
    onCommand('deck.tempo', { deck: id, percent: tempo });
  };
  const canControl = canRunCommand(role, 'deck.play');
  const blocked = disabled || !canControl;
  const isBusy = busy.startsWith(`deck.${id}`);
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-tw-border bg-tw-card p-4 shadow-lg">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`grid h-9 w-9 place-items-center rounded-xl text-lg font-black ${id === 'A' ? 'bg-[#adc899] text-black' : 'bg-[#8fae7b] text-black'}`}>{id}</span>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-tw-muted">Deck {id}</div>
            <div className="text-xs font-bold text-freq-neon">{deck.playing ? 'PLAYING' : deck.hasTrack ? 'READY' : 'EMPTY'}</div>
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${deck.playing ? 'bg-freq-neon text-black' : 'border border-tw-border text-tw-muted'}`}>
          {deck.fxOn ? 'FX ON' : deck.playing ? 'ON AIR' : 'CUED'}
        </span>
      </div>

      <div className="min-h-[64px] rounded-xl border border-tw-border/70 bg-black/30 p-3">
        <div className="truncate text-base font-bold text-tw-text" title={deck.title || 'No track loaded'}>{deck.title || 'No track loaded'}</div>
        <div className="truncate text-xs text-tw-muted">{deck.artist || (deck.hasTrack ? 'Owner Studio library' : 'Load a track below')}</div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-tw-muted">
          <span className="text-freq-neon">{fmtTime(deck.positionSec)} / {fmtTime(deck.durationSec)}</span>
          <span>{deck.bpm ? `${Math.round(deck.bpm * 10) / 10} BPM` : '— BPM'}</span>
          <span>{deck.key || '— key'}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-freq-neon transition-[width] duration-300" style={{ width: `${deck.durationSec > 0 ? Math.min(100, (deck.positionSec / deck.durationSec) * 100) : 0}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button type="button" disabled={blocked || isBusy} onClick={() => onCommand('deck.play', { deck: id })}
          className="h-11 rounded-xl bg-freq-neon px-2 text-sm font-black text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40">
          Play
        </button>
        <button type="button" disabled={blocked || isBusy} onClick={() => onCommand('deck.pause', { deck: id })}
          className="h-11 rounded-xl border border-tw-border bg-tw-side px-2 text-sm font-bold text-tw-text transition hover:border-freq-neon disabled:cursor-not-allowed disabled:opacity-40">
          Pause
        </button>
        <button type="button" disabled={blocked || isBusy} onClick={() => onCommand('deck.cue', { deck: id })}
          className="h-11 rounded-xl border border-tw-border bg-tw-side px-2 text-sm font-bold text-tw-text transition hover:border-freq-neon disabled:cursor-not-allowed disabled:opacity-40">
          Cue
        </button>
      </div>

      <label className="block select-none">
        <span className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-tw-muted">
          <span>Tempo</span>
          <b className="font-mono text-freq-neon">{tempo > 0 ? '+' : ''}{tempo.toFixed(1)}%</b>
        </span>
        <input
          type="range"
          min={-16}
          max={16}
          step={0.1}
          value={tempo}
          disabled={blocked}
          onChange={(event) => setTempo(Number(event.target.value))}
          onPointerUp={sendTempo}
          onTouchEnd={sendTempo}
          onKeyUp={sendTempo}
          onBlur={sendTempo}
          className="h-6 w-full cursor-pointer accent-[#8fae7b] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={`Tempo for Deck ${id}`}
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={blocked || isBusy} onClick={() => onCommand('deck.fx', { deck: id, on: !deck.fxOn })}
          className={`h-10 rounded-xl border px-3 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${deck.fxOn ? 'border-freq-neon bg-freq-neon/15 text-freq-neon' : 'border-tw-border bg-tw-side text-tw-muted hover:text-tw-text'}`}
          aria-pressed={deck.fxOn}>
          {deck.fxOn ? 'FX On — turn off' : 'FX Off — turn on'}
        </button>
        <div className="flex min-w-[180px] flex-1 items-center gap-1.5">
          <select
            value={pick}
            disabled={blocked}
            onChange={(event) => setPick(event.target.value)}
            className="h-10 min-w-0 flex-1 rounded-xl border border-tw-border bg-tw-bg px-2 text-xs text-tw-text focus:border-freq-neon focus:outline-none disabled:opacity-40"
            aria-label={`Load a track on Deck ${id}`}
          >
            <option value="">{library.length ? 'Choose a track from the owner library…' : 'No tracks in the owner library'}</option>
            {library.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}{item.artist ? ` — ${item.artist}` : ''}{item.bpm ? ` · ${Math.round(item.bpm)}` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={blocked || !pick || isBusy}
            onClick={() => { if (pick) { onCommand('deck.load', { deck: id, trackId: pick }); setPick(''); } }}
            className="h-10 rounded-xl border border-freq-neon/60 bg-freq-neon/10 px-3 text-xs font-bold text-freq-neon transition hover:bg-freq-neon/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Load
          </button>
        </div>
      </div>
    </section>
  );
};

export const CohostConsole: React.FC<{ session: CohostSession; onExit?: () => void }> = ({ session: initial, onExit }) => {
  const [session, setSession] = useState(initial);
  const [state, setState] = useState<CohostStateResponse | null>(null);
  const [fatal, setFatal] = useState('');
  const [connection, setConnection] = useState('');
  const [busy, setBusy] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [chatError, setChatError] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const chatListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSession(initial);
    setFatal('');
    setState(null);
  }, [initial.token, initial.stationId]);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const data = await fetchCohostState(session);
        if (stopped) return;
        setState(data);
        setConnection('');
      } catch (err) {
        if (stopped) return;
        if (err instanceof CohostApiError && err.status === 401) {
          setFatal(err.message || 'Your co-host access was revoked.');
          clearCohostSession(session.stationId);
          return;
        }
        setConnection(err instanceof Error ? err.message : 'Connection lost. Retrying…');
      } finally {
        if (!stopped) timer = window.setTimeout(() => { void load(); }, 600);
      }
    };
    void load();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [session]);

  const role: CohostRole = state?.member.role ?? session.role;
  const snapshot = state?.snapshot;
  const canControl = canRunCommand(role, 'deck.play');
  const canModerate = canModerateChat(role);
  const studioOnline = Boolean(state?.studioOnline);
  const controlsDisabled = !state || !studioOnline || !canControl;
  const liveNow = Boolean(snapshot && (snapshot.live || snapshot.streamState === 'starting' || snapshot.streamState === 'live'));
  const messages = state?.messages ?? [];

  useEffect(() => {
    const el = chatListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const act = async (kind: string, payload: Record<string, unknown> = {}) => {
    if (!canRunCommand(role, kind)) {
      setActionError('Producer role is read + chat only. Deck, mix, FX and Go Live controls are locked.');
      return;
    }
    if (!state?.studioOnline) {
      setActionError("Owner Studio is offline. Deck, mix and relay controls are off until Studio comes back online.");
      return;
    }
    if (busy) return;
    setBusy(`${kind}:${String(payload.deck ?? '')}`);
    setActionError('');
    try {
      await sendCohostCommand(session, kind, payload);
      setActionNotice(describeCommand(kind, payload));
      window.setTimeout(() => setActionNotice(''), 2400);
    } catch (err) {
      if (err instanceof CohostApiError && err.status === 401) {
        setFatal(err.message);
        clearCohostSession(session.stationId);
      } else {
        setActionError(err instanceof Error ? err.message : 'Could not send that control.');
      }
    } finally {
      setBusy('');
    }
  };

  const sendChat = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = chatDraft.replace(/\s+/g, ' ').trim();
    if (!text || chatSending || !canPostChat(role)) return;
    setChatSending(true);
    setChatError('');
    try {
      const message = await postCohostChat(session, text);
      setChatDraft('');
      setState((prev) => (prev ? { ...prev, messages: [...prev.messages.filter((item) => item.id !== message.id), message].slice(-100) } : prev));
    } catch (err) {
      if (err instanceof CohostApiError && err.status === 401) {
        setFatal(err.message);
        clearCohostSession(session.stationId);
      } else {
        setChatError(err instanceof Error ? err.message : 'Could not send that message.');
      }
    } finally {
      setChatSending(false);
    }
  };

  const moderate = async (body: Parameters<typeof moderateCohostChat>[1]) => {
    if (!canModerate) {
      setChatError('Producers can read and post in chat, but cannot moderate.');
      return;
    }
    setChatError('');
    try {
      await moderateCohostChat(session, body);
      if (body.action === 'delete') {
        setState((prev) => (prev ? { ...prev, messages: prev.messages.map((item) => (item.id === body.messageId ? { ...item, deleted: true, body: '' } : item)) } : prev));
      }
    } catch (err) {
      if (err instanceof CohostApiError && err.status === 401) {
        setFatal(err.message);
        clearCohostSession(session.stationId);
      } else {
        setChatError(err instanceof Error ? err.message : 'Could not moderate that message.');
      }
    }
  };

  const driverText = state?.driver?.name || 'Someone';

  if (fatal) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-freq-black px-6 text-center text-tw-text">
        <span className="rounded-full border border-tw-border bg-tw-card px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-tw-muted">Co-host console</span>
        <h1 className="text-2xl font-black">Co-host access ended</h1>
        <p className="max-w-md text-sm leading-relaxed text-tw-muted">{fatal}</p>
        <p className="max-w-md text-xs text-tw-muted">Ask the station owner for a new invite link. Owner-only settings stay with the owner.</p>
        <a href="/" className="mt-2 rounded-full bg-freq-neon px-5 py-2.5 text-sm font-bold text-black">Back to FREQ</a>
      </div>
    );
  }

  if (!state || !snapshot) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-freq-black px-6 text-center text-tw-text">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-freq-neon/30 border-t-freq-neon" />
        <p className="text-sm font-bold">{session.stationName || 'Station'} · Co-host console</p>
        <p className="text-xs text-tw-muted">{connection || 'Connecting to the station…'}</p>
        {onExit && <button type="button" onClick={onExit} className="text-xs text-freq-neon underline">Back to FREQ</button>}
      </div>
    );
  }

  const station = state.station;
  const myKey = `user:${state.member.userId}`;
  const canGoLive = canRunCommand(role, 'relay.start');
  const streamLabel = liveNow ? 'ON AIR' : snapshot.streamState === 'starting' ? 'STARTING…' : 'OFF AIR';

  return (
    <div className="min-h-dvh bg-freq-black pb-16 text-tw-text">
      <header className="sticky top-0 z-30 border-b border-tw-border bg-black/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-lg font-black tracking-tight text-white sm:text-xl">{station.name}</h1>
              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${liveNow ? 'bg-freq-neon text-black' : 'border border-tw-border text-tw-muted'}`}>
                {streamLabel}
              </span>
              <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${role === 'cohost' ? 'border-freq-neon/50 bg-freq-neon/10 text-freq-neon' : 'border-tw-border bg-tw-card text-tw-muted'}`}>
                {state.member.displayName || state.member.handle || 'Someone'}
                <span className="ml-1 rounded border border-tw-border/70 px-1 text-[9px] font-semibold normal-case text-tw-muted">{roleLabel(role)}</span>
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-tw-muted">
              {state.member.handle ? `@${state.member.handle.replace(/^@/, '')} · ` : ''}{station.host ? `@${station.host.replace(/^@/, '')}` : 'FREQ station'}
              {state.member.expiresAt ? ` · access until ${fmtWhen(state.member.expiresAt)}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-tw-border bg-tw-card px-3 py-1.5 text-[11px] font-bold text-tw-text" title="Who is currently driving the station">
              <i className={`inline-block h-2 w-2 rounded-full ${state.driver?.role === 'owner' ? 'bg-[#9aa394]' : 'bg-freq-neon'}`} />
              Driving: {driverText}
              {state.driver && (
                <span className="rounded border border-tw-border px-1 text-[9px] font-semibold uppercase tracking-wide text-tw-muted">{roleLabel(state.driver.role)}</span>
              )}
            </span>
            <a href={`/?station=${encodeURIComponent(station.id)}&listen=1`} className="rounded-full border border-tw-border px-3 py-1.5 text-[11px] font-bold text-tw-muted transition hover:border-freq-neon hover:text-tw-text">Listener page</a>
            {onExit && <button type="button" onClick={onExit} className="rounded-full border border-tw-border px-3 py-1.5 text-[11px] font-bold text-tw-muted transition hover:border-freq-neon hover:text-tw-text">Close console</button>}
          </div>
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-3 pb-2 text-[11px] sm:px-5">
          {!studioOnline && (
            <span className="w-full rounded-lg border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-2 font-semibold text-[#e2b7b7]">
              Owner Studio is offline. The stream is stopped and deck, mix and Go Live controls are off until the owner opens FREQ Studio again. You can still read and post in chat.
            </span>
          )}
          {studioOnline && state.studioWindowClosed && (
            <span className="w-full rounded-lg border border-freq-neon/45 bg-freq-neon/10 px-3 py-2 font-semibold text-freq-neon">
              Owner Studio window is closed. It stays on air in the background for co-hosts, and you are still in control. The stream keeps going until the owner quits Studio or the station is taken off air.
            </span>
          )}
          {studioOnline && !state.studioWindowClosed && connection && (
            <span className="w-full rounded-lg border border-tw-border bg-tw-card px-3 py-1.5 text-tw-muted">Connection issue, retrying: {connection}</span>
          )}
          {studioOnline && state.studioWindowClosed === false && !connection && null}
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-3 py-4 sm:px-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {role === 'producer' && (
            <div className="rounded-xl border border-tw-border bg-tw-card px-4 py-3 text-xs leading-relaxed text-tw-muted">
              <b className="text-tw-text">Producer role: read + chat only.</b> You can see Deck A/B, mixer and controller state, read the station page and post in live chat. Deck, FX, mix and Go Live controls are locked by the owner.
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <DeckCard id="A" deck={snapshot.decks.A} role={role} disabled={controlsDisabled} busy={busy} library={snapshot.library} onCommand={(kind, payload) => void act(kind, payload)} />
            <DeckCard id="B" deck={snapshot.decks.B} role={role} disabled={controlsDisabled} busy={busy} library={snapshot.library} onCommand={(kind, payload) => void act(kind, payload)} />
          </div>

          <section className="rounded-2xl border border-tw-border bg-tw-card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-tw-muted">Live relay</div>
                <div className="text-sm font-bold text-tw-text">
                  {liveNow ? 'Station is on air' : snapshot.streamState === 'starting' ? 'Relay is starting…' : 'Station is off air'}
                  <span className="ml-2 font-mono text-xs text-tw-muted">{snapshot.streamState}</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={controlsDisabled || !canGoLive || busy.startsWith('relay.start') || liveNow}
                  onClick={() => void act('relay.start')}
                  className="h-11 min-w-[104px] rounded-xl bg-freq-neon px-4 text-sm font-black text-black transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  Go Live
                </button>
                <button
                  type="button"
                  disabled={controlsDisabled || !canGoLive || busy.startsWith('relay.stop') || !liveNow}
                  onClick={() => void act('relay.stop')}
                  className="h-11 min-w-[104px] rounded-xl border border-[#c48080]/55 bg-[#c48080]/10 px-4 text-sm font-bold text-[#e2b7b7] transition hover:bg-[#c48080]/20 disabled:cursor-not-allowed disabled:opacity-35"
                >
                  Go Off Air
                </button>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-tw-muted">
              Go Live starts the same public relay the owner uses, so listeners hear the Studio mix from the owner PC even when the owner is away from the desk. Last transport action wins if two co-hosts press at once.
            </p>
          </section>

          <section className="grid grid-cols-1 gap-4 rounded-2xl border border-tw-border bg-tw-card p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-tw-muted">Mixer · channel faders</div>
              <div className="grid grid-cols-2 gap-3">
                {(['A', 'B', 'C', 'D'] as const).map((channel) => (
                  <ControlSlider
                    key={channel}
                    label={`Channel ${channel}`}
                    value={snapshot.fader[channel] ?? 0}
                    disabled={controlsDisabled}
                    onCommit={(value) => void act('mix.fader', { deck: channel, value })}
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-3">
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-tw-muted">Crossfader &amp; FX</div>
              <ControlSlider
                label={`Crossfader (A ${Math.round((1 - snapshot.crossfader) * 100)}% · B ${Math.round(snapshot.crossfader * 100)}%)`}
                value={snapshot.crossfader}
                disabled={controlsDisabled}
                onCommit={(value) => void act('mix.crossfader', { value })}
              />
              <div className="grid grid-cols-3 gap-2">
                <label className="col-span-1 block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-tw-muted">FX type</span>
                  <select
                    value={snapshot.fx.type}
                    disabled={controlsDisabled}
                    onChange={(event) => void act('fx.set', { type: event.target.value })}
                    className="h-10 w-full rounded-xl border border-tw-border bg-tw-bg px-2 text-xs text-tw-text focus:border-freq-neon focus:outline-none disabled:opacity-40"
                    aria-label="FX type"
                  >
                    {FX_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </label>
                <label className="col-span-1 block">
                  <span className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-tw-muted">Beats</span>
                  <select
                    value={String(snapshot.fx.beats)}
                    disabled={controlsDisabled}
                    onChange={(event) => void act('fx.set', { beats: Number(event.target.value) })}
                    className="h-10 w-full rounded-xl border border-tw-border bg-tw-bg px-2 text-xs text-tw-text focus:border-freq-neon focus:outline-none disabled:opacity-40"
                    aria-label="FX beats"
                  >
                    {[0.5, 1, 2, 4].map((beats) => <option key={beats} value={beats}>{beats}</option>)}
                    {![0.5, 1, 2, 4].includes(snapshot.fx.beats) && <option value={snapshot.fx.beats}>{snapshot.fx.beats}</option>}
                  </select>
                </label>
                <div className="col-span-1">
                  <ControlSlider
                    label="FX wet"
                    value={snapshot.fx.wet}
                    disabled={controlsDisabled}
                    onCommit={(value) => void act('fx.set', { wet: value })}
                  />
                </div>
              </div>
              <div className="rounded-xl border border-tw-border/70 bg-black/25 px-3 py-2 text-[11px] text-tw-muted">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold uppercase tracking-wider text-tw-muted">Owner controller (read-only)</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${snapshot.controller.connected ? 'bg-freq-neon/15 text-freq-neon' : 'border border-tw-border text-tw-muted'}`}>
                    {snapshot.controller.connected ? 'Connected' : 'None'}
                  </span>
                </div>
                <div className="mt-1 truncate text-sm font-bold text-tw-text">{snapshot.controller.name || 'No controller detected in Studio'}</div>
                <div className="mt-1">Deck assignment: A → {snapshot.assign.A} · B → {snapshot.assign.B}</div>
              </div>
            </div>
          </section>

          <div className="min-h-[20px] text-xs">
            {actionNotice && <span className="rounded-full border border-freq-neon/40 bg-freq-neon/10 px-3 py-1.5 font-semibold text-freq-neon">Sent: {actionNotice}</span>}
            {actionError && <span role="alert" className="rounded-lg border border-[#c48080]/45 bg-[#c48080]/10 px-3 py-1.5 font-semibold text-[#e2b7b7]">{actionError}</span>}
          </div>
        </div>

        <aside className="flex min-h-[420px] min-w-0 flex-col rounded-2xl border border-tw-border bg-tw-card lg:sticky lg:top-[92px] lg:h-[calc(100dvh-112px)]">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-tw-border px-4 py-3">
            <div className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.14em] text-white">
              <span className="freq-live-dot" /> Station chat
            </div>
            {canModerate && <span className="rounded-full border border-freq-neon/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-freq-neon">Moderator</span>}
          </div>

          <div ref={chatListRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
            {messages.length === 0 && (
              <p className="px-2 py-6 text-center text-xs leading-relaxed text-tw-muted">No messages yet. Say hello to the listeners on the station page.</p>
            )}
            {messages.map((message) => {
              const badge = chatKindLabel(message.kind);
              const isStaff = message.kind === 'host' || message.kind === 'cohost' || message.kind === 'producer';
              return (
                <div key={message.id} className={`group rounded-lg px-2 py-1.5 text-[13px] leading-5 ${message.deleted ? 'opacity-60' : 'hover:bg-white/5'}`}>
                  <div className="flex flex-wrap items-baseline gap-x-1.5">
                    <time className="font-mono text-[10px] text-tw-muted">{new Date(message.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                    <span className={`font-bold ${isStaff ? 'text-freq-neon' : 'text-[#adc899]'}`}>{message.authorName || 'Someone'}</span>
                    {badge && <span className="rounded border border-freq-neon/35 px-1 text-[9px] font-bold uppercase tracking-wider text-freq-neon">{badge}</span>}
                  </div>
                  {message.deleted
                    ? <div className="italic text-tw-muted">Message removed</div>
                    : <div className="break-words text-tw-text">{message.body}</div>}
                  {canModerate && !message.deleted && (
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => void moderate({ action: 'delete', messageId: message.id })}
                        className="rounded border border-[#c48080]/40 px-2 py-0.5 text-[10px] font-bold text-[#e2b7b7] hover:bg-[#c48080]/15">Remove</button>
                      {message.authorKey && message.authorKey !== myKey && (
                        <button type="button" onClick={() => void moderate({ action: 'block', userKey: message.authorKey, displayName: message.authorName })}
                          className="rounded border border-tw-border px-2 py-0.5 text-[10px] font-bold text-tw-muted hover:border-freq-neon hover:text-tw-text">Block sender</button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {canModerate && state.blocked.length > 0 && (
            <div className="max-h-24 shrink-0 overflow-y-auto border-t border-tw-border px-3 py-2">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-tw-muted">Blocked from chat</div>
              {state.blocked.map((block) => (
                <div key={block.id} className="flex items-center justify-between gap-2 py-0.5 text-[11px] text-tw-muted">
                  <span className="truncate">{block.displayName || block.userKey}</span>
                  <button type="button" onClick={() => void moderate({ action: 'unblock', blockId: block.id })} className="text-freq-neon underline">Unblock</button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={(event) => void sendChat(event)} className="shrink-0 border-t border-tw-border p-3">
            {chatError && <p role="alert" className="mb-2 rounded-lg border border-[#c48080]/45 bg-[#c48080]/10 px-2 py-1.5 text-[11px] text-[#e2b7b7]">{chatError}</p>}
            <div className="flex items-center gap-1.5 rounded-xl border border-tw-border bg-tw-bg p-1 focus-within:border-freq-neon">
              <input
                value={chatDraft}
                onChange={(event) => setChatDraft(event.target.value)}
                maxLength={400}
                placeholder="Post in station chat"
                className="h-9 min-w-0 flex-1 bg-transparent px-2 text-sm text-tw-text placeholder:text-tw-muted focus:outline-none"
                aria-label="Station chat message"
              />
              <button type="submit" disabled={chatSending || !chatDraft.trim()} className="h-9 rounded-lg bg-freq-neon px-3 text-xs font-black text-black disabled:opacity-40">
                {chatSending ? 'Sending' : 'Send'}
              </button>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-tw-muted">
              {canModerate ? 'Co-hosts can remove messages and block senders.' : 'Producer can read and post. Moderation stays with the owner and co-hosts.'}
            </p>
          </form>
        </aside>
      </main>
    </div>
  );
};

export default CohostConsole;
