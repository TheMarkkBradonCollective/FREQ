import { useEffect, useState } from 'react';
import type { StudioEngine } from './studioEngine';

export type MicTeam = 'host' | 'cohost' | 'dj' | 'video' | 'production';
export type MicOwner = 'host' | 'dj' | 'video' | 'production';

export type ShowMic = {
  id: string;
  name: string;
  team: MicTeam;
  /** Which app captures this device. */
  desk: MicOwner;
  deviceId: string;
  deviceLabel: string;
  /** 0–1.5. Production rides this. The desk that added it can move it too. */
  gain: number;
  /** Video microphones are heard only while they sit in the active scene. */
  inScene: boolean;
};

export type MicMasters = {
  host: number;
  cohost: number;
  production: number;
};

export type MicState = {
  mics: ShowMic[];
  masters: MicMasters;
  at: number;
};

const KEY = 'freq.mics';
const bus = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('freq-mics') : null;
const TEAMS: MicTeam[] = ['host', 'cohost', 'dj', 'video', 'production'];
const OWNERS: MicOwner[] = ['host', 'dj', 'video', 'production'];

const empty = (): MicState => ({
  mics: [],
  masters: { host: 1, cohost: 1, production: 1 },
  at: 0,
});

function clamp(value: number, fallback = 1) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1.5, value)) : fallback;
}

export function normalizeMics(raw: unknown): MicState {
  const base = empty();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as Partial<MicState>;
  const mics = Array.isArray(record.mics) ? record.mics : [];
  base.mics = mics.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const mic = item as Partial<ShowMic>;
    if (typeof mic.id !== 'string' || !TEAMS.includes(mic.team as MicTeam) || !OWNERS.includes(mic.desk as MicOwner)) return [];
    return [{
      id: mic.id.slice(0, 40),
      name: (mic.name || 'Microphone').toString().slice(0, 60),
      team: mic.team as MicTeam,
      desk: mic.desk as MicOwner,
      deviceId: (mic.deviceId || '').toString().slice(0, 200),
      deviceLabel: (mic.deviceLabel || 'Microphone').toString().slice(0, 80),
      gain: clamp(mic.gain ?? 0.8, 0.8),
      inScene: mic.inScene !== false,
    }];
  }).slice(0, 24);
  const masters = record.masters ?? base.masters;
  base.masters = {
    host: clamp(masters.host),
    cohost: clamp(masters.cohost),
    production: clamp(masters.production),
  };
  base.at = Number.isFinite(record.at) ? Number(record.at) : 0;
  return base;
}

function saveLocal(state: MicState) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function readMics(): MicState {
  try {
    return normalizeMics(JSON.parse(localStorage.getItem(KEY) || ''));
  } catch {
    return empty();
  }
}

type Listener = (state: MicState) => void;
const listeners = new Set<Listener>();

function emit(state: MicState) {
  listeners.forEach((listener) => listener(state));
}

export function writeMics(next: Omit<MicState, 'at'> & { at?: number }) {
  const state = normalizeMics({ ...next, at: Date.now() });
  saveLocal(state);
  bus?.postMessage(state);
  emit(state);
  void fetch('http://127.0.0.1:8787/api/mics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  }).catch(() => undefined);
  return state;
}

export function subscribeMics(onChange: Listener) {
  listeners.add(onChange);
  const fromBus = (event: MessageEvent) => {
    const state = normalizeMics(event.data);
    if (!state.mics && !event.data) return;
    saveLocal(state);
    onChange(state);
  };
  bus?.addEventListener('message', fromBus);
  return () => {
    listeners.delete(onChange);
    bus?.removeEventListener('message', fromBus);
  };
}

export async function pullMics() {
  const response = await fetch('http://127.0.0.1:8787/api/mics');
  if (!response.ok) return;
  const remote = normalizeMics(await response.json());
  if (remote.at <= readMics().at) return;
  saveLocal(remote);
  emit(remote);
}

export function useMics() {
  const [state, setState] = useState(readMics);
  useEffect(() => subscribeMics(setState), []);
  return state;
}

function update(patch: (state: MicState) => MicState) {
  writeMics(patch(readMics()));
}

export function addShowMic(mic: Omit<ShowMic, 'id' | 'gain' | 'inScene'> & { id?: string; gain?: number; inScene?: boolean }) {
  const id = mic.id || `mic-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  update((state) => ({
    ...state,
    mics: [...state.mics.filter((item) => item.id !== id), {
      id,
      name: mic.name,
      team: mic.team,
      desk: mic.desk,
      deviceId: mic.deviceId,
      deviceLabel: mic.deviceLabel,
      gain: mic.gain ?? 0.8,
      inScene: mic.inScene !== false,
    }],
  }));
  return id;
}

export function removeShowMic(id: string) {
  update((state) => ({ ...state, mics: state.mics.filter((mic) => mic.id !== id) }));
}

export function setMicLevel(id: string, gain: number) {
  update((state) => ({
    ...state,
    mics: state.mics.map((mic) => (mic.id === id ? { ...mic, gain: clamp(gain, mic.gain) } : mic)),
  }));
}

export function setMicMaster(team: keyof MicMasters, gain: number) {
  update((state) => ({ ...state, masters: { ...state.masters, [team]: clamp(gain) } }));
}

/** Drop video mics whose source is gone, and hear a video mic only in the active scene. */
export function syncVideoMicScenes(
  sources: { id: string; kind: string; name: string }[],
  scene?: { layers: { sourceId: string; visible: boolean }[] },
) {
  const ids = new Set(sources.filter((source) => source.kind === 'mic').map((source) => source.id));
  const live = new Set((scene?.layers ?? []).filter((layer) => layer.visible && ids.has(layer.sourceId)).map((layer) => layer.sourceId));
  const state = readMics();
  let changed = false;
  const mics = state.mics.filter((mic) => mic.team !== 'video' || ids.has(mic.id)).map((mic) => {
    if (mic.team !== 'video') return mic;
    const source = sources.find((item) => item.id === mic.id);
    const name = source?.name || mic.name;
    const inScene = live.has(mic.id);
    if (mic.inScene === inScene && mic.name === name) return mic;
    changed = true;
    return { ...mic, inScene, name };
  });
  if (mics.length !== state.mics.length) changed = true;
  if (changed) writeMics({ ...state, mics });
}

/** Open the microphones this desk owns and apply production's levels. */
export function useEngineMics(engine: StudioEngine, owner: MicOwner) {
  useEffect(() => {
    const apply = (state: MicState) => {
      engine.syncMics(
        state.mics.filter((mic) => mic.desk === owner),
        state.masters,
      );
    };
    apply(readMics());
    const stop = subscribeMics(apply);
    const timer = window.setInterval(() => {
      void pullMics().catch(() => undefined);
    }, 1000);
    return () => {
      stop();
      window.clearInterval(timer);
    };
  }, [engine, owner]);
}
