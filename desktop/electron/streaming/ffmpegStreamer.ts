import { spawn, type ChildProcess } from 'child_process';
import http from 'http';
import https from 'https';
import { resolveBinaryPath } from '../binaries';
import type { StreamConfig, StreamStatus } from '../controllers/types';
import { resetLiveShow } from '../live/session';
import { pushLanAudio, setLanAudioLive } from '../sharing/lanAudio';
import {
  buildStreamArgs,
  nextStreamStatus,
  pushStderrLine,
  streamExitError,
  type StreamStatusEvent,
} from './streamPlan';

let proc: ChildProcess | null = null;
let status: StreamStatus = { state: 'idle' };
let statusListeners: Array<(s: StreamStatus) => void> = [];

/** PCM waiting for FFmpeg stdin, capped so a slow encoder cannot eat memory. */
const pcmQueue: Buffer[] = [];
let pcmQueuedBytes = 0;
let pcmWriting = false;
let droppedBytes = 0;
let stderrLines: string[] = [];
let intentionalStop = false;
let liveTimer: NodeJS.Timeout | null = null;
let relay: RelayUploader | null = null;
const MAX_PCM_QUEUE_BYTES = 4 * 1024 * 1024;

function setStatus(next: StreamStatus) {
  status = next;
  statusListeners.forEach((fn) => fn(status));
}

function applyStatus(event: StreamStatusEvent) {
  const next = nextStreamStatus(status, event);
  if (next !== status) setStatus(next);
}

export function getStreamStatus(): StreamStatus {
  return status;
}

export function onStreamStatus(listener: (s: StreamStatus) => void): () => void {
  statusListeners.push(listener);
  return () => {
    statusListeners = statusListeners.filter((l) => l !== listener);
  };
}

/** Push PCM from the renderer. Writes respect stdin backpressure. */
export function writeStudioPcm(chunk: Buffer) {
  const stdin = proc?.stdin;
  if (!stdin || !stdin.writable || !chunk.length) return;
  pcmQueue.push(chunk);
  pcmQueuedBytes += chunk.length;
  while (pcmQueuedBytes > MAX_PCM_QUEUE_BYTES && pcmQueue.length > 1) {
    const dropped = pcmQueue.shift();
    if (dropped) {
      pcmQueuedBytes -= dropped.length;
      droppedBytes += dropped.length;
    }
  }
  pumpStdin();
}

function pumpStdin() {
  if (pcmWriting) return;
  const stdin = proc?.stdin;
  if (!stdin || !stdin.writable) {
    pcmQueue.length = 0;
    pcmQueuedBytes = 0;
    return;
  }
  while (pcmQueue.length) {
    const chunk = pcmQueue.shift()!;
    pcmQueuedBytes -= chunk.length;
    pcmWriting = true;
    const ok = stdin.write(chunk, (err) => {
      if (err) console.error('[stream] FFmpeg stdin write failed:', err.message);
    });
    if (!ok) {
      stdin.once('drain', () => {
        pcmWriting = false;
        pumpStdin();
      });
      return;
    }
    pcmWriting = false;
  }
}

function clearPcmQueue() {
  pcmQueue.length = 0;
  pcmQueuedBytes = 0;
  pcmWriting = false;
}

