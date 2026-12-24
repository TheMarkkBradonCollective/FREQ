/**
 * Wire protocol shared by the Electron main process (which spawns the helper)
 * and the renderer routing model. Pure TypeScript so it is safe to unit test.
 */
import type { WasapiMode } from './nativeAudioTypes.ts';

export type NativeAudioDeviceInfo = {
  id: string;
  name: string;
  /** Channels Windows reports for the shared-mode mix format. */
  channels: number;
  /** Channels the device accepts in WASAPI exclusive mode (4 when it accepts 4ch). */
  exclusiveChannels?: number;
  rate?: number;
  isDefault?: boolean;
};

export type NativeAudioBackend = {
  /** True when the helper binary is present in this build. */
  available: boolean;
  reason?: string;
  devices: NativeAudioDeviceInfo[];
};

export type NativeAudioStatusInfo = {
  running: boolean;
  starting: boolean;
  ready: boolean;
  requestedMode: WasapiMode | string;
  mode: string;
  deviceId: string;
  deviceName: string;
  channels: number;
  bufferFrames: number;
  note: string;
  error: string;
};

export type NativeAudioRequest = {
  deviceId: string;
  deviceName: string;
  masterChannels: [number, number];
  cueChannels: [number, number];
  mode: WasapiMode;
  bufferSize: number;
  sampleRate: number;
};

export type NativeHelperLine =
  | { type: 'device'; id: string; name: string; channels: number; exclusiveChannels?: number; rate?: number; isDefault?: boolean }
  | { type: 'ready'; deviceId?: string; deviceName?: string; mode?: string; requestedMode?: string; channels?: number; bufferFrames?: number; note?: string }
  | { type: 'error'; message?: string; code?: string }
  | { type: 'version'; version?: string; backend?: string }
  | { type: 'list'; ok?: boolean; count?: number };

/** Parse one JSON line printed by freq-wasapi.exe. Bad lines return null. */
export function parseNativeHelperLine(line: string): NativeHelperLine | null {
  const text = (line || '').trim();
  if (!text || text[0] !== '{') return null;
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    const type = String(raw.type || '');
    if (type === 'device') {
      const channels = Number(raw.channels);
      if (!raw.id || !raw.name || !Number.isFinite(channels)) return null;
      const exclusive = Number(raw.exclusiveChannels);
      const rate = Number(raw.rate);
      return {
        type: 'device',
        id: String(raw.id),
        name: String(raw.name),
        channels,
        ...(Number.isFinite(exclusive) ? { exclusiveChannels: exclusive } : {}),
        ...(Number.isFinite(rate) ? { rate } : {}),
        ...(raw.isDefault === true ? { isDefault: true } : {}),
      };
    }
    if (type === 'ready') {
      return {
        type: 'ready',
        ...(raw.deviceId ? { deviceId: String(raw.deviceId) } : {}),
        ...(raw.deviceName ? { deviceName: String(raw.deviceName) } : {}),
        ...(raw.mode ? { mode: String(raw.mode) } : {}),
        ...(raw.requestedMode ? { requestedMode: String(raw.requestedMode) } : {}),
        ...(Number.isFinite(Number(raw.channels)) ? { channels: Number(raw.channels) } : {}),
        ...(Number.isFinite(Number(raw.bufferFrames)) ? { bufferFrames: Number(raw.bufferFrames) } : {}),
        ...(raw.note ? { note: String(raw.note) } : {}),
      };
    }
    if (type === 'error') {
      return {
        type: 'error',
        ...(raw.message ? { message: String(raw.message) } : {}),
        ...(raw.code ? { code: String(raw.code) } : {}),
      };
    }
    if (type === 'version') {
      return { type: 'version', ...(raw.version ? { version: String(raw.version) } : {}), ...(raw.backend ? { backend: String(raw.backend) } : {}) };
    }
    if (type === 'list') {
      return { type: 'list', ...(typeof raw.ok === 'boolean' ? { ok: raw.ok } : {}), ...(Number.isFinite(Number(raw.count)) ? { count: Number(raw.count) } : {}) };
    }
    return null;
  } catch {
    return null;
  }
}

/** Parse the full output of `freq-wasapi.exe --list`. */
export function parseNativeListOutput(stdout: string): { devices: NativeAudioDeviceInfo[]; error: string } {
  const devices: NativeAudioDeviceInfo[] = [];
  let error = '';
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const parsed = parseNativeHelperLine(line);
    if (!parsed) continue;
    if (parsed.type === 'device') {
      devices.push({
        id: parsed.id,
        name: parsed.name,
        channels: parsed.channels,
        ...(parsed.exclusiveChannels != null ? { exclusiveChannels: parsed.exclusiveChannels } : {}),
        ...(parsed.rate != null ? { rate: parsed.rate } : {}),
        ...(parsed.isDefault ? { isDefault: true } : {}),
      });
    } else if (parsed.type === 'error') {
      error = parsed.message || 'Native WASAPI helper could not list audio devices.';
    }
  }
  return { devices, error };
}

export function emptyNativeStatus(): NativeAudioStatusInfo {
  return {
    running: false,
    starting: false,
    ready: false,
    requestedMode: 'shared',
    mode: '',
    deviceId: '',
    deviceName: '',
    channels: 0,
    bufferFrames: 0,
    note: '',
    error: '',
  };
}
