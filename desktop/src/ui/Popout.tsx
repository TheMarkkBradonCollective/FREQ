import React, { useEffect, useState } from 'react';
import { publishCommand, subscribeStudio, type StudioSnapshot } from '../studioBus';
import { writeExtended } from '../license/extended';
import { ProducerScreen } from './ProducerScreen';
import { SettingsScreen } from './SettingsScreen';
import { readAppRole } from '../appRole';
import { LiveScreen } from './LiveScreen';
import { AudiencePage, SoundPage } from './MergedScreens';
const PopoutDjTab = React.lazy(() => import('./PopoutDjTab').then((module) => ({ default: module.PopoutDjTab })));
const DjFallback = <div className="desk-popout-placeholder">Loading DJ desk…</div>;

const TITLE: Record<StudioSnapshot['screen'], string> = {
  live: 'Live',
  dj: 'DJ',
  sound: 'Sound',
  audience: 'Audience',
  crew: 'Station',
  settings: 'Settings',
};

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">F</span>
          <div>
            <b>FREQ STUDIO</b>
            <small>{title} · popped out</small>
          </div>
        </div>
        <div className="spacer" />
        <span className="dim">Follows the open tab on the main window.</span>
      </header>
      <main className="workspace">{children}</main>
    </div>
  );
}

function CurrentTab({ snap }: { snap: StudioSnapshot }) {
  if (snap.screen === 'dj') return <React.Suspense fallback={DjFallback}><PopoutDjTab /></React.Suspense>;
  if (snap.screen === 'live') {
    return (
      <Frame title="Live">
        <LiveScreen
          role={readAppRole()}
          extended={snap.extended}
          setExtended={(on) => writeExtended(on)}
          playlist={snap.playlist}
          addTitle={(title) => publishCommand({ type: 'addTitle', title })}
          moveTrack={(index, direction) => publishCommand({ type: 'moveTrack', index, direction })}
          removeTrack={(id) => publishCommand({ type: 'removeTrack', id })}
          channels={snap.channels}
          separateDj={snap.separateDj}
          live={snap.live}
          stopping={false}
          stationSince={snap.liveSince}
          status={snap.status}
          error={snap.error}
          source={snap.source}
          onGoOnAir={() => publishCommand({ type: 'goLive' })}
          onGoOffAir={() => publishCommand({ type: 'goLive' })}
        />
      </Frame>
    );
  }
  if (snap.screen === 'sound') {
    return (
      <Frame title="Sound">
        <SoundPage
          showMix
          showStream
          mix={{
            levels: snap.levels,
            separateDj: snap.separateDj,
            channels: snap.channels,
            captureId: snap.captureId,
            setCaptureId: (value) => publishCommand({ type: 'setCapture', value }),
            inputs: snap.inputs,
            refreshInputs: () => publishCommand({ type: 'refreshInputs' }),
            djMaster: snap.djMaster,
            setDjMaster: (value) => publishCommand({ type: 'setDjMaster', value }),
            streamMaster: snap.streamMaster,
            setStreamMaster: (value) => publishCommand({ type: 'setStreamMaster', value }),
            micGain: snap.micGain,
            setMicGain: (value) => publishCommand({ type: 'setMicGain', value }),
            micOn: snap.micOn,
            armMic: () => publishCommand({ type: 'armMic' }),
            channelTitles: snap.channelTitles,
            setChannelTitle: (index, value) => publishCommand({ type: 'setChannelTitle', index, value }),
            channelOn: snap.channelOn,
            setChannelOn: (index, value) => publishCommand({ type: 'setChannelOn', index, value }),
            source: snap.source,
            setSource: (value) => publishCommand({ type: 'setSource', value }),
            audioDevice: snap.audioDevice,
            setAudioDevice: (value) => publishCommand({ type: 'setAudioDevice', value }),
            devices: snap.devices,
            controllers: snap.controllers,
            wifiUrls: snap.wifiUrls,
          }}
          stream={{
            onHost: true,
            live: snap.live,
            status: snap.status,
            error: snap.error,
            wifiUrls: snap.wifiUrls,
            devices: snap.devices,
            controllers: snap.controllers,
            audioDevice: snap.audioDevice,
            setAudioDevice: (value) => publishCommand({ type: 'setAudioDevice', value }),
            source: snap.source,
            setSource: (value) => publishCommand({ type: 'setSource', value }),
          }}
        />
      </Frame>
    );
  }
  if (snap.screen === 'audience') {
    return (
      <Frame title="Audience">
        <AudiencePage showModeration showDigital />
      </Frame>
    );
  }
  if (snap.screen === 'crew') {
    return (
      <Frame title="Station">
        <ProducerScreen extended={snap.extended} />
      </Frame>
    );
  }
  return (
    <Frame title="Settings">
      <SettingsScreen role={readAppRole()} extended={snap.extended} setExtended={(on) => writeExtended(on)} />
    </Frame>
  );
}

type Props = {
  initialScreen?: StudioSnapshot['screen'] | null;
};

/** Second window: the full tab that is open on the main window. */
export function Popout(props: Props) {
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

  const screen = snap?.screen ?? props.initialScreen ?? 'live';

  useEffect(() => {
    document.title = `FREQ — ${TITLE[screen]}`;
  }, [screen]);

  if (props.initialScreen === 'dj' && !snap) {
    return <React.Suspense fallback={DjFallback}><PopoutDjTab /></React.Suspense>;
  }

  if (!snap || now - seen > 2500) {
    return (
      <div className="shell">
        <header className="topbar"><b>FREQ STUDIO</b></header>
        <main className="workspace"><div className="desk-popout-placeholder">Waiting for the main window. Keep FREQ Studio open.</div></main>
      </div>
    );
  }

  return <CurrentTab snap={{ ...snap, screen: snap.screen ?? props.initialScreen ?? 'live' }} />;
}
