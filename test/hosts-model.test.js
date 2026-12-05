// dsh-remote-workspace — pure-model unit tests. Run: node --test 'packages/dsh-ssh/test/*.test.js'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePort, validateHostForm, displayHostTitle, displayAuthType, displayAuthMode,
  buildHostConfig, newHostId, secretPathFor, isHostSecretSet, sortedHosts,
  mergeHostPatch, validateHostConfig, formatHostErrors, redactHosts, hostsSecretsList,
  mergeTestConfig, messageOf, buildHostTree, avatarIndexOf, folderPath, canMoveFolder,
  folderNameTaken, folderDeleteSummary, folderSubtreeIds, validateFolderForm,
  validateFolderConfig, newFolderId, MAX_FOLDER_NAME,
} from '../src/hosts/model.js';

test('normalizePort: valid, empty, and out-of-range', () => {
  assert.equal(normalizePort('22'), 22);
  assert.equal(normalizePort(2222), 2222);
  assert.equal(normalizePort(''), null);
  assert.equal(normalizePort(null), null);
  assert.equal(normalizePort(undefined), null);
  assert.equal(normalizePort('0'), null);
  assert.equal(normalizePort('65536'), null);
  assert.equal(normalizePort('22.5'), null);
  assert.equal(normalizePort('abc'), null);
});

