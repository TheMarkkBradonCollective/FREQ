import type { NowDisplay } from './liveShow';

export const CREW_ROLES = ['dj', 'video', 'production', 'broadcast', 'digital', 'producer'] as const;

export type CrewRole = (typeof CREW_ROLES)[number];

export type StationShown = {
  about: boolean;
  chat: boolean;
  schedule: boolean;
  videos: boolean;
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

/** What the host edits, saved on this computer. */
export type StationDetails = {
  name: string;
  host: string;
  genre: string;
  description: string;
  showLibrary: boolean;
  requestsOpen: boolean;
  display: NowDisplay;
  shown: StationShown;
  credits: Record<CrewRole, string>;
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
  crew: StationCrewMember[];
};

export const ROLE_LABEL: Record<CrewRole, string> = {
  dj: 'DJ',
  video: 'Video',
  production: 'Production',
  broadcast: 'Broadcast',
  digital: 'Digital',
  producer: 'Producer',
};

export const ROLE_APP: Record<CrewRole, string> = {
  dj: 'DJ Studio',
  video: 'Video Studio',
  production: 'Production',
  broadcast: 'Broadcast',
  digital: 'Digital',
  producer: 'Show Production',
};

export function defaultShown(): StationShown {
  return {
    about: true,
    chat: true,
    schedule: false,
    videos: false,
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
    credits: { dj: '', video: '', production: '', broadcast: '', digital: '', producer: '' },
  };
}

function text(value: unknown, max: number) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function flag(value: unknown, fallback: boolean) {
  return typeof value === 'boolean' ? value : fallback;
}

export function normalizeStationDetails(raw: unknown): StationDetails {
  const base = defaultStationDetails();
  if (!raw || typeof raw !== 'object') return base;
  const body = raw as Partial<StationDetails>;
  const shown: Partial<StationShown> = body.shown && typeof body.shown === 'object' ? body.shown : {};
  const credits: Partial<Record<CrewRole, string>> = body.credits && typeof body.credits === 'object' ? body.credits : {};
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
      videos: flag(shown.videos, base.shown.videos),
      setList: flag(shown.setList, base.shown.setList),
      voice: flag(shown.voice, base.shown.voice),
      poll: flag(shown.poll, base.shown.poll),
      nowPlaying: flag(shown.nowPlaying, base.shown.nowPlaying),
      crew: flag(shown.crew, base.shown.crew),
    },
    credits: {
      dj: text(credits.dj, 60),
      video: text(credits.video, 60),
      production: text(credits.production, 60),
      broadcast: text(credits.broadcast, 60),
      digital: text(credits.digital, 60),
      producer: text(credits.producer, 60),
    },
  };
}

export function normalizeCrew(raw: unknown): StationCrewMember[] {
  if (!Array.isArray(raw)) return [];
  const crew: StationCrewMember[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const role = (item as { role?: string }).role;
    if (role !== 'dj' && role !== 'video' && role !== 'production' && role !== 'broadcast' && role !== 'digital' && role !== 'producer') continue;
    const where = (item as { where?: string }).where === 'app' ? 'app' : 'here';
    crew.push({
      role,
      name: text((item as { name?: string }).name, 60) || ROLE_LABEL[role],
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
    genre: details.genre.trim() || 'Local · WiFi preview',
    description: details.description.trim(),
    showLibrary: details.showLibrary,
    requestsOpen: details.requestsOpen,
    display: details.display,
    shown: details.shown,
    crew,
  };
}

export function buildCrew(
  credits: Record<CrewRole, string>,
  here: Record<CrewRole, boolean>,
  extended: boolean,
  linked: { role: string; name: string; note?: string }[],
): StationCrewMember[] {
  if (!extended) return [];
  return CREW_ROLES.map((role) => {
    const desk = linked.find((item) => item.role === role);
    const joined = Boolean(desk) || !here[role];
    const credit = credits[role].trim();
    const name = credit || desk?.name?.trim() || (joined ? ROLE_LABEL[role] : 'Host');
    return {
      role,
      name: name.slice(0, 60),
      where: joined ? 'app' : 'here',
      note: (desk?.note ?? '').slice(0, 160),
    };
  });
}

export function formatCrew(crew: StationCrewMember[] | undefined): string {
  if (!crew?.length) return '';
  return crew
    .map((member) => {
      const role = ROLE_LABEL[member.role];
      const place = member.where === 'app' ? ROLE_APP[member.role] : 'with the host';
      const note = member.note.trim();
      return note ? `${member.name} (${role}, ${place}, ${note})` : `${member.name} (${role}, ${place})`;
    })
    .join(' · ');
}
