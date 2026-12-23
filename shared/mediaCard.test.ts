import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MEDIA_ALBUM,
  MEDIA_ARTWORK_SIZES,
  MEDIA_FALLBACK_TITLE,
  mediaArtworkEntries,
  mediaCardInfo,
} from './mediaCard.ts';

test('card uses the station as artist and the current track as title', () => {
  const card = mediaCardInfo({
    stationName: 'TheFrequency',
    trackTitle: 'Midnight City',
    showTitle: 'Late Drive',
  });
  assert.equal(card.title, 'Midnight City');
  assert.equal(card.artist, 'TheFrequency');
  assert.equal(card.album, MEDIA_ALBUM);
});

test('card falls back to the show name, then a live title, when no track is loaded', () => {
  assert.equal(mediaCardInfo({ stationName: 'TheFrequency', showTitle: 'Late Drive' }).title, 'Late Drive');
  assert.equal(mediaCardInfo({ stationName: 'TheFrequency', trackTitle: '   ' }).title, MEDIA_FALLBACK_TITLE);
  assert.equal(mediaCardInfo({ stationName: '  ' }).artist, 'FREQ');
  assert.equal(mediaCardInfo({ stationName: 'TheFrequency', trackTitle: '  Song   Name  ' }).title, 'Song Name');
});

test('artwork points at every shipped FREQ icon size', () => {
  const entries = mediaArtworkEntries('https://freq.example/app/?station=one');
  assert.equal(entries.length, MEDIA_ARTWORK_SIZES.length);
  assert.deepEqual(entries.map((entry) => entry.sizes), MEDIA_ARTWORK_SIZES.map((size) => `${size}x${size}`));
  assert.equal(entries[0].src, 'https://freq.example/app/icons/icon-96.png');
  assert.equal(entries.at(-1)?.src, 'https://freq.example/app/icons/icon-512.png');
  assert.ok(entries.every((entry) => entry.type === 'image/png'));
});
