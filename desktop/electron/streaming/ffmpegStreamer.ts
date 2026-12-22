import { spawn, ChildProcessWithoutNullFields } from 'child_process';
import { resolveBinaryPath } from '../binaries';
import type { StreamConfig, StreamStatus } from '../controllers/types';
import { resetLiveShow } from '../live/session';
import { pushLanAudio, setLanAudioLive } from '../sharing/lanAudio';

let proc: ChildProcessWithoutNullFields | null = null;
let studioStdin: NodeJS.WritableStream | null = null;
let status: StreamStatus = { state: 'idle' };
let statusListeners: Array<(s: StreamStatus) => void> = [];

function setStatus(next: StreamStatus) {
  status = next;
  statusListeners.forEach((fn) => fn(status));
}

export function writeStudioPcm(chunk: Buffer) {
  if (!studioStdin || !chunk.length) return;
  if (!studioStdin.write(chunk)) {
    studioStdin.once('drain', () => undefined);
  }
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

function buildIcecastUrl(config: StreamConfig): string {
  const user = encodeURIComponent(config.username || 'source');
  const pass = encodeURIComponent(config.password);
  const host = config.icecastHost.replace(/^https?:\/\//, '');
  const mount = config.mount.startsWith('/') ? config.mount : `/${config.mount}`;
  return `icecast://${user}:${pass}@${host}:${config.icecastPort}${mount}`;
}

export function startStream(ffmpegPath: string, config: StreamConfig): void {
  if (proc) {
    throw new Error('Stream already running');
  }

  if (process.platform !== 'win32' && config.source !== 'studio') {
    setStatus({
      state: 'error',
      error: 'Controller capture requires Windows. Studio mix can still be tested here.',
    });
    return;
  }

  const encode = [
    '-ac',
    '2',
    '-ar',
    String(config.sampleRate),
    '-c:a',
    'libmp3lame',
    '-b:a',
    `${config.bitrateKbps}k`,
  ];

  const args =
    config.source === 'studio'
      ? [
          '-hide_banner',
          '-loglevel',
          'warning',
          '-f',
          's16le',
          '-ar',
          String(config.sampleRate),
          '-ac',
          '2',
          '-i',
          'pipe:0',
          ...encode,
          '-f',
          'mp3',
          'pipe:1',
        ]
      : [
          '-hide_banner',
          '-loglevel',
          'warning',
          '-f',
          'dshow',
          '-audio_buffer_size',
          '50',
          '-i',
          `audio=${config.audioDeviceName}`,
          ...encode,
          '-f',
          'mp3',
          'pipe:1',
        ];

  if (config.password && process.platform === 'win32') {
    args.push(...encode, '-content_type', 'audio/mpeg', '-f', 'mp3', buildIcecastUrl(config));
  }

  setStatus({ state: 'starting' });
  setLanAudioLive(true);

  const resolvedFfmpeg = resolveBinaryPath(ffmpegPath);
  console.log('[stream] FFmpeg path:', resolvedFfmpeg);
  let lastStderr = '';
  try {
    proc = spawn(resolvedFfmpeg, args, {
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

  if (config.source === 'studio' && proc.stdin) {
    studioStdin = proc.stdin;
  }

  proc.stdout?.on('data', (chunk: Buffer) => {
    pushLanAudio(chunk);
  });

  proc.stderr.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim();
    if (!line) return;
    lastStderr = line;
    console.error('[stream] FFmpeg stderr:', line);
    if (line.toLowerCase().includes('error') || line.toLowerCase().includes('failed')) {
      setStatus({ state: 'error', error: `Go Live failed: FFmpeg reported an error. ${line}`, ffmpegLine: line });
      return;
    }
    if (status.state === 'starting') {
      setStatus({ state: 'live', startedAt: Date.now(), ffmpegLine: line });
    } else if (status.state === 'live') {
      setStatus({ ...status, ffmpegLine: line });
    }
  });

  proc.on('error', (err) => {
    console.error('[stream] FFmpeg spawn error:', err.message, 'path:', resolvedFfmpeg);
    setLanAudioLive(false);
    studioStdin = null;
    setStatus({
      state: 'error',
      error: `Go Live failed: FFmpeg could not start (${err.message}). Path: ${resolvedFfmpeg}`,
    });
    proc = null;
  });

  proc.on('close', (code) => {
    setLanAudioLive(false);
    studioStdin = null;
    proc = null;
    if (status.state !== 'error') {
      if (code === 0) {
        setStatus({ state: 'idle' });
      } else {
        const reason = lastStderr ? ` ${lastStderr}` : '';
        setStatus({ state: 'error', error: `Go Live failed: FFmpeg exited with code ${code}.${reason}` });
      }
    }
  });

  setTimeout(() => {
    if (status.state === 'starting' && proc) {
      setStatus({ state: 'live', startedAt: Date.now() });
    }
  }, 2500);
}

export function stopStream(): void {
  setLanAudioLive(false);
  resetLiveShow();
  studioStdin = null;
  if (!proc) {
    setStatus({ state: 'idle' });
    return;
  }
  setStatus({ state: 'stopping' });
  proc.kill('SIGTERM');
  proc = null;
  setStatus({ state: 'idle' });
}
