import React, { useEffect, useMemo, useRef } from 'react';
import type { WaveBands, WaveOverlay } from './Waveform';
import { isTransportPlaying, subscribeTransport } from './transportBus';
import { canvasDpr, isLiteMode, waveFrameMs } from '../perf';
import {
  barLines,
  beatLines,
  interpolateLevel,
  levelRange,
  pyramidFromLegacy,
  selectLevel,
  timeToX,
  xToTime,
  type WaveLevel,
  type WavePyramid,
} from '../../../shared/waveformPyramid';

type BaseProps = {
  peaks: Float32Array | null;
  /** Rough instant preview from raw file bytes while full analysis runs. */
  quickWave?: Float32Array | null;
  bands?: WaveBands;
  color: string;
  progress: () => number;
  duration: () => number;
  overlay?: () => WaveOverlay;
  emptyLabel?: string;
  onSeek?: (fraction: number) => void;
  /** Multi-resolution peak pyramid from the analysis worker. */
  pyramid?: WavePyramid | null;
  /** Scroll zoom: 1 = about 110 px per second, 0.25 = wide, 6 = beat detail. */
  zoom?: number;
  title?: string;
  artist?: string;
  /** Dominant artwork colour for the header tint and backdrop. */
  artColor?: string;
  /** 0..1 while analysis is still running. */
  loadingProgress?: number | null;
  /** Optional fixed canvas height in CSS pixels. */
  height?: number;
  /** Draw the beat grid and markers (default true). */
  showGrid?: boolean;
};

type PaintState = {
  peaks: Float32Array | null;
  quickWave: Float32Array | null;
  bands: WaveBands;
  pyramid: WavePyramid | null;
  color: string;
  progress: () => number;
  duration: () => number;
  overlay?: () => WaveOverlay;
  emptyLabel: string;
  loadingProgress: number | null;
  zoom: number;
  title: string;
  artist: string;
  artColor: string;
  showGrid: boolean;
};

const LOW_COLOR = '#adc899';
const MID_COLOR = '#8fae7b';
const HIGH_COLOR = '#dbe6d3';
const WAVE_BG = '#121612';
const BASE_PIXELS_PER_SECOND = 110;

function makeCanvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = Math.max(1, w);
  el.height = Math.max(1, h);
  return el;
}

/**
 * Shared animation loop for waveform canvases.
 * Stops when the tab is hidden, and stops itself after a short idle period when
 * the playhead does not move (paused deck). Redraws immediately on prop changes
 * and on resize.
 */
