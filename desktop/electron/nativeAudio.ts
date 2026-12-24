/**
 * Electron main-process bridge to the native WASAPI helper (freq-wasapi.exe).
 *
 * The helper owns the multi-channel render endpoint (master on channels 1/2,
 * cue on channels 3/4). This module lists devices, starts/stops the helper and
 * pipes four-channel float PCM from the renderer to the helper stdin.
 *
 * The helper is a separate process, so a missing helper, unsupported device or
 * driver refusal can never crash Studio; callers get a plain error and keep the
 * existing stereo Web Audio path.
 */
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';
import { app } from 'electron';
import {
  emptyNativeStatus,
  parseNativeHelperLine,
  parseNativeListOutput,
  type NativeAudioBackend,
  type NativeAudioDeviceInfo,
  type NativeAudioRequest,
  type NativeAudioStatusInfo,
} from '../../shared/nativeAudioProtocol.ts';

const LIST_TTL_MS = 10_000;

let listCache: { at: number; backend: NativeAudioBackend } | null = null;
let listPending: Promise<NativeAudioBackend> | null = null;
let active: ChildProcessWithoutNullStreams | null = null;
let startToken = 0;
let pendingReject: ((error: Error) => void) | null = null;
let status: NativeAudioStatusInfo = emptyNativeStatus();
const statusListeners = new Set<(next: NativeAudioStatusInfo) => void>();

function helperPath(): string {
  const exe = process.platform === 'win32' ? 'freq-wasapi.exe' : 'freq-wasapi';
  if (app.isPackaged) return path.join(process.resourcesPath, 'native', exe);
  return path.join(app.getAppPath(), 'native', 'bin', exe);
}

export function nativeAudioHelperPath(): string {
  return helperPath();
}

export function getNativeAudioStatus(): NativeAudioStatusInfo {
  return { ...status };
}

function emitStatus(patch: Partial<NativeAudioStatusInfo>) {
  status = { ...status, ...patch };
  const snapshot = getNativeAudioStatus();
  for (const listener of statusListeners) {
    try { listener(snapshot); } catch { /* listener removed */ }
  }
}

export function onNativeAudioStatus(listener: (next: NativeAudioStatusInfo) => void): () => void {
  statusListeners.add(listener);
  return () => { statusListeners.delete(listener); };
}

/** List Windows render endpoints with channel counts using the native helper. */
export async function listNativeAudio(force = false): Promise<NativeAudioBackend> {
  const now = Date.now();
  if (!force && listCache && now - listCache.at < LIST_TTL_MS) return listCache.backend;
  if (listPending) return listPending;
  const load = (async (): Promise<NativeAudioBackend> => {
    if (process.platform !== 'win32') {
      return {
        available: false,
        reason: 'Native multi-channel WASAPI output (controller PHONES jack) is only available in the Windows Studio app. Studio keeps the stereo outputs here.',
        devices: [],
      };
    }
    const helper = helperPath();
    if (!existsSync(helper)) {
      return {
        available: false,
        reason: 'The native WASAPI helper (freq-wasapi.exe) is not in this build, so the controller PHONES jack is not available. Studio keeps the stereo outputs.',
        devices: [],
      };
    }
    const result = await new Promise<{ stdout: string; stderr: string; error: string }>((resolve) => {
      execFile(helper, ['--list'], { timeout: 10_000, windowsHide: true, maxBuffer: 1024 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
        resolve({
          stdout: String(stdout || ''),
          stderr: String(stderr || ''),
          error: err ? (err instanceof Error ? err.message : String(err)) : '',
        });
      });
    });
    const parsed = parseNativeListOutput(result.stdout);
    if (parsed.error) {
      return { available: false, reason: parsed.error, devices: parsed.devices };
    }
    if (result.error && !result.stdout.includes('"type":"list"')) {
      const detail = result.stderr.trim().split(/\r?\n/)[0] || result.error.split(/\r?\n/)[0];
      return {
        available: false,
        reason: `The native WASAPI helper could not start: ${detail}. Studio keeps the stereo outputs.`,
        devices: [],
      };
    }
    return { available: true, devices: parsed.devices };
  })();
  listPending = load;
  try {
    const backend = await load;
    listCache = { at: Date.now(), backend };
    return backend;
  } finally {
    if (listPending === load) listPending = null;
  }
}

