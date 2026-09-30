import React, { useEffect, useRef, useState } from 'react';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import type { VideoStudio } from '../video/useVideoStudio';
import { DockTabs, Switch } from './Dock';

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

function ProgramPreview({
  studio,
  accent,
  stationTitle,
  premiumHost,
}: {
  studio: VideoStudio;
  accent: string;
  stationTitle: string;
  premiumHost: boolean;
}) {
  const scene = studio.activeScene;
  const layers = scene?.layers.filter((layer) => layer.visible) ?? [];
  const hasPicture = layers.some((layer) => studio.getStream(layer.sourceId));

  return (
    <div className="obs-program-wrap">
      <div className="obs-program-head">
        <span className="obs-program-label">Program</span>
        <span className="dim">{scene?.name ?? 'Scene'}</span>
        {premiumHost && <span className="obs-premium-tag">Premium out</span>}
      </div>
      <div className="obs-canvas" style={{ borderColor: premiumHost ? accent : 'var(--line)' }}>
        {!hasPicture && <div className="obs-canvas-empty">Add a camera or display under Sources, then put it in this scene.</div>}
        {layers.map((layer) => {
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
        {premiumHost && (
          <div className="obs-brand" style={{ color: accent }}>
            {stationTitle.trim() || 'My Station'}
          </div>
        )}
      </div>
    </div>
  );
}

function SourcesPanel({ studio }: { studio: VideoStudio }) {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [pickCamera, setPickCamera] = useState('');

  useEffect(() => {
    const load = async () => {
      const listed = await navigator.mediaDevices.enumerateDevices();
      setCameras(listed.filter((device) => device.kind === 'videoinput'));
    };
    void load();
    navigator.mediaDevices.addEventListener?.('devicechange', load);
    return () => navigator.mediaDevices.removeEventListener?.('devicechange', load);
  }, []);

  return (
    <div className="obs-panel-body">
      <div className="obs-toolbar">
        <select className="input select" value={pickCamera} onChange={(event) => setPickCamera(event.target.value)} aria-label="Camera device">
          <option value="">Default camera</option>
          {cameras.map((device) => (
            <option key={device.deviceId} value={device.deviceId}>{device.label || 'Camera'}</option>
          ))}
        </select>
        <button type="button" className="btn btn-sm" onClick={() => void studio.addSource('camera', pickCamera || undefined)}>+ Camera</button>
        <button type="button" className="btn btn-sm" onClick={() => void studio.addSource('display')}>+ Display</button>
      </div>
      {studio.error && <div className="notice obs-error">{studio.error}</div>}
      <ul className="obs-list">
        {studio.sources.length === 0 && (
          <li className="obs-empty">No sources yet. Cameras and displays work like OBS — pick a screen, window, or webcam.</li>
        )}
        {studio.sources.map((source) => {
          const inScene = studio.activeScene?.layers.some((layer) => layer.sourceId === source.id);
          return (
            <li key={source.id} className={`obs-item ${studio.selectedSourceId === source.id ? 'obs-item-on' : ''}`}>
              <button type="button" className="obs-item-main" onClick={() => studio.setSelectedSourceId(source.id)}>
                <span className={`obs-kind obs-kind-${source.kind}`}>{source.kind === 'camera' ? 'CAM' : 'DSP'}</span>
                <span className="obs-item-name">{source.name}</span>
              </button>
              <button
                type="button"
                className={`icon-btn ${inScene ? 'btn-on' : ''}`}
                title={inScene ? 'Remove from scene' : 'Add to scene'}
                onClick={() => studio.toggleSourceInActiveScene(source.id)}
              >
                {inScene ? '✓' : '+'}
              </button>
              <button type="button" className="icon-btn danger" title="Remove source" onClick={() => studio.removeSource(source.id)}>✕</button>
            </li>
          );
        })}
      </ul>
      {studio.selectedSourceId && (
        <label className="field obs-rename">
          <span>Source name</span>
          <input
            className="input"
            value={studio.sources.find((item) => item.id === studio.selectedSourceId)?.name ?? ''}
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
                <span className="dim">{item.layers.length} src</span>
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
        <div className="obs-subhead">Sources in {scene?.name ?? 'scene'}</div>
        <ul className="obs-list">
          {!scene?.layers.length && <li className="obs-empty">Switch to Sources and add cameras or displays, or press + on a source to drop it in this scene.</li>}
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
  premiumHost: boolean;
  setPremiumHost: (value: boolean) => void;
  stationTitle: string;
  setStationTitle: (value: string) => void;
  accent: string;
  setAccent: (value: string) => void;
  mirror?: boolean;
};

export function VideoScreen(props: VideoScreenProps) {
  const { studio } = props;
  return (
    <div className="video-studio">
      <ProgramPreview studio={studio} accent={props.accent} stationTitle={props.stationTitle} premiumHost={props.premiumHost} />
      <div className="obs-dock">
        <DockTabs
          tabs={[
            { id: 'sources', label: 'Sources', badge: studio.sources.length || undefined, content: <SourcesPanel studio={studio} /> },
            { id: 'scenes', label: 'Scenes', badge: studio.scenes.length || undefined, content: <ScenesPanel studio={studio} /> },
          ]}
        />
      </div>
      <div className="obs-brand-bar">
        <Switch checked={props.premiumHost} onChange={props.setPremiumHost} label="Send video to premium listeners" />
        {props.premiumHost && (
          <>
            <label className="field grow">
              <span>Station title</span>
              <input className="input" value={props.stationTitle} onChange={(event) => props.setStationTitle(event.target.value)} />
            </label>
            <label className="field">
              <span>Accent</span>
              <input className="input color" type="color" value={props.accent} onChange={(event) => props.setAccent(event.target.value)} />
            </label>
          </>
        )}
        {props.mirror && <span className="dim">Program preview stays on the main Video tab. These controls still drive the show.</span>}
        {!props.premiumHost && (
          <span className="dim">WiFi listeners always hear the DJ mix. Turn this on when you want paying members on the website to see this program.</span>
        )}
      </div>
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
    selectedSourceId: null,
    setSelectedSourceId: () => undefined,
    setActiveSceneId: (id: string) => publishCommand({ type: 'setActiveSceneId', value: id }),
    error: '',
    setError: () => undefined,
    addSource: async (kind: 'camera' | 'display', deviceId?: string) => {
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
    getStream: () => null,
    hasLiveVideo: () => snap.cameraOn,
    streamRevision: 0,
    applyRemote: () => undefined,
    snapshot: () => ({ sources: snap.videoSources, scenes: snap.videoScenes, activeSceneId: snap.activeSceneId }),
  } as VideoStudio;

  return (
    <VideoScreen
      mirror
      studio={studioStub}
      premiumHost={snap.premiumHost}
      setPremiumHost={(value) => publishCommand({ type: 'setPremiumHost', value })}
      stationTitle={snap.stationTitle}
      setStationTitle={(value) => publishCommand({ type: 'setStationTitle', value })}
      accent={snap.accent}
      setAccent={(value) => publishCommand({ type: 'setAccent', value })}
    />
  );
}
