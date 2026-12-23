/**
 * Main-thread client for the desk analysis worker. Queues jobs fastest-first,
 * reports progress, and decodes compressed audio with the page decoder when
 * the worker cannot decode that format itself.
 */
import type { PreparedImportFile, StoredDeskAnalysis } from '../shared/deskLibrary.ts';
import type { LibraryStore } from './deskLibrary.ts';

export type QueueProgress = { active: boolean; done: number; total: number; title: string };

export type EnqueueItem = { id: string; hash: string; size: number; title: string };

type PendingJob = EnqueueItem & { jobId: number };

type Options = {
  store: LibraryStore;
  onProgress?: (progress: QueueProgress) => void;
  onResult?: (record: StoredDeskAnalysis) => void;
  onError?: (id: string, message: string) => void;
};

export class DeskAnalysisQueue {
  private worker: Worker;
  private nextJobId = 1;
  private hashJobs = new Map<number, { resolve: (value: PreparedImportFile & { hash: string }) => void; reject: (error: Error) => void }>();
  private jobs = new Map<number, PendingJob>();
  private queue: PendingJob[] = [];
  private current: PendingJob | null = null;
  private done = 0;
  private total = 0;
  private destroyed = false;

  constructor(private options: Options) {
    this.worker = new Worker(new URL('./deskAnalysis.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (event: MessageEvent) => {
      void this.handle(event.data);
    };
    this.worker.onerror = () => {
      this.failCurrent('Background analysis stopped unexpectedly.');
    };
  }

  private emitProgress() {
    const active = Boolean(this.current) || this.queue.length > 0;
    this.options.onProgress?.({
      active,
      done: this.done,
      total: this.total,
      title: this.current?.title ?? '',
    });
    if (!active) {
      this.done = 0;
      this.total = 0;
    }
  }

  hashFile(file: File, relativePath?: string): Promise<PreparedImportFile & { hash: string }> {
    return new Promise((resolve, reject) => {
      const jobId = this.nextJobId++;
      this.hashJobs.set(jobId, { resolve, reject });
      this.worker.postMessage({ type: 'hash', jobId, file, relativePath });
    });
  }

  enqueue(items: EnqueueItem[]) {
    if (this.destroyed || !items.length) return;
    if (!this.current && this.queue.length === 0) {
      this.done = 0;
      this.total = 0;
    }
    const ordered = items.slice().sort((a, b) => a.size - b.size || a.title.localeCompare(b.title));
    for (const item of ordered) {
      const jobId = this.nextJobId++;
      const job: PendingJob = { ...item, jobId };
      this.queue.push(job);
      this.jobs.set(jobId, job);
      this.total += 1;
    }
    this.emitProgress();
    this.runNext();
  }

  private runNext() {
    if (this.destroyed || this.current) return;
    const next = this.queue.shift();
    if (!next) {
      this.emitProgress();
      return;
    }
    this.current = next;
    this.emitProgress();
    this.worker.postMessage({ type: 'analyze', jobId: next.jobId, id: next.id, hash: next.hash });
  }

  private failCurrent(message: string) {
    const current = this.current;
    if (!current) return;
    this.jobs.delete(current.jobId);
    this.current = null;
    this.done += 1;
    this.options.onError?.(current.id, message);
    this.emitProgress();
    this.runNext();
  }

  private async handle(message: Record<string, unknown>) {
    const type = message?.type as string;
    if (type === 'hashed') {
      const jobId = message.jobId as number;
      const job = this.hashJobs.get(jobId);
      if (!job) return;
      this.hashJobs.delete(jobId);
      const raw = message.result as PreparedImportFile & { hash: string; quickPeaks: Float32Array | number[] };
      const peaks = raw.quickPeaks instanceof Float32Array ? raw.quickPeaks : new Float32Array(raw.quickPeaks ?? []);
      job.resolve({ ...raw, quickPeaks: peaks });
      return;
    }
    if (type === 'hash-error') {
      const jobId = message.jobId as number;
      const job = this.hashJobs.get(jobId);
      if (!job) return;
      this.hashJobs.delete(jobId);
      job.reject(new Error(String(message.error ?? 'Could not read this file')));
      return;
    }
    const jobId = message.jobId as number;
    const job = this.jobs.get(jobId);
    if (!job) return;
    if (type === 'need-decode') {
      await this.decodeInPage(job, message.bytes as ArrayBuffer);
      return;
    }
    if (type === 'done') {
      this.jobs.delete(jobId);
      this.current = null;
      this.done += 1;
      this.options.onResult?.(message.record as StoredDeskAnalysis);
      this.emitProgress();
      this.runNext();
      return;
    }
    if (type === 'error') {
      this.jobs.delete(jobId);
      this.current = null;
      this.done += 1;
      this.options.onError?.(job.id, String(message.error ?? 'Analysis failed'));
      this.emitProgress();
      this.runNext();
    }
  }

  private async decodeInPage(job: PendingJob, bytes: ArrayBuffer) {
    try {
      if (typeof OfflineAudioContext === 'undefined') throw new Error('No audio decoder in this browser');
      const ctx = new OfflineAudioContext(1, 1, 44100);
      const buffer = await ctx.decodeAudioData(bytes);
      const channels: Float32Array[] = [];
      for (let i = 0; i < Math.min(2, buffer.numberOfChannels); i += 1) channels.push(new Float32Array(buffer.getChannelData(i)));
      this.worker.postMessage(
        { type: 'pcm', jobId: job.jobId, channels, sampleRate: buffer.sampleRate, duration: buffer.duration },
        channels.map((channel) => channel.buffer),
      );
    } catch (error) {
      this.jobs.delete(job.jobId);
      this.current = null;
      this.done += 1;
      this.options.onError?.(job.id, error instanceof Error ? error.message : String(error));
      this.emitProgress();
      this.runNext();
    }
  }

  destroy() {
    this.destroyed = true;
    this.queue = [];
    this.jobs.clear();
    this.hashJobs.clear();
    this.worker.terminate();
  }
}
