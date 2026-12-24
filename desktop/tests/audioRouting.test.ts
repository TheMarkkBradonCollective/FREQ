import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ROUTING_SETTINGS,
  ROUTE_AUTO,
  ROUTE_DEFAULT,
  broadcastInputs,
  controllerFromName,
  cueInputs,
  cueMixGains,
  effectiveWasapiMode,
  isControllerCueOutput,
  normalizeRoutingSettings,
  resolveRoutes,
  type AudioOutputDevice,
} from '../src/audioRouting.ts';

const laptop: AudioOutputDevice = { id: 'laptop-spk', label: 'Speakers (Realtek(R) Audio)', isDefault: true, selectable: true };
const laptopPhones: AudioOutputDevice = { id: 'laptop-hp', label: 'Headphones (Realtek(R) Audio)', selectable: true };
const ddjRb: AudioOutputDevice = { id: 'rb-main', label: 'Speakers (DDJ-RB)', selectable: true };
const ddjRbPhones: AudioOutputDevice = { id: 'rb-phones', label: 'Headphones (DDJ-RB)', selectable: true };
const ddj1000: AudioOutputDevice = { id: 'dm-main', label: 'Speakers (DDJ-1000)', selectable: true };
const ddj1000Phones: AudioOutputDevice = { id: 'dm-phones', label: 'Headphones (DDJ-1000)', selectable: true };

test('default settings are phone-safe and light for a low-end laptop', () => {
  const settings = normalizeRoutingSettings(undefined);
  assert.deepEqual(settings, DEFAULT_ROUTING_SETTINGS);
  assert.equal(settings.masterTarget, ROUTE_AUTO);
  assert.equal(settings.cueTarget, ROUTE_AUTO);
  assert.equal(settings.cueMix, 0, 'starts cue only; no master doubling on one output');
  assert.equal(settings.splitCue, false);
  assert.equal(settings.micToMaster, true);
  assert.equal(settings.micToStream, true);
  assert.equal(settings.micToCue, false);
  assert.equal(settings.wasapiMode, 'shared');
  assert.ok(settings.bufferSize <= 512, 'sensible low-end buffer');
  // Bad stored values are repaired, not trusted.
  const repaired = normalizeRoutingSettings({ cueMix: 9, cueLevel: -4, bufferSize: 9999, latencyMode: 'turbo', wasapiMode: 'magic' });
  assert.equal(repaired.cueMix, 1);
  assert.equal(repaired.cueLevel, 0);
  assert.equal(repaired.bufferSize, 512);
  assert.equal(repaired.latencyMode, 'balanced');
  assert.equal(repaired.wasapiMode, 'shared');
});

test('controller with its own sound card defaults master to controller and cue to a separate output', () => {
  // DDJ-RB: Windows usually shows one stereo endpoint. Master -> controller, cue -> laptop/second output.
  const rb = resolveRoutes(DEFAULT_ROUTING_SETTINGS, [laptop, laptopPhones, ddjRb], 'DDJ-RB MIDI');
  assert.equal(rb.masterId, 'rb-main');
  assert.equal(rb.masterSource, 'auto');
  assert.equal(rb.cueId, 'laptop-spk', 'cue falls back to a real second output, never the controller main pair');
  assert.equal(rb.cueSource, 'auto');
  assert.equal(rb.controllerSoundCard, true);
  assert.equal(rb.outputsSeparate, true);
  assert.equal(rb.fallback.master, undefined);
  assert.ok(rb.notices.some((line) => /channels 3\/4/i.test(line)), 'states the DDJ USB channel limit plainly');

  // DDJ-1000 with a separate Windows headphone endpoint: master -> controller main, cue -> controller phones.
  const dm = resolveRoutes(DEFAULT_ROUTING_SETTINGS, [laptop, ddj1000, ddj1000Phones], 'DDJ-1000 MIDI');
  assert.equal(dm.masterId, 'dm-main');
  assert.equal(dm.cueId, 'dm-phones');
  assert.equal(dm.masterSource, 'auto');
  assert.equal(dm.cueSource, 'auto');
  assert.ok(dm.notices.some((line) => /controller headphone output/i.test(line)));

  // DDJ-1000 with only one endpoint: master -> controller, cue -> laptop headphone.
  const dmOne = resolveRoutes(DEFAULT_ROUTING_SETTINGS, [laptop, laptopPhones, ddj1000], 'DDJ-1000 MIDI');
  assert.equal(dmOne.masterId, 'dm-main');
  assert.equal(dmOne.cueId, 'laptop-spk');
  assert.equal(isControllerCueOutput('Headphones (DDJ-1000)', controllerFromName('DDJ-1000 MIDI')), true);
});

test('no controller means both routes stay on the system default and cue never duplicates master', () => {
  const res = resolveRoutes(DEFAULT_ROUTING_SETTINGS, [laptop, laptopPhones]);
  assert.equal(res.masterId, '');
  assert.equal(res.cueId, '');
  assert.equal(res.masterSource, 'auto');
  assert.equal(res.cueSource, 'auto');
  assert.equal(res.outputsSeparate, false);
  assert.match(res.masterLabel, /System default/);
  assert.ok(res.notices.some((line) => /same output/i.test(line)));
});

test('manual choices win over automatic controller defaults', () => {
  const settings = {
    ...DEFAULT_ROUTING_SETTINGS,
    masterTarget: 'laptop-hp',
    masterTargetName: 'Headphones (Realtek(R) Audio)',
    cueTarget: ROUTE_DEFAULT,
  };
  const res = resolveRoutes(settings, [laptop, laptopPhones, ddj1000, ddj1000Phones], 'DDJ-1000 MIDI');
  assert.equal(res.masterId, 'laptop-hp');
  assert.equal(res.masterSource, 'manual');
  assert.equal(res.cueId, '');
  assert.equal(res.cueSource, 'default');
});

