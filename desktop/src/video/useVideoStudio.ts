import { useCallback, useEffect, useRef, useState } from 'react';
import { removeShowMic } from '../mics';
import { composeSlots, defaultFrame } from './layers';
import { deleteMedia, loadMedia, saveMedia } from './mediaStore';
import { isSourceKind, VIDEO_LOAD_EVENT, VIDEO_STORAGE, type SceneLayer, type SourceKind, type VideoScene, type VideoSource, type VideoStudioPersist } from './types';

const STORAGE = VIDEO_STORAGE;

function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function defaultPersist(): VideoStudioPersist {
  const sceneId = uid('scene');
  return {
    sources: [],
    scenes: [{ id: sceneId, name: 'Scene 1', layers: [] }],
    activeSceneId: sceneId,
    liveSceneId: sceneId,
  };
}

function loadPersist(): VideoStudioPersist {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE) || 'null') as VideoStudioPersist | null;
    if (!raw?.scenes?.length || !raw.activeSceneId) return defaultPersist();
    const sources = (Array.isArray(raw.sources) ? raw.sources : []).filter((source) => source && isSourceKind(source.kind));
    const sourceIds = new Set(sources.map((source) => source.id));
    const scenes = raw.scenes
      .filter((scene) => scene.id && scene.name)
      .map((scene) => ({ ...scene, layers: scene.layers.filter((layer) => sourceIds.has(layer.sourceId)) }));
    if (!scenes.length) return defaultPersist();
    const activeSceneId = scenes.some((scene) => scene.id === raw.activeSceneId) ? raw.activeSceneId : scenes[0].id;
    const liveSceneId = scenes.some((scene) => scene.id === raw.liveSceneId) ? raw.liveSceneId : activeSceneId;
    return { sources, scenes, activeSceneId, liveSceneId };
  } catch {
    return defaultPersist();
  }
}

function savePersist(data: VideoStudioPersist) {
  try {
    const text = JSON.stringify(data);
    if (localStorage.getItem(STORAGE) === text) return;
    localStorage.setItem(STORAGE, text);
  } catch {
    /* private mode */
  }
}

function withoutKind(layers: SceneLayer[], kind: SourceKind, sources: VideoSource[]) {
  return layers.filter((layer) => sources.find((item) => item.id === layer.sourceId)?.kind !== kind);
}

