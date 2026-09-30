import type { StaffRole, StaffRosterEntry } from '../types/staff';
import { STAFF_ROLE_RANK } from '../types/staff';
import { getSupabase, isSupabaseConfigured } from './supabaseClient';

interface StaffRow {
  user_id: string;
  role: StaffRole;
  title: string | null;
  assigned_at: string;
  profiles: {
    display_name: string;
    handle: string;
    email: string;
  } | null;
}

function mapRow(row: StaffRow): StaffRosterEntry {
  const profile = row.profiles;
  return {
    userId: row.user_id,
    role: row.role,
    title: row.title ?? undefined,
    assignedAt: row.assigned_at,
    displayName: profile?.display_name ?? 'Unknown',
    handle: profile?.handle ?? 'unknown',
    email: profile?.email ?? '',
  };
}

export async function loadStaffRoster(): Promise<StaffRosterEntry[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from('staff_members')
    .select('user_id, role, title, assigned_at, profiles(display_name, handle, email)')
    .order('role', { ascending: false });

  if (error) throw error;
  const rows = (data as StaffRow[] | null)?.map(mapRow) ?? [];
  return rows.sort((a, b) => STAFF_ROLE_RANK[b.role] - STAFF_ROLE_RANK[a.role]);
}

export async function assignStaffRole(input: {
  userId: string;
  role: StaffRole;
  title?: string;
  notes?: string;
}): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('staff_assign_role', {
    p_target: input.userId,
    p_role: input.role,
    p_title: input.title ?? null,
    p_notes: input.notes ?? null,
  });
  if (error) throw error;
}

export async function revokeStaffRole(userId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase.rpc('staff_revoke_role', { p_target: userId });
  if (error) throw error;
}

/** Resolve a profile id from handle (admin roster tools). */
export async function findProfileIdByHandle(handle: string): Promise<string | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase.rpc('staff_find_profile_id', { p_handle: handle });
  if (error) throw error;
  return (data as string | null) ?? null;
}
