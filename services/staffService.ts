import type { StaffRole, StaffRosterEntry } from '../types/staff';
import { STAFF_ROLE_RANK } from '../types/staff';
import { api, getSessionToken, isBackendConfigured } from './apiClient';

export async function loadStaffRoster(): Promise<StaffRosterEntry[]> {
  if (!isBackendConfigured() || !getSessionToken()) return [];
  const { roster } = await api<{ roster: StaffRosterEntry[] }>('/staff');
  return (roster ?? []).sort((a, b) => STAFF_ROLE_RANK[b.role] - STAFF_ROLE_RANK[a.role]);
}

export async function assignStaffRole(input: {
  userId: string;
  role: StaffRole;
  title?: string;
  notes?: string;
}): Promise<void> {
  await api('/staff', { method: 'POST', body: input });
}

export async function revokeStaffRole(userId: string): Promise<void> {
  await api(`/staff?userId=${encodeURIComponent(userId)}`, { method: 'DELETE' });
}

/** Resolve a profile id from handle (admin roster tools). */
export async function findProfileIdByHandle(handle: string): Promise<string | null> {
  const { userId } = await api<{ userId: string | null }>(`/staff?handle=${encodeURIComponent(handle)}`);
  return userId ?? null;
}
