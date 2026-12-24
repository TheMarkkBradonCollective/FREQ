import type { StreamConfig, StreamStatus } from '../controllers/types';

/**
 * Pure FFmpeg stream rules. No Electron or Node imports, so the plan and the
 * status changes can be tested with `node --test`.
 */

export function normalizeCaptureRate(rate: unknown): number {
  const value = Number(rate);
  if (!Number.isFinite(value) || value < 8000 || value > 192000) return 48000;
  return Math.round(value);
}

export function normalizeOutputRate(rate: unknown): number {
  const value = Number(rate);
  return value === 48000 ? 48000 : 44100;
}

export function normalizeBitrate(kbps: unknown): number {
  const value = Number(kbps);
  if (!Number.isFinite(value) || value < 48) return 128;
  return Math.min(320, Math.round(value));
}

/** FFmpeg argument list. Input format always matches the capture format. */
export function buildStreamArgs(config: StreamConfig): string[] {
  const captureRate = normalizeCaptureRate(config.captureRate ?? config.sampleRate);
  const outRate = normalizeOutputRate(config.sampleRate);
  const bitrate = normalizeBitrate(config.bitrateKbps);
  const encode = [
    '-c:a',
    'libmp3lame',
    '-b:a',
    `${bitrate}k`,
    '-ar',
    String(outRate),
    '-ac',
    '2',
    // Audio needs one encoder thread. Extra threads only waste CPU on a show PC.
    '-threads',
    '1',
  ];
  const base = ['-hide_banner', '-loglevel', 'warning', '-probesize', '32', '-analyzeduration', '0'];
  const input =
    config.source === 'studio'
      ? ['-f', 's16le', '-ar', String(captureRate), '-ac', '2', '-i', 'pipe:0']
      : ['-f', 'dshow', '-audio_buffer_size', '50', '-i', `audio=${config.audioDeviceName}`];
  if (config.password && config.icecastHost) {
    const user = encodeURIComponent(config.username || 'source');
    const pass = encodeURIComponent(config.password);
    const host = config.icecastHost.replace(/^https?:\/\//, '');
    const mount = config.mount.startsWith('/') ? config.mount : `/${config.mount}`;
    const url = `icecast://${user}:${pass}@${host}:${config.icecastPort}${mount}`;
    return [...base, ...input, ...encode, '-content_type', 'audio/mpeg', '-f', 'mp3', url];
  }
  return [...base, ...input, ...encode, '-f', 'mp3', 'pipe:1'];
}

export type StreamStatusEvent =
  | { type: 'starting' }
  | { type: 'audio' }
  | { type: 'stderr'; line: string }
  | { type: 'live-timeout' }
  | { type: 'relay-lost' }
  | { type: 'relay-restored' }
  | { type: 'stopping' }
  | { type: 'exit'; code: number | null; signal: string | null; stderr: string[]; intentional: boolean };

/** Backoff between relay reconnect attempts. Kept short so the show resumes fast. */
export function relayRetryMs(attempt: number): number {
  const safe = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  return Math.min(8000, 1000 * 2 ** Math.min(3, safe));
}

/** Keep the last few real FFmpeg stderr lines for error messages. */
export function pushStderrLine(lines: string[], raw: string, limit = 8): string[] {
  const next = [...lines];
  for (const part of raw.split(/\r?\n/)) {
    const line = part.trim();
    if (!line) continue;
    next.push(line);
  }
  return next.slice(-Math.max(1, limit));
}

/** Readable error text. Shows real stderr lines instead of just "code null". */
export function streamExitError(code: number | null, signal: string | null, stderr: string[]): string {
  const tail = stderr.slice(-5).join(' | ');
  const short = stderr.length ? stderr[stderr.length - 1] : '';
  const head = code === null
    ? `FFmpeg stopped${signal ? ` (${signal})` : ''}.`
    : `FFmpeg exited with code ${code}.`;
  if (tail) return `Go Live failed: ${head} FFmpeg said: ${tail}`;
  if (short) return `Go Live failed: ${head} FFmpeg said: ${short}`;
  return `Go Live failed: ${head}`;
}

/** Status changes. A stream that stops on purpose goes back to idle, never to error. */
export function nextStreamStatus(current: StreamStatus, event: StreamStatusEvent): StreamStatus {
  switch (event.type) {
    case 'starting':
      return { state: 'starting' };
    case 'audio':
      if (current.state === 'starting') {
        if (current.relayDown) return { ...current, state: 'reconnecting', startedAt: Date.now() };
        return { state: 'live', startedAt: Date.now(), ffmpegLine: current.ffmpegLine };
      }
      return current;
    case 'stderr': {
      if (!event.line) return current;
      if (current.state === 'starting' || current.state === 'live') {
        return { ...current, ffmpegLine: event.line };
      }
      return current;
    }
    case 'live-timeout':
      if (current.state === 'starting') {
        if (current.relayDown) return { ...current, state: 'reconnecting', startedAt: Date.now() };
        return { state: 'live', startedAt: Date.now(), ffmpegLine: current.ffmpegLine };
      }
      return current;
    case 'relay-lost':
      if (current.state === 'live') return { ...current, state: 'reconnecting', relayDown: true };
      if (current.state === 'starting' && !current.relayDown) return { ...current, relayDown: true };
      return current;
    case 'relay-restored':
      if (current.state === 'reconnecting') {
        return { ...current, state: 'live', startedAt: current.startedAt ?? Date.now(), relayDown: false };
      }
      if (current.relayDown) return { ...current, relayDown: false };
      return current;
    case 'stopping':
      return { state: 'stopping', relayDown: false };
    case 'exit':
      if (event.intentional) return { state: 'idle' };
      if (current.state === 'error') return current;
      if (event.code === 0 && event.stderr.length === 0) return { state: 'idle' };
      // A dropped relay never exits FFmpeg; only a real encoder exit lands here.
      return { state: 'error', error: streamExitError(event.code, event.signal, event.stderr) };
    default:
      return current;
  }
}
