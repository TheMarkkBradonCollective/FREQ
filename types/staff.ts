/** Platform staff hierarchy (lowest → highest). */
export type StaffRole =
  | 'support'
  | 'moderator'
  | 'admin'
  | 'manager'
  | 'director'
  | 'founder';

export const STAFF_ROLES: StaffRole[] = [
  'support',
  'moderator',
  'admin',
  'manager',
  'director',
  'founder',
];

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  support: 'Support',
  moderator: 'Moderator',
  admin: 'Admin',
  manager: 'Manager',
  director: 'Director',
  founder: 'Founder',
};

export const STAFF_ROLE_RANK: Record<StaffRole, number> = {
  support: 1,
  moderator: 2,
  admin: 3,
  manager: 4,
  director: 5,
  founder: 6,
};

/** What each tier is expected to do on the platform. */
export const STAFF_ROLE_SUMMARY: Record<StaffRole, string> = {
  support: 'Help listeners and hosts with tickets, playback, and account access issues.',
  moderator: 'Keep chat and live shows safe — timeouts, message removal, and community guidelines.',
  admin: 'User lookups, billing disputes, and day-to-day platform operations.',
  manager: 'Run the support and moderation teams; escalate policy and partner issues.',
  director: 'Company-wide product, trust & safety, and staff leadership below founder.',
  founder: 'Full platform authority, staff roster, and long-term direction.',
};

export type StaffPermission =
  | 'staff.view_self'
  | 'staff.view_roster'
  | 'staff.assign_roles'
  | 'support.tickets'
  | 'mod.chat'
  | 'mod.users'
  | 'admin.users'
  | 'admin.billing'
  | 'hosting.review'
  | 'manager.teams'
  | 'director.policy'
  | 'founder.all';

const ROLE_PERMISSIONS: Record<StaffRole, StaffPermission[]> = {
  support: ['staff.view_self', 'support.tickets'],
  moderator: ['staff.view_self', 'support.tickets', 'mod.chat', 'mod.users'],
  admin: ['staff.view_self', 'staff.view_roster', 'support.tickets', 'mod.chat', 'mod.users', 'admin.users', 'admin.billing', 'hosting.review'],
  manager: [
    'staff.view_self',
    'staff.view_roster',
    'staff.assign_roles',
    'support.tickets',
    'mod.chat',
    'mod.users',
    'admin.users',
    'admin.billing',
    'hosting.review',
    'manager.teams',
  ],
  director: [
    'staff.view_self',
    'staff.view_roster',
    'staff.assign_roles',
    'support.tickets',
    'mod.chat',
    'mod.users',
    'admin.users',
    'admin.billing',
    'hosting.review',
    'manager.teams',
    'director.policy',
  ],
  founder: ['founder.all'],
};

export interface StaffMembership {
  role: StaffRole;
  title?: string;
  assignedAt: string;
}

export interface StaffRosterEntry extends StaffMembership {
  userId: string;
  displayName: string;
  handle: string;
  email: string;
}

export function staffHasPermission(role: StaffRole | null | undefined, permission: StaffPermission): boolean {
  if (!role) return false;
  if (role === 'founder') return true;
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function canAssignStaffRole(assigner: StaffRole | null | undefined, target: StaffRole): boolean {
  if (!assigner) return false;
  if (assigner === 'founder') return true;
  if (!staffHasPermission(assigner, 'staff.assign_roles')) return false;
  return STAFF_ROLE_RANK[assigner] > STAFF_ROLE_RANK[target];
}

export function assignableStaffRoles(assigner: StaffRole | null | undefined): StaffRole[] {
  if (!assigner) return [];
  if (assigner === 'founder') return STAFF_ROLES.filter((r) => r !== 'founder');
  if (!staffHasPermission(assigner, 'staff.assign_roles')) return [];
  const rank = STAFF_ROLE_RANK[assigner];
  return STAFF_ROLES.filter((r) => STAFF_ROLE_RANK[r] < rank);
}
