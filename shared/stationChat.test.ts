import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  CHAT_RATE_LIMIT_TEXT,
  CHAT_SEND_FAILED_TEXT,
  CHAT_SIGN_IN_TEXT,
  chatAuthorName,
  chatSendError,
  optimisticChatMessage,
  sendStationChat,
  stationChatBody,
} from './stationChat.ts';
import type { StationChatMessage } from './cohost.ts';

const stationId = '085697c0-c3fe-4882-bee8-19f5f6dc3f6a';
const serverLine: StationChatMessage = {
  id: 'msg-1',
  stationId,
  userId: 'user-1',
  authorKey: 'user:user-1',
  authorName: 'Markeith White',
  body: 'Hello room',
  kind: 'host',
  createdAt: '2026-12-23T23:30:00.000Z',
  deleted: false,
};

test('chat send success shows an optimistic line, calls the API with stationId and text, then confirms the server line', async () => {
  const calls: Array<{ stationId: string; text: string }> = [];
  const optimistic: StationChatMessage[] = [];
  const confirmed: Array<{ pendingId: string; message: StationChatMessage }> = [];
  let rolledBack = '';

  const result = await sendStationChat({
    signedIn: true,
    stationId,
    text: '  Hello room  ',
    authorName: chatAuthorName({ displayName: 'Markeith White', handle: 'markkisstickz96' }),
    post: async (id, text) => {
      calls.push({ stationId: id, text });
      return { ...serverLine, body: text };
    },
    onOptimistic: (line) => optimistic.push(line),
    onConfirm: (pendingId, message) => confirmed.push({ pendingId, message }),
    onRollback: (pendingId) => { rolledBack = pendingId; },
  });

  assert.equal(result.ok, true);
  assert.deepEqual(calls, [{ stationId, text: 'Hello room' }]);
  assert.equal(optimistic.length, 1);
  assert.equal(optimistic[0].authorName, 'Markeith White');
  assert.equal(optimistic[0].body, 'Hello room');
  assert.equal(confirmed.length, 1);
  assert.equal(confirmed[0].pendingId, optimistic[0].id);
  assert.equal(confirmed[0].message.id, 'msg-1');
  assert.equal(rolledBack, '');
  assert.deepEqual(stationChatBody(stationId, '  Hello room '), { stationId, text: 'Hello room' });
});

test('chat send failure rolls back the optimistic line and shows a plain retry message', async () => {
  const optimistic: string[] = [];
  const rolledBack: string[] = [];

  const result = await sendStationChat({
    signedIn: true,
    stationId,
    text: 'This will fail',
    authorName: 'Markeith White',
    post: async () => {
      throw Object.assign(new Error('network down'), { status: 500 });
    },
    onOptimistic: (line) => optimistic.push(line.id),
    onRollback: (pendingId) => rolledBack.push(pendingId),
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error.text, 'Could not send. Try again.');
    assert.equal(result.error.signIn, false);
  }
  assert.equal(optimistic.length, 1);
  assert.deepEqual(rolledBack, optimistic);
});

test('chat rate limit shows the 5-per-minute plain message', async () => {
  const result = await sendStationChat({
    signedIn: true,
    stationId,
    text: 'Sixth message',
    authorName: 'Markeith White',
    post: async () => {
      throw Object.assign(new Error('Slow down: too many chat messages.'), { status: 429, code: 'rate_limited' });
    },
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error.text, CHAT_RATE_LIMIT_TEXT);
    assert.equal(result.error.text, 'You can send 5 messages a minute. Wait a moment, then try again.');
    assert.equal(result.error.signIn, false);
  }
  assert.deepEqual(chatSendError({ status: 429, code: 'rate_limited' }), { text: CHAT_RATE_LIMIT_TEXT, signIn: false });
});

test('not signed in shows the sign-in prompt and never calls the API or adds a line', async () => {
  let posted = 0;
  let added = 0;
  const result = await sendStationChat({
    signedIn: false,
    stationId,
    text: 'Hello',
    authorName: 'Listener',
    post: async () => {
      posted += 1;
      return serverLine;
    },
    onOptimistic: () => { added += 1; },
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error.text, CHAT_SIGN_IN_TEXT);
    assert.equal(result.error.text, 'Sign in to chat.');
    assert.equal(result.error.signIn, true);
  }
  assert.equal(posted, 0);
  assert.equal(added, 0);
  assert.deepEqual(chatSendError({ status: 401, code: 'not_signed_in' }), { text: CHAT_SIGN_IN_TEXT, signIn: true });
  assert.equal(chatSendError(new Error('server exploded')).text, CHAT_SEND_FAILED_TEXT);
});

test('chat panel shows the sign-in prompt before typing and shows errors under the message box', () => {
  const panel = readFileSync(new URL('../components/ChatPanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /Sign in to chat\./);
  assert.match(panel, /role="alert"/);
  assert.match(panel, /shownError\.text/);
  assert.match(panel, /if \(ok !== false\)/);
  assert.match(panel, /Could not send\. Try again\./);
  const page = readFileSync(new URL('../components/StationListenerView.tsx', import.meta.url), 'utf8');
  assert.match(page, /const cloudChat = UUID_RE\.test\(station\.id\) && !servedByStudioWifi\(\);/);
  assert.match(page, /sendStationChat\(/);
  assert.match(page, /setChatError\(result\.error\)/);
});

test('web live page, team room and chat show people names, not role words as fallbacks', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const listener = read('components/StationListenerView.tsx');
  assert.doesNotMatch(listener, /describeDriver/);
  assert.match(listener, /Driving: \{driverName\}/);
  const teamRoom = read('components/TeamRoom.tsx');
  assert.match(teamRoom, /state\.member\.displayName \|\| state\.member\.handle \|\| 'Someone'/);
  assert.doesNotMatch(teamRoom, /You are <span[^>]*>\{state\.member\.roleLabel\}/);
  const teamPanel = read('components/ChannelTeamPanel.tsx');
  assert.match(teamPanel, /team\.me\.displayName \|\| team\.me\.handle \|\| 'Someone'/);
  assert.doesNotMatch(teamPanel, /the new DJ/);
  const consoleView = read('components/CohostConsole.tsx');
  assert.match(consoleView, /state\.member\.displayName \|\| state\.member\.handle \|\| 'Someone'/);
  assert.doesNotMatch(consoleView, /\{roleLabel\(role\)\} console/);
  const ownerPanel = read('components/StationOwnerCohosts.tsx');
  assert.match(ownerPanel, /overview\.driver\?\.name \|\| 'Someone'/);
});

test('chat author names use the person name or username, never a role word', () => {
  assert.equal(chatAuthorName({ displayName: 'Markeith White', handle: 'markk' }), 'Markeith White');
  assert.equal(chatAuthorName({ displayName: '', handle: 'markkisstickz96', email: 'a@b.c' }), 'markkisstickz96');
  assert.equal(chatAuthorName({ displayName: '  ', handle: '', email: 'dj@freq.test' }), 'dj@freq.test');
  const line = optimisticChatMessage({ stationId, text: 'Hi', authorName: 'markkisstickz96', now: 1000, id: 'pending-1' });
  assert.equal(line.authorName, 'markkisstickz96');
  assert.equal(line.body, 'Hi');
  assert.equal(line.deleted, false);
});
