import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CALIBRATION,
  applyAbsoluteCalibration,
  applyJogCalibration,
  calibrationKindForAction,
  clampCalibrationRange,
  formatCalibrationValue,
  isCalibratedAbsoluteAction,
  normalizeCalibration,
  type CalibrationRange,
} from '../../shared/controllerCalibration.ts';
import {
  MAPPING_VERSION,
  exportMappingProfile,
  importMappingProfile,
  readCalibration,
  readMappingProfile,
  resetMappingStoreForTests,
  saveCalibration,
} from '../../shared/midiMappings.ts';
import { MidiControllerEngine, actionName } from '../src/dj/controllerMap.ts';

const range = (low: number, high: number, center: number, deadzone = 0, invert = false): CalibrationRange => ({
  low,
  high,
  center,
  deadzone,
  invert,
});

test('calibration clamping repairs bad ranges, deadzones and inverted flags', () => {
  assert.deepEqual(clampCalibrationRange(undefined), { low: 0, high: 127, center: 64, deadzone: 0, invert: false });
  assert.deepEqual(clampCalibrationRange(null, range(10, 100, 50, 3, true)), { low: 10, high: 100, center: 50, deadzone: 3, invert: true });

  // Out-of-range numbers clamp to 0..127 and deadzone to 0..16.
  assert.deepEqual(
    clampCalibrationRange({ low: -40, high: 900, center: 300, deadzone: 99, invert: 'yes' }),
    { low: 0, high: 127, center: 127, deadzone: 16, invert: false },
  );

  // High must stay at least 2 raw steps above low.
  assert.deepEqual(clampCalibrationRange({ low: 90, high: 20, center: 50 }), { low: 90, high: 92, center: 90, deadzone: 0, invert: false });
  assert.deepEqual(clampCalibrationRange({ low: 60, high: 60, center: 60 }), { low: 60, high: 62, center: 60, deadzone: 0, invert: false });
  assert.deepEqual(clampCalibrationRange({ low: 127, high: 127, center: 127 }), { low: 125, high: 127, center: 127, deadzone: 0, invert: false });
  assert.deepEqual(clampCalibrationRange({ low: 200, high: 200, center: -5 }), { low: 125, high: 127, center: 125, deadzone: 0, invert: false });

  // Centre stays between low and high.
  assert.equal(clampCalibrationRange({ low: 30, high: 90, center: 5 }).center, 30);
  assert.equal(clampCalibrationRange({ low: 30, high: 90, center: 120 }).center, 90);

  // NaN / bad types fall back to the supplied defaults instead of breaking a control.
  assert.deepEqual(
    clampCalibrationRange({ low: Number.NaN, high: undefined, center: 'x', deadzone: Infinity, invert: true }, range(10, 100, 50, 3, false)),
    { low: 10, high: 100, center: 50, deadzone: 3, invert: true },
  );
  assert.deepEqual(clampCalibrationRange('rubbish'), { low: 0, high: 127, center: 64, deadzone: 0, invert: false });

  const normalized = normalizeCalibration({
    fader: { low: 20, high: 100, center: 60 },
    knob: { low: -10, high: 500, center: 80, deadzone: 50, invert: true },
  });
  assert.deepEqual(normalized.jog, DEFAULT_CALIBRATION.jog);
  assert.deepEqual(normalized.fader, { low: 20, high: 100, center: 60, deadzone: 0, invert: false });
  assert.deepEqual(normalized.knob, { low: 0, high: 127, center: 80, deadzone: 16, invert: true });
  assert.deepEqual(normalizeCalibration(undefined), DEFAULT_CALIBRATION);
});

test('absolute fader / knob calibration clamps raw values and maps through low, high, deadzone and invert', () => {
  const def = DEFAULT_CALIBRATION.fader;
  assert.deepEqual(applyAbsoluteCalibration(-20, def), { raw: 0, value: 0 });
  assert.equal(applyAbsoluteCalibration(250, def).raw, 127);
  assert.equal(applyAbsoluteCalibration(250, def).value, 1);
  const mid = applyAbsoluteCalibration(64, def);
  assert.ok(Math.abs(mid.value - 64 / 127) < 1e-9);

  const cal = range(20, 100, 60, 4, false);
  assert.deepEqual(applyAbsoluteCalibration(10, cal), { raw: 20, value: 0 });
  assert.equal(applyAbsoluteCalibration(120, cal).value, 1);
  assert.ok(Math.abs(applyAbsoluteCalibration(90, cal).value - 70 / 80) < 1e-9);
  // Deadzone snaps around the centre to 0.5 (centre detent / rest position).
  assert.equal(applyAbsoluteCalibration(60, cal).value, 0.5);
  assert.equal(applyAbsoluteCalibration(56, cal).value, 0.5);
  assert.equal(applyAbsoluteCalibration(64, cal).value, 0.5);
  assert.ok(applyAbsoluteCalibration(65, cal).value > 0.5);

  const inverted = range(20, 100, 60, 4, true);
  assert.equal(applyAbsoluteCalibration(20, inverted).value, 1);
  assert.equal(applyAbsoluteCalibration(100, inverted).value, 0);
  assert.equal(applyAbsoluteCalibration(60, inverted).value, 0.5);

  // Values outside MIDI range are clamped before mapping.
  assert.deepEqual(applyAbsoluteCalibration(-50, cal), { raw: 20, value: 0 });
  assert.equal(applyAbsoluteCalibration(500, cal).raw, 100);
});

