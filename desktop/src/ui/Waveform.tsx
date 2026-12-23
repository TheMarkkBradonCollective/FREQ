import React, { useEffect, useRef } from 'react';

export type WaveBands = { low: Float32Array; mid: Float32Array; high: Float32Array } | null;

export type WaveOverlay = {
  cues: { time: number; color: string }[];
  memory: number[];
  loop: { inn: number; out: number } | null;
  bpm: number;
  downbeat: number;
  /** Optional analysed intro / outro cue times in seconds. */
  intro?: number;
  outro?: number;
};

interface WaveformProps {
  peaks: Float32Array | null;
  bands?: WaveBands;
  color: string;
  /** Fraction 0..1 of the track that has played. */
  progress: () => number;
  duration: () => number;
  mode: 'scroll' | 'overview';
  onSeek?: (fraction: number) => void;
  emptyLabel?: string;
  overlay?: () => WaveOverlay;
}

const WINDOW_SECONDS = 8;

export function Waveform({ peaks, bands = null, color, progress, duration, mode, onSeek, emptyLabel = 'NO TRACK LOADED', overlay }: WaveformProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ peaks, bands, color, progress, duration, mode, emptyLabel, overlay });
  state.current = { peaks, bands, color, progress, duration, mode, emptyLabel, overlay };

  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const el = canvas.current;
      if (el) {
        const ratio = window.devicePixelRatio || 1;
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) {
          el.width = Math.round(w * ratio);
          el.height = Math.round(h * ratio);
        }
        const ctx = el.getContext('2d');
        if (ctx && w > 0 && h > 0) {
          ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
          paint(ctx, w, h, state.current);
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
      className={`wave wave-${mode}`}
      onClick={(event) => {
        if (!onSeek || mode !== 'overview') return;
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
  mode: 'scroll' | 'overview';
  emptyLabel: string;
  overlay?: () => WaveOverlay;
};

function paint(ctx: CanvasRenderingContext2D, w: number, h: number, s: PaintState) {
  ctx.clearRect(0, 0, w, h);
  const mid = h / 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, mid + 0.5);
  ctx.lineTo(w, mid + 0.5);
  ctx.stroke();

  const peaks = s.peaks;
  if (!peaks || peaks.length === 0) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.font = '600 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.emptyLabel, w / 2, mid);
    return;
  }

  const played = s.progress();
  const n = peaks.length;
  const seconds = s.duration();
  const detail = s.overlay?.();

  if (s.mode === 'overview') {
    drawOverview(ctx, w, h, mid, peaks, s.bands, s.color, played, n);
    if (detail && seconds > 0) drawOverviewMarks(ctx, w, h, seconds, detail);
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.round(played * w), 0, 2, h);
    return;
  }

  const perSecond = seconds > 0 ? n / seconds : n / 240;
  const visible = Math.max(20, perSecond * WINDOW_SECONDS);
  const center = played * n;
  const barWidth = w / visible;
  for (let i = 0; i < visible; i += 1) {
    const index = Math.floor(center - visible / 2 + i);
    if (index < 0 || index >= n) continue;
    const x = i * barWidth;
    const past = index <= center;
    drawColumn(ctx, x, mid, h, barWidth, past ? 0.45 : 1, s.bands, peaks, index, s.color);
  }
  if (detail && seconds > 0) {
    const xForTime = (time: number) => {
      const index = (time / seconds) * n;
      return (index - (center - visible / 2)) * barWidth;
    };
    drawScrollMarks(ctx, w, h, xForTime, detail, played * seconds);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.fillRect(Math.round(w / 2) - 1, 0, 2, h);
}

function drawColumn(
  ctx: CanvasRenderingContext2D,
  x: number,
  mid: number,
  h: number,
  barWidth: number,
  alpha: number,
  bands: WaveBands,
  peaks: Float32Array,
  index: number,
  color: string,
) {
  const width = Math.max(1, barWidth - 0.6);
  if (!bands) {
    const bar = Math.max(1, peaks[index] * (h - 6));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x, mid - bar / 2, width, bar);
    return;
  }
  const layers: [number, string][] = [
    [bands.low[index] || 0, '#adc899'],
    [bands.mid[index] || 0, '#adc899'],
    [bands.high[index] || 0, '#dbe6d3'],
  ];
  layers.forEach(([amp, layer]) => {
    const bar = Math.max(1, amp * (h - 6));
    ctx.globalAlpha = alpha * (layer === '#dbe6d3' ? 0.9 : 0.85);
    ctx.fillStyle = layer;
    ctx.fillRect(x, mid - bar / 2, width, bar);
  });
}

