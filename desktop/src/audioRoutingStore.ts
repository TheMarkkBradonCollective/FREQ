/**
 * Runtime for the audio output routing: holds the saved settings, lists real
 * Windows outputs, resolves automatic controller defaults, applies them to the
 * audio engine and handles hot plug / restore without touching playback or the
 * live stream.
 */
import { useEffect, useReducer } from 'react';
import type { StudioEngine } from './studioEngine';
import {
  DEFAULT_ROUTING_SETTINGS,
  ROUTE_AUTO,
  ROUTE_DEFAULT,
  ROUTING_EVENT,
  ROUTING_STORAGE_KEY,
  clampNumber,
  controllerFromName,
  effectiveWasapiMode,
  isControllerOutput,
  normalizeRoutingSettings,
  readRoutingSettings,
  resolveRoutes,
  type AudioOutputDevice,
  type AudioRoutingSettings,
  type BufferSize,
  type LatencyMode,
  type RouteResolution,
  type WasapiMode,
} from './audioRouting';

export type RoutingRuntimeState = {
  settings: AudioRoutingSettings;
  outputs: AudioOutputDevice[];
  resolution: RouteResolution | null;
  /** Plain message for hot-plug fallback / restore. */
  message: string;
  messageTone: 'info' | 'warn';
  controllerPort: string;
  controllerName: string;
  controllerSoundCard: boolean;
  nativeOutputNames: string[];
  wasapi: { requested: WasapiMode; effective: WasapiMode; note: string };
  latency: {
    sampleRate: number;
    baseLatency: number;
    outputLatency: number;
    bufferSize: BufferSize;
    latencyMode: LatencyMode;
  };
  bound: boolean;
};

const POLL_MS = 2600;

let engineRef: StudioEngine | null = null;
let cleanup: (() => void) | null = null;
let activePort = '';
let detectedControllerName = '';
let lastMasterSink: string | null = null;
let lastCueSink: string | null = null;
let applyGeneration = 0;

let state: RoutingRuntimeState = {
  settings: readRoutingSettings(),
  outputs: [],
  resolution: null,
  message: '',
  messageTone: 'info',
  controllerPort: '',
  controllerName: '',
  controllerSoundCard: false,
  nativeOutputNames: [],
  wasapi: effectiveWasapiMode(readRoutingSettings().wasapiMode),
  latency: {
    sampleRate: 0,
    baseLatency: 0,
    outputLatency: 0,
    bufferSize: readRoutingSettings().bufferSize,
    latencyMode: readRoutingSettings().latencyMode,
  },
  bound: false,
};

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function setState(patch: Partial<RoutingRuntimeState>) {
  state = { ...state, ...patch };
  emit();
}

export function getRoutingState(): RoutingRuntimeState {
  return state;
}

export function subscribeAudioRouting(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook: re-renders when routing settings, output devices or status change. */
export function useAudioRouting(): RoutingRuntimeState {
  const [, force] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    const stop = subscribeAudioRouting(force);
    if (!cleanup) void refreshAudioOutputs(false);
    return stop;
  }, []);
  return state;
}