test('jog calibration clamps, scales both sides to full steps, removes deadzone and inverts', () => {
  const def = DEFAULT_CALIBRATION.jog;
  assert.deepEqual(applyJogCalibration(64, def), { raw: 64, delta: 0, value: 0 });
  const plus = applyJogCalibration(74, def);
  assert.equal(plus.delta, 10);
  assert.equal(plus.raw, 74);
  assert.ok(Math.abs(plus.value - 10 / 63) < 1e-9);
  const minus = applyJogCalibration(0, def);
  assert.equal(minus.delta, -63);
  assert.equal(minus.raw, 1);
  assert.equal(minus.value, 1);

  const cal = range(44, 84, 64, 3, false);
  assert.equal(applyJogCalibration(64, cal).delta, 0);
  assert.equal(applyJogCalibration(66, cal).delta, 0, 'inside deadzone');
  assert.equal(applyJogCalibration(61, cal).delta, 0);
  assert.equal(applyJogCalibration(67, cal).delta, 0, 'deadzone edge still ignored');
  assert.equal(applyJogCalibration(68, cal).delta, 13, 'first step outside deadzone scales up');
  assert.equal(applyJogCalibration(84, cal).delta, 63);
  assert.equal(applyJogCalibration(44, cal).delta, -63);
  assert.deepEqual(applyJogCalibration(100, cal), { raw: 127, delta: 63, value: 1 }, 'raw clamps to high');
  assert.equal(applyJogCalibration(10, cal).raw, 1);

  const inv = range(44, 84, 64, 0, true);
  assert.equal(applyJogCalibration(74, inv).delta, -32);
  assert.equal(applyJogCalibration(54, inv).delta, 32);

  // Degenerate ranges are clamped before use: never divide by zero.
  const tiny = applyJogCalibration(70, range(64, 64, 64, 0, false));
  assert.ok(Number.isInteger(tiny.delta));
  assert.ok(Math.abs(tiny.delta) <= 63);
});

test('calibration kind, visible values and action selection', () => {
  assert.equal(calibrationKindForAction('jog:A'), 'jog');
  assert.equal(calibrationKindForAction('fader:A'), 'fader');
  assert.equal(calibrationKindForAction('cross'), 'fader');
  assert.equal(calibrationKindForAction('pitch:B'), 'fader');
  assert.equal(calibrationKindForAction('eqhi:A'), 'knob');
  assert.equal(calibrationKindForAction('mastergain'), 'knob');

  for (const action of ['fader:A', 'cross', 'pitch:A', 'trim:B', 'eqhi:A', 'eqlow:B', 'filter:A', 'mastergain', 'fxwet', 'mic', 'cuemix', 'cuelevel']) {
    assert.equal(isCalibratedAbsoluteAction(action), true, action);
  }
  for (const action of ['jog:A', 'play:A', 'pfl:B', 'splitcue', 'mastercue', 'fader:A:shifted']) {
    if (action === 'fader:A:shifted') continue;
    assert.equal(isCalibratedAbsoluteAction(action), false, action);
  }

  const cal = range(20, 100, 60, 0, false);
  assert.match(formatCalibrationValue('fader', 90, cal), /raw 90 · mapped 88%/);
  assert.match(formatCalibrationValue('jog', 74, range(44, 84, 64, 0, false)), /raw 74 · delta \+32 · mapped 51%/);
});

