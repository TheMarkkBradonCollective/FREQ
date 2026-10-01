import type { AirSnapshot } from '../../shared/broadcastSession';
import { ROLE_LABEL } from '../../shared/stationDetails';
import { readBroadcast } from './broadcastSession';
import { readBoard, readGearNames } from './sound/board';
import { readActiveId } from './stationLibrary';
import { readStationDetails } from './stationDetails';
import { parseVideoStudio, type VideoStudio } from './video/useVideoStudio';
import { VIDEO_STORAGE, type VideoStudioPersist } from './video/types';

const CAPTURE_KINDS = new Set(['camera', 'display', 'window']);

function cropKey(crop: { top: number; right: number; bottom: number; left: number }) {
  return `${crop.top},${crop.right},${crop.bottom},${crop.left}`;
}

export function videoSnapFrom(data: VideoStudioPersist, missingIds: string[] = []): AirSnapshot['video'] {
  const missing = new Set(missingIds);
  return {
    scenes: data.scenes.map((scene) => scene.name),
    program: data.programSceneName || data.scenes.find((scene) => scene.id === data.liveSceneId)?.name || '',
    width: data.outputWidth === 1280 ? 1280 : 1920,
    height: data.outputWidth === 1280 ? 720 : 1080,
    sources: data.scenes.flatMap((scene, sceneIndex) => scene.layers.map((layer, order) => {
      const source = data.sources.find((item) => item.id === layer.sourceId);
      return {
        id: layer.sourceId,
        scene: scene.name,
        sceneIndex,
        order,
        name: source?.name || 'Source',
        kind: source?.kind || '',
        x: layer.x,
        y: layer.y,
        w: layer.w,
        h: layer.h,
        crop: cropKey(layer.crop),
        opacity: layer.opacity,
        visible: layer.visible,
        locked: layer.locked,
        missing: CAPTURE_KINDS.has((source?.kind || '') as 'camera') && missing.has(layer.sourceId),
      };
    })),
  };
}

export function soundSnapFrom(ports: string[]): NonNullable<AirSnapshot['sound']> {
  const board = readBoard();
  const mapped = [...new Set(board.bindings.map((binding) => binding.port))];
  const connected = new Set(ports);
  return {
    strips: board.strips.map((strip) => ({
      id: strip.id,
      name: strip.name,
      fader: Math.round(strip.fader * 100) / 100,
      mute: strip.mute,
      solo: strip.solo,
      pan: Math.round(strip.pan * 100) / 100,
      device: strip.deviceName || strip.deviceId,
    })),
    master: Math.round(board.master * 100) / 100,
    sampleRate: board.sampleRate,
    bitrate: board.bitrate,
    format: board.format,
    controllers: mapped.filter((name) => connected.has(name)),
  };
}

export function captureAirSnapshot(input: {
  video?: VideoStudioPersist | null;
  playlistTitles?: string[];
  deskRoles?: string[];
  midiPorts?: string[];
  missingVideoIds?: string[];
} = {}): AirSnapshot {
  const air = readBroadcast();
  let videoData = input.video ?? null;
  if (!videoData) {
    try {
      videoData = parseVideoStudio(JSON.parse(localStorage.getItem(VIDEO_STORAGE) || 'null'));
    } catch {
      videoData = null;
    }
  }
  const desks = (input.deskRoles ?? []).map((role) => ROLE_LABEL[role as keyof typeof ROLE_LABEL] || role);
  return {
    showId: readActiveId() || air.showId,
    title: readStationDetails().name.trim(),
    crew: air.crew.map((seat) => `${seat.username} · ${ROLE_LABEL[seat.role as keyof typeof ROLE_LABEL] || seat.role}`),
    extended: air.extended,
    scenes: videoData?.scenes.map((scene) => scene.name) ?? [],
    playlist: input.playlistTitles ?? [],
    at: Date.now(),
    sound: soundSnapFrom(input.midiPorts ?? []),
    video: videoData ? videoSnapFrom(videoData, input.missingVideoIds ?? []) : null,
    gear: readGearNames(),
    desks,
  };
}

export function missingCaptureIds(studio: Pick<VideoStudio, 'sources' | 'getStream'>): string[] {
  return studio.sources
    .filter((source) => CAPTURE_KINDS.has(source.kind) && !studio.getStream(source.id))
    .map((source) => source.id);
}
