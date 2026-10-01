export const SOURCE_KINDS = ['camera', 'display', 'window', 'text', 'image', 'video', 'color', 'browser'] as const;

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

export type CropBox = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type SceneLayer = {
  sourceId: string;
  visible: boolean;
  /** Percent of program canvas (0–100). */
  x: number;
  y: number;
  w: number;
  h: number;
  crop: CropBox;
  /** 0–100. */
  opacity: number;
  locked: boolean;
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
  /** Frozen program picture. Studio mode never edits this in place. */
  programLayers?: SceneLayer[];
  programSceneName?: string;
  transition?: 'cut' | 'fade';
  outputWidth?: number;
  outputHeight?: number;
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