function useWaveCanvas(
  paint: (ctx: CanvasRenderingContext2D, w: number, h: number, ratio: number) => boolean,
  restartKey: unknown,
) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const wakeRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let raf = 0;
    let idle = 0;
    let stopped = false;
    let lastPaint = 0;
    const IDLE_LIMIT = 24;
    const frameMs = waveFrameMs() - 1;
    const frame = (now = performance.now()) => {
      raf = 0;
      if (document.hidden) {
        stopped = true;
        return;
      }
      if (now - lastPaint < frameMs) {
        raf = requestAnimationFrame(frame);
        return;
      }
      lastPaint = now;
      const el = canvas.current;
      if (!el) return;
      const ratio = canvasDpr();
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        const pw = Math.round(w * ratio);
        const ph = Math.round(h * ratio);
        if (el.width !== pw || el.height !== ph) {
          el.width = pw;
          el.height = ph;
          idle = 0;
        }
        const ctx = el.getContext('2d', { alpha: false });
        if (ctx) {
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          const changed = paintRef.current(ctx, w, h, ratio);
          idle = changed ? 0 : idle + 1;
        }
      }
      if (idle < IDLE_LIMIT && !stopped) raf = requestAnimationFrame(frame);
    };
    const wake = (burst = true) => {
      stopped = false;
      // A full wake resets the idle counter; a light wake only draws one more frame.
      idle = burst ? 0 : Math.max(idle, IDLE_LIMIT - 1);
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    wakeRef.current = () => wake(true);
    wake();
    const wakeLight = () => wake(false);
    const unsubTransport = subscribeTransport(() => {
      if (isTransportPlaying()) wake(true);
    });
    const onVisibility = () => {
      if (document.hidden) {
        stopped = true;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else {
        wake();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => wake()) : null;
    if (canvas.current && observer) observer.observe(canvas.current);
    return () => {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
      unsubTransport();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartKey]);

  // Every render may carry new progress/overlay closures; redraw at most one frame
  // unless the transport loop is already running.
  useEffect(() => {
    wakeRef.current();
  });

  return { canvas, wake: wakeRef };
}

function hexToRgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '').trim();
  if (value.length === 3) {
    const r = parseInt(value[0] + value[0], 16);
    const g = parseInt(value[1] + value[1], 16);
    const b = parseInt(value[2] + value[2], 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (value.length >= 6) {
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return `rgba(${r},${g},${b},${alpha})`;
  }
  return `rgba(47,125,255,${alpha})`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

type WaveCols = { low: Float32Array; mid: Float32Array; high: Float32Array; rms: Float32Array; top: Float32Array; bot: Float32Array };

function ensureCols(store: { current: WaveCols | null }, n: number): WaveCols {
  const need = n + 1;
  let cols = store.current;
  if (!cols || cols.low.length !== need) {
    cols = { low: new Float32Array(need), mid: new Float32Array(need), high: new Float32Array(need), rms: new Float32Array(need), top: new Float32Array(need), bot: new Float32Array(need) };
    store.current = cols;
  }
  return cols;
}

/** Fill a smooth symmetric envelope from a precomputed column array. */
function fillEnvelopeArr(ctx: CanvasRenderingContext2D, mid: number, amp: number, arr: Float32Array, scale = 1) {
  const n = Math.max(1, arr.length - 1);
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const v = Math.max(0, Math.min(1, arr[i] * scale));
    const y = mid - v * amp;
    if (i === 0) ctx.moveTo(0, y);
    else ctx.lineTo((i / n) * (n), y);
  }
  for (let i = n; i >= 0; i -= 1) {
    const v = Math.max(0, Math.min(1, arr[i] * scale));
    ctx.lineTo(i, mid + v * amp);
  }
  ctx.closePath();
  ctx.fill();
}

/** Fill a peak envelope from precomputed max/min column arrays. */
function fillPeaksArr(ctx: CanvasRenderingContext2D, mid: number, amp: number, top: Float32Array, bottom: Float32Array, topScale = 1, bottomScale = 1) {
  const n = Math.max(1, top.length - 1);
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const v = Math.max(0, Math.min(1, top[i] * topScale));
    const y = mid - v * amp;
    if (i === 0) ctx.moveTo(0, y);
    else ctx.lineTo(i, y);
  }
  for (let i = n; i >= 0; i -= 1) {
    const v = Math.max(0, Math.min(1, bottom[i] * bottomScale));
    ctx.lineTo(i, mid + v * amp);
  }
  ctx.closePath();
  ctx.fill();
}

