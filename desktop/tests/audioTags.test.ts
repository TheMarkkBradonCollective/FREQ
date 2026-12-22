import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_PICTURE_BYTES, parseAudioTags } from '../../shared/audioTags.ts';
import { artworkFromBytes, generatedArtwork, paletteFromSeed, splitFileName } from '../src/dj/artwork.ts';

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const bytes = (...values: number[]) => Uint8Array.from(values);
const text = (value: string) => new TextEncoder().encode(value);

function u32(value: number): Uint8Array {
  return bytes((value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff);
}
function u32le(value: number): Uint8Array {
  return bytes(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
}
function synchsafe(value: number): Uint8Array {
  return bytes((value >>> 21) & 0x7f, (value >>> 14) & 0x7f, (value >>> 7) & 0x7f, value & 0x7f);
}
function atom(name: string, ...body: Uint8Array[]): Uint8Array {
  const payload = concat(...body);
  return concat(u32(8 + payload.length), text(name), payload);
}
function id3Frame(id: string, ...body: Uint8Array[]): Uint8Array {
  const payload = concat(...body);
  return concat(text(id), u32(payload.length), bytes(0, 0), payload);
}
function id3v2(...frames: Uint8Array[]): Uint8Array {
  const body = concat(...frames);
  return concat(text('ID3'), bytes(3, 0, 0), synchsafe(body.length), body);
}

const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9);
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7, 6);

test('ID3v2.3: titles, artist, album, genre, year, bpm, track and APIC JPEG', () => {
  const utf16le = concat(bytes(0xff, 0xfe), new Uint8Array(Buffer.from('Björk', 'utf16le')));
  const tag = id3v2(
    id3Frame('TIT2', bytes(3), text('Hyperballad')),
    id3Frame('TPE1', bytes(1), utf16le),
    id3Frame('TALB', bytes(0), text('Post')),
    id3Frame('TCON', bytes(0), text('Electronic')),
    id3Frame('TYER', bytes(0), text('1995')),
    id3Frame('TBPM', bytes(0), text('126.5')),
    id3Frame('TRCK', bytes(0), text('3/11')),
    id3Frame('APIC', bytes(0), text('image/jpeg'), bytes(0, 3), text('Cover'), bytes(0), JPEG),
  );
  const audio = concat(tag, bytes(0xff, 0xfb, 0x90, 0, 0, 0));
  const tags = parseAudioTags(audio);
  assert.equal(tags.title, 'Hyperballad');
  assert.equal(tags.artist, 'Björk');
  assert.equal(tags.album, 'Post');
  assert.equal(tags.genre, 'Electronic');
  assert.equal(tags.year, '1995');
  assert.equal(tags.bpm, 126.5);
  assert.equal(tags.track, '3');
  assert.equal(tags.picture?.mime, 'image/jpeg');
  assert.deepEqual(Array.from(tags.picture!.data), Array.from(JPEG));
});

test('ID3v2.2 PIC frame and UTF-16 BE text decode', () => {
  const bigEndian = concat(bytes(0xfe, 0xff), new Uint8Array(Buffer.from('Title', 'utf16le').swap16()));
  const picBody = concat(bytes(0), text('PNG'), bytes(3), bytes(0), PNG);
  const frame = concat(text('TT2'), bytes(0, 0, bigEndian.length + 1), bytes(2), bigEndian);
  const pic = concat(text('PIC'), bytes(0, 0, picBody.length), picBody);
  const body = concat(frame, pic);
  const audio = concat(text('ID3'), bytes(2, 0, 0), synchsafe(body.length), body);
  const tags = parseAudioTags(audio);
  assert.equal(tags.title, 'Title');
  assert.equal(tags.picture?.mime, 'image/png');
});

test('ID3v1 fallback when no ID3v2 tag exists', () => {
  const tag = new Uint8Array(128);
  tag.set(text('TAG'), 0);
  tag.set(text('Last Title'), 3);
  tag.set(text('Last Artist'), 33);
  tag.set(text('1999'), 93);
  const tags = parseAudioTags(concat(bytes(0xff, 0xfb, 0, 0), tag));
  assert.equal(tags.title, 'Last Title');
  assert.equal(tags.artist, 'Last Artist');
  assert.equal(tags.year, '1999');
});

test('MP4 ilst: title, artist, cover and track number', () => {
  const data = (type: number, payload: Uint8Array) => atom('data', bytes(0, 0, 0, type), bytes(0, 0, 0, 0), payload);
  const item = (name: string, payload: Uint8Array) => {
    const encoded = name.startsWith('\u00a9') ? concat(bytes(0xa9), text(name.slice(1))) : text(name);
    return concat(u32(8 + payload.length), encoded, payload);
  };
  const ilst = atom('ilst',
    item('\u00a9nam', data(1, text('Night Drive'))),
    item('\u00a9ART', data(1, text('Neon Fox'))),
    item('\u00a9alb', data(1, text('Midnight'))),
    item('\u00a9day', data(1, text('2024-05-01'))),
    item('trkn', data(0, bytes(0, 0, 0, 7, 0, 12, 0, 0))),
    item('covr', data(14, PNG)),
  );
  const moov = atom('moov', atom('udta', atom('meta', bytes(0, 0, 0, 0), ilst)));
  const file = concat(atom('ftyp', text('M4A '), bytes(0, 0, 0, 0)), moov, atom('mdat', bytes(1, 2, 3)));
  const tags = parseAudioTags(file);
  assert.equal(tags.title, 'Night Drive');
  assert.equal(tags.artist, 'Neon Fox');
  assert.equal(tags.album, 'Midnight');
  assert.equal(tags.year, '2024');
  assert.equal(tags.track, '7');
  assert.equal(tags.picture?.mime, 'image/png');
  assert.deepEqual(Array.from(tags.picture!.data), Array.from(PNG));
});

