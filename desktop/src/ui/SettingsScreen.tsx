import React, { useEffect, useState } from 'react';
import { STUDIO_SIGN_IN_ROLES, studioRoleChosen, writeStudioRole, type AppRole } from '../appRole';
import { readHostBase } from '../deskLink';
import { writeExtended } from '../license/extended';
import { readStudioAccount, signOutStudioAccount, STUDIO_SESSION_ENDED_EVENT } from '../liveCatalog';
import { lastCheckLabel, UPDATE_READY_ON_AIR } from '../../../shared/updateState';
import { useUpdater } from '../updater';
import { useOnline } from '../offline';
import { savedTimeLabel, type FolderState } from '../dj/musicFolder';
import { Dock, Switch } from './Dock';
import { ShareLinks } from './ShareLinks';
import { isLiteMode, PERF_EVENT, readPerfSetting, setPerfSetting, systemInfo, type PerfSetting } from '../perf';
import { setLightsLevel, setLightsOn, type LightsLevel } from '../dj/lights';
import { useLightsLevel, useLightsOn } from './useLights';
import { AudioRoutingPanel } from './AudioRoutingPanel';

type Props = {
  role: AppRole;
  extended: boolean;
  setExtended: (on: boolean) => void;
  /** DJ and Sound send their mix. */
  onLink?: (deskId: string | null) => void;
  note?: string;
  folder?: FolderState;
  onPickFolder?: () => void;
  onRescanFolder?: () => void;
  canPickFolder?: boolean;
};

const SITE = 'https://freq.themarkkbrandoncollective.workers.dev';

