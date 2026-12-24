import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFeedback, type DeckFeedbackState, type FeedbackState } from '../src/dj/midiOut.ts';
import { MidiControllerEngine, actionName, defaultBindingForAction } from '../src/dj/controllerMap.ts';
import { addBinding, resetMappingStoreForTests } from '../../shared/midiMappings.ts';
import { detectControllerProfile, profileById } from '../../shared/controllerProfiles.ts';

function deck(overrides: Partial<DeckFeedbackState> = {}): DeckFeedbackState {
  return {
    loaded: true,
    playing: false,
    cuePreview: false,
    atCue: true,
    sync: false,
    master: false,
    pfl: false,
    slip: false,
    keyLock: true,
    fxOn: false,
    quantize: true,
    loopActive: false,
    loopIn: false,
    loopOut: false,
    reloopReady: false,
    pitchRange: 8,
    hot: Array.from({ length: 8 }, () => ({ stored: true, playing: false })),
    bpm: 128,
    duration: 240,
    time: 12,
    pitchPct: 0,
    cueTime: 0,
    keyIndex: 9,
    channelLive: true,
    padMode: 'cue',
    fxType: 'echo',
    fxBeats: 1,
    fxWet: 0.5,
    ...overrides,
  };
}

test('LED state mapping: tempo range, browse/load, FX level and FX select lamps follow app state', () => {
  const state: FeedbackState = {
    decks: { A: deck({ loaded: true, pfl: true }), B: deck({ loaded: false, pfl: false }) },
    beatFxOn: true,
    beatFxType: 'echo',
    masterMeter: 0.5,
  };
  const custom = {
    'A:temprange': { status: 0x90, data1: 0x1b },
    'B:temprange': { status: 0x91, data1: 0x1b },
    'A:browse': { status: 0x90, data1: 0x2b },
    'A:fxlevel': { status: 0xb0, data1: 0x1e },
    'beatfx:echo': { status: 0x94, data1: 0x40 },
    'beatfx:delay': { status: 0x94, data1: 0x41 },
  };
  for (const model of ['ddj-rb', 'ddj-1000']) {
    const map = buildFeedback(state, model, true, custom);
    assert.equal(map.get('lamp:0:temprange')?.data2, 0x7f, `${model} tempo range lamp on`);
    assert.equal(map.get('lamp:1:temprange')?.data2, 0x00, `${model} empty deck tempo range lamp off`);
    assert.equal(map.get('lamp:0:browse')?.data2, 0x7f, `${model} browse/load lamp on`);
    // FX level LED is a continuous CC value from the FX knob (0.5 -> 64).
    assert.equal(map.get('lamp:0:fxlevel')?.status, 0xb0);
    assert.equal(map.get('lamp:0:fxlevel')?.data2, 64, `${model} FX level follows fxWet`);
    // Only the active Beat FX select lamp is bright.
    assert.equal(map.get('fx:select:echo')?.data2, 0x7f, `${model} active FX select lamp`);
    assert.equal(map.get('fx:select:delay')?.data2, 0x00, `${model} inactive FX select lamp`);
  }
  // PFL lamp follows the cue switch for both devices.
  const pfl = buildFeedback(state, 'ddj-rb', true);
  assert.equal(pfl.get('lamp:0:pfl')?.data2, 0x7f);
  assert.equal(pfl.get('lamp:1:pfl')?.data2, 0x00);
  // FX level goes dark at zero.
  const dry = buildFeedback({ decks: { A: deck({ fxWet: 0 }) }, beatFxOn: false, beatFxType: 'off' }, 'ddj-rb', true, custom);
  assert.equal(dry.get('lamp:0:fxlevel')?.data2, 0);
  assert.equal(dry.get('fx:select:echo')?.data2, 0);
});

test('new code-free input targets: split cue and tempo range are learnable and named', () => {
  resetMappingStoreForTests();
  const engine = new MidiControllerEngine('DDJ-1000 MIDI');
  assert.equal(defaultBindingForAction('splitcue', 'DDJ-1000 MIDI'), undefined, 'no unverified default note is guessed');
  assert.equal(defaultBindingForAction('temprange:A', 'DDJ-1000 MIDI'), undefined);
  assert.match(actionName('splitcue'), /Split cue/i);
  assert.match(actionName('temprange:A'), /tempo range/i);
  // Learn both, then they resolve on the same port.
  engine.arm('splitcue');
  const learned = engine.handle([0x96, 0x3a, 0x7f], 'DDJ-1000 MIDI', 1000);
  assert.equal(learned.event?.action, 'splitcue');
  addBinding('DDJ-1000 MIDI', learned.learn!.binding);
  engine.arm('temprange:A');
  const learnedRange = engine.handle([0x90, 0x1b, 0x7f], 'DDJ-1000 MIDI', 1010);
  assert.equal(learnedRange.event?.action, 'temprange:A');
  addBinding('DDJ-1000 MIDI', learnedRange.learn!.binding);
  const again = new MidiControllerEngine('DDJ-1000 MIDI', [
    learned.learn!.binding,
    learnedRange.learn!.binding,
  ]);
  assert.equal(again.handle([0x96, 0x3a, 0x7f], 'DDJ-1000 MIDI', 2000).event?.action, 'splitcue');
  assert.equal(again.handle([0x90, 0x1b, 0x7f], 'DDJ-1000 MIDI', 2010).event?.action, 'temprange:A');
  resetMappingStoreForTests();
});

test('DDJ-RB and DDJ-1000 limits state the remaining hardware gaps plainly', () => {
  const rb = profileById('ddj-rb')!;
  const dm = profileById('ddj-1000')!;
  assert.match(rb.limits.join(' '), /Tempo range, browse\/load and Beat FX level/i);
  assert.match(dm.limits.join(' '), /channels 3\/4/i);
  assert.match(dm.limits.join(' '), /Tempo range, browse\/load/i);
  assert.equal(detectControllerProfile('DDJ-1000 MIDI').id, 'ddj-1000');
  assert.equal(detectControllerProfile('DDJ-RB MIDI').id, 'ddj-rb');
});
