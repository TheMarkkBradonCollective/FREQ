import {
  deserializeAnalysis,
  isCachedAnalysis,
  serializeAnalysis,
} from '../../../shared/analysisCacheFormat.ts';
import type { TrackAnalysis } from '../../../shared/audioAnalyzer.ts';
import { analyzeUrlInWorkers, setAnalysisWorkers } from './analysisClient.ts';

export type TrackAnalysisSource = {
  /** Music folder root, when the song comes from the portable folder library. */
  folder?: string;
  relPath?: string;
  size?: number;
  mtimeMs?: number;
  /** Playable URL for decode when the cache misses. */
  url: string;
  /** Optional identity for local (non-folder) files. */
  id?: string;
};

type AnalysisBridge = {
  get: (folder: string, relPath: string, size: number, mtimeMs: number) => Promise<unknown | null>;
  put: (folder: string, relPath: string, size: number, mtimeMs: number, data: unknown) => Promise<{ ok: boolean; error?: string }>;
};

function bridge(): AnalysisBridge | undefined {
  return (globalThis as unknown as { freqStream?: { freqAnalysis?: AnalysisBridge } }).freqStream?.freqAnalysis;
}

function folderIdentity(source: TrackAnalysisSource): string {
  if (!source.folder || !source.relPath) return '';
  return `${source.folder}|${source.relPath}|${source.size ?? 0}|${source.mtimeMs ?? 0}`;
}

const inflight = new Map<string, Promise<TrackAnalysis>>();

/**
 * Get the full analysis for a track:
 * 1. Disk cache next to the song folder (keyed by size + modified time) -> instant.
 * 2. Otherwise decode at 11025 Hz and analyze in the worker pool.
 * Results from folder songs are written to `.freq/analysis` for the next load.
 * Concurrent requests for the same song (both decks, queue + deck) share one job.
 */
export function requestTrackAnalysis(source: TrackAnalysisSource, priority: 'high' | 'normal' = 'normal'): Promise<TrackAnalysis> {
  const identity = folderIdentity(source);
  const key = identity || source.id || source.url;
  const running = inflight.get(key);
  if (running) return running;

  const job = (async (): Promise<TrackAnalysis> => {
    const cache = bridge();
    if (cache && identity) {
      try {
        const cached = await cache.get(source.folder!, source.relPath!, source.size ?? 0, source.mtimeMs ?? 0);
        if (isCachedAnalysis(cached)) return deserializeAnalysis(cached);
      } catch {
        /* cache is best effort; fall through to decode */
      }
    }
    if (!source.url) throw new Error('No audio URL to analyze');
    const result = await analyzeUrlInWorkers(source.url, priority);
    if (cache && identity) {
      try {
        void cache.put(source.folder!, source.relPath!, source.size ?? 0, source.mtimeMs ?? 0, serializeAnalysis(result));
      } catch {
        /* cache is best effort */
      }
    }
    return result;
  })();

  inflight.set(key, job);
  job.then(
    () => { if (inflight.get(key) === job) inflight.delete(key); },
    () => { if (inflight.get(key) === job) inflight.delete(key); },
  );
  return job;
}

/** Low-end / battery saver mode uses one analysis worker; normal uses the CPU-core pool. */
export function setAnalysisLiteMode(lite: boolean) {
  setAnalysisWorkers(lite ? 1 : Math.max(1, Math.min(4, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2)));
}

/** Clear in-flight map (tests). */
export function resetTrackAnalysisForTests() {
  inflight.clear();
}
