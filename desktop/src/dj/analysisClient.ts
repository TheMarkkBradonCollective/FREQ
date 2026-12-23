import type { TrackAnalysis } from '../../../shared/audioAnalyzer.ts';

const ANALYSIS_SAMPLE_RATE = 11025;

/** Fallback for environments without Web Workers; loaded on demand so the app bundle stays small. */
async function analyzePcmOnMain(channels: Float32Array[], sampleRate: number, duration: number, buckets: number): Promise<TrackAnalysis> {
  const { analyzePcm } = await import('../../../shared/audioAnalyzer.ts');
  return analyzePcm(channels, sampleRate, duration, buckets);
}

/**
 * Track analysis client.
 * - Decodes at 11025 Hz mono instead of full 44.1/48 kHz stereo. That cuts decode
 *   time and memory by roughly 8x and is plenty for BPM, key and waveform bars.
 * - Runs the math in a pool of Web Workers sized to the CPU cores.
 * - High-priority requests (the track being loaded) jump ahead of the background queue.
 * - Decode is serial so a big folder queue never decodes many tracks at once and
 *   never spikes RAM on a 4 GB machine.
 * - Falls back to the main thread only where Workers do not exist (Node tests).
 */

type WorkRequest = {
  id: number;
  channels: Float32Array[];
  sampleRate: number;
  duration: number;
  buckets: number;
};

type PendingDecode = {
  url: string;
  buckets: number;
  priority: 'high' | 'normal';
  resolve: (result: TrackAnalysis) => void;
  reject: (error: unknown) => void;
  run: () => void;
};

type PoolJob = WorkRequest & {
  resolve: (result: TrackAnalysis) => void;
  reject: (error: unknown) => void;
};

function workerCount(): number {
  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 2;
  return Math.max(1, Math.min(4, cores));
}

class AnalysisClient {
  private workers: Worker[] = [];
  private idle: Worker[] = [];
  private workerBusy = new Map<Worker, PoolJob>();
  private workerFailed = false;
  private sequence = 0;
  private failed = false;
  private paused = false;
  private waiting: Array<() => void> = [];
  private decodeCtx: OfflineAudioContext | null = null;
  private decoding = false;
  private decodeQueue: PendingDecode[] = [];
  private targetWorkers = 0;

  private ensureWorkers(): Worker[] {
    if (this.workerFailed || typeof Worker === 'undefined') return [];
    if (!this.workers.length) {
      const desired = this.targetWorkers || workerCount();
      for (let i = 0; i < desired; i += 1) {
        try {
          const worker = new Worker(new URL('./analysisWorker.ts', import.meta.url), { type: 'module' });
          worker.onmessage = (event: MessageEvent<{ id: number; result?: TrackAnalysis; error?: string }>) => this.onWorkerMessage(worker, event.data);
          worker.onerror = () => this.onWorkerError(worker);
          this.workers.push(worker);
          this.idle.push(worker);
        } catch {
          this.workerFailed = true;
          break;
        }
      }
    }
    return this.workers;
  }

  /** Limit the pool for the low-end / battery saver mode (1 worker). */
  setMaxWorkers(count: number) {
    const next = Math.max(1, Math.min(4, Math.trunc(count) || 1));
    if (next === this.targetWorkers) return;
    this.targetWorkers = next;
    // Running workers keep their current job; extra idle ones are not reused.
    if (next < this.workers.length) {
      this.idle = this.idle.filter((worker) => this.workers.indexOf(worker) < next);
      this.workers.splice(next).forEach((worker) => worker.terminate());
    }
  }

  poolSize(): number {
    return this.targetWorkers || workerCount();
  }

  private onWorkerMessage(worker: Worker, data: { id: number; result?: TrackAnalysis; error?: string }) {
    const job = this.workerBusy.get(worker);
    if (!job || job.id !== data.id) return;
    this.workerBusy.delete(worker);
    this.idle.push(worker);
    if (data.result) job.resolve(data.result);
    else job.reject(new Error(data.error || 'Analysis failed'));
    this.pumpWorkers();
  }

  private onWorkerError(worker: Worker) {
    // One worker failed: move its job to the main-thread fallback and replace it.
    const job = this.workerBusy.get(worker);
    this.workerBusy.delete(worker);
    this.idle = this.idle.filter((item) => item !== worker);
    if (job) {
      void analyzePcmOnMain(job.channels, job.sampleRate, job.duration, job.buckets).then(job.resolve, job.reject);
    }
    if (this.workers.includes(worker)) {
      this.workers = this.workers.filter((item) => item !== worker);
      try { worker.terminate(); } catch { /* already gone */ }
      if (!this.workers.length && this.idle.length === 0) this.workerFailed = true;
    }
    this.pumpWorkers();
  }

  private pendingWork: PoolJob[] = [];

