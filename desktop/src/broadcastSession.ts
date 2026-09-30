import {
  makeConnectKey,
  normalizeBroadcast,
  type AirSnapshot,
  type BroadcastState,
} from '../../shared/broadcastSession';

export type { BroadcastState };

const KEY = 'freq.broadcast';
export const BROADCAST_EVENT = 'freq-broadcast';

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

export function writeBroadcast(next: BroadcastState): BroadcastState {
  const saved = normalizeBroadcast({ ...next, at: Date.now() });
  localStorage.setItem(KEY, JSON.stringify(saved));
  window.dispatchEvent(new CustomEvent(BROADCAST_EVENT));
  void fetch('http://127.0.0.1:8787/api/broadcast', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(saved),
  }).catch(() => undefined);
  return saved;
}

export function patchBroadcast(patch: Partial<BroadcastState>): BroadcastState {
  return writeBroadcast({ ...readBroadcast(), ...patch });
}

/** A different show is open. Crew must connect again with the new key. */
export function noteShowSwitched(showId: string): BroadcastState {
  const current = readBroadcast();
  if (current.showId === showId && showId) return current;
  const next = writeBroadcast({
    ...current,
    showId,
    phase: current.holdOffAir ? 'off-air' : 'green-room',
    joinOpen: !current.holdOffAir,
    preview: false,
    ready: [],
    connectKey: makeConnectKey(),
    generation: current.generation + 1,
  });
  void fetch('http://127.0.0.1:8787/api/desk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'clear' }),
  }).catch(() => undefined);
  return next;
}

export function markOnAir(snapshot: AirSnapshot): BroadcastState {
  return writeBroadcast({
    ...readBroadcast(),
    showId: snapshot.showId || readBroadcast().showId,
    phase: 'on-air',
    joinOpen: false,
    lastOnAir: snapshot,
  });
}

/** Public stream stopped. Crew is cleared. Green room opens again unless the channel is held off air. */
export function markOffAir(): BroadcastState {
  const current = readBroadcast();
  if (current.phase !== 'on-air') return current;
  const stay = current.holdOffAir;
  const next = writeBroadcast({
    ...current,
    phase: stay ? 'off-air' : 'green-room',
    joinOpen: !stay,
    ready: [],
    connectKey: makeConnectKey(),
    generation: current.generation + 1,
  });
  void fetch('http://127.0.0.1:8787/api/desk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'clear' }),
  }).catch(() => undefined);
  return next;
}

export function openGreenRoom(): BroadcastState {
  const current = readBroadcast();
  return writeBroadcast({
    ...current,
    phase: 'green-room',
    joinOpen: true,
    holdOffAir: false,
    ready: [],
  });
}

export function toggleReady(role: string): BroadcastState {
  const current = readBroadcast();
  const ready = current.ready.includes(role) ? current.ready.filter((item) => item !== role) : [...current.ready, role];
  return writeBroadcast({ ...current, ready });
}
