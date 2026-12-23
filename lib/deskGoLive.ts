/**
 * Browser desk Go Live controller. Starts the FREQ relay ingest with the
 * signed-in host's account, encodes the desk mix to MP3 in a worker, posts
 * small chunks to the relay, and keeps /api/stations accurate with the
 * channel, track and artwork. Stop closes the show cleanly.
 */
import type { DeskAudioEngine } from './deskAudio.ts';
import {
  buildStationPublish,
  channelRelayKey,
  initialLiveState,
  liveConnecting,
  liveListeners,
  liveStarted,
  liveStopped,
  relayStreamUrl,
  type DeskLiveState,
  type GoLiveChannel,
} from '../shared/deskLive.ts';

export type GoLiveResult = { ok: boolean; error?: string };
export type AirTrack = { line: string; artwork: string | null };

export type DeskGoLiveOptions = {
  base: string;
  token: string;
  channel: GoLiveChannel;
  engine: DeskAudioEngine;
  fetchImpl?: typeof fetch;
  onState: (state: DeskLiveState) => void;
};

export class DeskGoLive {
  private state: DeskLiveState = initialLiveState();
  private ingestToken = '';
  private worker: Worker | null = null;
  private stopCapture: (() => void) | null = null;
  private uploads: Uint8Array[] = [];
  private uploading = false;
  private statusTimer = 0;
  private heartbeatTimer = 0;
  private stopping = false;
  private stationPublishedLive = false;
  private flushResolve: (() => void) | null = null;
  private latestTrack: AirTrack = { line: '', artwork: null };
  private lastLine = '';
  private lastLineAt = 0;

  private readonly base: string;
  private readonly token: string;
  private readonly channel: GoLiveChannel;
  private readonly engine: DeskAudioEngine;
  private readonly fetchImpl: typeof fetch;
  private readonly onState: (state: DeskLiveState) => void;
  readonly relayKey: string;
  readonly streamUrl: string;

  constructor(options: DeskGoLiveOptions) {
    this.base = (options.base || '').replace(/\/+$/, '');
    this.token = options.token;
    this.channel = options.channel;
    this.engine = options.engine;
    this.fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
    this.onState = options.onState;
    this.relayKey = channelRelayKey(options.channel);
    this.streamUrl = this.base && this.relayKey ? relayStreamUrl(this.base, this.relayKey) : '';
  }

  getState(): DeskLiveState {
    return this.state;
  }

  private setState(next: DeskLiveState) {
    this.state = next;
    this.onState(next);
  }

