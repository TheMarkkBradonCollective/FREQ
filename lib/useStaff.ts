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
      return 'bg-tw-purple/20 text-freq-neon border-freq-neon';
    case 'director':
      return 'bg-tw-purple/20 text-freq-neon border-freq-neon';
    case 'manager':
      return 'bg-tw-purple/20 text-freq-neon border-freq-neon';
    case 'admin':
      return 'bg-tw-purple/25 text-tw-purple-l border-tw-purple/40';
    case 'moderator':
      return 'bg-tw-purple/20 text-freq-neon border-freq-neon';
    case 'support':
    default:
      return 'bg-tw-card text-white border-tw-border';
  }
}
