import { useEffect, useState } from 'react';
import { emptyCrewDesk, normalizeCrewDesk, type CrewDeskState } from '../../shared/crewDesk';
import { notifyStationLive } from './stationLive';

const KEY = 'freq.crewDesk';
export const CREW_EVENT = 'freq-crew-desk-local';
const bus = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('freq-crew-desk') : null;

export function readCrewDesk(): CrewDeskState {
  try {
    return normalizeCrewDesk(JSON.parse(localStorage.getItem(KEY) || ''));
  } catch {
    return emptyCrewDesk();
  }
}

export function writeCrewDesk(next: CrewDeskState) {
  const saved = normalizeCrewDesk({ ...next, at: Date.now() });
  localStorage.setItem(KEY, JSON.stringify(saved));
  window.dispatchEvent(new CustomEvent(CREW_EVENT));
  notifyStationLive();
  bus?.postMessage(saved);
  void fetch('http://127.0.0.1:8787/api/crew-desk', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(saved),
  }).catch(() => undefined);
  return saved;
}

export function subscribeCrewDesk(onChange: (state: CrewDeskState) => void) {
  const fromBus = (event: MessageEvent) => onChange(normalizeCrewDesk(event.data));
  bus?.addEventListener('message', fromBus);
  const fromStorage = (event: StorageEvent) => {
    if (event.key === KEY) onChange(readCrewDesk());
  };
  const fromWindow = () => onChange(readCrewDesk());
  window.addEventListener('storage', fromStorage);
  window.addEventListener(CREW_EVENT, fromWindow);
  return () => {
    bus?.removeEventListener('message', fromBus);
    window.removeEventListener('storage', fromStorage);
    window.removeEventListener(CREW_EVENT, fromWindow);
  };
}

export async function pullCrewDesk(): Promise<CrewDeskState | null> {
  try {
    const response = await fetch('http://127.0.0.1:8787/api/crew-desk', { cache: 'no-store' });
    if (!response.ok) return null;
    const next = normalizeCrewDesk(await response.json());
    const local = readCrewDesk();
    if (next.at > local.at) {
      localStorage.setItem(KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(CREW_EVENT));
      notifyStationLive();
      return next;
    }
    return local;
  } catch {
    return null;
  }
}

export function useCrewDesk() {
  const [state, setState] = useState(readCrewDesk);
  useEffect(() => subscribeCrewDesk(setState), []);
  useEffect(() => {
    const tick = () => {
      void pullCrewDesk().then((next) => {
        if (next) setState(next);
      });
    };
    tick();
    const timer = window.setInterval(tick, 2000);
    return () => window.clearInterval(timer);
  }, []);
  const update = (next: CrewDeskState) => setState(writeCrewDesk(next));
  return [state, update] as const;
}