  private runOnPool(channels: Float32Array[], sampleRate: number, duration: number, buckets: number): Promise<TrackAnalysis> {
    return new Promise<TrackAnalysis>((resolve, reject) => {
      const workers = this.ensureWorkers();
      if (!workers.length) {
        void analyzePcmOnMain(channels, sampleRate, duration, buckets).then(resolve, reject);
        return;
      }
      const job: PoolJob = { id: ++this.sequence, channels, sampleRate, duration, buckets, resolve, reject };
      this.pendingWork.push(job);
      this.pumpWorkers();
    });
  }

  private pumpWorkers() {
    while (this.pendingWork.length) {
      const worker = this.idle.pop();
      if (!worker) break;
      const job = this.pendingWork.shift()!;
      this.workerBusy.set(worker, job);
      const transfer = job.channels.map((channel) => channel.buffer).filter((buffer): buffer is ArrayBuffer => buffer instanceof ArrayBuffer);
      worker.postMessage({
        id: job.id,
        channels: job.channels,
        sampleRate: job.sampleRate,
        duration: job.duration,
        buckets: job.buckets,
      }, transfer);
    }
  }

  /** Hold new analysis work while a show is live so the encoder gets the CPU. */
  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) {
      const queued = this.waiting;
      this.waiting = [];
      queued.forEach((run) => run());
      this.pumpDecode();
    }
  }

  isPaused(): boolean {
    return this.paused;
  }

  private decodeContext(): OfflineAudioContext {
    if (!this.decodeCtx) {
      const Ctor = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
      this.decodeCtx = new Ctor!(1, 1, ANALYSIS_SAMPLE_RATE);
    }
    return this.decodeCtx;
  }

  private async decodeUrl(url: string): Promise<{ channels: Float32Array[]; sampleRate: number; duration: number }> {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not read the audio file');
    const bytes = await response.arrayBuffer();
    const decoded = await this.decodeContext().decodeAudioData(bytes);
    const channels = decoded.numberOfChannels;
    const mono = new Float32Array(decoded.length);
    if (channels <= 1) {
      mono.set(decoded.getChannelData(0));
    } else {
      const left = decoded.getChannelData(0);
      const right = decoded.getChannelData(1);
      for (let i = 0; i < mono.length; i += 1) mono[i] = (left[i] + right[i]) * 0.5;
    }
    return { channels: [mono], sampleRate: decoded.sampleRate, duration: decoded.duration };
  }

  private pumpDecode() {
    if (this.decoding || this.paused) return;
    const next = this.decodeQueue.shift();
    if (!next) return;
    this.decoding = true;
    void (async () => {
      try {
        const decoded = await this.decodeUrl(next.url);
        const result = await this.runOnPool(decoded.channels, decoded.sampleRate, decoded.duration, next.buckets);
        next.resolve(result);
      } catch (error) {
        next.reject(error);
      } finally {
        this.decoding = false;
        this.pumpDecode();
      }
    })();
  }

  /** Decode a URL at analysis rate and analyze it in the worker pool. */
  analyzeUrl(url: string, priority: 'high' | 'normal' = 'normal', buckets = 1800): Promise<TrackAnalysis> {
    return new Promise<TrackAnalysis>((resolve, reject) => {
      const job: PendingDecode = {
        url,
        buckets,
        priority,
        resolve,
        reject,
        run: () => {
          if (this.failed || typeof Worker === 'undefined' || typeof OfflineAudioContext === 'undefined') {
            // Main-thread fallback: fetch, decode with regular AudioContext-free path is not
            // available in Node; callers on the main thread use analyzeInWorker(buffer).
          }
          if (priority === 'high') {
            // Jump ahead of normal background decodes, but let an in-flight decode finish.
            const firstNormal = this.decodeQueue.findIndex((item) => item.priority === 'normal');
            if (firstNormal < 0) this.decodeQueue.push(job);
            else this.decodeQueue.splice(firstNormal, 0, job);
          } else {
            this.decodeQueue.push(job);
          }
          this.pumpDecode();
        },
      };
      if (this.paused) this.waiting.push(job.run);
      else job.run();
    });
  }

  /** Analyze an already-decoded AudioBuffer in the worker pool (fallback/test path). */
  analyze(channels: Float32Array[], sampleRate: number, duration: number, buckets = 1800): Promise<TrackAnalysis> {
    return this.runOnPool(channels, sampleRate, duration, buckets);
  }
}

const client = new AnalysisClient();

/** Pause or resume new analysis work (used while a show is live). */
export function setAnalysisPaused(paused: boolean) {
  client.setPaused(paused);
}

/** Limit workers for low-end mode. */
export function setAnalysisWorkers(count: number) {
  client.setMaxWorkers(count);
}

export function analysisWorkerCount(): number {
  return client.poolSize();
}

/** Decode a URL at 11025 Hz mono and analyze it in the worker pool. */
export function analyzeUrlInWorkers(url: string, priority: 'high' | 'normal' = 'normal', buckets = 1800): Promise<TrackAnalysis> {
  return client.analyzeUrl(url, priority, buckets);
}

/** Extract channel copies from a decoded AudioBuffer and analyze them in the pool. */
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
