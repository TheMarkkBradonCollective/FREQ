/**
 * What the DJ is doing on the controller right now. Listeners see this line
 * on the station page while a show is on air. Kept outside React state so a
 * stream of MIDI messages never causes extra re-renders.
 */
let activity = { text: '', at: 0 };
let lastWrite = 0;
const MIN_GAP_MS = 220;
export const ACTIVITY_TTL_MS = 12_000;

export function noteControllerActivity(text: string, force = false) {
  const now = Date.now();
  const clean = text.trim().slice(0, 120);
  if (!clean) return;
  if (!force && clean === activity.text && now - lastWrite < 1500) return;
  if (!force && now - lastWrite < MIN_GAP_MS) return;
  lastWrite = now;
  activity = { text: clean, at: now };
}

export function currentControllerActivity(now = Date.now()): string {
  if (!activity.text || now - activity.at > ACTIVITY_TTL_MS) return '';
  return activity.text;
}

export function clearControllerActivity() {
  activity = { text: '', at: 0 };
  lastWrite = 0;
}
