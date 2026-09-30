import { spawn, ChildProcessWithoutNullFields } from 'child_process';
import type { StreamConfig, StreamStatus } from '../controllers/types';
import { pushLanAudio, setLanAudioLive } from '../sharing/lanAudio';

let proc: ChildProcessWithoutNullFields | null = null;
let status: StreamStatus = { state: 'idle' };
let statusListeners: Array<(s: StreamStatus) => void> = [];

function setStatus(next: StreamStatus) {
  status = next;
  statusListeners.forEach((fn) => fn(status));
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

  if (process.platform !== 'win32') {
    setStatus({
      state: 'error',
      error: 'Live capture requires Windows (DirectShow). Build the .exe and run on your PC with the DDJ-RB connected.',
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

  const args = [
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

  if (config.password) {
    args.push(...encode, '-content_type', 'audio/mpeg', '-f', 'mp3', buildIcecastUrl(config));
  }

  setStatus({ state: 'starting' });
  setLanAudioLive(true);

  proc = spawn(ffmpegPath, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });

  proc.stdout?.on('data', (chunk: Buffer) => {
    pushLanAudio(chunk);
  });

  proc.stderr.on('data', (chunk: Buffer) => {
    const line = chunk.toString().trim();
    if (!line) return;
    if (line.toLowerCase().includes('error') || line.toLowerCase().includes('failed')) {
      setStatus({ state: 'error', error: line, ffmpegLine: line });
      return;
    }
    if (status.state === 'starting') {
      setStatus({ state: 'live', startedAt: Date.now(), ffmpegLine: line });
    } else if (status.state === 'live') {
      setStatus({ ...status, ffmpegLine: line });
    }
  });

  proc.on('error', (err) => {
    setLanAudioLive(false);
    setStatus({ state: 'error', error: err.message });
    proc = null;
  });

  proc.on('close', (code) => {
    setLanAudioLive(false);
    proc = null;
    if (status.state !== 'error') {
      setStatus({
        state: code === 0 ? 'idle' : 'error',
        error: code === 0 ? undefined : `FFmpeg exited with code ${code}`,
      });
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
  if (!proc) {
    setStatus({ state: 'idle' });
    return;
  }
  setStatus({ state: 'stopping' });
  proc.kill('SIGTERM');
  proc = null;
  setStatus({ state: 'idle' });
}
