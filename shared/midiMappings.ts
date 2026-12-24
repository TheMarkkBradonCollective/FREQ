/**
 * Saved MIDI mapping profiles: input bindings + light bindings per controller.
 * Works in the browser (localStorage) and in Node tests (in-memory fallback).
 */
import {
  customProfileKey,
  detectControllerProfile,
  readCustomProfiles,
  writeCustomProfiles,
  type ControllerProfile,
  type CustomLightMap,
  type LightLearnMessage,
  learnLightBinding,
  type LightBinding,
} from './controllerProfiles.ts';
import {
  normalizeCalibration,
  type ControllerCalibration,
} from './controllerCalibration.ts';

export const MAPPING_FORMAT = 'freq-midi-map';
export const MAPPING_VERSION = 3;

export type MidiBinding = {
  type: 'cc' | 'note';
  channel: number;
  number: number;
  action: string;
  /** Bound on the shift layer (held Shift or profile shift layer). */
  shift?: boolean;
};

export type MappingProfile = {
  id: string;
  name: string;
  baseProfileId: string;
  /** Port family hint, used to re-attach the map when the same model returns. */
  portHint: string;
  bindings: MidiBinding[];
  lights: CustomLightMap;
  /** Saved range calibration for the jog wheel, faders and knobs. */
  calibration?: ControllerCalibration;
  updatedAt: number;
};

export type ExportedMapping = {
  format: typeof MAPPING_FORMAT;
  version: number;
  name: string;
  baseProfileId: string;
  portHint: string;
  bindings: MidiBinding[];
  lights: CustomLightMap;
  calibration?: ControllerCalibration;
};

const PROFILES_KEY = 'freq.midi.mappingProfiles.v2';
const ACTIVE_KEY = 'freq.midi.activeMapping.v2';
const LEGACY_BINDINGS_KEY = 'freq.midiMap';
const LAST_PORT_KEY = 'freq.controller.lastPort';
const LAST_PROFILE_KEY = 'freq.controller.lastProfile';
export const MAPPING_EVENT = 'freq-midi-map-changed';

let memory: Record<string, string> = {};

function storeGet(key: string): string | null {
  try {
    if (typeof localStorage !== 'undefined') return localStorage.getItem(key);
  } catch {
    /* fall back to memory */
  }
  return memory[key] ?? null;
}

function storeSet(key: string, value: string) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, value);
      return;
    }
  } catch {
    /* fall back to memory */
  }
  memory[key] = value;
}

function emitChange() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(MAPPING_EVENT));
  }
}

function readAll(): Record<string, MappingProfile> {
  try {
    const parsed = JSON.parse(storeGet(PROFILES_KEY) || '{}') as Record<string, MappingProfile>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, MappingProfile>) {
  storeSet(PROFILES_KEY, JSON.stringify(all));
}

function sanitizeBindings(value: unknown): MidiBinding[] {
  if (!Array.isArray(value)) return [];
  const out: MidiBinding[] = [];
  const seen = new Set<string>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<MidiBinding>;
    if ((item.type !== 'cc' && item.type !== 'note') || typeof item.action !== 'string' || !item.action) continue;
    const channel = Number(item.channel);
    const number = Number(item.number);
    if (!Number.isInteger(channel) || channel < 0 || channel > 15) continue;
    if (!Number.isInteger(number) || number < 0 || number > 127) continue;
    const binding: MidiBinding = {
      type: item.type,
      channel,
      number,
      action: item.action,
      ...(item.shift ? { shift: true } : {}),
    };
    const key = `${binding.shift ? 'S:' : ''}${binding.type}:${binding.channel}:${binding.number}`;
    const actionKey = `${binding.shift ? 'S:' : ''}${binding.type}:${binding.action}`;
    if (seen.has(key) || seen.has(actionKey)) continue;
    seen.add(key);
    seen.add(actionKey);
    out.push(binding);
  }
  return out;
}

function sanitizeLights(value: unknown): CustomLightMap {
  if (!value || typeof value !== 'object') return {};
  const out: CustomLightMap = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<LightBinding>;
    if (!Number.isFinite(Number(item.status)) || !Number.isFinite(Number(item.data1))) continue;
    const status = Number(item.status) & 0xff;
    const data1 = Number(item.data1) & 0x7f;
    out[key] = {
      status,
      data1,
      ...(item.data2 != null && Number.isFinite(Number(item.data2)) ? { data2: Number(item.data2) & 0x7f } : {}),
      ...(typeof item.label === 'string' ? { label: item.label } : {}),
    };
  }
  return out;
}

