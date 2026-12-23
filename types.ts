import type { LiveBreakdown } from './shared/liveBreakdown';

export interface Station {
  id: string;
  ownerId?: string;
  name: string;
  host: string;
  listeners: number;
  genre: string;
  isLive: boolean;
  avatarUrl: string;
  description: string;
  currentTrack?: string;
  /** Playable stream published by FREQ Studio. */
  listenUrl?: string;
  /** Relay key for this channel (handle for channel 1, handle_2 / handle_3 for more). */
  relayKey?: string;
  channelSlot?: number;
  /** Live Studio breakdown (controller, decks, playing times) for the About tab. */
  liveBreakdown?: LiveBreakdown;
  /** Show on air now, published by Studio. */
  showTitle?: string;
  showDescription?: string;
  /** Optional station artwork URL. Falls back to generated name art. */
  artworkUrl?: string;
  /** What the studio decks are doing right now (controller activity). */
  controllerActivity?: string;
  /** Picture, GIF or short video chosen by the studio for the live show. */
  visualUrl?: string;
  visualType?: string;
  /** Listener-facing crew line from the host's station card. */
  crew?: string;
  /** Which listener tabs the host left on. Missing means show the catalog tabs. */
  shown?: {
    about: boolean;
    chat: boolean;
    schedule: boolean;
  };
  phase?: 'pre-stream' | 'on-air' | 'day-closed';
  /** Custom station look. Audio stays available to every listener. */
  premiumStream?: boolean;
  /** FREQ 1.4.10: who is currently driving (owner or co-host) and Studio bridge health. */
  driverName?: string | null;
  driverRole?: string | null;
  driverAt?: number | null;
  studioOnline?: boolean;
  studioWindowClosed?: boolean;
  /** Channel team: DJ(s) holding decks now, or the channel name when no one holds a deck. */
  onAirName?: string | null;
  deckAHolderId?: string | null;
  deckAHolderName?: string | null;
  deckBHolderId?: string | null;
  deckBHolderName?: string | null;
  teamLive?: boolean;
}

export interface ChatMessage {
  id: string;
  user: string;
  text: string;
  timestamp: Date;
  isHost?: boolean;
  color?: string;
  badges?: ('mod' | 'sub' | 'vip')[];
  isRequest?: boolean;
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  duration: string;
  coverUrl: string;
}

export interface AppNotification {
  id: string;
  type: 'LIVE' | 'REMINDER' | 'ANNOUNCEMENT';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
}

export enum AppView {
  HOME = 'HOME',
  STUDIO = 'STUDIO',
  LISTEN = 'LISTEN',
  CREATE_STATION = 'CREATE_STATION',
  DASHBOARD = 'DASHBOARD',
  SCHEDULE = 'SCHEDULE',
  MUSIC_MANAGER = 'MUSIC_MANAGER',
  MONETIZATION = 'MONETIZATION',
  ANALYTICS = 'ANALYTICS',
  SETTINGS = 'SETTINGS',
  PROFILE = 'PROFILE',
  NOTIFICATIONS = 'NOTIFICATIONS',
  AUTH = 'AUTH',
  ACCOUNT = 'ACCOUNT',
  BILLING = 'BILLING',
  HOST_APPS = 'HOST_APPS',
  STAFF = 'STAFF',
  CHARTS = 'CHARTS',
  HISTORY = 'HISTORY',
  FOLLOWING = 'FOLLOWING',
  DJ = 'DJ',
}