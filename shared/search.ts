/**
 * Forgiving station search: case, punctuation, accents, word order and small
 * typos do not stop a match. Pure functions so the listener app and tests share
 * the same rules.
 */

export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** True when a and b differ by at most one insert, delete or replace. */
export function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (short.length === long.length) {
      i += 1;
      j += 1;
    } else {
      j += 1;
    }
  }
  if (j < long.length || i < short.length) edits += 1;
  return edits <= 1;
}

function tokenMatches(token: string, fieldTokens: string[]): boolean {
  for (const fieldToken of fieldTokens) {
    if (fieldToken === token) return true;
    if (fieldToken.startsWith(token)) return true;
    if (token.length >= 4 && fieldToken.length >= 3) {
      if (withinOneEdit(token, fieldToken)) return true;
      if (token.length >= 5 && fieldToken.startsWith(token.slice(0, -1))) return true;
    }
  }
  return false;
}

/**
 * Match a query against any of the given text fields (name, host, genre...).
 * Every query word must match somewhere; word order does not matter.
 */
export function matchesSearch(fields: Array<string | null | undefined>, query: string): boolean {
  const q = normalizeSearchText(query);
  if (!q) return false;
  const normalizedFields = fields.map((field) => normalizeSearchText(field)).filter(Boolean);
  if (normalizedFields.length === 0) return false;
  if (normalizedFields.some((field) => field.includes(q))) return true;
  const fieldTokens = normalizedFields.join(' ').split(' ').filter(Boolean);
  return q.split(' ').every((token) => tokenMatches(token, fieldTokens));
}
