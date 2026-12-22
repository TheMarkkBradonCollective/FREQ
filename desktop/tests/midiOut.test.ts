import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FeedbackEngine,
  HOT_CUE_COLORS,
  angle14,
  bpm14,
  buildFeedback,
  feedbackModelFor,
  messageBytes,
  padChannelFor,
  platterAngle,
  speed14,
  split14,
  type DeckFeedbackState,
  type FeedbackState,
} from '../src/dj/midiOut.ts';
import { keyPitchClass } from '../src/dj/feedbackState.ts';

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
    hot: Array.from({ length: 8 }, () => ({ stored: false, playing: false })),
    bpm: 128,
    duration: 240,
    time: 0,
    pitchPct: 0,
    cueTime: 0,
    keyIndex: 9,
    channelLive: true,
    ...overrides,
  };
}

function find(state: FeedbackState, model: 'ddj-1000' | 'ddj-two-deck', key: string, blinkOn = true) {
  return buildFeedback(state, model, blinkOn).get(key);
}

test('model selection covers DDJ-1000 class and 2-deck units', () => {
  assert.equal(feedbackModelFor('DDJ-1000 MIDI'), 'ddj-1000');
  assert.equal(feedbackModelFor('DDJ-FLX10'), 'ddj-1000');
  assert.equal(feedbackModelFor('DDJ-400'), 'ddj-two-deck');
  assert.equal(feedbackModelFor('DDJ-RB MIDI'), 'ddj-two-deck');
  assert.deepEqual(padChannelFor('ddj-1000', 'A'), 7);
  assert.deepEqual(padChannelFor('ddj-1000', 'B'), 9);
  assert.deepEqual(padChannelFor('ddj-1000', 'D'), 13);
  assert.equal(padChannelFor('ddj-two-deck', 'B'), 8);
  assert.equal(padChannelFor('ddj-two-deck', 'C'), undefined);
});

test('deck lamps follow app state: play, cue, sync, master, PFL, key lock, slip, quantize', () => {
  const idle = { decks: { A: deck() }, beatFxOn: false };
  assert.deepEqual(find(idle, 'ddj-1000', 'lamp:0:play'), { key: 'lamp:0:play', status: 0x90, data1: 0x0b, data2: 0, label: 'Deck 1 play' });
  assert.equal(find(idle, 'ddj-1000', 'lamp:0:cue')?.data2, 0x7f);
  assert.equal(find(idle, 'ddj-1000', 'lamp:0:key')?.data2, 0x7f);
  assert.equal(find(idle, 'ddj-1000', 'lamp:0:quantize')?.data2, 0x7f);

  const playing = { decks: { B: deck({ atCue: false, playing: true, sync: true, master: true, pfl: true, slip: true }) }, beatFxOn: false };
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:play')?.status, 0x91);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:play')?.data2, 0x7f);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:cue')?.data2, 0);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:sync')?.data1, 0x58);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:sync')?.data2, 0x7f);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:master')?.data1, 0x5c);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:master')?.data2, 0x7f);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:pfl')?.data1, 0x54);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:pfl')?.data2, 0x7f);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:slip')?.data1, 0x40);
  assert.equal(find(playing, 'ddj-1000', 'lamp:1:slip')?.data2, 0x7f);
});

test('loop lamps light while a loop runs and reloop blinks', () => {
  const looped = { decks: { A: deck({ loopActive: true, reloopReady: true }) }, beatFxOn: false };
  assert.equal(find(looped, 'ddj-1000', 'lamp:0:loopin')?.data1, 0x10);
  assert.equal(find(looped, 'ddj-1000', 'lamp:0:loopin')?.data2, 0x7f);
  assert.equal(find(looped, 'ddj-1000', 'lamp:0:loopout')?.data2, 0x7f);
  assert.equal(find(looped, 'ddj-1000', 'lamp:0:beatloop')?.data2, 0x7f);
  assert.equal(find(looped, 'ddj-1000', 'lamp:0:reloop')?.data2, 0x7f, 'blink on');
  assert.equal(find(looped, 'ddj-1000', 'lamp:0:reloop', false)?.data2, 0, 'blink off');
});

test('hot cue pads use the rekordbox colour palette and blink while that cue plays', () => {
  const hot = Array.from({ length: 8 }, (_, index) => ({ stored: index < 3, playing: index === 1 }));
  const state = { decks: { A: deck({ playing: true, atCue: false, hot }), B: deck({ hot: Array.from({ length: 8 }, () => ({ stored: false, playing: false })) }) }, beatFxOn: false };
  const map = buildFeedback(state, 'ddj-1000', true);
  assert.equal(map.get('pad:7:0')?.data2, HOT_CUE_COLORS[0]);
  assert.equal(map.get('pad:7:1')?.data2, HOT_CUE_COLORS[1], 'cue 2 is playing: lit on blink phase');
  assert.equal(buildFeedback(state, 'ddj-1000', false).get('pad:7:1')?.data2, 0, 'cue 2 is playing: dark on the other blink phase');
  assert.equal(map.get('pad:7:2')?.data2, HOT_CUE_COLORS[2]);
  assert.equal(map.get('pad:7:3')?.data2, 0);
  assert.equal(map.get('pad:7:0')?.status, 0x97);
  assert.equal(map.get('pad:9:0')?.status, 0x99, 'deck B pads use channel 10');
  assert.equal(HOT_CUE_COLORS[1], 18);
});

test('beat FX on message uses the latched 94 46 state the unit reports', () => {
  const state = { decks: { A: deck() }, beatFxOn: true };
  const message = find(state, 'ddj-1000', 'fx:beatfx');
  assert.equal(message?.status, 0x94);
  assert.equal(message?.data1, 0x46);
  assert.equal(message?.data2, 0x7f);
  assert.equal(find({ decks: {}, beatFxOn: false }, 'ddj-1000', 'fx:beatfx')?.data2, 0);
});

