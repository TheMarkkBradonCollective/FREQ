import { normalizeHandle } from './broadcastSession.ts';

export type StationIdentityInput = {
  name?: string;
  showTitle?: string;
  sessionName?: string;
  sessionHandle?: string;
  accountHandle?: string;
  accountStationName?: string;
  displayName?: string;
  email?: string;
};

const PLACEHOLDER_NAMES = new Set(['', 'my station', 'station', 'untitled station', 'freq station']);

function realText(value: string | undefined): string {
  const text = (value || '').trim();
  return PLACEHOLDER_NAMES.has(text.toLowerCase()) ? '' : text;
}

/**
 * Public station name and handle for a show going on air.
 * Never publishes the old "My Station" / @station defaults: if the producer
 * has not named the station yet, make a real name from the show or account.
 */
export function resolveStationIdentity(input: StationIdentityInput): { name: string; host: string } {
  const named =
    realText(input.name) ||
    realText(input.showTitle) ||
    realText(input.sessionName) ||
    realText(input.accountStationName);
  const emailBase = (input.email || '')
    .split('@')[0]
    ?.replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim();
  const display = (input.displayName || '').trim();
  const fallback = display
    ? `${display.slice(0, 56)}'s Station`
    : emailBase
      ? `${emailBase.slice(0, 40)} Station`
      : 'FREQ Station';
  const name = (named || fallback).slice(0, 80);

  const sessionHandle = normalizeHandle(input.sessionHandle || '');
  const accountHandle = normalizeHandle(input.accountHandle || '');
  const host =
    (sessionHandle && sessionHandle !== 'station' && sessionHandle !== 'mystation' ? sessionHandle : '') ||
    (accountHandle && accountHandle !== 'station' ? accountHandle : '') ||
    normalizeHandle(named) ||
    normalizeHandle(name) ||
    'station';
  return { name, host };
}
