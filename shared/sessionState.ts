import { randomTokenHex } from './security.ts';

/**
 * Durable DJ session model (FREQ 1.4.19).
 *
 * Pure data only: no DOM, no React, no storage, so Studio and the Chromebook
 * desk can share the same save/restore/merge rules in Node tests.
 *
 * One named session concept:
 *  - "My practice session" (id: practice) is autosaved every few seconds.
 *  - The DJ can save named sessions too.
 *
 * Every saved thing is its own item with its own updatedAt. Syncing merges
 * item by item: the newest edit wins, newer local work is never overwritten,
 * and a conflict is reported in one plain line.
 */

export const SESSION_VERSION = 1;
export const PRACTICE_SESSION_ID = 'practice';
export const PRACTICE_SESSION_NAME = 'My practice session';

/** Items a full Studio session saves. Crates, tracks and cues are metadata only. */
export const SESSION_ITEM_KEYS = [
  'deck.A.track',
  'deck.B.track',
  'deck.C.track',
  'deck.D.track',
  'deck.A.cues',
  'deck.B.cues',
  'deck.C.cues',
  'deck.D.cues',
  'deck.A.loop',
  'deck.B.loop',
  'deck.C.loop',
  'deck.D.loop',
  'deck.A.grid',
  'deck.B.grid',
  'deck.C.grid',
  'deck.D.grid',
  'deck.A.mixer',
  'deck.B.mixer',
  'deck.C.mixer',
  'deck.D.mixer',
  'deckCount',
  'mixer',
  'fx',
  'routing',
  'midi',
  'crates',
  'playlists',
  'layout',
  'lights',
] as const;

export type SessionItemKey = string;

export type SessionItem = {
  value: unknown;
  updatedAt: number;
};

export type SessionSnapshot = {
  id: string;
  name: string;
  updatedAt: number;
  items: Record<string, SessionItem>;
};

export type SessionLibrary = {
  version: number;
  activeId: string;
  updatedAt: number;
  /** Last successful account sync time for this computer. */
  syncedAt: number;
  sessions: SessionSnapshot[];
  /** Per-session, per-item values at the last sync. Used to spot real conflicts. */
  base?: Record<string, Record<string, SessionItem>>;
};

export type SessionConflict = {
  sessionId: string;
  itemKey: string;
  winner: 'local' | 'remote';
  localUpdatedAt: number;
  remoteUpdatedAt: number;
};

export type MergeResult = {
  library: SessionLibrary;
  conflicts: SessionConflict[];
  conflictLine: string;
  /** True when the merged library differs from the remote copy. */
  needsPush: boolean;
  /** Items where the account copy was newer and won over this computer's copy. */
  remoteWins: { sessionId: string; itemKey: string }[];
};

export type SessionInput = {
  id?: string;
  name: string;
  items: Record<string, unknown>;
};

function clone<T>(value: T): T {
  if (value === undefined) return value;
  try {
    return JSON.parse(JSON.stringify(value)) as T;
  } catch {
    return value;
  }
}

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function finiteAt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export function normalizeSession(raw: unknown, fallbackName = 'Untitled session'): SessionSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Partial<SessionSnapshot>;
  const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim().slice(0, 80) : '';
  if (!id) return null;
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : fallbackName;
  const items: Record<string, SessionItem> = {};
  const rawItems = body.items && typeof body.items === 'object' ? body.items : {};
  for (const [key, entry] of Object.entries(rawItems)) {
    if (!key || key.length > 120 || !entry || typeof entry !== 'object') continue;
    const item = entry as Partial<SessionItem>;
    if (!('value' in item)) continue;
    items[key.slice(0, 120)] = {
      value: clone(item.value),
      updatedAt: finiteAt(item.updatedAt),
    };
  }
  let updatedAt = finiteAt(body.updatedAt);
  for (const item of Object.values(items)) updatedAt = Math.max(updatedAt, item.updatedAt);
  return { id, name, updatedAt, items };
}

