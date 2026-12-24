import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { DeskAudioEngine } from './deskAudio.ts';
import { apiBase, getSessionToken } from '../services/apiClient.ts';
import { listChannels, readSelectedChannelId, rememberSelectedChannel } from '../services/channelService.ts';
import type { StationChannel } from '../shared/liveBreakdown.ts';
import {
  broadcastSupport,
  channelRelayKey,
  initialLiveState,
  liveStatusText,
  relayStreamUrl,
  stationPageUrl,
  type DeskLiveState,
} from '../shared/deskLive.ts';
import { DeskGoLive, type AirTrack, type GoLiveResult } from './deskGoLive.ts';
import { markTeamLive } from '../services/teamService.ts';

export type UseDeskGoLive = {
  token: string | null;
  signedIn: boolean;
  authChecked: boolean;
  channels: StationChannel[];
  channelsLoading: boolean;
  channelError: string;
  selectedChannelId: string;
  selectedChannel: StationChannel | null;
  selectChannel: (id: string) => void;
  refreshChannels: () => Promise<void>;
  supportMessage: string;
  notice: string;
  state: DeskLiveState;
  statusText: string;
  isLive: boolean;
  goLive: () => Promise<GoLiveResult>;
  stop: () => Promise<void>;
  updateTrack: (line: string, artwork: string | null) => void;
  streamUrl: string;
  stationPage: string;
};

export function useDeskGoLive(options: {
  engineRef: MutableRefObject<DeskAudioEngine | null>;
  getAirTrack: () => { line: string; artwork: string | null };
}): UseDeskGoLive {
  const { engineRef, getAirTrack } = options;
  const getAirRef = useRef(getAirTrack);
  getAirRef.current = getAirTrack;

  const [token, setToken] = useState<string | null>(() => getSessionToken());
  const [authChecked, setAuthChecked] = useState(false);
  const [channels, setChannels] = useState<StationChannel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [channelError, setChannelError] = useState('');
  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [state, setState] = useState<DeskLiveState>(() => initialLiveState());
  const [driverText, setDriverText] = useState('');
  const controllerRef = useRef<DeskGoLive | null>(null);
  const selectedRef = useRef(selectedChannelId);
  selectedRef.current = selectedChannelId;
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const support = (() => {
    if (typeof window === 'undefined') return { ok: false, message: '' };
    return broadcastSupport({
      secureContext: Boolean(window.isSecureContext),
      audioContext: typeof AudioContext !== 'undefined',
      worker: typeof Worker !== 'undefined',
      fetch: typeof fetch !== 'undefined',
    });
  })();
  const supportMessage = support.message;
  const notice = !token ? 'Sign in to go live.' : '';

  const refreshChannels = useCallback(async () => {
    const current = getSessionToken();
    setToken(current);
    if (!current) {
      setChannels([]);
      setChannelError('');
      setChannelsLoading(false);
      setAuthChecked(true);
      return;
    }
    setChannelsLoading(true);
    try {
      const data = await listChannels();
      const next = Array.isArray(data.channels) ? data.channels : [];
      setChannels(next);
      setChannelError('');
      const stored = readSelectedChannelId();
      const pick =
        next.find((channel) => channel.id === selectedRef.current) ??
        next.find((channel) => channel.id === stored) ??
        next.find((channel) => channel.id === data.activeChannelId) ??
        next[0] ??
        null;
      if (pick) {
        setSelectedChannelId(pick.id);
        rememberSelectedChannel({ id: pick.id, name: pick.name });
      }
    } catch (error) {
      setChannelError(error instanceof Error && error.message ? error.message : 'Could not load your channels.');
    } finally {
      setChannelsLoading(false);
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    void refreshChannels();
  }, [refreshChannels]);

  const selectChannel = useCallback((id: string) => {
    setSelectedChannelId(id);
    const channel = channels.find((item) => item.id === id);
    if (channel) rememberSelectedChannel({ id: channel.id, name: channel.name });
  }, [channels]);

  const selectedChannel = channels.find((channel) => channel.id === selectedChannelId) ?? null;
  const selectedChannelRef = useRef(selectedChannel);
  selectedChannelRef.current = selectedChannel;

  const goLive = useCallback(async (): Promise<GoLiveResult> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, error: 'You are offline. Go Live waits for the network.' };
    }
    if (!support.ok) return { ok: false, error: support.message };
    const currentToken = getSessionToken();
    const channel = selectedChannelRef.current;
    const engine = engineRef.current;
    if (!currentToken) return { ok: false, error: 'Sign in to FREQ first.' };
    if (!channel) return { ok: false, error: 'Pick one of your channels first.' };
    if (!engine) return { ok: false, error: 'The desk audio is not ready yet. Load a track and try again.' };
    if (controllerRef.current) return { ok: false, error: 'The show is already on air.' };
    const controller = new DeskGoLive({
      base: apiBase(),
      token: currentToken,
      channel,
      engine,
      onState: (next) => setState(next),
    });
    controllerRef.current = controller;
    const air = getAirRef.current();
    const track: AirTrack = { line: air.line, artwork: air.artwork };
    const result = await controller.start(track);
    if (!result.ok) controllerRef.current = null;
    if (result.ok) {
      void markTeamLive(channel.id, true).catch(() => undefined);
    }
    return result;
  }, [engineRef, support.message, support.ok]);

  const stop = useCallback(async () => {
    const controller = controllerRef.current;
    const channelId = selectedRef.current;
    controllerRef.current = null;
    if (controller) {
      await controller.stop();
      if (channelId) void markTeamLive(channelId, false).catch(() => undefined);
    }
  }, []);

  const updateTrack = useCallback((line: string, artwork: string | null) => {
    controllerRef.current?.updateTrack(line, artwork);
  }, []);

  // Stop the show cleanly when the page is closed or refreshed.
  useEffect(() => {
    const onPageHide = () => {
      const controller = controllerRef.current;
      if (!controller) return;
      void controller.stop();
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      const controller = controllerRef.current;
      controllerRef.current = null;
      if (controller) void controller.stop();
    };
  }, []);

  // Driver label from /api/station-driver for the selected channel.
  useEffect(() => {
    if (!token || !selectedChannelId) {
      setDriverText('');
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`${apiBase()}/api/station-driver?stationId=${encodeURIComponent(selectedChannelId)}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as { driver?: { name?: string; role?: string } | null; studioOnline?: boolean };
        if (cancelled) return;
        if (data.driver?.name) {
          setDriverText(`Driving: ${data.driver.name}${data.driver.role && data.driver.role !== 'owner' ? ` (${data.driver.role})` : ''}`);
        } else {
          setDriverText(data.studioOnline ? 'Desk bridge online' : '');
        }
      } catch {
        /* best effort */
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 6000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [token, selectedChannelId]);

  const base = typeof window !== 'undefined' ? apiBase() : '';
  const streamUrl = base && selectedChannel ? relayStreamUrl(base, channelRelayKey(selectedChannel)) : '';
  const statusBase = liveStatusText(state);
  const statusText = driverText && state.phase === 'live' ? `${statusBase} · ${driverText}` : statusBase;

  return {
    token,
    signedIn: Boolean(token),
    authChecked,
    channels,
    channelsLoading,
    channelError,
    selectedChannelId,
    selectedChannel,
    selectChannel,
    refreshChannels,
    supportMessage,
    notice,
    state,
    statusText,
    isLive: state.phase === 'live',
    goLive,
    stop,
    updateTrack,
    streamUrl,
    stationPage: selectedChannelId && base ? stationPageUrl(base, selectedChannelId) : '',
  };
}
