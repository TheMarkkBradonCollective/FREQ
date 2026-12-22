import React, { useEffect, useMemo, useRef } from 'react';
import type { WaveBands, WaveOverlay } from './Waveform';

type BaseProps = {
  peaks: Float32Array | null;
  bands?: WaveBands;
  color: string;
  progress: () => number;
  duration: () => number;
  overlay?: () => WaveOverlay;
  emptyLabel?: string;
  onSeek?: (fraction: number) => void;
};

type PaintState = {
  peaks: Float32Array | null;
  bands: WaveBands;
  color: string;
  progress: () => number;
  duration: () => number;
  overlay?: () => WaveOverlay;
  emptyLabel: string;
};

type Layer = {
  bright: HTMLCanvasElement;
  w: number;
  h: number;
  pw: number;
  ph: number;
  peaks: Float32Array | null;
  low: Float32Array | null;
  mid: Float32Array | null;
  high: Float32Array | null;
  color: string;
  overlay: PaintState['overlay'];
};

function makeCanvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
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
    const IDLE_LIMIT = 18;
    const frame = () => {
      raf = 0;
      if (document.hidden) {
        stopped = true;
        return;
      }
      const el = canvas.current;
      if (!el) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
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
    const wake = () => {
      stopped = false;
      idle = 0;
      if (!raf && !document.hidden) raf = requestAnimationFrame(frame);
    };
    wakeRef.current = wake;
    wake();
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
    };
  }, [restartKey]);

  return { canvas, wake: wakeRef };
}

const useRestartKey = (peaks: Float32Array | null, bands: WaveBands, color: string, overlay: ((...args: never[]) => unknown) | undefined) =>
  useMemo(() => ({ peaks, low: bands?.low, mid: bands?.mid, high: bands?.high, color, overlay }), [peaks, bands, color, overlay]);

