import React, { useEffect, useRef } from 'react';
import { isTransportPlaying, subscribeTransport } from './transportBus';
import { canvasDpr, isLiteMode } from '../perf';
import { meterGap, meterInset, meterPalette, type LightsLevel, type MeterPalette } from '../dj/lights';

interface MeterProps {
  read: () => number;
  horizontal?: boolean;
  className?: string;
  /** DJ desk LED bar: green, amber, then red segments. */
  rgb?: boolean;
  /** Desk lights level for the LED bar: Soft (dimmer, thinner) or Bright (1.4.13). */
  level?: LightsLevel;
}

const SEGMENTS = 24;
const LIT_COLORS = ['#8fae7b', '#8fae7b', '#8fae7b', '#8fae7b', '#8fae7b', '#8fae7b', '#b58f8f'];
const OFF_COLOR = '#121612';

function segmentColor(index: number, total: number, rgb: boolean, palette: MeterPalette): string {
  const at = index / Math.max(1, total - 1);
  if (rgb) {
    if (at < 0.6) return palette.green;
    if (at < 0.82) return palette.amber;
    return palette.red;
  }
  if (at < 0.62) return LIT_COLORS[0];
  if (at < 0.74) return LIT_COLORS[3];
  if (at < 0.84) return LIT_COLORS[4];
  if (at < 0.92) return LIT_COLORS[5];
  return LIT_COLORS[6];
}

/**
 * Segmented LED meter drawn on one canvas. Runs at ~30 fps only while the level
 * or peak hold moves; when idle it falls back to a 4 Hz poll and stops rAF.
 */
export function Meter({ read, horizontal = false, className = '', rgb = false, level = 'bright' }: MeterProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readRef = useRef(read);
  readRef.current = read;
  const drawRef = useRef<(value: number, held: number) => void>(() => undefined);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ctx = el.getContext('2d');
    if (!ctx) return;
    const palette = meterPalette(level);
    const softMeter = rgb && level === 'soft';
    const gap = rgb ? meterGap(level) : 1;
    const inset = rgb ? meterInset(level) : 0;
    let ratio = 1;
    let width = 0;
    let height = 0;
    const size = () => {
      ratio = canvasDpr();
      const nextW = Math.max(1, Math.round(el.clientWidth * ratio));
      const nextH = Math.max(1, Math.round(el.clientHeight * ratio));
      if (nextW !== el.width || nextH !== el.height) {
        el.width = nextW;
        el.height = nextH;
        width = el.clientWidth;
        height = el.clientHeight;
        drawRef.current(lastValue, lastHeld);
      }
    };
    let lastValue = 0;
    let lastHeld = 0;
    const draw = (value: number, held: number) => {
      lastValue = value;
      lastHeld = held;
      const w = Math.max(1, width);
      const h = Math.max(1, height);
      const painter = el.getContext('2d');
      if (!painter) return;
      painter.setTransform(ratio, 0, 0, ratio, 0, 0);
      painter.clearRect(0, 0, w, h);
      const lit = Math.round(Math.max(0, Math.min(1, value)) * SEGMENTS);
      const peakAt = Math.round(Math.max(0, Math.min(1, held)) * SEGMENTS);
      const span = (horizontal ? w : h) / SEGMENTS;
      for (let i = 0; i < SEGMENTS; i += 1) {
        const on = i < lit || (peakAt > 0 && i === Math.min(SEGMENTS - 1, peakAt - 1) && held > 0.01 && i >= lit);
        painter.fillStyle = on
          ? (i === peakAt - 1 && i >= lit ? (rgb ? palette.peak : '#e7ece4') : segmentColor(i, SEGMENTS, rgb, palette))
          : (rgb ? palette.off : OFF_COLOR);
        const start = i * span + (softMeter ? gap / 2 : 0);
        const len = Math.max(1, span - gap);
        if (horizontal) {
          painter.fillRect(start, inset, len, Math.max(1, h - inset * 2));
        } else {
          painter.fillRect(inset, h - start - len, Math.max(1, w - inset * 2), len);
        }
      }
    };
    drawRef.current = draw;
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => size()) : null;
    observer?.observe(el);
    // Initial paint so the meter shows its empty segments before audio starts.
    width = el.clientWidth;
    height = el.clientHeight;
    size();

    let raf = 0;
    let idleTimer = 0;
    let held = 0;
    let lastAt = 0;
    let lastDrawValue = -1;
    let lastDrawHeld = -1;
    const FRAME_MS = isLiteMode() ? 55 : 32;

    const stopRaf = () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };
    const tick = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      if (now - lastAt >= FRAME_MS) {
        lastAt = now;
        const value = readRef.current();
        held = Math.max(value, held - 0.016);
        if (Math.abs(value - lastDrawValue) > 0.002 || Math.abs(held - lastDrawHeld) > 0.002) {
          lastDrawValue = value;
          lastDrawHeld = held;
          draw(value, held);
        }
        // Sleep the rAF loop once the level has settled and no deck is playing.
        if (!isTransportPlaying() && value < 0.003 && held < 0.004) {
          idleTimer = window.setInterval(() => {
            if (document.hidden) return;
            const next = readRef.current();
            held = Math.max(next, held - 0.06);
            if (Math.abs(next - lastDrawValue) > 0.002 || Math.abs(held - lastDrawHeld) > 0.002) {
              lastDrawValue = next;
              lastDrawHeld = held;
              draw(next, held);
            }
            if (next > 0.003 || isTransportPlaying()) start();
          }, isLiteMode() ? 600 : 250);
          return;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (idleTimer) {
        window.clearInterval(idleTimer);
        idleTimer = 0;
      }
      if (!raf && !document.hidden) {
        lastAt = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    const unsub = subscribeTransport(() => {
      if (isTransportPlaying()) start();
    });
    const onVisibility = () => {
      if (document.hidden) {
        stopRaf();
        if (idleTimer) {
          window.clearInterval(idleTimer);
          idleTimer = 0;
        }
      } else {
        start();
      }
    };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopRaf();
      if (idleTimer) window.clearInterval(idleTimer);
      unsub();
      document.removeEventListener('visibilitychange', onVisibility);
      observer?.disconnect();
    };
  }, [horizontal, rgb, level]);

  return (
    <div className={`meter ${horizontal ? 'meter-h' : ''} ${className}`}>
      <canvas ref={canvasRef} className="meter-canvas" aria-hidden="true" />
    </div>
  );
}
