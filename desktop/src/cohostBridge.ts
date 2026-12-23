/**
 * FREQ Studio co-host bridge: publishes live desk state to the station API,
 * receives co-host commands and applies them to the real Studio desk/engine,
 * and keeps the Studio process alive in the background while co-hosts are on.
 */
import { useEffect, useRef, useState } from 'react';
import type { Desk } from './ui/Desk';
import type { StudioEngine } from './studioEngine';
import type { XfAssign } from './studioEngine';
import { publicSiteBase, readStudioAccount, studioAccountReady } from './liveCatalog';
import {
  describeCommand,
  normalizeCohostSnapshot,
  roleLabel,
  type CohostStateSnapshot,
  type DeckView,
  type DriverInfo,
  type LibraryItem,
} from '../../shared/cohost';

type RuntimeCommand = {
  seq: number;
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  actorName: string;
  actorRole: string;
  memberId: string | null;
  createdAt: string | null;
};

type RuntimeResponse = {
  ok: boolean;
  pending: RuntimeCommand[];
  activeCohosts: number;
  driver: DriverInfo | null;
  revision: number;
  serverNow: number;
  error?: string;
};

export type ApplyResult = { ok: boolean; error?: string };

export type BridgeDeskContext = {
  engine: StudioEngine;
  desk: Desk;
  isLive: () => boolean;
  getStatus: () => string;
  relay: (want: 'start' | 'stop') => Promise<ApplyResult>;
};

export type BridgeSnapshotParams = {
  engine: StudioEngine;
  desk: Desk;
  live: boolean;
  status: string;
  showTitle: string;
  controllerNames: string[];
  ownerActiveAt: number;
};

export type BridgeInfo = {
  activeCohosts: number;
  driver: DriverInfo | null;
  lastApplied: string;
  lastError: string;
  notice: string;
  windowClosed: boolean;
  connected: boolean;
};

const EMPTY_INFO: BridgeInfo = {
  activeCohosts: 0,
  driver: null,
  lastApplied: '',
  lastError: '',
  notice: '',
  windowClosed: false,
  connected: false,
};

function apiBase(): string {
  return (import.meta.env.VITE_FREQ_API_BASE || publicSiteBase()).replace(/\/+$/, '');
}

function deckView(engine: StudioEngine, desk: Desk, id: 'A' | 'B'): DeckView {
  const pos = engine.position(id);
  const deck = desk.decks[id];
  const track = desk.library.find((item) => item.id === deck.trackId);
  const hasTrack = Boolean(deck.trackId || deck.url);
  return {
    trackId: deck.trackId ?? null,
    title: hasTrack && deck.title !== 'Empty' ? deck.title : '',
    artist: track?.artist ?? '',
    positionSec: pos.time || 0,
    durationSec: pos.duration || track?.duration || 0,
    playing: Boolean(pos.playing),
    bpm: deck.bpm || track?.bpm || 0,
    key: deck.keyName || deck.key || track?.keyName || track?.key || '',
    fxOn: Boolean(desk.fxOn[id]),
    hasTrack,
  };
}

/** Build the sanitized snapshot the browser console reads. */
export function buildCohostSnapshot(params: BridgeSnapshotParams): CohostStateSnapshot {
  const { engine, desk, live, status, showTitle, controllerNames, ownerActiveAt } = params;
  const library: LibraryItem[] = [];
  for (const track of desk.library) {
    if (!track.id) continue;
    library.push({
      id: track.id,
      title: track.title || track.name || 'Untitled track',
      artist: track.artist || '',
      bpm: track.bpm ?? null,
      key: track.keyName || track.key || '',
      durationSec: track.duration ?? null,
    });
    if (library.length >= 250) break;
  }
  const decks = { A: deckView(engine, desk, 'A'), B: deckView(engine, desk, 'B') };
  const playingTitles = [decks.A, decks.B].filter((deck) => deck.playing && deck.title).map((deck) => deck.title);
  const controllerName = controllerNames[0] || desk.hardwareLabel || '';
  return normalizeCohostSnapshot({
    version: 1,
    at: Date.now(),
    live,
    streamState: status,
    showTitle,
    currentTrack: playingTitles.join(' / ') || decks.A.title || decks.B.title || '',
    activeDecks: desk.activeDecks.map(String),
    decks,
    fader: { A: desk.fader.A, B: desk.fader.B, C: desk.fader.C, D: desk.fader.D },
    crossfader: desk.cross,
    assign: { A: desk.assign.A, B: desk.assign.B },
    fx: { type: desk.fxType, beats: desk.fxBeats, wet: desk.fxWet },
    controller: { name: controllerName, connected: Boolean(controllerName) },
    library,
    ownerActiveAt,
  });
}