/** Full-track stacked waveform in the deck colour. Played part is dimmed; beat grid and cues are drawn. */
export function StackWave({ peaks, bands = null, color, progress, duration, overlay, emptyLabel = 'NO TRACK LOADED', onSeek }: BaseProps) {
  const state = useRef<PaintState>({ peaks, bands, color, progress, duration, overlay, emptyLabel });
  state.current = { peaks, bands, color, progress, duration, overlay, emptyLabel };
  const layer = useRef<Layer | null>(null);
  const lastProgress = useRef(-1);
  const restartKey = useRestartKey(peaks, bands, color, overlay);

  const paint = (ctx: CanvasRenderingContext2D, w: number, h: number, ratio: number) => {
    const s = state.current;
    const pw = Math.round(w * ratio);
    const ph = Math.round(h * ratio);
    const current = layer.current;
    const play = Math.max(0, Math.min(1, s.progress()));
    const dirty = !current
      || current.w !== w || current.h !== h || current.pw !== pw || current.ph !== ph
      || current.peaks !== s.peaks || current.color !== s.color || current.overlay !== s.overlay
      || current.low !== (s.bands?.low ?? null) || current.mid !== (s.bands?.mid ?? null) || current.high !== (s.bands?.high ?? null);
    if (dirty) {
      const bright = makeCanvas(pw, ph);
      const bctx = bright.getContext('2d', { alpha: false });
      if (!bctx) return false;
      bctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paintStackLayer(bctx, w, h, s, 1);
      layer.current = {
        bright, w, h, pw, ph,
        peaks: s.peaks, color: s.color, overlay: s.overlay,
        low: s.bands?.low ?? null, mid: s.bands?.mid ?? null, high: s.bands?.high ?? null,
      };
      lastProgress.current = -1;
    }
    if (!dirty && play === lastProgress.current) return false;
    lastProgress.current = play;
    const cached = layer.current;
    if (!cached) return false;
    // One cached-layer blit per frame; the played part is dimmed with a single rect.
    ctx.drawImage(cached.bright, 0, 0, w, h);
    const px = Math.round(play * w);
    const dimmed = Math.min(w, Math.max(0, px));
    if (dimmed > 0) {
      ctx.fillStyle = 'rgba(4,6,10,0.55)';
      ctx.fillRect(0, 0, dimmed, h);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(px - 2, 0, 5, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(px, 0, 2, h);
    return true;
  };

  const { canvas, wake } = useWaveCanvas(paint, restartKey);

  return (
    <canvas
      ref={canvas}
      className="dj2-wave-canvas"
      onClick={(event) => {
        if (!onSeek) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek((event.clientX - rect.left) / rect.width);
        wake.current();
      }}
    />
  );
}

/** Zoomed 8-second scrolling waveform: lows red, mids blue, highs green, white centre playhead. */
export function ScrollWave({ peaks, bands = null, color, progress, duration, overlay, emptyLabel = 'DROP TRACK', onSeek }: BaseProps) {
  const state = useRef<PaintState>({ peaks, bands, color, progress, duration, overlay, emptyLabel });
  state.current = { peaks, bands, color, progress, duration, overlay, emptyLabel };
  const strip = useRef<{ key: string; bright: HTMLCanvasElement; ratio: number; barPx: number; height: number } | null>(null);
  const lastFrame = useRef('');
  const restartKey = useRestartKey(peaks, bands, color, overlay);

  const paint = (ctx: CanvasRenderingContext2D, w: number, h: number, ratio: number) => {
    const s = state.current;
    const full = makeScrollStrip(s, w, h, ratio, strip);
    if (!full) {
      const key = `empty:${w}:${h}:${s.emptyLabel}`;
      if (lastFrame.current === key) return false;
      lastFrame.current = key;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#05070a';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.font = '600 9px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.emptyLabel, w / 2, h / 2);
      return true;
    }
    const played = Math.max(0, Math.min(1, s.progress()));
    const n = s.peaks!.length;
    const seconds = s.duration();
    const perSecond = seconds > 0 ? n / seconds : n / 240;
    const visible = Math.max(24, perSecond * 8);
    const center = played * n;
    const frameKey = `${w}:${h}:${ratio}:${played.toFixed(5)}:${full.key}`;
    if (lastFrame.current === frameKey) return false;
    lastFrame.current = frameKey;

    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, w, h);
    // One 1:1 source-rect blit of the cached strip. Copying only the visible columns
    // keeps the rasteriser fast; the played side is dimmed with one rect.
    const barCss = w / visible;
    const stripW = full.bright.width;
    const stripH = full.bright.height;
    const sw = Math.min(stripW, Math.round(w * ratio));
    const rawSx = Math.round((center - visible / 2) * barCss * ratio);
    const sx = Math.max(0, Math.min(stripW - sw, rawSx));
    const destX = (sx - rawSx) / ratio;
    const destW = sw / ratio;
    if (sw > 0 && stripH > 0) {
      ctx.drawImage(full.bright, sx, 0, sw, stripH, destX, 0, destW, h);
      ctx.fillStyle = 'rgba(3,5,9,0.52)';
      ctx.fillRect(0, 0, Math.round(w / 2) - 1, h);
    }

    const detail = s.overlay?.();
    if (detail && seconds > 0) {
      const xForTime = (time: number) => ((time / seconds) * n - (center - visible / 2)) * barCss;
      if (detail.loop) {
        const x0 = xForTime(detail.loop.inn);
        const x1 = xForTime(detail.loop.out);
        ctx.fillStyle = 'rgba(255, 196, 64, 0.16)';
        ctx.fillRect(x0, 0, Math.max(2, x1 - x0), h);
        ctx.fillStyle = 'rgba(255, 196, 64, 0.9)';
        ctx.fillRect(x0, 0, 1, h);
        ctx.fillRect(x1, 0, 1, h);
      }
      if (detail.bpm > 0) {
        const beat = 60 / detail.bpm;
        const current = played * seconds;
        const from = current - 4;
        const to = current + 4;
        let k = Math.ceil((from - detail.downbeat) / beat);
        for (let time = detail.downbeat + k * beat; time <= to; time += beat, k += 1) {
          const x = xForTime(time);
          const isBar = k % 4 === 0;
          ctx.fillStyle = isBar ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.2)';
          ctx.fillRect(Math.round(x), 0, 1, isBar ? h : h * 0.5);
        }
      }
      detail.cues.forEach((cue) => {
        const x = xForTime(cue.time);
        if (x < -4 || x > w + 4) return;
        ctx.fillStyle = cue.color;
        ctx.fillRect(Math.round(x), 0, 2, h);
      });
      detail.memory.forEach((time) => {
        const x = xForTime(time);
        if (x < -2 || x > w + 2) return;
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.fillRect(Math.round(x), 0, 1, h);
      });
    }

    // Centre playhead.
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(Math.round(w / 2) - 2, 0, 5, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(w / 2) - 1, 0, 2, h);
    return true;
  };

  const { canvas, wake } = useWaveCanvas(paint, restartKey);

  return (
    <canvas
      ref={canvas}
      className="dj2-wave-canvas"
      onClick={(event) => {
        if (!onSeek) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek((event.clientX - rect.left) / rect.width);
        wake.current();
      }}
    />
  );
}

const EMPTY_WAVE: WaveBands = null;

type StripCache = {
  current: { key: string; bright: HTMLCanvasElement; ratio: number; barPx: number; height: number } | null;
};

