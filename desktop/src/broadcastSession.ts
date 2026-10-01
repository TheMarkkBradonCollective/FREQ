import {
  makeConnectKey,
  makeStationId,
  normalizeBroadcast,
  normalizeHandle,
  type AirSnapshot,
  type BroadcastState,
  type CrewSeat,
} from '../../shared/broadcastSession';
import { readExtended } from './license/extended';

export type { BroadcastState };

const KEY = 'freq.broadcast';
export const BROADCAST_EVENT = 'freq-broadcast';

function clearDesks() {
  void fetch('http://127.0.0.1:8787/api/desk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'clear' }),
  }).catch(() => undefined);
}

export function readBroadcast(): BroadcastState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const next = normalizeBroadcast(null);
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    }
    return normalizeBroadcast(JSON.parse(raw));
  } catch {
    return normalizeBroadcast(null);
  }
}

export function writeBroadcast(next: BroadcastState, post = true): BroadcastState {
  const saved = normalizeBroadcast({ ...next, at: Date.now() });
  saved.joinOpen = saved.phase === 'pre-stream' && Boolean(saved.showId);
  localStorage.setItem(KEY, JSON.stringify(saved));
  window.dispatchEvent(new CustomEvent(BROADCAST_EVENT));
  if (post) {
    void fetch('http://127.0.0.1:8787/api/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(saved),
    }).catch(() => undefined);
  }
  return saved;
}

export function patchBroadcast(patch: Partial<BroadcastState>): BroadcastState {
  return writeBroadcast({ ...readBroadcast(), ...patch });
}

/** Remember server Ready taps without posting them back over the same state. */
export function adoptReady(ready: string[]): BroadcastState {
  const current = readBroadcast();
  if (JSON.stringify(current.ready) === JSON.stringify(ready)) return current;
  return writeBroadcast({ ...current, ready }, false);
}

/** Producer Studio is open. A station that was closed for the day returns to pre-stream. */
export function openProducerLobby(): BroadcastState {
  const current = readBroadcast();
  const stationId = current.stationId || makeStationId();
  const handle = current.handle || 'station';
  const extended = readExtended();
  if (current.phase === 'day-closed') {
    return writeBroadcast({
      ...current,
      stationId,
      handle,
      extended,
      videoEnabled: extended,
      phase: 'pre-stream',
      ready: [],
      joinOpen: Boolean(current.showId),
    });
  }
  if (current.phase === 'on-air') return writeBroadcast({ ...current, stationId, handle, extended, videoEnabled: extended });
  return writeBroadcast({
    ...current,
    stationId,
    handle,
    extended,
    videoEnabled: extended,
    phase: 'pre-stream',
    joinOpen: Boolean(current.showId),
  });
}

/** New connect key. The team must join again. Used for set up, switch show, and back out. */
export function rotateSetup(showId: string, crew: CrewSeat[] = readBroadcast().crew): BroadcastState {
  const current = readBroadcast();
  const next = writeBroadcast({
    ...current,
    showId,
    crew,
    phase: 'pre-stream',
    joinOpen: Boolean(showId),
    ready: [],
    connectKey: makeConnectKey(),
    generation: current.generation + 1,
  });
  clearDesks();
  return next;
}

export function markOnAir(snapshot: AirSnapshot): BroadcastState {
  const current = readBroadcast();
  return writeBroadcast({
    ...current,
    showId: snapshot.showId || current.showId,
    phase: 'on-air',
    joinOpen: false,
    lastOnAir: snapshot,
  });
}

/** Public stream stopped. Team stays connected. Ready clears. Station returns to pre-stream. */
export function markOffAir(): BroadcastState {
  const current = readBroadcast();
  if (current.phase !== 'on-air') return current;
  return writeBroadcast({
    ...current,
    phase: 'pre-stream',
    joinOpen: Boolean(current.showId),
    ready: [],
  });
}

/** Kick the team, save point for another show, stay in pre-stream. */
export function backOut(): BroadcastState {
  const current = readBroadcast();
  const next = writeBroadcast({
    ...current,
    showId: '',
    phase: 'pre-stream',
    joinOpen: false,
    ready: [],
    connectKey: makeConnectKey(),
    generation: current.generation + 1,
  });
  clearDesks();
  return next;
}

/** Hidden from listeners. Team join is blocked. The station still exists. */
export function closeForDay(): BroadcastState {
  const current = readBroadcast();
  return writeBroadcast({
    ...current,
    phase: 'day-closed',
    joinOpen: false,
  });
}

export function setHandle(value: string): BroadcastState {
  return patchBroadcast({ handle: normalizeHandle(value) });
}
