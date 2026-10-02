import type { StaffRole } from '../types/staff';
import type { BillingSummary, StreamIngestSettings, UserAccount } from '../types/user';
import { publishOwnedStation } from './catalogService';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';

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

interface ProfileRow {
  id: string;
  email: string;
  display_name: string;
  handle: string;
  has_station: boolean;
  station_name: string | null;
  created_at: string;
}

interface StreamRow {
  mount: string;
  bitrate_kbps: number;
  public_listen_url: string;
  stream_key: string;
  icecast_host: string;
  icecast_port: number;
}

interface BillingRow {
  plan_id: BillingSummary['planId'];
  plan_label: string;
  status: BillingSummary['status'];
  renews_at: string | null;
  payment_method_last4: string | null;
}

interface StaffRow {
  role: StaffRole;
  title: string | null;
  assigned_at: string;
}

function mapAccount(
  profile: ProfileRow,
  stream: StreamRow,
  billing: BillingRow,
  staff: StaffRow | null,
): UserAccount {
  return {
    id: profile.id,
    email: profile.email,
    displayName: profile.display_name,
    handle: profile.handle,
    createdAt: profile.created_at,
    hasStation: profile.has_station,
    stationName: profile.station_name ?? undefined,
    stream: {
      mount: stream.mount,
      bitrateKbps: stream.bitrate_kbps,
      publicListenUrl: stream.public_listen_url,
      streamKey: stream.stream_key,
      icecastHost: stream.icecast_host,
      icecastPort: stream.icecast_port,
    },
    billing: {
      planId: billing.plan_id,
      planLabel: billing.plan_label,
      status: billing.status,
      renewsAt: billing.renews_at ?? undefined,
      paymentMethodLast4: billing.payment_method_last4 ?? undefined,
    },
    staff: staff
      ? {
          role: staff.role,
          title: staff.title ?? undefined,
          assignedAt: staff.assigned_at,
        }
      : undefined,
  };
}

async function readAccount(userId: string): Promise<UserAccount | null> {
  const supabase = getSupabase();
  const [
    { data: profile, error: profileError },
    { data: stream, error: streamError },
    { data: billing, error: billingError },
    { data: staff, error: staffError },
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('stream_settings').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('billing').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('staff_members').select('role, title, assigned_at').eq('user_id', userId).maybeSingle(),
  ]);

  if (profileError) throw profileError;
  if (streamError) throw streamError;
  if (billingError) throw billingError;
  if (staffError) throw staffError;
  if (!profile || !stream || !billing) return null;
  return mapAccount(
    profile as ProfileRow,
    stream as StreamRow,
    billing as BillingRow,
    staff as StaffRow | null,
  );
}

async function waitForAccount(userId: string): Promise<UserAccount> {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const account = await readAccount(userId);
    if (account) return account;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Signed in, but the profile row is missing. Run supabase/complete-schema.sql on your Supabase project.');
}

export async function loadCurrentUser(): Promise<UserAccount | null> {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await getSupabase().auth.getSession();
  if (error) throw error;
  if (!data.session?.user) return null;
  return readAccount(data.session.user.id);
}

export async function signUp(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<UserAccount> {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: { display_name: input.displayName.trim() },
      emailRedirectTo: window.location.origin,
    },
  });
  if (error) throw error;
  if (!data.session?.user) {
    throw new EmailConfirmationRequired();
  }
  return waitForAccount(data.session.user.id);
}

export async function signIn(input: { email: string; password: string }): Promise<UserAccount> {
  const supabase = getSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email.trim(),
    password: input.password,
  });
  if (error) throw error;
  if (!data.user) throw new Error('Sign in did not return a user.');
  return waitForAccount(data.user.id);
}

export async function signOut(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const { error } = await getSupabase().auth.signOut();
  if (error) throw error;
}

export async function updateUser(patch: Partial<UserAccount>): Promise<UserAccount> {
  const supabase = getSupabase();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('Not signed in');

  const profileUpdate: Record<string, string | boolean> = {};
  if (patch.displayName !== undefined) profileUpdate.display_name = patch.displayName;
  if (patch.email !== undefined) profileUpdate.email = patch.email;
  if (patch.hasStation !== undefined) profileUpdate.has_station = patch.hasStation;
  if (patch.stationName !== undefined) profileUpdate.station_name = patch.stationName;

  if (patch.email !== undefined) {
    const { error } = await supabase.auth.updateUser({ email: patch.email });
    if (error) throw error;
  }

  if (Object.keys(profileUpdate).length > 0) {
    const { error } = await supabase.from('profiles').update(profileUpdate).eq('id', userId);
    if (error) throw error;
  }

  const account = await readAccount(userId);
  if (!account) throw new Error('Profile missing after update.');
  return account;
}

export async function updateStreamSettings(stream: Partial<StreamIngestSettings>): Promise<StreamIngestSettings> {
  const supabase = getSupabase();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('Not signed in');

  const row: Record<string, string | number> = {};
  if (stream.mount !== undefined) row.mount = stream.mount;
  if (stream.bitrateKbps !== undefined) row.bitrate_kbps = stream.bitrateKbps;
  if (stream.publicListenUrl !== undefined) row.public_listen_url = stream.publicListenUrl;
  if (stream.streamKey !== undefined) row.stream_key = stream.streamKey;
  if (stream.icecastHost !== undefined) row.icecast_host = stream.icecastHost;
  if (stream.icecastPort !== undefined) row.icecast_port = stream.icecastPort;

  const { error } = await supabase.from('stream_settings').update(row).eq('user_id', userId);
  if (error) throw error;

  const account = await readAccount(userId);
  if (!account) throw new Error('Stream settings missing after update.');
  return account.stream;
}

export async function updateBilling(
  billing: Partial<Omit<BillingSummary, 'renewsAt' | 'paymentMethodLast4'>> & {
    renewsAt?: string | null;
    paymentMethodLast4?: string | null;
  },
): Promise<BillingSummary> {
  const supabase = getSupabase();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const userId = sessionData.session?.user.id;
  if (!userId) throw new Error('Not signed in');

  const row: Record<string, string | null> = {};
  if (billing.planId !== undefined) {
    row.plan_id = billing.planId;
    row.plan_label = billing.planLabel ?? PLAN_LABELS[billing.planId];
  } else if (billing.planLabel !== undefined) {
    row.plan_label = billing.planLabel;
  }
  if (billing.status !== undefined) row.status = billing.status;
  if ('renewsAt' in billing) row.renews_at = billing.renewsAt ?? null;
  if ('paymentMethodLast4' in billing) row.payment_method_last4 = billing.paymentMethodLast4 ?? null;

  const { error } = await supabase.from('billing').update(row).eq('user_id', userId);
  if (error) throw error;

  const account = await readAccount(userId);
  if (!account) throw new Error('Billing row missing after update.');
  return account.billing;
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

export async function resetPassword(email: string): Promise<void> {
  const { error } = await getSupabase().auth.resetPasswordForEmail(email.trim(), {
    redirectTo: window.location.origin,
  });
  if (error) throw error;
}
