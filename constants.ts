import { Station, Song, ChatMessage, AppNotification } from './types';
import { stationAvatar } from './lib/stationArt';

export const MOCK_STATIONS: Station[] = [
  {
    id: '1',
    name: 'Neon Nights FM',
    host: 'DJ Cypher',
    listeners: 1240,
    genre: 'Synthwave / Talk',
    isLive: true,
    avatarUrl: stationAvatar('Neon Nights FM'),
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
    avatarUrl: stationAvatar('Underground Frequency'),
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
    avatarUrl: stationAvatar('Lofi Study Hall'),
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
    avatarUrl: stationAvatar('Retro Voltage'),
    description: 'Bringing the 80s back to life.',
  }
];

export const MOCK_PLAYLIST: Song[] = [
  { id: '1', title: 'Nightcall', artist: 'Kavinsky', duration: '4:18', coverUrl: '' },
  { id: '2', title: 'Resonance', artist: 'Home', duration: '3:32', coverUrl: '' },
  { id: '3', title: 'Tech Noir', artist: 'Gunship', duration: '4:55', coverUrl: '' },
];

export const MOCK_CHAT: ChatMessage[] = [
  { id: '1', user: 'DJ Cypher', text: 'Welcome in! Request lines open in a few minutes.', timestamp: new Date(), isHost: true, color: '#ff4ecd' },
  { id: '2', user: 'RetroFan99', text: 'This track is absolute fire', timestamp: new Date(), color: '#ff7a1a', badges: ['sub'] },
  { id: '3', user: 'SynthWaveLover', text: 'Can you play some Gunship next?', timestamp: new Date(), color: '#00b2ff' },
  { id: '4', user: 'ModBot', text: 'Be kind in chat. Requests go through the request button.', timestamp: new Date(), color: '#19d36b', badges: ['mod'] },
  { id: '5', user: 'NightOwl', text: 'Tuning in from Tokyo!', timestamp: new Date(), color: '#bf94ff', badges: ['vip'] },
  { id: '6', user: 'bassline_ben', text: 'that transition was clean', timestamp: new Date(), color: '#ffb800', badges: ['sub'] },
  { id: '7', user: 'Mara_K', text: 'first time here, love the vibe', timestamp: new Date(), color: '#ff2f6d' },
];

export const MOCK_NOTIFICATIONS: AppNotification[] = [
  {
    id: '1',
    type: 'LIVE',
    title: 'Neon Nights FM is on air',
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
    id: '4',
    type: 'ANNOUNCEMENT',
    title: 'System Update',
    message: 'Platform stability improvements deployed.',
    timestamp: '2d ago',
    read: true,
  }
];