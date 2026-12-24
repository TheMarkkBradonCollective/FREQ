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
  relayRetryMs,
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

/** Chunked relay upload: small complete POSTs. Cloudflare buffers one long streaming POST. */
type RelayUploader = { write(chunk: Buffer): void; close(): void };

const RELAY_CHUNK_BYTES = 8192;
const RELAY_FLUSH_MS = 250;
const MAX_RELAY_QUEUE_BYTES = 512 * 1024;
const MAX_RELAY_RECONNECT_QUEUE_BYTES = 2 * 1024 * 1024;

function relayEndpoint(url: string, action: 'start' | 'chunk' | 'end'): string {
  const target = new URL(url);
  target.pathname = target.pathname.replace(/\/ingest\/?$/, `/ingest/${action}`);
  return target.toString();
}

function relayPost(url: string, token: string, body: Buffer | null): Promise<{ status: number; text: string }> {
  return new Promise((resolve) => {
    try {
      const target = new URL(url);
      const client = target.protocol === 'http:' ? http : https;
      const req = client.request(
        target,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'audio/mpeg',
            'Content-Length': body ? body.length : 0,
          },
        },
        (res) => {
          let text = '';
          res.setEncoding('utf8');
          res.on('data', (part: string) => {
            if (text.length < 400) text += part;
          });
          res.on('end', () => resolve({ status: res.statusCode || 0, text }));
          res.on('error', () => resolve({ status: res.statusCode || 0, text }));
        },
      );
      req.on('error', (err) => resolve({ status: 0, text: err.message }));
      req.end(body ?? undefined);
    } catch (err) {
      resolve({ status: 0, text: err instanceof Error ? err.message : String(err) });
    }
  });
}

function startRelay(url: string, token: string): RelayUploader | null {
  try {
    const startUrl = relayEndpoint(url, 'start');
    const chunkUrl = relayEndpoint(url, 'chunk');
    const endUrl = relayEndpoint(url, 'end');
    let ingestToken = '';
    let ready = false;
    let closed = false;
    let ended = false;
    let pumping = false;
    let timer: NodeJS.Timeout | null = null;
    let retryTimer: NodeJS.Timeout | null = null;
    let reconnectAttempt = 0;
    let pending: Buffer[] = [];
    let pendingBytes = 0;

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };
    const clearRetry = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };
    const trimPending = () => {
      const cap = ready ? MAX_RELAY_QUEUE_BYTES : MAX_RELAY_RECONNECT_QUEUE_BYTES;
      while (pendingBytes > cap && pending.length > 1) {
        const dropped = pending.shift();
        if (dropped) pendingBytes -= dropped.length;
      }
    };

    const scheduleReconnect = (reason: string) => {
      if (closed || retryTimer) return;
      ready = false;
      ingestToken = '';
      clearTimer();
      // First start failures and dropped shows both mark the relay down; the encoder stays alive.
      applyStatus({ type: 'relay-lost' });
      const wait = relayRetryMs(reconnectAttempt);
      reconnectAttempt += 1;
      console.error(`[stream] Relay unavailable (${reason}); retrying in ${wait} ms. Local playback continues.`);
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!closed) void connect();
      }, wait);
    };

    const connect = async (): Promise<void> => {
      if (closed) return;
      const res = await relayPost(startUrl, token, null);
      if (closed) return;
      if (res.status < 200 || res.status >= 300) {
        scheduleReconnect(`start HTTP ${res.status}`);
        return;
      }
      let nextToken = '';
      try {
        nextToken = (JSON.parse(res.text) as { ingestToken?: string }).ingestToken || '';
      } catch {
        nextToken = '';
      }
      if (!nextToken) {
        scheduleReconnect('start returned no ingest token');
        return;
      }
      ingestToken = nextToken;
      ready = true;
      reconnectAttempt = 0;
      applyStatus({ type: 'relay-restored' });
      pump();
    };

    const pump = () => {
      if (pumping) return;
      pumping = true;
      void (async () => {
        try {
          while (ready && (!closed || !ended)) {
            if (pending.length) {
              const body = Buffer.concat(pending);
              pending = [];
              pendingBytes = 0;
              const res = await relayPost(chunkUrl, ingestToken, body);
              if (res.status < 200 || res.status >= 300) {
                console.error('[stream] Relay chunk failed: HTTP', res.status, res.text.trim());
                // Put the unsent audio back so it goes out when the relay returns.
                if (!closed) {
                  pending.unshift(body);
                  pendingBytes += body.length;
                  trimPending();
                }
                scheduleReconnect(`chunk HTTP ${res.status}`);
                return;
              }
              continue;
            }
            if (closed && !ended && ingestToken) {
              ended = true;
              const res = await relayPost(endUrl, ingestToken, null);
              if (res.status < 200 || res.status >= 300) {
                console.error('[stream] Relay end failed: HTTP', res.status, res.text.trim());
              }
            }
            return;
          }
        } finally {
          pumping = false;
          if (!closed && ready && pending.length) pump();
        }
      })();
    };

    // Initial relay start also retries, so a short network drop at Go Live never ends the show.
    void connect();

    return {
      write(chunk: Buffer) {
        if (closed || !chunk.length) return;
        pending.push(chunk);
        pendingBytes += chunk.length;
        trimPending();
        if (ready && pendingBytes >= RELAY_CHUNK_BYTES) {
          clearTimer();
          pump();
        } else if (ready && !timer) {
          timer = setTimeout(() => {
            timer = null;
            if (ready) pump();
          }, RELAY_FLUSH_MS);
        }
      },
      close() {
        if (closed) return;
        closed = true;
        clearTimer();
        clearRetry();
        if (ready) pump();
      },
    };
  } catch (err) {
    console.error('[stream] Relay URL is not valid:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

function closeRelay() {
  const current = relay;
  relay = null;
  if (!current) return;
  current.close();
}

function markLiveIfStarting() {
  if (status.state === 'starting' && proc) applyStatus({ type: 'audio' });
}

export function startStream(ffmpegPath: string, config: StreamConfig): void {
  if (proc || status.state === 'starting' || status.state === 'live' || status.state === 'reconnecting') {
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
  setStatus({ state: 'starting' });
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
    relay = startRelay(config.relayUrl, config.relayToken);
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
        relay.write(chunk);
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
  clearPcmQueue();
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
