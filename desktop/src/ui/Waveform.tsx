import React, { useEffect, useRef } from 'react';

interface WaveformProps {
  peaks: Float32Array | null;
  color: string;
  /** Fraction 0..1 of the track that has played. */
  progress: () => number;
  duration: () => number;
  mode: 'scroll' | 'overview';
  onSeek?: (fraction: number) => void;
  emptyLabel?: string;
}

const WINDOW_SECONDS = 7;

export function Waveform({ peaks, color, progress, duration, mode, onSeek, emptyLabel = 'NO TRACK LOADED' }: WaveformProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const state = useRef({ peaks, color, progress, duration, mode, emptyLabel });
  state.current = { peaks, color, progress, duration, mode, emptyLabel };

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

function paint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  s: { peaks: Float32Array | null; color: string; progress: () => number; duration: () => number; mode: 'scroll' | 'overview'; emptyLabel: string },
) {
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

  if (s.mode === 'overview') {
    const step = Math.max(1, Math.floor(w / 220));
    for (let x = 0; x < w; x += step) {
      const from = Math.floor((x / w) * n);
      const to = Math.max(from + 1, Math.floor(((x + step) / w) * n));
      let amp = 0;
      for (let i = from; i < to && i < n; i += 1) amp = Math.max(amp, peaks[i]);
      const bar = Math.max(1, amp * (h - 4));
      ctx.globalAlpha = x / w <= played ? 1 : 0.32;
      ctx.fillStyle = s.color;
      ctx.fillRect(x, mid - bar / 2, step - 1, bar);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.round(played * w), 0, 2, h);
    return;
  }

  const seconds = s.duration();
  const perSecond = seconds > 0 ? n / seconds : n / 240;
  const visible = Math.max(20, perSecond * WINDOW_SECONDS);
  const center = played * n;
  const barWidth = w / visible;
  for (let i = 0; i < visible; i += 1) {
    const index = Math.floor(center - visible / 2 + i);
    if (index < 0 || index >= n) continue;
    const x = i * barWidth;
    const bar = Math.max(1, peaks[index] * (h - 6));
    const past = index <= center;
    ctx.globalAlpha = past ? 0.42 : 1;
    ctx.fillStyle = s.color;
    ctx.fillRect(x, mid - bar / 2, Math.max(1, barWidth - 0.6), bar);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#fff';
  ctx.fillRect(Math.round(w / 2) - 1, 0, 2, h);
  const glow = ctx.createLinearGradient(w / 2 - 24, 0, w / 2 + 24, 0);
  glow.addColorStop(0, 'rgba(255,255,255,0)');
  glow.addColorStop(0.5, 'rgba(255,255,255,0.10)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(w / 2 - 24, 0, 48, h);
}
