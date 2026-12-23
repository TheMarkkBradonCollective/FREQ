import type { BillingSummary, StreamIngestSettings, UserAccount } from '../types/user';
import { publishOwnedStation } from './catalogService';
import { api, getSessionToken, isBackendConfigured, resetSessionEndedGuard, setSessionToken } from './apiClient';

export class EmailConfirmationRequired extends Error {
  constructor() {
    super('Account created. Confirm the email, then sign in.');
    this.name = 'EmailConfirmationRequired';
  }
}

const PLAN_LABELS: Record<BillingSummary['planId'], string> = {
  free: 'Free Listener',
  creator: 'Creator',
  pro: 'Pro',
};

type AccountResponse = { user: UserAccount };
type SessionResponse = { token: string; user: UserAccount };

/** Load the account for the current token. Returns null when the session is dead (a newer login won). */
export async function loadCurrentUser(): Promise<UserAccount | null> {
  if (!isBackendConfigured() || !getSessionToken()) return null;
  return (await api<AccountResponse>('/account')).user;
}

export async function signUp(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<UserAccount> {
  const data = await api<SessionResponse>('/auth/signup', {
    method: 'POST',
    auth: false,
    body: { email: input.email.trim(), password: input.password, displayName: input.displayName.trim() },
  });
  resetSessionEndedGuard();
  setSessionToken(data.token);
  return data.user;
}

export async function signIn(input: { email: string; password: string }): Promise<UserAccount> {
  const data = await api<SessionResponse>('/auth/signin', {
    method: 'POST',
    auth: false,
    body: { email: input.email.trim(), password: input.password },
  });
  resetSessionEndedGuard();
  setSessionToken(data.token);
  return data.user;
}

/** Signing out drops the token on this device. */
export async function signOut(): Promise<void> {
  setSessionToken(null);
}

export async function updateUser(patch: Partial<UserAccount>): Promise<UserAccount> {
  const profile: Record<string, string | boolean> = {};
  if (patch.displayName !== undefined) profile.displayName = patch.displayName;
  if (patch.handle !== undefined) profile.handle = patch.handle;
  if (patch.email !== undefined) profile.email = patch.email;
  if (patch.hasStation !== undefined) profile.hasStation = patch.hasStation;
  if (patch.stationName !== undefined) profile.stationName = patch.stationName;
  return (await api<AccountResponse>('/account', { method: 'PATCH', body: { profile } })).user;
}

export async function updateStreamSettings(stream: Partial<StreamIngestSettings>): Promise<StreamIngestSettings> {
  return (await api<AccountResponse>('/account', { method: 'PATCH', body: { stream } })).user.stream;
}

export async function updateBilling(
  billing: Partial<Omit<BillingSummary, 'renewsAt' | 'paymentMethodLast4'>> & {
    renewsAt?: string | null;
    paymentMethodLast4?: string | null;
  },
): Promise<BillingSummary> {
  const body = { ...billing };
  if (billing.planId !== undefined && billing.planLabel === undefined) body.planLabel = PLAN_LABELS[billing.planId];
  return (await api<AccountResponse>('/account', { method: 'PATCH', body: { billing: body } })).user.billing;
}

export async function markStationCreated(stationName: string): Promise<UserAccount> {
  const account = await updateUser({ hasStation: true, stationName });
  await publishOwnedStation({
    name: stationName,
    host: account.displayName || account.handle,
    isLive: false,
  }).catch(() => undefined);
  return account;
}

/**
 * Password reset by email is not implemented yet (no mail sender configured).
 * A founder can reset it directly in Neon (update users.password_hash), or a reset flow can be added with an email provider.
 */
export async function resetPassword(_email: string): Promise<void> {
  throw new Error('Password reset is not available yet. Contact FREQ support.');
}
