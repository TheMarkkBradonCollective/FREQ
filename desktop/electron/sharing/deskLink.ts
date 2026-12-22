import { normalizeCrewDesk, type CrewDeskState } from '../../../shared/crewDesk';
import { normalizeBroadcast, type BroadcastState } from '../../../shared/broadcastSession';

export type ChatLine = { id: string; user: string; text: string; at: number; from: 'listener' | 'producer' };

const chatLines: ChatLine[] = [];

export function listChat(): ChatLine[] {
  return chatLines.slice(-200);
}

export function deleteChat(id: string): boolean {
  const index = chatLines.findIndex((line) => line.id === id);
  if (index < 0) return false;
  chatLines.splice(index, 1);
  return true;
}

export function postChat(user: string, text: string, from: 'listener' | 'producer'): ChatLine {
  const line: ChatLine = {
    id: `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    user: user.trim().slice(0, 40) || 'Listener',
    text: text.trim().slice(0, 400),
    at: Date.now(),
    from,
  };
  if (line.text) chatLines.push(line);
  if (chatLines.length > 200) chatLines.splice(0, chatLines.length - 200);
  return line;
}
import { normalizePublished, type PublishedStation } from '../../../shared/stationDetails';

export type DeskRole = 'host' | 'dj' | 'production' | 'broadcast' | 'digital' | 'producer' | 'moderator';

export type LinkedDesk = {
  id: string;
  role: DeskRole;
  name: string;
  seen: number;
  note: string;
};

const desks = new Map<string, LinkedDesk>();
const STALE_MS = 12000;

function prune() {
  const now = Date.now();
  for (const [id, desk] of desks) {
    if (now - desk.seen > STALE_MS) desks.delete(id);
  }
}

export function joinDesk(role: DeskRole, name: string): LinkedDesk {
  prune();
  const id = `desk_${Math.random().toString(36).slice(2, 10)}`;
  const desk: LinkedDesk = { id, role, name: name.trim() || role, seen: Date.now(), note: '' };
  desks.set(id, desk);
  return desk;
}

export function touchDesk(id: string, note?: string): boolean {
  const desk = desks.get(id);
  if (!desk) return false;
  desk.seen = Date.now();
  if (note !== undefined) desk.note = note.slice(0, 160);
  return true;
}

export function leaveDesk(id: string) {
  desks.delete(id);
}

export function clearDesks() {
  desks.clear();
}

export function listDesks(): LinkedDesk[] {
  prune();
  return [...desks.values()];
}

export function hasDesk(id: string): boolean {
  prune();
  return desks.has(id);
}

export function roleOfDesk(id: string): DeskRole | null {
  prune();
  return desks.get(id)?.role ?? null;
}

export type MixLevels = { dj: number; master: number; at: number };

let mix: MixLevels = { dj: 1, master: 1, at: 0 };

function clampLevel(value: number, fallback: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1.5, value)) : fallback;
}

export function readMix(): MixLevels {
  return mix;
}

export type ShowLine = { title: string; subtitle: string };

let showLine: ShowLine = { title: 'My Station', subtitle: '' };

export function readShowLine(): ShowLine {
  return showLine;
}

export function writeShowLine(patch: Partial<ShowLine>): ShowLine {
  showLine = {
    title: typeof patch.title === 'string' ? patch.title.slice(0, 120) : showLine.title,
    subtitle: typeof patch.subtitle === 'string' ? patch.subtitle.slice(0, 400) : showLine.subtitle,
  };
  return showLine;
}

let micDesk: unknown = { mics: [], masters: { host: 1, cohost: 1, production: 1 }, at: 0 };

export function readMicDesk() {
  return micDesk;
}

export function writeMicDesk(body: unknown) {
  if (!body || typeof body !== 'object') return micDesk;
  const nextAt = Number((body as { at?: number }).at);
  const currentAt = Number((micDesk as { at?: number }).at);
  if (Number.isFinite(nextAt) && Number.isFinite(currentAt) && nextAt < currentAt) return micDesk;
  micDesk = body;
  return micDesk;
}

let stationCard: PublishedStation | null = null;

export function readStationCard(): PublishedStation | null {
  return stationCard;
}

export function writeStationCard(body: unknown, fallbackName = 'My Station'): PublishedStation {
  const next = normalizePublished(body, fallbackName);
  if (stationCard && (next.at === 0 || next.at < stationCard.at)) return stationCard;
  stationCard = next.at ? next : { ...next, at: Date.now() };
  return stationCard;
}

let crewDesk: CrewDeskState = normalizeCrewDesk(null);

export function readCrewDesk(): CrewDeskState {
  return crewDesk;
}

export function writeCrewDesk(body: unknown): CrewDeskState {
  const next = normalizeCrewDesk(body);
  if (next.at < crewDesk.at) return crewDesk;
  crewDesk = next.at ? next : { ...next, at: Date.now() };
  return crewDesk;
}

let airState: BroadcastState | null = null;

export function readAirState(): BroadcastState | null {
  return airState;
}

export function writeAirState(body: unknown): BroadcastState {
  const next = normalizeBroadcast(body);
  if (airState && next.at < airState.at) return airState;
  airState = next;
  return airState;
}

export function writeMix(patch: Partial<Pick<MixLevels, 'dj' | 'master'>>): MixLevels {
  mix = {
    dj: patch.dj === undefined ? mix.dj : clampLevel(patch.dj, mix.dj),
    master: patch.master === undefined ? mix.master : clampLevel(patch.master, mix.master),
    at: Date.now(),
  };
  return mix;
}