export function SettingsScreen(props: Props) {
  const online = useOnline();
  const [account, setAccount] = useState(readStudioAccount);
  const updater = useUpdater();
  const busy = updater.state.phase === 'checking' || updater.state.phase === 'downloading';
  const [perf, setPerf] = useState<PerfSetting>(readPerfSetting);
  const [liteNow, setLiteNow] = useState(isLiteMode);
  const lightsOn = useLightsOn();
  const lightsLevel = useLightsLevel();
  const sys = systemInfo();
  useEffect(() => {
    const sync = () => { setPerf(readPerfSetting()); setLiteNow(isLiteMode()); };
    window.addEventListener(PERF_EVENT, sync);
    return () => window.removeEventListener(PERF_EVENT, sync);
  }, []);
  const pickPerf = (mode: PerfSetting) => {
    setPerfSetting(mode);
    setPerf(mode);
    setLiteNow(isLiteMode());
  };

  useEffect(() => {
    const refresh = () => setAccount(readStudioAccount());
    window.addEventListener(STUDIO_SESSION_ENDED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(STUDIO_SESSION_ENDED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const roleLabel = STUDIO_SIGN_IN_ROLES.find((item) => item.id === props.role)?.label || props.role;

  return (
    <div className="prod host-layout settings-screen">
      <div className="prod-main">
        <div className="page-head">
          <div>
            <p className="page-kicker">Settings</p>
            <h1>Keep it simple</h1>
            <p className="page-lede">Most people never need this screen. Your desk, sound and station link are remembered on this computer.</p>
          </div>
        </div>
        <Dock title="This desk">
          <div className="stack">
            <p className="hint">
              {studioRoleChosen() ? `This computer is set to the ${roleLabel} desk.` : 'No desk picked yet.'} Pick another desk if someone else takes this computer. The tabs change to match.
            </p>
            <div className="row">
              {STUDIO_SIGN_IN_ROLES.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  className={`btn ${role.id === props.role ? 'btn-on' : ''}`}
                  onClick={() => writeStudioRole(role.id)}
                >
                  {role.label}
                </button>
              ))}
            </div>
            {props.note && <p className="dim">{props.note}</p>}
          </div>
        </Dock>
        <Dock title="Audio output">
          <AudioRoutingPanel />
        </Dock>
        <Dock title="Desk lights">
          <div className="stack">
            <Switch checked={lightsOn} onChange={(on) => setLightsOn(on)} label="RGB lights on the DJ desk" />
            <div className="row">
              <span className="grow">Lights level</span>
              {([
                ['soft', 'Soft'],
                ['bright', 'Bright'],
              ] as [LightsLevel, string][]).map(([level, label]) => (
                <button
                  key={level}
                  type="button"
                  className={`btn ${lightsLevel === level ? 'btn-on' : ''}`}
                  aria-pressed={lightsLevel === level}
                  onClick={() => setLightsLevel(level)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="hint">
              Lights the DJ buttons, pads, knobs, faders and level meters in colour on the black and green desk. Turn it off for the calm green desk.
              Soft keeps the light dark and subtle. Bright is the original 1.4.13 look. Both are saved on this computer.
            </p>
          </div>
        </Dock>
        <Dock title="Speed and battery">
          <div className="stack">
            <p className="hint">
              {liteNow ? 'Lite mode is on: 30 fps waveforms, 1x canvas, no blur or glow, one analysis worker.' : 'Full mode is on: 60 fps waveforms and all visual effects.'}
              {sys ? ` This computer: ${sys.cores} core${sys.cores === 1 ? '' : 's'}${sys.totalMemMB ? `, ${(sys.totalMemMB / 1024).toFixed(1)} GB RAM` : ''}.` : ''}
            </p>
            <div className="row">
              {([
                ['auto', 'Auto'],
                ['lite', 'Lite / Battery saver'],
                ['full', 'Full'],
              ] as [PerfSetting, string][]).map(([mode, label]) => (
                <button key={mode} type="button" className={`btn ${perf === mode ? 'btn-on' : ''}`} onClick={() => pickPerf(mode)}>
                  {label}
                </button>
              ))}
            </div>
            <p className="hint">Auto turns Lite on for 2-core PCs and laptops with 4 GB RAM or less. Lite keeps every feature and only lowers visual effects and background analysis to one worker.</p>
          </div>
        </Dock>
        <Dock title="Music folder">
          <div className="stack">
            {props.folder?.active ? (
              <div className="stack">
                <div className="row">
                  <span className="grow mono" title={props.folder.folder}>{props.folder.name}</span>
                  <span className="hint">{props.folder.trackCount} song{props.folder.trackCount === 1 ? '' : 's'}</span>
                </div>
                <p className="hint">
                  {props.folder.portable
                    ? `Saved with your music in .freq/library.json${props.folder.savedAt ? ` · last saved ${savedTimeLabel(props.folder.savedAt)}` : ''}. Move the drive to another computer and FREQ finds it again.`
                    : 'Saved on this computer. The portable library file needs the FREQ Studio desktop app.'}
                </p>
              </div>
            ) : (
              <p className="hint">
                {props.folder?.notice || props.folder?.error || 'No music folder chosen yet. Pick the folder that holds your songs once, and FREQ loads them every time it starts.'}
              </p>
            )}
            {props.folder?.active && props.folder.error && <p className="hint">{props.folder.error}</p>}
            {props.canPickFolder ? (
              <div className="row">
                <button type="button" className="btn btn-on" disabled={props.folder?.busy} onClick={props.onPickFolder}>
                  {props.folder?.active ? 'Change folder' : 'Choose folder'}
                </button>
                {props.folder?.active && props.folder.portable && (
                  <button type="button" className="btn" disabled={props.folder.busy} onClick={props.onRescanFolder}>Rescan for new songs</button>
                )}
              </div>
            ) : (
              <p className="hint">Choose the folder in the DJ tab’s Library. The folder picker button here works in the FREQ Studio desktop app.</p>
            )}
          </div>
        </Dock>
        <div className="fq-settings-grid">
        <Dock title="FREQ account">
          <div className="stack">
            {account ? (
              <div className="row">
                <span className="grow mono">{account.email}</span>
                <span className="hint">Signed in</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    signOutStudioAccount();
                    setAccount(null);
                  }}
                >
                  Sign out
                </button>
              </div>
            ) : (
              <p className="hint">Not signed in. Sign in on the On air tab to publish your station to the FREQ site and apps.</p>
            )}
          </div>
        </Dock>
        <Dock title="Share FREQ">
          <div className="stack">
            <p className="hint">Invite listeners or your team with one link.</p>
            <ShareLinks url={SITE} title="FREQ — radio, live" />
          </div>
        </Dock>
        <Dock title="Status">
          <div className="kv">
            <span>Network</span>
            <b>{online ? 'Online' : 'Offline mode (local use works)'}</b>
            <span>Producer on this computer</span>
            <b className="mono">{readHostBase()}</b>
          </div>
        </Dock>
        <Dock title="App updates">
          <div className="stack">
            <div className="kv">
              <span>Current version</span>
              <b className="mono">v{updater.state.currentVersion}</b>
              <span>Last check</span>
              <b>{lastCheckLabel(updater.state)}</b>
            </div>
            {updater.state.phase === 'ready' && updater.state.version && (
              <p className="hint">{updater.state.onAir ? UPDATE_READY_ON_AIR : `Version ${updater.state.version} is ready. Restart to update, or it installs on the next normal restart.`}</p>
            )}
            {updater.state.phase === 'error' && updater.state.error && (
              <p className="hint">FREQ keeps working. It will try again later.</p>
            )}
            <div className="row">
              <button type="button" className="btn btn-sm" disabled={!updater.available || busy} onClick={updater.check}>
                {updater.state.phase === 'checking' ? 'Checking…' : 'Check for updates now'}
              </button>
              {updater.state.phase === 'ready' && (
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={!updater.decision.allowed}
                  onClick={() => void updater.install()}
                >
                  Restart and update
                </button>
              )}
              <button type="button" className="btn btn-sm btn-ghost" onClick={updater.openRelease}>Release notes on GitHub</button>
            </div>
            {!updater.available && (
              <p className="hint">Auto-update works in FREQ Studio for Windows. This is the web preview, version {__APP_VERSION__}.</p>
            )}
          </div>
        </Dock>
        </div>
        <details className="advanced-drawer">
          <summary>
            <span>Advanced</span>
            <small>Extended desks and helper connection</small>
          </summary>
          <div className="advanced-body">
            <Dock title="Extended">
              <div className="stack">
                <Switch
                  checked={props.extended}
                  onChange={(on) => {
                    writeExtended(on);
                    props.setExtended(on);
                  }}
                  label="Extended desks (Broadcast + Digital)"
                />
                <p className="hint">Broadcast and Digital can join only when the show has Extended on and this desk has Extended on too.</p>
              </div>
            </Dock>
            <Dock title="Helpers">
              <div className="stack">
                <p className="hint">
                  {props.role === 'producer'
                    ? 'Helpers open FREQ Studio on their own computers. On this computer they find your station by themselves and type only their FREQ username. On another computer they type this address in their Join screen.'
                    : `Producer address on this computer: ${readHostBase()}. Helpers on this computer find the station by themselves.`}
                </p>
              </div>
            </Dock>
          </div>
        </details>
      </div>
    </div>
  );
}