/** List native devices for tests/IPC without the 10 s cache. */
export async function refreshNativeAudioDevices(): Promise<{ available: boolean; reason?: string; devices: NativeAudioDeviceInfo[] }> {
  listCache = null;
  return listNativeAudio(true);
}

function clampRequest(request: Partial<NativeAudioRequest> | undefined): NativeAudioRequest {
  const pair = (value: unknown, fallback: [number, number]): [number, number] => {
    if (!Array.isArray(value) || value.length < 2) return fallback;
    const a = Number(value[0]);
    const b = Number(value[1]);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || a > 3 || b < 0 || b > 3 || a === b) return fallback;
    return [a, b];
  };
  const mode = request?.mode === 'exclusive' ? 'exclusive' : 'shared';
  const buffer = Number(request?.bufferSize);
  const bufferSize = [256, 512, 1024, 2048].includes(buffer) ? buffer : 512;
  const sampleRate = Number(request?.sampleRate);
  return {
    deviceId: typeof request?.deviceId === 'string' ? request.deviceId : '',
    deviceName: typeof request?.deviceName === 'string' ? request.deviceName : 'Controller sound card',
    masterChannels: pair(request?.masterChannels, [0, 1]),
    cueChannels: pair(request?.cueChannels, [2, 3]),
    mode,
    bufferSize,
    sampleRate: Number.isFinite(sampleRate) && sampleRate >= 8000 ? Math.round(sampleRate) : 48000,
  };
}

/**
 * Start the helper for one controller sound card. Resolves when WASAPI reports
 * the device is running; rejects with a plain message when it cannot open.
 */
