import { parseAudioTags, type AudioPicture, type AudioTags } from '../../../shared/audioTags.ts';

export type ArtworkPalette = {
  /** Main tile colour. */
  primary: string;
  /** Darker second gradient stop. */
  secondary: string;
  /** Soft glow / backdrop colour. */
  glow: string;
};

export type TrackArtwork = {
  tags: AudioTags;
  /** Displayable cover image URL (Blob or data URL), absent when no embedded art exists. */
  coverUrl?: string;
  /** Fallback tile palette: from the cover bytes when present, else from the track name. */
  palette: ArtworkPalette;
  /** Initials for the fallback tile. */
  initials: string;
  /** True when coverUrl is missing and the palette tile is used. */
  generated: boolean;
  title: string;
  artist: string;
};

const PALETTE_PAIRS: [string, string][] = [
  ['#adc899', '#252c24'],
  ['#8fae7b', '#252c24'],
  ['#adc899', '#252c24'],
  ['#d6bcbc', '#252c24'],
  ['#adc899', '#252c24'],
  ['#6e8a5e', '#121612'],
  ['#8fae7b', '#252c24'],
  ['#adc899', '#252c24'],
  ['#adc899', '#252c24'],
  ['#8fae7b', '#252c24'],
];

function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16) || 0, parseInt(value.slice(2, 4), 16) || 0, parseInt(value.slice(4, 6), 16) || 0];
}

function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}

function mix(a: [number, number, number], b: [number, number, number], t: number): string {
  return rgbToHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

/** Deterministic palette from a seed string. Used for generated tiles and as cover fallback. */
export function paletteFromSeed(seed: string): ArtworkPalette {
  const pair = PALETTE_PAIRS[hashString(seed || 'FREQ') % PALETTE_PAIRS.length];
  return { primary: pair[0], secondary: pair[1], glow: pair[0] };
}

/** Approximate a cover palette from raw image bytes (no decode needed; stable per picture). */
export function paletteFromPicture(picture: AudioPicture): ArtworkPalette {
  const data = picture.data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  const step = Math.max(1, Math.floor(data.length / 96));
  for (let i = 0; i + 3 < data.length && n < 48; i += step) {
    // Skip JPEG/PNG headers; sample the compressed payload bytes evenly.
    r += data[i];
    g += data[i + 1];
    b += data[i + 2];
    n += 1;
  }
  if (!n) return paletteFromSeed(picture.mime);
  const base: [number, number, number] = [r / n, g / n, b / n];
  const max = Math.max(base[0], base[1], base[2], 1) / 255;
  // Keep the tile vivid enough for white type.
  const lift = (v: number) => Math.max(24, Math.min(255, (v / max) * 0.86));
  const primary = rgbToHex(lift(base[0]), lift(base[1]), lift(base[2]));
  const dark: [number, number, number] = [base[0] * 0.34, base[1] * 0.34, base[2] * 0.34];
  return { primary, secondary: mix(dark, [6, 10, 20], 0.5), glow: primary };
}

/** Clean title / artist from a file name like "03 - Artist - Title (Mix).mp3". */
export function splitFileName(name: string): { title: string; artist: string } {
  let base = name.split(/[\\/]/).pop() || name;
  try {
    base = decodeURIComponent(base);
  } catch {
    /* keep raw */
  }
  base = base.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  base = base.replace(/^\d{1,3}\s*[-.)\]]\s*/, '').trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2 && parts[0] && parts[1]) {
    return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  }
  return { artist: '', title: base || name };
}

export function initialsFor(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'FQ';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function makeCoverUrl(picture: AudioPicture): string | undefined {
  try {
    const blob = new Blob([picture.data as unknown as BlobPart], { type: picture.mime });
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') return URL.createObjectURL(blob);
  } catch {
    /* fall through */
  }
  return undefined;
}

/** Decode the embedded cover once and keep a small 96 px thumbnail instead of the full image. */
async function shrinkPicture(picture: AudioPicture): Promise<string | undefined> {
  try {
    if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
      const blob = new Blob([picture.data as unknown as BlobPart], { type: picture.mime });
      const bitmap = await createImageBitmap(blob);
      const scale = Math.min(1, 96 / Math.max(bitmap.width, bitmap.height, 1));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, w, h);
        bitmap.close?.();
        const thumb = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
        if (thumb) return URL.createObjectURL(thumb);
      }
      bitmap.close?.();
    }
  } catch {
    /* fall back to the original blobs */
  }
  return makeCoverUrl(picture);
}

/**
 * Build artwork info from raw file bytes. Pure tag/cover extraction plus a
 * cookie-object URL for the cover (when running in a browser).
 */
export function artworkFromBytes(bytes: Uint8Array, nameHint = ''): TrackArtwork {
  const tags = parseAudioTags(bytes);
  const fromName = splitFileName(nameHint || 'Untitled');
  const title = tags.title || fromName.title || 'Untitled';
  const artist = tags.artist || fromName.artist || '';
  const coverUrl = tags.picture ? makeCoverUrl(tags.picture) : undefined;
  const palette = tags.picture ? paletteFromPicture(tags.picture) : paletteFromSeed(`${artist} ${title}`);
  return {
    tags,
    coverUrl,
    palette,
    initials: initialsFor(title),
    generated: !coverUrl,
    title,
    artist,
  };
}

/** Read embedded tags and cover art from a File / Blob chosen by the user. */
export async function readFileArtwork(file: File | Blob, nameHint?: string): Promise<TrackArtwork> {
  const name = nameHint || (typeof File !== 'undefined' && file instanceof File ? file.name : 'Untitled');
  try {
    const headSize = Math.min(file.size, 48 * 1024 * 1024);
    let bytes: Uint8Array;
    if (file.size > headSize) {
      // Big file: tags live at the start (ID3v2/MP4/FLAC) or the last 128 KB (ID3v1).
      const head = new Uint8Array(await file.slice(0, 8 * 1024 * 1024).arrayBuffer());
      const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 128 * 1024)).arrayBuffer());
      bytes = new Uint8Array(head.length + tail.length);
      bytes.set(head, 0);
      bytes.set(tail, head.length);
    } else {
      bytes = new Uint8Array(await file.arrayBuffer());
    }
    const art = artworkFromBytes(bytes, name);
    if (art.tags.picture) {
      const full = art.coverUrl;
      const small = await shrinkPicture(art.tags.picture);
      if (small && full && small !== full) URL.revokeObjectURL(full);
      const coverUrl = small ?? full;
      return { ...art, coverUrl, generated: !coverUrl };
    }
    return art;
  } catch {
    return generatedArtwork(name);
  }
}

/** Polished fallback tile info when no cover art exists. */
export function generatedArtwork(seed: string): TrackArtwork {
  const fromName = splitFileName(seed || 'Untitled');
  const palette = paletteFromSeed(`${fromName.artist} ${fromName.title}`);
  return {
    tags: {},
    palette,
    initials: initialsFor(fromName.title),
    generated: true,
    title: fromName.title,
    artist: fromName.artist,
  };
}
