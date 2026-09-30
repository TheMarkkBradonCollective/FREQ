export type SourceKind = 'camera' | 'display' | 'mic';

export type VideoSource = {
  id: string;
  kind: SourceKind;
  name: string;
  deviceId?: string;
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
  activeSceneId: string;
};

export type VideoStudioSnapshot = {
  sources: VideoSource[];
  scenes: VideoScene[];
  activeSceneId: string;
  activeSceneName: string;
};
