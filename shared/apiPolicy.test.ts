import assert from 'node:assert/strict';
import test from 'node:test';
import {
  API_MAX_RETRIES,
  API_TIMEOUT_MS,
  apiFailureText,
  failureKindForStatus,
  isRetryableFailure,
  isRetryableMethod,
  isRetryableStatus,
  retryDelayMs,
  shouldRetryApi,
} from './apiPolicy.ts';

test('reads retry once after a timeout or network drop, sends do not repeat', () => {
  assert.equal(API_MAX_RETRIES, 1);
  assert.ok(API_TIMEOUT_MS >= 5_000 && API_TIMEOUT_MS <= 15_000);
  assert.equal(isRetryableMethod('GET'), true);
  assert.equal(isRetryableMethod('get'), true);
  assert.equal(isRetryableMethod('HEAD'), true);
  assert.equal(isRetryableMethod('POST'), false);
  assert.equal(isRetryableMethod('PATCH'), false);
  assert.equal(isRetryableMethod('DELETE'), false);

  assert.equal(shouldRetryApi({ attempt: 1, method: 'GET', kind: 'timeout' }), true);
  assert.equal(shouldRetryApi({ attempt: 1, method: 'GET', kind: 'network' }), true);
  assert.equal(shouldRetryApi({ attempt: 1, method: 'GET', kind: 'http', status: 503 }), true);
  assert.equal(shouldRetryApi({ attempt: 1, method: 'GET', kind: 'http', status: 429 }), true);
  assert.equal(shouldRetryApi({ attempt: 1, method: 'GET', kind: 'http', status: 404 }), false);
  assert.equal(shouldRetryApi({ attempt: 1, method: 'GET', kind: 'http', status: 401 }), false);
  assert.equal(shouldRetryApi({ attempt: 1, method: 'POST', kind: 'timeout' }), false);
  assert.equal(shouldRetryApi({ attempt: 2, method: 'GET', kind: 'network' }), false);
  assert.equal(shouldRetryApi({ attempt: 0, method: 'GET', kind: 'network' }), false);
});

test('retry backoff starts short and stays capped', () => {
  assert.equal(retryDelayMs(0), 500);
  assert.equal(retryDelayMs(1), 500);
  assert.equal(retryDelayMs(2), 1_000);
  assert.equal(retryDelayMs(3), 2_000);
  assert.equal(retryDelayMs(9), 2_000);
});

test('every API failure has a short plain message and knows if Retry helps', () => {
  assert.match(apiFailureText('offline'), /offline/i);
  assert.match(apiFailureText('timeout'), /too long/i);
  assert.match(apiFailureText('network'), /Can’t reach FREQ/);
  assert.match(apiFailureText('server'), /problem right now/i);
  assert.equal(isRetryableStatus(500), true);
  assert.equal(isRetryableStatus(408), true);
  assert.equal(isRetryableStatus(429), true);
  assert.equal(isRetryableStatus(400), false);
  assert.equal(isRetryableStatus(401), false);
  assert.equal(failureKindForStatus(503), 'server');
  assert.equal(failureKindForStatus(401), 'auth');
  assert.equal(failureKindForStatus(400), 'client');
  assert.equal(isRetryableFailure('offline'), true);
  assert.equal(isRetryableFailure('timeout'), true);
  assert.equal(isRetryableFailure('network'), true);
  assert.equal(isRetryableFailure('server', 503), true);
  assert.equal(isRetryableFailure('auth', 401), false);
  assert.equal(isRetryableFailure('client', 404), false);
});
