import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remoteErrorKind } from '../src/files/errors.js';

test('remoteErrorKind classifies runtime and offline failures', () => {
  assert.equal(remoteErrorKind(new Error('Client is not a constructor')), 'runtime');
  assert.equal(remoteErrorKind('SSH runtime unavailable: ssh2 Client is not loaded'), 'runtime');
  assert.equal(remoteErrorKind('connect ECONNREFUSED 127.0.0.1:2222'), 'offline');
  assert.equal(remoteErrorKind('connect ETIMEDOUT 10.0.0.5:22'), 'offline');
  assert.equal(remoteErrorKind(new Error('Connection reset by peer')), 'offline');
  assert.equal(remoteErrorKind('unknown host key for example.com:22'), 'other');
  assert.equal(remoteErrorKind(''), 'other');
  assert.equal(remoteErrorKind(null), 'other');
});
