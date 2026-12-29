/**
 * Shared security helpers (Lists L and O): strict JSON body parsing, magic-byte
 * checks for uploads, identity normalization and JWT header checks.
 * Pure functions so the Worker, API and tests use the same rules.
 */

/** Biggest JSON body the API will read. Studio libraries allow up to 3 MB. */
export const MAX_JSON_BODY_CHARS = 6 * 1024 * 1024;

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Parse JSON text and drop keys that can pollute object prototypes. */
export function parseJsonBody<T = unknown>(text: string): T | null {
  if (typeof text !== 'string' || !text.trim()) return null;
  if (text.length > MAX_JSON_BODY_CHARS) return null;
  try {
    return JSON.parse(text, (key, value) => (DANGEROUS_KEYS.has(key) ? undefined : value)) as T;
  } catch {
    return null;
  }
}

/** NFKC normalize, trim and optionally lowercase an identity field. */
export function normalizeIdentity(value: unknown, maxLength = 254, lower = true): string {
  let text = String(value ?? '').normalize('NFKC').trim();
  if (lower) text = text.toLowerCase();
  return text.slice(0, maxLength);
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let index = start; index < end && index < bytes.length; index += 1) out += String.fromCharCode(bytes[index]);
  return out;
}

/**
 * Detect a file's real type from its first bytes. Returns the MIME type or an
 * empty string when the bytes are not one of the allowed picture or video types.
 */
export function sniffVisualType(bytes: Uint8Array): string {
  if (!bytes || bytes.length < 4) return '';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
    && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) return 'image/png';
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  // GIF: GIF87a or GIF89a
  if (bytes.length >= 6) {
    const gif = ascii(bytes, 0, 6);
    if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif';
  }
  // WebP: RIFF....WEBP
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  // MP4 / ISO base media: ....ftyp + a known brand
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === 'ftyp') {
    const brand = ascii(bytes, 8, 12);
    if (/^(mp4|iso|avc|M4V|m4v|dash|msnv)/.test(brand)) return 'video/mp4';
  }
  // WebM / Matroska: EBML magic 1A 45 DF A3 and "webm" in the first 64 bytes
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    const head = ascii(bytes, 0, Math.min(bytes.length, 64));
    if (head.includes('webm')) return 'video/webm';
  }
  return '';
}

/** Decode one base64url part to text. Returns null when it is not valid base64url. */
function decodePart(part: string): string | null {
  try {
    const padded = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Session tokens must say alg HS256 and typ JWT in the header. A token that
 * claims "none" or another algorithm is rejected before the signature check.
 */
export function isValidJwtHeader(headPart: string): boolean {
  if (!headPart || headPart.length > 512) return false;
  const text = decodePart(headPart);
  if (!text) return false;
  try {
    const header = JSON.parse(text) as { alg?: unknown; typ?: unknown };
    return Boolean(header) && header.alg === 'HS256' && header.typ === 'JWT';
  } catch {
    return false;
  }
}

/** Cryptographically secure random hex string (default 16 bytes = 32 chars). */
export function randomTokenHex(bytes = 16): string {
  const buffer = new Uint8Array(Math.max(1, Math.min(64, Math.floor(bytes))));
  crypto.getRandomValues(buffer);
  return [...buffer].map((value) => value.toString(16).padStart(2, '0')).join('');
}

/** True when a token string has exactly three non-empty base64url parts. */
export function hasThreeJwtParts(token: string): boolean {
  const parts = String(token || '').split('.');
  return parts.length === 3 && parts.every((part) => part.length > 0 && part.length <= 4096);
}
