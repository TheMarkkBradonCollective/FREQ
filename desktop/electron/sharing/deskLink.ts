export type DeskRole = 'dj' | 'video' | 'production';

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

export function listDesks(): LinkedDesk[] {
  prune();
  return [...desks.values()];
}

export function hasDesk(id: string): boolean {
  prune();
  return desks.has(id);
}
