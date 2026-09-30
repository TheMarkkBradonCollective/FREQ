import type { StudioEngine } from './studioEngine';

export type DeskRole = 'dj' | 'video' | 'production' | 'broadcast' | 'digital' | 'producer' | 'moderator';

export type LinkedDesk = {
  id: string;
  role: DeskRole;
  name: string;
  seen: number;
  note: string;
};

const HOST_KEY = 'freq.hostBase';

export function readHostBase(): string {
  return localStorage.getItem(HOST_KEY) || 'http://127.0.0.1:8787';
}

export function writeHostBase(value: string) {
  localStorage.setItem(HOST_KEY, value.replace(/\/$/, ''));
}

export async function fetchHost(base = readHostBase()): Promise<{ ok: boolean; localhost?: string; desks: LinkedDesk[] }> {
  const response = await fetch(`${base}/api/desk`);
  if (!response.ok) throw new Error('Host did not answer');
  return response.json() as Promise<{ ok: boolean; localhost?: string; desks: LinkedDesk[] }>;
}

export async function joinHost(role: DeskRole, name: string, base = readHostBase(), key = ''): Promise<string> {
  const response = await fetch(`${base}/api/desk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'join', role, name, key }),
  });
  const body = (await response.json().catch(() => ({}))) as { desk?: { id: string }; error?: string };
  if (!response.ok || !body.desk) throw new Error(body.error || 'Could not join the host');
  return body.desk.id;
}

export async function leaveHost(id: string, base = readHostBase()) {
  await fetch(`${base}/api/desk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'leave', id }),
  });
}

export async function touchHost(id: string, note: string, base = readHostBase()) {
  await fetch(`${base}/api/desk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ op: 'touch', id, note }),
  });
}

export async function postMix(levels: { dj: number; video: number; master: number }, base = readHostBase()) {
  await fetch(`${base}/api/mix`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(levels),
  });
}

export async function fetchMix(base = readHostBase()): Promise<{ dj: number; video: number; master: number; at: number }> {
  const response = await fetch(`${base}/api/mix`);
  if (!response.ok) throw new Error('Host mix did not answer');
  return response.json() as Promise<{ dj: number; video: number; master: number; at: number }>;
}

/** Posts master audio to the host on localhost or a wired LAN address. */
export function attachMixToHost(engine: StudioEngine, deskId: string, base = readHostBase()) {
  let pending = false;
  engine.linkTap = true;
  engine.onLinkPcm = (mono, rate) => {
    if (pending) return;
    pending = true;
    const body = mono.buffer.slice(mono.byteOffset, mono.byteOffset + mono.byteLength);
    void fetch(`${base}/api/desk-pcm?id=${encodeURIComponent(deskId)}&rate=${Math.round(rate)}`, {
      method: 'POST',
      body,
    }).finally(() => {
      pending = false;
    });
  };
  return () => {
    engine.linkTap = false;
    engine.onLinkPcm = null;
  };
}