function drawOverview(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  mid: number,
  peaks: Float32Array,
  bands: WaveBands,
  color: string,
  played: number,
  n: number,
) {
  const step = Math.max(1, Math.floor(w / 280));
  for (let x = 0; x < w; x += step) {
    const from = Math.floor((x / w) * n);
    const to = Math.max(from + 1, Math.floor(((x + step) / w) * n));
    let low = 0;
    let midAmp = 0;
    let high = 0;
    let amp = 0;
    for (let i = from; i < to && i < n; i += 1) {
      amp = Math.max(amp, peaks[i]);
      if (bands) {
        low = Math.max(low, bands.low[i] || 0);
        midAmp = Math.max(midAmp, bands.mid[i] || 0);
        high = Math.max(high, bands.high[i] || 0);
      }
    }
    const past = x / w <= played ? 1 : 0.38;
    if (!bands) {
      const bar = Math.max(1, amp * (h - 4));
      ctx.globalAlpha = past;
      ctx.fillStyle = color;
      ctx.fillRect(x, mid - bar / 2, step - 1, bar);
    } else {
      ([
        [low, '#adc899'],
        [midAmp, '#adc899'],
        [high, '#dbe6d3'],
      ] as [number, string][]).forEach(([value, layer]) => {
        const bar = Math.max(1, value * (h - 4));
        ctx.globalAlpha = past * 0.9;
        ctx.fillStyle = layer;
        ctx.fillRect(x, mid - bar / 2, Math.max(1, step - 1), bar);
      });
    }
  }
}

function drawOverviewMarks(ctx: CanvasRenderingContext2D, w: number, h: number, seconds: number, detail: WaveOverlay) {
  ctx.globalAlpha = 1;
  if (detail.loop) {
    const x0 = (detail.loop.inn / seconds) * w;
    const x1 = (detail.loop.out / seconds) * w;
    ctx.fillStyle = 'rgba(255, 210, 60, 0.16)';
    ctx.fillRect(x0, 0, Math.max(2, x1 - x0), h);
  }
  if (detail.bpm > 0) {
    const beat = 60 / detail.bpm;
    const spacing = (beat / seconds) * w;
    const step = spacing < 4 ? beat * 4 : beat;
    for (let time = detail.downbeat; time < seconds; time += step) {
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(Math.round((time / seconds) * w), 0, 1, h);
    }
  }
  detail.memory.forEach((time) => {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillRect(Math.round((time / seconds) * w), 0, 1, h);
  });
  detail.cues.forEach((cue) => {
    const x = Math.round((cue.time / seconds) * w);
    ctx.fillStyle = cue.color;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 5, 0);
    ctx.lineTo(x, 6);
    ctx.fill();
  });
}

function drawScrollMarks(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  xForTime: (time: number) => number,
  detail: WaveOverlay,
  centerTime: number,
) {
  ctx.globalAlpha = 1;
  if (detail.loop) {
    const x0 = xForTime(detail.loop.inn);
    const x1 = xForTime(detail.loop.out);
    ctx.fillStyle = 'rgba(255, 210, 60, 0.14)';
    ctx.fillRect(x0, 0, x1 - x0, h);
  }
  if (detail.bpm > 0) {
    const beat = 60 / detail.bpm;
    const from = centerTime - WINDOW_SECONDS;
    const to = centerTime + WINDOW_SECONDS;
    let time = detail.downbeat + Math.ceil((from - detail.downbeat) / beat) * beat;
    for (; time < to; time += beat) {
      const x = xForTime(time);
      if (x < -2 || x > w + 2) continue;
      const bar = Math.round((time - detail.downbeat) / beat);
      ctx.fillStyle = bar % 4 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)';
      ctx.fillRect(Math.round(x), 0, 1, h);
    }
  }
  const mark = (time: number, color: string) => {
    const x = xForTime(time);
    if (x < -8 || x > w + 8) return;
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), 0, 2, h);
  };
  detail.memory.forEach((time) => mark(time, 'rgba(255,255,255,0.55)'));
  detail.cues.forEach((cue) => mark(cue.time, cue.color));
}