function persist(settings: AudioRoutingSettings) {
  const normalized = normalizeRoutingSettings(settings);
  try {
    localStorage.setItem(ROUTING_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    /* private mode: keep in memory for this session */
  }
  return normalized;
}

function refreshLatency() {
  if (!engineRef) return;
  try {
    const info = engineRef.routingInfo();
    setState({
      latency: {
        sampleRate: info.sampleRate,
        baseLatency: info.baseLatency,
        outputLatency: info.outputLatency,
        bufferSize: info.bufferSize,
        latencyMode: info.latencyMode,
      },
      wasapi: effectiveWasapiMode(info.wasapiRequested),
    });
  } catch {
    /* engine not ready yet */
  }
}

function applyEngineAudio(settings: AudioRoutingSettings) {
  const engine = engineRef;
  if (!engine) return;
  try {
    engine.setCueMix(settings.cueMix);
    engine.setHeadphoneLevel(settings.cueLevel);
    engine.setSplitCue(settings.splitCue);
    engine.setMicRouting({ master: settings.micToMaster, stream: settings.micToStream, cue: settings.micToCue });
  } catch {
    /* engine graph unavailable */
  }
}

async function applySinks(resolution: RouteResolution) {
  const engine = engineRef;
  if (!engine) return;
  const generation = ++applyGeneration;
  let runtimeNote = '';
  // Master
  if (resolution.masterId !== lastMasterSink) {
    lastMasterSink = resolution.masterId;
    try {
      await engine.setMasterDevice(resolution.masterId);
    } catch {
      if (resolution.masterId !== '') {
        try {
          await engine.setMasterDevice('');
        } catch {
          /* keep system output */
        }
        lastMasterSink = '';
        runtimeNote = `Could not open ${resolution.masterLabel}. Master stays on the system output.`;
      }
    }
  }
  if (generation !== applyGeneration) return;
  // Cue / headphones
  if (resolution.cueId !== lastCueSink) {
    lastCueSink = resolution.cueId;
    try {
      await engine.setHeadphoneDevice(resolution.cueId);
    } catch {
      if (resolution.cueId !== '') {
        try {
          await engine.setHeadphoneDevice('');
        } catch {
          /* keep system output */
        }
        lastCueSink = '';
        runtimeNote = runtimeNote || `Could not open ${resolution.cueLabel}. Cue stays on the system output.`;
      }
    }
  }
  if (runtimeNote && generation === applyGeneration) {
    setState({ message: runtimeNote, messageTone: 'warn' });
  } else if (
    generation === applyGeneration &&
    !resolution.fallback.master &&
    !resolution.fallback.cue &&
    state.messageTone === 'warn' &&
    state.message.startsWith('Could not open')
  ) {
    // The output opened on retry: remove the old failure notice.
    setState({ message: '', messageTone: 'info' });
  }
  refreshLatency();
}

function outputsSignature(outputs: AudioOutputDevice[], resolution: RouteResolution | null, controllerName: string) {
  return JSON.stringify([
    outputs.map((device) => [device.id, device.label, Boolean(device.isDefault), device.selectable !== false]),
    resolution?.masterId ?? '',
    resolution?.cueId ?? '',
    resolution?.fallback ?? null,
    resolution?.status ?? '',
    controllerName,
  ]);
}

function applyRouting(options: { forceStatus?: boolean } = {}) {
  const settings = state.settings;
  const mergeable = state.outputs.filter((device) => device.selectable !== false);
  const controllerName = state.controllerPort || detectedControllerName || '';
  const next = resolveRoutes(settings, mergeable, controllerName, state.nativeOutputNames);
  const prev = state.resolution;
  const prevHadFallback = Boolean(prev && (prev.fallback.master || prev.fallback.cue));
  const hasFallback = Boolean(next.fallback.master || next.fallback.cue);
  let message = state.message;
  let messageTone = state.messageTone;
  if (hasFallback) {
    if (message !== next.status || messageTone !== 'warn') {
      message = next.status;
      messageTone = 'warn';
    }
  } else if (prevHadFallback) {
    message = `Sound is back. Master: ${next.masterLabel}. Cue: ${next.cueLabel}. The show stayed live.`;
    messageTone = 'info';
  } else if (messageTone === 'warn' && !message.startsWith('Could not open')) {
    message = '';
    messageTone = 'info';
  }
  const signature = outputsSignature(mergeable, next, controllerName);
  const prevSignature = prev
    ? outputsSignature(state.outputs.filter((device) => device.selectable !== false), prev, controllerName)
    : '';
  const changed = options.forceStatus || signature !== prevSignature;
  if (changed) {
    setState({
      resolution: next,
      message,
      messageTone,
      controllerName,
      controllerSoundCard: next.controllerSoundCard,
    });
  }
  applyEngineAudio(settings);
  if (engineRef) {
    void applySinks(next).then(() => {
      if (messageTone === 'warn' && message.startsWith('Could not open')) {
        setState({ message, messageTone });
      }
    });
  }
  // Remember the laptop outputs seen while a controller is not selected, so an
  // unplug falls back to the same speakers/headphones the user last used.
  if (next.masterId === '' && next.masterSource !== 'fallback') {
    const def = mergeable.find((device) => device.isDefault);
    if (def && !isControllerOutput(def.label, next.controller)) {
      if (settings.lastLaptopMasterId !== def.id) {
        const updated = persist({ ...settings, lastLaptopMasterId: def.id, lastLaptopMasterName: def.label });
        state = { ...state, settings: updated };
      }
    }
  }
}

function mergeOutputs(chromium: AudioOutputDevice[], nativeNames: string[]): AudioOutputDevice[] {
  const out: AudioOutputDevice[] = chromium.map((device) => ({ ...device }));
  for (const name of nativeNames) {
    const clean = name.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    const matched = out.some((device) => {
      const label = (device.label || '').toLowerCase();
      return label === lower || label.includes(lower) || lower.includes(label);
    });
    if (matched) {
      for (const device of out) {
        if (!device.nativeName) device.nativeName = clean;
      }
      continue;
    }
    out.push({ id: `native:${clean}`, label: clean, nativeName: clean, selectable: false });
  }
  return out;
}

async function enumerateOutputs(): Promise<AudioOutputDevice[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
  let listed = await navigator.mediaDevices.enumerateDevices();
  let outputs = listed.filter((device) => device.kind === 'audiooutput' && device.deviceId);
  const labelsHidden = outputs.length > 0 && outputs.every((device) => !device.label);
  if (labelsHidden && typeof window !== 'undefined' && window.freqStream && navigator.mediaDevices.getUserMedia) {
    // Electron grants media permission through the main process. A short probe
    // unlocks output labels so the picker shows real Windows device names.
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      probe.getTracks().forEach((track) => track.stop());
    } catch {
      /* labels remain generic */
    }
    listed = await navigator.mediaDevices.enumerateDevices();
    outputs = listed.filter((device) => device.kind === 'audiooutput' && device.deviceId);
  }
  const fallbackLabel = (device: MediaDeviceInfo, index: number) => {
    if (device.label) return device.label;
    if (device.deviceId === 'default' || device.deviceId === 'communications') return 'System default';
    return 'Output ' + (index + 1);
  };
  return outputs.map((device, index) => ({
    id: device.deviceId,
    label: fallbackLabel(device, index),
    isDefault: device.deviceId === 'default',
    selectable: true,
  }));
}

