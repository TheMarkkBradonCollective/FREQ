import { useCallback, useEffect, useRef, useState } from 'react';
import { removeShowMic } from '../mics';
import { defaultFrame } from './layers';
import { deleteMedia, loadMedia, saveMedia } from './mediaStore';
import {
  isSourceKind,
  VIDEO_LOAD_EVENT,
  VIDEO_STORAGE,
  type CropBox,
  type SceneLayer,
  type SourceKind,
  type VideoScene,
  type VideoSource,
  type VideoStudioPersist,
} from './types';

const STORAGE = VIDEO_STORAGE;
const AUDIO_KINDS = new Set<SourceKind>(['camera', 'display', 'window', 'video', 'browser']);

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function emptyCrop(): CropBox {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}

function clampNum(value: unknown, fallback: number, min: number, max: number) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function normalizeLayer(raw: Partial<SceneLayer> & { sourceId: string }): SceneLayer {
  const crop = raw.crop ?? emptyCrop();
  return {
    sourceId: raw.sourceId,
    visible: raw.visible !== false,
    x: clampNum(raw.x, 0, 0, 100),
    y: clampNum(raw.y, 0, 0, 100),
    w: clampNum(raw.w, 30, 2, 100),
    h: clampNum(raw.h, 30, 2, 100),
    crop: {
      top: clampNum(crop.top, 0, 0, 80),
      right: clampNum(crop.right, 0, 0, 80),
      bottom: clampNum(crop.bottom, 0, 0, 80),
      left: clampNum(crop.left, 0, 0, 80),
    },
    opacity: clampNum(raw.opacity, 100, 0, 100),
    locked: Boolean(raw.locked),
  };
}

function cloneLayer(layer: SceneLayer): SceneLayer {
  return normalizeLayer({ ...layer, crop: { ...layer.crop } });
}

export function defaultPersist(): VideoStudioPersist {
  const sceneId = uid('scene');
  const layers: SceneLayer[] = [];
  return {
    sources: [],
    scenes: [{ id: sceneId, name: 'Scene 1', layers }],
    activeSceneId: sceneId,
    liveSceneId: sceneId,
    programLayers: [],
    programSceneName: 'Scene 1',
    transition: 'cut',
    outputWidth: 1920,
    outputHeight: 1080,
  };
}

export function parseVideoStudio(raw: unknown): VideoStudioPersist {
  const fallback = defaultPersist();
  if (!raw || typeof raw !== 'object') return fallback;
  const body = raw as Partial<VideoStudioPersist>;
  const sources = (Array.isArray(body.sources) ? body.sources : []).filter((source) => source && isSourceKind(source.kind));
  const sourceIds = new Set(sources.map((source) => source.id));
  const scenes = (Array.isArray(body.scenes) ? body.scenes : [])
    .filter((scene) => scene && scene.id && scene.name)
    .map((scene) => ({
      id: scene.id,
      name: scene.name,
      layers: (Array.isArray(scene.layers) ? scene.layers : [])
        .filter((layer) => layer && sourceIds.has(layer.sourceId))
        .map((layer) => normalizeLayer(layer)),
    }));
  if (!scenes.length) return fallback;
  const activeSceneId = scenes.some((scene) => scene.id === body.activeSceneId) ? body.activeSceneId! : scenes[0].id;
  const liveSceneId = scenes.some((scene) => scene.id === body.liveSceneId) ? body.liveSceneId! : activeSceneId;
  const live = scenes.find((scene) => scene.id === liveSceneId) ?? scenes[0];
  const programLayers = Array.isArray(body.programLayers)
    ? body.programLayers.filter((layer) => layer && sourceIds.has(layer.sourceId)).map((layer) => normalizeLayer(layer))
    : live.layers.map(cloneLayer);
  return {
    sources,
    scenes,
    activeSceneId,
    liveSceneId,
    programLayers,
    programSceneName: typeof body.programSceneName === 'string' && body.programSceneName ? body.programSceneName : live.name,
    transition: body.transition === 'fade' ? 'fade' : 'cut',
    outputWidth: body.outputWidth === 1280 ? 1280 : 1920,
    outputHeight: body.outputWidth === 1280 ? 720 : 1080,
  };
}

export function videoAudioSources(data: VideoStudioPersist): { id: string; name: string }[] {
  return data.sources
    .filter((source) => AUDIO_KINDS.has(source.kind))
    .map((source) => ({ id: source.id, name: source.name || source.kind }));
}

