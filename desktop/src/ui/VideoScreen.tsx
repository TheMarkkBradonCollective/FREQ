import React, { useEffect, useRef, useState } from 'react';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import { readHostBase } from '../deskLink';
import { readShowBug, subscribeShowBug, type ShowBug } from '../showBug';
import type { VideoStudio } from '../video/useVideoStudio';
import { readAppRole } from '../appRole';
import type { SceneLayer } from '../video/types';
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
  const hasPicture = visible.some((layer) => studio.getStream(layer.sourceId));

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
        {visible.map((layer) => {
          const stream = studio.getStream(layer.sourceId);
          const source = studio.sources.find((item) => item.id === layer.sourceId);
          if (!stream || !source) return null;
          return (
            <SourceVideo
              key={layer.sourceId}
              stream={stream}
              className="obs-layer"
              style={{
                left: `${layer.x}%`,
                top: `${layer.y}%`,
                width: `${layer.w}%`,
                height: `${layer.h}%`,
              }}
            />
          );
        })}
        <div className="obs-brand" style={{ color: accent }}>
          <b>{bug.title.trim() || stationTitle.trim() || 'My Station'}</b>
          <ShowTicker text={bug.subtitle} />
        </div>
      </div>
    </div>
  );
}

function SourceList({ studio, kind }: { studio: VideoStudio; kind: 'camera' | 'display' }) {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [pickCamera, setPickCamera] = useState('');
  const sources = studio.sources.filter((source) => source.kind === kind);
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

  return (
    <div className="obs-panel-body">
      <p className="hint">
        {kind === 'camera' ? 'Cameras' : 'Displays'} stay in this list. Select one for {studio.activeSceneName}, then click Transition to put it on Live.
      </p>
      <div className="obs-toolbar">
        {kind === 'camera' && (
          <select className="input select" value={pickCamera} onChange={(event) => setPickCamera(event.target.value)} aria-label="Camera device">
            <option value="">Default camera</option>
            {cameras.map((device) => (
              <option key={device.deviceId} value={device.deviceId}>{device.label || 'Camera'}</option>
            ))}
          </select>
        )}
        <button type="button" className="btn btn-sm" onClick={() => void studio.addSource(kind, kind === 'camera' ? pickCamera || undefined : undefined)}>
          {kind === 'camera' ? '+ Camera' : '+ Display'}
        </button>
        <button type="button" className="btn btn-go btn-sm" onClick={studio.transition}>Transition</button>
      </div>
      {studio.error && <div className="notice obs-error">{studio.error}</div>}
      <ul className="obs-list">
        {sources.length === 0 && (
          <li className="obs-empty">{kind === 'camera' ? 'No cameras yet. Add one, select it, then Transition.' : 'No displays yet. Add one, select it, then Transition.'}</li>
        )}
        {sources.map((source) => (
          <li key={source.id} className={`obs-item ${studio.selectedSourceId === source.id ? 'obs-item-on' : ''}`}>
            <button type="button" className="obs-item-main" onClick={() => studio.setSelectedSourceId(source.id)}>
              <span className={`obs-kind obs-kind-${source.kind}`}>{kind === 'camera' ? 'CAM' : 'DSP'}</span>
              <span className="obs-item-name">{source.name}</span>
              {onLive.has(source.id) && <span className="dim">Live</span>}
            </button>
            <button type="button" className="icon-btn danger" title="Remove" onClick={() => studio.removeSource(source.id)}>✕</button>
          </li>
        ))}
      </ul>
      {studio.selectedSourceId && sources.some((source) => source.id === studio.selectedSourceId) && (
        <label className="field obs-rename">
          <span>Name</span>
          <input
            className="input"
            value={sources.find((item) => item.id === studio.selectedSourceId)?.name ?? ''}
            onChange={(event) => studio.renameSource(studio.selectedSourceId!, event.target.value)}
          />
        </label>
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
          {!scene?.layers.length && <li className="obs-empty">Pick a camera or display, then Transition. That picture lands in this preview scene and goes Live.</li>}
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

function previewLayers(studio: VideoStudio): SceneLayer[] {
  const selected = studio.sources.find((source) => source.id === studio.selectedSourceId);
  if (selected && (selected.kind === 'camera' || selected.kind === 'display')) {
    return [{ sourceId: selected.id, visible: true, x: 0, y: 0, w: 100, h: 100 }];
  }
  return studio.activeScene?.layers ?? [];
}

export function VideoScreen(props: VideoScreenProps) {
  const { studio } = props;
  const cameras = studio.sources.filter((source) => source.kind === 'camera').length;
  const displays = studio.sources.filter((source) => source.kind === 'display').length;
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
          layers={previewLayers(studio)}
          empty="Select a camera or display, or choose a scene. Transition sends it to Live."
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
          empty="Nothing is live yet. Select a camera or display and click Transition."
        />
      </div>
      <div className="obs-dock">
        <DockTabs
          tabs={[
            { id: 'scenes', label: 'Scenes', badge: studio.scenes.length || undefined, content: <ScenesPanel studio={studio} /> },
            { id: 'cameras', label: 'Cameras', badge: cameras || undefined, content: <SourceList studio={studio} kind="camera" /> },
            { id: 'displays', label: 'Displays', badge: displays || undefined, content: <SourceList studio={studio} kind="display" /> },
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
    selectedSourceId: null,
    setSelectedSourceId: () => undefined,
    setActiveSceneId: (id: string) => publishCommand({ type: 'setActiveSceneId', value: id }),
    error: '',
    setError: () => undefined,
    addSource: async (kind: 'camera' | 'display' | 'mic', deviceId?: string) => {
      publishCommand({ type: 'videoAddSource', kind, deviceId });
      return null;
    },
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