  async start(track: AirTrack): Promise<GoLiveResult> {
    if (this.state.phase === 'connecting' || this.state.phase === 'live') {
      return { ok: false, error: 'The show is already on air.' };
    }
    if (!this.base || !this.token || !this.relayKey) {
      this.setState(liveStopped(liveConnecting(this.state), 'Sign in and pick a channel first.'));
      return { ok: false, error: this.state.error };
    }
    this.latestTrack = track;
    this.lastLine = track.line;
    this.lastLineAt = Date.now();
    this.setState(liveConnecting(this.state));
    try {
      const startRes = await this.fetchImpl(`${this.base}/api/relay/ingest/start?station=${encodeURIComponent(this.relayKey)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}` },
      });
      const startBody = (await startRes.json().catch(() => ({}))) as { ingestToken?: string; error?: string };
      if (!startRes.ok || !startBody.ingestToken) {
        await this.fail(startBody.error || 'Could not start the live relay.');
        return { ok: false, error: this.state.error || 'Could not start the live relay.' };
      }
      this.ingestToken = startBody.ingestToken;
      const published = await this.publishStation(true, track);
      if (!published.ok) {
        await this.fail(published.error || 'Could not update the station catalog.');
        return { ok: false, error: this.state.error || 'Could not update the station catalog.' };
      }
      this.stationPublishedLive = true;
      try {
        const worker = new Worker(new URL('./deskMp3.worker.ts', import.meta.url), { type: 'module' });
        this.worker = worker;
        worker.onmessage = (event: MessageEvent) => this.onWorkerMessage(event.data);
        worker.onerror = () => {
          if (!this.stopping && this.state.phase === 'live') void this.fail('The broadcast encoder stopped.');
        };
      } catch {
        await this.fail('This browser cannot start the broadcast encoder.');
        return { ok: false, error: this.state.error || 'This browser cannot start the broadcast encoder.' };
      }
      const stop = this.engine.beginBroadcast((left, right, sampleRate) => {
        if (!this.worker || this.stopping) return;
        try {
          this.worker.postMessage({ type: 'pcm', left, right, sampleRate }, [left.buffer, right.buffer]);
        } catch {
          /* transfer failed; drop this block */
        }
      });
      if (!stop) {
        await this.fail('Could not capture the desk audio.');
        return { ok: false, error: this.state.error || 'Could not capture the desk audio.' };
      }
      this.stopCapture = stop;
      this.setState(liveStarted(this.state));
      this.statusTimer = window.setInterval(() => void this.pollStatus(), 4000);
      this.heartbeatTimer = window.setInterval(() => void this.heartbeat(), 15000);
      return { ok: true };
    } catch (error) {
      await this.fail(error instanceof Error ? error.message : 'Could not go live.');
      return { ok: false, error: this.state.error || 'Could not go live.' };
    }
  }

  private onWorkerMessage(message: { type?: string; data?: Uint8Array }) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'chunk' && message.data) {
      if (this.stopping) return;
      const copy = message.data instanceof Uint8Array ? message.data : new Uint8Array(message.data as ArrayBuffer);
      this.uploads.push(copy);
      void this.pump();
      return;
    }
    if (message.type === 'flushed') {
      const resolve = this.flushResolve;
      this.flushResolve = null;
      resolve?.();
    }
  }

  private async pump(): Promise<void> {
    if (this.uploading) return;
    this.uploading = true;
    try {
      while (this.uploads.length && this.ingestToken && !this.stopping) {
        const chunk = this.uploads.shift()!;
        const res = await this.fetchImpl(`${this.base}/api/relay/ingest/chunk?station=${encodeURIComponent(this.relayKey)}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${this.ingestToken}`, 'Content-Type': 'audio/mpeg' },
          body: chunk as unknown as BodyInit,
        });
        if (!res.ok && !this.stopping) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          await this.fail(body.error || `Broadcast upload failed (${res.status}).`);
          break;
        }
      }
    } catch {
      if (!this.stopping) await this.fail('Lost connection to FREQ. The show stopped.');
    } finally {
      this.uploading = false;
      if (this.uploads.length && !this.stopping && this.ingestToken) void this.pump();
    }
  }

  private async publishStation(isLive: boolean, track: AirTrack): Promise<GoLiveResult> {
    const body = buildStationPublish({
      channel: this.channel,
      relayKey: this.relayKey,
      isLive,
      base: this.base,
      currentTrack: isLive ? track.line : null,
      artworkUrl: isLive && track.artwork ? track.artwork : undefined,
    });
    try {
      const res = await this.fetchImpl(`${this.base}/api/stations`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        cache: 'no-store',
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        return { ok: false, error: data.error || `Could not update the station (${res.status}).` };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'No connection to FREQ. Could not update the station.' };
    }
  }

  /** Call when the current deck track changes while on air. */
  updateTrack(line: string, artwork: string | null) {
    const nextLine = (line || '').trim();
    const nextArtwork = artwork ?? null;
    const artworkChanged = nextArtwork !== this.latestTrack.artwork;
    this.latestTrack = { line: nextLine, artwork: nextArtwork };
    if (this.state.phase !== 'live') return;
    const now = Date.now();
    if (nextLine === this.lastLine && !artworkChanged) return;
    if (nextLine === this.lastLine && now - this.lastLineAt < 2000) return;
    this.lastLine = nextLine;
    this.lastLineAt = now;
    void this.publishStation(true, this.latestTrack);
    void this.fetchImpl(`${this.base}/api/relay/show?station=${encodeURIComponent(this.relayKey)}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentTrack: nextLine.slice(0, 160), activity: 'Browser desk' }),
      cache: 'no-store',
    }).catch(() => undefined);
  }

  private async pollStatus() {
    if (this.state.phase !== 'live') return;
    try {
      const res = await this.fetchImpl(`${this.base}/api/relay/status?station=${encodeURIComponent(this.relayKey)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const body = (await res.json().catch(() => ({}))) as { listeners?: number };
      if (typeof body.listeners === 'number' && this.state.phase === 'live') {
        this.setState(liveListeners(this.state, body.listeners));
      }
    } catch {
      /* listener count is best effort */
    }
  }

  private async heartbeat() {
    if (this.state.phase !== 'live') return;
    try {
      await this.fetchImpl(`${this.base}/api/stations/heartbeat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId: this.channel.id }),
        cache: 'no-store',
      });
    } catch {
      /* heartbeat is best effort; relay truth keeps the show live */
    }
  }

  private async fail(message: string) {
    await this.stop(message);
  }

  async stop(errorMessage = ''): Promise<void> {
    if (this.state.phase !== 'connecting' && this.state.phase !== 'live') return;
    if (this.stopping) return;
    this.stopping = true;
    if (this.statusTimer) window.clearInterval(this.statusTimer);
    if (this.heartbeatTimer) window.clearInterval(this.heartbeatTimer);
    this.statusTimer = 0;
    this.heartbeatTimer = 0;
    try {
      this.stopCapture?.();
    } catch {
      /* already stopped */
    }
    this.stopCapture = null;
    const worker = this.worker;
    if (worker) {
      const flushed = new Promise<void>((resolve) => {
        this.flushResolve = resolve;
        window.setTimeout(() => {
          if (this.flushResolve) {
            this.flushResolve = null;
            resolve();
          }
        }, 350);
      });
      try {
        worker.postMessage({ type: 'flush' });
      } catch {
        /* worker gone */
      }
      await flushed;
    }
    const deadline = Date.now() + 1200;
    while ((this.uploads.length || this.uploading) && Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
    }
    try {
      worker?.terminate();
    } catch {
      /* already gone */
    }
    this.worker = null;
    this.uploads = [];
    const token = this.ingestToken;
    this.ingestToken = '';
    if (token) {
      try {
        await this.fetchImpl(`${this.base}/api/relay/ingest/end?station=${encodeURIComponent(this.relayKey)}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          keepalive: true,
        });
      } catch {
        /* relay drops the show when chunks stop anyway */
      }
    }
    if (this.stationPublishedLive) {
      this.stationPublishedLive = false;
      await this.publishStation(false, { line: '', artwork: null });
    }
    this.stopping = false;
    this.setState(liveStopped(this.state, errorMessage));
  }
}