export function normalizeSessionLibrary(raw: unknown): SessionLibrary {
  const body = raw && typeof raw === 'object' ? raw as Partial<SessionLibrary> : {};
  const sessions: SessionSnapshot[] = [];
  const seen = new Set<string>();
  if (Array.isArray(body.sessions)) {
    for (const entry of body.sessions) {
      const session = normalizeSession(entry);
      if (!session || seen.has(session.id)) continue;
      seen.add(session.id);
      sessions.push(session);
    }
  }
  if (!seen.has(PRACTICE_SESSION_ID)) {
    sessions.unshift({
      id: PRACTICE_SESSION_ID,
      name: PRACTICE_SESSION_NAME,
      updatedAt: 0,
      items: {},
    });
  }
  const base: Record<string, Record<string, SessionItem>> = {};
  if (body.base && typeof body.base === 'object') {
    for (const [sessionId, items] of Object.entries(body.base)) {
      if (!items || typeof items !== 'object') continue;
      const clean: Record<string, SessionItem> = {};
      for (const [key, entry] of Object.entries(items)) {
        if (!entry || typeof entry !== 'object' || !('value' in entry)) continue;
        clean[key] = {
          value: clone((entry as SessionItem).value),
          updatedAt: finiteAt((entry as SessionItem).updatedAt),
        };
      }
      base[sessionId] = clean;
    }
  }
  const activeId = typeof body.activeId === 'string' && seen.has(body.activeId)
    ? body.activeId
    : sessions.some((item) => item.id === PRACTICE_SESSION_ID)
      ? PRACTICE_SESSION_ID
      : sessions[0]?.id ?? PRACTICE_SESSION_ID;
  let updatedAt = finiteAt(body.updatedAt);
  for (const session of sessions) updatedAt = Math.max(updatedAt, session.updatedAt);
  return {
    version: SESSION_VERSION,
    activeId,
    updatedAt,
    syncedAt: finiteAt(body.syncedAt),
    sessions,
    base,
  };
}

export function emptySessionLibrary(): SessionLibrary {
  return normalizeSessionLibrary({
    version: SESSION_VERSION,
    activeId: PRACTICE_SESSION_ID,
    updatedAt: 0,
    syncedAt: 0,
    sessions: [{
      id: PRACTICE_SESSION_ID,
      name: PRACTICE_SESSION_NAME,
      updatedAt: 0,
      items: {},
    }],
    base: {},
  });
}

export function findSession(library: SessionLibrary, id: string): SessionSnapshot | null {
  return library.sessions.find((session) => session.id === id) ?? null;
}

export function activeSession(library: SessionLibrary): SessionSnapshot {
  const normalized = normalizeSessionLibrary(library);
  return findSession(normalized, normalized.activeId) ?? normalized.sessions[0];
}

export function sessionItemsMap(session: SessionSnapshot | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!session) return out;
  for (const [key, entry] of Object.entries(session.items)) out[key] = clone(entry.value);
  return out;
}

/**
 * Write the current live values into a session. Unchanged items keep their old
 * updatedAt so per-item conflict resolution still knows which item changed.
 */
export function applySessionItems(session: SessionSnapshot, values: Record<string, unknown>, at: number): SessionSnapshot {
  const stamp = finiteAt(at, Date.now());
  const items = { ...session.items };
  let changed = false;
  let latest = session.updatedAt;
  for (const [key, value] of Object.entries(values)) {
    const existing = items[key];
    if (existing && valuesEqual(existing.value, value)) continue;
    const nextStamp = Math.max(stamp, existing ? existing.updatedAt + 1 : stamp);
    items[key] = { value: clone(value), updatedAt: nextStamp };
    latest = Math.max(latest, nextStamp);
    changed = true;
  }
  if (!changed) return session;
  return { ...session, items, updatedAt: latest };
}

/** Update (or insert) a named session in the library. */
export function saveSession(
  library: SessionLibrary,
  input: SessionInput,
  at: number,
  options: { makeActive?: boolean } = {},
): { library: SessionLibrary; session: SessionSnapshot } {
  const cleanLibrary = normalizeSessionLibrary(library);
  const stamp = finiteAt(at, Date.now());
  const wantedName = input.name.trim().slice(0, 80) || 'Untitled session';
  const wantedId = input.id?.trim().slice(0, 80) || '';
  // Saving under an existing name updates that named session instead of making duplicates.
  const existing = cleanLibrary.sessions.find((item) => item.id === wantedId)
    ?? cleanLibrary.sessions.find((item) => item.name.toLowerCase() === wantedName.toLowerCase());
  const baseSession: SessionSnapshot = existing ?? {
    id: wantedId || `session-${stamp.toString(36)}-${randomTokenHex(2)}`,
    name: wantedName,
    updatedAt: 0,
    items: {},
  };
  if (wantedId === PRACTICE_SESSION_ID || existing?.id === PRACTICE_SESSION_ID) {
    baseSession.id = PRACTICE_SESSION_ID;
  }
  const targetId = baseSession.id;
  const nextSession: SessionSnapshot = {
    ...applySessionItems(baseSession, input.items, stamp),
    id: targetId,
    name: existing && existing.id === PRACTICE_SESSION_ID ? PRACTICE_SESSION_NAME : wantedName,
  };
  // Name changes count as an edit, but item timestamps stay item-scoped.
  const named: SessionSnapshot = existing && existing.name !== nextSession.name
    ? { ...nextSession, updatedAt: Math.max(nextSession.updatedAt, Math.max(stamp, existing.updatedAt + 1)) }
    : nextSession;
  const sessions = existing
    ? cleanLibrary.sessions.map((item) => (item.id === existing.id ? named : item))
    : [...cleanLibrary.sessions, named];
  const nextLibrary: SessionLibrary = {
    ...cleanLibrary,
    sessions,
    activeId: options.makeActive || !existing ? named.id : cleanLibrary.activeId,
    updatedAt: Math.max(cleanLibrary.updatedAt, named.updatedAt),
  };
  return { library: nextLibrary, session: named };
}