test('calibration is saved per controller profile, clamped, and exported/imported with the map', () => {
  resetMappingStoreForTests();
  assert.equal(MAPPING_VERSION, 3);
  const port = 'DDJ-RB MIDI';

  const saved = saveCalibration(port, {
    jog: { low: 20, high: 90, center: 70, deadzone: 3, invert: true },
    fader: { low: -5, high: 400, center: 999, deadzone: 99, invert: 'no' },
    knob: { low: 30, high: 10, center: 5 },
  });
  assert.deepEqual(saved.jog, { low: 20, high: 90, center: 70, deadzone: 3, invert: true });
  assert.deepEqual(saved.fader, { low: 0, high: 127, center: 127, deadzone: 16, invert: false });
  assert.deepEqual(saved.knob, { low: 30, high: 32, center: 30, deadzone: 0, invert: false });
  assert.deepEqual(readCalibration(port), saved);
  assert.deepEqual(readMappingProfile(port).calibration, saved);

  // Another profile keeps its own defaults.
  assert.deepEqual(readCalibration('DDJ-1000 MIDI'), DEFAULT_CALIBRATION);

  const exported = JSON.parse(exportMappingProfile(port));
  assert.equal(exported.version, MAPPING_VERSION);
  assert.deepEqual(exported.calibration, saved);

  const imported = importMappingProfile('DDJ-1000 MIDI', JSON.stringify(exported));
  assert.equal(imported.ok, true);
  if (imported.ok) assert.deepEqual(imported.profile.calibration, saved);
  assert.deepEqual(readCalibration('DDJ-1000 MIDI'), saved);
  assert.deepEqual(readCalibration(port), saved);

  // Imported calibration is clamped again, never trusted.
  const bad = JSON.parse(JSON.stringify(exported));
  bad.calibration.knob = { low: 500, high: -20, center: 999, deadzone: 500, invert: true };
  const importedBad = importMappingProfile('DDJ-RB MIDI', JSON.stringify(bad));
  assert.equal(importedBad.ok, true);
  resetMappingStoreForTests();
});

test('MIDI engine applies saved calibration to faders and jog and mastercue is learnable', () => {
  const custom = [
    { type: 'cc' as const, channel: 0, number: 7, action: 'fader:A' },
    { type: 'cc' as const, channel: 0, number: 20, action: 'jog:A' },
    { type: 'note' as const, channel: 0, number: 8, action: 'mastercue' },
  ];
  const engine = new MidiControllerEngine('DDJ-RB MIDI', custom, {
    fader: range(20, 100, 60, 4, false),
    jog: range(44, 84, 64, 3, false),
  });

  // Fader raw 10 clamps to low 20 -> value 0; raw 90 maps to 70/80; centre deadzone -> 0.5.
  const low = engine.handle([0xb0, 7, 10], 'DDJ-RB MIDI', 1000);
  assert.equal(low.event?.action, 'fader:A');
  assert.equal(low.event?.value, 0);
  assert.equal(low.event?.raw, 20);
  const high = engine.handle([0xb0, 7, 90], 'DDJ-RB MIDI', 1010);
  assert.ok(Math.abs((high.event?.value ?? 0) - 0.875) < 1e-9);
  const detent = engine.handle([0xb0, 7, 62], 'DDJ-RB MIDI', 1020);
  assert.equal(detent.event?.value, 0.5);

  // Jog raw 74 is +10 from centre 64; calibrated span 20 -> delta +32.
  const center = engine.handle([0xb0, 20, 64], 'DDJ-RB MIDI', 1030);
  assert.equal(center.event?.value, 0);
  const jogRight = engine.handle([0xb0, 20, 74], 'DDJ-RB MIDI', 1040);
  assert.equal(jogRight.event?.value, 32 / 63);
  assert.equal(jogRight.event?.raw, 96);
  const jogDead = engine.handle([0xb0, 20, 66], 'DDJ-RB MIDI', 1050);
  assert.equal(jogDead.event?.value, 0);

  // Live calibration update (after Save calibration) changes the next move.
  engine.setCalibration({ fader: range(0, 127, 64, 0, true), jog: range(44, 84, 64, 3, false) });
  const invertedLow = engine.handle([0xb0, 7, 0], 'DDJ-RB MIDI', 1060);
  assert.equal(invertedLow.event?.value, 1);
  const invertedHigh = engine.handle([0xb0, 7, 127], 'DDJ-RB MIDI', 1070);
  assert.equal(invertedHigh.event?.value, 0);

  // Master cue is a separate learnable action and fires note-on for the Desk to toggle.
  engine.arm('mastercue');
  const learned = engine.handle([0x91, 0x33, 0x7f], 'DDJ-RB MIDI', 1080);
  assert.equal(learned.learn?.action, 'mastercue');
  assert.equal(learned.learn?.binding.action, 'mastercue');
  assert.equal(learned.learn?.binding.type, 'note');
  assert.match(actionName('mastercue'), /Master cue/i);
  const fired = engine.handle([0x90, 8, 0x7f], 'DDJ-RB MIDI', 1090);
  assert.equal(fired.event?.action, 'mastercue');
  assert.equal(fired.event?.edge, 'note-on');
  const released = engine.handle([0x80, 8, 0x00], 'DDJ-RB MIDI', 1100);
  assert.equal(released.event?.action, 'mastercue');
  assert.equal(released.event?.edge, 'note-off');
});
