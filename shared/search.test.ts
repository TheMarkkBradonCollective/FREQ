import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesSearch, normalizeSearchText, withinOneEdit } from './search.ts';

const station = ['Night Bass', 'dj bass', 'EDM / House', 'Late night house sessions'];

test('search text ignores case, punctuation and accents', () => {
  assert.equal(normalizeSearchText('  Café  R&B / Soul!! '), 'cafe r b soul');
  assert.equal(normalizeSearchText('The_Frequency'), 'the frequency');
  assert.equal(normalizeSearchText(null), '');
});

test('search matches any word order and partial words', () => {
  assert.equal(matchesSearch(station, 'bass night'), true);
  assert.equal(matchesSearch(station, 'night bass'), true);
  assert.equal(matchesSearch(station, 'NIGHT-BASS'), true);
  assert.equal(matchesSearch(station, 'house'), true);
  assert.equal(matchesSearch(station, 'hou'), true);
  assert.equal(matchesSearch(station, 'jazz'), false);
  assert.equal(matchesSearch(station, ''), false);
});

test('search forgives one small typo on longer words', () => {
  assert.equal(withinOneEdit('bass', 'bass'), true);
  assert.equal(withinOneEdit('bass', 'basy'), true);
  assert.equal(withinOneEdit('bass', 'basss'), true);
  assert.equal(withinOneEdit('bass', 'basp'), true);
  assert.equal(withinOneEdit('bass', 'bazz'), false);
  assert.equal(withinOneEdit('bass', 'bzzz'), false);
  assert.equal(matchesSearch(station, 'nigt'), true);
  assert.equal(matchesSearch(station, 'sesions'), true);
  assert.equal(matchesSearch(station, 'qwerty'), false);
});
