/**
 * Embedded audio tag + cover art reader. Pure functions on raw bytes.
 * Supports MP3 (ID3v2.2/2.3/2.4 + ID3v1 fallback), MP4/M4A (ilst),
 * FLAC (Vorbis comment + PICTURE) and Ogg Vorbis / Opus comments.
 * Never throws on malformed data; missing or invalid fields stay undefined.
 */

export type AudioPicture = { mime: string; data: Uint8Array };

export type AudioTags = {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  year?: string;
  bpm?: number;
  track?: string;
  picture?: AudioPicture;
};

/** Largest embedded picture we accept (5 MB). Larger pictures are ignored. */
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
/** Largest tag region we scan inside a file (48 MB). */
export const MAX_SCAN_BYTES = 48 * 1024 * 1024;

function clean(text: string): string | undefined {
  const out = text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  return out.length ? out : undefined;
}

function latin1(data: Uint8Array): string {
  let out = '';
  for (let i = 0; i < data.length; i += 1) out += String.fromCharCode(data[i]);
  return out;
}

function utf8(data: Uint8Array): string {
  try {
    return new TextDecoder('utf-8').decode(data);
  } catch {
    return latin1(data);
  }
}

function utf16(data: Uint8Array, bigEndian: boolean): string {
  try {
    return new TextDecoder(bigEndian ? 'utf-16be' : 'utf-16le').decode(data);
  } catch {
    let out = '';
    for (let i = 0; i + 1 < data.length; i += 2) {
      const code = bigEndian ? (data[i] << 8) | data[i + 1] : data[i] | (data[i + 1] << 8);
      out += String.fromCharCode(code);
    }
    return out;
  }
}

function decodeText(data: Uint8Array, encoding: number): string {
  if (!data.length) return '';
  if (encoding === 0) return latin1(data);
  if (encoding === 3) return utf8(data);
  if (encoding === 1) {
    if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff) return utf16(data.subarray(2), true);
    if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) return utf16(data.subarray(2), false);
    return utf16(data, false);
  }
  if (encoding === 2) return utf16(data, true);
  return utf8(data);
}

function u32be(bytes: Uint8Array, at: number): number {
  return ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
}

function u24be(bytes: Uint8Array, at: number): number {
  return (bytes[at] << 16) | (bytes[at + 1] << 8) | bytes[at + 2];
}

function synchsafe(bytes: Uint8Array, at: number): number {
  return ((bytes[at] & 0x7f) << 21) | ((bytes[at + 1] & 0x7f) << 14) | ((bytes[at + 2] & 0x7f) << 7) | (bytes[at + 3] & 0x7f);
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  let out = '';
  for (let i = 0; i < length && at + i < bytes.length; i += 1) out += String.fromCharCode(bytes[at + i]);
  return out;
}

function findZero(bytes: Uint8Array, from: number, to: number): number {
  for (let i = from; i < to; i += 1) if (bytes[i] === 0) return i;
  return to;
}

function findTerminator(bytes: Uint8Array, from: number, to: number, step: number): number {
  if (step === 1) return findZero(bytes, from, to);
  for (let i = from; i + 1 < to; i += 2) if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
  return to;
}

function setText(tags: AudioTags, field: 'title' | 'artist' | 'album' | 'genre' | 'year' | 'track', raw: string) {
  const value = clean(raw);
  if (!value) return;
  if (!tags[field]) tags[field] = value;
}

function setBpm(tags: AudioTags, raw: string | number) {
  const value = typeof raw === 'number' ? raw : Number.parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(value) || value < 20 || value > 400) return;
  if (tags.bpm === undefined) tags.bpm = Math.round(value * 10) / 10;
}

function setYear(tags: AudioTags, raw: string) {
  const match = raw.match(/\b(\d{4})\b/);
  if (match) setText(tags, 'year', match[1]);
}

function normalizedMime(mime: string, fallback = 'image/jpeg'): string | undefined {
  const value = mime.trim().toLowerCase();
  if (!value || value === '-->') return undefined;
  if (value.includes('png')) return 'image/png';
  if (value.includes('jpg') || value.includes('jpeg')) return 'image/jpeg';
  if (value.includes('webp')) return 'image/webp';
  if (value.includes('gif')) return 'image/gif';
  if (value.includes('/')) return value;
  return fallback;
}

