const KEY = 'freq.extended';
const STORED = 'freq.extendedKey';

/** Any key that starts with FREQ-EXT- and has at least 4 more characters. */
export function isExtendedKey(value: string): boolean {
  return /^FREQ-EXT-[A-Z0-9]{4,}$/i.test(value.trim());
}

export function readExtended(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function activateExtended(raw: string): boolean {
  const value = raw.trim();
  if (!isExtendedKey(value)) return false;
  localStorage.setItem(KEY, '1');
  localStorage.setItem(STORED, value.toUpperCase());
  return true;
}

export function deactivateExtended(): void {
  localStorage.removeItem(KEY);
  localStorage.removeItem(STORED);
}

export function storedExtendedKey(): string {
  return localStorage.getItem(STORED) ?? '';
}
