import type { NowDisplay } from './liveShow';

/** Departments the producer can cover or hand to someone else. */
export const ASSIGN_ROLES = ['host', 'dj', 'production', 'moderation', 'broadcast', 'digital'] as const;

export type AssignRole = (typeof ASSIGN_ROLES)[number];

export type AssignMode = 'me' | 'someone';

/** Roles that can appear on the station card. The producer is always listed. */
export const CREW_ROLES = ['producer', ...ASSIGN_ROLES] as const;

export type CrewRole = (typeof CREW_ROLES)[number];

export type NamedRole = Exclude<AssignRole, 'moderation'>;

export type ModeratorSeat = { id: string; name: string };

export type StationShown = {
  about: boolean;
  chat: boolean;
  schedule: boolean;
  setList: boolean;
  voice: boolean;
  poll: boolean;
  nowPlaying: boolean;
  crew: boolean;
};

export type StationCrewMember = {
  role: CrewRole;
  name: string;
  where: 'here' | 'app';
  note: string;
};

/** What the producer and host edit, saved on this computer. */
export type StationDetails = {
  name: string;
  host: string;
  genre: string;
  description: string;
  showLibrary: boolean;
  requestsOpen: boolean;
  display: NowDisplay;
  shown: StationShown;
  /** Last edit. Older cards do not replace a newer one. */
  at: number;
  producerName: string;
  modes: Record<AssignRole, AssignMode>;
  credits: Record<NamedRole, string>;
  moderators: ModeratorSeat[];
};

/** What listeners receive from the host. */
export type PublishedStation = {
  name: string;
  host: string;
  genre: string;
  description: string;
  showLibrary: boolean;
  requestsOpen: boolean;
  display: NowDisplay;
  shown: StationShown;
  at: number;
  producerName: string;
  modes: Record<AssignRole, AssignMode>;
  credits: Record<NamedRole, string>;
  moderators: ModeratorSeat[];
  crew: StationCrewMember[];
};

export const ROLE_LABEL: Record<CrewRole, string> = {
  producer: 'Producer',
  host: 'Host',
  dj: 'DJ',
  production: 'Sound',
  moderation: 'Moderation',
  broadcast: 'Broadcast',
  digital: 'Digital',
};

export const ROLE_APP: Record<CrewRole, string> = {
  producer: 'FREQ Studio',
  host: 'FREQ Studio',
  dj: 'FREQ Studio',
  production: 'FREQ Studio',
  moderation: 'FREQ Studio',
  broadcast: 'FREQ Studio',
  digital: 'FREQ Studio',
};

export function defaultModes(): Record<AssignRole, AssignMode> {
  return {
    host: 'me',
    dj: 'me',
    production: 'me',
    moderation: 'me',
    broadcast: 'me',
    digital: 'me',
  };
}

export function defaultShown(): StationShown {
  return {
    about: true,
    chat: true,
    schedule: false,
    setList: true,
    voice: true,
    poll: true,
    nowPlaying: true,
    crew: true,
  };
}

export function defaultStationDetails(): StationDetails {
  return {
    name: '',
    host: '',
    genre: '',
    description: '',
    showLibrary: false,
    requestsOpen: false,
    display: 'both',
    shown: defaultShown(),
    at: 0,
    producerName: '',
    modes: defaultModes(),
    credits: { host: '', dj: '', production: '', broadcast: '', digital: '' },
    moderators: [],
  };
}

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function flag(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

function stamp(value: unknown) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function modeOf(value: unknown, fallback: AssignMode): AssignMode {
  return value === 'someone' || value === 'me' ? value : fallback;
}

export function normalizeModerators(raw: unknown): ModeratorSeat[] {
  if (!Array.isArray(raw)) return [];
  const seats: ModeratorSeat[] = [];
  for (let index = 0; index < raw.length && seats.length < 12; index += 1) {
    const item = raw[index];
    if (!item || typeof item !== 'object') continue;
    const id = text((item as { id?: string }).id, 40) || `mod-${index + 1}`;
    seats.push({ id, name: text((item as { name?: string }).name, 60) });
  }
  return seats;
}

export function normalizeStationDetails(raw: unknown): StationDetails {
  const base = defaultStationDetails();
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Partial<StationDetails>;
  const shown: Partial<StationShown> = body.shown && typeof body.shown === 'object' ? body.shown : {};
  const credits: Record<string, unknown> = body.credits && typeof body.credits === 'object' ? body.credits : {};
  const modes: Partial<Record<AssignRole, unknown>> = body.modes && typeof body.modes === 'object' ? body.modes : {};
  const display = body.display === 'next' || body.display === 'both' || body.display === 'channels' ? body.display : base.display;
  return {
    name: text(body.name, 80),
    host: text(body.host, 40),
    genre: text(body.genre, 80),
    description: text(body.description, 600),
    showLibrary: flag(body.showLibrary, base.showLibrary),
    requestsOpen: flag(body.requestsOpen, base.requestsOpen),
    display,
    shown: {
      about: flag(shown.about, base.shown.about),
      chat: flag(shown.chat, base.shown.chat),
      schedule: flag(shown.schedule, base.shown.schedule),
      setList: flag(shown.setList, base.shown.setList),
      voice: flag(shown.voice, base.shown.voice),
      poll: flag(shown.poll, base.shown.poll),
      nowPlaying: flag(shown.nowPlaying, base.shown.nowPlaying),
      crew: flag(shown.crew, base.shown.crew),
    },
    at: stamp(body.at),
    producerName: text(body.producerName, 60) || text(credits.producer, 60),
    modes: {
      host: modeOf(modes.host, base.modes.host),
      dj: modeOf(modes.dj, base.modes.dj),
      production: modeOf(modes.production, base.modes.production),
      moderation: modeOf(modes.moderation, base.modes.moderation),
      broadcast: modeOf(modes.broadcast, base.modes.broadcast),
      digital: modeOf(modes.digital, base.modes.digital),
    },
    credits: {
      host: text(credits.host, 60),
      dj: text(credits.dj, 60),
      production: text(credits.production, 60),
      broadcast: text(credits.broadcast, 60),
      digital: text(credits.digital, 60),
    },
    moderators: normalizeModerators(body.moderators),
  };
}

const CREW_ROLE_SET = new Set<string>(CREW_ROLES);

export function normalizeCrew(raw: unknown): StationCrewMember[] {
  if (!Array.isArray(raw)) return [];
  const crew: StationCrewMember[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: string }).role ?? '';
    if (!CREW_ROLE_SET.has(role)) continue;
    const where = (item as { where?: string }).where === 'app' ? 'app' : 'here';
    const crewRole = role as CrewRole;
    crew.push({
      role: crewRole,
      name: text((item as { name?: string }).name, 60) || ROLE_LABEL[crewRole],
      where,
      note: text((item as { note?: string }).note, 160),
    });
  }
  return crew;
}