/** Fill a smooth symmetric envelope (top and bottom mirrored) across the canvas. */
function fillEnvelope(ctx: CanvasRenderingContext2D, w: number, mid: number, amp: number, value: (x: number) => number) {
  const n = Math.max(2, Math.ceil(w));
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const x = (i / n) * w;
    const v = Math.max(0, Math.min(1, value(x)));
    const y = mid - v * amp;
    if (i === 0) ctx.moveTo(0, y);
    else ctx.lineTo(x, y);
  }
  for (let i = n; i >= 0; i -= 1) {
    const x = (i / n) * w;
    const v = Math.max(0, Math.min(1, value(x)));
    const y = mid + v * amp;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

/** Fill a peak envelope from asymmetric max (top) and min (bottom) readers. */
function fillPeaks(
  ctx: CanvasRenderingContext2D,
  w: number,
  mid: number,
  amp: number,
  top: (x: number) => number,
  bottom: (x: number) => number,
) {
  const n = Math.max(2, Math.ceil(w));
  ctx.beginPath();
  for (let i = 0; i <= n; i += 1) {
    const x = (i / n) * w;
    const v = Math.max(0, Math.min(1, top(x)));
    const y = mid - v * amp;
    if (i === 0) ctx.moveTo(0, y);
    else ctx.lineTo(x, y);
  }
  for (let i = n; i >= 0; i -= 1) {
    const x = (i / n) * w;
    const v = Math.max(0, Math.min(1, bottom(x)));
    const y = mid + v * amp;
    ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}

function paintBackdrop(ctx: CanvasRenderingContext2D, w: number, h: number, s: PaintState) {
  ctx.fillStyle = WAVE_BG;
  ctx.fillRect(0, 0, w, h);
  if (s.artColor) {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, hexToRgba(s.artColor, 0.22));
    grad.addColorStop(0.55, hexToRgba(s.artColor, 0.06));
    grad.addColorStop(1, 'rgba(6,11,20,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
}

function paintStatus(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: PaintState,
  topOffset: number,
  bottomOffset = 0,
) {
  const mid = topOffset + (h - topOffset - bottomOffset) / 2;
  if (s.loadingProgress !== null) {
    const pct = Math.max(0, Math.min(1, s.loadingProgress));
    const barW = Math.min(280, w * 0.42);
    const x0 = (w - barW) / 2;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`ANALYZING WAVEFORM ${Math.round(pct * 100)}%`, w / 2, mid - 12);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundRect(ctx, x0, mid + 2, barW, 5, 3);
    ctx.fill();
    const grad = ctx.createLinearGradient(x0, 0, x0 + barW, 0);
    grad.addColorStop(0, LOW_COLOR);
    grad.addColorStop(1, MID_COLOR);
    ctx.fillStyle = grad;
    roundRect(ctx, x0, mid + 2, Math.max(4, barW * pct), 5, 3);
    ctx.fill();
    return;
  }
  ctx.fillStyle = 'rgba(230,240,255,0.32)';
  ctx.font = '600 11px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.emptyLabel, w / 2, mid);
}

function drawCueTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  color: string,
  label: string,
  yTop: number,
  height: number,
) {
  const tagW = 18;
  const tagH = 15;
  const left = Math.max(1, Math.min(ctx.canvas.width, x - tagW / 2));
  ctx.fillStyle = color;
  roundRect(ctx, left, yTop, tagW, tagH, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(4,8,14,0.92)';
  ctx.font = '800 10px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, left + tagW / 2, yTop + tagH / 2 + 0.5);
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x) - 1, yTop, 2, height);
}