function ownerSignature(snapshot: CohostStateSnapshot): string {
  return JSON.stringify({
    a: [snapshot.decks.A.trackId, snapshot.decks.A.title, snapshot.decks.A.playing, snapshot.decks.A.fxOn],
    b: [snapshot.decks.B.trackId, snapshot.decks.B.title, snapshot.decks.B.playing, snapshot.decks.B.fxOn],
    f: snapshot.fader,
    c: snapshot.crossfader,
    as: snapshot.assign,
    fx: snapshot.fx,
    lib: snapshot.library.length,
    live: snapshot.live,
    st: snapshot.streamState,
    ctrl: snapshot.controller,
  });
}

/** Apply one co-host command to the real Studio desk/engine. Explicit play/pause keeps state consistent. */
export async function applyCohostCommand(command: Pick<RuntimeCommand, 'kind' | 'payload'>, ctx: BridgeDeskContext): Promise<ApplyResult> {
  const { engine, desk } = ctx;
  const kind = command.kind;
  const payload = command.payload || {};
  const deckRaw = String(payload.deck ?? '').toUpperCase();
  const deckId = deckRaw === 'A' || deckRaw === 'B' ? deckRaw : null;
  try {
    switch (kind) {
      case 'deck.load': {
        if (!deckId) return { ok: false, error: 'Deck must be A or B.' };
        const trackId = String(payload.trackId ?? '');
        const track = desk.library.find((item) => item.id === trackId);
        if (!track) return { ok: false, error: 'That track is not in the owner Studio library.' };
        desk.loadDeck(deckId, track);
        return { ok: true };
      }
      case 'deck.play': {
        if (!deckId) return { ok: false, error: 'Deck must be A or B.' };
        const deck = desk.decks[deckId];
        if (!deck.trackId && !deck.url) return { ok: false, error: `Load a track on Deck ${deckId} first.` };
        if (!engine.position(deckId).playing) await desk.play(deckId);
        return { ok: true };
      }
      case 'deck.pause': {
        if (!deckId) return { ok: false, error: 'Deck must be A or B.' };
        if (engine.position(deckId).playing) engine.pause(deckId);
        return { ok: true };
      }
      case 'deck.cue': {
        if (!deckId) return { ok: false, error: 'Deck must be A or B.' };
        const deck = desk.decks[deckId];
        if (!deck.trackId && !deck.url) return { ok: false, error: `Load a track on Deck ${deckId} first.` };
        const wasPlaying = engine.position(deckId).playing;
        await desk.cueDown(deckId);
        if (!wasPlaying) {
          window.setTimeout(() => {
            try { desk.cueUp(deckId); } catch { /* desk unmounted */ }
          }, 450);
        }
        return { ok: true };
      }
      case 'deck.fx': {
        if (!deckId) return { ok: false, error: 'Deck must be A or B.' };
        const on = Boolean(payload.on);
        desk.setFxOn((current) => ({ ...current, [deckId]: on }));
        return { ok: true };
      }
      case 'fx.set': {
        if (typeof payload.type === 'string') desk.setFxType(payload.type as Desk['fxType']);
        if (payload.beats !== undefined) desk.setFxBeats(Number(payload.beats));
        if (payload.wet !== undefined) desk.setFxWet(Number(payload.wet));
        return { ok: true };
      }
      case 'mix.fader': {
        const channel = deckRaw;
        if (!['A', 'B', 'C', 'D'].includes(channel)) return { ok: false, error: 'Fader channel must be A, B, C or D.' };
        const value = Number(payload.value);
        desk.setFader((current) => ({ ...current, [channel]: value }));
        return { ok: true };
      }
      case 'mix.crossfader': {
        desk.setCross(Number(payload.value));
        return { ok: true };
      }
      case 'mix.assign': {
        if (!deckId) return { ok: false, error: 'Deck must be A or B.' };
        const value = String(payload.value ?? '').toUpperCase() as XfAssign;
        if (!['A', 'B', 'THRU'].includes(value)) return { ok: false, error: 'Assign must be A, B or THRU.' };
        desk.setAssign((current) => ({ ...current, [deckId]: value }));
        return { ok: true };
      }
      case 'relay.start': {
        if (ctx.isLive()) return { ok: true };
        const status = ctx.getStatus();
        if (status === 'starting' || status === 'live') return { ok: true };
        return await ctx.relay('start');
      }
      case 'relay.stop': {
        const status = ctx.getStatus();
        if (!ctx.isLive() && status !== 'starting' && status !== 'live' && status !== 'stopping') return { ok: true };
        return await ctx.relay('stop');
      }
      default:
        return { ok: false, error: `Unknown control command: ${kind}` };
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

async function postRuntime(token: string, stationId: string, body: Record<string, unknown>): Promise<RuntimeResponse> {
  const base = apiBase();
  if (!base) throw new Error('FREQ is not configured in this build.');
  const response = await fetch(`${base}/api/station-cohosts/runtime`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ stationId, ...body }),
    cache: 'no-store',
  });
  const parsed = (await response.json().catch(() => ({}))) as RuntimeResponse;
  if (!response.ok) throw new Error(parsed.error || `Runtime request failed (${response.status}).`);
  return parsed;
}