function setPicture(tags: AudioTags, mime: string, data: Uint8Array) {
  if (tags.picture) return;
  if (!data.length || data.length > MAX_PICTURE_BYTES) return;
  const type = normalizedMime(mime);
  if (!type) return;
  // Sniff magic bytes so a wrong mime in the tag still renders.
  let finalType = type;
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) finalType = 'image/jpeg';
  else if (data.length >= 8 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) finalType = 'image/png';
  tags.picture = { mime: finalType, data: data.slice() };
}

/* ---------------- ID3v2 ---------------- */

function parseId3v2(bytes: Uint8Array): { tags: AudioTags; end: number } {
  const tags: AudioTags = {};
  if (bytes.length < 10 || ascii(bytes, 0, 3) !== 'ID3') return { tags, end: 0 };
  const version = bytes[3];
  const flags = bytes[5];
  const size = synchsafe(bytes, 6);
  const end = Math.min(bytes.length, 10 + size);
  let p = 10;
  if (flags & 0x40) {
    if (p + 4 > end) return { tags, end };
    if (version === 4) p += synchsafe(bytes, p);
    else p += 4 + u32be(bytes, p);
  }
  const headerSize = version === 2 ? 6 : 10;
  while (p + headerSize <= end) {
    const id = ascii(bytes, p, version === 2 ? 3 : 4);
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    let frameSize: number;
    let dataStart: number;
    if (version === 2) {
      frameSize = u24be(bytes, p + 3);
      dataStart = p + 6;
    } else {
      frameSize = version === 4 ? synchsafe(bytes, p + 4) : u32be(bytes, p + 4);
      dataStart = p + 10;
    }
    p += headerSize;
    if (frameSize <= 0 || dataStart + frameSize > end) break;
    const frameEnd = dataStart + frameSize;
    const body = bytes.subarray(dataStart, frameEnd);

    if (id === 'TIT2' || id === 'TT2') setText(tags, 'title', decodeText(body.subarray(1), body[0]));
    else if (id === 'TPE1' || id === 'TP1') setText(tags, 'artist', decodeText(body.subarray(1), body[0]));
    else if (id === 'TALB' || id === 'TAL') setText(tags, 'album', decodeText(body.subarray(1), body[0]));
    else if (id === 'TCON' || id === 'TCO') setText(tags, 'genre', decodeText(body.subarray(1), body[0]));
    else if (id === 'TYER' || id === 'TYE' || id === 'TDRC' || id === 'TDOR') setYear(tags, decodeText(body.subarray(1), body[0]));
    else if (id === 'TBPM' || id === 'TBP') setBpm(tags, decodeText(body.subarray(1), body[0]));
    else if (id === 'TRCK' || id === 'TRK') setText(tags, 'track', decodeText(body.subarray(1), body[0]).split('/')[0]);
    else if (id === 'APIC' || id === 'PIC') {
      if (body.length > 8 && !tags.picture) {
        const enc = body[0];
        let q = 1;
        let mime = '';
        if (id === 'PIC') {
          const fmt = latin1(body.subarray(q, q + 3)).trim().toUpperCase();
          mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
          q += 3;
        } else {
          const mimeEnd = findZero(body, q, body.length);
          mime = latin1(body.subarray(q, mimeEnd));
          q = mimeEnd + 1;
        }
        q += 1; // picture type
        const step = enc === 1 || enc === 2 ? 2 : 1;
        const descEnd = findTerminator(body, q, body.length, step);
        q = descEnd + step;
        if (q < body.length) setPicture(tags, mime, body.subarray(q));
      }
    }
    p = frameEnd;
  }
  return { tags, end };
}

function parseId3v1(bytes: Uint8Array, tags: AudioTags) {
  if (bytes.length < 128) return;
  const start = bytes.length - 128;
  if (ascii(bytes, start, 3) !== 'TAG') return;
  const field = (offset: number, length: number) => clean(latin1(bytes.subarray(start + offset, start + offset + length))) || '';
  setText(tags, 'title', field(3, 30));
  setText(tags, 'artist', field(33, 30));
  setText(tags, 'album', field(63, 30));
  setYear(tags, field(93, 4));
  const comment = field(97, 30);
  if (comment && !comment.startsWith('ID3')) setText(tags, 'track', '');
}

/* ---------------- MP4 / M4A ---------------- */