/** Scrolling zoomed waveform: 60 fps, fixed centre playhead, band-coloured smooth shape. */
export function ScrollWave({
  peaks,
  quickWave = null,
  bands = null,
  pyramid = null,
  color,
  progress,
  duration,
  overlay,
  emptyLabel = 'DROP TRACK',
  onSeek,
  zoom = 1,
  title = '',
  artist = '',
  artColor = '',
  loadingProgress = null,
  height,
  showGrid = true,
}: BaseProps) {
  const durationNow = duration();
  const fallbackPyramid = useMemo(
    () => (pyramid ? null : pyramidFromLegacy(peaks ?? quickWave, bands, durationNow)),
    [pyramid, peaks, quickWave, bands, durationNow],
  );
  const state = useRef<PaintState>({
    peaks, quickWave, bands, pyramid, color, progress, duration, overlay, emptyLabel, loadingProgress, zoom, title, artist, artColor, showGrid,
  });
  state.current = {
    peaks, quickWave, bands, pyramid, color, progress, duration, overlay, emptyLabel, loadingProgress, zoom, title, artist, artColor, showGrid,
  };
  const restartKey = useMemo(
    () => ({ peaks, quickWave, bands, pyramid, color, zoom, title, artist, artColor, loadingProgress, showGrid }),
    [peaks, quickWave, bands, pyramid, color, zoom, title, artist, artColor, loadingProgress, showGrid],
  );
  const lastFrame = useRef('');
  const colStore = useRef<WaveCols | null>(null);
  const colCache = useRef<{ key: string; cols: WaveCols } | null>(null);

  const paint = (ctx: CanvasRenderingContext2D, w: number, h: number, ratio: number) => {
    const s = state.current;
    const pyr = s.pyramid ?? fallbackPyramid;
    const playedRaw = s.progress();
    const played = Math.max(0, Math.min(1, Number.isFinite(playedRaw) ? playedRaw : 0));
    const seconds = Math.max(0, s.duration());
    const hasWave = Boolean(pyr && pyr.levels.length > 0 && pyr.levels[0].count > 0);
    const headerH = s.title ? Math.min(46, Math.max(34, h * 0.28)) : 0;
    const frameKey = `${w}:${h}:${ratio}:${played.toFixed(5)}:${s.zoom}:${s.color}:${s.artColor}:${s.title}:${s.loadingProgress}:${hasWave ? pyr!.levels[0].count : 0}`;
    if (lastFrame.current === frameKey) return false;
    lastFrame.current = frameKey;

    paintBackdrop(ctx, w, h, s);
    if (s.title) {
      ctx.fillStyle = s.color;
      ctx.fillRect(14, 11, 3, 22);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#dbe6d3';
      ctx.font = '700 13px Inter, sans-serif';
      const title = s.title.length > 54 ? `${s.title.slice(0, 52)}…` : s.title;
      ctx.fillText(title, 24, 21);
      if (s.artist) {
        ctx.fillStyle = 'rgba(180,200,230,0.78)';
        ctx.font = '500 11px Inter, sans-serif';
        ctx.fillText(s.artist, 24, 35);
      }
    }

    if (!hasWave || seconds <= 0) {
      paintStatus(ctx, w, h, s, headerH);
      lastFrame.current = '';
      return true;
    }

    const activePyramid = pyr!;
    const pps = Math.max(12, BASE_PIXELS_PER_SECOND * Math.max(0.2, Math.min(8, s.zoom)));
    const level: WaveLevel = selectLevel(activePyramid, pps * Math.max(1, ratio));
    const centerTime = played * seconds;
    const waveTop = headerH + 4;
    const waveBottom = h - 4;
    const mid = (waveTop + waveBottom) / 2;
    const amp = Math.max(6, (waveBottom - waveTop) / 2 - 2);
    const columnsPerSecond = level.columnsPerSecond;
    const at = (x: number) => {
      const time = xToTime(x, centerTime, pps, w);
      return interpolateLevel(level, time * columnsPerSecond);
    };
    // One interpolation per pixel column, reused by every layer. Arrays are preallocated.
    const n = Math.max(2, Math.ceil(w));
    const cols = ensureCols(colStore, n);
    const { low: cLow, mid: cMid, high: cHigh, rms: cRms, top: cTop, bot: cBot } = cols;
    for (let i = 0; i <= n; i += 1) {
      const v = at((i / n) * w);
      cLow[i] = v.low;
      cMid[i] = v.mid;
      cHigh[i] = v.high;
      cRms[i] = v.rms;
      cTop[i] = Math.max(v.max, 0);
      cBot[i] = Math.max(-v.min, 0);
    }

    // Soft grid backdrop: bar lines are behind the wave.
    const detail = s.overlay?.();
    if (s.showGrid && detail) {
      drawBeatGrid(ctx, w, h, waveTop, waveBottom, detail, centerTime, pps, 0.5, true);
      drawLoop(ctx, w, h, detail, (time) => timeToX(time, centerTime, pps, w));
      drawIntroOutro(ctx, w, h, detail, (time) => timeToX(time, centerTime, pps, w));
    }

    // Subtle envelope glow behind the wave in the deck colour.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexToRgba(s.color, 0.1);
    fillPeaksArr(ctx, mid, amp * 1.04, cTop, cBot);
    ctx.restore();

    // Frequency layers: sub/low blue, mid orange, high near-white core.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(47,125,255,0.62)';
    fillEnvelopeArr(ctx, mid, amp, cLow, 0.96);
    ctx.fillStyle = 'rgba(255,122,26,0.62)';
    fillEnvelopeArr(ctx, mid, amp, cMid, 0.88);
    ctx.fillStyle = 'rgba(255,241,226,0.52)';
    fillEnvelopeArr(ctx, mid, amp, cHigh, 0.72);
    ctx.globalCompositeOperation = 'source-over';
    // Crisp transient silhouette on top of the band body.
    ctx.fillStyle = hexToRgba(s.color, 0.34);
    fillPeaksArr(ctx, mid, amp, cTop, cBot);
    // RMS body gives the wave weight in the centre.
    ctx.fillStyle = 'rgba(6,11,20,0.22)';
    fillEnvelopeArr(ctx, mid, amp * 0.5, cRms);
    ctx.restore();

    // Markers on top of the wave.
    if (s.showGrid && detail) {
      drawBeatGrid(ctx, w, h, waveTop, waveBottom, detail, centerTime, pps, 1, false);
    }

    // Played portion is dimmed; unplayed side stays bright.
    const px = Math.round(w / 2);
    ctx.fillStyle = 'rgba(4,8,16,0.58)';
    ctx.fillRect(0, 0, px, h);

    // Centre playhead with a soft glow.
    const glow = ctx.createLinearGradient(px - 12, 0, px + 12, 0);
    glow.addColorStop(0, 'rgba(255,255,255,0)');
    glow.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(px - 12, waveTop, 24, waveBottom - waveTop);
    ctx.save();
    if (!isLiteMode()) {
      ctx.shadowColor = 'rgba(255,255,255,0.8)';
      ctx.shadowBlur = 10;
    }
    ctx.fillStyle = '#e7ece4';
    ctx.fillRect(px - 1, waveTop, 2, waveBottom - waveTop);
    ctx.restore();
    // Playhead cap.
    ctx.fillStyle = '#e7ece4';
    ctx.beginPath();
    ctx.moveTo(px - 5, waveTop);
    ctx.lineTo(px + 5, waveTop);
    ctx.lineTo(px, waveTop + 6);
    ctx.closePath();
    ctx.fill();

    if (s.showGrid && detail) {
      const xForTime = (time: number) => timeToX(time, centerTime, pps, w);
      detail.memory.forEach((time) => {
        const x = xForTime(time);
        if (x < -4 || x > w + 4) return;
        ctx.fillStyle = 'rgba(230,240,255,0.72)';
        ctx.fillRect(Math.round(x), waveTop + 2, 1, waveBottom - waveTop - 4);
        ctx.beginPath();
        ctx.moveTo(x, waveTop + 2);
        ctx.lineTo(x + 5, waveTop + 7);
        ctx.lineTo(x, waveTop + 12);
        ctx.closePath();
        ctx.fill();
      });
      detail.cues.forEach((cue, index) => {
        const x = xForTime(cue.time);
        if (x < -18 || x > w + 18) return;
        drawCueTag(ctx, x, cue.color, String(index + 1), waveTop, waveBottom - waveTop);
      });
    }

    if (s.loadingProgress !== null) {
      const barY = h - 3;
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(0, barY, w, 3);
      ctx.fillStyle = MID_COLOR;
      ctx.fillRect(0, barY, w * Math.max(0, Math.min(1, s.loadingProgress)), 3);
    }
    return true;
  };

  const { canvas, wake } = useWaveCanvas(paint, restartKey);

  return (
    <canvas
      ref={canvas}
      className="dj2-wave-canvas"
      style={height ? { height } : undefined}
      onClick={(event) => {
        if (!onSeek) return;
        const rect = event.currentTarget.getBoundingClientRect();
        const w = rect.width;
        const seconds = duration();
        if (seconds > 0) {
          const pps = BASE_PIXELS_PER_SECOND * Math.max(0.2, Math.min(8, zoom));
          const played = Math.max(0, Math.min(1, progress()));
          const time = xToTime(event.clientX - rect.left, played * seconds, pps, w);
          onSeek(Math.max(0, Math.min(1, time / seconds)));
        } else {
          onSeek((event.clientX - rect.left) / Math.max(1, w));
        }
        wake.current();
      }}
    />
  );
}

