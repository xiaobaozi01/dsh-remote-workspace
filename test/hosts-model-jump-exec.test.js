import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeHostPatch, mergeTestConfig } from '../src/hosts/model.js';

const stored = {
  id: 'h1',
  name: 'ip-data',
  host: '172.22.233.107',
  port: 22,
  user: 'paas',
  auth: { type: 'password', password: 'secret' },
  jumpExec: 'jump',
  bridgeCommand: 'nc %h %p',
};

// P0 #4 — mergeHostPatch: explicit '' clears, an omitted key inherits
test('mergeHostPatch inherits stored jumpExec / bridgeCommand when the patch omits them', () => {
  const next = mergeHostPatch(stored, { name: 'renamed' }, 'h1');
  assert.equal(next.jumpExec, 'jump');
  assert.equal(next.bridgeCommand, 'nc %h %p');
});

test('mergeHostPatch clears transport fields on an explicit empty or blank string', () => {
  const next = mergeHostPatch(stored, { jumpExec: '', bridgeCommand: '   ' }, 'h1');
  assert.equal(next.jumpExec, undefined);
  assert.equal(next.bridgeCommand, undefined);
});

test('mergeHostPatch trims a changed transport value', () => {
  const next = mergeHostPatch(stored, { jumpExec: '  jump2  ', bridgeCommand: '  socat - TCP:%h:%p  ' }, 'h1');
  assert.equal(next.jumpExec, 'jump2');
  assert.equal(next.bridgeCommand, 'socat - TCP:%h:%p');
});

// P0 #4 — mergeTestConfig: the same semantics on the test-connection path
test('mergeTestConfig inherits stored transport fields when the test config omits them', () => {
  const merged = mergeTestConfig({ id: 'h1' }, stored);
  assert.equal(merged.jumpExec, 'jump');
  assert.equal(merged.bridgeCommand, 'nc %h %p');
});

test('mergeTestConfig clears transport fields on an explicit empty string', () => {
  const merged = mergeTestConfig({ id: 'h1', jumpExec: '', bridgeCommand: '' }, stored);
  assert.equal(merged.jumpExec, undefined);
  assert.equal(merged.bridgeCommand, undefined);
});

test('mergeTestConfig lets a supplied value win while keeping the other stored field', () => {
  const merged = mergeTestConfig({ id: 'h1', jumpExec: '  jump2  ' }, stored);
  assert.equal(merged.jumpExec, 'jump2');
  assert.equal(merged.bridgeCommand, 'nc %h %p');
});
