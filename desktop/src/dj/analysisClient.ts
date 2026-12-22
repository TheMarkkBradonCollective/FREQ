import { analyzePcm, type TrackAnalysis } from './analyze';

/**
 * Runs track analysis (peaks, 3-band waveform, BPM, key) in a Web Worker so the
 * DJ screen stays responsive. Falls back to the main thread where Workers are
 * not available (Node tests, old webviews).
 */
type Pending = {
  resolve: (result: TrackAnalysis) => void;
  reject: (error: unknown) => void;
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
  buckets: number;
};

class AnalysisClient {
  private worker: Worker | null = null;
  private failed = false;
  private sequence = 0;
  private pending = new Map<number, Pending>();
  private paused = false;
  private waiting: Array<() => void> = [];

  /** Hold new analysis work while a show is live so the encoder gets the CPU. */
  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) {
      const queued = this.waiting;
      this.waiting = [];
      queued.forEach((run) => run());
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  private ensureWorker(): Worker | null {
    if (this.failed || typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;
    try {
      const worker = new Worker(new URL('./analysisWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<{ id: number; result?: TrackAnalysis; error?: string }>) => {
        const item = this.pending.get(event.data.id);
        if (!item) return;
        this.pending.delete(event.data.id);
        if (event.data.result) item.resolve(event.data.result);
        else item.reject(new Error(event.data.error || 'Analysis failed'));
      };
      worker.onerror = () => {
        // Worker failed to load: finish queued work on the main thread once.
        this.failed = true;
        this.worker = null;
        const queued = [...this.pending.entries()];
        this.pending.clear();
        queued.forEach(([, item]) => {
          try {
            item.resolve(analyzePcm(item.channels, item.sampleRate, item.duration, item.buckets));
          } catch (error) {
            item.reject(error);
          }
        });
      };
      this.worker = worker;
      return worker;
    } catch {
      this.failed = true;
      return null;
    }
  }

  analyze(channels: Float32Array[], sampleRate: number, duration: number, buckets = 1800): Promise<TrackAnalysis> {
    return new Promise<TrackAnalysis>((resolve, reject) => {
      const run = () => {
        const worker = this.ensureWorker();
        if (!worker) {
          Promise.resolve().then(() => analyzePcm(channels, sampleRate, duration, buckets)).then(resolve, reject);
          return;
        }
        const id = ++this.sequence;
        this.pending.set(id, { resolve, reject, channels, sampleRate, duration, buckets });
        // Transfer the channel copies to the worker (zero-copy out of the main thread).
        const transfer = channels.map((channel) => channel.buffer).filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer);
        worker.postMessage({ id, channels, sampleRate, duration, buckets }, transfer);
      };
      if (this.paused) this.waiting.push(run);
      else run();
    });
  }
}

const client = new AnalysisClient();

/** Pause or resume new analysis work (used while a show is live). */
export function setAnalysisPaused(paused: boolean) {
  client.setPaused(paused);
}

/** Extract channel copies from a decoded AudioBuffer and analyze them in the worker. */
export function analyzeInWorker(buffer: AudioBuffer, buckets = 1800): Promise<TrackAnalysis> {
  const channels: Float32Array[] = [];
  for (let i = 0; i < Math.min(2, buffer.numberOfChannels); i += 1) {
    const source = buffer.getChannelData(i);
    const copy = new Float32Array(source.length);
    copy.set(source);
    channels.push(copy);
  }
  return client.analyze(channels, buffer.sampleRate, buffer.duration, buckets);
}
