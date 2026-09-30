import { useCallback, useEffect, useRef, useState } from 'react';
import { removeShowMic } from '../mics';
import type { SceneLayer, SourceKind, VideoScene, VideoSource, VideoStudioPersist } from './types';

const STORAGE = 'freq.video.studio';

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
    const sources = (Array.isArray(raw.sources) ? raw.sources : []).filter((source) => source.kind === 'camera' || source.kind === 'display');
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
    localStorage.setItem(STORAGE, JSON.stringify(data));
  } catch {
    /* private mode */
  }
}

function layerForSource(sourceId: string): SceneLayer {
  return { sourceId, visible: true, x: 0, y: 0, w: 100, h: 100 };
}

export function useVideoStudio() {
  const initial = useRef(loadPersist());
  const [sources, setSources] = useState<VideoSource[]>(initial.current.sources);
  const [scenes, setScenes] = useState<VideoScene[]>(initial.current.scenes);
  const [activeSceneId, setActiveSceneId] = useState(initial.current.activeSceneId);
  const [liveSceneId, setLiveSceneId] = useState(initial.current.liveSceneId);
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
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

  const activeScene = scenes.find((scene) => scene.id === activeSceneId) ?? scenes[0];
  const liveScene = scenes.find((scene) => scene.id === liveSceneId) ?? activeScene;

  const addSource = useCallback(async (kind: SourceKind, deviceId?: string) => {
    setError('');
    if (kind === 'mic') return null;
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
      setSelectedSourceId(id);
      return id;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not open that source.';
      setError(message);
      return null;
    }
  }, [attachStream, stopStream]);

  const removeSource = useCallback((id: string) => {
    removeShowMic(id);
    stopStream(id);
    setSources((current) => current.filter((item) => item.id !== id));
    setScenes((current) =>
      current.map((scene) => ({
        ...scene,
        layers: scene.layers.filter((layer) => layer.sourceId !== id),
      })),
    );
    setSelectedSourceId((current) => (current === id ? null : current));
  }, [stopStream]);

  const renameSource = useCallback((id: string, name: string) => {
    setSources((current) => current.map((item) => (item.id === id ? { ...item, name: name.trim() || item.name } : item)));
  }, []);

  const addScene = useCallback(() => {
    const id = uid('scene');
    setScenes((current) => [...current, { id, name: `Scene ${current.length + 1}`, layers: [] }]);
    setActiveSceneId(id);
  }, []);

  const removeScene = useCallback((id: string) => {
    setScenes((current) => {
      if (current.length <= 1) return current;
      const next = current.filter((scene) => scene.id !== id);
      if (activeSceneId === id) setActiveSceneId(next[0].id);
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
    const selected = sources.find((source) => source.id === selectedSourceId);
    const picture = selected && (selected.kind === 'camera' || selected.kind === 'display') ? selected : null;
    if (picture) {
      setScenes((current) =>
        current.map((scene) => (scene.id === activeSceneId ? { ...scene, layers: [layerForSource(picture.id)] } : scene)),
      );
    }
    setLiveSceneId(activeSceneId);
  }, [activeSceneId, selectedSourceId, sources]);

  const toggleSourceInActiveScene = useCallback((sourceId: string) => {
    setScenes((current) =>
      current.map((scene) => {
        if (scene.id !== activeSceneId) return scene;
        const has = scene.layers.some((layer) => layer.sourceId === sourceId);
        if (has) {
          return { ...scene, layers: scene.layers.filter((layer) => layer.sourceId !== sourceId) };
        }
        return { ...scene, layers: [...scene.layers, layerForSource(sourceId)] };
      }),
    );
  }, [activeSceneId]);

  const getStream = useCallback((sourceId: string) => streamsRef.current.get(sourceId) ?? null, []);

  const hasLiveVideo = useCallback(() => {
    for (const source of sources) {
      const stream = streamsRef.current.get(source.id);
      if (stream?.getVideoTracks().some((track) => track.readyState === 'live')) return true;
    }
    return false;
  }, [sources]);

  const applyRemote = useCallback((data: VideoStudioPersist) => {
    setSources(data.sources.filter((source) => source.kind === 'camera' || source.kind === 'display'));
    setScenes(data.scenes.length ? data.scenes : defaultPersist().scenes);
    setActiveSceneId(data.activeSceneId);
    setLiveSceneId(data.liveSceneId || data.activeSceneId);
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
    setSelectedSourceId,
    setActiveSceneId,
    error,
    setError,
    addSource,
    removeSource,
    renameSource,
    addScene,
    removeScene,
    renameScene,
    setLayerVisible,
    moveLayer,
    transition,
    toggleSourceInActiveScene,
    getStream,
    hasLiveVideo,
    streamRevision,
    applyRemote,
    snapshot(): VideoStudioPersist {
      return { sources, scenes, activeSceneId, liveSceneId };
    },
  };
}

export type VideoStudio = ReturnType<typeof useVideoStudio>;
