const KEY = 'freq.extended';

/** Temporary stand-in. An activation key will replace this toggle later. */
export function readExtended(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function writeExtended(on: boolean): void {
  if (on) localStorage.setItem(KEY, '1');
  else localStorage.removeItem(KEY);
}
