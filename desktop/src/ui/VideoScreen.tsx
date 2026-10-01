import React, { useEffect, useRef, useState } from 'react';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import { readShowBug, subscribeShowBug, type ShowBug } from '../showBug';
import type { VideoStudio } from '../video/useVideoStudio';
import type { SceneLayer, SourceKind, VideoSource } from '../video/types';
import { ShowTicker } from './ShowTicker';
import { BROADCAST } from '../../../shared/broadcastLanguage';

const KIND_LABEL: Record<SourceKind, string> = {
  camera: 'Camera',
  display: 'Display',
  window: 'Window',
  text: 'Text',
  image: 'Image',
  video: 'Video',
  color: 'Color',
  browser: 'Browser',
};

function SourceVideo({ stream, className, style }: { stream: MediaStream | null; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) void el.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} muted playsInline className={className} style={style} />;
}

function FileVideo({ url, className, style }: { url: string; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.muted = true;
    void el.play().catch(() => undefined);
  }, [url]);
  return <video ref={ref} src={url} muted playsInline loop className={className} style={style} />;
}

function pageUrl(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function layerStyle(layer: SceneLayer): React.CSSProperties {
  const crop = layer.crop ?? { top: 0, right: 0, bottom: 0, left: 0 };
  return {
    left: `${layer.x}%`,
    top: `${layer.y}%`,
    width: `${layer.w}%`,
    height: `${layer.h}%`,
    opacity: (layer.opacity ?? 100) / 100,
    clipPath: `inset(${crop.top}% ${crop.right}% ${crop.bottom}% ${crop.left}%)`,
  };
}

function layerReady(studio: VideoStudio, source: VideoSource | undefined) {
  if (!source) return false;
  if (source.kind === 'camera' || source.kind === 'display' || source.kind === 'window') return Boolean(studio.getStream(source.id));
  if (source.kind === 'image' || source.kind === 'video') return Boolean(studio.getMediaUrl(source.id));
  if (source.kind === 'text') return Boolean((source.text || source.name).trim());
  if (source.kind === 'color') return Boolean(source.color);
  return Boolean(source.url);
}

function LayerBody({ studio, source, style }: { studio: VideoStudio; source: VideoSource; style: React.CSSProperties }) {
  if (!layerReady(studio, source)) {
    return (
      <div className="obs-layer obs-layer-missing" style={style}>
        {source.kind === 'camera' || source.kind === 'display' || source.kind === 'window'
          ? `${KIND_LABEL[source.kind]} missing`
          : source.name}
      </div>
    );
  }
  if (source.kind === 'camera' || source.kind === 'display' || source.kind === 'window') {
    return <SourceVideo stream={studio.getStream(source.id)} className="obs-layer" style={style} />;
  }
  if (source.kind === 'video') return <FileVideo url={studio.getMediaUrl(source.id) ?? ''} className="obs-layer" style={style} />;
  if (source.kind === 'image') return <img src={studio.getMediaUrl(source.id) ?? ''} alt="" className="obs-layer obs-layer-image" style={style} />;
  if (source.kind === 'text') {
    return <div className="obs-layer obs-layer-text" style={style}>{source.text || source.name}</div>;
  }
  if (source.kind === 'color') return <div className="obs-layer obs-layer-color" style={{ ...style, background: source.color || '#111111' }} />;
  return <iframe className="obs-layer obs-layer-browser" style={style} src={pageUrl(source.url || '')} title={source.name} />;
}

function Canvas({
  studio,
  label,
  live,
  sceneName,
  layers,
  interactive,
  empty,
  fading,
}: {
  studio: VideoStudio;
  label: string;
  live: boolean;
  sceneName: string;
  layers: SceneLayer[];
  interactive: boolean;
  empty: string;
  fading?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; mode: 'move' | 'resize'; x: number; y: number; layer: SceneLayer } | null>(null);

  const pointerDown = (event: React.PointerEvent, layer: SceneLayer, mode: 'move' | 'resize') => {
    if (!interactive || layer.locked) return;
    event.preventDefault();
    event.stopPropagation();
    studio.setSelectedSourceId(layer.sourceId);
    drag.current = { id: layer.sourceId, mode, x: event.clientX, y: event.clientY, layer: { ...layer, crop: { ...layer.crop } } };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const pointerMove = (event: React.PointerEvent) => {
    const active = drag.current;
    const frame = box.current;
    if (!active || !frame || !studio.activeScene) return;
    const rect = frame.getBoundingClientRect();
    const dx = ((event.clientX - active.x) / rect.width) * 100;
    const dy = ((event.clientY - active.y) / rect.height) * 100;
    if (active.mode === 'move') {
      studio.updateLayer(studio.activeScene.id, active.id, {
        x: Math.min(98, Math.max(0, active.layer.x + dx)),
        y: Math.min(98, Math.max(0, active.layer.y + dy)),
      });
    } else {
      studio.updateLayer(studio.activeScene.id, active.id, {
        w: Math.min(100, Math.max(4, active.layer.w + dx)),
        h: Math.min(100, Math.max(4, active.layer.h + dy)),
      });
    }
  };

  return (
    <div className="obs-program-wrap">
      <div className="obs-program-head">
        <span className={live ? 'obs-live-label' : 'obs-preview-label'}>{label}</span>
        <b>{sceneName}</b>
      </div>
      <div
        ref={box}
        className={`obs-canvas ${fading ? 'obs-canvas-fade' : ''}`}
        onPointerMove={pointerMove}
        onPointerUp={() => { drag.current = null; }}
      >
        {layers.length === 0 && <div className="obs-canvas-empty">{empty}</div>}
        {layers.map((layer) => {
          const source = studio.sources.find((item) => item.id === layer.sourceId);
          if (!source || layer.visible === false) return null;
          const selected = interactive && studio.selectedSourceId === layer.sourceId;
          return (
            <div
              key={layer.sourceId}
              className={`obs-hit ${selected ? 'obs-hit-on' : ''} ${layer.locked ? 'obs-hit-lock' : ''}`}
              style={layerStyle(layer)}
              onPointerDown={(event) => pointerDown(event, layer, 'move')}
              onContextMenu={(event) => {
                if (!interactive) return;
                event.preventDefault();
                studio.setSelectedSourceId(layer.sourceId);
                const menu = new CustomEvent('freq-video-menu', { detail: { x: event.clientX, y: event.clientY, sourceId: layer.sourceId } });
                window.dispatchEvent(menu);
              }}
            >
              <LayerBody studio={studio} source={source} style={{ left: 0, top: 0, width: '100%', height: '100%', position: 'absolute' }} />
              {selected && !layer.locked && (
                <button type="button" className="obs-resize" aria-label="Resize" onPointerDown={(event) => pointerDown(event, layer, 'resize')} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export type VideoScreenProps = {
  studio: VideoStudio;
  stationTitle: string;
  setStationTitle: (value: string) => void;
  accent: string;
  setAccent: (value: string) => void;
  mirror?: boolean;
};

export function VideoScreen(props: VideoScreenProps) {
  const { studio } = props;
  const [bug, setBug] = useState<ShowBug>(readShowBug);
  const [menu, setMenu] = useState<{ x: number; y: number; sourceId: string } | null>(null);
  const [draft, setDraft] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const fileKind = useRef<'image' | 'video'>('image');
  const scene = studio.activeScene;
  const selected = studio.sources.find((item) => item.id === studio.selectedSourceId) ?? null;
  const selectedLayer = scene?.layers.find((layer) => layer.sourceId === selected?.id);

  useEffect(() => subscribeShowBug(setBug), []);

  useEffect(() => {
    const open = (event: Event) => {
      const detail = (event as CustomEvent<{ x: number; y: number; sourceId: string }>).detail;
      setMenu(detail);
    };
    const close = () => setMenu(null);
    window.addEventListener('freq-video-menu', open);
    window.addEventListener('pointerdown', close);
    return () => {
      window.removeEventListener('freq-video-menu', open);
      window.removeEventListener('pointerdown', close);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
      if (event.key === 'n' || event.key === 'N') {
        event.preventDefault();
        const index = studio.scenes.findIndex((item) => item.id === studio.activeSceneId);
        const next = studio.scenes[(index + 1) % studio.scenes.length];
        if (next) studio.setActiveSceneId(next.id);
      }
      if (event.key === 't' || event.key === 'T') {
        event.preventDefault();
        studio.transition();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [studio]);

  const addKind = (kind: 'camera' | 'display' | 'window') => {
    void studio.addSource(kind);
  };

  return (
    <div className="video-studio">
      <div className="obs-layout">
        <section className="obs-col">
          <div className="obs-col-head">
            <b>Scenes</b>
            <button type="button" className="btn btn-sm" onClick={studio.addScene}>Add</button>
          </div>
          <ul className="obs-list">
            {studio.scenes.map((item, index) => (
              <li key={item.id} className={`obs-item ${item.id === studio.activeSceneId ? 'obs-item-on' : ''}`}>
                <button type="button" className="obs-item-main" onClick={() => studio.setActiveSceneId(item.id)}>
                  <span className="obs-item-name">{item.name}</span>
                  {item.id === studio.activeSceneId && <span className="dim">{BROADCAST.preview}</span>}
                  {item.id === studio.liveSceneId && <span className="dim">Program</span>}
                </button>
                <button type="button" className="icon-btn" title="Move up" onClick={() => studio.reorderScene(item.id, -1)} disabled={index === 0}>↑</button>
                <button type="button" className="icon-btn" title="Duplicate" onClick={() => studio.duplicateScene(item.id)}>⧉</button>
                <button type="button" className="icon-btn danger" title="Delete" disabled={studio.scenes.length < 2} onClick={() => studio.removeScene(item.id)}>✕</button>
              </li>
            ))}
          </ul>
          {scene && (
            <label className="field">
              <span>Scene name</span>
              <input className="input" value={scene.name} onChange={(event) => studio.renameScene(scene.id, event.target.value)} />
            </label>
          )}
        </section>

        <section className="obs-stage">
          <div className="obs-monitors">
            <Canvas
              studio={studio}
              label={BROADCAST.preview}
              live={false}
              sceneName={studio.activeSceneName}
              layers={scene?.layers ?? []}
              interactive
              empty="Add a source. Drag it on Preview. Transition sends this picture to Program."
            />
            <div className="obs-transition">
              <button type="button" className="btn btn-go" onClick={studio.transition}>Transition</button>
              <div className="row">
                <button type="button" className={`btn btn-sm ${studio.transitionMode === 'cut' ? 'btn-on' : ''}`} onClick={() => studio.setTransitionMode('cut')}>Cut</button>
                <button type="button" className={`btn btn-sm ${studio.transitionMode === 'fade' ? 'btn-on' : ''}`} onClick={() => studio.setTransitionMode('fade')}>Fade</button>
              </div>
              <span className="hint">N next scene · T transition</span>
            </div>
            <Canvas
              studio={studio}
              label="Program"
              live
              sceneName={studio.liveSceneName}
              layers={studio.liveScene?.layers ?? []}
              interactive={false}
              fading={studio.fading}
              empty="Nothing is on Program yet. Build it on Preview, then Transition."
            />
          </div>
          <ShowTicker text={[bug.title || props.stationTitle, bug.subtitle].filter(Boolean).join(' · ')} />
        </section>

        <section className="obs-col">
          <div className="obs-col-head">
            <b>Sources</b>
          </div>
          <div className="obs-add">
            <button type="button" className="btn btn-sm" onClick={() => addKind('camera')}>Camera</button>
            <button type="button" className="btn btn-sm" onClick={() => addKind('display')}>Display</button>
            <button type="button" className="btn btn-sm" onClick={() => addKind('window')}>Window</button>
            <button type="button" className="btn btn-sm" onClick={() => studio.addText(draft || 'Title')}>Text</button>
            <button type="button" className="btn btn-sm" onClick={() => { fileKind.current = 'image'; fileRef.current?.click(); }}>Image</button>
            <button type="button" className="btn btn-sm" onClick={() => { fileKind.current = 'video'; fileRef.current?.click(); }}>Video</button>
            <button type="button" className="btn btn-sm" onClick={() => studio.addColor('#111111')}>Color</button>
            <button type="button" className="btn btn-sm" onClick={() => studio.addBrowser(draft || 'https://')}>Browser</button>
          </div>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept="image/*,video/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void studio.addFile(fileKind.current, file);
            }}
          />
          <ul className="obs-list">
            {(scene?.layers ?? []).slice().reverse().map((layer) => {
              const source = studio.sources.find((item) => item.id === layer.sourceId);
              if (!source) return null;
              const missing = !layerReady(studio, source);
              return (
                <li key={layer.sourceId} className={`obs-item ${studio.selectedSourceId === source.id ? 'obs-item-on' : ''}`}>
                  <button type="button" className="obs-item-main" onClick={() => studio.setSelectedSourceId(source.id)}>
                    <span className={`obs-kind obs-kind-${source.kind}`}>{KIND_LABEL[source.kind]}</span>
                    <span className="obs-item-name">{source.name}</span>
                    {!layer.visible && <span className="dim">Hidden</span>}
                    {layer.locked && <span className="dim">Locked</span>}
                    {missing && <span className="dim">Missing</span>}
                  </button>
                </li>
              );
            })}
            {(scene?.layers.length ?? 0) === 0 && <li className="row-empty">This scene has no sources.</li>}
          </ul>
          {selected && selectedLayer && scene && (
            <div className="stack">
              <label className="field">
                <span>Name</span>
                <input className="input" value={selected.name} onChange={(event) => studio.updateSource(selected.id, { name: event.target.value })} />
              </label>
              {selected.kind === 'text' && (
                <label className="field">
                  <span>Line</span>
                  <textarea className="input" value={selected.text ?? ''} onChange={(event) => studio.updateSource(selected.id, { text: event.target.value.slice(0, 240) })} />
                </label>
              )}
              {selected.kind === 'browser' && (
                <label className="field">
                  <span>Address</span>
                  <input className="input" value={selected.url ?? ''} onChange={(event) => studio.updateSource(selected.id, { url: event.target.value.slice(0, 400) })} />
                </label>
              )}
              {selected.kind === 'color' && (
                <label className="field">
                  <span>Color</span>
                  <input className="input color" type="color" value={selected.color || '#111111'} onChange={(event) => studio.updateSource(selected.id, { color: event.target.value })} />
                </label>
              )}
              <label className="field">
                <span>Opacity {Math.round(selectedLayer.opacity)}</span>
                <input className="hslider" type="range" min={0} max={100} value={selectedLayer.opacity} onChange={(event) => studio.updateLayer(scene.id, selected.id, { opacity: Number(event.target.value) })} />
              </label>
              <label className="field">
                <span>Crop top {selectedLayer.crop.top}</span>
                <input className="hslider" type="range" min={0} max={80} value={selectedLayer.crop.top} onChange={(event) => studio.updateLayer(scene.id, selected.id, { crop: { ...selectedLayer.crop, top: Number(event.target.value) } })} />
              </label>
              <div className="row">
                <button type="button" className="btn btn-sm" onClick={() => studio.setLayerVisible(scene.id, selected.id, !selectedLayer.visible)}>{selectedLayer.visible ? 'Hide' : 'Show'}</button>
                <button type="button" className="btn btn-sm" onClick={() => studio.updateLayer(scene.id, selected.id, { locked: !selectedLayer.locked })}>{selectedLayer.locked ? 'Unlock' : 'Lock'}</button>
                <button type="button" className="btn btn-sm" onClick={() => studio.moveLayer(scene.id, selected.id, 1)}>Front</button>
                <button type="button" className="btn btn-sm" onClick={() => studio.moveLayer(scene.id, selected.id, -1)}>Back</button>
              </div>
            </div>
          )}
          <label className="field">
            <span>Output</span>
            <select className="input select" value={studio.outputWidth} onChange={(event) => studio.setOutputWidth(Number(event.target.value))}>
              <option value={1920}>1920×1080</option>
              <option value={1280}>1280×720</option>
            </select>
          </label>
          {studio.error && <p className="hint">{studio.error}</p>}
          <p className="hint">Preview is what you are building. Program is what the team sees in rehearsal and what listeners see on air. Audio from a source shows up on the Sound board.</p>
        </section>
      </div>
      {menu && scene && (
        <div className="obs-menu" style={{ left: menu.x, top: menu.y }} onPointerDown={(event) => event.stopPropagation()}>
          <button type="button" onClick={() => { const source = studio.sources.find((item) => item.id === menu.sourceId); const name = window.prompt('Name', source?.name || '') ?? ''; if (name.trim()) studio.renameSource(menu.sourceId, name.trim()); setMenu(null); }}>Rename</button>
          <button type="button" onClick={() => { studio.moveLayer(scene.id, menu.sourceId, 1); setMenu(null); }}>Bring forward</button>
          <button type="button" onClick={() => { studio.moveLayer(scene.id, menu.sourceId, -1); setMenu(null); }}>Send backward</button>
          <button type="button" onClick={() => { studio.updateLayer(scene.id, menu.sourceId, { x: 4, y: 4, w: 40, h: 40, crop: { top: 0, right: 0, bottom: 0, left: 0 } }); setMenu(null); }}>Reset transform</button>
          <button type="button" onClick={() => { const layer = scene.layers.find((item) => item.sourceId === menu.sourceId); studio.updateLayer(scene.id, menu.sourceId, { locked: !layer?.locked }); setMenu(null); }}>Lock</button>
          <button type="button" onClick={() => { studio.removeSource(menu.sourceId); setMenu(null); }}>Remove</button>
        </div>
      )}
    </div>
  );
}

export function MirrorVideo() {
  const [snap, setSnap] = useState<StudioSnapshot | null>(null);
  const [seen, setSeen] = useState(0);
  const [now, setNow] = useState(Date.now());

  useEffect(() => subscribeStudio((message) => {
    if (message.kind !== 'snapshot') return;
    setSnap(message.snapshot);
    setSeen(Date.now());
  }), []);

  useEffect(() => {
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  if (!snap || now - seen > 2500) {
    return (
      <div className="shell">
        <header className="topbar"><b>FREQ VIDEO STUDIO</b></header>
        <main className="workspace"><div className="notice">Waiting for the main Studio window.</div></main>
      </div>
    );
  }

  const scene = snap.videoScenes.find((item) => item.id === snap.activeSceneId) ?? snap.videoScenes[0];
  const program = {
    id: snap.liveSceneId,
    name: snap.liveSceneName,
    layers: snap.programLayers ?? [],
  };
  const studio = {
    sources: snap.videoSources,
    scenes: snap.videoScenes,
    activeSceneId: snap.activeSceneId,
    activeScene: scene,
    activeSceneName: snap.activeSceneName,
    liveSceneId: snap.liveSceneId,
    liveScene: program,
    liveSceneName: snap.liveSceneName,
    selectedSourceId: snap.selectedSourceId,
    pendingSlots: {},
    transitionMode: 'cut' as const,
    fading: false,
    outputWidth: 1920,
    outputHeight: 1080,
    setSelectedSourceId: (id: string | null) => publishCommand({ type: 'videoSelectSource', id }),
    setActiveSceneId: (id: string) => publishCommand({ type: 'setActiveSceneId', value: id }),
    setTransitionMode: (mode: 'cut' | 'fade') => publishCommand({ type: 'videoTransitionMode', mode }),
    setOutputWidth: (width: number) => publishCommand({ type: 'videoOutput', width }),
    error: '',
    setError: () => undefined,
    addSource: async (kind: 'camera' | 'display' | 'window') => {
      publishCommand({ type: 'videoAddSource', kind });
      return null;
    },
    addText: (text: string) => { publishCommand({ type: 'videoAddText', text }); return null; },
    addColor: (color: string) => { publishCommand({ type: 'videoAddColor', color }); return ''; },
    addBrowser: (url: string) => { publishCommand({ type: 'videoAddBrowser', url }); return null; },
    addFile: async () => null,
    updateSource: (id: string, patch: { name?: string; text?: string; color?: string; url?: string }) => publishCommand({ type: 'videoUpdateSource', id, patch }),
    updateLayer: () => undefined,
    removeSource: (id: string) => publishCommand({ type: 'videoRemoveSource', id }),
    renameSource: (id: string, name: string) => publishCommand({ type: 'videoRenameSource', id, name }),
    addScene: () => publishCommand({ type: 'videoAddScene' }),
    duplicateScene: (id: string) => publishCommand({ type: 'videoDuplicateScene', id }),
    reorderScene: (id: string, direction: -1 | 1) => publishCommand({ type: 'videoReorderScene', id, direction }),
    removeScene: (id: string) => publishCommand({ type: 'videoRemoveScene', id }),
    renameScene: (id: string, name: string) => publishCommand({ type: 'videoRenameScene', id, name }),
    setLayerVisible: (sceneId: string, sourceId: string, visible: boolean) => publishCommand({ type: 'videoSetLayerVisible', sceneId, sourceId, visible }),
    moveLayer: (sceneId: string, sourceId: string, direction: -1 | 1) => publishCommand({ type: 'videoMoveLayer', sceneId, sourceId, direction }),
    transition: () => publishCommand({ type: 'videoTransition' }),
    clearSlot: () => undefined,
    toggleSourceInActiveScene: () => undefined,
    getStream: () => null,
    getMediaUrl: () => null,
    hasLiveVideo: () => snap.cameraOn,
    streamRevision: 0,
    applyRemote: () => undefined,
    snapshot: () => ({ sources: snap.videoSources, scenes: snap.videoScenes, activeSceneId: snap.activeSceneId, liveSceneId: snap.liveSceneId }),
  } as VideoStudio;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">F</span><div><b>FREQ VIDEO STUDIO</b><small>Pop out</small></div></div>
      </header>
      <main className="workspace">
        <VideoScreen mirror studio={studio} stationTitle={snap.stationTitle} setStationTitle={(value) => publishCommand({ type: 'setStationTitle', value })} accent={snap.accent} setAccent={(value) => publishCommand({ type: 'setAccent', value })} />
      </main>
    </div>
  );
}
