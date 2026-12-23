import assert from 'node:assert/strict';
import test from 'node:test';
import {
  broadcastSupport,
  buildStationPublish,
  channelRelayKey,
  currentAirTrack,
  initialLiveState,
  liveConnecting,
  liveListeners,
  liveStarted,
  liveStatusText,
  liveStopped,
  relayStreamUrl,
} from './deskLive.ts';

test('browser Go Live state machine: off air -> connecting -> live for N listeners -> stopped', () => {
  let state = initialLiveState();
  assert.equal(state.phase, 'off');
  assert.equal(liveStatusText(state), 'Off air');

  state = liveConnecting(state);
  assert.equal(state.phase, 'connecting');
  assert.equal(liveStatusText(state), 'Connecting…');

  // Pressing start again while connecting or live does nothing.
  assert.equal(liveConnecting(state), state);
  // Listener counts are ignored before the stream is live.
  assert.equal(liveListeners(state, 12), state);

  state = liveStarted(state);
  assert.equal(state.phase, 'live');
  assert.equal(liveStatusText(state), 'Live for 0 listeners');

  state = liveListeners(state, 3);
  assert.equal(liveStatusText(state), 'Live for 3 listeners');
  assert.equal(liveListeners(state, 1).listeners, 1);
  assert.equal(liveStatusText(liveListeners(state, 1)), 'Live for 1 listener');
  assert.equal(liveListeners(state, -5).listeners, 0);
  assert.equal(liveListeners(state, Number.NaN).listeners, 0);

  // Starting again while live is ignored.
  assert.equal(liveConnecting(state), state);

  const stopped = liveStopped(state);
  assert.equal(stopped.phase, 'stopped');
  assert.equal(stopped.listeners, 0);
  assert.equal(liveStatusText(stopped), 'Stopped. Off air.');
  // Listener polling after stop does not revive the live status.
  assert.equal(liveListeners(stopped, 4), stopped);

  // A failed start ends in stopped with a plain reason and can start again.
  const failed = liveStopped(liveConnecting(initialLiveState()), 'Could not start the live relay.');
  assert.equal(liveStatusText(failed), 'Stopped. Could not start the live relay.');
  assert.equal(liveConnecting(failed).phase, 'connecting');
});

test('browser broadcast support shows one plain line when the browser cannot broadcast', () => {
  assert.deepEqual(broadcastSupport({ secureContext: true, audioContext: true, worker: true, fetch: true }), { ok: true, message: '' });

  const noAudio = broadcastSupport({ secureContext: true, audioContext: false, worker: true, fetch: true });
  assert.equal(noAudio.ok, false);
  assert.match(noAudio.message, /Decks, library and mixing still work/);

  const insecure = broadcastSupport({ secureContext: false, audioContext: true, worker: true, fetch: true });
  assert.equal(insecure.ok, false);
  assert.match(insecure.message, /HTTPS/);
  assert.match(insecure.message, /still work/);

  const noWorker = broadcastSupport({ secureContext: true, audioContext: true, worker: false, fetch: true });
  assert.equal(noWorker.ok, false);
  assert.match(noWorker.message, /encoder/);
  assert.match(noWorker.message, /still work/);
});

test('channel relay keys use handle, handle_2 and handle_3', () => {
  assert.equal(channelRelayKey({ relayKey: 'Markk_2', host: 'markk', channelSlot: 2 }), 'markk_2');
  assert.equal(channelRelayKey({ host: 'markk', channelSlot: 1 }, 'markk'), 'markk');
  assert.equal(channelRelayKey({ host: 'markk', channelSlot: 3 }, 'markk'), 'markk_3');
  assert.equal(channelRelayKey({ host: 'markk' }), 'markk');
  assert.equal(channelRelayKey(null), '');
  assert.equal(relayStreamUrl('https://freq.example/', 'markk_2'), 'https://freq.example/api/relay/stream?station=markk_2');
});

test('station publish stays accurate for going live, track changes and stopping', () => {
  const channel = { id: 'chan-2', name: 'Late Shift', host: 'markk', genre: 'House', description: 'Late night', relayKey: 'markk_2', channelSlot: 2 };
  const live = buildStationPublish({
    channel,
    isLive: true,
    base: 'https://freq.example',
    currentTrack: 'Artist — Track',
    artworkUrl: 'data:image/jpeg;base64,AAAA',
  });
  assert.equal(live.channelId, 'chan-2');
  assert.equal(live.name, 'Late Shift');
  assert.equal(live.host, 'markk');
  assert.equal(live.genre, 'House');
  assert.equal(live.description, 'Late night');
  assert.equal(live.isLive, true);
  assert.equal(live.listenUrl, 'https://freq.example/api/relay/stream?station=markk_2');
  assert.equal(live.currentTrack, 'Artist — Track');
  assert.equal(live.artworkUrl, 'data:image/jpeg;base64,AAAA');

  // No embedded art: leave artworkUrl out so the channel keeps its picture.
  const noArt = buildStationPublish({ channel, isLive: true, base: 'https://freq.example', currentTrack: 'Next — Song' });
  assert.equal('artworkUrl' in noArt, false);
  assert.equal(noArt.currentTrack, 'Next — Song');
  assert.equal(noArt.listenUrl, 'https://freq.example/api/relay/stream?station=markk_2');

  const stopped = buildStationPublish({ channel, isLive: false, base: 'https://freq.example', currentTrack: 'Old — Song' });
  assert.equal(stopped.isLive, false);
  assert.equal(stopped.listenUrl, '');
  assert.equal(stopped.currentTrack, null);
  assert.equal('artworkUrl' in stopped, false);
});

test('current air track prefers playing decks and carries the artwork track id', () => {
  const idle = currentAirTrack([
    { id: 'A', loadedId: 'a', title: 'Loaded A', artist: 'DJ A', playing: false },
    { id: 'B', loadedId: null, title: '', artist: '', playing: false },
  ]);
  assert.equal(idle.line, 'Loaded A — DJ A');
  assert.equal(idle.artworkTrackId, 'a');

  const playing = currentAirTrack([
    { id: 'A', loadedId: 'a', title: 'Loaded A', artist: 'DJ A', playing: false },
    { id: 'B', loadedId: 'b', title: 'Playing B', artist: 'DJ B', playing: true },
  ]);
  assert.equal(playing.line, 'Playing B — DJ B');
  assert.equal(playing.artworkTrackId, 'b');

  const both = currentAirTrack([
    { id: 'A', loadedId: 'a', title: 'Song A', artist: 'Artist', playing: true },
    { id: 'B', loadedId: 'b', title: 'Song B', artist: 'Artist', playing: true },
  ]);
  assert.equal(both.line, 'Song A — Artist / Song B — Artist');
  assert.equal(both.artworkTrackId, 'a');

  const empty = currentAirTrack([{ id: 'A', loadedId: null, title: '', artist: '', playing: false }]);
  assert.equal(empty.line, '');
  assert.equal(empty.artworkTrackId, null);
});
