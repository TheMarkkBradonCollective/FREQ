export type AppRole = 'host' | 'dj' | 'video' | 'production' | 'broadcast' | 'digital' | 'producer' | 'moderator';

const ROLES: AppRole[] = ['host', 'dj', 'video', 'production', 'broadcast', 'digital', 'producer', 'moderator'];

export const STUDIO_ROLE_KEY = 'freq.studio.role';
export const STUDIO_ROLE_EVENT = 'freq-studio-role';

export function writeStudioRole(role: AppRole) {
  localStorage.setItem(STUDIO_ROLE_KEY, role);
  document.documentElement.dataset.freqRole = role;
  window.dispatchEvent(new Event(STUDIO_ROLE_EVENT));
}

export function studioRoleChosen(): boolean {
  return localStorage.getItem(STUDIO_ROLE_KEY) != null;
}

export function onStudioRoleChange(listener: () => void) {
  window.addEventListener(STUDIO_ROLE_EVENT, listener);
  return () => window.removeEventListener(STUDIO_ROLE_EVENT, listener);
}

export function readAppRole(): AppRole {
  const stored = localStorage.getItem(STUDIO_ROLE_KEY);
  if (stored && ROLES.includes(stored as AppRole)) return stored as AppRole;
  const fromDom = document.documentElement.dataset.freqRole;
  if (ROLES.includes(fromDom as AppRole)) return fromDom as AppRole;
  const query = new URLSearchParams(window.location.search).get('role');
  if (ROLES.includes(query as AppRole)) return query as AppRole;
  return 'host';
}

export const STUDIO_SIGN_IN_ROLES: { id: AppRole; label: string }[] = [
  { id: 'producer', label: 'Producer' },
  { id: 'host', label: 'Host' },
  { id: 'dj', label: 'DJ' },
  { id: 'production', label: 'Sound' },
  { id: 'video', label: 'Video' },
  { id: 'moderator', label: 'Moderation' },
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'digital', label: 'Digital' },
];
