import { randomBytes, randomUUID } from 'node:crypto';
import { appendRow, findRow, HttpError, readTab } from './sheets.js';

export const PLAN_LABELS: Record<string, string> = { free: 'Free Listener', creator: 'Creator', pro: 'Pro' };
export const STAFF_RANK: Record<string, number> = { support: 1, moderator: 2, admin: 3, manager: 4, director: 5, founder: 6 };

const bool = (v: string) => v === 'TRUE' || v === 'true' || v === '1';
const num = (v: string, d: number) => (v === '' || Number.isNaN(Number(v)) ? d : Number(v));
const opt = (v: string) => (v ? v : undefined);

/** Account JSON in the shape the client's UserAccount type expects. */
export async function readAccount(userId: string) {
  const [profile, stream, billing, staff] = await Promise.all([
    findRow('Profiles', 'id', userId),
    findRow('StreamSettings', 'user_id', userId),
    findRow('Billing', 'user_id', userId),
    findRow('StaffMembers', 'user_id', userId),
  ]);
  if (!profile || !stream || !billing) throw new HttpError(404, 'Account rows missing in the Sheet.');
  const p = profile.data, s = stream.data, b = billing.data;
  return {
    id: p.id,
    email: p.email,
    displayName: p.display_name,
    handle: p.handle,
    createdAt: p.created_at,
    hasStation: bool(p.has_station),
    stationName: opt(p.station_name),
    stream: {
      mount: s.mount,
      bitrateKbps: num(s.bitrate_kbps, 192),
      publicListenUrl: s.public_listen_url,
      streamKey: s.stream_key,
      icecastHost: s.icecast_host,
      icecastPort: num(s.icecast_port, 8000),
    },
    billing: {
      planId: b.plan_id || 'free',
      planLabel: b.plan_label || PLAN_LABELS[b.plan_id] || 'Free Listener',
      status: b.status || 'active',
      renewsAt: opt(b.renews_at),
      paymentMethodLast4: opt(b.payment_method_last4),
    },
    staff: staff && staff.data.role
      ? { role: staff.data.role, title: opt(staff.data.title), assignedAt: staff.data.assigned_at }
      : undefined,
  };
}

/** Same provisioning the old Supabase sign-up trigger did: profile, stream settings, free billing. */
export async function provisionAccount(userId: string, email: string, displayName: string): Promise<void> {
  const profiles = await readTab('Profiles');
  const taken = new Set(profiles.map((r) => r.data.handle));
  const base = (email.split('@')[0] || 'user').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || 'user';
  let handle = base;
  while (taken.has(handle)) handle = `${base.slice(0, 18)}_${randomBytes(2).toString('hex')}`;
  const mount = `/live/${handle}.mp3`;
  const now = new Date().toISOString();
  await appendRow('Profiles', {
    id: userId, email, display_name: displayName || handle, handle, has_station: 'FALSE', station_name: '', created_at: now,
  });
  await appendRow('StreamSettings', {
    user_id: userId, mount, bitrate_kbps: '192', public_listen_url: `https://listen.freq.radio${mount}`,
    stream_key: `sk_${randomBytes(12).toString('hex')}`, icecast_host: 'ingest.freq.radio', icecast_port: '8000',
  });
  await appendRow('Billing', {
    user_id: userId, plan_id: 'free', plan_label: 'Free Listener', status: 'active', renews_at: '', payment_method_last4: '',
  });
}

export const newId = () => randomUUID();

export async function staffRank(userId: string): Promise<number> {
  const row = await findRow('StaffMembers', 'user_id', userId);
  return row ? STAFF_RANK[row.data.role] ?? 0 : 0;
}
