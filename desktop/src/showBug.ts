import { notifyStationLive } from './stationLive';

export type ShowBug = {
  title: string;
  subtitle: string;
};

const KEY = 'freq.showBug';
const bus = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('freq-show-bug') : null;

export function readShowBug(): ShowBug {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '') as ShowBug;
    if (parsed && typeof parsed.title === 'string') {
      return { title: parsed.title, subtitle: parsed.subtitle ?? '' };
    }
  } catch {
    /* fresh show */
  }
  return { title: 'My Station', subtitle: '' };
}

export const SHOW_EVENT = 'freq-show-bug-local';

export function writeShowBug(bug: ShowBug) {
  const next = { title: bug.title, subtitle: bug.subtitle };
  const text = JSON.stringify(next);
  if (localStorage.getItem(KEY) !== text) {
    localStorage.setItem(KEY, text);
    window.dispatchEvent(new CustomEvent(SHOW_EVENT));
    notifyStationLive();
  }
  bus?.postMessage(next);
  void fetch('http://127.0.0.1:8787/api/show', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(next),
  }).catch(() => undefined);
}

export function subscribeShowBug(onChange: (bug: ShowBug) => void) {
  const fromBus = (event: MessageEvent) => {
    const data = event.data as ShowBug;
    if (data && typeof data.title === 'string') onChange({ title: data.title, subtitle: data.subtitle ?? '' });
  };
  bus?.addEventListener('message', fromBus);
  const fromStorage = (event: StorageEvent) => {
    if (event.key === KEY) onChange(readShowBug());
  };
  const fromWindow = () => onChange(readShowBug());
  window.addEventListener('storage', fromStorage);
  window.addEventListener(SHOW_EVENT, fromWindow);
  return () => {
    bus?.removeEventListener('message', fromBus);
    window.removeEventListener('storage', fromStorage);
    window.removeEventListener(SHOW_EVENT, fromWindow);
  };
}