export function startNativeAudio(input: Partial<NativeAudioRequest>): Promise<NativeAudioStatusInfo> {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('Native multi-channel WASAPI output is only available in the Windows Studio app.'));
  }
  const helper = helperPath();
  if (!existsSync(helper)) {
    return Promise.reject(new Error('The native WASAPI helper (freq-wasapi.exe) is not in this build. Studio keeps the stereo outputs.'));
  }
  const request = clampRequest(input);
  stopNativeAudio(true);
  const token = ++startToken;
  emitStatus({
    ...emptyNativeStatus(),
    starting: true,
    requestedMode: request.mode,
    deviceId: request.deviceId,
    deviceName: request.deviceName,
  });

  let child: ChildProcessWithoutNullStreams;
  try {
    child = spawn(helper, [
      '--device', request.deviceId,
      '--mode', request.mode,
      '--master', `${request.masterChannels[0]},${request.masterChannels[1]}`,
      '--cue', `${request.cueChannels[0]},${request.cueChannels[1]}`,
      '--buffer', String(request.bufferSize),
      '--rate', String(request.sampleRate),
    ], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (err) {
    const message = `The native WASAPI helper could not start: ${err instanceof Error ? err.message : String(err)}. Studio keeps the stereo outputs.`;
    emitStatus({ ...emptyNativeStatus(), error: message });
    return Promise.reject(new Error(message));
  }
  active = child;

  return new Promise<NativeAudioStatusInfo>((resolve, reject) => {
    let lineBuffer = '';
    let settled = false;
    let lastError = '';

    const clearPending = () => {
      if (pendingReject === stopPending) pendingReject = null;
    };
    const stopPending = (error: Error) => {
      if (!settled) {
        settled = true;
        windowClear();
        reject(error);
      }
    };
    let timeout: NodeJS.Timeout | null = null;
    const windowClear = () => {
      if (timeout) clearTimeout(timeout);
      timeout = null;
    };
    pendingReject = stopPending;
    timeout = setTimeout(() => {
      fail('The native WASAPI helper did not open the controller sound card in time. Studio keeps the stereo outputs.');
    }, 8000);

    const fail = (message: string) => {
      if (settled) return;
      settled = true;
      windowClear();
      clearPending();
      if (active === child) active = null;
      if (token === startToken) emitStatus({ starting: false, running: false, ready: false, error: message });
      try { child.kill(); } catch { /* already gone */ }
      reject(new Error(message));
    };

    const onLine = (line: string) => {
      const parsed = parseNativeHelperLine(line);
      if (!parsed) return;
      if (parsed.type === 'error') {
        lastError = parsed.message || 'The controller sound card could not open four-channel WASAPI output.';
        if (!settled) fail(lastError);
        else if (active === child && token === startToken) emitStatus({ running: false, ready: false, starting: false, error: lastError });
        return;
      }
      if (parsed.type === 'ready' && !settled) {
        settled = true;
        windowClear();
        clearPending();
        emitStatus({
          starting: false,
          running: true,
          ready: true,
          requestedMode: request.mode,
          mode: parsed.mode === 'exclusive' ? 'exclusive' : 'shared',
          deviceId: parsed.deviceId || request.deviceId,
          deviceName: parsed.deviceName || request.deviceName,
          channels: parsed.channels || 4,
          bufferFrames: parsed.bufferFrames || 0,
          note: parsed.note || '',
          error: '',
        });
        resolve(getNativeAudioStatus());
      }
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      lineBuffer += chunk;
      let index = lineBuffer.indexOf('\n');
      while (index >= 0) {
        const line = lineBuffer.slice(0, index);
        lineBuffer = lineBuffer.slice(index + 1);
        onLine(line);
        index = lineBuffer.indexOf('\n');
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      const text = String(chunk || '').trim();
      if (text) console.error('[native-audio]', text);
    });
    child.on('error', (err) => {
      if (!settled) fail(`The native WASAPI helper could not start: ${err.message}. Studio keeps the stereo outputs.`);
    });
    child.on('exit', (code) => {
      if (active === child) active = null;
      if (token !== startToken) return;
      if (!settled) {
        fail(lastError || `The native WASAPI helper closed before opening the controller sound card (exit ${code ?? '?'}). Studio keeps the stereo outputs.`);
        return;
      }
      if (status.running || status.ready) {
        const message = lastError || 'The controller audio output stopped. Studio switched back to the stereo outputs.';
        emitStatus({ running: false, ready: false, starting: false, error: message });
      }
    });
    child.stdin.on('error', () => { /* helper exited */ });
  });
}

/** Stop the helper. Called before switching outputs and when Studio leaves the desk. */
export function stopNativeAudio(silent = false) {
  startToken += 1;
  const reject = pendingReject;
  pendingReject = null;
  if (reject) {
    try { reject(new Error('Native WASAPI helper stopped.')); } catch { /* already settled */ }
  }
  const child = active;
  active = null;
  if (child) {
    try { child.stdin.end(); } catch { /* closed */ }
    try { child.kill(); } catch { /* gone */ }
  }
  if (!silent && (status.running || status.ready || status.starting || status.error)) {
    emitStatus(emptyNativeStatus());
  } else if (silent) {
    status = emptyNativeStatus();
  }
}

/** Forward four-channel float PCM from the renderer to the helper stdin. */
export function pushNativeAudioPcm(chunk: Buffer) {
  const child = active;
  if (!child || !status.ready || !child.stdin.writable) return;
  // Drop frames if the helper falls behind so latency cannot grow without bound.
  if (child.stdin.writableLength > 2 * 1024 * 1024) return;
  try {
    child.stdin.write(chunk);
  } catch {
    /* helper is closing; status event handles fallback */
  }
}