export function useVideoStudio() {
  const initial = useRef(loadPersist());
  const [sources, setSources] = useState<VideoSource[]>(initial.current.sources);
  const [scenes, setScenes] = useState<VideoScene[]>(initial.current.scenes);
  const [activeSceneId, setActiveSceneIdState] = useState(initial.current.activeSceneId);
  const [liveSceneId, setLiveSceneId] = useState(initial.current.liveSceneId);
  const [selectedSourceId, setSelectedId] = useState<string | null>(null);
  const [pendingSlots, setPendingSlots] = useState<Partial<Record<SourceKind, string>>>({});
  const [mediaUrls, setMediaUrls] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const streamsRef = useRef<Map<string, MediaStream>>(new Map());
  const [streamRevision, bump] = useState(0);

  const persist = useCallback((next: Partial<VideoStudioPersist>) => {
    const merged = {
      sources: next.sources ?? sources,
      scenes: next.scenes ?? scenes,
      activeSceneId: next.activeSceneId ?? activeSceneId,
      liveSceneId: next.liveSceneId ?? liveSceneId,
    };
    savePersist(merged);
  }, [activeSceneId, liveSceneId, scenes, sources]);

  useEffect(() => {
    persist({ sources, scenes, activeSceneId, liveSceneId });
  }, [sources, scenes, activeSceneId, liveSceneId, persist]);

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
      streamsRef.current.forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
      streamsRef.current.clear();
      const data = loadPersist();
      setSources(data.sources);
      setScenes(data.scenes);
      setActiveSceneIdState(data.activeSceneId);
      setLiveSceneId(data.liveSceneId);
      setPendingSlots({});
      setSelectedId(null);
      setMediaUrls((current) => {
        Object.values(current).forEach((url) => URL.revokeObjectURL(url));
        return {};
      });
      hydrate(data.sources);
      bump((n) => n + 1);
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

  const setSelectedSourceId = useCallback((id: string | null) => {
    setSelectedId(id);
    if (!id) return;
    const source = sources.find((item) => item.id === id);
    if (!source) return;
    setPendingSlots((current) => ({ ...current, [source.kind]: id }));
  }, [sources]);

  const setActiveSceneId = useCallback((id: string) => {
    setActiveSceneIdState(id);
    setPendingSlots({});
  }, []);

  const activeScene = scenes.find((scene) => scene.id === activeSceneId) ?? scenes[0];
  const liveScene = scenes.find((scene) => scene.id === liveSceneId) ?? activeScene;

  const addSource = useCallback(async (kind: 'camera' | 'display', deviceId?: string) => {
    setError('');
    try {
      const id = uid('src');
      let stream: MediaStream;
      let name: string;
      let savedDeviceId = deviceId;
      if (kind === 'camera') {
        const constraints: MediaStreamConstraints = {
          video: deviceId ? { deviceId: { exact: deviceId } } : true,
          audio: false,
        };
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        const track = stream.getVideoTracks()[0];
        name = track?.label?.replace(/\s+/g, ' ').trim() || 'Camera';
        savedDeviceId = deviceId ?? track?.getSettings().deviceId;
      } else {
        try {
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        } catch (err) {
          const name = err instanceof DOMException ? err.name : '';
          if (name !== 'NotSupportedError') throw err;
          stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
        }
        const track = stream.getVideoTracks()[0];
        name = track?.label?.replace(/\s+/g, ' ').trim() || 'Display';
        track?.addEventListener('ended', () => {
          setSources((current) => current.filter((item) => item.id !== id));
          stopStream(id);
        });
      }
      const source: VideoSource = { id, kind, name, deviceId: savedDeviceId || undefined };
      attachStream(id, stream);
      setSources((current) => [...current, source]);
      setSelectedId(id);
      setPendingSlots((current) => ({ ...current, [kind]: id }));
      return id;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not open that source.';
      setError(message);
      return null;
    }
  }, [attachStream, stopStream]);

  const remember = useCallback((source: VideoSource) => {
    setSources((current) => [...current, source]);
    setSelectedId(source.id);
    setPendingSlots((current) => ({ ...current, [source.kind]: source.id }));
    setError('');
    return source.id;
  }, []);

  const addText = useCallback((body: string) => {
    const text = body.trim().slice(0, 240);
    if (!text) return null;
    return remember({ id: uid('src'), kind: 'text', name: text.slice(0, 32), text });
  }, [remember]);

  const addColor = useCallback((color: string) => {
    const plate = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#111111';
    return remember({ id: uid('src'), kind: 'color', name: plate, color: plate });
  }, [remember]);

  const addBrowser = useCallback((page: string) => {
    const trimmed = page.trim();
    if (!trimmed) return null;
    const url = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return remember({ id: uid('src'), kind: 'browser', name: url.replace(/^https?:\/\//i, '').slice(0, 42), url: url.slice(0, 400) });
  }, [remember]);

  const addFile = useCallback(async (kind: 'image' | 'video', file: File) => {
    setError('');
    try {
      const id = uid('src');
      await saveMedia(id, file);
      const url = URL.createObjectURL(file);
      setMediaUrls((current) => ({ ...current, [id]: url }));
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 42) || (kind === 'image' ? 'Image' : 'Video');
      remember({ id, kind, name });
      return id;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not add that file.';
      setError(message);
      return null;
    }
  }, [remember]);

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
    setScenes((current) =>
      current.map((scene) => ({
        ...scene,
        layers: scene.layers.filter((layer) => layer.sourceId !== id),
      })),
    );
    setSelectedId((current) => (current === id ? null : current));
    setPendingSlots((current) => {
      const next = { ...current };
      (Object.keys(next) as SourceKind[]).forEach((kind) => {
        if (next[kind] === id) delete next[kind];
      });
      return next;
    });
  }, [stopStream]);

  const renameSource = useCallback((id: string, name: string) => {
    setSources((current) => current.map((item) => (item.id === id ? { ...item, name: name.trim() || item.name } : item)));
  }, []);

  const addScene = useCallback(() => {
    const id = uid('scene');
    setScenes((current) => [...current, { id, name: `Scene ${current.length + 1}`, layers: [] }]);
    setActiveSceneId(id);
  }, [setActiveSceneId]);

  const removeScene = useCallback((id: string) => {
    setScenes((current) => {
      if (current.length <= 1) return current;
      const next = current.filter((scene) => scene.id !== id);
      if (activeSceneId === id) {
        setActiveSceneIdState(next[0].id);
        setPendingSlots({});
      }
      if (liveSceneId === id) setLiveSceneId(next[0].id);
      return next;
    });
  }, [activeSceneId, liveSceneId]);

  const renameScene = useCallback((id: string, name: string) => {
    setScenes((current) => current.map((scene) => (scene.id === id ? { ...scene, name: name.trim() || scene.name } : scene)));
  }, []);

  const setLayerVisible = useCallback((sceneId: string, sourceId: string, visible: boolean) => {
    setScenes((current) =>
      current.map((scene) => {
        if (scene.id !== sceneId) return scene;
        return {
          ...scene,
          layers: scene.layers.map((layer) => (layer.sourceId === sourceId ? { ...layer, visible } : layer)),
        };
      }),
    );
  }, []);

  const moveLayer = useCallback((sceneId: string, sourceId: string, direction: -1 | 1) => {
    setScenes((current) =>
      current.map((scene) => {
        if (scene.id !== sceneId) return scene;
        const layers = scene.layers.slice();
        const index = layers.findIndex((layer) => layer.sourceId === sourceId);
        if (index < 0) return scene;
        const target = index + direction;
        if (target < 0 || target >= layers.length) return scene;
        const [item] = layers.splice(index, 1);
        layers.splice(target, 0, item);
        return { ...scene, layers };
      }),
    );
  }, []);

  const transition = useCallback(() => {
    setScenes((current) =>
      current.map((scene) => (scene.id === activeSceneId ? { ...scene, layers: composeSlots(scene.layers, pendingSlots, sources) } : scene)),
    );
    setLiveSceneId(activeSceneId);
    setPendingSlots({});
  }, [activeSceneId, pendingSlots, sources]);

  const clearSlot = useCallback((kind: SourceKind) => {
    setPendingSlots((current) => {
      const next = { ...current };
      delete next[kind];
      return next;
    });
    setScenes((current) =>
      current.map((scene) => (scene.id === activeSceneId ? { ...scene, layers: withoutKind(scene.layers, kind, sources) } : scene)),
    );
  }, [activeSceneId, sources]);

  const toggleSourceInActiveScene = useCallback((sourceId: string) => {
    const kind = sources.find((item) => item.id === sourceId)?.kind;
    setScenes((current) =>
      current.map((scene) => {
        if (scene.id !== activeSceneId) return scene;
        const has = scene.layers.some((layer) => layer.sourceId === sourceId);
        if (has) return { ...scene, layers: scene.layers.filter((layer) => layer.sourceId !== sourceId) };
        if (!kind) return scene;
        return { ...scene, layers: [...scene.layers, defaultFrame(kind, sourceId)] };
      }),
    );
    setPendingSlots((current) => {
      const next = { ...current };
      (Object.keys(next) as SourceKind[]).forEach((slot) => {
        if (next[slot] === sourceId) delete next[slot];
      });
      return next;
    });
  }, [activeSceneId, sources]);

  const getStream = useCallback((sourceId: string) => streamsRef.current.get(sourceId) ?? null, []);
  const getMediaUrl = useCallback((sourceId: string): string | null => mediaUrls[sourceId] || null, [mediaUrls]);

  const hasLiveVideo = useCallback(() => {
    for (const source of sources) {
      const stream = streamsRef.current.get(source.id);
      if (stream?.getVideoTracks().some((track) => track.readyState === 'live')) return true;
    }
    return false;
  }, [sources]);

  const applyRemote = useCallback((data: VideoStudioPersist) => {
    setSources(data.sources.filter((source) => isSourceKind(source.kind)));
    setScenes(data.scenes.length ? data.scenes : defaultPersist().scenes);
    setActiveSceneIdState(data.activeSceneId);
    setLiveSceneId(data.liveSceneId || data.activeSceneId);
    setPendingSlots({});
  }, []);

  return {
    sources,
    scenes,
    activeSceneId,
    activeScene,
    activeSceneName: activeScene?.name ?? 'Scene',
    liveSceneId,
    liveScene,
    liveSceneName: liveScene?.name ?? 'Scene',
    selectedSourceId,
    pendingSlots,
    setSelectedSourceId,
    setActiveSceneId,
    error,
    setError,
    addSource,
    addText,
    addColor,
    addBrowser,
    addFile,
    updateSource,
    removeSource,
    renameSource,
    addScene,
    removeScene,
    renameScene,
    setLayerVisible,
    moveLayer,
    transition,
    clearSlot,
    toggleSourceInActiveScene,
    getStream,
    getMediaUrl,
    hasLiveVideo,
    streamRevision,
    applyRemote,
    snapshot(): VideoStudioPersist {
      return { sources, scenes, activeSceneId, liveSceneId };
    },
  };
}

export type VideoStudio = ReturnType<typeof useVideoStudio>;