test('hot plug fallback: unplugging the controller moves master to the laptop and keeps the show alive', () => {
  const settings = {
    ...DEFAULT_ROUTING_SETTINGS,
    masterTarget: 'dm-main',
    masterTargetName: 'Speakers (DDJ-1000)',
    cueTarget: 'dm-phones',
    cueTargetName: 'Headphones (DDJ-1000)',
  };
  const plugged = [laptop, laptopPhones, ddj1000, ddj1000Phones];
  const before = resolveRoutes(settings, plugged, 'DDJ-1000 MIDI');
  assert.equal(before.masterId, 'dm-main');
  assert.equal(before.cueId, 'dm-phones');
  assert.equal(before.fallback.master, undefined);

  // Unplug the controller: both selected devices vanish from the list.
  const unplugged = [laptop, laptopPhones];
  const after = resolveRoutes(settings, unplugged, 'DDJ-1000 MIDI');
  assert.equal(after.masterId, 'laptop-spk', 'master falls back to the laptop output');
  assert.equal(after.cueId, 'laptop-spk', 'cue falls back to the laptop output');
  assert.equal(after.masterSource, 'fallback');
  assert.equal(after.cueSource, 'fallback');
  assert.equal(after.fallback.master, 'Speakers (DDJ-1000)');
  assert.equal(after.fallback.cue, 'Headphones (DDJ-1000)');
  assert.match(after.status, /Speakers \(DDJ-1000\) was unplugged/i);
  assert.match(after.status, /show keeps running/i);
  assert.match(after.status, /switches back/i);

  // Plug it back in: the same settings restore the controller outputs with no restart.
  const replugged = resolveRoutes(settings, plugged, 'DDJ-1000 MIDI');
  assert.equal(replugged.masterId, 'dm-main');
  assert.equal(replugged.cueId, 'dm-phones');
  assert.equal(replugged.fallback.master, undefined);
  assert.equal(replugged.fallback.cue, undefined);
  assert.match(replugged.status, /Master: Speakers \(DDJ-1000\)/);
});

test('hot plug fallback uses the last known laptop device when one was remembered', () => {
  const settings = {
    ...DEFAULT_ROUTING_SETTINGS,
    masterTarget: 'rb-main',
    masterTargetName: 'Speakers (DDJ-RB)',
    cueTarget: ROUTE_AUTO,
    lastLaptopMasterId: 'laptop-hp',
    lastLaptopMasterName: 'Headphones (Realtek(R) Audio)',
    lastLaptopCueId: 'laptop-hp',
  };
  const after = resolveRoutes(settings, [laptop, laptopPhones], 'DDJ-RB MIDI');
  assert.equal(after.masterId, 'laptop-hp');
  assert.equal(after.cueId, '', 'auto cue returns to the Windows default when the controller goes away');
  assert.equal(after.masterSource, 'fallback');
  assert.equal(after.masterFallbackName, 'Speakers (DDJ-RB)');
  assert.match(after.cueLabel, /System default/);
});

test('cue mix math: equal power blend and split cue (cue left, master right)', () => {
  const cueOnly = cueMixGains(0, false);
  assert.equal(cueOnly.cue, 1);
  assert.ok(Math.abs(cueOnly.master) < 1e-12);
  assert.equal(cueOnly.split, null);

  const middle = cueMixGains(0.5, false);
  assert.ok(Math.abs(middle.cue - Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(middle.master - Math.SQRT1_2) < 1e-9);
  // Equal-power: squares sum to one.
  assert.ok(Math.abs(middle.cue ** 2 + middle.master ** 2 - 1) < 1e-9);

  const masterOnly = cueMixGains(1, false);
  assert.ok(Math.abs(masterOnly.cue) < 1e-12);
  assert.equal(masterOnly.master, 1);

  const split = cueMixGains(0.25, true);
  assert.equal(split.cue, 1);
  assert.equal(split.master, 1);
  assert.deepEqual(split.split, { left: 'cue', right: 'master' });

  // Out-of-range values clamp.
  assert.equal(cueMixGains(-2, false).cue, 1);
  assert.equal(cueMixGains(5, false).master, 1);
});

test('cue never feeds the broadcast bus; mic routing is independent by choice', () => {
  const defaults = broadcastInputs({ micToStream: true });
  assert.ok(defaults.includes('mic'));
  assert.equal(defaults.includes('cue'), false);
  assert.equal(defaults.includes('pfl'), false);

  const noMicStream = broadcastInputs({ micToStream: false });
  assert.equal(noMicStream.includes('mic'), false);
  assert.equal(noMicStream.includes('cue'), false);
  assert.deepEqual(cueInputs({ micToCue: false }), ['pfl-decks']);
  assert.deepEqual(cueInputs({ micToCue: true }), ['pfl-decks', 'mic']);
  // Whatever the mic switches, cue is never an input of the stream.
  for (const micToStream of [true, false]) {
    for (const micToCue of [true, false]) {
      assert.equal(broadcastInputs({ micToStream }).includes('cue'), false);
      assert.equal(broadcastInputs({ micToStream }).includes('pfl-decks'), false);
      void micToCue;
    }
  }
});

test('WASAPI: shared mode is used; exclusive asks fall back honestly', () => {
  assert.equal(effectiveWasapiMode('shared').effective, 'shared');
  const ex = effectiveWasapiMode('exclusive');
  assert.equal(ex.requested, 'exclusive');
  assert.equal(ex.effective, 'shared');
  assert.match(ex.note, /not available/i);
  const future = effectiveWasapiMode('exclusive', { wasapiExclusive: true });
  assert.equal(future.effective, 'exclusive');
  assert.equal(future.note, '');
});
