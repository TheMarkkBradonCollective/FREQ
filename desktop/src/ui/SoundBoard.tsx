import React, { useEffect, useState } from 'react';
import { Meter } from './Meter';
import { scanGear } from '../gear/scan';
import { useSoundBoard, type BoardStrip } from '../sound/board';
import { useBoardMidi } from '../sound/midi';

type Props = {
  inputs: { deviceId: string; label: string }[];
  level: (id: string) => number;
  onDjMaster: (value: number) => void;
  onVideoMaster: (value: number) => void;
  onMixMaster: (value: number) => void;
};

function targetFor(stripId: string, control: 'fader' | 'mute' | 'solo') {
  return `${stripId}:${control}`;
}

export function SoundBoard(props: Props) {
  const sound = useSoundBoard(props.inputs);
  const midi = useBoardMidi(sound.board.bindings, sound.setBindings, (target, value, edge) => {
    const split = target.lastIndexOf(':');
    const stripId = target.slice(0, split);
    const knob = target.slice(split + 1);
    if (stripId === 'master' && knob === 'fader' && edge === 'cc') {
      sound.setMaster(value * 1.5);
      props.onMixMaster(value * 1.5);
      return;
    }
    if (knob === 'fader' && edge === 'cc') {
      sound.setStrip(stripId, { fader: value * 1.5 });
      if (stripId === 'desk:dj') props.onDjMaster(value * 1.5);
      if (stripId === 'desk:video') props.onVideoMaster(value * 1.5);
    }
    if (knob === 'mute' && edge !== 'cc') sound.setStrip(stripId, { mute: edge === 'note-on' });
    if (knob === 'solo' && edge !== 'cc') sound.setStrip(stripId, { solo: edge === 'note-on' });
  });

  const pushMaster = (id: string, value: number) => {
    if (id === 'desk:dj') props.onDjMaster(value);
    if (id === 'desk:video') props.onVideoMaster(value);
    if (id === 'master') props.onMixMaster(value);
  };

  useEffect(() => {
    const dj = sound.board.strips.find((strip) => strip.id === 'desk:dj');
    const video = sound.board.strips.find((strip) => strip.id === 'desk:video');
    if (dj) props.onDjMaster(dj.fader);
    if (video) props.onVideoMaster(video.fader);
    props.onMixMaster(sound.board.master);
    // Apply the saved board once when the strips appear.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound.board.strips.length]);

  const [gearStatus, setGearStatus] = useState('');
  const mapped = new Set(sound.board.bindings.map((binding) => binding.port));
  const missing = [...mapped].filter((name) => !midi.inputs.includes(name));
  const soloed = sound.board.strips.some((strip) => strip.solo);

  const move = (strip: BoardStrip, fader: number) => {
    sound.setStrip(strip.id, { fader });
    pushMaster(strip.id, fader);
  };

  return (
    <div className="board">
      <div className="board-top">
        <div>
          <b>Sound board</b>
          <p className="hint">Every sound in the stream has its own strip. Connect a mic or a digital board here the same way a DJ connects a DDJ or CDJ. Learn a control, then move it.</p>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => { void scanGear().then((result) => setGearStatus(result.status)); }}>Connect</button>
        <label className="field">
          <span>Sample rate</span>
          <select className="input select" value={sound.board.sampleRate} onChange={(event) => sound.setFormat({ sampleRate: Number(event.target.value) === 48000 ? 48000 : 44100 })}>
            <option value={44100}>44.1 kHz</option>
            <option value={48000}>48 kHz</option>
          </select>
        </label>
        <label className="field">
          <span>Bitrate</span>
          <select className="input select" value={sound.board.bitrate} onChange={(event) => sound.setFormat({ bitrate: Number(event.target.value) as 128 | 192 | 320 })}>
            <option value={128}>128 kbps</option>
            <option value={192}>192 kbps</option>
            <option value={320}>320 kbps</option>
          </select>
        </label>
        <label className="field">
          <span>Format</span>
          <select className="input select" value={sound.board.format} onChange={(event) => sound.setFormat({ format: event.target.value === 'aac' ? 'aac' : 'mp3' })}>
            <option value="mp3">MP3</option>
            <option value="aac">AAC</option>
          </select>
        </label>
      </div>
      {missing.length > 0 && <p className="diff-red">Digital board {missing.join(', ')} is not connected. The strips stay where they are.</p>}
      {midi.error && <p className="hint">{midi.error}</p>}
      <div className="board-scroll">
        {sound.board.strips.map((strip) => (
          <article key={strip.id} className={`strip ${strip.mute ? 'strip-mute' : ''} ${strip.solo ? 'strip-solo' : ''}`}>
            <Meter read={() => (strip.mute ? 0 : props.level(strip.group === 'deck' ? strip.id.slice(-1) : strip.group === 'mic' ? 'MIC' : 'MASTER') * strip.fader)} />
            <input
              className="fader"
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={strip.fader}
              aria-label={`${strip.name} fader`}
              onChange={(event) => move(strip, Number(event.target.value))}
            />
            <button type="button" className={`btn btn-sm ${midi.armed === targetFor(strip.id, 'fader') ? 'btn-on' : ''}`} onClick={() => midi.setArmed(targetFor(strip.id, 'fader'))}>Learn</button>
            <div className="strip-name" title={strip.deviceName || strip.name}>{strip.name}</div>
            <input className="hslider pan" type="range" min={-1} max={1} step={0.01} value={strip.pan} aria-label={`${strip.name} pan`} onChange={(event) => sound.setStrip(strip.id, { pan: Number(event.target.value) })} />
            <div className="row">
              <button type="button" className={`btn btn-sm ${strip.mute ? 'btn-on' : ''}`} onClick={() => sound.setStrip(strip.id, { mute: !strip.mute })}>M</button>
              <button type="button" className={`btn btn-sm ${strip.solo ? 'btn-on' : ''}`} onClick={() => sound.setStrip(strip.id, { solo: !strip.solo })}>S</button>
            </div>
          </article>
        ))}
        <article className="strip strip-master">
          <Meter read={() => props.level('MASTER')} />
          <input className="fader" type="range" min={0} max={1.5} step={0.01} value={sound.board.master} aria-label="Mix master" onChange={(event) => { const value = Number(event.target.value); sound.setMaster(value); props.onMixMaster(value); }} />
          <button type="button" className={`btn btn-sm ${midi.armed === 'master:fader' ? 'btn-on' : ''}`} onClick={() => midi.setArmed('master:fader')}>Learn</button>
          <div className="strip-name">Master</div>
          <p className="hint">{soloed ? 'Headphones follow solo.' : 'Mix that goes on air.'}</p>
        </article>
      </div>
      <p className="hint">{gearStatus || (midi.inputs.length ? `${midi.inputs.join(', ')} connected.` : 'No controller connected. Plug it in, then Connect.')} The DJ desk keeps its own DDJ or CDJ for the decks.</p>
    </div>
  );
}