test('validateHostForm: required fields and whitespace rule', () => {
  const empty = validateHostForm({});
  assert.equal(empty.ok, false);
  assert.ok(empty.errors.name);
  assert.ok(empty.errors.host);
  assert.ok(empty.errors.user);

  const ok = validateHostForm({ name: ' box ', host: '203.0.113.10', port: '22', user: 'root', authType: 'key', privateKeyPath: '/k' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.name, 'box');
  assert.equal(ok.value.port, 22);
  assert.equal(ok.value.authType, 'key');

  const agent = validateHostForm({ name: 'x', host: 'h', port: '22', user: 'u', authType: 'agent' });
  assert.equal(agent.ok, true);
  assert.equal(agent.value.authType, 'agent');

  const spaced = validateHostForm({ name: 'x', host: 'a b', port: '', user: 'u' });
  assert.equal(spaced.ok, false);
  assert.equal(spaced.errors.host, 'noSpaces');

  const badPort = validateHostForm({ name: 'x', host: 'h', port: '70000', user: 'u' });
  assert.equal(badPort.ok, false);
  assert.equal(badPort.errors.port, 'range');
});

test('validateHostForm: auth credential is required by mode; stored password can stay blank', () => {
  const base = { name: 'box', host: 'h', port: '22', user: 'u' };
  const passwordMissing = validateHostForm({ ...base, authType: 'password', newPassword: '' });
  assert.equal(passwordMissing.ok, false);
  assert.equal(passwordMissing.errors.newPassword, 'passwordRequired');
  const passwordStored = validateHostForm({ ...base, authType: 'password', newPassword: '' }, { hasStoredPassword: true });
  assert.equal(passwordStored.ok, true);
  const passwordTyped = validateHostForm({ ...base, authType: 'password', newPassword: 's3cret' });
  assert.equal(passwordTyped.ok, true);
  const keyMissing = validateHostForm({ ...base, authType: 'key', privateKeyPath: '  ' });
  assert.equal(keyMissing.ok, false);
  assert.equal(keyMissing.errors.privateKeyPath, 'keyRequired');
  const keyPresent = validateHostForm({ ...base, authType: 'key', privateKeyPath: ' ~/.ssh/id_ed25519 ' });
  assert.equal(keyPresent.ok, true);
  assert.equal(keyPresent.value.privateKeyPath, '~/.ssh/id_ed25519');
  const agent = validateHostForm({ ...base, authType: 'agent' });
  assert.equal(agent.ok, true);
});

test('buildHostConfig: password only included when typed; key path optional', () => {
  const pw = buildHostConfig({ name: 'a', host: 'h', port: '22', user: 'u', authType: 'password', newPassword: 's3cret' }, null, 's3cret');
  assert.deepEqual(pw.auth, { type: 'password', password: 's3cret' });
  assert.equal(pw.port, 22);

  const pwBlank = buildHostConfig({ name: 'a', host: 'h', port: '', user: 'u', authType: 'password', newPassword: '  ' }, null, '  ');
  assert.deepEqual(pwBlank.auth, { type: 'password' });

  const key = buildHostConfig({ name: 'a', host: 'h', port: '2222', user: 'u', authType: 'key', privateKeyPath: ' ~/.ssh/id_ed25519 ' }, 'host-1', '');
  assert.equal(key.id, 'host-1');
  assert.equal(key.port, 2222);
  assert.deepEqual(key.auth, { type: 'key', privateKeyPath: '~/.ssh/id_ed25519' });

  const keyAgent = buildHostConfig({ name: 'a', host: 'h', port: '', user: 'u', authType: 'key', privateKeyPath: '' }, null, '');
  assert.deepEqual(keyAgent.auth, { type: 'key' });

  const agent = buildHostConfig({ name: 'a', host: 'h', port: '22', user: 'u', authType: 'agent', privateKeyPath: '/left/over' }, null, '');
  assert.deepEqual(agent.auth, { type: 'key', privateKeyPath: '' });
  assert.equal(validateHostConfig(agent).ok, true);
});

test('newHostId: unique and string', () => {
  const a = newHostId();
  const b = newHostId();
  assert.equal(typeof a, 'string');
  assert.ok(a.length > 0);
  assert.notEqual(a, b);
});

test('secretPathFor / isHostSecretSet', () => {
  assert.deepEqual(secretPathFor('h1'), ['hosts', 'h1', 'auth', 'password']);
  const secrets = [
    { path: ['hosts', 'h1', 'auth', 'password'], set: true },
    { path: ['hosts', 'h2', 'auth', 'password'], set: false },
  ];
  assert.equal(isHostSecretSet(secrets, 'h1'), true);
  assert.equal(isHostSecretSet(secrets, 'h2'), false);
  assert.equal(isHostSecretSet(undefined, 'h1'), false);
  assert.equal(isHostSecretSet(secrets, 'h3'), false);
});

test('sortedHosts: sorts by title, preserves id', () => {
  const hosts = { b: { id: 'b', name: 'Beta', host: '198.51.100.1' }, a: { id: 'a', name: 'alpha', host: '198.51.100.2' } };
  const list = sortedHosts(hosts);
  assert.deepEqual(list.map((h) => h.id), ['a', 'b']);
  assert.equal(sortedHosts(null).length, 0);
});

test('mergeHostPatch: new host — patch applied, id forced, no stored secret', () => {
  const next = mergeHostPatch(undefined, { id: 'spoof', name: 'n', host: 'h', port: 22, user: 'u', auth: { type: 'key' } }, 'real-id');
  assert.equal(next.id, 'real-id');
  assert.equal(next.name, 'n');
  assert.deepEqual(next.auth, { type: 'key' });
});

test('mergeHostPatch: blank password keeps the stored one (write-only semantics)', () => {
  const stored = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'stored' } };
  const next = mergeHostPatch(stored, { id: 'h1', name: 'box2', host: 'h', port: 22, user: 'u', auth: { type: 'password' } }, 'h1');
  assert.equal(next.name, 'box2');
  assert.deepEqual(next.auth, { type: 'password', password: 'stored' });
});

test('mergeHostPatch: typed password overwrites the stored one', () => {
  const stored = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'old' } };
  const next = mergeHostPatch(stored, { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'new' } }, 'h1');
  assert.deepEqual(next.auth, { type: 'password', password: 'new' });
});

test('mergeHostPatch: switch to key clears the stored password', () => {
  const stored = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'stored' } };
  const next = mergeHostPatch(stored, { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '~/.ssh/id' } }, 'h1');
  assert.deepEqual(next.auth, { type: 'key', privateKeyPath: '~/.ssh/id' });
  assert.equal(Object.prototype.hasOwnProperty.call(next.auth, 'password'), false);
});

