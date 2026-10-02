import type { SourceKind, VideoScene, VideoSource } from './video/types';

export type NowChannel = {
  id: 'A' | 'B' | 'C' | 'D';
  index: number;
  title: string;
  playing: boolean;
  bpm: string;
  key: string;
  elapsed: string;
};

export type StudioSnapshot = {
  channels: NowChannel[];
  levels: Record<'A' | 'B' | 'C' | 'D' | 'MIC' | 'MASTER', number>;
  playlist: { id: string; title: string }[];
  separateDj: boolean;
  live: boolean;
  liveSince: number | null;
  status: string;
  error: string;
  wifiUrls: string[];
  controllers: string[];
  source: 'studio' | 'device';
  audioDevice: string;
  devices: { id: string; name: string }[];
  djMaster: number;
  videoMaster: number;
  streamMaster: number;
  micGain: number;
  micOn: boolean;
  captureId: string;
  inputs: { deviceId: string; label: string }[];
  channelTitles: string[];
  channelOn: boolean[];
  /** True when any video source is live (program canvas). */
  cameraOn: boolean;
  /** Tab open on the main window. The pop-out follows this. */
  screen: 'station' | 'host' | 'dj' | 'production' | 'video' | 'moderation' | 'broadcast' | 'digital' | 'producer' | 'settings';
  extended: boolean;
  stationTitle: string;
  accent: string;
  videoSources: VideoSource[];
  videoScenes: VideoScene[];
  activeSceneId: string;
  activeSceneName: string;
  liveSceneId: string;
  liveSceneName: string;
  programLayers: import('./video/types').SceneLayer[];
  selectedSourceId: string | null;
  pendingSlots: Partial<Record<SourceKind, string>>;
  videoSourceCount: number;
};

export type StudioCommand =
  | { type: 'goLive' }
  | { type: 'setSeparateDj'; value: boolean }
  | { type: 'setSource'; value: 'studio' | 'device' }
  | { type: 'setAudioDevice'; value: string }
  | { type: 'setDjMaster'; value: number }
  | { type: 'setVideoMaster'; value: number }
  | { type: 'setStreamMaster'; value: number }
  | { type: 'setMicGain'; value: number }
  | { type: 'armMic' }
  | { type: 'setCapture'; value: string }
  | { type: 'refreshInputs' }
  | { type: 'setChannelTitle'; index: number; value: string }
  | { type: 'setChannelOn'; index: number; value: boolean }
  | { type: 'addTitle'; title: string }
  | { type: 'moveTrack'; index: number; direction: -1 | 1 }
  | { type: 'removeTrack'; id: string }
  | { type: 'setStationTitle'; value: string }
  | { type: 'setAccent'; value: string }
  | { type: 'setActiveSceneId'; value: string }
  | { type: 'videoAddSource'; kind: 'camera' | 'display' | 'window'; deviceId?: string }
  | { type: 'videoDuplicateScene'; id: string }
  | { type: 'videoReorderScene'; id: string; direction: -1 | 1 }
  | { type: 'videoTransitionMode'; mode: 'cut' | 'fade' }
  | { type: 'videoOutput'; width: number }
  | { type: 'videoAddText'; text: string }
  | { type: 'videoAddColor'; color: string }
  | { type: 'videoAddBrowser'; url: string }
  | { type: 'videoUpdateSource'; id: string; patch: { name?: string; text?: string; color?: string; url?: string } }
  | { type: 'videoSelectSource'; id: string | null }
  | { type: 'videoClearSlot'; kind: SourceKind }
  | { type: 'videoRemoveSource'; id: string }
  | { type: 'videoRenameSource'; id: string; name: string }
  | { type: 'videoAddScene' }
  | { type: 'videoRemoveScene'; id: string }
  | { type: 'videoRenameScene'; id: string; name: string }
  | { type: 'videoSetLayerVisible'; sceneId: string; sourceId: string; visible: boolean }
  | { type: 'videoMoveLayer'; sceneId: string; sourceId: string; direction: -1 | 1 }
  | { type: 'videoToggleSourceInScene'; sourceId: string }
  | { type: 'videoTransition' };

type BusMessage =
  | { kind: 'snapshot'; snapshot: StudioSnapshot }
  | { kind: 'command'; command: StudioCommand }
  | { kind: 'popout'; screen: StudioSnapshot['screen']; open: boolean };

const bus = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('freq-studio') : null;

export function publishSnapshot(snapshot: StudioSnapshot) {
  bus?.postMessage({ kind: 'snapshot', snapshot } satisfies BusMessage);
}

export function publishCommand(command: StudioCommand) {
  bus?.postMessage({ kind: 'command', command } satisfies BusMessage);
}

export function publishPopout(screen: StudioSnapshot['screen'], open: boolean) {
  bus?.postMessage({ kind: 'popout', screen, open } satisfies BusMessage);
}

export function subscribeStudio(handler: (message: BusMessage) => void) {
  if (!bus) return () => {};
  const listener = (event: MessageEvent<BusMessage>) => handler(event.data);
  bus.addEventListener('message', listener);
  return () => bus.removeEventListener('message', listener);
}
