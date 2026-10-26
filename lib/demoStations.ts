import type { Station } from '../types';
import { stationThumb } from './stationArt';

/**
 * Offline demo catalog for the standalone listener build.
 * Audio files live in public/demo and are bundled into the APK, so no server or database is needed.
 */
export function demoStations(): Station[] {
  return [
    {
      id: 'demo-ambient',
      name: 'FREQ Demo · Ambient',
      host: 'FREQ',
      listeners: 0,
      genre: 'Ambient',
      isLive: true,
      phase: 'on-air',
      avatarUrl: stationThumb('FREQ Demo Ambient'),
      description: 'Bundled demo audio. Plays offline with no account or server.',
      currentTrack: 'Demo tone (bundled)',
      listenUrl: './demo/freq-demo-ambient.mp3',
    },
    {
      id: 'demo-pulse',
      name: 'FREQ Demo · Pulse',
      host: 'FREQ',
      listeners: 0,
      genre: 'Electronic',
      isLive: true,
      phase: 'on-air',
      avatarUrl: stationThumb('FREQ Demo Pulse'),
      description: 'Bundled demo audio. Plays offline with no account or server.',
      currentTrack: 'Demo pulse (bundled)',
      listenUrl: './demo/freq-demo-pulse.mp3',
    },
  ];
}