test('mergeHostPatch: partial patch keeps untouched fields from the stored entry', () => {
  const stored = {
    id: 'h1', name: 'box', host: 'h', port: 2222, user: 'u',
    auth: { type: 'key', privateKeyPath: '~/.ssh/id' }, knownHostsPath: '/tmp/kh', connectTimeoutMs: 5000,
  };
  const next = mergeHostPatch(stored, { name: 'renamed' }, 'h1');
  assert.equal(next.name, 'renamed');
  assert.equal(next.port, 2222);
  assert.equal(next.user, 'u');
  assert.deepEqual(next.auth, { type: 'key', privateKeyPath: '~/.ssh/id' });
  assert.equal(next.knownHostsPath, '/tmp/kh');
  assert.equal(next.connectTimeoutMs, 5000);
});

test('validateHostConfig: full valid host passes; missing/blank fields fail', () => {
  const ok = validateHostConfig({ id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' } });
  assert.equal(ok.ok, true);
  assert.equal(validateHostConfig({ name: '', host: 'h', port: 22, user: 'u', auth: { type: 'key' } }).ok, false);
  const spaced = validateHostConfig({ id: 'h1', name: 'box', host: 'a b', port: 22, user: 'u', auth: { type: 'key' } });
  assert.equal(spaced.ok, false);
  assert.equal(spaced.errors.host, 'noSpaces');
  const badAuth = validateHostConfig({ id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'token' } });
  assert.equal(badAuth.ok, false);
  assert.equal(badAuth.errors.auth, 'type');
  assert.equal(validateHostConfig({ id: 'h1', name: 'box', host: 'h', port: 'abc', user: 'u', auth: { type: 'key' } }).ok, false);
  assert.equal(validateHostConfig(null).ok, false);
});

test('formatHostErrors joins field=message pairs', () => {
  assert.equal(formatHostErrors({ name: 'required', host: 'noSpaces' }), 'name=required, host=noSpaces');
  assert.equal(formatHostErrors(undefined), 'invalid');
});

test('redactHosts strips every auth.password without touching the store', () => {
  const store = {
    h1: { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 's3cret' } },
    h2: { id: 'h2', name: 'keybox', host: 'k', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '~/.ssh/id' } },
  };
  const redacted = redactHosts(store);
  assert.deepEqual(redacted.h1.auth, { type: 'password' });
  assert.deepEqual(redacted.h2.auth, { type: 'key', privateKeyPath: '~/.ssh/id' });
  assert.equal(store.h1.auth.password, 's3cret'); // store untouched
  assert.deepEqual(redactHosts(null), {});
});

test('hostsSecretsList reports only hosts that actually store a password', () => {
  const hosts = {
    h1: { id: 'h1', auth: { type: 'password', password: 'x' } },
    h2: { id: 'h2', auth: { type: 'password' } },      // no stored password
    h3: { id: 'h3', auth: { type: 'key' } },
  };
  assert.deepEqual(hostsSecretsList(hosts), [{ path: ['hosts', 'h1', 'auth', 'password'], set: true }]);
  assert.deepEqual(hostsSecretsList({}), []);
});

test('mergeTestConfig: fills password from stored when form left it blank', () => {
  const cfg = { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'password' } };
  const stored = { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'secret' }, knownHostsPath: '/tmp/kh' };
  const merged = mergeTestConfig(cfg, stored);
  assert.equal(merged.auth.password, 'secret');
  assert.equal(merged.knownHostsPath, '/tmp/kh');
});

test('mergeTestConfig: client password wins; key path filled from stored', () => {
  const cfg = { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'typed' } };
  const stored = { id: 'h1', auth: { type: 'password', password: 'stored' } };
  assert.equal(mergeTestConfig(cfg, stored).auth.password, 'typed');

  const cfg2 = { id: 'h2', host: 'h', port: 22, user: 'u', auth: { type: 'key' } };
  const stored2 = { id: 'h2', auth: { type: 'key', privateKeyPath: '/k' } };
  assert.equal(mergeTestConfig(cfg2, stored2).auth.privateKeyPath, '/k');
});