function loadPersist(): VideoStudioPersist {
  try {
    return parseVideoStudio(JSON.parse(localStorage.getItem(STORAGE) || 'null'));
  } catch {
    return defaultPersist();
  }
}

function savePersist(data: VideoStudioPersist) {
  try {
    const text = JSON.stringify(data);
    if (localStorage.getItem(STORAGE) === text) return;
    localStorage.setItem(STORAGE, text);
    window.dispatchEvent(new CustomEvent('freq-video-changed'));
  } catch {
    /* private mode */
  }
}

export function useVideoStudio() {
  const initial = useRef(loadPersist());
  const [sources, setSources] = useState<VideoSource[]>(initial.current.sources);
  const [scenes, setScenes] = useState<VideoScene[]>(initial.current.scenes);
  const [activeSceneId, setActiveSceneIdState] = useState(initial.current.activeSceneId);
  const [liveSceneId, setLiveSceneId] = useState(initial.current.liveSceneId);
  const [programLayers, setProgramLayers] = useState<SceneLayer[]>(initial.current.programLayers ?? []);
  const [programSceneName, setProgramSceneName] = useState(initial.current.programSceneName || 'Scene 1');
  const [transitionMode, setTransitionMode] = useState<'cut' | 'fade'>(initial.current.transition === 'fade' ? 'fade' : 'cut');
  const [outputWidth, setOutputWidthState] = useState(initial.current.outputWidth === 1280 ? 1280 : 1920);
  const [fading, setFading] = useState(false);
  const [selectedSourceId, setSelectedId] = useState<string | null>(null);
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const streamsRef = useRef<Map<string, MediaStream>>(new Map());
  const [streamRevision, bump] = useState(0);
  const fadeTimer = useRef<number | null>(null);
  const scenesRef = useRef(scenes);
  scenesRef.current = scenes;
  const activeRef = useRef(activeSceneId);
  activeRef.current = activeSceneId;

  const persist = useCallback((next: Partial<VideoStudioPersist>) => {
    const merged: VideoStudioPersist = {
      sources: next.sources ?? sources,
      scenes: next.scenes ?? scenes,
      activeSceneId: next.activeSceneId ?? activeSceneId,
      liveSceneId: next.liveSceneId ?? liveSceneId,
      programLayers: next.programLayers ?? programLayers,
      programSceneName: next.programSceneName ?? programSceneName,
      transition: next.transition ?? transitionMode,
      outputWidth: next.outputWidth ?? outputWidth,
      outputHeight: (next.outputWidth ?? outputWidth) === 1280 ? 720 : 1080,
    };
    savePersist(merged);
  }, [activeSceneId, liveSceneId, outputWidth, programLayers, programSceneName, scenes, sources, transitionMode]);

  useEffect(() => {
    persist({});
  }, [persist, sources, scenes, activeSceneId, liveSceneId, programLayers, programSceneName, transitionMode, outputWidth]);

  const stopStream = useCallback((id: string) => {
    const stream = streamsRef.current.get(id);
    stream?.getTracks().forEach((track) => track.stop());
    streamsRef.current.delete(id);
    bump((n) => n + 1);
  }, []);

  const attachStream = useCallback((id: string, stream: MediaStream) => {
    stopStream(id);
    streamsRef.current.set(id, stream);
    bump((n) => n + 1);
  }, [stopStream]);

  useEffect(() => () => {
    streamsRef.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    streamsRef.current.clear();
    if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
  }, []);

  useEffect(() => {
    const generation = { current: 0 };
    const hydrate = (list: VideoSource[]) => {
      const token = ++generation.current;
      const ids = list.filter((source) => source.kind === 'image' || source.kind === 'video').map((source) => source.id);
      void Promise.all(ids.map(async (id) => {
        const blob = await loadMedia(id).catch(() => null);
        return blob ? ([id, URL.createObjectURL(blob)] as const) : null;
      })).then((pairs) => {
        if (token !== generation.current) {
          pairs.forEach((pair) => pair && URL.revokeObjectURL(pair[1]));
          return;
        }
        const next: Record<string, string> = {};
        pairs.forEach((pair) => {
          if (pair) next[pair[0]] = pair[1];
        });
        setMediaUrls(next);
      });
    };
    const reload = () => {
      const data = loadPersist();
      setSources(data.sources);
      setScenes(data.scenes);
      setActiveSceneIdState(data.activeSceneId);
      setLiveSceneId(data.liveSceneId);
      setProgramLayers(data.programLayers ?? []);
      setProgramSceneName(data.programSceneName || 'Scene 1');
      setTransitionMode(data.transition === 'fade' ? 'fade' : 'cut');
      setOutputWidthState(data.outputWidth === 1280 ? 1280 : 1920);
      hydrate(data.sources);
    };
    hydrate(initial.current.sources);
    window.addEventListener(VIDEO_LOAD_EVENT, reload);
    const onStorage = (event: StorageEvent) => {
      if (event.key === VIDEO_STORAGE) reload();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      generation.current += 1;
      window.removeEventListener(VIDEO_LOAD_EVENT, reload);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const activeScene = scenes.find((scene) => scene.id === activeSceneId) ?? scenes[0];
  const liveScene: VideoScene = {
    id: liveSceneId,
    name: programSceneName,
    layers: programLayers,
  };

  const placeOnPreview = useCallback((source: VideoSource) => {
    setSources((current) => current.some((item) => item.id === source.id) ? current : [...current, source]);
    setScenes((current) => current.map((scene) => {
      if (scene.id !== activeSceneId) return scene;
      if (scene.layers.some((layer) => layer.sourceId === source.id)) return scene;
      return { ...scene, layers: [...scene.layers, defaultFrame(source.kind, source.id)] };
    }));
    setSelectedId(source.id);
  }, [activeSceneId]);

  const addSource = useCallback(async (kind: 'camera' | 'display' | 'window', deviceId?: string) => {
    setError('');
    try {
      const id = uid('src');
      let stream: MediaStream;
      let name: string;
      let savedDeviceId = deviceId;
      if (kind === 'camera') {
        stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { exact: deviceId } } : true,
          audio: true,
        }).catch(() => navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId: { exact: deviceId } } : true,
          audio: false,
        }));
        const track = stream.getVideoTracks()[0];
        name = track?.label?.replace(/\s+/g, ' ').trim() || 'Camera';
        savedDeviceId = deviceId ?? track?.getSettings().deviceId;
      } else {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        } catch (err) {
          const nameOf = err instanceof DOMException ? err.name : '';
          if (nameOf !== 'NotSupportedError') throw err;
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        }
        const track = stream.getVideoTracks()[0];
        name = track?.label?.replace(/\s+/g, ' ').trim() || (kind === 'window' ? 'Window' : 'Display');
        track?.addEventListener('ended', () => {
          setSources((current) => current.filter((item) => item.id !== id));
          setScenes((current) => current.map((scene) => ({ ...scene, layers: scene.layers.filter((layer) => layer.sourceId !== id) })));
          setProgramLayers((current) => current.filter((layer) => layer.sourceId !== id));
          stopStream(id);
        });
      }
      const source: VideoSource = { id, kind, name, deviceId: savedDeviceId || undefined };
      attachStream(id, stream);
      placeOnPreview(source);
      return id;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open that source.');
      return null;
    }
  }, [attachStream, placeOnPreview, stopStream]);

  const addText = useCallback((body: string) => {
    const text = body.trim().slice(0, 240);
    if (!text) return null;
    const source: VideoSource = { id: uid('src'), kind: 'text', name: text.slice(0, 32), text };
    placeOnPreview(source);
    setError('');
    return source.id;
  }, [placeOnPreview]);

  const addColor = useCallback((color: string) => {
    const plate = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#111111';
    const source: VideoSource = { id: uid('src'), kind: 'color', name: plate, color: plate };
    placeOnPreview(source);
    setError('');
    return source.id;
  }, [placeOnPreview]);

  const addBrowser = useCallback((page: string) => {
    const trimmed = page.trim();
    if (!trimmed) return null;
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const source: VideoSource = { id: uid('src'), kind: 'browser', name: url.replace(/^https?:\/\//i, '').slice(0, 42), url: url.slice(0, 400) };
    placeOnPreview(source);
    setError('');
    return source.id;
  }, [placeOnPreview]);

  const addFile = useCallback(async (kind: 'image' | 'video', file: File) => {
    setError('');
    try {
      const id = uid('src');
      await saveMedia(id, file);
      const url = URL.createObjectURL(file);
      setMediaUrls((current) => ({ ...current, [id]: url }));
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 42) || (kind === 'image' ? 'Image' : 'Video');
      placeOnPreview({ id, kind, name });
      return id;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add that file.');
      return null;
    }
  }, [placeOnPreview]);

  const updateSource = useCallback((id: string, patch: Partial<Pick<VideoSource, 'name' | 'text' | 'color' | 'url'>>) => {
    setSources((current) => current.map((item) => (item.id === id ? { ...item, ...patch, name: patch.name !== undefined ? (patch.name.trim() || item.name) : item.name } : item)));
  }, []);

  const removeSource = useCallback((id: string) => {
    removeShowMic(id);
    void deleteMedia(id).catch(() => undefined);
    setMediaUrls((current) => {
      const url = current[id];
      if (url) URL.revokeObjectURL(url);
      const next = { ...current };
      delete next[id];
      return next;
    });
    stopStream(id);
    setSources((current) => current.filter((item) => item.id !== id));
    setScenes((current) => current.map((scene) => ({ ...scene, layers: scene.layers.filter((layer) => layer.sourceId !== id) })));
    setProgramLayers((current) => current.filter((layer) => layer.sourceId !== id));
    setSelectedId((current) => (current === id ? null : current));
  }, [stopStream]);

  const renameSource = useCallback((id: string, name: string) => {
    updateSource(id, { name });
  }, [updateSource]);

  const setActiveSceneId = useCallback((id: string) => {
    setActiveSceneIdState(id);
  }, []);

  const addScene = useCallback(() => {
    const id = uid('scene');
    setScenes((current) => [...current, { id, name: `Scene ${current.length + 1}`, layers: [] }]);
    setActiveSceneId(id);
  }, [setActiveSceneId]);

  const duplicateScene = useCallback((id: string) => {
    setScenes((current) => {
      const scene = current.find((item) => item.id === id);
      if (!scene) return current;
      const copyId = uid('scene');
      const copy: VideoScene = {
        id: copyId,
        name: `${scene.name} copy`.slice(0, 48),
        layers: scene.layers.map(cloneLayer),
      };
      const index = current.findIndex((item) => item.id === id);
      const next = current.slice();
      next.splice(index + 1, 0, copy);
      setActiveSceneIdState(copyId);
      return next;
    });
  }, []);

  const reorderScene = useCallback((id: string, direction: -1 | 1) => {
    setScenes((current) => {
      const index = current.findIndex((scene) => scene.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = current.slice();
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }, []);

  const removeScene = useCallback((id: string) => {
    setScenes((current) => {
      if (current.length <= 1) return current;
      const next = current.filter((scene) => scene.id !== id);
      if (activeSceneId === id) setActiveSceneIdState(next[0].id);
      if (liveSceneId === id) {
        setLiveSceneId(next[0].id);
        setProgramSceneName(next[0].name);
        setProgramLayers(next[0].layers.map(cloneLayer));
      }
      return next;
    });
  }, [activeSceneId, liveSceneId]);

  const renameScene = useCallback((id: string, name: string) => {
    const trimmed = name.trim();
    setScenes((current) => current.map((scene) => (scene.id === id ? { ...scene, name: trimmed || scene.name } : scene)));
    if (id === liveSceneId && trimmed) setProgramSceneName(trimmed);
  }, [liveSceneId]);

  const updateLayer = useCallback((sceneId: string, sourceId: string, patch: Partial<SceneLayer>) => {
    if (sceneId !== activeSceneId) return;
    setScenes((current) => current.map((scene) => {
      if (scene.id !== sceneId) return scene;
      return {
        ...scene,
        layers: scene.layers.map((layer) => (layer.sourceId === sourceId ? normalizeLayer({ ...layer, ...patch, sourceId }) : layer)),
      };
    }));
  }, [activeSceneId]);

  const setLayerVisible = useCallback((sceneId: string, sourceId: string, visible: boolean) => {
    updateLayer(sceneId, sourceId, { visible });
  }, [updateLayer]);

  const moveLayer = useCallback((sceneId: string, sourceId: string, direction: -1 | 1) => {
    if (sceneId !== activeSceneId) return;
    setScenes((current) => current.map((scene) => {
      if (scene.id !== sceneId) return scene;
      const layers = scene.layers.slice();
      const index = layers.findIndex((layer) => layer.sourceId === sourceId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= layers.length) return scene;
      const [item] = layers.splice(index, 1);
      layers.splice(target, 0, item);
      return { ...scene, layers };
    }));
  }, [activeSceneId]);

  const commitProgram = useCallback((scene: VideoScene) => {
    setLiveSceneId(scene.id);
    setProgramSceneName(scene.name);
    setProgramLayers(scene.layers.map(cloneLayer));
  }, []);

  const transition = useCallback(() => {
    const scene = scenesRef.current.find((item) => item.id === activeRef.current) ?? scenesRef.current[0];
    if (!scene) return;
    if (transitionMode === 'cut') {
      commitProgram(scene);
      return;
    }
    setFading(true);
    if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
    fadeTimer.current = window.setTimeout(() => {
      const latest = scenesRef.current.find((item) => item.id === activeRef.current) ?? scene;
      commitProgram(latest);
      setFading(false);
    }, 450);
  }, [commitProgram, transitionMode]);

  const setOutputWidth = useCallback((width: number) => {
    setOutputWidthState(width === 1280 ? 1280 : 1920);
  }, []);

  const getStream = useCallback((sourceId: string) => streamsRef.current.get(sourceId) ?? null, []);
  const getMediaUrl = useCallback((sourceId: string): string | null => mediaUrls[sourceId] || null, [mediaUrls]);

  const hasLiveVideo = useCallback(() => {
    for (const layer of programLayers) {
      if (!layer.visible) continue;
      const stream = streamsRef.current.get(layer.sourceId);
      if (stream?.getVideoTracks().some((track) => track.readyState === 'live')) return true;
    }
    return false;
  }, [programLayers]);

  const applyRemote = useCallback((data: VideoStudioPersist) => {
    const parsed = parseVideoStudio(data);
    setSources(parsed.sources);
    setScenes(parsed.scenes);
    setActiveSceneIdState(parsed.activeSceneId);
    setLiveSceneId(parsed.liveSceneId);
    setProgramLayers(parsed.programLayers ?? []);
    setProgramSceneName(parsed.programSceneName || 'Scene 1');
    setTransitionMode(parsed.transition === 'fade' ? 'fade' : 'cut');
  }, []);

  const snapshot = useCallback((): VideoStudioPersist => ({
    sources,
    scenes,
    activeSceneId,
    liveSceneId,
    programLayers,
    programSceneName,
    transition: transitionMode,
    outputWidth,
    outputHeight: outputWidth === 1280 ? 720 : 1080,
  }), [activeSceneId, liveSceneId, outputWidth, programLayers, programSceneName, scenes, sources, transitionMode]);

  return {
    sources,
    scenes,
    activeSceneId,
    activeScene,
    activeSceneName: activeScene?.name ?? 'Scene',
    liveSceneId,
    liveScene,
    liveSceneName: programSceneName,
    selectedSourceId,
    pendingSlots: {} as Partial<Record<SourceKind, string>>,
    transitionMode,
    fading,
    outputWidth,
    outputHeight: outputWidth === 1280 ? 720 : 1080,
    setSelectedSourceId: setSelectedId,
    setActiveSceneId,
    setTransitionMode,
    setOutputWidth,
    error,
    setError,
    addSource,
    addText,
    addColor,
    addBrowser,
    addFile,
    updateSource,
    updateLayer,
    removeSource,
    renameSource,
    addScene,
    duplicateScene,
    reorderScene,
    removeScene,
    renameScene,
    setLayerVisible,
    moveLayer,
    transition,
    clearSlot: (_kind: SourceKind) => undefined,
    toggleSourceInActiveScene: (sourceId: string) => {
      setScenes((current) => current.map((scene) => {
        if (scene.id !== activeSceneId) return scene;
        const has = scene.layers.some((layer) => layer.sourceId === sourceId);
        if (has) return { ...scene, layers: scene.layers.filter((layer) => layer.sourceId !== sourceId) };
        const source = sources.find((item) => item.id === sourceId);
        if (!source) return scene;
        return { ...scene, layers: [...scene.layers, defaultFrame(source.kind, sourceId)] };
      }));
    },
    getStream,
    getMediaUrl,
    hasLiveVideo,
    streamRevision,
    applyRemote,
    snapshot,
  };
}

export type VideoStudio = ReturnType<typeof useVideoStudio>;
