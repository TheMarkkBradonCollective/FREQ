import type { SceneLayer, SourceKind, VideoSource } from './types';

/** Back to front. Each kind has one spot on a scene. */
export const SLOT_ORDER: SourceKind[] = ['color', 'browser', 'video', 'image', 'text'];

export const SLOT_PLACE: Record<SourceKind, string> = {
  color: 'Background',
  browser: 'Lower right',
  video: 'Top right',
  display: 'Upper right',
  window: 'Center',
  camera: 'Main left',
  image: 'Top left',
  text: 'Lower line',
};

const DEFAULT_FRAME: Record<SourceKind, Pick<SceneLayer, 'x' | 'y' | 'w' | 'h'>> = {
  color: { x: 0, y: 0, w: 100, h: 100 },
  browser: { x: 50, y: 36, w: 48, h: 26 },
  video: { x: 74, y: 4, w: 24, h: 30 },
  display: { x: 50, y: 4, w: 23, h: 30 },
  window: { x: 28, y: 18, w: 44, h: 46 },
  camera: { x: 2, y: 4, w: 46, h: 58 },
  image: { x: 4, y: 6, w: 16, h: 18 },
  text: { x: 4, y: 66, w: 92, h: 14 },
};

export function defaultFrame(kind: SourceKind, sourceId: string): SceneLayer {
  return {
    sourceId,
    visible: true,
    ...DEFAULT_FRAME[kind],
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    opacity: 100,
    locked: false,
  };
}

function kindOf(sourceId: string, sources: VideoSource[]): SourceKind | undefined {
  return sources.find((source) => source.id === sourceId)?.kind;
}

function orderLayers(layers: SceneLayer[], _sources: VideoSource[]): SceneLayer[] {
  return layers;
}

/** One layer per kind. A new item keeps the spot already saved on the scene. */
export function replaceSlot(layers: SceneLayer[], kind: SourceKind, sourceId: string, sources: VideoSource[]): SceneLayer[] {
  const existing = [...layers].reverse().find((layer) => kindOf(layer.sourceId, sources) === kind);
  const frame = existing ? { ...existing, sourceId, visible: true } : defaultFrame(kind, sourceId);
  const rest = layers.filter((layer) => kindOf(layer.sourceId, sources) !== kind);
  return orderLayers([...rest, frame], sources);
}

/** Scene spots, with any items picked on the tabs swapped into their own spots. */
export function composeSlots(
  layers: SceneLayer[],
  pending: Partial<Record<SourceKind, string>>,
  sources: VideoSource[],
): SceneLayer[] {
  const byKind = new Map<SourceKind, SceneLayer>();
  for (const layer of layers) {
    const kind = kindOf(layer.sourceId, sources);
    if (kind) byKind.set(kind, layer);
  }
  let next = orderLayers([...byKind.values()], sources);
  for (const kind of SLOT_ORDER) {
    const sourceId = pending[kind];
    if (!sourceId) continue;
    if (!sources.some((source) => source.id === sourceId && source.kind === kind)) continue;
    next = replaceSlot(next, kind, sourceId, sources);
  }
  return next;
}