async function nativeSnapshot(force: boolean): Promise<{ outputs: string[]; detectedController: string }> {
  const api = typeof window !== 'undefined' ? window.freqStream : undefined;
  if (!api?.getDevices) return { outputs: [], detectedController: '' };
  try {
    const snap = await api.getDevices(force);
    const names = (snap.audioOutputs ?? []).map((device) => device.name).filter(Boolean);
    const detected = snap.detected?.find((item) => item.matchedMidiPorts?.length || item.matchedAudioDevices?.length || item.matchedAudioOutputs?.length);
    return { outputs: names, detectedController: detected?.profile?.name ?? '' };
  } catch {
    return { outputs: [], detectedController: '' };
  }
}

let lastNativeFetch = 0;

export async function refreshAudioOutputs(force = false): Promise<void> {
  try {
    const now = Date.now();
    const shouldNative = force || now - lastNativeFetch > 9000;
    const [chromium, native] = await Promise.all([
      enumerateOutputs().catch(() => [] as AudioOutputDevice[]),
      shouldNative ? nativeSnapshot(force) : Promise.resolve({ outputs: state.nativeOutputNames, detectedController: detectedControllerName }),
    ]);
    if (shouldNative) lastNativeFetch = now;
    if (native.detectedController && !activePort) detectedControllerName = native.detectedController;
    const merged = mergeOutputs(chromium, native.outputs);
    const prevOutputs = JSON.stringify(state.outputs.map((item) => [item.id, item.label, Boolean(item.isDefault), item.selectable !== false]));
    const nextOutputs = JSON.stringify(merged.map((item) => [item.id, item.label, Boolean(item.isDefault), item.selectable !== false]));
    if (prevOutputs !== nextOutputs || shouldNative || force) {
      setState({ outputs: merged, nativeOutputNames: native.outputs });
    }
    applyRouting({ forceStatus: force });
  } catch {
    /* keep the last good list */
  }
}

/** Tell the store which MIDI port is active so auto routing knows the controller model. */
export function setActiveControllerPort(port: string) {
  const clean = (port || '').trim();
  if (clean === activePort) return;
  activePort = clean;
  setState({ controllerPort: clean });
  applyRouting({ forceStatus: true });
}

export function setRoutingSettings(patch: Partial<AudioRoutingSettings>): void {
  const next = persist({ ...state.settings, ...patch });
  setState({ settings: next, wasapi: effectiveWasapiMode(next.wasapiMode) });
  applyEngineAudio(next);
  applyRouting({ forceStatus: true });
}

function noteLaptopDevice(kind: 'master' | 'cue', device: AudioOutputDevice, controllerName: string) {
  const controller = controllerFromName(controllerName);
  if (isControllerOutput(device.label, controller)) return;
  return kind === 'master'
    ? { lastLaptopMasterId: device.id, lastLaptopMasterName: device.label }
    : { lastLaptopCueId: device.id, lastLaptopCueName: device.label };
}

