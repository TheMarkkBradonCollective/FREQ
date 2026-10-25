import type { Station } from '../types';
import { stationAvatar } from '../lib/stationArt';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';
import { isBundledListener } from '../lib/clientMode';
import { demoStations } from '../lib/demoStations';

interface StationRow {
  id: string;
  owner_id: string;
  name: string;
  host_name: string;
  genre: string;
  description: string;
  is_live: boolean;
  listeners: number;
  current_track: string | null;
  listen_url: string | null;
}

function mapStation(row: StationRow): Station {
  return {
    id: row.id,
    name: row.name,
    host: row.host_name,
    listeners: row.listeners,
    genre: row.genre,
    isLive: row.is_live,
    avatarUrl: stationAvatar(row.name),
    description: row.description,
    currentTrack: row.current_track ?? undefined,
    listenUrl: row.listen_url ?? undefined,
    phase: row.is_live ? 'on-air' : undefined,
    premiumStream: Boolean(row.listen_url),
  };
}

/** Stations currently on air. Empty when Supabase is not configured or the table is missing. */
export async function listLiveStations(): Promise<Station[]> {
  // Standalone listener (no Supabase): show bundled offline demo stations instead of an empty list.
  if (!isSupabaseConfigured()) return isBundledListener() ? demoStations() : [];
  const { data, error } = await getSupabase()
    .from('stations')
    .select('id, owner_id, name, host_name, genre, description, is_live, listeners, current_track, listen_url')
    .eq('is_live', true)
    .order('listeners', { ascending: false });
  if (error || !data) return [];
  return (data as StationRow[]).map(mapStation);
}

/** Create or update the signed-in user's station row. */
export async function publishOwnedStation(input: {
  name: string;
  host: string;
  genre?: string;
  description?: string;
  isLive?: boolean;
  listeners?: number;
  currentTrack?: string;
  listenUrl?: string;
}): Promise<void> {
  if (!isSupabaseConfigured()) return;
  const supabase = getSupabase();
  const { data, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !data.session?.user) return;
  const { error } = await supabase.from('stations').upsert(
    {
      owner_id: data.session.user.id,
      name: input.name.trim() || 'Station',
      host_name: input.host.trim(),
      genre: input.genre?.trim() ?? '',
      description: input.description?.trim() ?? '',
      is_live: Boolean(input.isLive),
      listeners: input.listeners ?? 0,
      current_track: input.currentTrack ?? null,
      listen_url: input.listenUrl ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'owner_id' },
  );
  if (error) throw error;
}