test('jog display messages: position, BPM, speed, time, cue marker, key, icons, ring', () => {
  assert.deepEqual(split14(9999), { msb: 0x4e, lsb: 0x0f });
  assert.equal(bpm14(128.0), 1280);
  assert.equal(bpm14(0), 0);
  assert.equal(angle14(359), 0x267);
  assert.equal(speed14(0), 5000);
  assert.equal(speed14(-100), 0);
  assert.equal(speed14(100), 9999);
  assert.equal(Math.round(platterAngle(0.9)), 180);

  const state = { decks: { A: deck({ playing: true, atCue: false, time: 65, bpm: 128, master: true, sync: false }) }, beatFxOn: false };
  const map = buildFeedback(state, 'ddj-1000', true);
  const bpmMsb = map.get('jog:0:bpm');
  const bpmLsb = map.get('jog:0:bpm' + 'lsb');
  assert.equal(bpmMsb?.status, 0xb0);
  assert.equal(bpmMsb?.data1, 21);
  assert.equal(bpmMsb?.data2, 1280 >> 7);
  assert.equal(bpmLsb?.data1, 53);
  assert.equal(bpmLsb?.data2, 1280 & 0x7f);
  assert.equal(map.get('jog:0:min')?.data1, 66);
  assert.equal(map.get('jog:0:min')?.data2, 1);
  assert.equal(map.get('jog:0:sec')?.data1, 67);
  assert.equal(map.get('jog:0:sec')?.data2, 5);
  assert.equal(map.get('jog:0:timemode')?.data2, 0x7f);
  assert.equal(map.get('jog:0:key')?.data1, 73);
  assert.equal(map.get('jog:0:key')?.data2, 9);
  assert.equal(map.get('jog:0:keyvar')?.data2, 0x0d);
  assert.equal(map.get('jog:0:master')?.data2, 0x7f);
  assert.equal(map.get('jog:0:syncicon')?.data2, 0);
  assert.equal(map.get('jog:0:ring')?.data1, 91);
  assert.equal(map.get('jog:0:ring')?.data2, 1);
  assert.equal(map.get('jog:0:cue')?.data1, 23);

  const noCue = { decks: { A: deck({ cueTime: -1 }) }, beatFxOn: false };
  assert.equal(buildFeedback(noCue, 'ddj-1000', true).get('jog:0:cue')?.data2, 0x7f);
  assert.equal(buildFeedback(noCue, 'ddj-1000', true).get('jog:0:cue' + 'l')?.data1, 0x37);

  // 2-deck models have no jog screens; they must not get jog display messages.
  assert.equal(buildFeedback(state, 'ddj-two-deck', true).has('jog:0:bpm'), false);
});

test('FeedbackEngine sends only state changes, paces batches, and does not echo inputs', () => {
  const engine = new FeedbackEngine('ddj-1000', 8, 4);
  const state: FeedbackState = { decks: { A: deck() }, beatFxOn: false };
  const first = engine.update(state, true, 0);
  assert.ok(first.messages.length > 0);
  assert.ok(first.messages.length <= 4, 'batch limited');
  assert.ok(first.pending > 0, 'remaining changes wait for the next paced batch');
  const tooSoon = engine.update(state, true, 3);
  assert.equal(tooSoon.messages.length, 0, 'no sends inside the minimum interval');
  assert.ok(tooSoon.pending > 0);

  // Drain the rest.
  let now = 10;
  let guard = 0;
  while (engine.update(state, true, now).pending > 0 && guard < 200) {
    now += 10;
    guard += 1;
  }
  const settled = engine.update(state, true, now + 10);
  assert.equal(settled.messages.length, 0, 'settled state sends nothing');
  assert.equal(settled.pending, 0);

  // A state change sends only the changed controls.
  const changed = engine.update({ decks: { A: deck({ playing: true }) }, beatFxOn: false }, true, now + 20);
  assert.deepEqual(changed.messages.map((message) => message.key), ['lamp:0:play']);

  // Echo suppression: an inbound message identical to a desired output is dropped briefly.
  const echoEngine = new FeedbackEngine('ddj-1000', 0, 64);
  echoEngine.noteIncoming(0x90, 0x0b, 0x7f, 100);
  const echoed = echoEngine.update({ decks: { A: deck({ playing: true }) }, beatFxOn: false }, true, 105);
  assert.equal(echoed.messages.some((message) => message.status === 0x90 && message.data1 === 0x0b && message.data2 === 0x7f), false);
  assert.ok(echoed.messages.some((message) => message.key === 'lamp:0:play' && message.data2 === 0) === false);
  const later = echoEngine.update({ decks: { A: deck({ playing: true }) }, beatFxOn: false }, true, 140);
  assert.ok(later.messages.some((message) => message.key === 'lamp:0:play' && message.data2 === 0x7f), 'echo window expired');

  // A model change or reset makes the next update resend the full state.
  engine.setModel('ddj-two-deck');
  const resend = engine.update(state, true, now + 40);
  assert.ok(resend.messages.length > 0);
  assert.deepEqual(Array.from(messageBytes({ status: 0x94, data1: 0x46, data2: 0x7f })), [0x94, 0x46, 0x7f]);
});

test('key pitch class mapping for the jog display key note', () => {
  assert.equal(keyPitchClass('8A'), 9);
  assert.equal(keyPitchClass('8B'), 0);
  assert.equal(keyPitchClass('11A'), 6);
  assert.equal(keyPitchClass(''), null);
});