export function setRouteTarget(kind: 'master' | 'cue', target: string): void {
  const value = target === ROUTE_DEFAULT ? ROUTE_DEFAULT : target === ROUTE_AUTO ? ROUTE_AUTO : target;
  const device = state.outputs.find((item) => item.id === value);
  const patch: Partial<AudioRoutingSettings> =
    kind === 'master'
      ? {
          masterTarget: value,
          masterTargetName: device?.label ?? (value === ROUTE_AUTO ? 'Automatic' : value === ROUTE_DEFAULT ? 'Windows default output' : ''),
        }
      : {
          cueTarget: value,
          cueTargetName: device?.label ?? (value === ROUTE_AUTO ? 'Automatic' : value === ROUTE_DEFAULT ? 'Windows default output' : ''),
        };
  if (device && device.selectable !== false) {
    const remembered = noteLaptopDevice(kind, device, state.resolution?.controller?.name ?? state.controllerName);
    if (remembered) Object.assign(patch, remembered);
  }
  setRoutingSettings(patch);
}

export function setCueMix(value: number): void {
  setRoutingSettings({ cueMix: clampNumber(value, 0, 1, state.settings.cueMix) });
}

export function setCueLevel(value: number): void {
  setRoutingSettings({ cueLevel: clampNumber(value, 0, 1.5, state.settings.cueLevel) });
}

export function setSplitCue(on: boolean): void {
  setRoutingSettings({ splitCue: Boolean(on) });
}

export function setMicRouting(patch: Partial<Pick<AudioRoutingSettings, 'micToMaster' | 'micToStream' | 'micToCue'>>): void {
  setRoutingSettings(patch);
}

export function setAudioLatency(patch: { latencyMode?: LatencyMode; bufferSize?: BufferSize }): void {
  setRoutingSettings(patch);
}

export function setWasapiMode(mode: WasapiMode): void {
  setRoutingSettings({ wasapiMode: mode });
}

export function resetAudioRouting(): void {
  const keepLaptop = {
    lastLaptopMasterId: state.settings.lastLaptopMasterId,
    lastLaptopMasterName: state.settings.lastLaptopMasterName,
    lastLaptopCueId: state.settings.lastLaptopCueId,
    lastLaptopCueName: state.settings.lastLaptopCueName,
  };
  const next = persist({ ...DEFAULT_ROUTING_SETTINGS, ...keepLaptop });
  setState({ settings: next, wasapi: effectiveWasapiMode(next.wasapiMode) });
  applyEngineAudio(next);
  applyRouting({ forceStatus: true });
}

/** Bind the routing runtime to the audio engine of this window. */
export function bindAudioRoutingEngine(engine: StudioEngine): () => void {
  if (cleanup) cleanup();
  engineRef = engine;
  lastMasterSink = null;
  lastCueSink = null;
  setState({ bound: true });
  applyEngineAudio(state.settings);
  refreshLatency();

  const onDeviceChange = () => {
    void refreshAudioOutputs(true);
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key !== ROUTING_STORAGE_KEY) return;
    const next = readRoutingSettings();
    setState({ settings: next, wasapi: effectiveWasapiMode(next.wasapiMode) });
    applyEngineAudio(next);
    applyRouting({ forceStatus: true });
  };
  const onRoutingEvent = () => {
    const next = readRoutingSettings();
    setState({ settings: next, wasapi: effectiveWasapiMode(next.wasapiMode) });
    applyEngineAudio(next);
    applyRouting({ forceStatus: true });
  };
  navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
  window.addEventListener('storage', onStorage);
  window.addEventListener(ROUTING_EVENT, onRoutingEvent);
  const timer = window.setInterval(() => {
    void refreshAudioOutputs(false);
  }, POLL_MS);

  void refreshAudioOutputs(true);

  const stop = () => {
    window.clearInterval(timer);
    navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(ROUTING_EVENT, onRoutingEvent);
    if (engineRef === engine) {
      engineRef = null;
      setState({ bound: false });
    }
    cleanup = null;
    lastMasterSink = null;
    lastCueSink = null;
  };
  cleanup = stop;
  return stop;
}

/** Test seam: reset in-memory state (used by unit tests if needed). */
export function _resetRoutingRuntimeForTests() {
  if (cleanup) cleanup();
  engineRef = null;
  activePort = '';
  detectedControllerName = '';
  lastMasterSink = null;
  lastCueSink = null;
  state = {
    ...state,
    settings: { ...DEFAULT_ROUTING_SETTINGS },
    outputs: [],
    resolution: null,
    message: '',
    messageTone: 'info',
    controllerPort: '',
    controllerName: '',
    nativeOutputNames: [],
    bound: false,
  };
}