/** Whole-track overview waveform with beat marks, cues, loop and progress. */
export function StackWave({
  peaks,
  quickWave = null,
  bands = null,
  pyramid = null,
  color,
  progress,
  duration,
  overlay,
  emptyLabel = 'NO TRACK LOADED',
  onSeek,
  title = '',
  artist = '',
  artColor = '',
  loadingProgress = null,
  height,
  showGrid = true,
}: BaseProps) {
  const durationNow = duration();
  const fallbackPyramid = useMemo(
    () => (pyramid ? null : pyramidFromLegacy(peaks ?? quickWave, bands, durationNow)),
    [pyramid, peaks, quickWave, bands, durationNow],
  );
  const state = useRef<PaintState>({
    peaks, quickWave, bands, pyramid, color, progress, duration, overlay, emptyLabel, loadingProgress, zoom: 1, title, artist, artColor, showGrid,
  });
  state.current = {
    peaks, quickWave, bands, pyramid, color, progress, duration, overlay, emptyLabel, loadingProgress, zoom: 1, title, artist, artColor, showGrid,
  };
  const restartKey = useMemo(
    () => ({ peaks, quickWave, bands, pyramid, color, title, artist, artColor, loadingProgress, showGrid }),
    [peaks, quickWave, bands, pyramid, color, title, artist, artColor, loadingProgress, showGrid],
  );
  const lastFrame = useRef('');
  const colStore = useRef<WaveCols | null>(null);
  const colCache = useRef<{ key: string; cols: WaveCols } | null>(null);

  const paint = (ctx: CanvasRenderingContext2D, w: number, h: number, ratio: number) => {
    const s = state.current;
    const pyr = s.pyramid ?? fallbackPyramid;
    const playedRaw = s.progress();
    const played = Math.max(0, Math.min(1, Number.isFinite(playedRaw) ? playedRaw : 0));
    const seconds = Math.max(0, s.duration());
    const hasWave = Boolean(pyr && pyr.levels.length > 0 && pyr.levels[0].count > 0);
    const frameKey = `${w}:${h}:${ratio}:${played.toFixed(5)}:${s.color}:${s.artColor}:${s.loadingProgress}:${hasWave ? pyr!.levels[0].count : 0}`;
    if (lastFrame.current === frameKey) return false;
    lastFrame.current = frameKey;

    paintBackdrop(ctx, w, h, s);
    if (!hasWave || seconds <= 0) {
      paintStatus(ctx, w, h, s, 0);
      lastFrame.current = '';
      return true;
    }

    const activePyramid = pyr!;
    const mid = h / 2;
    const amp = Math.max(4, h / 2 - 5);
    const level = selectLevel(activePyramid, (w / seconds) * Math.max(1, ratio));
    const colsPerSec = level.columnsPerSecond;
    const colsPerCss = colsPerSec / (w / seconds);

    const detail = s.overlay?.();
    if (s.showGrid && detail) {
      drawBeatGrid(ctx, w, h, 0, h, detail, seconds / 2, w / seconds, 0.45, true, true);
      drawLoop(ctx, w, h, detail, (time) => (time / seconds) * w);
      drawIntroOutro(ctx, w, h, detail, (time) => (time / seconds) * w);
    }

    // Overview columns are static for a given track/size: cache them and redraw
    // only the moving progress mask while the deck plays.
    const n = Math.max(2, Math.ceil(w));
    const cache = colCache.current;
    const cacheKey = `${w}:${ratio}:${seconds}:${level.columnsPerSecond}`;
    let cols: WaveCols;
    if (cache && cache.key === cacheKey) {
      cols = cache.cols;
    } else {
      cols = ensureCols(colStore, n);
      const { low: cLow, mid: cMid, high: cHigh, rms: cRms, top: cTop, bot: cBot } = cols;
      for (let i = 0; i <= n; i += 1) {
        const v = sampleAt(level, (i / n) * w, w, seconds, colsPerCss);
        cLow[i] = v.low;
        cMid[i] = v.mid;
        cHigh[i] = v.high;
        cRms[i] = v.rms;
        cTop[i] = Math.max(-1, Math.min(1, v.max));
        cBot[i] = Math.max(-1, Math.min(1, -v.min));
      }
      colCache.current = { key: cacheKey, cols };
    }
    const { low: cLow, mid: cMid, high: cHigh, rms: cRms, top: cTop, bot: cBot } = cols;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexToRgba(s.color, 0.14);
    fillPeaksArr(ctx, mid, amp * 1.04, cTop, cBot);
    ctx.fillStyle = 'rgba(47,125,255,0.5)';
    fillEnvelopeArr(ctx, mid, amp, cLow, 0.95);
    ctx.fillStyle = 'rgba(255,122,26,0.5)';
    fillEnvelopeArr(ctx, mid, amp, cMid, 0.86);
    ctx.fillStyle = 'rgba(255,241,226,0.42)';
    fillEnvelopeArr(ctx, mid, amp, cHigh, 0.68);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = hexToRgba(s.color, 0.42);
    fillPeaksArr(ctx, mid, amp, cTop, cBot);
    ctx.fillStyle = 'rgba(6,11,20,0.2)';
    fillEnvelopeArr(ctx, mid, amp * 0.48, cRms);
    ctx.restore();

    if (s.showGrid && detail) {
      drawBeatGrid(ctx, w, h, 0, h, detail, seconds / 2, w / seconds, 1, false, true);
      detail.memory.forEach((time) => {
        const x = (time / seconds) * w;
        ctx.fillStyle = 'rgba(230,240,255,0.72)';
        ctx.fillRect(Math.round(x), 0, 1, h);
      });
      detail.cues.forEach((cue, index) => {
        const x = (cue.time / seconds) * w;
        ctx.fillStyle = cue.color;
        ctx.fillRect(Math.round(x), 0, 2, h);
        if (h >= 28) {
          ctx.beginPath();
          ctx.moveTo(x - 1, 0);
          ctx.lineTo(x + 15, 0);
          ctx.lineTo(x + 15, 9);
          ctx.lineTo(x - 1, 9);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = 'rgba(4,8,14,0.92)';
          ctx.font = '800 8px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(index + 1), Math.min(w - 8, x + 7), 5);
        }
      });
    }

    const px = Math.round(played * w);
    ctx.fillStyle = 'rgba(4,8,16,0.56)';
    ctx.fillRect(0, 0, px, h);
    ctx.save();
    if (!isLiteMode()) {
      ctx.shadowColor = 'rgba(255,255,255,0.8)';
      ctx.shadowBlur = 8;
    }
    ctx.fillStyle = '#e7ece4';
    ctx.fillRect(Math.max(0, Math.min(w - 2, px - 1)), 0, 2, h);
    ctx.restore();

    if (s.loadingProgress !== null) {
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      ctx.fillRect(0, h - 2, w, 2);
      ctx.fillStyle = MID_COLOR;
      ctx.fillRect(0, h - 2, w * Math.max(0, Math.min(1, s.loadingProgress)), 2);
    }
    return true;
  };

  const { canvas, wake } = useWaveCanvas(paint, restartKey);

  return (
    <canvas
      ref={canvas}
      className="dj2-wave-canvas"
      style={height ? { height } : undefined}
      onClick={(event) => {
        if (!onSeek) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek((event.clientX - rect.left) / Math.max(1, rect.width));
        wake.current();
      }}
    />
  );
}

