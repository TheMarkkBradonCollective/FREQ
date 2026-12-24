import type { Desk } from '../ui/Desk';
import type { StudioEngine } from '../studioEngine';
import { CAMELOT_MAJOR, CAMELOT_MINOR } from './theory.ts';
import type { DeckLetter, DeckFeedbackState, FeedbackState } from './midiOut';

/** Pitch class 0..11 from a Camelot key, for the jog display key note (note 73). */
export function keyPitchClass(camelot: string): number | null {
  if (!camelot) return null;
  const major = CAMELOT_MAJOR.indexOf(camelot);
  if (major >= 0) return major;
  const minor = CAMELOT_MINOR.indexOf(camelot);
  return minor >= 0 ? minor : null;
}

/** Build the controller feedback state from the app state and live engine position. */
export function buildFeedbackState(desk: Desk, engine: StudioEngine): FeedbackState {
  const decks: Partial<Record<DeckLetter, DeckFeedbackState>> = {};
  const beatFxActive = desk.fxType !== 'off' && desk.fxWet > 0.001;
  desk.activeDecks.forEach((letter) => {
    const state = desk.decks[letter];
    const loaded = Boolean(state.url);
    const pos = engine.position(letter);
    const rate = engine.currentRate(letter);
    const bpm = state.bpm ? state.bpm * rate : 0;
    const cues = desk.hotCues[letter] || [];
    const playing = loaded && pos.playing;
    const cueTime = desk.cuePoint[letter];
    const atCue = loaded && !playing && Math.abs(pos.time - (cueTime || 0)) < 0.25;
    decks[letter] = {
      loaded,
      playing,
      cuePreview: false,
      atCue,
      sync: Boolean(desk.sync[letter]),
      master: desk.masterDeck === letter,
      pfl: Boolean(desk.pfl[letter]),
      slip: Boolean(desk.slip[letter]),
      keyLock: Boolean(desk.keyLock[letter]),
      fxOn: Boolean(desk.fxOn[letter]),
      quantize: Boolean(desk.quantize),
      loopActive: Boolean(desk.loops[letter]),
      loopIn: false,
      loopOut: false,
      reloopReady: false,
      pitchRange: desk.pitchRange,
      hot: Array.from({ length: 8 }, (_, index) => {
        const cue = cues[index];
        if (!cue) return { stored: false, playing: false };
        return { stored: true, playing: playing && Math.abs(pos.time - cue.time) < 0.25 };
      }),
      bpm,
      duration: pos.duration || 0,
      time: pos.time || 0,
      pitchPct: (rate - 1) * 100,
      cueTime,
      keyIndex: keyPitchClass(state.key),
      channelLive: loaded && desk.fader[letter] > 0.001,
      meter: Math.max(0, Math.min(1, engine.level(letter) || 0)),
      padMode: desk.padModes[letter],
      queued: Boolean(state.trackId && desk.prepare.includes(state.trackId)),
      fxType: desk.fxType,
      fxBeats: desk.fxBeats,
      fxWet: desk.fxWet,
      loopBeats: desk.loops[letter]?.beats ?? null,
      semitones: desk.semitones[letter],
    };
  });
  let masterMeter = 0;
  try {
    masterMeter = Math.max(0, Math.min(1, engine.level('MASTER') || 0));
  } catch {
    masterMeter = 0;
  }
  return {
    decks,
    beatFxOn: beatFxActive && Object.values(desk.fxOn).some(Boolean),
    beatFxType: desk.fxType,
    masterMeter,
  };
}
