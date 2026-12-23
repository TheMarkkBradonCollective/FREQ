/**
 * Compatibility entry point for the full analysis module:
 * analyzer (worker-only), cache record format, and quick preview waveform.
 * Production renderer code imports the small modules directly so the main
 * bundle never carries the analyzer math.
 */
export {
  analyzePcm,
  analyzeBuffer,
  ANALYSIS_SAMPLE_RATE,
  ANALYSIS_BASE_COLUMNS_PER_SECOND,
  ANALYSIS_CACHE_VERSION,
} from './audioAnalyzer.ts';
export type { TrackAnalysis } from './audioAnalyzer.ts';
export {
  serializeAnalysis,
  deserializeAnalysis,
  isCachedAnalysis,
  type CachedAnalysis,
} from './analysisCacheFormat.ts';
export { quickWaveformFromBytes } from './quickWaveform.ts';
