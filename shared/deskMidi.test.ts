import assert from 'node:assert/strict';
import test from 'node:test';
import { readMappingProfile, resetMappingStoreForTests } from './midiMappings.ts';
import {
  DESK_LEARN_TARGETS,
  DeskMidiSession,
  deskFeedbackBytes,
  jogBendFactor,
  jogSeekOffset,
  jogStep,
  lightSupportNote,
  profileForDevice,
  profileHasLights,
  type MappingProfile,
} from './deskMidi.ts';
import type { DeckFeedbackState, FeedbackState } from '../desktop/src/dj/midiOut.ts';

function deck(patch: Partial<DeckFeedbackState> = {}): DeckFeedbackState {
  return {
    loaded: true,
    playing: false,
    cuePreview: false,
    atCue: true,
    sync: false,
    master: false,
    pfl: false,
    slip: false,
    keyLock: false,
    fxOn: false,
    quantize: false,
    loopActive: false,
    loopIn: false,
    loopOut: false,
    reloopReady: false,
    pitchRange: 16,
    hot: Array.from({ length: 8 }, () => ({ stored: false, playing: false })),
    bpm: 0,
    duration: 0,
    time: 0,
    pitchPct: 0,
    cueTime: 0,
    keyIndex: null,
    channelLive: false,
    meter: 0,
    ...patch,
  };
}

test('profile lookup picks the right controller from the device name', () => {
  assert.equal(profileForDevice('Pioneer DDJ-RB').id, 'ddj-rb');
  assert.equal(profileForDevice('Pioneer DDJ-1000').id, 'ddj-1000');
  assert.equal(profileForDevice('DDJ-1000SRT').id, 'ddj-1000');
  assert.equal(profileForDevice('Pioneer DDJ-FLX10').id, 'ddj-flx10');
  assert.equal(profileForDevice('Denon DJ MC4000').id, 'denon-mc4000');
  assert.equal(profileForDevice('Some Unknown Box').id, 'generic');
  assert.equal(profileForDevice('').id, 'generic');
});

test('DDJ-RB and DDJ-1000 profiles carry a light map; generic skips lights with a plain line', () => {
  const rb = profileForDevice('Pioneer DDJ-RB');
  const ddj1000 = profileForDevice('Pioneer DDJ-1000');
  const generic = profileForDevice('Unknown MIDI Box');
  assert.equal(profileHasLights(rb), true);
  assert.equal(profileHasLights(ddj1000), true);
  assert.equal(profileHasLights(generic), false);
  assert.match(lightSupportNote(generic, 1), /no light map/i);
  assert.match(lightSupportNote(rb, 0), /No MIDI output port/i);
  assert.equal(lightSupportNote(rb, 1), '');
});

