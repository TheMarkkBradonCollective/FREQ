/**
 * Hosting approval: one account, one profile. Anyone can listen; staff approve
 * a person once before they can host or create a station. Pure functions only,
 * shared by the API, the website and Node tests.
 */
import { staffHasPermission, STAFF_ROLES, type StaffRole } from '../types/staff.ts';

export type HostingStatus = 'not_requested' | 'pending' | 'approved' | 'declined';
export type HostingDecision = 'approved' | 'declined';

/** Accounts that are approved automatically without a staff review. */
export const OWNER_EMAILS = ['markkisstickz96@gmail.com'] as const;

/** Direct download for the latest release Setup exe. */
export const HOSTING_WINDOWS_URL =
  'https://github.com/TheMarkkBradonCollective/FREQ/releases/download/v1.4.18/FREQ-Studio-1.4.18-Setup.exe';
export const HOSTING_CHROMEBOOK_URL = './desk';

export const HOSTING_COPY = {
  explain: 'Hosting runs in the FREQ Studio apps on a laptop. Ask once and our staff will review it.',
  requestButton: 'Request to host',
  sentButton: 'Request sent. We will review it.',
  windowsButton: 'Download FREQ Studio for Windows',
  chromebookButton: 'Get FREQ Studio for Chromebook',
  appLine: 'Go on air from the app, never from here.',
  declinedLine: 'Your hosting request was declined. You can keep listening and using FREQ.',
  statusLabels: {
    not_requested: 'Not requested',
    pending: 'Waiting',
    approved: 'Approved',
    declined: 'Declined',
  } as Record<HostingStatus, string>,
} as const;

export function normalizeHostingEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase();
}

export function isOwnerEmail(email: unknown): boolean {
  const clean = normalizeHostingEmail(email);
  return clean.length > 0 && (OWNER_EMAILS as readonly string[]).includes(clean);
}

export function hostingStatusFromRequest(request: { status?: unknown } | null | undefined): HostingStatus {
  const status = String(request?.status ?? '').trim().toLowerCase();
  if (status === 'pending' || status === 'approved' || status === 'declined') return status;
  return 'not_requested';
}

export function hostingStatusLabel(status: unknown): string {
  const normalized = String(status ?? '').trim().toLowerCase();
  if (normalized === 'pending' || normalized === 'approved' || normalized === 'declined') {
    return HOSTING_COPY.statusLabels[normalized];
  }
  return HOSTING_COPY.statusLabels.not_requested;
}

/**
 * The owner account (founder staff), markkisstickz96@gmail.com and every
 * existing station owner are approved automatically. A channel team role or
 * co-host role is never part of this check.
 */
export function isAutoApprovedHost(input: {
  email?: unknown;
  staffRole?: unknown;
  hasStation?: unknown;
  hasOwnedStation?: unknown;
}): boolean {
  if (isOwnerEmail(input.email)) return true;
  if (String(input.staffRole ?? '').trim().toLowerCase() === 'founder') return true;
  if (input.hasStation === true || input.hasOwnedStation === true) return true;
  return false;
}

/** A person can ask only once, and only while they have not asked yet. */
export function canRequestHosting(status: unknown): boolean {
  return hostingStatusFromRequest({ status: status === 'not_requested' ? undefined : status }) === 'not_requested';
}

export function requestHostingStatus(
  current: HostingStatus,
): { ok: true; status: 'pending' } | { ok: false; code: 'already_requested' | 'already_approved' | 'bad_status'; error: string } {
  if (current === 'approved') {
    return { ok: false, code: 'already_approved', error: 'This account is already approved to host.' };
  }
  if (current === 'pending' || current === 'declined') {
    return { ok: false, code: 'already_requested', error: 'You already asked to host. We will review it.' };
  }
  if (current !== 'not_requested') {
    return { ok: false, code: 'bad_status', error: 'Hosting status is not ready yet. Try again in a moment.' };
  }
  return { ok: true, status: 'pending' };
}

export function normalizeHostingDecision(value: unknown): HostingDecision | null {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'approved' || text === 'approve') return 'approved';
  if (text === 'declined' || text === 'decline') return 'declined';
  return null;
}

/** Staff decisions only move a waiting request to approved or declined once. */
export function reviewHostingRequestStatus(
  current: unknown,
  decision: unknown,
): { ok: true; status: HostingDecision } | { ok: false; code: 'bad_decision' | 'not_pending'; error: string } {
  const next = normalizeHostingDecision(decision);
  if (!next) return { ok: false, code: 'bad_decision', error: 'Pick Approve or Decline.' };
  if (String(current ?? '').trim().toLowerCase() !== 'pending') {
    return { ok: false, code: 'not_pending', error: 'This hosting request has already been reviewed.' };
  }
  return { ok: true, status: next };
}

export function canCreateStation(approved: boolean): boolean {
  return approved === true;
}

/** Staff permission for the hosting review queue. */
export function staffCanReviewHosting(role: unknown): boolean {
  const text = String(role ?? '').trim().toLowerCase();
  if (!(STAFF_ROLES as readonly string[]).includes(text)) return false;
  return staffHasPermission(text as StaffRole, 'hosting.review');
}

/**
 * A channel team role (DJ, Producer, Moderator) never grants hosting, a station
 * or a channel of their own. The owner flag is the only team role tied to an
 * existing approved host, and it still does not create a new host approval.
 */
export function teamRoleGrantsHosting(_role: unknown): false {
  return false;
}
