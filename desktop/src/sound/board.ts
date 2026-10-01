import { useEffect, useState } from 'react';
import { readMics, type ShowMic } from '../mics';
import { VIDEO_STORAGE } from '../video/types';
import { parseVideoStudio, videoAudioSources } from '../video/useVideoStudio';

export const SOUND_STORAGE = 'freq.sound.board';
export const SOUND_EVENT = 'freq-sound-board';
export const GEAR_STORAGE = 'freq.gear.names';

export type StripGroup = 'mic' | 'deck' | 'desk' | 'video' | 'media' | 'caller' | 'input';

export type BoardStrip = {
  id: string;
  name: string;
  group: StripGroup;
  fader: number;
  mute: boolean;
  solo: boolean;
  pan: number;
  deviceId: string;
  deviceName: string;
};

export type BoardBinding = {
  port: string;
  type: 'cc' | 'note';
  channel: number;
  number: number;
  target: string;
};

export type SoundBoardState = {
  strips: BoardStrip[];
  master: number;
  sampleRate: 44100 | 48000;
  bitrate: 128 | 192 | 320;
  format: 'mp3' | 'aac';
  bindings: BoardBinding[];
};

export type StripCatalogItem = {
  id: string;
  name: string;
  group: StripGroup;
  deviceId?: string;
  deviceName?: string;
};

const DECKS = ['A', 'B', 'C', 'D'] as const;

function clamp(value: number, min: number, max: number, fallback: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function emptyBoard(): SoundBoardState {
  return { strips: [], master: 1, sampleRate: 44100, bitrate: 192, format: 'mp3', bindings: [] };
}

export function normalizeBoard(raw: unknown): SoundBoardState {
  const base = emptyBoard();
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Partial<SoundBoardState>;
  const strips = Array.isArray(body.strips) ? body.strips : [];
  base.strips = strips.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const strip = item as Partial<BoardStrip>;
    if (typeof strip.id !== 'string' || !strip.id) return [];
    return [{
      id: strip.id.slice(0, 80),
      name: (strip.name || 'Strip').toString().slice(0, 60),
      group: (['mic', 'deck', 'desk', 'video', 'media', 'caller', 'input'] as StripGroup[]).includes(strip.group as StripGroup) ? strip.group as StripGroup : 'input',
      fader: clamp(Number(strip.fader), 0, 1.5, 1),
      mute: Boolean(strip.mute),
      solo: Boolean(strip.solo),
      pan: clamp(Number(strip.pan), -1, 1, 0),
      deviceId: (strip.deviceId || '').toString().slice(0, 200),
      deviceName: (strip.deviceName || '').toString().slice(0, 80),
    }];
  }).slice(0, 64);
  base.master = clamp(Number(body.master), 0, 1.5, 1);
  base.sampleRate = body.sampleRate === 48000 ? 48000 : 44100;
  base.bitrate = body.bitrate === 128 || body.bitrate === 320 ? body.bitrate : 192;
  base.format = body.format === 'aac' ? 'aac' : 'mp3';
  base.bindings = (Array.isArray(body.bindings) ? body.bindings : []).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const binding = item as Partial<BoardBinding>;
    if (typeof binding.port !== 'string' || typeof binding.target !== 'string') return [];
    if (binding.type !== 'cc' && binding.type !== 'note') return [];
    return [{
      port: binding.port.slice(0, 80),
      type: binding.type,
      channel: clamp(Number(binding.channel), 0, 15, 0),
      number: clamp(Number(binding.number), 0, 127, 0),
      target: binding.target.slice(0, 80),
    }];
  }).slice(0, 128);
  return base;
}

export function readBoard(): SoundBoardState {
  try {
    return normalizeBoard(JSON.parse(localStorage.getItem(SOUND_STORAGE) || 'null'));
  } catch {
    return emptyBoard();
  }
}

export function writeBoard(state: SoundBoardState) {
  const text = JSON.stringify(state);
  if (localStorage.getItem(SOUND_STORAGE) === text) return;
  localStorage.setItem(SOUND_STORAGE, text);
  window.dispatchEvent(new CustomEvent(SOUND_EVENT));
}