/** Stable key for a controller's mapping profile: base model + port family. */
export function mappingKey(profile: ControllerProfile, port: string): string {
  return customProfileKey(profile, port);
}

export function profileForPort(port: string): ControllerProfile {
  return detectControllerProfile(port);
}

/** Read the mapping for a controller, creating it from legacy settings on first use. */
export function readMappingProfile(port: string): MappingProfile {
  const profile = profileForPort(port);
  const key = mappingKey(profile, port);
  const all = readAll();
  if (all[key]) {
    return {
      ...all[key],
      bindings: sanitizeBindings(all[key].bindings),
      lights: sanitizeLights(all[key].lights),
      ...(all[key].calibration ? { calibration: normalizeCalibration(all[key].calibration) } : {}),
    };
  }
  // Migrate legacy global MIDI Learn bindings once.
  let legacy: MidiBinding[] = [];
  try {
    const raw = JSON.parse(storeGet(LEGACY_BINDINGS_KEY) || '[]') as unknown;
    legacy = sanitizeBindings(raw);
  } catch {
    legacy = [];
  }
  const legacyLights = (() => {
    try {
      const custom = readCustomProfiles();
      return sanitizeLights(custom[key]?.bindings ?? custom[profile.id]?.bindings ?? {});
    } catch {
      return {};
    }
  })();
  return {
    id: key,
    name: `${profile.name} mapping`,
    baseProfileId: profile.id,
    portHint: port || profile.name,
    bindings: legacy,
    lights: legacyLights,
    updatedAt: Date.now(),
  };
}

export function listMappingProfiles(): MappingProfile[] {
  return Object.values(readAll());
}

function save(profile: MappingProfile, emit = true) {
  const all = readAll();
  all[profile.id] = { ...profile, updatedAt: Date.now() };
  writeAll(all);
  storeSet(ACTIVE_KEY, profile.id);
  if (profile.portHint) rememberController(profile.portHint);
  if (emit) emitChange();
}

export function rememberController(port: string) {
  const clean = port.trim();
  if (!clean) return;
  storeSet(LAST_PORT_KEY, clean);
  const profile = detectControllerProfile(clean);
  storeSet(LAST_PROFILE_KEY, profile.id);
}

export function readRememberedPort(): string {
  return storeGet(LAST_PORT_KEY) || '';
}

export function readRememberedProfileId(): string {
  return storeGet(LAST_PROFILE_KEY) || '';
}

/** Pick the controller port to drive lights: remembered port, controller-looking port, then first. */
export function pickActivePort(inputs: string[]): string {
  if (!inputs.length) return '';
  const remembered = readRememberedPort();
  if (remembered) {
    const exact = inputs.find((name) => name === remembered);
    if (exact) return exact;
    const lower = remembered.toLowerCase();
    const close = inputs.find((name) => name.toLowerCase().includes(lower) || lower.includes(name.toLowerCase()));
    if (close) return close;
  }
  const controllerLike = inputs.find((name) => detectControllerProfile(name).id !== 'generic');
  return controllerLike ?? inputs[0];
}

export function addBinding(port: string, binding: MidiBinding): MappingProfile {
  const current = readMappingProfile(port);
  const next = sanitizeBindings([
    ...current.bindings.filter((item) => !(
      item.action === binding.action
      && Boolean(item.shift) === Boolean(binding.shift)
    )),
    binding,
  ]);
  const saved = { ...current, bindings: next };
  save(saved);
  return saved;
}

export function clearBinding(port: string, action: string, shift = false): MappingProfile {
  const current = readMappingProfile(port);
  const next = current.bindings.filter((item) => !(item.action === action && Boolean(item.shift) === Boolean(shift)));
  const saved = { ...current, bindings: next };
  save(saved);
  return saved;
}

export function clearAllBindings(port: string): MappingProfile {
  const current = readMappingProfile(port);
  const saved = { ...current, bindings: [] };
  save(saved);
  return saved;
}

export function bindingLabel(binding: Pick<MidiBinding, 'type' | 'channel' | 'number' | 'shift'>): string {
  const base = `${binding.type === 'cc' ? 'CC' : 'Note'} ${binding.number} · ch ${binding.channel + 1}`;
  return binding.shift ? `Shift + ${base}` : base;
}

