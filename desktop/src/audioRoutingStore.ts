/**
 * Runtime for the audio output routing: holds the saved settings, lists real
 * Windows outputs, resolves automatic controller defaults, starts the native
 * multi-channel WASAPI helper for the controller PHONES jack when it is
 * available, and falls back to the 1.4.17 stereo path without touching
 * playback or the live stream. Hot plug is handled for both paths.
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
  type AudioOutputDevice,
  type AudioRoutingSettings,
  type BufferSize,
  type LatencyMode,
  type RouteResolution,
  type WasapiMode,
} from './audioRouting';
import {
  nativeAudioRequest,
  resolveAudioRoute,
  wasapiModeNotice,
  type NativeAudioBackend,
  type NativeRoutePlan,
} from './nativeAudioRouting';
import {
  emptyNativeStatus,
  type NativeAudioStatusInfo,
} from '../../shared/nativeAudioProtocol.ts';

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
  nativeBackend: NativeAudioBackend;
  nativeStatus: NativeAudioStatusInfo;
  nativePlan: NativeRoutePlan | null;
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

const NO_BRIDGE_BACKEND: NativeAudioBackend = {
  available: false,
  reason: 'Native multi-channel WASAPI output (controller PHONES jack) needs the Windows Studio app. Studio keeps the stereo outputs here.',
  devices: [],
};

let engineRef: StudioEngine | null = null;
let cleanup: (() => void) | null = null;
let activePort = '';
let detectedControllerName = '';
let lastMasterSink: string | null = null;
let lastCueSink: string | null = null;
let applyGeneration = 0;

// Native helper session tracking.
let wantedNativeKey = '';
let nativeStartingKey = '';
let nativeRunningKey = '';
let nativeFailedKey = '';
let nativeFailedReason = '';
let nativeEngineOn = false;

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
  nativeBackend: NO_BRIDGE_BACKEND,
  nativeStatus: emptyNativeStatus(),
  nativePlan: null,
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
    engine.setMasterCue(settings.masterCue);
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
    !resolution.native &&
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

function routeSignature(outputs: AudioOutputDevice[], resolution: RouteResolution | null, controllerName: string): string {
  return JSON.stringify([
    outputs.map((device) => [device.id, device.label, Boolean(device.isDefault), device.selectable !== false]),
    resolution?.masterId ?? '',
    resolution?.cueId ?? '',
    resolution?.masterLabel ?? '',
    resolution?.cueLabel ?? '',
    resolution?.masterSource ?? '',
    resolution?.cueSource ?? '',
    resolution?.fallback ?? null,
    resolution?.native === true,
    resolution?.phoneReason ?? '',
    resolution?.status ?? '',
    controllerName,
  ]);
}

function planKey(plan: NativeRoutePlan, settings: AudioRoutingSettings): string {
  if (!plan.active || !plan.device || !plan.mapping) return '';
  return [
    plan.controller?.id || '',
    plan.device.id,
    plan.mapping.master.join(','),
    plan.mapping.cue.join(','),
    settings.wasapiMode,
    settings.bufferSize,
    engineRef?.ctx.sampleRate || 48000,
  ].join('|');
}

function computeRoute(): { stereo: RouteResolution; plan: NativeRoutePlan; resolution: RouteResolution; key: string } {
  const settings = state.settings;
  const mergeable = state.outputs.filter((device) => device.selectable !== false);
  const controllerName = state.controllerPort || detectedControllerName || '';
  const backend = state.nativeBackend;
  const base = resolveAudioRoute(
    settings,
    mergeable,
    controllerName,
    state.nativeOutputNames,
    backend,
    backend.devices,
  );
  const key = planKey(base.plan, settings);
  // A new route/settings/controller/device retries the native helper.
  if (nativeFailedKey && key && key !== nativeFailedKey) {
    nativeFailedKey = '';
    nativeFailedReason = '';
  }
  if (base.plan.active && key && nativeFailedKey === key) {
    // The helper already failed for this exact plan. Keep the stereo fallback
    // and attach the plain reason instead of retrying in a loop.
    const failedBackend: NativeAudioBackend = {
      ...backend,
      available: false,
      reason: nativeFailedReason || 'The native WASAPI helper could not open the controller sound card.',
    };
    const failed = resolveAudioRoute(settings, mergeable, controllerName, state.nativeOutputNames, failedBackend, failedBackend.devices);
    return { stereo: failed.stereo, plan: failed.plan, resolution: failed.resolution, key };
  }
  return { stereo: base.stereo, plan: base.plan, resolution: base.resolution, key };
}

function setNativeFailureMessage(reason: string) {
  const resolution = state.resolution;
  const cue = resolution?.cueLabel || 'the laptop output';
  setState({
    message: `Controller PHONES jack not available: ${reason} Cue goes to ${cue}.`,
    messageTone: 'warn',
  });
}

async function startNativeForRoute(plan: NativeRoutePlan, key: string) {
  if (nativeStartingKey === key || nativeRunningKey === key) return;
  const api = typeof window !== 'undefined' ? window.freqStream?.nativeAudio : undefined;
  if (!api) {
    nativeFailedKey = key;
    nativeFailedReason = 'Native multi-channel WASAPI output is not available in this window.';
    applyRouting({ forceStatus: true });
    setNativeFailureMessage(nativeFailedReason);
    return;
  }
  const request = nativeAudioRequest(plan, state.settings, engineRef?.ctx.sampleRate || 48000);
  if (!request) {
    nativeFailedKey = key;
    nativeFailedReason = 'No valid controller channel map was found for the PHONES jack.';
    applyRouting({ forceStatus: true });
    setNativeFailureMessage(nativeFailedReason);
    return;
  }
  nativeStartingKey = key;
  try {
    const status = await api.start(request);
    if (wantedNativeKey !== key || !engineRef) {
      if (nativeStartingKey === key) nativeStartingKey = '';
      void api.stop().catch(() => undefined);
      return;
    }
    nativeStartingKey = '';
    nativeRunningKey = key;
    nativeFailedKey = '';
    nativeFailedReason = '';
    await engineRef.setNativeOutput(true);
    nativeEngineOn = true;
    lastMasterSink = null;
    lastCueSink = null;
    const note = wasapiModeNotice(request.mode, status.mode, status.note);
    setState({ nativeStatus: status, message: note, messageTone: 'info' });
  } catch (err) {
    if (nativeStartingKey === key) nativeStartingKey = '';
    const reason = err instanceof Error ? err.message : String(err);
    if (wantedNativeKey !== key) return;
    nativeFailedKey = key;
    nativeFailedReason = reason;
    nativeRunningKey = '';
    try { await api.stop(); } catch { /* helper already gone */ }
    if (engineRef) {
      try { await engineRef.setNativeOutput(false); } catch { /* graph stays stereo */ }
    }
    nativeEngineOn = false;
    lastMasterSink = null;
    lastCueSink = null;
    applyRouting({ forceStatus: true });
    setNativeFailureMessage(reason);
  }
}