/** Save the live values into "My practice session" (the autosave target). */
export function savePracticeItems(
  library: SessionLibrary,
  values: Record<string, unknown>,
  at: number,
): { library: SessionLibrary; session: SessionSnapshot; changed: boolean } {
  const clean = normalizeSessionLibrary(library);
  const current = findSession(clean, PRACTICE_SESSION_ID) ?? {
    id: PRACTICE_SESSION_ID,
    name: PRACTICE_SESSION_NAME,
    updatedAt: 0,
    items: {},
  };
  const next = applySessionItems(current, values, at);
  if (next === current) {
    return { library: clean, session: current, changed: false };
  }
  const sessions = clean.sessions.some((item) => item.id === PRACTICE_SESSION_ID)
    ? clean.sessions.map((item) => (item.id === PRACTICE_SESSION_ID ? next : item))
    : [next, ...clean.sessions];
  const nextLibrary: SessionLibrary = {
    ...clean,
    sessions,
    updatedAt: Math.max(clean.updatedAt, next.updatedAt),
  };
  return { library: nextLibrary, session: next, changed: true };
}

export function setActiveSession(library: SessionLibrary, id: string): SessionLibrary {
  const clean = normalizeSessionLibrary(library);
  if (!clean.sessions.some((session) => session.id === id)) return clean;
  return { ...clean, activeId: id };
}

export function deleteSession(library: SessionLibrary, id: string): SessionLibrary {
  const clean = normalizeSessionLibrary(library);
  if (id === PRACTICE_SESSION_ID) return clean;
  const sessions = clean.sessions.filter((session) => session.id !== id);
  if (!sessions.some((session) => session.id === PRACTICE_SESSION_ID)) {
    sessions.unshift({ id: PRACTICE_SESSION_ID, name: PRACTICE_SESSION_NAME, updatedAt: 0, items: {} });
  }
  const nextActive = clean.activeId === id ? PRACTICE_SESSION_ID : clean.activeId;
  const base = { ...(clean.base ?? {}) };
  delete base[id];
  return { ...clean, sessions, activeId: nextActive, base };
}

/** Stable content key, ignoring timestamps and sync metadata. */
export function sessionContentKey(library: SessionLibrary): string {
  const clean = normalizeSessionLibrary(library);
  const sessions = clean.sessions
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((session) => ({
      id: session.id,
      name: session.name,
      items: Object.fromEntries(
        Object.entries(session.items)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => [key, entry.value]),
      ),
    }));
  return JSON.stringify(sessions);
}

/** One plain line for the DJ when a sync found conflicting edits. */
export function conflictLine(conflicts: SessionConflict[]): string {
  const count = conflicts.length;
  if (!count) return '';
  if (count === 1) return 'One saved item changed here and on your account. The newest edit was kept.';
  return `${count} saved items changed here and on your account. The newest edit was kept for each.`;
}

