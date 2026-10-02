export interface Station {
  id: string;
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
  /** Listener-facing crew line from the host's station card. */
  crew?: string;
  /** Which listener tabs the host left on. Missing means show the catalog tabs. */
  shown?: {
    about: boolean;
    chat: boolean;
    schedule: boolean;
    videos: boolean;
  };
  /** Clips the digital desk marked to publish. Missing means the catalog placeholders. */
  clips?: { id: string; title: string; note: string }[];
  phase?: 'pre-stream' | 'on-air' | 'day-closed';
  /** Fuzzy picture while the station is in pre-stream and video is enabled. */
  videoEnabled?: boolean;
  /** Video and custom station look. Audio stays available to every listener. */
  premiumStream?: boolean;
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
}