/** Render the whole zoomed waveform strip once per track/size change. */
function makeScrollStrip(s: PaintState, w: number, h: number, ratio: number, cache: StripCache) {
  const peaks = s.peaks;
  if (!peaks || peaks.length === 0) return null;
  const n = peaks.length;
  const seconds = s.duration();
  const perSecond = seconds > 0 ? n / seconds : n / 240;
  const visible = Math.max(24, perSecond * 8);
  const barCss = w / visible;
  const key = `${n}|${s.color}|${s.bands?.low.length ?? 0}|${w}|${h}|${ratio}|${seconds}`;
  const cached = cache.current;
  if (cached && cached.key === key) return cached;
  const barPx = barCss * ratio;
  const width = Math.max(1, Math.ceil(n * barPx));
  const height = Math.round(h * ratio);
  const bright = makeCanvas(width, height);
  const bctx = bright.getContext('2d', { alpha: false });
  if (!bctx) return null;
  const bands = s.bands ?? EMPTY_WAVE;
  const draw = (ctx: CanvasRenderingContext2D, waveAlpha: number) => {
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, width, height);
    const mid = height / 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(0, mid + 0.5);
    ctx.lineTo(width, mid + 0.5);
    ctx.stroke();
    const barW = Math.max(1, barPx - 0.5 * ratio);
    for (let i = 0; i < n; i += 1) {
      const x = i * barPx;
      ctx.globalAlpha = waveAlpha;
      if (!bands) {
        const amp = peaks[i] || 0;
        const bar = Math.max(1, amp * (height - 10 * ratio));
        ctx.fillStyle = s.color;
        ctx.fillRect(x, mid - bar / 2, barW, bar);
        continue;
      }
      const layers: [number, string, number][] = [
        [bands.low[i] || 0, '#ff3b4e', 0.95],
        [bands.mid[i] || 0, '#3d8bff', 0.82],
        [bands.high[i] || 0, '#35e07a', 0.68],
      ];
      layers.forEach(([amp, color, scale]) => {
        const bar = Math.max(1, amp * (height - 10 * ratio) * scale);
        ctx.fillStyle = color;
        ctx.globalAlpha = waveAlpha * 0.92;
        ctx.fillRect(x, mid - bar / 2, barW, bar);
      });
    }
    ctx.globalAlpha = 1;
  };
  draw(bctx, 1);
  cache.current = { key, bright, ratio, barPx, height };
  return cache.current;
}

function paintStackLayer(ctx: CanvasRenderingContext2D, w: number, h: number, s: PaintState, waveAlpha: number) {
  const mid = h / 2;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 0, w, h);

  const peaks = s.peaks;
  if (!peaks || peaks.length === 0) {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(0, mid + 0.5);
    ctx.lineTo(w, mid + 0.5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.font = '600 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.emptyLabel, w / 2, mid);
    return;
  }

  const n = peaks.length;
  const seconds = s.duration();
  const detail = s.overlay?.();
  const step = Math.max(1, Math.floor(w / 420));

  ctx.globalAlpha = waveAlpha;
  ctx.fillStyle = s.color;
  for (let x = 0; x < w; x += step) {
    const from = Math.floor((x / w) * n);
    const to = Math.max(from + 1, Math.floor(((x + step) / w) * n));
    let amp = 0;
    for (let i = from; i < to && i < n; i += 1) amp = Math.max(amp, peaks[i] || 0);
    const bar = Math.max(1, amp * (h - 8));
    ctx.fillRect(x, mid - bar / 2, Math.max(1, step - 1), bar);
  }
  ctx.globalAlpha = 1;

  if (detail && seconds > 0) {
    if (detail.loop) {
      const x0 = (detail.loop.inn / seconds) * w;
      const x1 = (detail.loop.out / seconds) * w;
      ctx.fillStyle = 'rgba(255, 196, 64, 0.2)';
      ctx.fillRect(x0, 0, Math.max(2, x1 - x0), h);
    }
    // Beat grid ticks: full height on each beat, brighter and taller on each bar (downbeat).
    if (detail.bpm > 0) {
      const beat = 60 / detail.bpm;
      const spacing = (beat / seconds) * w;
      const barBeats = 4;
      const mult = spacing < 3 ? 8 : spacing < 6 ? 4 : 1;
      let index = 0;
      for (let time = detail.downbeat; time <= seconds; time += beat * mult, index += 1) {
        if (time < 0) continue;
        const isBar = mult === 1 ? index % barBeats === 0 : true;
        ctx.fillStyle = isBar ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.11)';
        ctx.fillRect(Math.round((time / seconds) * w), isBar ? 0 : h * 0.28, 1, isBar ? h : h * 0.44);
      }
    }
    detail.memory.forEach((time) => {
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fillRect(Math.round((time / seconds) * w), 0, 1, h);
    });
    detail.cues.forEach((cue) => {
      const x = Math.round((cue.time / seconds) * w);
      ctx.fillStyle = cue.color;
      ctx.fillRect(x, 0, 2, h * 0.34);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 7, 0);
      ctx.lineTo(x, 7);
      ctx.fill();
    });
  }
}
