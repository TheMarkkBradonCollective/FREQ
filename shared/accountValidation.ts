/** Input validation for PATCH /api/account so bad client rows get a plain 400, never a database 500. */

export const ACCOUNT_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export const PLAN_IDS = ['free', 'creator', 'pro'] as const;
export const BILLING_STATUSES = ['active', 'trialing', 'past_due', 'canceled'] as const;

type PatchBody = {
  profile?: Record<string, unknown> | null;
  stream?: Record<string, unknown> | null;
  billing?: Record<string, unknown> | null;
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function isIntegerInRange(value: unknown, min: number, max: number): boolean {
  if (typeof value === 'string' && value.trim() === '') return false;
  const n = Number(value);
  return Number.isFinite(n) && Number.isInteger(n) && n >= min && n <= max;
}

/** Returns a plain error message for the first invalid field, or null when the patch is safe. */
export function validateAccountPatch(input: unknown): string | null {
  if (!isPlainRecord(input)) return 'Account update must be an object.';
  const body = input as PatchBody;

  const p = body.profile;
  if (p !== undefined && p !== null) {
    if (!isPlainRecord(p)) return 'Profile update must be an object.';
    if (p.email !== undefined) {
      const email = typeof p.email === 'string' ? p.email.normalize('NFKC').trim().toLowerCase() : '';
      if (!email || email.length > 254 || !ACCOUNT_EMAIL_RE.test(email)) return 'Enter a valid email.';
    }
    if (hasValue(p.displayName)) {
      if (typeof p.displayName !== 'string') return 'Display name must be text.';
      const name = p.displayName.trim().replace(/\s+/g, ' ');
      if (!name) return 'Display name is required.';
      if (name.length > 60) return 'Display name must be 60 characters or fewer.';
    }
    if (hasValue(p.stationName)) {
      if (typeof p.stationName !== 'string') return 'Station name must be text.';
      if (p.stationName.trim().length > 120) return 'Station name must be 120 characters or fewer.';
    }
    if (hasValue(p.handle)) {
      const next = typeof p.handle === 'string' ? p.handle.normalize('NFKC').trim().toLowerCase().replace(/^@+/, '') : '';
      if (!/^[a-z0-9_]{3,20}$/.test(next)) return 'Handle must be 3 to 20 letters, numbers or underscores.';
    }
    if (hasValue(p.hasStation) && typeof p.hasStation !== 'boolean') return 'hasStation must be true or false.';
  }

  const s = body.stream;
  if (s !== undefined && s !== null) {
    if (!isPlainRecord(s)) return 'Stream update must be an object.';
    for (const key of ['mount', 'publicListenUrl', 'streamKey', 'icecastHost'] as const) {
      if (hasValue(s[key]) && typeof s[key] !== 'string') return `${key} must be text.`;
      if (hasValue(s[key]) && String(s[key]).length > 500) return `${key} is too long.`;
    }
    if (hasValue(s.bitrateKbps) && !isIntegerInRange(s.bitrateKbps, 8, 320)) {
      return 'Bitrate must be a whole number between 8 and 320 kbps.';
    }
    if (hasValue(s.icecastPort) && !isIntegerInRange(s.icecastPort, 1, 65535)) {
      return 'Icecast port must be a whole number between 1 and 65535.';
    }
  }

  const b = body.billing;
  if (b !== undefined && b !== null) {
    if (!isPlainRecord(b)) return 'Billing update must be an object.';
    if (b.planId !== undefined) {
      if (typeof b.planId !== 'string' || !(PLAN_IDS as readonly string[]).includes(b.planId)) return 'Unknown plan.';
    }
    if (hasValue(b.planLabel)) {
      if (typeof b.planLabel !== 'string' || !b.planLabel.trim()) return 'Plan label is required.';
      if (b.planLabel.trim().length > 60) return 'Plan label must be 60 characters or fewer.';
    }
    if (hasValue(b.status)) {
      if (typeof b.status !== 'string' || !(BILLING_STATUSES as readonly string[]).includes(b.status)) {
        return 'Unknown billing status.';
      }
    }
    if (hasValue(b.renewsAt)) {
      if (typeof b.renewsAt !== 'string' || !Number.isFinite(Date.parse(b.renewsAt))) {
        return 'Renewal date is not a valid date.';
      }
    }
    if (hasValue(b.paymentMethodLast4)) {
      if (typeof b.paymentMethodLast4 !== 'string' || !/^\d{4}$/.test(b.paymentMethodLast4)) {
        return 'Card last4 must be four digits.';
      }
    }
  }

  return null;
}
