import { useCallback, useEffect, useRef, useState } from 'react';
import { readAppRole } from '../appRole';
import { addShowMic, removeShowMic, syncVideoMicScenes } from '../mics';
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
  };
}

function loadPersist(): VideoStudioPersist {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE) || 'null') as VideoStudioPersist | null;
    if (!raw?.scenes?.length || !raw.activeSceneId) return defaultPersist();
    const scenes = raw.scenes.filter((scene) => scene.id && scene.name);
    if (!scenes.length) return defaultPersist();
    const activeSceneId = scenes.some((scene) => scene.id === raw.activeSceneId) ? raw.activeSceneId : scenes[0].id;
    return {
      sources: Array.isArray(raw.sources) ? raw.sources : [],
      scenes,
      activeSceneId,
    };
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
  const [selectedSourceId, setSelectedSourceId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const streamsRef = useRef<Map<string, MediaStream>>(new Map());
  const [streamRevision, bump] = useState(0);

  const persist = useCallback((next: Partial<VideoStudioPersist>) => {
    const merged = {
      sources: next.sources ?? sources,
      scenes: next.scenes ?? scenes,
      activeSceneId: next.activeSceneId ?? activeSceneId,
    };
    savePersist(merged);
  }, [activeSceneId, scenes, sources]);

  useEffect(() => {
    persist({ sources, scenes, activeSceneId });
  }, [sources, scenes, activeSceneId, persist]);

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

  useEffect(() => {
    syncVideoMicScenes(sources, activeScene);
  }, [activeScene, sources]);

  const addSourceToScene = useCallback((sceneId: string, sourceId: string) => {
    setScenes((current) =>
      current.map((scene) => {
        if (scene.id !== sceneId) return scene;
        if (scene.layers.some((layer) => layer.sourceId === sourceId)) return scene;
        return { ...scene, layers: [...scene.layers, layerForSource(sourceId)] };
      }),
    );
  }, []);

  const addSource = useCallback(async (kind: SourceKind, deviceId?: string, label?: string) => {
    setError('');
    try {
      const id = uid('src');
      if (kind === 'mic') {
        const name = label?.trim() || 'Microphone';
        const source: VideoSource = { id, kind, name, deviceId: deviceId || undefined };
        setSources((current) => [...current, source]);
        setSelectedSourceId(id);
        addSourceToScene(activeSceneId, id);
        addShowMic({
          id,
          name,
          team: 'video',
          desk: readAppRole() === 'video' ? 'video' : 'host',
          deviceId: deviceId || '',
          deviceLabel: name,
          inScene: true,
        });
        return id;
      }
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
      addSourceToScene(activeSceneId, id);
      return id;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not open that source.';
      setError(message);
      return null;
    }
  }, [activeSceneId, addSourceToScene, attachStream, stopStream]);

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
      return next;
    });
  }, [activeSceneId]);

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
    setSources(data.sources);
    setScenes(data.scenes.length ? data.scenes : defaultPersist().scenes);
    setActiveSceneId(data.activeSceneId);
  }, []);

  return {
    sources,
    scenes,
    activeSceneId,
    activeScene,
    activeSceneName: activeScene?.name ?? 'Scene',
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
    toggleSourceInActiveScene,
    getStream,
    hasLiveVideo,
    streamRevision,
    applyRemote,
    snapshot(): VideoStudioPersist {
      return { sources, scenes, activeSceneId };
    },
  };
}

export type VideoStudio = ReturnType<typeof useVideoStudio>;
