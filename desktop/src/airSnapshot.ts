import type { AirSnapshot } from '../../shared/broadcastSession';
import { ROLE_LABEL } from '../../shared/stationDetails';
import { readBroadcast } from './broadcastSession';
import { readBoard, readGearNames } from './sound/board';
import { readActiveId } from './stationLibrary';
import { readStationDetails } from './stationDetails';

export function soundSnapFrom(ports: string[]): NonNullable<AirSnapshot['sound']> {
  const board = readBoard();
  const mapped = [...new Set(board.bindings.map((binding) => binding.port))];
  const connected = new Set(ports);
  return {
    strips: board.strips.map((strip) => ({
      id: strip.id,
      name: strip.name,
      fader: Math.round(strip.fader * 100) / 100,
      mute: strip.mute,
      solo: strip.solo,
      pan: Math.round(strip.pan * 100) / 100,
      device: strip.deviceName || strip.deviceId,
    })),
    master: Math.round(board.master * 100) / 100,
    sampleRate: board.sampleRate,
    bitrate: board.bitrate,
    format: board.format,
    controllers: mapped.filter((name) => connected.has(name)),
  };
}

export function captureAirSnapshot(input: {
  playlistTitles?: string[];
  deskRoles?: string[];
  midiPorts?: string[];
} = {}): AirSnapshot {
  const air = readBroadcast();
  const desks = (input.deskRoles ?? []).map((role) => ROLE_LABEL[role as keyof typeof ROLE_LABEL] || role);
  return {
    showId: readActiveId() || air.showId,
    title: readStationDetails().name.trim(),
    crew: air.crew.map((seat) => `${seat.username} · ${ROLE_LABEL[seat.role as keyof typeof ROLE_LABEL] || seat.role}`),
    extended: air.extended,
    playlist: input.playlistTitles ?? [],
    at: Date.now(),
    sound: soundSnapFrom(input.midiPorts ?? []),
    gear: readGearNames(),
    desks,
  };
}