test('mergeTestConfig: explicit transport fields survive and omitted fields inherit stored', () => {
  const stored = {
    id: 'h1', host: 'h', port: 22, user: 'u',
    auth: { type: 'key', privateKeyPath: '/k' },
    knownHostsPath: '/stored/known_hosts', connectTimeoutMs: 10_000, keepaliveIntervalMs: 15_000,
  };
  const full = mergeTestConfig({
    id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'key' },
    knownHostsPath: '/custom/known_hosts', connectTimeoutMs: 4_321, keepaliveIntervalMs: 8_765,
  }, stored);
  assert.equal(full.knownHostsPath, '/custom/known_hosts');
  assert.equal(full.connectTimeoutMs, 4_321);
  assert.equal(full.keepaliveIntervalMs, 8_765);
  assert.equal(full.auth.privateKeyPath, '/k');

  const partial = mergeTestConfig({ id: 'h1', knownHostsPath: ' /only/known_hosts ', connectTimeoutMs: 4_321 }, stored);
  assert.equal(partial.knownHostsPath, '/only/known_hosts');
  assert.equal(partial.connectTimeoutMs, 4_321);
  assert.equal(partial.keepaliveIntervalMs, 15_000);

  const omitted = mergeTestConfig({ id: 'h1' }, stored);
  assert.equal(omitted.knownHostsPath, '/stored/known_hosts');
  assert.equal(omitted.connectTimeoutMs, 10_000);
  assert.equal(omitted.keepaliveIntervalMs, 15_000);

  // Explicitly clearing knownHostsPath must not silently restore the stored path;
  // invalid timeout values fall back to the stored valid values.
  const cleared = mergeTestConfig({ id: 'h1', knownHostsPath: '', connectTimeoutMs: 0, keepaliveIntervalMs: -1 }, stored);
  assert.equal('knownHostsPath' in cleared, false);
  assert.equal(cleared.connectTimeoutMs, 10_000);
  assert.equal(cleared.keepaliveIntervalMs, 15_000);
  // null is an absent field, not an explicit clear: inherit the stored path.
  const nullPath = mergeTestConfig({ id: 'h1', knownHostsPath: null }, stored);
  assert.equal(nullPath.knownHostsPath, '/stored/known_hosts');
});

test('mergeHostPatch: explicit empty privateKeyPath clears the key; omitted path keeps it', () => {
  const stored = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '/old/key' } };
  const cleared = mergeHostPatch(stored, { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '' } }, 'h1');
  assert.deepEqual(cleared.auth, { type: 'key' });
  assert.equal(displayAuthMode(cleared), 'agent');
  const kept = mergeHostPatch(stored, { name: 'renamed' }, 'h1');
  assert.equal(kept.auth.privateKeyPath, '/old/key');
  const keyOmitted = mergeHostPatch(stored, { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' } }, 'h1');
  assert.equal(keyOmitted.auth.privateKeyPath, '/old/key');
});

test('mergeTestConfig: explicit empty privateKeyPath clears the key; omitted path keeps it', () => {
  const stored = { id: 'h1', host: 'target', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '/old/key' } };
  const cleared = mergeTestConfig({ id: 'h1', host: 'target', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '' } }, stored);
  assert.deepEqual(cleared.auth, { type: 'key' });
  assert.equal(displayAuthMode(cleared), 'agent');
  const kept = mergeTestConfig({ id: 'h1', host: 'target', port: 22, user: 'u', auth: { type: 'key' } }, stored);
  assert.equal(kept.auth.privateKeyPath, '/old/key');
  const partial = mergeTestConfig({ id: 'h1', host: 'target', port: 22, user: 'u' }, stored);
  assert.equal(partial.auth.privateKeyPath, '/old/key');
});

test('buildHostConfig: agent sends explicit privateKeyPath clear', () => {
  const agent = buildHostConfig({ name: 'a', host: 'h', port: '22', user: 'u', authType: 'agent' }, 'h1', '');
  assert.deepEqual(agent.auth, { type: 'key', privateKeyPath: '' });
});