function mergeItem(
  local: SessionItem | undefined,
  remote: SessionItem | undefined,
  base: SessionItem | undefined,
  sessionId: string,
  key: string,
  conflicts: SessionConflict[],
): SessionItem | undefined {
  if (!local) return remote;
  if (!remote) return local;
  if (valuesEqual(local.value, remote.value)) {
    return local.updatedAt >= remote.updatedAt ? local : remote;
  }
  let conflict = false;
  if (base) {
    const localChanged = local.updatedAt > base.updatedAt && !valuesEqual(local.value, base.value);
    const remoteChanged = remote.updatedAt > base.updatedAt && !valuesEqual(remote.value, base.value);
    conflict = localChanged && remoteChanged;
  } else {
    // No common base yet: only a tie on the same timestamp is ambiguous.
    conflict = local.updatedAt === remote.updatedAt;
  }
  // Newest wins. On an exact tie local wins so newer local work is never dropped.
  const winner: 'local' | 'remote' = remote.updatedAt > local.updatedAt ? 'remote' : 'local';
  if (conflict) {
    conflicts.push({
      sessionId,
      itemKey: key,
      winner,
      localUpdatedAt: local.updatedAt,
      remoteUpdatedAt: remote.updatedAt,
    });
  }
  return winner === 'local' ? local : remote;
}

/**
 * Merge the local and account libraries per item. The newest edit wins each
 * item, local only loses items where the account copy is strictly newer, and
 * any two-sided edit is reported. The result's `base` is the merged item set
 * so the next sync can tell what changed since.
 */
export function mergeSessionLibrary(localRaw: unknown, remoteRaw: unknown, now = Date.now()): MergeResult {
  const local = normalizeSessionLibrary(localRaw);
  const remote = normalizeSessionLibrary(remoteRaw);
  const localById = new Map(local.sessions.map((session) => [session.id, session]));
  const remoteById = new Map(remote.sessions.map((session) => [session.id, session]));
  const ids = [...new Set([...local.sessions.map((s) => s.id), ...remote.sessions.map((s) => s.id)])];
  const conflicts: SessionConflict[] = [];
  const remoteWins: { sessionId: string; itemKey: string }[] = [];
  const sessions: SessionSnapshot[] = [];
  const base: Record<string, Record<string, SessionItem>> = {};

  for (const id of ids) {
    const l = localById.get(id);
    const r = remoteById.get(id);
    if (!l && r) {
      sessions.push(r);
      base[id] = clone(r.items);
      for (const itemKey of Object.keys(r.items)) remoteWins.push({ sessionId: id, itemKey });
      continue;
    }
    if (l && !r) {
      sessions.push(l);
      base[id] = clone(l.items);
      continue;
    }
    if (!l || !r) continue;
    const keys = new Set([...Object.keys(l.items), ...Object.keys(r.items)]);
    const items: Record<string, SessionItem> = {};
    for (const key of keys) {
      const localEntry = l.items[key];
      const remoteEntry = r.items[key];
      const chosen = mergeItem(localEntry, remoteEntry, local.base?.[id]?.[key], id, key, conflicts);
      if (chosen) items[key] = clone(chosen);
      if (chosen && remoteEntry && chosen === remoteEntry && (!localEntry || !valuesEqual(localEntry.value, remoteEntry.value))) {
        remoteWins.push({ sessionId: id, itemKey: key });
      }
    }
    let latest = Math.max(l.updatedAt, r.updatedAt);
    for (const item of Object.values(items)) latest = Math.max(latest, item.updatedAt);
    // Names are metadata: the side with the newer session edit keeps its name.
    const useRemoteName = r.updatedAt > l.updatedAt && r.name !== l.name;
    sessions.push({
      id,
      name: useRemoteName ? r.name : l.name,
      updatedAt: latest,
      items,
    });
    base[id] = clone(items);
  }

  const activeId = sessions.some((session) => session.id === local.activeId)
    ? local.activeId
    : sessions.some((session) => session.id === remote.activeId)
      ? remote.activeId
      : PRACTICE_SESSION_ID;
  const updatedAt = sessions.reduce((max, session) => Math.max(max, session.updatedAt), 0);
  const library: SessionLibrary = normalizeSessionLibrary({
    version: SESSION_VERSION,
    activeId,
    updatedAt,
    syncedAt: Math.max(local.syncedAt, now),
    sessions,
    base,
  });
  return {
    library,
    conflicts,
    conflictLine: conflictLine(conflicts),
    needsPush: sessionContentKey(library) !== sessionContentKey(remote),
    remoteWins,
  };
}

/** Attach a fresh sync baseline after a successful push/pull. */
export function markSynced(library: SessionLibrary, at: number): SessionLibrary {
  const clean = normalizeSessionLibrary(library);
  const base: Record<string, Record<string, SessionItem>> = {};
  for (const session of clean.sessions) base[session.id] = clone(session.items);
  return { ...clean, syncedAt: finiteAt(at, Date.now()), base };
}

export function hasUnsyncedChanges(library: SessionLibrary): boolean {
  const clean = normalizeSessionLibrary(library);
  return clean.updatedAt > clean.syncedAt;
}