test('learn bind, use, rebind and shift layer are saved in the browser map', () => {
  resetMappingStoreForTests();
  const session = new DeskMidiSession('Pioneer DDJ-RB');
  assert.equal(session.profile.id, 'ddj-rb');
  assert.equal(session.learnedCount(), 0);
  assert.equal(session.hasMapping(), false);

  // Bind a note to play A.
  session.arm('play:A');
  const learned = session.handle([0x90, 0x50, 0x7f], 1000);
  assert.equal(learned.learn?.action, 'play:A');
  assert.equal(learned.learn?.binding.number, 0x50);
  assert.equal(session.learnedCount(), 1);
  assert.equal(session.hasMapping(), true);
  assert.match(session.bindingText('play:A'), /Note 80/);
  session.handle([0x90, 0x50, 0x00], 1050);

  // The same note now runs play A.
  const used = session.handle([0x90, 0x50, 0x7f], 1100);
  assert.equal(used.event?.action, 'play:A');
  assert.equal(used.event?.edge, 'note-on');
  assert.equal(session.handle([0x90, 0x50, 0x00], 1200).event?.edge, 'note-off');

  // Rebind the same action to a different note.
  session.arm('play:A');
  session.handle([0x90, 0x51, 0x7f], 1300);
  session.handle([0x90, 0x51, 0x00], 1310);
  assert.equal(session.learnedCount(), 1);
  assert.equal(session.handle([0x90, 0x50, 0x7f], 1400).event, null);
  assert.equal(session.handle([0x90, 0x51, 0x7f], 1500).event?.action, 'play:A');

  // Saved map survives a fresh session (next page load).
  const reloaded = new DeskMidiSession('Pioneer DDJ-RB');
  assert.equal(reloaded.customBinding('play:A')?.number, 0x51);
  assert.equal(reloaded.handle([0x90, 0x51, 0x7f], 1600).event?.action, 'play:A');

  // Shift layer: bind Shift to a note, then a shifted control.
  reloaded.arm('shift');
  reloaded.handle([0x90, 0x60, 0x7f], 1700);
  reloaded.handle([0x90, 0x60, 0x00], 1710);
  reloaded.arm('cue:A', true);
  const shiftedLearn = reloaded.handle([0x90, 0x61, 0x7f], 1800);
  assert.equal(shiftedLearn.learn?.shift, true);
  reloaded.handle([0x90, 0x61, 0x00], 1810);
  assert.equal(reloaded.handle([0x90, 0x60, 0x7f], 1900).event?.action, 'shift'); // hold shift
  const shifted = reloaded.handle([0x90, 0x61, 0x7f], 2000);
  assert.equal(shifted.event?.action, 'cue:A');
  assert.equal(shifted.event?.shifted, true);
  reloaded.handle([0x90, 0x61, 0x00], 2010);
  reloaded.handle([0x90, 0x60, 0x00], 2020);

  // Clear removes the custom binding and drops back to the built-in map.
  reloaded.clear('play:A');
  assert.equal(reloaded.customBinding('play:A'), undefined);
  const profile: MappingProfile = readMappingProfile('Pioneer DDJ-RB');
  assert.equal(profile.bindings.some((item) => item.action === 'play:A' && !item.shift), false);
});

test('learn works for an unprofiled controller and export/import round-trips the map', () => {
  resetMappingStoreForTests();
  const session = new DeskMidiSession('Unknown MIDI Box');
  assert.equal(session.profile.id, 'generic');
  session.arm('cross');
  session.handle([0xb0, 0x07, 0x40], 500);
  assert.equal(session.customBinding('cross')?.type, 'cc');
  assert.equal(session.customBinding('cross')?.number, 0x07);
  const json = session.exportMap();
  assert.match(json, /freq-midi-map/);

  const other = new DeskMidiSession('Other Box');
  other.arm('cross');
  other.handle([0xb0, 0x10, 0x40], 600);
  assert.equal(other.customBinding('cross')?.number, 0x10);
  const result = other.importMap(json);
  assert.equal(result.ok, true);
  assert.equal(other.customBinding('cross')?.number, 0x07);
});

test('relative jog handles signed and two-complement encoders and maps to seek and bend', () => {
  resetMappingStoreForTests();
  const signed = new DeskMidiSession('Pioneer DDJ-RB');
  assert.equal(signed.profile.encoderMode, 'signed');
  assert.equal(jogStep(0x41, 'signed'), 1);
  assert.equal(jogStep(0x3f, 'signed'), -1);
  assert.equal(jogStep(0x40, 'signed'), 0);
  assert.equal(jogStep(0x7f, 'twos'), -1);
  assert.equal(jogStep(0x01, 'twos'), 1);
  assert.equal(jogStep(0x00, 'twos'), 0);

  const side = signed.handle([0xb0, 0x21, 0x41], 100);
  assert.equal(side.event?.action, 'jog:A:side');
  assert.equal(side.event?.relative, true);
  assert.equal(side.event?.raw, 65);
  const top = signed.handle([0xb0, 0x22, 0x3f], 110);
  assert.equal(top.event?.action, 'jog:A:top');
  assert.equal(top.event?.raw, 63);

  assert.equal(jogSeekOffset(3), 0.06);
  assert.equal(jogSeekOffset(-2), -0.04);
  assert.equal(jogBendFactor(1), 1.025);
  assert.equal(jogBendFactor(-1), 0.975);
  assert.equal(jogBendFactor(0), 1);
});