test('FLAC Vorbis comment and PICTURE block', () => {
  const comments = ['TITLE=Blue Monday', 'ARTIST=New Order', 'ALBUM=Power, Corruption & Lies', 'DATE=1983', 'BPM=130', 'TRACKNUMBER=1/10'];
  const vendor = text('test');
  const parts = [u32le(vendor.length), vendor, u32le(comments.length)];
  for (const line of comments) {
    const encoded = text(line);
    parts.push(u32le(encoded.length), encoded);
  }
  const commentBlock = concat(...parts);
  const mime = text('image/jpeg');
  const pictureBlock = concat(
    u32(3), u32(mime.length), mime, u32(0),
    u32(1), u32(1), u32(24), u32(0),
    u32(JPEG.length), JPEG,
  );
  const streamInfo = new Uint8Array(34);
  const block = (type: number, last: boolean, body: Uint8Array) => {
    const header = bytes((last ? 0x80 : 0) | type, (body.length >> 16) & 0xff, (body.length >> 8) & 0xff, body.length & 0xff);
    return concat(header, body);
  };
  const file = concat(
    text('fLaC'),
    block(0, false, streamInfo),
    block(4, false, commentBlock),
    block(6, true, pictureBlock),
  );
  const tags = parseAudioTags(file);
  assert.equal(tags.title, 'Blue Monday');
  assert.equal(tags.artist, 'New Order');
  assert.equal(tags.album, 'Power, Corruption & Lies');
  assert.equal(tags.year, '1983');
  assert.equal(tags.bpm, 130);
  assert.equal(tags.track, '1');
  assert.equal(tags.picture?.mime, 'image/jpeg');
  assert.deepEqual(Array.from(tags.picture!.data), Array.from(JPEG));
});

test('malformed and oversized data never throws and respects the picture cap', () => {
  assert.deepEqual(parseAudioTags(new Uint8Array(0)), {});
  assert.deepEqual(parseAudioTags(bytes(1, 2, 3, 4)), {});
  assert.deepEqual(parseAudioTags(text('ID3\x03\x00\x00\x7f\x7f\x7f\x7fGARBAGE')), {});
  // Truncated APIC frame claim: parse must stop cleanly.
  const truncated = concat(text('ID3'), bytes(3, 0, 0), synchsafe(20), text('TIT2'), u32(999), bytes(0, 0), text('hi'));
  assert.deepEqual(parseAudioTags(truncated), {});

  const huge = new Uint8Array(MAX_PICTURE_BYTES + 10);
  huge.set([0xff, 0xd8, 0xff], 0);
  const apic = concat(bytes(0), text('image/jpeg'), bytes(0, 3), bytes(0), huge);
  const frame = concat(text('APIC'), u32(apic.length), bytes(0, 0), apic);
  const tag = concat(text('ID3'), bytes(3, 0, 0), synchsafe(frame.length), frame);
  const tags = parseAudioTags(tag);
  assert.equal(tags.picture, undefined);
});

test('artwork helpers: cover URL is a blob URL, palette and initials fallback', () => {
  const apic = concat(bytes(0), text('image/jpeg'), bytes(0, 3), bytes(0), JPEG);
  const frame = concat(text('APIC'), u32(apic.length), bytes(0, 0), apic);
  const title = concat(text('TIT2'), u32(5), bytes(0, 0), bytes(0), text('Song'));
  const body = concat(title, frame);
  const file = concat(text('ID3'), bytes(3, 0, 0), synchsafe(body.length), body);

  // Cover present: a blob URL when the platform supports it (browser and Node 24), else fallback tile.
  const art = artworkFromBytes(file, 'Artist - File Name.mp3');
  assert.equal(art.title, 'Song');
  assert.equal(art.artist, 'Artist');
  if (typeof URL.createObjectURL === 'function') {
    assert.equal(art.generated, false);
    assert.ok(art.coverUrl && art.coverUrl.startsWith('blob:'), `cover URL is a blob URL, got ${art.coverUrl}`);
    URL.revokeObjectURL(art.coverUrl!);
  } else {
    assert.equal(art.generated, true);
    assert.equal(art.coverUrl, undefined);
  }
  assert.match(art.palette.primary, /^#[0-9a-f]{6}$/);

  const generated = generatedArtwork('03 - DJ Shadow - Midnight in a Perfect World.mp3');
  assert.equal(generated.title, 'Midnight in a Perfect World');
  assert.equal(generated.artist, 'DJ Shadow');
  assert.equal(generated.initials, 'MI');
  assert.deepEqual(paletteFromSeed('same'), paletteFromSeed('same'));
  assert.equal(generated.generated, true);
});

test('splitFileName handles common download names', () => {
  assert.deepEqual(splitFileName('01 - Daft Punk - Around The World.mp3'), { artist: 'Daft Punk', title: 'Around The World' });
  assert.deepEqual(splitFileName('Calvin_Harris_-_Feel_So_Close.flac'), { artist: 'Calvin Harris', title: 'Feel So Close' });
  assert.deepEqual(splitFileName('No Artist Here.wav'), { artist: '', title: 'No Artist Here' });
  assert.deepEqual(splitFileName('folder%20name/07.%20Artist%20-%20Mix%20(Extended).ogg'), { artist: 'Artist', title: 'Mix (Extended)' });
});
