export type CallerStatus = 'queued' | 'live' | 'denied' | 'hungup' | 'timeout';

export interface Caller {
  id: string;
  name: string;
  status: CallerStatus;
  joinedAt: number;
  statusAt: number;
}

export interface PollOption {
  id: string;
  label: string;
}

export interface PollState {
  id: string;
  question: string;
  options: PollOption[];
  phase: 'running' | 'paused' | 'stopped';
  allowChange: boolean;
  votes: Record<string, string>;
}

export interface ShowTrack {
  id: string;
  title: string;
}

export interface ChannelNow {
  index: number;
  title: string;
  playing: boolean;
}

export type NowDisplay = 'next' | 'both' | 'channels';

export interface SongRequest {
  id: string;
  clientId: string;
  name: string;
  title: string;
  at: number;
}

export interface PublicCaller {
  id: string;
  name: string;
  status: CallerStatus;
  waitingSec: number;
}

export interface PublicLiveShow {
  linesOpen: boolean;
  cooldownSec: number;
  queueMaxSec: number;
  callers: PublicCaller[];
  you: {
    caller: PublicCaller | null;
    cooldownSecLeft: number;
    vote: string | null;
  } | null;
  poll: {
    id: string;
    question: string;
    options: Array<PollOption & { votes: number }>;
    phase: PollState['phase'];
    allowChange: boolean;
  } | null;
  showLibrary: boolean;
  requestsOpen: boolean;
  display: NowDisplay;
  showSetList: boolean;
  showVoice: boolean;
  showPoll: boolean;
  library: ShowTrack[];
  channels: ChannelNow[];
  playlist: ShowTrack[];
  requests: SongRequest[];
}

export interface LiveShow {
  linesOpen: boolean;
  cooldownSec: number;
  queueMaxSec: number;
  callers: Caller[];
  cooldowns: Record<string, number>;
  poll: PollState | null;
  showLibrary: boolean;
  requestsOpen: boolean;
  display: NowDisplay;
  showSetList: boolean;
  showVoice: boolean;
  showPoll: boolean;
  library: ShowTrack[];
  channels: ChannelNow[];
  playlist: ShowTrack[];
  requests: SongRequest[];
}

export function emptyLiveShow(): LiveShow {
  return {
    linesOpen: false,
    cooldownSec: 60,
    queueMaxSec: 180,
    callers: [],
    cooldowns: {},
    poll: null,
    showLibrary: false,
    requestsOpen: false,
    display: 'both',
    showSetList: true,
    showVoice: true,
    showPoll: true,
    library: [],
    channels: [1, 2, 3, 4].map((index) => ({ index, title: 'Empty', playing: false })),
    playlist: [],
    requests: [],
  };
}