function sampleAt(level: WaveLevel, x: number, w: number, seconds: number, colsPerCss: number) {
  const time = (x / Math.max(1, w)) * seconds;
  const pos = time * level.columnsPerSecond;
  const from = pos;
  const to = pos + Math.max(0.5, colsPerCss);
  if (to - from > 1.5) return levelRange(level, from, to);
  return interpolateLevel(level, pos);
}

function drawLoop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  detail: WaveOverlay,
  xForTime: (time: number) => number,
) {
  if (!detail.loop) return;
  const x0 = xForTime(detail.loop.inn);
  const x1 = xForTime(detail.loop.out);
  if (x1 < 0 || x0 > w) return;
  const left = Math.max(0, x0);
  const right = Math.min(w, x1);
  ctx.fillStyle = 'rgba(255,170,60,0.16)';
  ctx.fillRect(left, 0, Math.max(1, right - left), h);
  ctx.fillStyle = 'rgba(255,170,60,0.9)';
  ctx.fillRect(Math.round(x0), 0, 2, h);
  ctx.fillRect(Math.round(x1) - 2, 0, 2, h);
}

function drawIntroOutro(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  detail: WaveOverlay,
  xForTime: (time: number) => number,
) {
  const marks: [number | undefined, string][] = [
    [detail.intro, 'INTRO'],
    [detail.outro, 'OUTRO'],
  ];
  marks.forEach(([time, label]) => {
    if (!time || time <= 0) return;
    const x = xForTime(time);
    if (x < -40 || x > w + 40) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(106,174,255,0.85)';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, h);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(106,174,255,0.92)';
    ctx.font = '700 8px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(label, Math.max(2, Math.min(w - 36, x + 4)), h - 12);
  });
}

function drawBeatGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  waveTop: number,
  waveBottom: number,
  detail: WaveOverlay,
  centerTime: number,
  pixelsPerSecond: number,
  alpha: number,
  background: boolean,
  overview = false,
) {
  if (!(detail.bpm > 0)) return;
  const left = overview ? 0 : xToTime(0, centerTime, pixelsPerSecond, w);
  const right = overview ? Number.MAX_SAFE_INTEGER : xToTime(w, centerTime, pixelsPerSecond, w);
  const from = overview ? 0 : left - 2;
  const to = overview ? detail.bpm > 0 && detail.downbeat >= 0 ? trackEndGuess(detail, w, pixelsPerSecond) : right : right + 2;
  const barPx = (60 / detail.bpm) * 4 * pixelsPerSecond;
  const beatPx = (60 / detail.bpm) * pixelsPerSecond;
  const span = to - from;

  if (overview || barPx < 16) {
    // Overview or far zoom: bar ticks only, and skip bars when they are too dense.
    let step = 1;
    if (overview) {
      const barsTotal = Math.max(1, span / ((60 / detail.bpm) * 4));
      step = Math.max(1, Math.ceil(64 / barsTotal));
    } else if (barPx < 4) {
      step = 8;
    } else if (barPx < 9) {
      step = 4;
    } else if (barPx < 18) {
      step = 2;
    }
    const lines = barLines(from, to, detail.bpm, detail.downbeat).filter((line) => (line.bar - 1) % step === 0);
    lines.forEach((line) => {
      const x = timeToX(line.time, centerTime, pixelsPerSecond, w);
      if (x < -20 || x > w + 20) return;
      if (!overview) {
        ctx.fillStyle = `rgba(190,215,255,${0.2 * alpha})`;
        ctx.fillRect(Math.round(x), waveTop, 1, waveBottom - waveTop);
        if (step <= 2 && barPx >= 9) {
          ctx.fillStyle = `rgba(190,215,255,${0.5 * alpha})`;
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'top';
          ctx.fillText(String(line.bar), Math.round(x) + 3, waveTop + 2);
        }
      } else {
        ctx.fillStyle = `rgba(190,215,255,${0.22 * alpha})`;
        ctx.fillRect(Math.round(x), 0, 1, h);
      }
    });
    return;
  }

  const lines = beatLines(from, to, detail.bpm, detail.downbeat);
  lines.forEach((line) => {
    const x = timeToX(line.time, centerTime, pixelsPerSecond, w);
    if (x < -20 || x > w + 20) return;
    if (line.isBar) {
      ctx.fillStyle = `rgba(200,222,255,${0.24 * alpha})`;
      ctx.fillRect(Math.round(x), waveTop, 1, waveBottom - waveTop);
      if (!background && barPx >= 26) {
        ctx.fillStyle = `rgba(200,222,255,${0.62 * alpha})`;
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(String(line.bar), Math.round(x) + 3, waveTop + 1);
      }
    } else {
      ctx.fillStyle = `rgba(180,205,245,${(background ? 0.1 : 0.16) * alpha})`;
      ctx.fillRect(Math.round(x), waveTop, 1, waveBottom - waveTop);
      if (!background && beatPx >= 34) {
        ctx.fillStyle = `rgba(180,205,245,${0.42 * alpha})`;
        ctx.font = '600 8px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(String(line.beatInBar), Math.round(x), waveTop + 2);
      }
    }
  });
}

/** Estimate a track end for overview grids: the probe width is always the full track. */
function trackEndGuess(detail: WaveOverlay, w: number, pixelsPerSecond: number): number {
  // The caller passes pixelsPerSecond = w / seconds in overview mode.
  const seconds = pixelsPerSecond > 0 ? w / pixelsPerSecond : 0;
  return detail.bpm > 0 ? seconds : 0;
}
