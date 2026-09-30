import { useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  assignableStaffRoles,
  staffHasPermission,
  type StaffPermission,
  type StaffRole,
} from '../types/staff';

export function useStaff() {
  const { user } = useAuth();
  const role = user?.staff?.role ?? null;

  return useMemo(
    () => ({
      role,
      isStaff: Boolean(role),
      hasPermission: (permission: StaffPermission) => staffHasPermission(role, permission),
      assignableRoles: assignableStaffRoles(role),
      label: role ? user?.staff?.title ?? undefined : undefined,
    }),
    [role, user?.staff?.title],
  );
}

export function staffBadgeClass(role: StaffRole): string {
  switch (role) {
    case 'founder':
      return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    case 'director':
      return 'bg-violet-500/20 text-violet-300 border-violet-500/40';
    case 'manager':
      return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    case 'admin':
      return 'bg-tw-purple/25 text-tw-purple-l border-tw-purple/40';
    case 'moderator':
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    case 'support':
    default:
      return 'bg-zinc-500/20 text-zinc-300 border-zinc-600/40';
  }
}
