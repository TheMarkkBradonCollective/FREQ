import React, { useEffect, useRef, useState } from 'react';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import { readHostBase } from '../deskLink';
import { readShowBug, subscribeShowBug, type ShowBug } from '../showBug';
import type { VideoStudio } from '../video/useVideoStudio';
import { DockTabs } from './Dock';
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

function ProgramPreview({
  studio,
  accent,
  stationTitle,
}: {
  studio: VideoStudio;
  accent: string;
  stationTitle: string;
}) {
  const [bug, setBug] = useState(readShowBug);
  const scene = studio.activeScene;
  const layers = scene?.layers.filter((layer) => layer.visible) ?? [];
  const hasPicture = layers.some((layer) => studio.getStream(layer.sourceId));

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
        <span className="obs-program-label">Program</span>
        <span className="dim">{scene?.name ?? 'Scene'}</span>
      </div>
      <div className="obs-canvas" style={{ borderColor: accent }}>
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
        <div className="obs-brand" style={{ color: accent }}>
          <b>{bug.title.trim() || stationTitle.trim() || 'My Station'}</b>
          <ShowTicker text={bug.subtitle} />
        </div>
      </div>
    </div>
  );
}

function SourcesPanel({ studio }: { studio: VideoStudio }) {
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [pickCamera, setPickCamera] = useState('');
  const [pickMic, setPickMic] = useState('');

  useEffect(() => {
    const load = async () => {
      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        probe.getTracks().forEach((track) => track.stop());
      } catch {
        /* labels stay blank until a microphone is allowed */
      }
      const listed = await navigator.mediaDevices.enumerateDevices();
      setCameras(listed.filter((device) => device.kind === 'videoinput'));
      setMics(listed.filter((device) => device.kind === 'audioinput'));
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
        <select className="input select" value={pickMic} onChange={(event) => setPickMic(event.target.value)} aria-label="Microphone">
          <option value="">Default microphone</option>
          {mics.map((device) => (
            <option key={device.deviceId} value={device.deviceId}>{device.label || 'Microphone'}</option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => void studio.addSource('mic', pickMic || undefined, mics.find((device) => device.deviceId === pickMic)?.label || 'Microphone')}
        >
          + Mic
        </button>
      </div>
      {studio.error && <div className="notice obs-error">{studio.error}</div>}
      <ul className="obs-list">
        {studio.sources.length === 0 && (
          <li className="obs-empty">No sources yet. Add a camera, a display, or a microphone, then put it in the scene.</li>
        )}
        {studio.sources.map((source) => {
          const inScene = studio.activeScene?.layers.some((layer) => layer.sourceId === source.id);
          return (
            <li key={source.id} className={`obs-item ${studio.selectedSourceId === source.id ? 'obs-item-on' : ''}`}>
              <button type="button" className="obs-item-main" onClick={() => studio.setSelectedSourceId(source.id)}>
                <span className={`obs-kind obs-kind-${source.kind}`}>{source.kind === 'camera' ? 'CAM' : source.kind === 'mic' ? 'MIC' : 'DSP'}</span>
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
      <ProgramPreview studio={studio} accent={props.accent} stationTitle={props.stationTitle} />
      <div className="obs-dock">
        <DockTabs
          tabs={[
            { id: 'sources', label: 'Sources', badge: studio.sources.length || undefined, content: <SourcesPanel studio={studio} /> },
            { id: 'scenes', label: 'Scenes', badge: studio.scenes.length || undefined, content: <ScenesPanel studio={studio} /> },
          ]}
        />
      </div>
      <div className="obs-brand-bar">
        <p className="hint grow">The host sets the title and the ticker. This desk sets the picture and the accent color.</p>
        <label className="field">
          <span>Accent</span>
          <input className="input color" type="color" value={props.accent} onChange={(event) => props.setAccent(event.target.value)} />
        </label>
        {props.mirror && <span className="dim">Program preview stays on the main Video tab. These controls still drive the show.</span>}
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
      stationTitle={snap.stationTitle}
      setStationTitle={(value) => publishCommand({ type: 'setStationTitle', value })}
      accent={snap.accent}
      setAccent={(value) => publishCommand({ type: 'setAccent', value })}
    />
  );
}
