/**
 * Lock-screen / notification card text, shared by the site and the Android app.
 *
 * The station is the artist, the current track is the title, and the FREQ tagline
 * stays as the album line. Android mirrors this logic in PlaybackCard.kt.
 */
export const MEDIA_ALBUM = 'Radio, Live. Own the Air';
export const MEDIA_FALLBACK_TITLE = 'Live on FREQ';
export const MEDIA_ARTWORK_SIZES = [96, 128, 192, 256, 384, 512] as const;

export interface MediaCardSource {
  stationName?: string | null;
  trackTitle?: string | null;
  showTitle?: string | null;
}

export interface MediaCardInfo {
  title: string;
  artist: string;
  album: string;
}

function clean(value: string | null | undefined): string {
  return (value || '').replace(/\s+/g, ' ').trim();
}

export function mediaCardInfo(source: MediaCardSource): MediaCardInfo {
  const station = clean(source.stationName) || 'FREQ';
  const track = clean(source.trackTitle);
  const show = clean(source.showTitle);
  return {
    title: track || show || MEDIA_FALLBACK_TITLE,
    artist: station,
    album: MEDIA_ALBUM,
  };
}

export interface MediaArtworkEntry {
  src: string;
  sizes: string;
  type: string;
}

/** FREQ app icon at every size the lock screen or notification card may ask for. */
export function mediaArtworkEntries(baseUrl: string): MediaArtworkEntry[] {
  const base = baseUrl || 'https://freq.local/';
  return MEDIA_ARTWORK_SIZES.map((size) => {
    let src = `icons/icon-${size}.png`;
    try {
      src = new URL(src, base).href;
    } catch {
      /* keep the relative path if the base URL is malformed */
    }
    return { src, sizes: `${size}x${size}`, type: 'image/png' };
  });
}