function parseMp4(bytes: Uint8Array, tags: AudioTags) {
  const walk = (start: number, end: number, depth: number) => {
    if (depth > 8) return;
    let p = start;
    while (p + 8 <= end) {
      let size = u32be(bytes, p);
      const type = ascii(bytes, p + 4, 4);
      let header = 8;
      if (size === 1) {
        if (p + 16 > end) break;
        const high = u32be(bytes, p + 8);
        const low = u32be(bytes, p + 12);
        size = high * 4294967296 + low;
        header = 16;
      } else if (size === 0) {
        size = end - p;
      }
      if (size < header || p + size > end) break;
      const bodyStart = p + header;
      const bodyEnd = p + size;
      if (type === 'moov' || type === 'udta' || type === 'trak' || type === 'mdia' || type === 'minf' || type === 'stbl') {
        walk(bodyStart, bodyEnd, depth + 1);
      } else if (type === 'meta') {
        walk(bodyStart + 4, bodyEnd, depth + 1);
      } else if (type === 'ilst') {
        parseIlst(bytes, bodyStart, bodyEnd, tags);
      }
      p += size;
    }
  };
  walk(0, Math.min(bytes.length, MAX_SCAN_BYTES), 0);
}

function parseIlst(bytes: Uint8Array, start: number, end: number, tags: AudioTags) {
  let p = start;
  while (p + 8 <= end) {
    const size = u32be(bytes, p);
    if (size < 8 || p + size > end) break;
    const name = ascii(bytes, p + 4, 4);
    const itemEnd = p + size;
    let q = p + 8;
    while (q + 8 <= itemEnd) {
      const dataSize = u32be(bytes, q);
      const dataType = ascii(bytes, q + 4, 4);
      if (dataSize < 8 || q + dataSize > itemEnd) break;
      if (dataType === 'data' && dataSize >= 16) {
        const kind = u32be(bytes, q + 8) & 0xffffff;
        const payload = bytes.subarray(q + 16, q + dataSize);
        if (name === '\u00a9nam') setText(tags, 'title', kind === 2 ? utf16(payload, true) : utf8(payload));
        else if (name === '\u00a9ART' || (name === 'aART' && !tags.artist)) setText(tags, 'artist', kind === 2 ? utf16(payload, true) : utf8(payload));
        else if (name === '\u00a9alb') setText(tags, 'album', kind === 2 ? utf16(payload, true) : utf8(payload));
        else if (name === '\u00a9gen' || name === 'gnre') setText(tags, 'genre', kind === 2 ? utf16(payload, true) : utf8(payload));
        else if (name === '\u00a9day') setYear(tags, kind === 2 ? utf16(payload, true) : utf8(payload));
        else if (name === 'tmpo') {
          if (payload.length >= 2) setBpm(tags, (payload[0] << 8) | payload[1]);
          else if (payload.length >= 4) setBpm(tags, u32be(payload, 0));
        } else if (name === 'trkn') {
          if (payload.length >= 4) setText(tags, 'track', String((payload[2] << 8) | payload[3]));
        } else if (name === 'covr') {
          if (kind === 13 || kind === 0) setPicture(tags, 'image/jpeg', payload);
          else if (kind === 14) setPicture(tags, 'image/png', payload);
        }
      }
      q += dataSize;
    }
    p = itemEnd;
  }
}

/* ---------------- Vorbis comments (FLAC, Ogg) ---------------- */

