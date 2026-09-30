export type AppRole = 'host' | 'dj' | 'video' | 'production';

export function readAppRole(): AppRole {
  const fromDom = document.documentElement.dataset.freqRole;
  if (fromDom === 'video' || fromDom === 'production' || fromDom === 'dj' || fromDom === 'host') return fromDom;
  const query = new URLSearchParams(window.location.search).get('role');
  if (query === 'video' || query === 'production' || query === 'dj' || query === 'host') return query;
  return 'host';
}
