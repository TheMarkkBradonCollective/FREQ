import React, { useEffect, useRef, useState } from 'react';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import { readHostBase } from '../deskLink';
import { readShowBug, subscribeShowBug, type ShowBug } from '../showBug';
import type { VideoStudio } from '../video/useVideoStudio';
import { readAppRole } from '../appRole';
import { previewLayers } from '../video/layers';
import type { SceneLayer, SourceKind } from '../video/types';
import { DockTabs } from './Dock';
import { MicRack } from './MicRack';
import { ShowTicker } from './ShowTicker';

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

function layerBox(layer: SceneLayer): React.CSSProperties {
  return { left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.w}%`, height: `${layer.h}%` };
}

function pageUrl(url: string) {
  const trimmed = url.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function layerReady(studio: VideoStudio, layer: SceneLayer) {
  const source = studio.sources.find((item) => item.id === layer.sourceId);
  if (!source) return false;
  if (source.kind === 'camera' || source.kind === 'display') return Boolean(studio.getStream(source.id));
  if (source.kind === 'image' || source.kind === 'video') return Boolean(studio.getMediaUrl(source.id));
  if (source.kind === 'text') return Boolean((source.text || source.name).trim());
  if (source.kind === 'color') return Boolean(source.color);
  return Boolean(source.url);
}

function LayerView({ studio, layer }: { studio: VideoStudio; layer: SceneLayer }) {
  const source = studio.sources.find((item) => item.id === layer.sourceId);
  if (!source || !layerReady(studio, layer)) return null;
  const style = layerBox(layer);
  if (source.kind === 'camera' || source.kind === 'display') {
    return <SourceVideo stream={studio.getStream(source.id)} className="obs-layer" style={style} />;
  }
  if (source.kind === 'video') {
    return <FileVideo url={studio.getMediaUrl(source.id) ?? ''} className="obs-layer" style={style} />;
  }
  if (source.kind === 'image') {
    return <img src={studio.getMediaUrl(source.id) ?? ''} alt="" className="obs-layer obs-layer-image" style={style} />;
  }
  if (source.kind === 'text') {
    return (
      <div className="obs-layer obs-layer-text" style={style}>
        {source.text || source.name}
      </div>
    );
  }
  if (source.kind === 'color') {
    return <div className="obs-layer obs-layer-color" style={{ ...style, background: source.color || '#111111' }} />;
  }
  return <iframe className="obs-layer obs-layer-browser" style={style} src={pageUrl(source.url || '')} title={source.name} />;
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

function PictureCanvas({
  studio,
  accent,
  stationTitle,
  label,
  live,
  sceneName,
  layers,
  empty,
}: {
  studio: VideoStudio;
  accent: string;
  stationTitle: string;
  label: string;
  live: boolean;
  sceneName: string;
  layers: SceneLayer[];
  empty: string;
}) {
  const [bug, setBug] = useState(readShowBug);
  const visible = layers.filter((layer) => layer.visible);
  const hasPicture = visible.some((layer) => layerReady(studio, layer));

  useEffect(() => subscribeShowBug(setBug), []);

  useEffect(() => {
    const pull = () => {
      void fetch(`${readHostBase()}/api/show`)
        .then((response) => (response.ok ? response.json() : null))
        .then((data: ShowBug | null) => {
          if (data && typeof data.title === 'string') setBug({ title: data.title, subtitle: data.subtitle ?? '' });
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="obs-program-wrap">
      <div className="obs-program-head">
        <span className={`obs-program-label ${live ? 'obs-live-label' : 'obs-preview-label'}`}>{label}</span>
        <span className="dim">{sceneName}</span>
      </div>
      <div className="obs-canvas" style={{ borderColor: live ? '#ff5a5a' : accent }}>
        {!hasPicture && <div className="obs-canvas-empty">{empty}</div>}
        {visible.map((layer) => (
          <LayerView key={layer.sourceId} studio={studio} layer={layer} />
        ))}
        <div className="obs-brand" style={{ color: accent }}>
          <b>{bug.title.trim() || stationTitle.trim() || 'My Station'}</b>
          <ShowTicker text={bug.subtitle} />
        </div>
      </div>
    </div>
  );
}

const LIBRARY: Record<SourceKind, { mark: string; hint: string; empty: string; add: string }> = {
  camera: {
    mark: 'CAM',
    hint: 'Cameras stay in this list. Select one for the preview scene, then Transition to put it on Live.',
    empty: 'No cameras yet. Add one, select it, then Transition.',
    add: '+ Camera',
  },
  display: {
    mark: 'DSP',
    hint: 'Displays stay in this list. Select one for the preview scene, then Transition to put it on Live.',
    empty: 'No displays yet. Add one, select it, then Transition.',
    add: '+ Display',
  },
  text: {
    mark: 'TXT',
    hint: 'Text sits on top of the picture, above the station title. Add a line, select it, then Transition.',
    empty: 'No text yet. Add a line, select it, then Transition.',
    add: '+ Text',
  },
  image: {
    mark: 'IMG',
    hint: 'Images sit on top of the picture. Add one, select it, then Transition.',
    empty: 'No images yet. Add one, select it, then Transition.',
    add: '+ Image',
  },
  video: {
    mark: 'VID',
    hint: 'A video file fills the picture and keeps any text or images. Add one, select it, then Transition.',
    empty: 'No videos yet. Add one, select it, then Transition.',
    add: '+ Video',
  },
  color: {
    mark: 'CLR',
    hint: 'A color fills the picture and keeps any text or images. Pick one, select it, then Transition.',
    empty: 'No colors yet. Add one, select it, then Transition.',
    add: '+ Color',
  },
  browser: {
    mark: 'WEB',
    hint: 'A web page fills the picture and keeps any text or images. Add the address, select it, then Transition.',
    empty: 'No pages yet. Add an address, select it, then Transition.',
    add: '+ Page',
  },
};

function SourceLibrary({ studio, kind, mirror }: { studio: VideoStudio; kind: SourceKind; mirror?: boolean }) {
  const meta = LIBRARY[kind];
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [pickCamera, setPickCamera] = useState('');
  const [draft, setDraft] = useState(kind === 'color' ? '#1d4e89' : '');
  const fileRef = useRef<HTMLInputElement>(null);
  const sources = studio.sources.filter((source) => source.kind === kind);
  const selected = sources.find((source) => source.id === studio.selectedSourceId) ?? null;
  const onLive = new Set((studio.liveScene?.layers ?? []).map((layer) => layer.sourceId));

  useEffect(() => {
    if (kind !== 'camera') return;
    const load = async () => {
      const listed = await navigator.mediaDevices.enumerateDevices();
      setCameras(listed.filter((device) => device.kind === 'videoinput'));
    };
    void load();
    navigator.mediaDevices.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', load);
  }, [kind]);

  const addDraft = () => {
    if (kind === 'text') studio.addText(draft);
    if (kind === 'browser') studio.addBrowser(draft);
    if (kind === 'color') studio.addColor(draft);
    if (kind !== 'color') setDraft('');
  };

  return (
    <div className="obs-panel-body">
      <p className="hint">{meta.hint}</p>
      <div className="obs-toolbar">
        {kind === 'camera' && (
          <select className="input select" value={pickCamera} onChange={(event) => setPickCamera(event.target.value)} aria-label="Camera device">
            <option value="">Default camera</option>
            {cameras.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>{device.label || 'Camera'}</option>
            ))}
          </select>
        )}
        {(kind === 'text' || kind === 'browser') && (
          <input
            className="input grow"
            value={draft}
            placeholder={kind === 'text' ? 'Line of text' : 'https://'}
            aria-label={kind === 'text' ? 'Line of text' : 'Page address'}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') addDraft();
            }}
          />
        )}
        {kind === 'color' && (
          <input className="input color" type="color" value={draft} aria-label="Plate color" onChange={(event) => setDraft(event.target.value)} />
        )}
        {(kind === 'image' || kind === 'video') && !mirror && (
          <input
            ref={fileRef}
            type="file"
            hidden
            accept={kind === 'image' ? 'image/*' : 'video/*'}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void studio.addFile(kind, file);
            }}
          />
        )}
        {kind === 'camera' || kind === 'display' ? (
          <button type="button" className="btn btn-sm" onClick={() => void studio.addSource(kind, kind === 'camera' ? pickCamera || undefined : undefined)}>
            {meta.add}
          </button>
        ) : kind === 'image' || kind === 'video' ? (
          mirror ? (
            <span className="hint">Add {kind === 'image' ? 'images' : 'videos'} on the main Video tab. This screen can still select them and Transition.</span>
          ) : (
            <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>{meta.add}</button>
          )
        ) : (
          <button type="button" className="btn btn-sm" onClick={addDraft}>{meta.add}</button>
        )}
        <button type="button" className="btn btn-go btn-sm" onClick={studio.transition}>Transition</button>
      </div>
      {studio.error && <div className="notice obs-error">{studio.error}</div>}
      <ul className="obs-list">
        {sources.length === 0 && <li className="obs-empty">{meta.empty}</li>}
        {sources.map((source) => (
          <li key={source.id} className={`obs-item ${studio.selectedSourceId === source.id ? 'obs-item-on' : ''}`}>
            <button type="button" className="obs-item-main" onClick={() => studio.setSelectedSourceId(source.id)}>
              <span className={`obs-kind obs-kind-${source.kind}`}>{meta.mark}</span>
              <span className="obs-item-name">{source.name}</span>
              {onLive.has(source.id) && <span className="dim">Live</span>}
            </button>
            <button type="button" className="icon-btn danger" title="Remove" onClick={() => studio.removeSource(source.id)}>✕</button>
          </li>
        ))}
      </ul>
      {selected && (
        <div className="obs-toolbar">
          <label className="field obs-rename grow">
            <span>Name</span>
            <input className="input" value={selected.name} onChange={(event) => studio.updateSource(selected.id, { name: event.target.value })} />
          </label>
          {selected.kind === 'text' && (
            <label className="field obs-rename grow">
              <span>Line</span>
              <textarea
                className="input obs-line"
                value={selected.text ?? ''}
                onChange={(event) => {
                  const text = event.target.value.slice(0, 240);
                  const name = selected.name === (selected.text ?? '').slice(0, 32) ? (text.slice(0, 32) || selected.name) : selected.name;
                  studio.updateSource(selected.id, { text, name });
                }}
              />
            </label>
          )}
          {selected.kind === 'color' && (
            <label className="field obs-rename">
              <span>Color</span>
              <input
                className="input color"
                type="color"
                value={selected.color || '#111111'}
                onChange={(event) => {
                  const color = event.target.value;
                  studio.updateSource(selected.id, { color, name: selected.name === selected.color ? color : selected.name });
                }}
              />
            </label>
          )}
          {selected.kind === 'browser' && (
            <label className="field obs-rename grow">
              <span>Address</span>
              <input
                className="input"
                value={selected.url ?? ''}
                onChange={(event) => {
                  const url = event.target.value.slice(0, 400);
                  const previous = (selected.url ?? '').replace(/^https?:\/\//i, '').slice(0, 42);
                  studio.updateSource(selected.id, { url, name: selected.name === previous ? url.replace(/^https?:\/\//i, '').slice(0, 42) || selected.name : selected.name });
                }}
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
}

function ScenesPanel({ studio }: { studio: VideoStudio }) {
  const scene = studio.activeScene;
  return (
    <div className="obs-panel-body obs-scenes">
      <div className="obs-scenes-col">
        <div className="obs-toolbar">
          <button type="button" className="btn btn-sm" onClick={studio.addScene}>+ Scene</button>
        </div>
        <ul className="obs-list obs-scene-list">
          {studio.scenes.map((item) => (
            <li key={item.id} className={`obs-item ${item.id === studio.activeSceneId ? 'obs-item-on' : ''}`}>
              <button type="button" className="obs-item-main" onClick={() => studio.setActiveSceneId(item.id)}>
                <span className="obs-item-name">{item.name}</span>
                {item.id === studio.activeSceneId && <span className="dim">Preview</span>}
                {item.id === studio.liveSceneId && <span className="dim">Live</span>}
              </button>
              {studio.scenes.length > 1 && (
                <button type="button" className="icon-btn danger" title="Delete scene" onClick={() => studio.removeScene(item.id)}>✕</button>
              )}
            </li>
          ))}
        </ul>
        {scene && (
          <label className="field obs-rename">
            <span>Scene name</span>
            <input className="input" value={scene.name} onChange={(event) => studio.renameScene(scene.id, event.target.value)} />
          </label>
        )}
      </div>
      <div className="obs-scenes-col">
        <div className="obs-subhead">On {scene?.name ?? 'scene'}</div>
        <ul className="obs-list">
          {!scene?.layers.length && <li className="obs-empty">Select a source from the tabs, then Transition. Text and images stay on top of the picture.</li>}
          {scene?.layers.map((layer, index) => {
            const source = studio.sources.find((item) => item.id === layer.sourceId);
            if (!source) return null;
            return (
              <li key={layer.sourceId} className="obs-item">
                <button type="button" className={`icon-btn t-mini ${layer.visible ? 'btn-on' : ''}`} title="Show in program" onClick={() => studio.setLayerVisible(scene.id, layer.sourceId, !layer.visible)}>
                  {layer.visible ? 'ON' : 'OFF'}
                </button>
                <span className="obs-item-name grow">{source.name}</span>
                <button type="button" className="icon-btn" disabled={index === 0} onClick={() => studio.moveLayer(scene.id, layer.sourceId, -1)} title="Move up">↑</button>
                <button type="button" className="icon-btn" disabled={index === scene.layers.length - 1} onClick={() => studio.moveLayer(scene.id, layer.sourceId, 1)} title="Move down">↓</button>
                <button type="button" className="icon-btn danger" onClick={() => studio.toggleSourceInActiveScene(layer.sourceId)} title="Remove from scene">✕</button>
              </li>
            );
          })}
        </ul>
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

function composedPreview(studio: VideoStudio): SceneLayer[] {
  const selected = studio.sources.find((source) => source.id === studio.selectedSourceId);
  return previewLayers(studio.activeScene?.layers ?? [], selected, studio.sources);
}

export function VideoScreen(props: VideoScreenProps) {
  const { studio } = props;
  const count = (kind: SourceKind) => studio.sources.filter((source) => source.kind === kind).length;
  const micDesk = readAppRole() === 'video' ? 'video' : 'host';
  return (
    <div className="video-studio">
      <div className="obs-monitors">
        <PictureCanvas
          studio={studio}
          accent={props.accent}
          stationTitle={props.stationTitle}
          label="Preview"
          live={false}
          sceneName={studio.activeSceneName}
          layers={composedPreview(studio)}
          empty="Select a source from the tabs below. Transition sends this picture to Live."
        />
        <div className="obs-transition">
          <button type="button" className="btn btn-go" onClick={studio.transition}>Transition</button>
          <span className="hint">Preview to Live</span>
        </div>
        <PictureCanvas
          studio={studio}
          accent={props.accent}
          stationTitle={props.stationTitle}
          label="Live"
          live
          sceneName={studio.liveSceneName}
          layers={studio.liveScene?.layers ?? []}
          empty="Nothing is live yet. Select a source and click Transition."
        />
      </div>
      <div className="obs-dock">
        <DockTabs
          tabs={[
            { id: 'scenes', label: 'Scenes', badge: studio.scenes.length || undefined, content: <ScenesPanel studio={studio} /> },
            { id: 'cameras', label: 'Cameras', badge: count('camera') || undefined, content: <SourceLibrary key="camera" studio={studio} kind="camera" mirror={props.mirror} /> },
            { id: 'displays', label: 'Displays', badge: count('display') || undefined, content: <SourceLibrary key="display" studio={studio} kind="display" mirror={props.mirror} /> },
            { id: 'text', label: 'Text', badge: count('text') || undefined, content: <SourceLibrary key="text" studio={studio} kind="text" mirror={props.mirror} /> },
            { id: 'images', label: 'Images', badge: count('image') || undefined, content: <SourceLibrary key="image" studio={studio} kind="image" mirror={props.mirror} /> },
            { id: 'videos', label: 'Videos', badge: count('video') || undefined, content: <SourceLibrary key="video" studio={studio} kind="video" mirror={props.mirror} /> },
            { id: 'color', label: 'Color', badge: count('color') || undefined, content: <SourceLibrary key="color" studio={studio} kind="color" mirror={props.mirror} /> },
            { id: 'browser', label: 'Browser', badge: count('browser') || undefined, content: <SourceLibrary key="browser" studio={studio} kind="browser" mirror={props.mirror} /> },
          ]}
        />
      </div>
      <div className="obs-brand-bar">
        <p className="hint grow">The host sets the title and the ticker. This desk sets the picture. Production has the master level for the sound, including the video microphone.</p>
        <label className="field">
          <span>Accent</span>
          <input className="input color" type="color" value={props.accent} onChange={(event) => props.setAccent(event.target.value)} />
        </label>
        {props.mirror && <span className="dim">Preview and Live stay on the main Video tab. These controls still drive the show.</span>}
      </div>
      {!props.mirror && (
        <MicRack desk={micDesk} teams={['video']} />
      )}
    </div>
  );
}

/** Second window for booth video controls. Capture runs on the main Studio window. */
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
        <header className="topbar"><b>FREQ STUDIO · VIDEO</b></header>
        <main className="workspace"><div className="notice">Waiting for the main Studio window. Open the Video tab there for the program preview.</div></main>
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">F</span>
          <div>
            <b>FREQ STUDIO</b>
            <small>Video screen</small>
          </div>
        </div>
        <div className="spacer" />
        <span className="dim">{snap.activeSceneName} · {snap.videoSourceCount} sources</span>
      </header>
      <main className="workspace">
        <VideoScreenMirror snap={snap} />
      </main>
      <footer className="statusbar">
        <span className={`sb-dot ${snap.cameraOn ? 'sb-live' : ''}`} />
        <span>Video monitor · program on main window</span>
      </footer>
    </div>
  );
}

/** Mirror uses commands only; program canvas stays on the main window. */
function VideoScreenMirror({ snap }: { snap: StudioSnapshot }) {
  const studioStub = {
    sources: snap.videoSources,
    scenes: snap.videoScenes,
    activeSceneId: snap.activeSceneId,
    activeScene: snap.videoScenes.find((scene) => scene.id === snap.activeSceneId) ?? snap.videoScenes[0],
    activeSceneName: snap.activeSceneName,
    liveSceneId: snap.liveSceneId,
    liveScene: snap.videoScenes.find((scene) => scene.id === snap.liveSceneId) ?? snap.videoScenes[0],
    liveSceneName: snap.liveSceneName,
    selectedSourceId: snap.selectedSourceId,
    setSelectedSourceId: (id: string | null) => publishCommand({ type: 'videoSelectSource', id }),
    setActiveSceneId: (id: string) => publishCommand({ type: 'setActiveSceneId', value: id }),
    error: '',
    setError: () => undefined,
    addSource: async (kind: 'camera' | 'display', deviceId?: string) => {
      publishCommand({ type: 'videoAddSource', kind, deviceId });
      return null;
    },
    addText: (text: string) => {
      publishCommand({ type: 'videoAddText', text });
      return null;
    },
    addColor: (color: string) => {
      publishCommand({ type: 'videoAddColor', color });
      return '';
    },
    addBrowser: (url: string) => {
      publishCommand({ type: 'videoAddBrowser', url });
      return null;
    },
    addFile: async () => null,
    updateSource: (id: string, patch: { name?: string; text?: string; color?: string; url?: string }) => {
      publishCommand({ type: 'videoUpdateSource', id, patch });
    },
    getMediaUrl: () => null,
    removeSource: (id: string) => publishCommand({ type: 'videoRemoveSource', id }),
    renameSource: (id: string, name: string) => publishCommand({ type: 'videoRenameSource', id, name }),
    addScene: () => publishCommand({ type: 'videoAddScene' }),
    removeScene: (id: string) => publishCommand({ type: 'videoRemoveScene', id }),
    renameScene: (id: string, name: string) => publishCommand({ type: 'videoRenameScene', id, name }),
    setLayerVisible: (sceneId: string, sourceId: string, visible: boolean) => publishCommand({ type: 'videoSetLayerVisible', sceneId, sourceId, visible }),
    moveLayer: (sceneId: string, sourceId: string, direction: -1 | 1) => publishCommand({ type: 'videoMoveLayer', sceneId, sourceId, direction }),
    toggleSourceInActiveScene: (sourceId: string) => publishCommand({ type: 'videoToggleSourceInScene', sourceId }),
    transition: () => publishCommand({ type: 'videoTransition' }),
    getStream: () => null,
    hasLiveVideo: () => snap.cameraOn,
    streamRevision: 0,
    applyRemote: () => undefined,
    snapshot: () => ({ sources: snap.videoSources, scenes: snap.videoScenes, activeSceneId: snap.activeSceneId, liveSceneId: snap.liveSceneId }),
  } as VideoStudio;

  return (
    <VideoScreen
      mirror
      studio={studioStub}
      stationTitle={snap.stationTitle}
      setStationTitle={(value) => publishCommand({ type: 'setStationTitle', value })}
      accent={snap.accent}
      setAccent={(value) => publishCommand({ type: 'setAccent', value })}
    />
  );
}