function startRelay(url: string, token: string) {
  try {
    const target = new URL(url);
    const client = target.protocol === 'http:' ? http : https;
    const req = client.request(target, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'audio/mpeg',
        'Transfer-Encoding': 'chunked',
      },
    });
    req.on('response', (res) => {
      if (res.statusCode && res.statusCode >= 400) {
        console.error('[stream] Relay rejected the stream: HTTP', res.statusCode);
      }
      res.resume();
    });
    req.on('error', (err) => {
      console.error('[stream] Relay upload failed:', err.message);
      if (relay?.req === req) relay = null;
    });
    req.write('');
    return req;
  } catch (err) {
    console.error('[stream] Relay URL is not valid:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

type RelayUploader = { req: http.ClientRequest };

function closeRelay() {
  const current = relay;
  relay = null;
  if (!current) return;
  try {
    current.req.end();
  } catch {
    /* already closed */
  }
}

function markLiveIfStarting() {
  if (status.state === 'starting' && proc) applyStatus({ type: 'audio' });
}

export function startStream(ffmpegPath: string, config: StreamConfig): void {
  if (proc || status.state === 'starting' || status.state === 'live') {
    throw new Error('Stream is already starting or live.');
  }

  if (process.platform !== 'win32' && config.source !== 'studio') {
    setStatus({
      state: 'error',
      error: 'Controller capture requires Windows. Studio mix can still be tested here.',
    });
    return;
  }

  const args = buildStreamArgs(config);
  stderrLines = [];
  droppedBytes = 0;
  intentionalStop = false;
  clearPcmQueue();
  applyStatus({ type: 'starting' });
  setLanAudioLive(true);

  const resolvedFfmpeg = resolveBinaryPath(ffmpegPath);
  console.log('[stream] FFmpeg path:', resolvedFfmpeg);
  let child: ChildProcess;
  try {
    child = spawn(resolvedFfmpeg, args, {
      windowsHide: true,
      stdio: [config.source === 'studio' ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[stream] FFmpeg could not start:', detail, 'path:', resolvedFfmpeg);
    setLanAudioLive(false);
    setStatus({
      state: 'error',
      error: `Go Live failed: FFmpeg could not start (${detail}). Path: ${resolvedFfmpeg}`,
    });
    return;
  }
  proc = child;

  // Both Studio mix and controller/sound-card capture write MP3 to stdout, so both go to the public relay.
  if (config.relayUrl && config.relayToken) {
    const req = startRelay(config.relayUrl, config.relayToken);
    relay = req ? { req } : null;
  }

  if (child.stdin) {
    child.stdin.on('error', (err) => {
      console.error('[stream] FFmpeg stdin error:', err.message);
    });
  }

  child.stdout?.on('data', (chunk: Buffer) => {
    markLiveIfStarting();
    pushLanAudio(chunk);
    if (relay) {
      try {
        relay.req.write(chunk);
      } catch (err) {
        console.error('[stream] Relay write failed:', err instanceof Error ? err.message : String(err));
        closeRelay();
      }
    }
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    const raw = chunk.toString();
    stderrLines = pushStderrLine(stderrLines, raw);
    console.error('[stream] FFmpeg stderr:', raw.trim());
    const last = raw.trim().split(/\r?\n/).filter(Boolean).pop() || '';
    if (last) applyStatus({ type: 'stderr', line: last });
  });

  child.on('error', (err) => {
    console.error('[stream] FFmpeg spawn error:', err.message, 'path:', resolvedFfmpeg);
    if (proc !== child) return;
    cleanupRun();
    setStatus({
      state: 'error',
      error: `Go Live failed: FFmpeg could not start (${err.message}). Path: ${resolvedFfmpeg}`,
    });
  });

  child.on('close', (code, signal) => {
    if (proc !== child) return;
    const stopped = intentionalStop;
    const lines = stderrLines.slice();
    cleanupRun();
    if (stopped) {
      applyStatus({ type: 'exit', code, signal, stderr: lines, intentional: true });
      return;
    }
    console.error('[stream] FFmpeg closed unexpectedly:', code, signal, lines.join(' | '));
    const error = streamExitError(code, signal, lines);
    setStatus({ state: 'error', error, ffmpegLine: lines[lines.length - 1] });
  });

  liveTimer = setTimeout(() => {
    if (proc === child) applyStatus({ type: 'live-timeout' });
  }, 2500);
}

function cleanupRun() {
  if (liveTimer) {
    clearTimeout(liveTimer);
    liveTimer = null;
  }
  setLanAudioLive(false);
  closeRelay();
  clearPcmQueue();
  proc = null;
  if (droppedBytes > 0) {
    console.error('[stream] Dropped slow PCM bytes:', droppedBytes);
    droppedBytes = 0;
  }
}

export function stopStream(): void {
  resetLiveShow();
  intentionalStop = true;
  const child = proc;
  if (!child) {
    setStatus({ state: 'idle' });
    return;
  }
  applyStatus({ type: 'stopping' });
  closeRelay();
  try {
    child.stdin?.end();
  } catch {
    /* stdin already closed */
  }
  try {
    child.kill();
  } catch {
    /* already gone */
  }
  // The close event sets idle. Keep proc until then so the close is seen as a stop.
}
