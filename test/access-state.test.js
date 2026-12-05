import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  accessKey, accessOutcomeOf, accessStatus, directoryState, invalidateAccess, recordAccess,
} from '../src/files/access-state.js';

const ctx = (operation, path, extra = {}) => ({ sessionId: 's1', account: 'paas', channel: 'sftp', operation, path, ...extra });

test('access evidence is keyed by session/account/channel/path/operation', () => {
  let state = {};
  state = recordAccess(state, ctx('read', '/home/paas/perm-lab/07.txt'), 'denied', 'SSH_FX_PERMISSION_DENIED');
  assert.equal(accessStatus(state, ctx('read', '/home/paas/perm-lab/07.txt')).status, 'denied');
  assert.equal(accessStatus(state, ctx('read', '/home/paas/perm-lab/07.txt')).code, 'SSH_FX_PERMISSION_DENIED');
  assert.equal(accessStatus(state, ctx('read', '/home/paas/perm-lab/08.txt')).status, 'unconfirmed');
  assert.equal(accessStatus(state, ctx('list', '/home/paas/perm-lab/07.txt')).status, 'unconfirmed');
  assert.equal(accessStatus(state, ctx('read', '/home/paas/perm-lab/07.txt', { account: 'root' })).status, 'unconfirmed');
  assert.equal(accessStatus(state, ctx('read', '/home/paas/perm-lab/07.txt', { channel: 'exec' })).status, 'unconfirmed');
  // Key shape is stable and NUL-separated.
  assert.equal(accessKey(ctx('read', '/x')).split('\u0000').length, 5);
});

test('indeterminate errors do not overwrite confirmed evidence', () => {
  let state = recordAccess({}, ctx('read', '/x'), 'denied', 'SSH_FX_PERMISSION_DENIED');
  state = recordAccess(state, ctx('read', '/x'), 'other', 'CONNECTION_LOST');
  assert.equal(accessStatus(state, ctx('read', '/x')).status, 'denied');
  state = recordAccess(state, ctx('read', '/x'), 'success');
  assert.equal(accessStatus(state, ctx('read', '/x')).status, 'success');
  assert.equal(accessStatus(state, ctx('read', '/x')).code, '');
  state = recordAccess(state, ctx('read', '/x'), 'unsupported', 'UNSUPPORTED');
  assert.equal(accessStatus(state, ctx('read', '/x')).status, 'unsupported');
});

test('reconnect/account/permission invalidation drops only matching evidence', () => {
  let state = {};
  state = recordAccess(state, ctx('read', '/a'), 'denied');
  state = recordAccess(state, ctx('write', '/a'), 'denied');
  state = recordAccess(state, ctx('read', '/b', { account: 'root' }), 'denied');
  const readOnly = invalidateAccess(state, { path: '/a', operation: 'read' });
  assert.equal(accessStatus(readOnly, ctx('read', '/a')).status, 'unconfirmed');
  assert.equal(accessStatus(readOnly, ctx('write', '/a')).status, 'denied');
  assert.equal(accessStatus(readOnly, ctx('read', '/b', { account: 'root' })).status, 'denied');
  const byAccount = invalidateAccess(state, { account: 'root' });
  assert.equal(accessStatus(byAccount, ctx('read', '/b', { account: 'root' })).status, 'unconfirmed');
  assert.equal(accessStatus(byAccount, ctx('read', '/a')).status, 'denied');
  assert.deepEqual(invalidateAccess(state), {});
});

test('directory state needs independent list and write evidence', () => {
  assert.equal(directoryState({}), 'unconfirmed');
  assert.equal(directoryState({ list: 'success' }), 'normal');
  // Browseable + a rejected write is the only way to confirm read-only.
  assert.equal(directoryState({ list: 'success', write: 'denied' }), 'read-only');
  assert.equal(directoryState({ list: 'denied' }), 'no-browse');
  // A successful write alone is capability evidence, not a delivery.
  assert.equal(directoryState({ list: 'denied', write: 'success' }), 'no-browse');
  assert.equal(directoryState({ list: 'denied', write: 'success', deliveryConfirmed: true }), 'delivery');
  assert.equal(directoryState({ list: 'denied', write: 'denied' }), 'restricted');
  // A write denial alone cannot confirm read-only without a successful listing.
  assert.equal(directoryState({ list: 'unconfirmed', write: 'denied' }), 'unconfirmed');
  assert.equal(directoryState({ list: 'denied', deliveryConfirmed: true }), 'delivery');
  // A normal/listable directory is never relabelled as a delivery folder.
  assert.equal(directoryState({ list: 'success', deliveryConfirmed: true }), 'normal');
  assert.equal(directoryState({ list: 'success', write: 'success' }), 'normal');
  // Channel capability problems are shown separately.
  assert.equal(directoryState({ list: 'unsupported' }), 'unsupported');
  assert.equal(directoryState({ list: 'success', write: 'unsupported' }), 'unsupported');
  // Unknown status values degrade to unconfirmed rather than guessing.
  assert.equal(directoryState({ list: 'garbage', write: 'denied' }), 'unconfirmed');
});

test('descriptor outcome mapping only treats real refusals as access evidence', () => {
  assert.equal(accessOutcomeOf({ kind: 'permission' }), 'denied');
  assert.equal(accessOutcomeOf({ kind: 'read-only' }), 'denied');
  assert.equal(accessOutcomeOf({ kind: 'unsupported' }), 'unsupported');
  assert.equal(accessOutcomeOf({ kind: 'sftp-failure' }), 'other');
  assert.equal(accessOutcomeOf({ kind: 'connection' }), 'other');
  assert.equal(accessOutcomeOf({ kind: 'not-found' }), 'other');
  assert.equal(accessOutcomeOf(null), 'other');
});
