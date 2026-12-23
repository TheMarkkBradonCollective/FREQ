/**
 * Performance mode for cheap laptops and PCs:
 * - auto: Lite turns on for 2-core or 4 GB machines.
 * - lite: battery saver / low-end mode (30 fps waveforms, 1x canvas, no blur/glow,
 *   one analysis worker, shorter timers, no jog spin).
 * - full: all visual effects.
 * The chosen mode is stored on this computer and applied before the first paint.
 */

export type PerfSetting = 'auto' | 'lite' | 'full';

const KEY = 'freq.performanceMode';
export const PERF_EVENT = 'freq-perf-change';

type SysInfo = { cores: number; totalMemMB: number; lowEnd: boolean; platform?: string };

let cachedInfo: SysInfo | null = null;
let cachedLite: boolean | null = null;

function readSetting(): PerfSetting {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === 'lite' || raw === 'full' || raw === 'auto') return raw;
  } catch {
    /* private mode */
  }
  return 'auto';
}

export function systemInfo(): SysInfo {
  if (cachedInfo) return cachedInfo;
  const bridge = (globalThis as unknown as { freqStream?: { getSystemInfo?: () => SysInfo } }).freqStream;
  if (bridge?.getSystemInfo) {
    try {
      cachedInfo = bridge.getSystemInfo();
      return cachedInfo;
    } catch {
      /* fall through to browser hints */
    }
  }
  const nav = typeof navigator !== 'undefined' ? navigator as Navigator & { deviceMemory?: number } : null;
  const cores = nav?.hardwareConcurrency || 2;
  const memoryGb = nav?.deviceMemory;
  const totalMemMB = memoryGb ? Math.round(memoryGb * 1024) : 0;
  cachedInfo = { cores, totalMemMB, lowEnd: cores <= 2 || (memoryGb !== undefined && memoryGb <= 4) };
  return cachedInfo;
}

export function readPerfSetting(): PerfSetting {
  return readSetting();
}

export function isLiteMode(): boolean {
  if (cachedLite !== null) return cachedLite;
  const setting = readSetting();
  cachedLite = setting === 'lite' ? true : setting === 'full' ? false : systemInfo().lowEnd;
  return cachedLite;
}

/** Milliseconds between waveform frames: 60 fps full, 30 fps lite. */
export function waveFrameMs(): number {
  return isLiteMode() ? 34 : 17;
}

/** Canvas backing scale cap: saves GPU fill cost on high-DPI and cheap screens. */
export function canvasDpr(): number {
  const raw = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(isLiteMode() ? 1 : 1.75, raw);
}

export function applyPerfClass() {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('freq-lite', isLiteMode());
  document.documentElement.dataset.perf = readPerfSetting();
}

export function setPerfSetting(setting: PerfSetting) {
  try {
    localStorage.setItem(KEY, setting);
  } catch {
    /* private mode */
  }
  cachedLite = null;
  applyPerfClass();
  window.dispatchEvent(new CustomEvent(PERF_EVENT, { detail: { setting, lite: isLiteMode() } }));
}

/** Called once at app start before React renders. */
export function initPerfMode() {
  applyPerfClass();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== KEY) return;
    cachedLite = null;
    applyPerfClass();
    window.dispatchEvent(new CustomEvent(PERF_EVENT));
  });
}