test('mergeTestConfig: defaults when no stored host', () => {
  const merged = mergeTestConfig({ host: 'h', user: 'u' }, undefined);
  assert.equal(merged.port, 22);
  assert.deepEqual(merged.auth, { type: 'key' });
});

test('display helpers and messageOf', () => {
  assert.equal(displayHostTitle({ id: 'x', host: '203.0.113.10' }), '203.0.113.10 (x)');
  assert.equal(displayHostTitle({ id: 'x', name: 'Box' }), 'Box');
  assert.equal(displayAuthType({ auth: { type: 'password' } }), 'password');
  assert.equal(displayAuthType({ auth: { type: 'key' } }), 'key');
  assert.equal(displayAuthMode({ auth: { type: 'password' } }), 'password');
  assert.equal(displayAuthMode({ auth: { type: 'key', privateKeyPath: '/k' } }), 'key');
  assert.equal(displayAuthMode({ auth: { type: 'key' } }), 'agent');
  assert.equal(messageOf(new Error('boom')), 'boom');
  assert.equal(messageOf({ message: 'm' }), 'm');
  assert.equal(messageOf('raw'), 'raw');
});

test('proxyJump: merge keeps it and validation rejects self-reference', () => {
  const merged = mergeHostPatch({ id: 'h1', name: 'a', host: 'h', user: 'u', auth: { type: 'key' } }, { proxyJump: 'h2' }, 'h1');
  assert.equal(merged.proxyJump, 'h2');
  const kept = mergeHostPatch(merged, { name: 'b' }, 'h1');
  assert.equal(kept.proxyJump, 'h2');
  const cleared = mergeHostPatch(merged, { proxyJump: '' }, 'h1');
  assert.equal('proxyJump' in cleared, false);
  assert.equal(validateHostConfig({ id: 'h1', name: 'a', host: 'h', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'h1' }).ok, false);
  assert.equal(validateHostConfig({ id: 'h1', name: 'a', host: 'h', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'h2' }).ok, true);
  const withCommand = mergeHostPatch({ id: 'h1', name: 'a', host: 'h', port: 22, user: 'u', auth: { type: 'key' } }, { proxyCommand: 'nc %h %p' }, 'h1');
  assert.equal(withCommand.proxyCommand, 'nc %h %p');
  assert.equal(mergeHostPatch(withCommand, { name: 'b' }, 'h1').proxyCommand, 'nc %h %p');
});