export function setLightBinding(port: string, target: string, message: LightLearnMessage, continuous = false): MappingProfile {
  const current = readMappingProfile(port);
  const binding = learnLightBinding(message, continuous);
  const lights = { ...current.lights, [target]: binding };
  const saved = { ...current, lights };
  save(saved);
  // Keep legacy lightProfiles storage in sync so older builds can read it.
  try {
    const profile = profileForPort(port);
    const all = readCustomProfiles();
    const key = customProfileKey(profile, port);
    all[key] = { name: saved.name, bindings: lights };
    writeCustomProfiles(all);
  } catch {
    /* storage unavailable */
  }
  return saved;
}

export function clearLightBinding(port: string, target: string): MappingProfile {
  const current = readMappingProfile(port);
  const lights = { ...current.lights };
  delete lights[target];
  const saved = { ...current, lights };
  save(saved);
  try {
    const profile = profileForPort(port);
    const all = readCustomProfiles();
    const key = customProfileKey(profile, port);
    if (all[key]) {
      all[key] = { name: saved.name, bindings: lights };
      writeCustomProfiles(all);
    }
  } catch {
    /* storage unavailable */
  }
  return saved;
}

export function clearAllLights(port: string): MappingProfile {
  const current = readMappingProfile(port);
  const saved = { ...current, lights: {} };
  save(saved);
  return saved;
}

export function renameMappingProfile(port: string, name: string): MappingProfile {
  const current = readMappingProfile(port);
  const saved = { ...current, name: name.trim() || `${profileForPort(port).name} mapping` };
  save(saved);
  return saved;
}

export function exportMappingProfile(port: string): string {
  const current = readMappingProfile(port);
  const payload: ExportedMapping = {
    format: MAPPING_FORMAT,
    version: MAPPING_VERSION,
    name: current.name,
    baseProfileId: current.baseProfileId,
    portHint: current.portHint,
    bindings: current.bindings,
    lights: current.lights,
    ...(current.calibration ? { calibration: normalizeCalibration(current.calibration) } : {}),
  };
  return JSON.stringify(payload, null, 2);
}

/** Read the saved controller calibration, with safe defaults when none is saved. */
export function readCalibration(port: string): ControllerCalibration {
  return normalizeCalibration(readMappingProfile(port).calibration);
}

/** Save and clamp controller calibration on this controller's mapping profile. */
export function saveCalibration(port: string, calibration: unknown): ControllerCalibration {
  const current = readMappingProfile(port);
  const normalized = normalizeCalibration(calibration);
  const saved = { ...current, calibration: normalized };
  save(saved);
  return normalized;
}

export type ImportResult = { ok: true; profile: MappingProfile; warnings: string[] } | { ok: false; error: string };

/** Import a mapping JSON file. Saves it for the active port/model and returns it. */
export function importMappingProfile(port: string, json: string): ImportResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'That file does not contain a mapping profile.' };
  const data = raw as Partial<ExportedMapping>;
  if (data.format !== undefined && data.format !== MAPPING_FORMAT) {
    return { ok: false, error: 'That JSON is not a FREQ MIDI mapping profile.' };
  }
  if (!Array.isArray(data.bindings) && !data.lights) {
    return { ok: false, error: 'The mapping file has no input bindings or light bindings.' };
  }
  const profile = profileForPort(port);
  const warnings: string[] = [];
  if (data.baseProfileId && data.baseProfileId !== profile.id) {
    warnings.push(`Map was made for ${data.baseProfileId}; it was loaded for ${profile.name}.`);
  }
  const bindings = sanitizeBindings(data.bindings);
  const lights = sanitizeLights(data.lights);
  const current = readMappingProfile(port);
  const saved: MappingProfile = {
    ...current,
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : current.name,
    baseProfileId: profile.id,
    portHint: port || current.portHint,
    bindings,
    lights,
    ...(data.calibration ? { calibration: normalizeCalibration(data.calibration) } : {}),
    updatedAt: Date.now(),
  };
  save(saved);
  return { ok: true, profile: saved, warnings };
}

/** Test helper: clear all saved mapping storage. */
export function resetMappingStoreForTests() {
  memory = {};
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(PROFILES_KEY);
      localStorage.removeItem(ACTIVE_KEY);
      localStorage.removeItem(LAST_PORT_KEY);
      localStorage.removeItem(LAST_PROFILE_KEY);
      localStorage.removeItem(LEGACY_BINDINGS_KEY);
      localStorage.removeItem('freq.midi.lightProfiles');
    }
  } catch {
    /* ignore */
  }
}
