import type { ChatMessage } from '../types';
import { isLocalStudioSession } from './hostBase';

/** Local WiFi beta: full UI, nothing persisted to the cloud or device storage. */
export function isLocalBetaTestMode(): boolean {
  return isLocalStudioSession();
}

const SESSION_KEYS = ['freq_caller_id', 'freq_caller_name'] as const;

export function clearLocalBetaSessionStorage() {
  try {
    for (const key of SESSION_KEYS) sessionStorage.removeItem(key);
  } catch {
    /* private mode */
  }
}

export function localBetaWelcomeChat(): ChatMessage[] {
  return [
    {
      id: 'local-welcome',
      user: 'FREQ',
      text: 'Local WiFi test — chat, follow, tips, polls, and requests behave like the live app. Nothing is saved when you leave or when the host stops streaming.',
      timestamp: new Date(),
      color: '#9147ff',
      isHost: true,
    },
  ];
}

export const LOCAL_BETA_POLL = {
  question: 'Next genre switch?',
  options: [
    { label: 'Deep House', votes: 45 },
    { label: 'Drum & Bass', votes: 30 },
    { label: 'Chillout', votes: 25 },
  ],
};

export function freshLocalBetaPoll() {
  return {
    question: LOCAL_BETA_POLL.question,
    options: LOCAL_BETA_POLL.options.map((option) => ({ ...option })),
  };
}

let ephemeralCallerId: string | null = null;
let ephemeralCallerName = '';

function newCallerId() {
  return `c_${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2, 12)}`;
}

/** In-memory caller id for WiFi beta (never written to storage). */
export function getEphemeralCallerId(): string {
  if (!ephemeralCallerId) ephemeralCallerId = newCallerId();
  return ephemeralCallerId;
}

export function getEphemeralCallerName(): string {
  return ephemeralCallerName;
}

export function setEphemeralCallerName(name: string) {
  ephemeralCallerName = name.trim();
}

/** Leave stream, stream ended, or host stopped — drop guest identity and storage keys. */
export function resetEphemeralGuest() {
  ephemeralCallerId = null;
  ephemeralCallerName = '';
  clearLocalBetaSessionStorage();
}