export function normalizePublished(raw: unknown, fallbackName = 'My Station'): PublishedStation {
  const details = normalizeStationDetails(raw);
  const crew = raw && typeof raw === 'object' ? normalizeCrew((raw as { crew?: unknown }).crew) : [];
  return {
    name: details.name.trim() || fallbackName,
    host: details.host.trim() || 'host',
    genre: details.genre.trim() || 'Local station',
    description: details.description.trim(),
    showLibrary: details.showLibrary,
    requestsOpen: details.requestsOpen,
    display: details.display,
    shown: details.shown,
    at: details.at,
    producerName: details.producerName,
    modes: details.modes,
    credits: details.credits,
    moderators: details.moderators,
    crew,
  };
}

const EXTENDED_DESKS = new Set<AssignRole>(['broadcast', 'digital']);

export function shouldListCrew(details: StationDetails, extended: boolean) {
  if (details.producerName.trim()) return true;
  if (extended) return true;
  return false;
}

export function buildCrew(
  details: StationDetails,
  extended: boolean,
  linked: { role: string; name: string; note?: string }[],
  seats: { username: string; role: string }[] = [],
): StationCrewMember[] {
  if (!shouldListCrew(details, extended)) return [];
  const producer = details.producerName.trim() || 'Producer';
  const crew: StationCrewMember[] = [{ role: 'producer', name: producer, where: 'here', note: '' }];
  for (const role of ASSIGN_ROLES) {
    if (!extended && EXTENDED_DESKS.has(role)) continue;
    const assigned = seats.filter((seat) => seat.role === role && seat.username.trim());
    if (role === 'moderation') {
      const named = details.moderators.map((seat) => seat.name.trim()).filter(Boolean);
      const seen = new Set(named.map((name) => name.toLowerCase()));
      const people = named.length ? [...named] : [];
      for (const seat of assigned) {
        const name = seat.username.trim();
        if (name && !seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          people.push(name);
        }
      }
      for (const desk of linked.filter((item) => item.role === 'moderator')) {
        const name = desk.name.trim();
        if (name && !seen.has(name.toLowerCase())) {
          seen.add(name.toLowerCase());
          people.push(name);
        }
      }
      if (!people.length && details.modes.moderation === 'someone') people.push('Moderator');
      for (const name of people) crew.push({ role, name: name.slice(0, 60), where: 'app', note: '' });
      continue;
    }
    const desk = linked.find((item) => item.role === role);
    if (assigned.length) {
      for (const seat of assigned) {
        crew.push({
          role,
          name: seat.username.trim().slice(0, 60),
          where: 'app',
          note: (desk?.note ?? '').slice(0, 160),
        });
      }
      continue;
    }
    const handedOff = extended && details.modes[role] === 'someone';
    const credit = details.credits[role].trim();
    if (!handedOff && !credit && !desk) continue;
    crew.push({
      role,
      name: (credit || desk?.name?.trim() || ROLE_LABEL[role]).slice(0, 60),
      where: 'app',
      note: (desk?.note ?? '').slice(0, 160),
    });
  }
  return crew;
}

export function formatCrew(crew: StationCrewMember[] | undefined): string {
  if (!crew?.length) return '';
  return crew
    .map((member) => {
      const role = member.role === 'producer' ? 'Show Production' : ROLE_LABEL[member.role];
      const app = ROLE_APP[member.role];
      const place = member.where === 'app' && app !== role ? `${role}, ${app}` : role;
      const note = member.note.trim();
      return note ? `${member.name} (${place}, ${note})` : `${member.name} (${place})`;
    })
    .join(' · ');
}