function parseVorbisComment(bytes: Uint8Array, start: number, end: number, tags: AudioTags): number {
  const u32le = (at: number) => ((bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0);
  let p = start;
  if (p + 4 > end) return p;
  const vendorLen = u32le(p);
  p += 4 + vendorLen;
  if (p + 4 > end) return p;
  const count = u32le(p);
  p += 4;
  for (let i = 0; i < count && i < 4096 && p + 4 <= end; i += 1) {
    const len = u32le(p);
    p += 4;
    if (p + len > end) break;
    const line = utf8(bytes.subarray(p, p + len));
    p += len;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim().toUpperCase();
    const value = line.slice(eq + 1);
    if (key === 'TITLE') setText(tags, 'title', value);
    else if (key === 'ARTIST') setText(tags, 'artist', value);
    else if (key === 'ALBUM') setText(tags, 'album', value);
    else if (key === 'GENRE') setText(tags, 'genre', value);
    else if (key === 'DATE' || key === 'YEAR') setYear(tags, value);
    else if (key === 'BPM') setBpm(tags, value);
    else if (key === 'TRACKNUMBER') setText(tags, 'track', value.split('/')[0]);
  }
  return p;
}

function parseFlacPicture(bytes: Uint8Array, start: number, end: number, tags: AudioTags) {
  if (tags.picture || start + 32 > end) return;
  let p = start + 4; // picture type
  const mimeLen = u32be(bytes, p);
  p += 4;
  if (p + mimeLen + 4 > end) return;
  const mime = latin1(bytes.subarray(p, p + mimeLen));
  p += mimeLen;
  const descLen = u32be(bytes, p);
  p += 4 + descLen;
  if (p + 20 > end) return;
  p += 16; // width, height, depth, colours
  const dataLen = u32be(bytes, p);
  p += 4;
  const length = Math.min(dataLen, end - p);
  if (length > 0 && length <= MAX_PICTURE_BYTES) setPicture(tags, mime, bytes.subarray(p, p + length));
}

function parseFlac(bytes: Uint8Array, offset: number, tags: AudioTags): boolean {
  if (offset + 4 > bytes.length || ascii(bytes, offset, 4) !== 'fLaC') return false;
  let p = offset + 4;
  const limit = Math.min(bytes.length, offset + MAX_SCAN_BYTES);
  let blocks = 0;
  while (p + 4 <= limit && blocks < 256) {
    blocks += 1;
    const header = bytes[p];
    const last = (header & 0x80) !== 0;
    const type = header & 0x7f;
    const size = u24be(bytes, p + 1);
    p += 4;
    const end = Math.min(limit, p + size);
    if (type === 4) parseVorbisComment(bytes, p, end, tags);
    else if (type === 6) parseFlacPicture(bytes, p, end, tags);
    if (last) break;
    p = end;
  }
  return true;
}

function parseOgg(bytes: Uint8Array, tags: AudioTags): boolean {
  if (bytes.length < 28 || ascii(bytes, 0, 4) !== 'OggS') return false;
  const limit = Math.min(bytes.length, 512 * 1024);
  const vorbisMagic = [0x03, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73];
  const opusMagic = [0x4f, 0x70, 0x75, 0x73, 0x54, 0x61, 0x67, 0x73];
  const find = (magic: number[], from: number) => {
    outer: for (let i = from; i + magic.length <= limit; i += 1) {
      for (let j = 0; j < magic.length; j += 1) if (bytes[i + j] !== magic[j]) continue outer;
      return i;
    }
    return -1;
  };
  const opusAt = find(opusMagic, 0);
  if (opusAt >= 0) {
    parseVorbisComment(bytes, opusAt + 8, limit, tags);
    return true;
  }
  const vorbisAt = find(vorbisMagic, 0);
  if (vorbisAt >= 0) {
    const commentAt = find([0x03, 0x76, 0x6f, 0x72, 0x62, 0x69, 0x73, 0x01], vorbisAt);
    if (commentAt >= 0) parseVorbisComment(bytes, commentAt + 7, limit, tags);
    return true;
  }
  return false;
}

/**
 * Read tags and embedded cover art from raw audio file bytes.
 * Checks ID3v2 (MP3), FLAC, Ogg, MP4 and falls back to ID3v1.
 */
export function parseAudioTags(bytes: Uint8Array): AudioTags {
  try {
    if (!bytes || bytes.length < 4) return {};
    const tags: AudioTags = {};
    let offset = 0;
    if (ascii(bytes, 0, 3) === 'ID3') {
      const parsed = parseId3v2(bytes);
      Object.assign(tags, parsed.tags);
      offset = parsed.end;
      // A FLAC stream can carry a leading ID3 tag.
      if (!tags.picture || !tags.title) {
        for (let i = offset; i < Math.min(bytes.length - 4, offset + 64); i += 1) {
          if (ascii(bytes, i, 4) === 'fLaC') {
            const flacTags: AudioTags = {};
            parseFlac(bytes, i, flacTags);
            for (const key of Object.keys(flacTags) as (keyof AudioTags)[]) {
              if (tags[key] === undefined) (tags as Record<string, unknown>)[key] = flacTags[key];
            }
            break;
          }
        }
      }
      parseId3v1(bytes, tags);
      return tags;
    }
    if (parseFlac(bytes, 0, tags)) return tags;
    if (parseOgg(bytes, tags)) return tags;
    // MP4: an ftyp box within the first 12 bytes.
    for (let i = 0; i < Math.min(bytes.length - 8, 8); i += 1) {
      if (ascii(bytes, i + 4, 4) === 'ftyp') {
        parseMp4(bytes, tags);
        return tags;
      }
    }
    parseId3v1(bytes, tags);
    return tags;
  } catch {
    return {};
  }
}
