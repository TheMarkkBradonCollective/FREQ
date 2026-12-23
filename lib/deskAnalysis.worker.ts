/// <reference lib="webworker" />
/**
 * Browser desk analysis worker. Reads audio from IndexedDB, hashes files,
 * decodes WAV directly (or with the browser decoder when one exists in the
 * worker) and runs the shared BPM/key/waveform/loudness analysis off the UI thread.
 */
import {
  analyzeDeskPcm,
  hashBytes,
  parseWavPcm,
  prepareImportMeta,
  toStoredAnalysis,
  type PreparedImportFile,
  type StoredDeskAnalysis,
} from '../shared/deskLibrary.ts';
import { parseAudioTags } from '../shared/audioTags.ts';
import { createLibraryStore, type LibraryStore } from './deskLibrary.ts';

type HashMessage = { type: 'hash'; jobId: number; file: File; relativePath?: string };
type AnalyzeMessage = { type: 'analyze'; jobId: number; id: string; hash: string };
type PcmMessage = { type: 'pcm'; jobId: number; channels: Float32Array[]; sampleRate: number; duration: number };
type Incoming = HashMessage | AnalyzeMessage | PcmMessage;

const pendingAnalyze = new Map<number, { id: string; hash: string }>();
let store: LibraryStore | null = null;

function getStore(): LibraryStore | null {
  if (!store && typeof indexedDB !== 'undefined') store = createLibraryStore().store;
  return store;
}

function post(message: unknown, transfer: Transferable[] = []) {
  (self as unknown as Worker).postMessage(message, transfer);
}

function finishAnalysis(jobId: number, id: string, hash: string, channels: Float32Array[], sampleRate: number, duration: number) {
  const data = analyzeDeskPcm(channels, sampleRate, duration);
  const record: StoredDeskAnalysis = toStoredAnalysis(hash, data);
  const current = getStore();
  const saved = current ? current.cacheAnalysis(record).catch(() => undefined) : Promise.resolve(undefined);
  void saved.then(() => {
    post({ type: 'done', jobId, id, record, cached: false });
  });
}

async function handleHash(message: HashMessage) {
  const { jobId, file, relativePath } = message;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const hash = await hashBytes(bytes);
    const tags = parseAudioTags(bytes);
    const meta: PreparedImportFile = prepareImportMeta({
      fileName: file.name || 'Track',
      relativePath: relativePath || (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      size: file.size || bytes.length,
      bytes,
      tags,
    });
    const result = { hash, ...meta };
    post({ type: 'hashed', jobId, result }, [meta.quickPeaks.buffer as ArrayBuffer]);
  } catch (error) {
    post({ type: 'hash-error', jobId, error: String(error) });
  }
}

async function handleAnalyze(message: AnalyzeMessage) {
  const { jobId, id, hash } = message;
  pendingAnalyze.set(jobId, { id, hash });
  try {
    const current = getStore();
    if (!current) throw new Error('Library storage is not available in this browser.');
    const cached = await current.cachedAnalysis(hash);
    if (cached) {
      post({ type: 'done', jobId, id, record: cached, cached: true });
      pendingAnalyze.delete(jobId);
      return;
    }
    const blob = await current.getAudio(id);
    if (!blob) throw new Error('The audio file is missing from the library.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (parseWavPcm(bytes)) {
      const wav = parseWavPcm(bytes)!;
      finishAnalysis(jobId, id, hash, wav.channels, wav.sampleRate, wav.duration);
      pendingAnalyze.delete(jobId);
      return;
    }
    // Some browsers expose a decoder inside workers; use it when it exists.
    const OfflineCtx = (globalThis as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext });
    const Ctor = OfflineCtx.OfflineAudioContext || OfflineCtx.webkitOfflineAudioContext;
    if (typeof Ctor === 'function') {
      try {
        const ctx = new Ctor(1, 1, 44100);
        const buffer = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
        const channels: Float32Array[] = [];
        for (let i = 0; i < Math.min(2, buffer.numberOfChannels); i += 1) channels.push(new Float32Array(buffer.getChannelData(i)));
        finishAnalysis(jobId, id, hash, channels, buffer.sampleRate, buffer.duration);
        pendingAnalyze.delete(jobId);
        return;
      } catch {
        /* ask the page to decode instead */
      }
    }
    post({ type: 'need-decode', jobId, id, bytes }, [bytes.buffer]);
  } catch (error) {
    pendingAnalyze.delete(jobId);
    post({ type: 'error', jobId, id, error: error instanceof Error ? error.message : String(error) });
  }
}

function handlePcm(message: PcmMessage) {
  const pending = pendingAnalyze.get(message.jobId);
  if (!pending) return;
  pendingAnalyze.delete(message.jobId);
  finishAnalysis(message.jobId, pending.id, pending.hash, message.channels, message.sampleRate, message.duration);
}

self.onmessage = (event: MessageEvent<Incoming>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.type === 'hash') void handleHash(message);
  else if (message.type === 'analyze') void handleAnalyze(message);
  else if (message.type === 'pcm') handlePcm(message);
};
