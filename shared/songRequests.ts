/**
 * Song requests: host music list, listener request checks and host resolutions.
 * Shared by the API and Node tests.
 */
import { normalizeCohostSnapshot, type LibraryItem } from './cohost.ts';

export type SongRequestTrack = {
  id: string;
  title: string;
  artist: string;
  durationSec: number | null;
};

export type SongRequestStatus = 'pending' | 'accepted' | 'dismissed';

export type SongRequest = {
  id: string;
  stationId: string;
  requesterName: string;
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  status: SongRequestStatus;
  createdAt: string;
  resolvedAt: string | null;
};

function clean(value: unknown, max = 160): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function isSongRequestsEnabled(value: unknown): boolean {
  return value === true;
}

function publicTrack(item: LibraryItem): SongRequestTrack {
  return {
    id: item.id,
    title: item.title,
    artist: item.artist,
    durationSec: item.durationSec && item.durationSec > 0 ? item.durationSec : null,
  };
}

/**
 * The host music list for a channel. When requests are off the list is empty,
 * even if the host has a library loaded.
 */
export function hostMusicList(snapshotRaw: unknown, enabled: unknown): SongRequestTrack[] {
  if (!isSongRequestsEnabled(enabled)) return [];
  const snapshot = normalizeCohostSnapshot(snapshotRaw);
  return snapshot.library.map(publicTrack);
}

export function findRequestTrack(library: unknown, trackId: unknown): SongRequestTrack | null {
  const id = clean(trackId, 200);
  if (!id || !Array.isArray(library)) return null;
  const found = library.find((item): item is SongRequestTrack => {
    return Boolean(item && typeof item === 'object' && (item as SongRequestTrack).id === id);
  });
  return found ? { id: found.id, title: found.title, artist: found.artist, durationSec: found.durationSec ?? null } : null;
}

export type SongRequestCheck =
  | { ok: true; track: SongRequestTrack }
  | { ok: false; error: string; code: 'sign_in_required' | 'requests_off' | 'unknown_track' };

/** Validate a listener request before the API writes it. */
export function validateSongRequest(input: {
  signedIn?: boolean;
  enabled?: unknown;
  library?: unknown;
  trackId?: unknown;
}): SongRequestCheck {
  if (!input.signedIn) return { ok: false, error: 'Sign in to request a song.', code: 'sign_in_required' };
  if (!isSongRequestsEnabled(input.enabled)) {
    return { ok: false, error: 'Song requests are off for this channel.', code: 'requests_off' };
  }
  const track = findRequestTrack(input.library, input.trackId);
  if (!track) return { ok: false, error: 'Pick a song from the host music list.', code: 'unknown_track' };
  return { ok: true, track };
}

export function resolveSongRequestStatus(
  action: unknown,
): { ok: true; status: 'accepted' | 'dismissed' } | { ok: false; error: string; code: 'bad_action' } {
  if (action === 'accept') return { ok: true, status: 'accepted' };
  if (action === 'dismiss') return { ok: true, status: 'dismissed' };
  return { ok: false, error: 'Choose accept or dismiss.', code: 'bad_action' };
}

/** True only for the channel owner. Used with the API owner checks. */
export function canManageSongRequests(isOwner: unknown): boolean {
  return isOwner === true;
}

/** One plain chat line for the live feed when a listener requests a song. */
export function buildSongRequestChatLine(
  requesterName: string,
  track: { title?: string; artist?: string },
): string {
  const who = clean(requesterName, 60) || 'Listener';
  const title = clean(track.title, 140) || 'Untitled track';
  const artist = clean(track.artist, 100);
  return `Song request from ${who}: ${title}${artist ? ` — ${artist}` : ''}`;
}
