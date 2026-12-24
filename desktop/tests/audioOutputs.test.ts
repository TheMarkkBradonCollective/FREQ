import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseAudioOutputLines } from '../electron/devices/audioOutputs.ts';

test('Windows output endpoint lines become clean unique device entries', () => {
  const parsed = parseAudioOutputLines('Speakers (Realtek(R) Audio)\r\n\r\nSpeakers (DDJ-RB)\nSpeakers (Realtek(R) Audio)\nHeadphones (DDJ-1000)\n');
  assert.deepEqual(parsed.map((item) => item.name), [
    'Speakers (Realtek(R) Audio)',
    'Speakers (DDJ-RB)',
    'Headphones (DDJ-1000)',
  ]);
  assert.equal(parsed[1].source, 'windows');
  assert.equal(new Set(parsed.map((item) => item.id)).size, 3);
});

test('DDJ-RB and DDJ-1000 profiles carry output hints for the controller sound card', () => {
  const rb = JSON.parse(readFileSync(new URL('../controllers/profiles/pioneer-ddj-rb.json', import.meta.url), 'utf8'));
  const dm = JSON.parse(readFileSync(new URL('../controllers/profiles/pioneer-ddj-1000.json', import.meta.url), 'utf8'));
  assert.equal(rb.decks, 2);
  assert.equal(dm.decks, 4);
  assert.ok(rb.match.midiPortSubstrings.includes('DDJ-RB'));
  assert.ok(dm.match.midiPortSubstrings.includes('DDJ-1000'));
  for (const profile of [rb, dm]) {
    assert.ok(profile.audioOutputs.master.some((token: string) => /DDJ-(RB|1000)/.test(token)), `${profile.id} master hints`);
    assert.ok(profile.audioOutputs.cue.some((token: string) => /PHONES|HEADPHONES|CUE/i.test(token)), `${profile.id} cue hints`);
    assert.ok(profile.audioHints.some((line: string) => /channels 3\/4/i.test(line)), `${profile.id} states the USB channel limit`);
  }
  // The controller sound card name is matched by the output hints.
  const controllerInWindow = (name: string, tokens: string[]) => tokens.some((token) => name.toLowerCase().includes(token.toLowerCase()));
  assert.equal(controllerInWindow('Speakers (DDJ-RB)', rb.audioOutputs.master), true);
  assert.equal(controllerInWindow('Speakers (DDJ-1000)', dm.audioOutputs.master), true);
  assert.equal(controllerInWindow('Headphones (DDJ-1000)', dm.audioOutputs.cue), true);
});
