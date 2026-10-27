import { PLAN_LABELS, readAccount } from './_lib/accounts.js';
import { body, route, sessionUserId } from './_lib/http.js';
import { findRow, HttpError, updateRow } from './_lib/sheets.js';

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

/**
 * GET   /api/account                -> current user
 * PATCH /api/account { profile?, stream?, billing? } -> updated user
 */
export default route(async (req, res) => {
  const userId = sessionUserId(req);
  if (req.method === 'GET') {
    res.status(200).json({ user: await readAccount(userId) });
    return;
  }
  if (req.method !== 'PATCH') throw new HttpError(405, 'GET or PATCH');
  const input = body<{
    profile?: { displayName?: string; email?: string; hasStation?: boolean; stationName?: string };
    stream?: Record<string, unknown>;
    billing?: Record<string, unknown>;
  }>(req);

  if (input.profile) {
    const p = input.profile;
    const patch: Record<string, string> = {};
    if (p.displayName !== undefined) patch.display_name = str(p.displayName);
    if (p.hasStation !== undefined) patch.has_station = p.hasStation ? 'TRUE' : 'FALSE';
    if (p.stationName !== undefined) patch.station_name = str(p.stationName);
    if (p.email !== undefined) {
      const email = str(p.email).trim().toLowerCase();
      const clash = await findRow('Users', 'email', email);
      if (clash && clash.data.id !== userId) throw new HttpError(409, 'That email is already in use.');
      const user = await findRow('Users', 'id', userId);
      if (user) await updateRow('Users', user, { email });
      patch.email = email;
    }
    const row = await findRow('Profiles', 'id', userId);
    if (!row) throw new HttpError(404, 'Profile missing');
    if (Object.keys(patch).length) await updateRow('Profiles', row, patch);
  }

  if (input.stream) {
    const s = input.stream;
    const map: Record<string, string> = {
      mount: 'mount', bitrateKbps: 'bitrate_kbps', publicListenUrl: 'public_listen_url',
      streamKey: 'stream_key', icecastHost: 'icecast_host', icecastPort: 'icecast_port',
    };
    const patch: Record<string, string> = {};
    for (const [k, col] of Object.entries(map)) if (k in s) patch[col] = str(s[k]);
    const row = await findRow('StreamSettings', 'user_id', userId);
    if (!row) throw new HttpError(404, 'Stream settings missing');
    if (Object.keys(patch).length) await updateRow('StreamSettings', row, patch);
  }

  if (input.billing) {
    const b = input.billing;
    const patch: Record<string, string> = {};
    if (b.planId !== undefined) {
      const plan = str(b.planId);
      if (!(plan in PLAN_LABELS)) throw new HttpError(400, 'Unknown plan');
      patch.plan_id = plan;
      patch.plan_label = b.planLabel !== undefined ? str(b.planLabel) : PLAN_LABELS[plan];
    } else if (b.planLabel !== undefined) patch.plan_label = str(b.planLabel);
    if (b.status !== undefined) patch.status = str(b.status);
    if ('renewsAt' in b) patch.renews_at = str(b.renewsAt);
    if ('paymentMethodLast4' in b) patch.payment_method_last4 = str(b.paymentMethodLast4);
    const row = await findRow('Billing', 'user_id', userId);
    if (!row) throw new HttpError(404, 'Billing row missing');
    if (Object.keys(patch).length) await updateRow('Billing', row, patch);
  }

  res.status(200).json({ user: await readAccount(userId) });
});
