export const SOURCE_KINDS = ['camera', 'display', 'text', 'image', 'video', 'color', 'browser'] as const;

export type SourceKind = (typeof SOURCE_KINDS)[number];

export function isSourceKind(value: string): value is SourceKind {
  return (SOURCE_KINDS as readonly string[]).includes(value);
}

export type VideoSource = {
  id: string;
  kind: SourceKind;
  name: string;
  deviceId?: string;
  /** Words on a text source. */
  text?: string;
  /** Solid color plate, #rrggbb. */
  color?: string;
  /** Browser page address. */
  url?: string;
};

export type SceneLayer = {
  sourceId: string;
  visible: boolean;
  /** Percent of program canvas (0–100). */
  x: number;
  y: number;
  w: number;
  h: number;
};

export type VideoScene = {
  id: string;
  name: string;
  layers: SceneLayer[];
};

export type VideoStudioPersist = {
  sources: VideoSource[];
  scenes: VideoScene[];
  /** Scene shown in the preview monitor. */
  activeSceneId: string;
  /** Scene currently on the air. */
  liveSceneId: string;
};

export const VIDEO_STORAGE = 'freq.video.studio';
export const VIDEO_LOAD_EVENT = 'freq-video-studio';

export type VideoStudioSnapshot = {
  sources: VideoSource[];
  scenes: VideoScene[];
  activeSceneId: string;
  activeSceneName: string;
  liveSceneId: string;
  liveSceneName: string;
};
