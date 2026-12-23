import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PAD_CUE_COLORS,
  PAD_FX_COLORS,
  PAD_FX_HOLD_LABEL,
  PAD_FX_KINDS,
  PAD_FX_LABELS,
  PAD_MODE_COLORS,
  isFxHoldPad,
  padColor,
  padLabel,
  padModeColor,
} from '../src/dj/padStyle.ts';

test('pad colours: eight bright cue colours, all different', () => {
  assert.equal(PAD_CUE_COLORS.length, 8);
  assert.equal(new Set(PAD_CUE_COLORS).size, 8);
  for (const hex of PAD_CUE_COLORS) {
    assert.match(hex, /^#[0-9a-f]{6}$/i);
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    // Lit pad, not a dark or grey swatch: at least one channel is close to full.
    assert.ok(Math.max(r, g, b) >= 220, `${hex} should read as a lit colour`);
    assert.ok(Math.max(r, g, b) - Math.min(r, g, b) >= 60, `${hex} should read as a clear colour`);
  }
});

test('pad colours: every pad mode has its own colour', () => {
  const modes = ['cue', 'loop', 'jump', 'fx', 'sample', 'roller', 'key'] as const;
  const seen = new Set<string>();
  for (const mode of modes) {
    const colour = padModeColor(mode);
    assert.match(colour, /^#[0-9a-f]{6}$/i);
    assert.ok(!seen.has(colour), `${mode} should not share a colour with another mode`);
    seen.add(colour);
    assert.equal(PAD_MODE_COLORS[mode], colour);
  }
});

test('pad colours: hot cue keeps its own colour, other modes use their palette', () => {
  assert.equal(padColor('cue', 2, '#123456'), '#123456');
  assert.equal(padColor('cue', 2), PAD_CUE_COLORS[2]);
  assert.equal(padColor('loop', 4), PAD_MODE_COLORS.loop);
  assert.equal(padColor('fx', 3), PAD_FX_COLORS[3]);
  assert.equal(padColor('fx', 99), PAD_FX_COLORS[7]);
});

test('pad FX: all engine FX are on pads, pad 8 is hold and does nothing else', () => {
  const engineFx = ['echo', 'delay', 'reverb', 'flanger', 'phaser', 'crush', 'filter'];
  assert.deepEqual([...PAD_FX_KINDS], engineFx);
  assert.equal(PAD_FX_LABELS.length, PAD_FX_KINDS.length);
  assert.equal(PAD_FX_COLORS.length, 8);
  assert.equal(isFxHoldPad(7), true);
  assert.equal(isFxHoldPad(6), false);
  assert.equal(padLabel('fx', 0), 'ECHO');
  assert.equal(padLabel('fx', 6), 'FILTER');
  assert.equal(padLabel('fx', 7), PAD_FX_HOLD_LABEL);
});

test('pad labels: hot cue numbers, jump signed, key signed', () => {
  assert.equal(padLabel('cue', 0), '1');
  assert.equal(padLabel('cue', 7), '8');
  assert.equal(padLabel('key', 4), '+1');
  assert.equal(padLabel('key', 0), '-3');
});