test('light message bytes for the DDJ-RB follow the profile lamps and pads', () => {
  const state: FeedbackState = {
    decks: {
      A: deck({
        playing: true,
        atCue: false,
        loopActive: true,
        channelLive: true,
        meter: 0.5,
        padMode: 'cue',
        hot: Array.from({ length: 8 }, (_, i) => ({ stored: i === 0, playing: false })),
      }),
      B: deck({ atCue: true, pitchPct: 2 }),
    },
    beatFxOn: false,
  };
  const bytes = deskFeedbackBytes('Pioneer DDJ-RB', state, false);
  // Play lamp on Deck A: note 0x0b, channel 1, on.
  assert.deepEqual(Array.from(bytes.get('lamp:0:play')!), [0x90, 0x0b, 0x7f]);
  assert.deepEqual(Array.from(bytes.get('lamp:0:cue')!), [0x90, 0x0c, 0x00]);
  // Deck B cue lamp is on because it sits at the cue point.
  assert.deepEqual(Array.from(bytes.get('lamp:1:cue')!), [0x91, 0x0c, 0x7f]);
  // Loop lamps: loop in and beat loop on for Deck A, reloop blinks.
  assert.deepEqual(Array.from(bytes.get('lamp:0:loopin')!), [0x97, 0x20, 0x7f]);
  assert.deepEqual(Array.from(bytes.get('lamp:0:beatloop')!), [0x97, 0x12, 0x7f]);
  // Hot cue pad 1 on DDJ-RB (onoff style, channel 8) is lit; pad 2 stays dark.
  assert.deepEqual(Array.from(bytes.get('pad:7:0')!), [0x97, 0x00, 0x7f]);
  assert.deepEqual(Array.from(bytes.get('pad:7:1')!), [0x97, 0x01, 0x00]);
  // Channel meter CC: channel 1, CC 0x02, value 0.5 -> 64.
  assert.deepEqual(Array.from(bytes.get('meter:0')!), [0xb0, 0x02, 0x40]);
  // Pad mode light: hot cue mode (0x1d) lit, others dark.
  assert.deepEqual(Array.from(bytes.get('padmode:0:cue')!), [0x90, 0x1d, 0x7f]);
  assert.deepEqual(Array.from(bytes.get('padmode:0:loop')!), [0x90, 0x1e, 0x00]);
});

test('DDJ-1000 light bytes include jog display and master meter messages', () => {
  const state: FeedbackState = {
    decks: { A: deck({ playing: true, atCue: false, bpm: 128, time: 65, duration: 180, pitchPct: 4, loopActive: false }) },
    beatFxOn: true,
    masterMeter: 1,
  };
  const bytes = deskFeedbackBytes('Pioneer DDJ-1000', state, false);
  assert.deepEqual(Array.from(bytes.get('lamp:0:play')!), [0x90, 0x0b, 0x7f]);
  // Beat FX lamp (channel 5 note 0x46) follows beatFxOn.
  assert.deepEqual(Array.from(bytes.get('fx:beatfx')!), [0x94, 0x46, 0x7f]);
  // Master meter on channel 7 CC 0x02 at full.
  assert.deepEqual(Array.from(bytes.get('meter:master')!), [0xb6, 0x02, 0x7f]);
  // Jog display sends 14-bit position and BPM pairs.
  assert.ok(bytes.has('jog:0:position'));
  assert.ok(bytes.has('jog:0:positionlsb'));
  assert.ok(bytes.has('jog:0:bpm'));
  const bpmMsb = bytes.get('jog:0:bpm')!;
  assert.equal(bpmMsb[0], 0xb0);
  assert.equal(bpmMsb[1], 21);
  assert.ok(bpmMsb[2] > 0);
  // Pads on DDJ-1000 use colour values on channel 10.
  const pad0 = bytes.get('pad:7:0')!;
  assert.equal(pad0[0], 0x97);
});

test('learn targets cover shift, jogs, pads and mixer controls with unique actions', () => {
  const actions = DESK_LEARN_TARGETS.map((item) => item.action);
  assert.equal(new Set(actions).size, actions.length);
  for (const wanted of [
    'play:A', 'cue:A', 'sync:A', 'hot:A:7', 'jog:A:top', 'jog:A:side',
    'fader:B', 'pitch:B', 'eqmid:A', 'filter:A', 'trim:B', 'cross',
    'mastergain', 'pfl:A', 'padmode:A:sampler', 'beatloop:A', 'loopin:B',
    'browse', 'load:A', 'shift', 'fx:A', 'fxwet', 'beatfx',
  ]) {
    assert.ok(actions.includes(wanted), `missing learn target ${wanted}`);
  }
});
