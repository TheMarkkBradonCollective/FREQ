import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  LIGHTS_DEFAULT_LEVEL,
  LIGHTS_LEVEL_KEY,
  LIGHT_COLORS,
  METER_COLORS,
  METER_COLORS_SOFT,
  applyLights,
  clampLevel,
  lightClass,
  meterBand,
  meterColor,
  meterGap,
  meterInset,
  meterLevel,
  meterPalette,
  normalizeLightsLevel,
  readLightsLevel,
  readLightsOn,
  setLightsLevel,
  setLightsOn,
} from '../src/dj/lights.ts';

test('desk lights: every control group has one fixed hex colour', () => {
  const groups = Object.entries(LIGHT_COLORS);
  assert.ok(groups.length >= 18);
  for (const [name, hex] of groups) {
    assert.match(hex, /^#[0-9a-f]{6}$/i, `${name} colour`);
  }
  // Related controls share a colour on purpose (cue and PFL, jump and sync).
  assert.equal(LIGHT_COLORS.pfl, LIGHT_COLORS.cue);
  assert.equal(LIGHT_COLORS.jump, LIGHT_COLORS.sync);
  // Faders and crossfader sides use different colours so A and B read apart.
  assert.notEqual(LIGHT_COLORS.deckA, LIGHT_COLORS.deckB);
  assert.notEqual(LIGHT_COLORS.assignA, LIGHT_COLORS.assignB);
});

test('desk lights: meter bands run green, amber, then red at both levels', () => {
  assert.equal(meterBand(0), 'green');
  assert.equal(meterBand(0.59), 'green');
  assert.equal(meterBand(0.6), 'amber');
  assert.equal(meterBand(0.81), 'amber');
  assert.equal(meterBand(0.82), 'red');
  assert.equal(meterBand(1), 'red');
  for (const level of ['soft', 'bright'] as const) {
    const palette = meterPalette(level);
    assert.equal(meterColor(0, level), palette.green);
    assert.equal(meterColor(0.7, level), palette.amber);
    assert.equal(meterColor(0.95, level), palette.red);
    assert.equal(meterColor(-1, level), palette.green);
    assert.equal(meterColor(4, level), palette.red);
  }
  assert.equal(clampLevel(Number.NaN), 0);
});

test('desk lights: Bright keeps 1.4.13 meter colours, Soft is dimmer and thinner', () => {
  assert.equal(meterPalette('bright'), METER_COLORS);
  assert.equal(meterPalette('soft'), METER_COLORS_SOFT);
  // The colours stay per level; the Soft palette is not a copy of Bright.
  assert.notEqual(METER_COLORS_SOFT.green, METER_COLORS.green);
  assert.notEqual(METER_COLORS_SOFT.amber, METER_COLORS.amber);
  assert.notEqual(METER_COLORS_SOFT.red, METER_COLORS.red);
  assert.notEqual(METER_COLORS_SOFT.off, METER_COLORS.off);
  assert.notEqual(METER_COLORS_SOFT.peak, METER_COLORS.peak);
  // Soft has thinner segments (bigger gap) and a narrower lit strip (inset).
  assert.equal(meterGap('soft'), 2);
  assert.equal(meterGap('bright'), 1);
  assert.equal(meterInset('soft'), 1);
  assert.equal(meterInset('bright'), 0);
  // Default meter colour follows the Soft default.
  assert.equal(meterColor(0), METER_COLORS_SOFT.green);
  assert.equal(meterColor(0.7), METER_COLORS_SOFT.amber);
});

test('desk lights: knob values map to a 0..1 ring level', () => {
  assert.equal(meterLevel(0, 0, 1), 0);
  assert.equal(meterLevel(0.5, 0, 1), 0.5);
  assert.equal(meterLevel(1, 0, 1), 1);
  assert.equal(meterLevel(0, -1, 1), 0.5);
  assert.equal(meterLevel(1.5, 0, 1.5), 1);
  assert.equal(meterLevel(2, 0, 1), 1);
  assert.equal(meterLevel(5, 5, 5), 0);
});

test('desk lights: on/off class and Soft default level', () => {
  assert.equal(lightClass(true), 'on');
  assert.equal(lightClass(false), '');
  // No stored setting (or no browser storage in tests) keeps the lights on and Soft.
  assert.equal(readLightsOn(), true);
  assert.equal(readLightsLevel(), 'soft');
  assert.equal(LIGHTS_DEFAULT_LEVEL, 'soft');
  assert.equal(normalizeLightsLevel('soft'), 'soft');
  assert.equal(normalizeLightsLevel('bright'), 'bright');
  assert.equal(normalizeLightsLevel('nonsense'), 'soft');
  assert.equal(normalizeLightsLevel(null), 'soft');
});

test('desk lights: Soft and Bright classes follow the stored level', () => {
  const g = globalThis as any;
  const prev = { localStorage: g.localStorage, document: g.document, window: g.window };
  const store = new Map<string, string>();
  const classes = new Set<string>();
  const events: any[] = [];
  g.localStorage = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => void store.set(key, String(value)),
    removeItem: (key: string) => void store.delete(key),
  };
  g.document = {
    documentElement: {
      classList: {
        toggle: (name: string, on?: boolean) => {
          const next = on === undefined ? !classes.has(name) : on;
          if (next) classes.add(name);
          else classes.delete(name);
          return next;
        },
      },
    },
  };
  g.window = {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: (event: any) => {
      events.push(event);
      return true;
    },
  };
  try {
    applyLights();
    assert.equal(classes.has('dj-lights'), true);
    assert.equal(classes.has('dj-lights-soft'), true);
    assert.equal(classes.has('dj-lights-bright'), false);

    setLightsLevel('bright');
    assert.equal(readLightsLevel(), 'bright');
    assert.equal(store.get(LIGHTS_LEVEL_KEY), 'bright');
    assert.equal(classes.has('dj-lights-soft'), false);
    assert.equal(classes.has('dj-lights-bright'), true);
    assert.equal(events.at(-1)?.detail?.level, 'bright');
    assert.equal(events.at(-1)?.detail?.on, true);

    // Bright stays remembered after a reload, and Off keeps the chosen level for later.
    setLightsOn(false);
    assert.equal(readLightsOn(), false);
    applyLights();
    assert.equal(classes.has('dj-lights'), false);
    setLightsLevel('soft');
    setLightsOn(true);
    assert.equal(readLightsLevel(), 'soft');
    assert.equal(readLightsOn(), true);
    assert.equal(classes.has('dj-lights'), true);
    assert.equal(classes.has('dj-lights-soft'), true);
    assert.equal(classes.has('dj-lights-bright'), false);
  } finally {
    if (prev.localStorage === undefined) delete g.localStorage;
    else g.localStorage = prev.localStorage;
    if (prev.document === undefined) delete g.document;
    else g.document = prev.document;
    if (prev.window === undefined) delete g.window;
    else g.window = prev.window;
  }
});

test('desk lights: stylesheet carries both Soft and Bright level blocks', () => {
  const css = readFileSync(new URL('../src/dj-lights.css', import.meta.url), 'utf8');
  assert.match(css, /html\.dj-lights\.dj-lights-soft\b/);
  assert.match(css, /html\.dj-lights\.dj-lights-bright\b/);
  assert.match(css, /html:not\(\.dj-lights\)/);
});
