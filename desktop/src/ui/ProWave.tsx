import React, { useEffect, useRef } from 'react';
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

/** Full-track stacked waveform in the deck colour. Played part is dimmed; beat grid and cues are drawn. */
export function StackWave({ peaks, bands = null, color, progress, duration, overlay, emptyLabel = 'NO TRACK LOADED', onSeek }: BaseProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ peaks, bands, color, progress, duration, overlay, emptyLabel });
  state.current = { peaks, bands, color, progress, duration, overlay, emptyLabel };

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const el = canvas.current;
      if (el) {
        const ratio = window.devicePixelRatio || 1;
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (w > 0 && h > 0) {
          if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
            el.width = Math.round(w * ratio);
            el.height = Math.round(h * ratio);
          }
          const ctx = el.getContext('2d');
          if (ctx) {
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            paintStack(ctx, w, h, state.current);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvas}
      className="dj2-wave-canvas"
      onClick={(event) => {
        if (!onSeek) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek((event.clientX - rect.left) / rect.width);
      }}
    />
  );
}

/** Zoomed 8-second scrolling waveform: lows red, mids blue, highs green, white centre playhead. */
export function ScrollWave({ peaks, bands = null, color, progress, duration, overlay, emptyLabel = 'DROP TRACK', onSeek }: BaseProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ peaks, bands, color, progress, duration, overlay, emptyLabel });
  state.current = { peaks, bands, color, progress, duration, overlay, emptyLabel };

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const el = canvas.current;
      if (el) {
        const ratio = window.devicePixelRatio || 1;
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (w > 0 && h > 0) {
          if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
            el.width = Math.round(w * ratio);
            el.height = Math.round(h * ratio);
          }
          const ctx = el.getContext('2d');
          if (ctx) {
            ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
            paintScroll(ctx, w, h, state.current);
          }
        }
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvas}
      className="dj2-wave-canvas"
      onClick={(event) => {
        if (!onSeek) return;
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek((event.clientX - rect.left) / rect.width);
      }}
    />
  );
}

type PaintState = {
  peaks: Float32Array | null;
  bands: WaveBands;
  color: string;
  progress: () => number;
  duration: () => number;
  overlay?: () => WaveOverlay;
  emptyLabel: string;
};

function paintStack(ctx: CanvasRenderingContext2D, w: number, h: number, s: PaintState) {
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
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

  const played = Math.max(0, Math.min(1, s.progress()));
  const n = peaks.length;
  const seconds = s.duration();
  const detail = s.overlay?.();
  const step = Math.max(1, Math.floor(w / 420));

  for (let x = 0; x < w; x += step) {
    const from = Math.floor((x / w) * n);
    const to = Math.max(from + 1, Math.floor(((x + step) / w) * n));
    let amp = 0;
    for (let i = from; i < to && i < n; i += 1) amp = Math.max(amp, peaks[i] || 0);
    const bar = Math.max(1, amp * (h - 8));
    const past = x / w <= played;
    ctx.globalAlpha = past ? 0.4 : 1;
    ctx.fillStyle = s.color;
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

  // Centre playhead line with a small cap.
  const px = Math.round(played * w);
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(px - 2, 0, 5, h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(px, 0, 2, h);
}

function paintScroll(ctx: CanvasRenderingContext2D, w: number, h: number, s: PaintState) {
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  ctx.fillStyle = '#05070a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.moveTo(0, mid + 0.5);
  ctx.lineTo(w, mid + 0.5);
  ctx.stroke();

  const peaks = s.peaks;
  if (!peaks || peaks.length === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.font = '600 9px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.emptyLabel, w / 2, mid);
    return;
  }

  const played = Math.max(0, Math.min(1, s.progress()));
  const n = peaks.length;
  const seconds = s.duration();
  const detail = s.overlay?.();
  const perSecond = seconds > 0 ? n / seconds : n / 240;
  const visible = Math.max(24, perSecond * 8);
  const center = played * n;
  const barWidth = w / visible;
  const bands = s.bands;

  for (let i = 0; i < visible; i += 1) {
    const index = Math.floor(center - visible / 2 + i);
    if (index < 0 || index >= n) continue;
    const x = i * barWidth;
    const past = index <= center;
    const alpha = past ? 0.38 : 1;
    const width = Math.max(1, barWidth - 0.5);
    if (!bands) {
      const amp = peaks[index] || 0;
      const bar = Math.max(1, amp * (h - 10));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.fillRect(x, mid - bar / 2, width, bar);
      continue;
    }
    // 3-band colour: lows red (widest), mids blue, highs green (drawn on top).
    const layers: [number, string, number][] = [
      [bands.low[index] || 0, '#ff3b4e', 0.95],
      [bands.mid[index] || 0, '#3d8bff', 0.82],
      [bands.high[index] || 0, '#35e07a', 0.68],
    ];
    layers.forEach(([amp, color, scale]) => {
      const bar = Math.max(1, amp * (h - 10) * scale);
      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = color;
      ctx.fillRect(x, mid - bar / 2, width, bar);
    });
  }
  ctx.globalAlpha = 1;

  if (detail && seconds > 0) {
    const xForTime = (time: number) => ((time / seconds) * n - (center - visible / 2)) * barWidth;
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
}
