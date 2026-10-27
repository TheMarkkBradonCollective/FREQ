import { newId } from './_lib/accounts.js';
import { body, route, sessionUserId } from './_lib/http.js';
import { appendRow, findRow, HttpError, readTab, updateRow } from './_lib/sheets.js';

/**
 * GET  /api/stations          -> { stations } currently live (public)
 * POST /api/stations { name, host, genre?, description?, isLive?, listeners?, currentTrack?, listenUrl? }
 *      upserts the signed-in user's own station (one per owner)
 */
export default route(async (req, res) => {
  if (req.method === 'GET') {
    const rows = await readTab('Stations');
    const stations = rows
      .map((r) => r.data)
      .filter((d) => d.is_live === 'TRUE' || d.is_live === 'true')
      .map((d) => ({
        id: d.id, owner_id: d.owner_id, name: d.name, host_name: d.host_name, genre: d.genre,
        description: d.description, is_live: true, listeners: Number(d.listeners) || 0,
        current_track: d.current_track || null, listen_url: d.listen_url || null,
      }))
      .sort((a, b) => b.listeners - a.listeners);
    res.setHeader('Cache-Control', 's-maxage=5, stale-while-revalidate=10');
    res.status(200).json({ stations });
    return;
  }
  if (req.method !== 'POST') throw new HttpError(405, 'GET or POST');
  const ownerId = sessionUserId(req);
  const input = body<Record<string, unknown>>(req);
  const s = (k: string) => (input[k] === undefined || input[k] === null ? undefined : String(input[k]).trim());
  const patch: Record<string, string> = { owner_id: ownerId, updated_at: new Date().toISOString() };
  if (s('name') !== undefined) patch.name = s('name') || 'Station';
  if (s('host') !== undefined) patch.host_name = s('host')!;
  if (s('genre') !== undefined) patch.genre = s('genre')!;
  if (s('description') !== undefined) patch.description = s('description')!;
  if (input.isLive !== undefined) patch.is_live = input.isLive ? 'TRUE' : 'FALSE';
  if (input.listeners !== undefined) patch.listeners = String(Number(input.listeners) || 0);
  if ('currentTrack' in input) patch.current_track = s('currentTrack') ?? '';
  if ('listenUrl' in input) patch.listen_url = s('listenUrl') ?? '';
  const existing = await findRow('Stations', 'owner_id', ownerId);
  if (existing) await updateRow('Stations', existing, patch);
  else await appendRow('Stations', { id: newId(), name: 'Station', is_live: 'FALSE', listeners: '0', ...patch });
  res.status(200).json({ ok: true });
});
