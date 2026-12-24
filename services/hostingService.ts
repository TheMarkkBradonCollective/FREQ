import type { HostingStatus } from '../shared/hosting';
import { api, getSessionToken, isBackendConfigured } from './apiClient';

export interface HostingStateResponse {
  ok?: boolean;
  status: HostingStatus;
  approved: boolean;
  canRequest: boolean;
  label: string;
  request: {
    status: HostingStatus;
    requestedAt: string | null;
    reviewedAt: string | null;
  } | null;
}

export interface HostingQueueEntry {
  id: string;
  userId: string;
  status: HostingStatus;
  requestedAt: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  note: string | null;
  displayName: string;
  handle: string;
  email: string;
}

export async function loadHostingStatus(): Promise<HostingStateResponse> {
  if (!isBackendConfigured() || !getSessionToken()) {
    return {
      status: 'not_requested',
      approved: false,
      canRequest: true,
      label: 'Not requested',
      request: null,
    };
  }
  return api<HostingStateResponse>('/hosting');
}

export async function requestHosting(): Promise<HostingStateResponse> {
  return api<HostingStateResponse>('/hosting/request', { method: 'POST', body: {} });
}

export async function loadHostingRequests(): Promise<HostingQueueEntry[]> {
  if (!isBackendConfigured() || !getSessionToken()) return [];
  const { requests } = await api<{ requests: HostingQueueEntry[] }>('/staff/hosting-requests');
  return requests ?? [];
}

export async function reviewHostingRequest(input: {
  requestId?: string;
  userId?: string;
  decision: 'approved' | 'declined';
  note?: string;
}): Promise<void> {
  await api('/staff/hosting-requests/review', { method: 'POST', body: input });
}