/**
 * Poll the station runtime endpoint ~every 600 ms while signed in with a selected
 * channel: publish state, ack applied commands, fetch new commands.
 */
export function useCohostStudioBridge(params: {
  engine: StudioEngine;
  desk: Desk;
  channelId: string | null;
  live: boolean;
  status: string;
  showTitle: string;
  controllerNames: string[];
  relay: (want: 'start' | 'stop') => Promise<ApplyResult>;
}): BridgeInfo {
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const [info, setInfo] = useState<BridgeInfo>(EMPTY_INFO);
  const windowClosedRef = useRef(false);

  // Electron: clear message on the owner side when the window was hidden while co-hosts stay on.
  useEffect(() => {
    const offHidden = window.freqStream?.onWindowHidden?.(() => {
      windowClosedRef.current = true;
      setInfo((prev) => ({ ...prev, windowClosed: true, notice: 'Studio window closed. FREQ stays on air in the background for co-hosts. Use the tray icon to open Studio or quit.' }));
    });
    const offShown = window.freqStream?.onWindowShown?.(() => {
      windowClosedRef.current = false;
      setInfo((prev) => ({ ...prev, windowClosed: false, notice: 'Studio was closed. It stayed on air in the background for co-hosts.' }));
    });
    return () => { offHidden?.(); offShown?.(); };
  }, []);

  const channelId = params.channelId;
  useEffect(() => {
    if (!channelId) {
      setInfo((prev) => (prev.connected || prev.activeCohosts ? { ...prev, connected: false, activeCohosts: 0 } : prev));
      return;
    }
    let stopped = false;
    let timer: number | undefined;
    let lastSig = '';
    let ownerActiveAt = 0;
    let lastRemoteApply = 0;
    let appliedMaxSeq = 0;
    let pendingAcks: Array<{ seq: number; ok: boolean; error?: string }> = [];
    const appliedKeys = new Set<number>();
    let lastAppliedText = '';
    let lastErrorText = '';

    const sleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

    const build = () => {
      const p = paramsRef.current;
      return buildCohostSnapshot({
        engine: p.engine,
        desk: p.desk,
        live: p.live,
        status: p.status,
        showTitle: p.showTitle,
        controllerNames: p.controllerNames,
        ownerActiveAt,
      });
    };

    const tick = async () => {
      try {
        const account = readStudioAccount();
        if (!studioAccountReady() || !account?.access_token) {
          if (window.freqStream?.setRemoteKeepAlive) window.freqStream.setRemoteKeepAlive(false);
          setInfo((prev) => (prev.connected ? { ...prev, connected: false, activeCohosts: 0 } : prev));
          return;
        }
        const p = paramsRef.current;
        const ctx: BridgeDeskContext = {
          engine: p.engine,
          desk: p.desk,
          isLive: () => paramsRef.current.live,
          getStatus: () => paramsRef.current.status,
          relay: (want) => paramsRef.current.relay(want),
        };
        // Detect a real owner action (manual desk/go-live change) so the driver label flips back to Owner.
        const preSnapshot = build();
        const sig = ownerSignature(preSnapshot);
        if (sig !== lastSig) {
          if (lastSig && Date.now() - lastRemoteApply > 1500) ownerActiveAt = Date.now();
          lastSig = sig;
        }
        const snapshot = build();
        const acksToSend = pendingAcks.slice();
        const res = await postRuntime(account.access_token, channelId, {
          snapshot,
          acks: acksToSend,
          windowClosed: windowClosedRef.current,
        });
        if (acksToSend.length) pendingAcks = pendingAcks.filter((ack) => !acksToSend.some((sent) => sent.seq === ack.seq));
        if (window.freqStream?.setRemoteKeepAlive) window.freqStream.setRemoteKeepAlive(res.activeCohosts > 0);

        let lastApplied = lastAppliedText;
        let lastError = lastErrorText;
        const fresh = (res.pending || []).filter((cmd) => !appliedKeys.has(cmd.seq) && cmd.seq > appliedMaxSeq);
        if (fresh.length) {
          for (const cmd of fresh) {
            lastRemoteApply = Date.now();
            appliedMaxSeq = Math.max(appliedMaxSeq, cmd.seq);
            appliedKeys.add(cmd.seq);
            const result = await applyCohostCommand(cmd, ctx);
            pendingAcks.push({ seq: cmd.seq, ok: result.ok, error: result.error });
            if (result.ok) {
              lastApplied = `${cmd.actorName || 'Co-host'} (${roleLabel(cmd.actorRole)}): ${describeCommand(cmd.kind, cmd.payload)}`;
              lastError = '';
            } else {
              lastError = `${cmd.actorName || 'Co-host'} command failed: ${result.error || 'Could not apply it.'}`;
            }
          }
          lastAppliedText = lastApplied;
          lastErrorText = lastError;
          // Let React flush desk state changes before publishing the post-command snapshot.
          await sleep(110);
          const after = build();
          const sigAfter = ownerSignature(after);
          lastSig = sigAfter;
          try {
            const acksNow = pendingAcks.slice();
            const res2 = await postRuntime(account.access_token, channelId, {
              snapshot: after,
              acks: acksNow,
              windowClosed: windowClosedRef.current,
            });
            if (acksNow.length) pendingAcks = pendingAcks.filter((ack) => !acksNow.some((sent) => sent.seq === ack.seq));
            if (window.freqStream?.setRemoteKeepAlive) window.freqStream.setRemoteKeepAlive(res2.activeCohosts > 0);
          } catch {
            /* acks stay queued and are retried on the next tick; appliedKeys stops double execution */
          }
        }

        setInfo((prev) => {
          const next: BridgeInfo = {
            activeCohosts: res.activeCohosts,
            driver: res.driver,
            lastApplied,
            lastError,
            notice: prev.notice,
            windowClosed: windowClosedRef.current,
            connected: true,
          };
          return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setInfo((prev) => (prev.connected || prev.lastError !== message ? { ...prev, connected: false, lastError: message } : prev));
      } finally {
        if (!stopped) timer = window.setTimeout(() => { void tick(); }, 550);
      }
    };

    void tick();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      if (window.freqStream?.setRemoteKeepAlive) window.freqStream.setRemoteKeepAlive(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  return info;
}
