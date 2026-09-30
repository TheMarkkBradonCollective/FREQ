import {
  buildCrew,
  defaultStationDetails,
  normalizePublished,
  normalizeStationDetails,
  type PublishedStation,
  type StationCrewMember,
  type StationDetails,
} from '../../shared/stationDetails';
import { readShowBug } from './showBug';

const KEY = 'freq.station';

export function readStationDetails(): StationDetails {
  try {
    return normalizeStationDetails(JSON.parse(localStorage.getItem(KEY) || ''));
  } catch {
    return defaultStationDetails();
  }
}

export function writeStationDetails(next: StationDetails) {
  localStorage.setItem(KEY, JSON.stringify(normalizeStationDetails(next)));
}

export function publishStation(details: StationDetails, crew: StationCrewMember[]) {
  const saved = normalizeStationDetails(details);
  writeStationDetails(saved);
  const bugTitle = readShowBug().title.trim();
  const card: PublishedStation = normalizePublished({ ...saved, name: saved.name.trim() || bugTitle, crew }, bugTitle || 'My Station');
  void fetch('http://127.0.0.1:8787/api/station', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(card),
  }).catch(() => undefined);
  const stream = window.freqStream as { liveAction?: (action: Record<string, unknown>) => Promise<unknown> } | undefined;
  void stream?.liveAction?.({
    type: 'setVisibility',
    showLibrary: card.showLibrary,
    requestsOpen: card.requestsOpen,
    display: card.display,
    showSetList: card.shown.setList,
    showVoice: card.shown.voice,
    showPoll: card.shown.poll,
  });
  return card;
}
