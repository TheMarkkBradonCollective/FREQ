import type { ChannelList, StationChannel } from '../shared/liveBreakdown';
import { dedupeChannels } from '../shared/stationList';
import { api, isBackendConfigured, getSessionToken } from './apiClient';

const SELECTED_KEY = 'freq.channel.selected';
const SELECTED_NAME_KEY = 'freq.channel.selectedName';

export type ChannelResult = ChannelList & { channel?: StationChannel | null };

function cleanChannels(list: ChannelList): ChannelList {
  return { ...list, channels: dedupeChannels(list.channels ?? []) };
}

export function rememberSelectedChannel(channel: { id: string; name: string } | null): void {
  try {
    if (!channel) {
      localStorage.removeItem(SELECTED_KEY);
      localStorage.removeItem(SELECTED_NAME_KEY);
      return;
    }
    localStorage.setItem(SELECTED_KEY, channel.id);
    localStorage.setItem(SELECTED_NAME_KEY, channel.name);
  } catch {
    /* storage unavailable */
  }
}

export function readSelectedChannelId(): string | null {
  try { return localStorage.getItem(SELECTED_KEY); } catch { return null; }
}

export function readSelectedChannelName(): string {
  try { return localStorage.getItem(SELECTED_NAME_KEY) || ''; } catch { return ''; }
}

export async function listChannels(): Promise<ChannelList> {
  if (!isBackendConfigured() || !getSessionToken()) return { channels: [], activeChannelId: null, maxChannels: 3 };
  return cleanChannels(await api<ChannelList>('/channels'));
}

export async function createChannel(input: { name: string; genre?: string; description?: string; host?: string }): Promise<ChannelResult> {
  const name = input.name.trim();
  if (!name) throw new Error('Give your channel a name.');
  return cleanChannels(await api<ChannelResult>('/channels', {
    method: 'POST',
    body: { name, genre: input.genre?.trim() ?? '', description: input.description?.trim() ?? '', host: input.host?.trim() ?? '' },
  }));
}

export async function renameChannel(id: string, input: { name?: string; genre?: string; description?: string }): Promise<ChannelResult> {
  return cleanChannels(await api<ChannelResult>(`/channels/${encodeURIComponent(id)}`, { method: 'PATCH', body: input }));
}

export async function selectChannel(id: string): Promise<ChannelResult> {
  return cleanChannels(await api<ChannelResult>(`/channels/${encodeURIComponent(id)}/select`, { method: 'POST' }));
}

export async function deleteChannel(id: string): Promise<ChannelResult> {
  return cleanChannels(await api<ChannelResult>(`/channels/${encodeURIComponent(id)}`, { method: 'DELETE' }));
}
