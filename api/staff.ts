import { STAFF_RANK, staffRank } from './_lib/accounts.js';
import { body, route, sessionUserId } from './_lib/http.js';
import { appendRow, findRow, HttpError, readTab, updateRow, clearRow } from './_lib/sheets.js';

const MANAGER = STAFF_RANK.manager;
const FOUNDER = STAFF_RANK.founder;

/**
 * GET    /api/staff                 -> { roster } (staff only)
 * GET    /api/staff?handle=name     -> { userId } (manager+)
 * POST   /api/staff { userId, role, title?, notes? }  assign (manager+, below own rank; founder can't assign founder)
 * DELETE /api/staff?userId=...      revoke (manager+, below own rank)
 * Same rules the old Supabase RPCs enforced. Founder is set by editing the StaffMembers tab directly.
 */
export default route(async (req, res) => {
  const actor = sessionUserId(req);
  const actorRank = await staffRank(actor);
  const q = (k: string) => { const v = req.query[k]; return Array.isArray(v) ? v[0] : v; };

  if (req.method === 'GET' && q('handle') !== undefined) {
    if (actorRank < MANAGER) throw new HttpError(403, 'Insufficient staff rank to look up users');
    const handle = (q('handle') || '').trim().replace(/^@+|@+$/g, '').toLowerCase();
    const row = handle ? await findRow('Profiles', 'handle', handle) : null;
    res.status(200).json({ userId: row?.data.id ?? null });
    return;
  }

  if (req.method === 'GET') {
    if (actorRank < 1) throw new HttpError(403, 'Staff only');
    const [staff, profiles] = await Promise.all([readTab('StaffMembers'), readTab('Profiles')]);
    const byId = new Map(profiles.map((p) => [p.data.id, p.data]));
    const roster = staff.map(({ data }) => {
      const p = byId.get(data.user_id);
      return {
        userId: data.user_id, role: data.role, title: data.title || undefined, assignedAt: data.assigned_at,
        displayName: p?.display_name ?? 'Unknown', handle: p?.handle ?? 'unknown', email: p?.email ?? '',
      };
    });
    res.status(200).json({ roster });
    return;
  }

  if (req.method === 'POST') {
    const input = body<{ userId?: string; role?: string; title?: string; notes?: string }>(req);
    const role = input.role ?? '';
    const targetRank = STAFF_RANK[role];
    if (!targetRank || !input.userId) throw new HttpError(400, 'userId and a valid role are required');
    if (actorRank === FOUNDER) {
      if (role === 'founder') throw new HttpError(403, 'Assign founder in the Sheet only');
    } else {
      if (actorRank < MANAGER) throw new HttpError(403, 'Insufficient staff rank to assign roles');
      if (targetRank >= actorRank) throw new HttpError(403, 'Cannot assign a role equal to or above your own');
    }
    if (!(await findRow('Profiles', 'id', input.userId))) throw new HttpError(404, 'Target user has no profile');
    const existing = await findRow('StaffMembers', 'user_id', input.userId);
    const patch = { role, assigned_by: actor, assigned_at: new Date().toISOString() } as Record<string, string>;
    if (input.title) patch.title = input.title;
    if (input.notes) patch.notes = input.notes;
    if (existing) await updateRow('StaffMembers', existing, patch);
    else await appendRow('StaffMembers', { user_id: input.userId, title: '', notes: '', ...patch });
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method === 'DELETE') {
    const target = q('userId') || '';
    const existing = await findRow('StaffMembers', 'user_id', target);
    if (!existing) { res.status(200).json({ ok: true }); return; }
    if (actorRank !== FOUNDER) {
      if (actorRank < MANAGER) throw new HttpError(403, 'Insufficient staff rank to revoke roles');
      if ((STAFF_RANK[existing.data.role] ?? 0) >= actorRank) throw new HttpError(403, 'Cannot revoke a role equal to or above your own');
    }
    await clearRow('StaffMembers', existing);
    res.status(200).json({ ok: true });
    return;
  }

  throw new HttpError(405, 'Method not allowed');
});
