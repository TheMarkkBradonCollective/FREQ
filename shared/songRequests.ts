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
export type SongRequestVote = -1 | 1;
export type SongRequestVoteRecord = { requestId: string; userId: string; value: number };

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
  score: number;
  myVote?: SongRequestVote | null;
};

export type SongRequestBoard = {
  enabled: boolean;
  requests: SongRequest[];
  canManage: boolean;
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

/** Vote values are only +1 (up) or -1 (down). */
export function normalizeSongRequestVote(value: unknown): SongRequestVote | null {
  if (value === 1 || value === -1) return value;
  return null;
}

/** Tapping the same arrow removes the vote; tapping the other arrow switches it. */
export function nextSongRequestVote(current: unknown, arrow: unknown): SongRequestVote | null {
  const existing = normalizeSongRequestVote(current);
  const picked = normalizeSongRequestVote(arrow);
  if (!picked) return existing;
  return existing === picked ? null : picked;
}

export function isOpenSongRequest(request: { status?: string }): boolean {
  return request.status === 'pending';
}

/** Add real scores and the viewer's own vote to request rows. No synthetic counts. */
export function applySongRequestVotes(
  requests: SongRequest[],
  votes: SongRequestVoteRecord[],
  viewerId?: string | null,
): SongRequest[] {
  const scores = new Map<string, number>();
  const mine = new Map<string, SongRequestVote>();
  for (const vote of votes) {
    const value = normalizeSongRequestVote(vote.value);
    if (!value || !vote.requestId) continue;
    scores.set(vote.requestId, (scores.get(vote.requestId) || 0) + value);
    if (viewerId && vote.userId === viewerId) mine.set(vote.requestId, value);
  }
  return requests.map((request) => ({
    ...request,
    score: scores.get(request.id) || 0,
    myVote: viewerId ? (mine.get(request.id) ?? null) : null,
  }));
}

/** Ranked board order: highest score first, then oldest request first on a tie. */
export function rankSongRequests<T extends { id?: string; score?: number; createdAt?: string | null }>(requests: T[]): T[] {
  return requests.slice().sort((a, b) => {
    const scoreDiff = Number(b.score || 0) - Number(a.score || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const aTime = Date.parse(String(a.createdAt || ''));
    const bTime = Date.parse(String(b.createdAt || ''));
    const at = Number.isFinite(aTime) ? aTime : 0;
    const bt = Number.isFinite(bTime) ? bTime : 0;
    if (at !== bt) return at - bt;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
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