export function readGearNames(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(GEAR_STORAGE) || '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((item) => typeof item === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

export function writeGearNames(names: string[]) {
  localStorage.setItem(GEAR_STORAGE, JSON.stringify(names.slice(0, 12)));
}

export function catalogFrom(input: {
  mics: ShowMic[];
  video: { id: string; name: string }[];
  inputs: { deviceId: string; label: string }[];
}): StripCatalogItem[] {
  const items: StripCatalogItem[] = [];
  for (const mic of input.mics) {
    items.push({ id: `mic:${mic.id}`, name: mic.name || 'Microphone', group: 'mic', deviceId: mic.deviceId, deviceName: mic.deviceLabel });
  }
  for (const deck of DECKS) items.push({ id: `deck:${deck}`, name: `DJ deck ${deck}`, group: 'deck' });
  items.push({ id: 'desk:dj', name: 'DJ master', group: 'desk' });
  for (const source of input.video) items.push({ id: `video:${source.id}`, name: source.name || 'Video source', group: 'video' });
  items.push({ id: 'desk:video', name: 'Video master', group: 'desk' });
  items.push({ id: 'media:host', name: 'Host playback', group: 'media' });
  items.push({ id: 'caller', name: 'Caller', group: 'caller' });
  items.push({ id: 'desk:host', name: 'Host master', group: 'desk' });
  const used = new Set(items.map((item) => item.deviceId).filter(Boolean));
  for (const device of input.inputs) {
    if (!device.deviceId || used.has(device.deviceId)) continue;
    items.push({ id: `input:${device.deviceId}`, name: device.label || 'Audio input', group: 'input', deviceId: device.deviceId, deviceName: device.label });
  }
  return items;
}

/** Keep fader, mute, solo, and pan. New sounds are appended. Sounds that left the stream are dropped from the live board. */
export function reconcileBoard(state: SoundBoardState, catalog: StripCatalogItem[]): SoundBoardState {
  const previous = new Map(state.strips.map((strip) => [strip.id, strip]));
  const strips = catalog.map((item) => {
    const kept = previous.get(item.id);
    return {
      id: item.id,
      name: item.name,
      group: item.group,
      fader: kept?.fader ?? (item.group === 'desk' || item.group === 'media' ? 1 : 0.8),
      mute: kept?.mute ?? false,
      solo: kept?.solo ?? false,
      pan: kept?.pan ?? 0,
      deviceId: item.deviceId ?? kept?.deviceId ?? '',
      deviceName: item.deviceName ?? kept?.deviceName ?? '',
    };
  });
  return { ...state, strips };
}

export function currentCatalog(): StripCatalogItem[] {
  let video: { id: string; name: string }[] = [];
  try {
    video = videoAudioSources(parseVideoStudio(JSON.parse(localStorage.getItem(VIDEO_STORAGE) || 'null')));
  } catch {
    video = [];
  }
  return catalogFrom({ mics: readMics().mics, video, inputs: [] });
}

export function useSoundBoard(inputs: { deviceId: string; label: string }[]) {
  const [board, setBoard] = useState(readBoard);
  useEffect(() => {
    const refresh = () => setBoard(readBoard());
    window.addEventListener(SOUND_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(SOUND_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const inputKey = inputs.map((item) => `${item.deviceId}:${item.label}`).join('|');
  const [videoTick, setVideoTick] = useState(0);
  useEffect(() => {
    const bump = () => setVideoTick((value) => value + 1);
    window.addEventListener('freq-video-changed', bump);
    return () => window.removeEventListener('freq-video-changed', bump);
  }, []);
  useEffect(() => {
    let video: { id: string; name: string }[] = [];
    try {
      video = videoAudioSources(parseVideoStudio(JSON.parse(localStorage.getItem(VIDEO_STORAGE) || 'null')));
    } catch {
      video = [];
    }
    const next = reconcileBoard(readBoard(), catalogFrom({ mics: readMics().mics, video, inputs }));
    if (JSON.stringify(next) === JSON.stringify(readBoard())) return;
    writeBoard(next);
    setBoard(next);
    // inputKey tracks the device list without retriggering on a new array each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputKey, videoTick]);

  const update = (recipe: (current: SoundBoardState) => SoundBoardState) => {
    const next = recipe(readBoard());
    writeBoard(next);
    setBoard(next);
  };

  return {
    board,
    setStrip(id: string, patch: Partial<Pick<BoardStrip, 'fader' | 'mute' | 'solo' | 'pan' | 'name'>>) {
      update((current) => ({
        ...current,
        strips: current.strips.map((strip) => (strip.id === id ? { ...strip, ...patch } : strip)),
      }));
    },
    setMaster(master: number) {
      update((current) => ({ ...current, master }));
    },
    setFormat(patch: Partial<Pick<SoundBoardState, 'sampleRate' | 'bitrate' | 'format'>>) {
      update((current) => ({ ...current, ...patch }));
    },
    setBindings(bindings: BoardBinding[]) {
      update((current) => ({ ...current, bindings }));
    },
  };
}
