import { emptyLiveShow, type LiveShow, type PublicCaller, type PublicLiveShow } from '../../../shared/liveShow';

export const liveShow: LiveShow = emptyLiveShow();

function id(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function tickLiveShow(now = Date.now()) {
  liveShow.callers = liveShow.callers.filter((caller) => {
    if (caller.status === 'queued' && now - caller.joinedAt > liveShow.queueMaxSec * 1000) {
      caller.status = 'timeout';
      caller.statusAt = now;
      liveShow.cooldowns[caller.id] = now + liveShow.cooldownSec * 1000;
      return true;
    }
    if ((caller.status === 'denied' || caller.status === 'hungup' || caller.status === 'timeout') && now - caller.statusAt > liveShow.cooldownSec * 1000) {
      return false;
    }
    return true;
  });
  for (const [clientId, until] of Object.entries(liveShow.cooldowns)) {
    if (until <= now) delete liveShow.cooldowns[clientId];
  }
}

setInterval(() => tickLiveShow(), 1000);

function toPublicCaller(caller: LiveShow['callers'][number], now: number): PublicCaller {
  return {
    id: caller.id,
    name: caller.name,
    status: caller.status,
    waitingSec: Math.max(0, Math.floor((now - caller.joinedAt) / 1000)),
  };
}

export function publicLiveShow(clientId?: string): PublicLiveShow {
  const now = Date.now();
  tickLiveShow(now);
  const counts: Record<string, number> = {};
  for (const vote of Object.values(liveShow.poll?.votes ?? {})) {
    counts[vote] = (counts[vote] ?? 0) + 1;
  }
  const mine = clientId ? liveShow.callers.find((caller) => caller.id === clientId) ?? null : null;
  const cooldownUntil = clientId ? liveShow.cooldowns[clientId] : undefined;
  return {
    linesOpen: liveShow.linesOpen,
    cooldownSec: liveShow.cooldownSec,
    queueMaxSec: liveShow.queueMaxSec,
    callers: liveShow.callers
      .filter((caller) => caller.status === 'queued' || caller.status === 'live')
      .map((caller) => toPublicCaller(caller, now)),
    you: clientId
      ? {
          caller: mine ? toPublicCaller(mine, now) : null,
          cooldownSecLeft: cooldownUntil ? Math.max(0, Math.ceil((cooldownUntil - now) / 1000)) : 0,
          vote: (clientId ? liveShow.poll?.votes[clientId] : undefined) ?? null,
        }
      : null,
    poll: liveShow.poll
      ? {
          id: liveShow.poll.id,
          question: liveShow.poll.question,
          options: liveShow.poll.options.map((option) => ({
            ...option,
            votes: counts[option.id] ?? 0,
          })),
          phase: liveShow.poll.phase,
          allowChange: liveShow.poll.allowChange,
        }
      : null,
    showLibrary: liveShow.showLibrary,
    requestsOpen: liveShow.requestsOpen,
    display: liveShow.display,
    showSetList: liveShow.showSetList,
    showVoice: liveShow.showVoice,
    showPoll: liveShow.showPoll,
    library: liveShow.showLibrary ? liveShow.library : [],
    channels: liveShow.channels,
    playlist: liveShow.playlist,
    requests: liveShow.requests,
  };
}

type Action = Record<string, unknown> & { type: string };

export function applyLiveAction(action: Action, fromHost: boolean): { ok: boolean; error?: string } {
  tickLiveShow();
  const hostOnly = new Set([
    'setLinesOpen',
    'setTimings',
    'answer',
    'decline',
    'hangup',
    'startPoll',
    'pausePoll',
    'stopPoll',
    'bringBackPoll',
    'setVisibility',
    'syncShow',
    'dismissRequest',
  ]);
  if (hostOnly.has(action.type) && !fromHost) return { ok: false, error: 'Host only' };

  switch (action.type) {
    case 'setLinesOpen':
      liveShow.linesOpen = Boolean(action.open);
      return { ok: true };
    case 'setTimings':
      liveShow.cooldownSec = Math.max(10, Number(action.cooldownSec) || 60);
      liveShow.queueMaxSec = Math.max(30, Number(action.queueMaxSec) || 180);
      return { ok: true };
    case 'answer': {
      const caller = liveShow.callers.find((item) => item.id === action.id);
      if (!caller) return { ok: false, error: 'No caller' };
      for (const other of liveShow.callers) {
        if (other.status === 'live') {
          other.status = 'hungup';
          other.statusAt = Date.now();
          liveShow.cooldowns[other.id] = Date.now() + liveShow.cooldownSec * 1000;
        }
      }
      caller.status = 'live';
      caller.statusAt = Date.now();
      return { ok: true };
    }
    case 'decline':
    case 'hangup': {
      const caller = liveShow.callers.find((item) => item.id === action.id);
      if (!caller) return { ok: false, error: 'No caller' };
      caller.status = action.type === 'decline' ? 'denied' : 'hungup';
      caller.statusAt = Date.now();
      liveShow.cooldowns[caller.id] = Date.now() + liveShow.cooldownSec * 1000;
      return { ok: true };
    }
    case 'joinLine': {
      const clientId = String(action.clientId || '');
      const name = String(action.name || 'Listener').slice(0, 32);
      if (!clientId) return { ok: false, error: 'Missing caller' };
      if (!liveShow.linesOpen) return { ok: false, error: 'Lines are closed' };
      const until = liveShow.cooldowns[clientId];
      if (until && until > Date.now()) return { ok: false, error: 'You are on cooldown' };
      if (liveShow.callers.some((caller) => caller.id === clientId && (caller.status === 'queued' || caller.status === 'live'))) {
        return { ok: true };
      }
      liveShow.callers = liveShow.callers.filter((caller) => caller.id !== clientId);
      liveShow.callers.push({
        id: clientId,
        name,
        status: 'queued',
        joinedAt: Date.now(),
        statusAt: Date.now(),
      });
      return { ok: true };
    }
    case 'cancelLine': {
      const clientId = String(action.clientId || '');
      const caller = liveShow.callers.find((item) => item.id === clientId && item.status === 'queued');
      if (!caller) return { ok: false, error: 'You are not in line' };
      liveShow.callers = liveShow.callers.filter((item) => item !== caller);
      liveShow.cooldowns[clientId] = Date.now() + liveShow.cooldownSec * 1000;
      return { ok: true };
    }
    case 'startPoll': {
      const options = (Array.isArray(action.options) ? action.options : [])
        .map((label) => String(label).trim())
        .filter(Boolean)
        .slice(0, 6);
      if (!action.question || options.length < 2) return { ok: false, error: 'Need a question and two choices' };
      liveShow.poll = {
        id: id('poll'),
        question: String(action.question).slice(0, 140),
        options: options.map((label) => ({ id: id('opt'), label })),
        phase: 'running',
        allowChange: true,
        votes: {},
      };
      return { ok: true };
    }
    case 'pausePoll':
      if (liveShow.poll) liveShow.poll.phase = 'paused';
      return { ok: true };
    case 'stopPoll':
      if (liveShow.poll) liveShow.poll.phase = 'stopped';
      return { ok: true };
    case 'bringBackPoll':
      if (!liveShow.poll) return { ok: false, error: 'No poll' };
      liveShow.poll.phase = 'running';
      liveShow.poll.allowChange = Boolean(action.allowChange);
      return { ok: true };
    case 'vote': {
      if (!liveShow.poll || liveShow.poll.phase !== 'running') return { ok: false, error: 'Poll is not open' };
      const clientId = String(action.clientId || '');
      const optionId = String(action.optionId || '');
      if (!liveShow.poll.options.some((option) => option.id === optionId)) return { ok: false, error: 'Bad choice' };
      const existing = liveShow.poll.votes[clientId];
      if (existing && !liveShow.poll.allowChange) return { ok: false, error: 'Your answer is locked' };
      liveShow.poll.votes[clientId] = optionId;
      return { ok: true };
    }
    case 'setVisibility':
      liveShow.showLibrary = Boolean(action.showLibrary);
      liveShow.requestsOpen = Boolean(action.requestsOpen);
      if (action.display === 'next' || action.display === 'both' || action.display === 'channels') {
        liveShow.display = action.display;
      }
      if (typeof action.showSetList === 'boolean') liveShow.showSetList = action.showSetList;
      if (typeof action.showVoice === 'boolean') liveShow.showVoice = action.showVoice;
      if (typeof action.showPoll === 'boolean') liveShow.showPoll = action.showPoll;
      return { ok: true };
    case 'syncShow':
      if (Array.isArray(action.library)) liveShow.library = action.library as LiveShow['library'];
      if (Array.isArray(action.channels)) liveShow.channels = action.channels as LiveShow['channels'];
      if (Array.isArray(action.playlist)) liveShow.playlist = action.playlist as LiveShow['playlist'];
      return { ok: true };
    case 'requestSong': {
      if (!liveShow.requestsOpen) return { ok: false, error: 'Requests are closed' };
      liveShow.requests.unshift({
        id: id('req'),
        clientId: String(action.clientId || ''),
        name: String(action.name || 'Listener').slice(0, 32),
        title: String(action.title || '').slice(0, 80),
        at: Date.now(),
      });
      liveShow.requests = liveShow.requests.slice(0, 40);
      return { ok: true };
    }
    case 'dismissRequest':
      liveShow.requests = liveShow.requests.filter((request) => request.id !== action.id);
      return { ok: true };
    default:
      return { ok: false, error: 'Unknown action' };
  }
}

export type AudioBus = 'caller' | 'dj' | 'video' | 'production';
type CallerAudio = (pcm: Buffer, sampleRate: number, bus: AudioBus) => void;
let onAudio: CallerAudio | null = null;

export function onCallerAudio(cb: CallerAudio) {
  onAudio = cb;
}

/** Host stopped streaming — wipe listener show state (WiFi beta is ephemeral). */
export function resetLiveShow() {
  const fresh = emptyLiveShow();
  liveShow.linesOpen = fresh.linesOpen;
  liveShow.cooldownSec = fresh.cooldownSec;
  liveShow.queueMaxSec = fresh.queueMaxSec;
  liveShow.callers = fresh.callers;
  liveShow.cooldowns = fresh.cooldowns;
  liveShow.poll = fresh.poll;
  liveShow.library = fresh.library;
  liveShow.channels = fresh.channels;
  liveShow.playlist = fresh.playlist;
  liveShow.requests = fresh.requests;
}

/** Mix from a linked desk. The bus matches the desk so Production can ride each fader. */
export function ingestDeskPcm(pcm: Buffer, sampleRate: number, bus: AudioBus) {
  if (pcm.length < 2) return false;
  const even = pcm.subarray(0, pcm.length - (pcm.length % 2));
  onAudio?.(even, sampleRate > 0 ? sampleRate : 44100, bus);
  return true;
}

export function ingestCallerPcm(clientId: string, pcm: Buffer, sampleRate: number) {
  const live = liveShow.callers.some((caller) => caller.id === clientId && caller.status === 'live');
  if (!live || pcm.length < 2) return false;
  const even = pcm.subarray(0, pcm.length - (pcm.length % 2));
  onAudio?.(even, sampleRate > 0 ? sampleRate : 44100, 'caller');
  return true;
}