function stopNativeSession() {
  nativeRunningKey = '';
  nativeStartingKey = '';
  wantedNativeKey = '';
  nativeEngineOn = false;
  lastMasterSink = null;
  lastCueSink = null;
  const api = typeof window !== 'undefined' ? window.freqStream?.nativeAudio : undefined;
  if (api) void api.stop().catch(() => undefined);
}

function applyRouting(options: { forceStatus?: boolean } = {}) {
  const settings = state.settings;
  const mergeable = state.outputs.filter((device) => device.selectable !== false);
  const controllerName = state.controllerPort || detectedControllerName || '';
  const route = computeRoute();
  const next = route.resolution;
  const key = route.key;
  wantedNativeKey = route.plan.active ? key : '';
  const prev = state.resolution;
  const prevHadFallback = Boolean(prev && (prev.fallback.master || prev.fallback.cue));
  const hasFallback = Boolean(next.fallback.master || next.fallback.cue);
  let message = state.message;
  let messageTone = state.messageTone;
  if (next.native) {
    // Native success sets its own plain line after the helper reports ready.
    // Clear any old warning so two messages never stack in the panel.
    if (messageTone === 'warn') {
      message = '';
      messageTone = 'info';
    }
  } else if (hasFallback) {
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
  const signature = routeSignature(mergeable, next, controllerName);
  const prevSignature = prev ? routeSignature(mergeable, prev, controllerName) : '';
  const changed = options.forceStatus || signature !== prevSignature;
  if (changed) {
    setState({
      resolution: next,
      message,
      messageTone,
      controllerName,
      controllerSoundCard: next.controllerSoundCard,
      nativePlan: route.plan,
    });
  }
  applyEngineAudio(settings);

  if (engineRef) {
    if (route.plan.active) {
      if (nativeRunningKey === key && nativeEngineOn) {
        // Already using the native controller PHONES jack. Do not touch sinks.
      } else if (nativeFailedKey !== key) {
        void startNativeForRoute(route.plan, key);
      }
    } else if (nativeRunningKey || nativeStartingKey || nativeEngineOn) {
      // Leaving native output: mute the helper first, then restore stereo sinks.
      const wasEngineOn = nativeEngineOn;
      stopNativeSession();
      if (wasEngineOn && engineRef) {
        const engine = engineRef;
        void engine.setNativeOutput(false).catch(() => undefined).then(() => {
          if (engineRef === engine) void applySinks(next);
        });
      } else {
        void applySinks(next);
      }
    } else {
      void applySinks(next).then(() => {
        if (messageTone === 'warn' && message.startsWith('Could not open')) {
          setState({ message, messageTone });
        }
      });
    }
  }

  // Remember the laptop outputs seen while a controller is not selected, so an
  // unplug falls back to the same speakers/headphones the user last used.
  if (!next.native && next.masterId === '' && next.masterSource !== 'fallback') {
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

async function nativeSnapshot(force: boolean): Promise<{ outputs: string[]; detectedController: string; backend: NativeAudioBackend }> {
  const api = typeof window !== 'undefined' ? window.freqStream : undefined;
  if (!api?.getDevices) {
    return { outputs: [], detectedController: '', backend: NO_BRIDGE_BACKEND };
  }
  try {
    const snap = await api.getDevices(force);
    const names = (snap.audioOutputs ?? []).map((device) => device.name).filter(Boolean);
    const detected = snap.detected?.find((item) => item.matchedMidiPorts?.length || item.matchedAudioDevices?.length || item.matchedAudioOutputs?.length);
    const rawBackend = snap.nativeAudio;
    const backend: NativeAudioBackend = rawBackend
      ? {
          available: Boolean(rawBackend.available),
          ...(rawBackend.reason ? { reason: rawBackend.reason } : {}),
          devices: Array.isArray(rawBackend.devices) ? rawBackend.devices : [],
        }
      : NO_BRIDGE_BACKEND;
    return { outputs: names, detectedController: detected?.profile?.name ?? '', backend };
  } catch {
    return {
      outputs: state.nativeOutputNames,
      detectedController: detectedControllerName,
      backend: state.nativeBackend,
    };
  }
}

let lastNativeFetch = 0;

export async function refreshAudioOutputs(force = false): Promise<void> {
  try {
    const now = Date.now();
    const shouldNative = force || now - lastNativeFetch > 9000;
    const [chromium, native] = await Promise.all([
      enumerateOutputs().catch(() => [] as AudioOutputDevice[]),
      shouldNative
        ? nativeSnapshot(force)
        : Promise.resolve({ outputs: state.nativeOutputNames, detectedController: detectedControllerName, backend: state.nativeBackend }),
    ]);
    if (shouldNative) lastNativeFetch = now;
    if (native.detectedController && !activePort) detectedControllerName = native.detectedController;
    const nativeDeviceNames = native.backend.devices.map((device) => device.name).filter(Boolean);
    const merged = mergeOutputs(chromium, [...native.outputs, ...nativeDeviceNames]);
    const prevOutputs = JSON.stringify(state.outputs.map((item) => [item.id, item.label, Boolean(item.isDefault), item.selectable !== false]));
    const nextOutputs = JSON.stringify(merged.map((item) => [item.id, item.label, Boolean(item.isDefault), item.selectable !== false]));
    const prevNative = JSON.stringify(state.nativeBackend.devices.map((item) => [item.id, item.channels, item.exclusiveChannels ?? 0]));
    const nextNative = JSON.stringify(native.backend.devices.map((item) => [item.id, item.channels, item.exclusiveChannels ?? 0]));
    const nativeAvailabilityChanged = state.nativeBackend.available !== native.backend.available || state.nativeBackend.reason !== native.backend.reason;
    // A manual refresh, a replug (device list change) or a newly available helper retries the phones jack.
    if (force || prevNative !== nextNative || nativeAvailabilityChanged) {
      nativeFailedKey = '';
      nativeFailedReason = '';
    }
    if (prevOutputs !== nextOutputs || shouldNative || force) {
      setState({
        outputs: merged,
        nativeOutputNames: native.outputs,
        nativeBackend: native.backend,
      });
    } else if (prevNative !== nextNative || nativeAvailabilityChanged) {
      setState({ nativeBackend: native.backend });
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
  nativeFailedKey = '';
  nativeFailedReason = '';
  setState({ controllerPort: clean });
  applyRouting({ forceStatus: true });
}

function nativeSettingsChanged(prev: AudioRoutingSettings, next: AudioRoutingSettings): boolean {
  return (
    prev.masterTarget !== next.masterTarget ||
    prev.cueTarget !== next.cueTarget ||
    prev.wasapiMode !== next.wasapiMode ||
    prev.bufferSize !== next.bufferSize ||
    prev.nativeAudioEnabled !== next.nativeAudioEnabled
  );
}

export function setRoutingSettings(patch: Partial<AudioRoutingSettings>): void {
  const previous = state.settings;
  const next = persist({ ...state.settings, ...patch });
  if (nativeSettingsChanged(previous, next)) {
    nativeFailedKey = '';
    nativeFailedReason = '';
  }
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

export function setMasterCue(on: boolean): void {
  setRoutingSettings({ masterCue: Boolean(on) });
}

export function setNativeAudioEnabled(on: boolean): void {
  setRoutingSettings({ nativeAudioEnabled: Boolean(on) });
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

/** Play a short tone only on the master outputs or only on the cue/headphone outputs. */
export function testTone(kind: 'master' | 'cue'): boolean {
  if (!engineRef) return false;
  try {
    engineRef.testTone(kind);
    return true;
  } catch {
    return false;
  }
}

export function resetAudioRouting(): void {
  const keepLaptop = {
    lastLaptopMasterId: state.settings.lastLaptopMasterId,
    lastLaptopMasterName: state.settings.lastLaptopMasterName,
    lastLaptopCueId: state.settings.lastLaptopCueId,
    lastLaptopCueName: state.settings.lastLaptopCueName,
  };
  const next = persist({ ...DEFAULT_ROUTING_SETTINGS, ...keepLaptop });
  nativeFailedKey = '';
  nativeFailedReason = '';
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
  wantedNativeKey = '';
  nativeStartingKey = '';
  nativeRunningKey = '';
  nativeFailedKey = '';
  nativeFailedReason = '';
  nativeEngineOn = false;
  setState({ bound: true });
  applyEngineAudio(state.settings);
  refreshLatency();

  const api = typeof window !== 'undefined' ? window.freqStream?.nativeAudio : undefined;
  const stopNativeEvents = api?.subscribe?.((nextStatus) => {
    setState({ nativeStatus: nextStatus });
    if (nextStatus.error && nativeRunningKey) {
      // The helper exited or the controller was unplugged while native output
      // was active. Fall back to the stereo path at once; the show keeps going.
      const failedKey = nativeRunningKey;
      const reason = nextStatus.error;
      nativeRunningKey = '';
      nativeStartingKey = '';
      nativeFailedKey = failedKey;
      nativeFailedReason = reason;
      nativeEngineOn = false;
      lastMasterSink = null;
      lastCueSink = null;
      try { void engine.setNativeOutput(false); } catch { /* graph stays in stereo */ }
      applyRouting({ forceStatus: true });
      setNativeFailureMessage(reason);
    }
  });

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
    stopNativeEvents?.();
    nativeRunningKey = '';
    nativeStartingKey = '';
    wantedNativeKey = '';
    nativeEngineOn = false;
    if (api) void api.stop().catch(() => undefined);
    try { void engine.setNativeOutput(false); } catch { /* already stereo */ }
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
  wantedNativeKey = '';
  nativeStartingKey = '';
  nativeRunningKey = '';
  nativeFailedKey = '';
  nativeFailedReason = '';
  nativeEngineOn = false;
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
    nativeBackend: NO_BRIDGE_BACKEND,
    nativeStatus: emptyNativeStatus(),
    nativePlan: null,
    bound: false,
  };
}
