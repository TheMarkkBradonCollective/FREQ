import type { SceneLayer, SourceKind, VideoSource } from './types';

/** Full-frame picture. Transitioning one of these replaces the other pictures and keeps text and images. */
const PICTURE = new Set<SourceKind>(['camera', 'display', 'video', 'color', 'browser']);

export function isOverlay(kind: SourceKind) {
  return kind === 'text' || kind === 'image';
}

export function isPicture(kind: SourceKind) {
  return PICTURE.has(kind);
}

export function frameFor(source: VideoSource): SceneLayer {
  if (source.kind === 'text') return { sourceId: source.id, visible: true, x: 6, y: 54, w: 88, h: 18 };
  if (source.kind === 'image') return { sourceId: source.id, visible: true, x: 4, y: 6, w: 32, h: 32 };
  return { sourceId: source.id, visible: true, x: 0, y: 0, w: 100, h: 100 };
}

/** What the preview shows for the source you have selected, before Transition. */
export function previewLayers(layers: SceneLayer[], selected: VideoSource | undefined, sources: VideoSource[]): SceneLayer[] {
  if (!selected) return layers;
  return applySource(layers, selected, sources);
}

export function applySource(layers: SceneLayer[], selected: VideoSource, sources: VideoSource[]): SceneLayer[] {
  if (isOverlay(selected.kind)) {
    if (layers.some((layer) => layer.sourceId === selected.id)) return layers;
    return [...layers, frameFor(selected)];
  }
  const kept = layers.filter((layer) => {
    const source = sources.find((item) => item.id === layer.sourceId);
    return source ? isOverlay(source.kind) : false;
  });
  return [frameFor(selected), ...kept];
}