test('mergeHostPatch: explicit empty proxyJump/proxyCommand clear the stored values', () => {
  const stored = {
    id: 'h1', name: 'box', host: 'h', port: 22, user: 'u',
    auth: { type: 'key' }, proxyJump: 'jump-1', proxyCommand: 'ssh -W %h:%p bastion',
  };
  const cleared = mergeHostPatch(stored, {
    id: 'h1', name: 'box', host: 'h', port: 22, user: 'u',
    auth: { type: 'key' }, proxyJump: '', proxyCommand: '   ', // trimmed to empty
  }, 'h1');
  assert.equal(Object.prototype.hasOwnProperty.call(cleared, 'proxyJump'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cleared, 'proxyCommand'), false);
  // Omitted keys still mean "keep the stored value" (partial patches).
  const kept = mergeHostPatch(stored, { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' } }, 'h1');
  assert.equal(kept.proxyJump, 'jump-1');
  assert.equal(kept.proxyCommand, 'ssh -W %h:%p bastion');
});

test('mergeHostPatch: a jump host can be replaced, not only removed', () => {
  const stored = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'old-jump' };
  const next = mergeHostPatch(stored, { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'new-jump' }, 'h1');
  assert.equal(next.proxyJump, 'new-jump');
});

test('mergeTestConfig: carries ProxyJump / ProxyCommand into the test connection', () => {
  const stored = { id: 'h1', host: 'target', user: 'u', auth: { type: 'key' }, proxyJump: 'jump-1' };
  // The form's current values win (testing what the editor shows).
  const typed = mergeTestConfig({ id: 'h1', host: 'target', user: 'u', proxyJump: 'jump-2', proxyCommand: 'ssh -W %h:%p bastion' }, stored);
  assert.equal(typed.proxyJump, 'jump-2');
  assert.equal(typed.proxyCommand, 'ssh -W %h:%p bastion');
  // Omitted fields fall back to the stored topology (partial config).
  const fallback = mergeTestConfig({ id: 'h1', host: 'target', user: 'u' }, stored);
  assert.equal(fallback.proxyJump, 'jump-1');
  // Explicit '' clears it: the user asked to test a direct connection.
  const cleared = mergeTestConfig({ id: 'h1', host: 'target', user: 'u', proxyJump: '', proxyCommand: '' }, stored);
  assert.equal('proxyJump' in cleared, false);
  assert.equal('proxyCommand' in cleared, false);
});

test('validateHostConfig rejects control characters that could inject into known_hosts', () => {
  const base = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' } };
  assert.equal(validateHostConfig(base).ok, true);
  const newline = validateHostConfig({ ...base, host: 'h\nssh-ed25519 AAAA' });
  assert.equal(newline.ok, false);
  assert.equal(newline.errors.host, 'controlChars');
  assert.equal(validateHostConfig({ ...base, user: 'u\nx' }).ok, false);
  assert.equal(validateHostConfig({ ...base, name: 'n\u0000' }).ok, false);
  assert.equal(validateHostConfig({ ...base, knownHostsPath: '/tmp/x\n' }).ok, false);
});


test('host folderId: form/build/merge/validate keep and clear the location', () => {
  const form = { name: 'box', host: 'h', port: '22', user: 'u', authType: 'agent' };
  assert.equal(validateHostForm(form).value.folderId, '');
  assert.equal(validateHostForm({ ...form, folderId: ' f1 ' }).value.folderId, 'f1');
  assert.equal(buildHostConfig({ ...form, folderId: ' f1 ' }, 'h1').folderId, 'f1');
  assert.equal('folderId' in buildHostConfig(form, 'h1'), false);
  const stored = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' }, folderId: 'f1' };
  const patch = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' } };
  assert.equal(mergeHostPatch(stored, patch, 'h1').folderId, 'f1');
  assert.equal(mergeHostPatch(stored, { ...patch, folderId: ' f2 ' }, 'h1').folderId, 'f2');
  assert.equal('folderId' in mergeHostPatch(stored, { ...patch, folderId: '' }, 'h1'), false);
  const base = { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' } };
  assert.equal(validateHostConfig({ ...base, folderId: 'f1' }).ok, true);
  assert.equal(validateHostConfig({ ...base, folderId: 'x'.repeat(129) }).ok, false);
  assert.equal(validateHostConfig({ ...base, folderId: 'a\u0001' }).ok, false);
});

test('folders: form/config validation trims names and bounds values', () => {
  assert.equal(validateFolderForm({ name: '  生产  ', parentId: ' f1 ' }).value.name, '生产');
  assert.equal(validateFolderForm({ name: '  生产  ', parentId: ' f1 ' }).value.parentId, 'f1');
  assert.equal(validateFolderForm({ name: '' }).errors.name, 'required');
  assert.equal(validateFolderForm({ name: 'x'.repeat(MAX_FOLDER_NAME + 1) }).errors.name, 'tooLong');
  assert.equal(validateFolderForm({ name: 'a\u0000b' }).errors.name, 'controlChars');
  assert.equal(validateFolderConfig({ id: 'f1', name: '生产', parentId: '' }).ok, true);
  assert.equal(validateFolderConfig({ id: '', name: '生产' }).ok, false);
  assert.equal(typeof newFolderId(), 'string');
  assert.notEqual(newFolderId(), newFolderId());
});

test('folders: path, descendants, move rules and sibling names', () => {
  const folders = {
    f1: { id: 'f1', name: '生产', parentId: '' },
    f2: { id: 'f2', name: '华东', parentId: 'f1' },
    f3: { id: 'f3', name: '测试', parentId: '' },
    orphan: { id: 'orphan', name: '孤儿', parentId: 'missing' },
    cycleA: { id: 'cycleA', name: 'A', parentId: 'cycleB' },
    cycleB: { id: 'cycleB', name: 'B', parentId: 'cycleA' },
  };
  assert.equal(folderPath(folders, 'f2'), '生产 / 华东');
  assert.equal(folderPath(folders, ''), '');
  assert.equal(folderPath(folders, 'missing'), '');
  assert.equal(canMoveFolder(folders, 'f1', ''), true);
  assert.equal(canMoveFolder(folders, 'f1', 'f2'), false); // into descendant
  assert.equal(canMoveFolder(folders, 'f1', 'f1'), false); // into itself
  assert.equal(canMoveFolder(folders, 'f2', 'f3'), true);
  assert.equal(canMoveFolder(folders, 'f3', 'missing'), false);
  assert.equal(folderNameTaken(folders, '', '生产'), true);
  assert.equal(folderNameTaken(folders, '', ' 生产 ', 'f1'), false);
  assert.equal(folderNameTaken(folders, 'f1', '华东'), true);
  assert.deepEqual([...folderSubtreeIds(folders, 'f1')].sort(), ['f1', 'f2']);
  assert.deepEqual(folderDeleteSummary(folders, [
    { id: 'h1', folderId: 'f2' }, { id: 'h2', folderId: 'f1' }, { id: 'h3' },
  ], 'f1'), { folders: 1, hosts: 2 });
});

test('buildHostTree: nested folders, sorting, orphans and root hosts', () => {
  const folders = {
    f1: { id: 'f1', name: '生产', parentId: '' },
    f2: { id: 'f2', name: '华东', parentId: 'f1' },
    f3: { id: 'f3', name: '测试', parentId: '' },
    missing: { id: 'missing', name: '孤儿', parentId: 'nope' },
  };
  const hosts = {
    h1: { id: 'h1', name: 'B host', host: 'b', user: 'u', folderId: 'f2' },
    h2: { id: 'h2', name: 'A host', host: 'a', user: 'u', folderId: 'f2' },
    h3: { id: 'h3', name: 'Root', host: 'r', user: 'u' },
    h4: { id: 'h4', name: 'Ghost', host: 'g', user: 'u', folderId: 'missing-folder' },
  };
  const tree = buildHostTree(hosts, folders);
  // Sort is code-unit based for CJK names: 孤 < 测 < 生.
  assert.deepEqual(tree.map((n) => n.type === 'folder' ? n.name : n.host.name), ['孤儿', '测试', '生产', 'Ghost', 'Root']);
  const prod = tree[2];
  assert.equal(prod.type, 'folder');
  assert.equal(prod.depth, 0);
  assert.equal(prod.children[0].type, 'folder');
  assert.equal(prod.children[0].name, '华东');
  assert.deepEqual(prod.children[0].children.map((n) => n.host.name), ['A host', 'B host']);
  // no folders at all → flat host list in title order
  assert.deepEqual(buildHostTree(hosts, {}).map((n) => n.host.name), ['A host', 'B host', 'Ghost', 'Root']);
  assert.deepEqual(buildHostTree({}, {}), []);
});

test('host folderId: redaction keeps the location', () => {
  const redacted = redactHosts({
    h1: { id: 'h1', name: 'box', host: 'h', user: 'u', auth: { type: 'password', password: 's' }, folderId: 'f1' },
  });
  assert.equal(redacted.h1.folderId, 'f1');
  assert.equal('password' in redacted.h1.auth, false);
});


test('avatarIndexOf is stable, bounded and id-derived', () => {
  assert.equal(avatarIndexOf('demo-local'), avatarIndexOf('demo-local'));
  assert.equal(avatarIndexOf(null), avatarIndexOf(''));
  for (const id of ['a', 'b', 'demo-local', 'x-y_z', '0b7f4a2c-1111-2222-3333-444455556666']) {
    const index = avatarIndexOf(id);
    assert.ok(Number.isInteger(index));
    assert.ok(index >= 0 && index < 5, id + ' -> ' + index);
  }
});
