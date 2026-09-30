import { useEffect } from 'react';
import {
  ASSIGN_ROLES,
  buildCrew,
  defaultStationDetails,
  normalizePublished,
  normalizeStationDetails,
  type AssignMode,
  type AssignRole,
  type PublishedStation,
  type StationCrewMember,
  type StationDetails,
} from '../../shared/stationDetails';
import { readShowBug } from './showBug';
import { notifyStationLive } from './stationLive';

const KEY = 'freq.station';
export const STATION_EVENT = 'freq-station';

function legacyModes(): Record<AssignRole, AssignMode> {
  const mode = (role: AssignRole): AssignMode => (localStorage.getItem(`freq.team.${role}`) === '0' ? 'someone' : 'me');
  return {
    host: mode('host'),
    dj: mode('dj'),
    video: mode('video'),
    production: mode('production'),
    moderation: mode('moderation'),
    broadcast: mode('broadcast'),
    digital: mode('digital'),
  };
}

export function readStationDetails(): StationDetails {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '') as unknown;
    const details = normalizeStationDetails(raw);
    const hasModes = Boolean(raw && typeof raw === 'object' && 'modes' in raw);
    if (!hasModes) details.modes = legacyModes();
    return details;
  } catch {
    const details = defaultStationDetails();
    details.modes = legacyModes();
    return details;
  }
}

export function writeStationDetails(next: StationDetails) {
  const saved = normalizeStationDetails(next);
  const text = JSON.stringify(saved);
  if (localStorage.getItem(KEY) !== text) {
    localStorage.setItem(KEY, text);
    window.dispatchEvent(new CustomEvent(STATION_EVENT));
    notifyStationLive();
  }
  return saved;
}

export function publishStation(details: StationDetails, crew: StationCrewMember[]) {
  const saved = writeStationDetails(details);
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

/** Pull a newer station card from the host so the producer and host stay on the same listing. */
export function useRemoteStation(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let stop = false;
    const tick = async () => {
      try {
        const response = await fetch('http://127.0.0.1:8787/api/station', { cache: 'no-store' });
        if (!response.ok || stop) return;
        const body = (await response.json()) as unknown;
        if (!body || typeof body !== 'object') return;
        const remote = normalizeStationDetails(body);
        if (remote.at > readStationDetails().at) writeStationDetails(remote);
      } catch {
        /* host link is still starting */
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 2000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [active]);
}

export { buildCrew, ASSIGN_ROLES };
