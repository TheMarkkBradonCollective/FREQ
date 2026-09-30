export type AppRole = 'host' | 'dj' | 'video' | 'production' | 'broadcast' | 'digital' | 'producer' | 'moderator';

const ROLES: AppRole[] = ['host', 'dj', 'video', 'production', 'broadcast', 'digital', 'producer', 'moderator'];

export function readAppRole(): AppRole {
  const fromDom = document.documentElement.dataset.freqRole;
  if (ROLES.includes(fromDom as AppRole)) return fromDom as AppRole;
  const query = new URLSearchParams(window.location.search).get('role');
  if (ROLES.includes(query as AppRole)) return query as AppRole;
  return 'host';
}
