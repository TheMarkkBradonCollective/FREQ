import { Station, Song, ChatMessage, AppNotification } from './types';

export const MOCK_STATIONS: Station[] = [
  {
    id: '1',
    name: 'Neon Nights FM',
    host: 'DJ Cypher',
    listeners: 1240,
    genre: 'Synthwave / Talk',
    isLive: true,
    avatarUrl: 'https://picsum.photos/200/200?random=1',
    description: 'Late night analog talk and digital dreams.',
    currentTrack: 'Midnight City - M83',
    premiumStream: true,
  },
  {
    id: '2',
    name: 'Underground Frequency',
    host: 'Sarah Bass',
    listeners: 856,
    genre: 'Deep House',
    isLive: true,
    avatarUrl: 'https://picsum.photos/200/200?random=2',
    description: 'Deep cuts from the London underground scene.',
    currentTrack: 'Glue - Bicep'
  },
  {
    id: '3',
    name: 'Lofi Study Hall',
    host: 'ChilledCowboy',
    listeners: 3421,
    genre: 'Lofi / Beats',
    isLive: true,
    avatarUrl: 'https://picsum.photos/200/200?random=3',
    description: 'Beats to relax/study to. No talking, just vibes.',
    currentTrack: 'Affection - Jinsang'
  },
  {
    id: '4',
    name: 'Retro Voltage',
    host: 'Voltage Crew',
    listeners: 120,
    genre: 'Rock / 80s',
    isLive: false,
    avatarUrl: 'https://picsum.photos/200/200?random=4',
    description: 'Bringing the 80s back to life.',
  }
];

export const MOCK_PLAYLIST: Song[] = [
  { id: '1', title: 'Nightcall', artist: 'Kavinsky', duration: '4:18', coverUrl: 'https://picsum.photos/100/100?random=10' },
  { id: '2', title: 'Resonance', artist: 'Home', duration: '3:32', coverUrl: 'https://picsum.photos/100/100?random=11' },
  { id: '3', title: 'Tech Noir', artist: 'Gunship', duration: '4:55', coverUrl: 'https://picsum.photos/100/100?random=12' },
];

export const MOCK_CHAT: ChatMessage[] = [
  { id: '1', user: 'RetroFan99', text: 'This track is absolute fire 🔥', timestamp: new Date() },
  { id: '2', user: 'SynthWaveLover', text: 'Can you play some Gunship next?', timestamp: new Date() },
  { id: '3', user: 'NightOwl', text: 'Tuning in from Tokyo!', timestamp: new Date() },
];

export const MOCK_NOTIFICATIONS: AppNotification[] = [
  {
    id: '1',
    type: 'LIVE',
    title: 'Neon Nights FM is LIVE',
    message: 'DJ Cypher is on air now. Tune in!',
    timestamp: '2m ago',
    read: false,
  },
  {
    id: '2',
    type: 'REMINDER',
    title: 'Upcoming: Lofi Study Hall',
    message: 'Starting in 15 minutes.',
    timestamp: '15m ago',
    read: false,
  },
  {
    id: '3',
    type: 'ANNOUNCEMENT',
    title: 'New Feature: AI Producer',
    message: 'Try the new AI script generator in your studio.',
    timestamp: '1d ago',
    read: true,
  },
   {
    id: '4',
    type: 'ANNOUNCEMENT',
    title: 'System Update',
    message: 'Platform stability improvements deployed.',
    timestamp: '2d ago',
    read: true,
  }
];