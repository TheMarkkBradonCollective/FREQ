import type { AuthSession, UserAccount, BillingSummary, StreamIngestSettings } from '../types/user';

const STORAGE_KEY = 'freq_auth_session_v1';

function defaultStream(handle: string): StreamIngestSettings {
  const mount = `/live/${handle}.mp3`;
  return {
    mount,
    bitrateKbps: 192,
    publicListenUrl: `https://listen.freq.radio${mount}`,
    streamKey: `sk_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`,
    icecastHost: 'ingest.freq.radio',
    icecastPort: 8000,
  };
}

function defaultBilling(): BillingSummary {
  return {
    planId: 'free',
    planLabel: 'Free Listener',
    status: 'active',
  };
}

function buildUser(partial: {
  email: string;
  displayName: string;
  handle: string;
  hasStation?: boolean;
  stationName?: string;
}): UserAccount {
  return {
    id: `usr_${Date.now().toString(36)}`,
    email: partial.email,
    displayName: partial.displayName,
    handle: partial.handle,
    createdAt: new Date().toISOString(),
    hasStation: partial.hasStation ?? false,
    stationName: partial.stationName,
    stream: defaultStream(partial.handle),
    billing: defaultBilling(),
  };
}

function readSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

function writeSession(session: AuthSession | null) {
  if (!session) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export async function signUp(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<AuthSession> {
  const handle = input.displayName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24) || 'dj';
  const user = buildUser({
    email: input.email.trim(),
    displayName: input.displayName.trim(),
    handle,
  });
  const session: AuthSession = {
    token: `demo_${crypto.randomUUID?.() ?? Date.now()}`,
    user,
  };
  writeSession(session);
  return session;
}

export async function signIn(input: { email: string; password: string }): Promise<AuthSession> {
  const existing = readSession();
  if (existing && existing.user.email === input.email.trim()) {
    return existing;
  }
  const handle = input.email.split('@')[0].replace(/[^a-z0-9]+/gi, '_').slice(0, 24);
  const user = buildUser({
    email: input.email.trim(),
    displayName: handle.replace(/_/g, ' '),
    handle,
  });
  const session: AuthSession = {
    token: `demo_${crypto.randomUUID?.() ?? Date.now()}`,
    user,
  };
  writeSession(session);
  return session;
}

export async function signOut(): Promise<void> {
  writeSession(null);
}

export function getStoredSession(): AuthSession | null {
  return readSession();
}

export async function updateUser(patch: Partial<UserAccount>): Promise<UserAccount> {
  const session = readSession();
  if (!session) throw new Error('Not signed in');
  session.user = { ...session.user, ...patch };
  writeSession(session);
  return session.user;
}

export async function updateStreamSettings(stream: Partial<StreamIngestSettings>): Promise<StreamIngestSettings> {
  const session = readSession();
  if (!session) throw new Error('Not signed in');
  session.user.stream = { ...session.user.stream, ...stream };
  writeSession(session);
  return session.user.stream;
}

export async function updateBilling(billing: Partial<BillingSummary>): Promise<BillingSummary> {
  const session = readSession();
  if (!session) throw new Error('Not signed in');
  session.user.billing = { ...session.user.billing, ...billing };
  writeSession(session);
  return session.user.billing;
}

export async function markStationCreated(stationName: string): Promise<UserAccount> {
  return updateUser({ hasStation: true, stationName });
}
