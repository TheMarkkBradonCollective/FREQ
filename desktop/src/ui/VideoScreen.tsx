import React, { useEffect, useState } from 'react';
import type { StudioSnapshot } from '../studioBus';
import { publishCommand, subscribeStudio } from '../studioBus';
import { Dock, Switch } from './Dock';

export type VideoScreenProps = {
  premiumHost: boolean;
  setPremiumHost: (value: boolean) => void;
  cameraOn: boolean;
  setCameraOn: (value: boolean) => void;
  stationTitle: string;
  setStationTitle: (value: string) => void;
  accent: string;
  setAccent: (value: string) => void;
  cameraRef?: React.RefObject<HTMLVideoElement | null>;
  mirror?: boolean;
};

export function VideoScreen(props: VideoScreenProps) {
  return (
    <div className="video-screen">
      <Dock title="Premium video · station look">
        <div className="stack">
          <div className="notice">
            Camera and station design live on this screen. Every listener still hears the audio on WiFi; only premium members on the website watch the video and branded station.
          </div>
          {props.mirror && (
            <div className="notice">
              The live camera preview stays on the main Studio window on the Video tab. These controls still drive what premium listeners see.
            </div>
          )}
          <Switch checked={props.premiumHost} onChange={props.setPremiumHost} label="Premium video for listeners" />
          {props.premiumHost && (
            <div className="video-layout">
              <div className="stack video-controls">
                <label className="field">
                  <span>Station title</span>
                  <input className="input" value={props.stationTitle} onChange={(event) => props.setStationTitle(event.target.value)} />
                </label>
                <label className="field">
                  <span>Accent color</span>
                  <input className="input color" type="color" value={props.accent} onChange={(event) => props.setAccent(event.target.value)} />
                </label>
                <div className="row">
                  <button type="button" className={`btn ${props.cameraOn ? 'btn-on' : ''}`} onClick={() => props.setCameraOn(!props.cameraOn)}>
                    {props.cameraOn ? 'Camera on' : 'Add camera'}
                  </button>
                  {props.cameraOn && (
                    <button type="button" className="btn" onClick={() => props.setCameraOn(false)}>Stop camera</button>
                  )}
                </div>
                <p className="dim video-hint">Use a webcam or OBS virtual camera. Frame yourself like a Twitch stream — audio still comes from the DJ and production mix.</p>
              </div>
              <div className="station-preview station-preview-lg" style={{ borderColor: props.accent }}>
                {props.cameraRef ? (
                  <video ref={props.cameraRef} muted playsInline className={props.cameraOn ? '' : 'video-off'} />
                ) : (
                  <div className="dim">Open the Video tab on the main Studio window for the live preview.</div>
                )}
                {!props.cameraOn && props.cameraRef && <div className="video-placeholder">Camera off</div>}
                <strong style={{ color: props.accent }}>{props.stationTitle.trim() || 'My Station'}</strong>
              </div>
            </div>
          )}
          {!props.premiumHost && (
            <p className="dim">Turn on premium video when you are ready to send a camera feed and custom station page to paying listeners.</p>
          )}
        </div>
      </Dock>
    </div>
  );
}

/** Second window for booth video controls. Camera capture stays on the main Studio window. */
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
        <main className="workspace"><div className="notice">Waiting for the main Studio window. Leave FREQ Studio open on the Video tab for the camera preview.</div></main>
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
        <span className="dim">{snap.cameraOn ? 'Camera on' : 'Camera off'} · {snap.stationTitle}</span>
      </header>
      <main className="workspace">
        <VideoScreen
          mirror
          premiumHost={snap.premiumHost}
          setPremiumHost={(value) => publishCommand({ type: 'setPremiumHost', value })}
          cameraOn={snap.cameraOn}
          setCameraOn={(value) => publishCommand({ type: 'setCameraOn', value })}
          stationTitle={snap.stationTitle}
          setStationTitle={(value) => publishCommand({ type: 'setStationTitle', value })}
          accent={snap.accent}
          setAccent={(value) => publishCommand({ type: 'setAccent', value })}
        />
      </main>
      <footer className="statusbar">
        <span className={`sb-dot ${snap.cameraOn ? 'sb-live' : ''}`} />
        <span>Video screen · preview on main window</span>
      </footer>
    </div>
  );
}
