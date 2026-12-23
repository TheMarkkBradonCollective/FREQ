import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import { gzipSync, gunzipSync } from 'zlib';
import { normalizeRelPath, PORTABLE_DIR } from '../../shared/libraryFile.ts';

/**
 * Analysis result cache stored next to the music folder:
 *   <music folder>/.freq/analysis/<sha1(relPath|size|mtimeMs)>.json.gz
 * A changed file (size or modified time) gets a new key, so stale results are never reused.
 * Nothing is kept in main-process memory: 500 cached tracks cost no idle RAM.
 */

const CACHE_DIR = 'analysis';
const MAX_CACHE_BYTES = 8 * 1024 * 1024;

export type AnalysisCacheMeta = { folder: string; relPath: string; size: number; mtimeMs: number };

export function analysisCacheKey(relPath: string, size: number, mtimeMs: number): string {
  return createHash('sha1').update(`${relPath}|${Math.trunc(size)}|${Math.trunc(mtimeMs)}`).digest('hex');
}

function cachePaths(meta: AnalysisCacheMeta): { dir: string; file: string } | null {
  const rel = normalizeRelPath(meta.relPath);
  if (!rel || !meta.folder) return null;
  const dir = path.join(meta.folder, PORTABLE_DIR, CACHE_DIR);
  const file = path.join(dir, `${analysisCacheKey(rel, meta.size, meta.mtimeMs)}.json.gz`);
  return { dir, file };
}

/** Read a cached analysis. Returns null on a miss or a bad cache file. */
export function readAnalysisCache(meta: AnalysisCacheMeta): unknown | null {
  const paths = cachePaths(meta);
  if (!paths) return null;
  try {
    const stat = fs.statSync(paths.file);
    if (!stat.isFile() || stat.size > MAX_CACHE_BYTES) return null;
    const raw = gunzipSync(fs.readFileSync(paths.file)).toString('utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Write one analysis record atomically under `.freq/analysis`. */
export function writeAnalysisCache(meta: AnalysisCacheMeta, data: unknown): { ok: boolean; error?: string } {
  const paths = cachePaths(meta);
  if (!paths) return { ok: false, error: 'Invalid cache path' };
  try {
    fs.mkdirSync(paths.dir, { recursive: true });
    const json = JSON.stringify(data);
    if (Buffer.byteLength(json) > MAX_CACHE_BYTES) return { ok: false, error: 'Analysis record too large' };
    const tmp = `${paths.file}.tmp-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
    fs.writeFileSync(tmp, gzipSync(Buffer.from(json, 'utf8'), { level: 1 }));
    fs.renameSync(tmp, paths.file);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Async wrapper so IPC never blocks the main process event loop on disk I/O. */
export function readAnalysisCacheAsync(meta: AnalysisCacheMeta): Promise<unknown | null> {
  return new Promise((resolve) => {
    setImmediate(() => resolve(readAnalysisCache(meta)));
  });
}

export function writeAnalysisCacheAsync(meta: AnalysisCacheMeta, data: unknown): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    setImmediate(() => resolve(writeAnalysisCache(meta, data)));
  });
}
