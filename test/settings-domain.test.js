// dsh-remote-workspace — storage-domain tests (DSH 0.2 hosts storage).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOSTS_DOMAIN_SPEC,
  HostConfigSchema,
  FolderSchema,
  KeyAuthSchema,
  PasswordAuthSchema,
  openHostsDomain,
  readHostsDoc,
  hostsOfTable,
  foldersOfTable,
} from '../src/hosts/domain.js';

test('hosts domain spec: dsh_ssh_hosts, version 1, hosts + folders tables', () => {
  assert.equal(HOSTS_DOMAIN_SPEC.name, 'dsh_ssh_hosts');
  assert.match(HOSTS_DOMAIN_SPEC.name, /^[a-z][a-z0-9_]*$/);
  assert.equal(HOSTS_DOMAIN_SPEC.version, 1);
  assert.deepEqual(Object.keys(HOSTS_DOMAIN_SPEC.tables), ['hosts', 'folders']);
});

test('HostConfigSchema applies port/auth/timeout defaults', () => {
  const parsed = HostConfigSchema.parse({ id: 'x', name: 'box', host: 'h', user: 'u' });
  assert.equal(parsed.port, 22);
  assert.deepEqual(parsed.auth, { type: 'key' });
  assert.equal(parsed.connectTimeoutMs, 10_000);
  assert.equal(parsed.keepaliveIntervalMs, 15_000);
});

test('HostConfigSchema keeps key and password auth shapes', () => {
  assert.equal(KeyAuthSchema.parse({ type: 'key', privateKeyPath: '~/.ssh/id' }).privateKeyPath, '~/.ssh/id');
  assert.equal(KeyAuthSchema.parse({ type: 'key' }).privateKeyPath, undefined);
  // password may be absent (write-only field left blank) but stays a string when present
  assert.equal(PasswordAuthSchema.parse({ type: 'password', password: 's3cret' }).password, 's3cret');
  assert.equal(PasswordAuthSchema.parse({ type: 'password' }).password, undefined);
  assert.throws(() => HostConfigSchema.parse({ id: 'x', name: 'n', host: 'h', user: 'u', auth: { type: 'agent' } }));
  assert.throws(() => HostConfigSchema.parse({ id: 'x', name: 'n', host: 'h', user: 'u', port: 0 }));
});

test('openHostsDomain opens the spec and returns both tables', async () => {
  const calls = [];
  const hostsTable = { entries: () => [] };
  const foldersTable = { entries: () => [] };
  const ctx = {
    storageDomain: {
      async open(spec) {
        calls.push(spec);
        return {
          table: (name) => (name === 'hosts' ? hostsTable : name === 'folders' ? foldersTable : undefined),
          close: async () => {},
        };
      },
    },
  };
  const opened = await openHostsDomain(ctx);
  assert.equal(calls[0], HOSTS_DOMAIN_SPEC);
  assert.equal(opened.hostsTable, hostsTable);
  assert.equal(opened.foldersTable, foldersTable);
  assert.equal(typeof opened.domain.close, 'function');
});

test('readHostsDoc maps both tables; null tables → empty containers', () => {
  const hostsTable = {
    entries: () => [['h1', { id: 'h1', name: 'box' }], ['h2', { id: 'h2', name: 'keybox' }]],
  };
  const foldersTable = {
    entries: () => [['f1', { id: 'f1', name: '生产', parentId: '' }]],
  };
  const doc = readHostsDoc(hostsTable, foldersTable);
  assert.deepEqual(doc.hosts, {
    h1: { id: 'h1', name: 'box' },
    h2: { id: 'h2', name: 'keybox' },
  });
  assert.deepEqual(doc.folders, { f1: { id: 'f1', name: '生产', parentId: '' } });
  assert.deepEqual(doc.doc, { hosts: doc.hosts, folders: doc.folders });
  assert.deepEqual(readHostsDoc(null, null), { doc: { hosts: {}, folders: {} }, hosts: {}, folders: {} });
  assert.deepEqual(hostsOfTable(undefined), {});
  assert.deepEqual(foldersOfTable(undefined), {});
});


test('HostConfigSchema accepts an optional folderId', () => {
  const base = { id: 'h1', name: 'box', host: 'h', user: 'u' };
  assert.equal(HostConfigSchema.parse({ ...base, folderId: 'f1' }).folderId, 'f1');
  assert.equal(HostConfigSchema.parse(base).folderId, undefined);
});

test('FolderSchema requires a non-empty trimmed name and allows a parent', () => {
  assert.deepEqual(FolderSchema.parse({ id: 'f1', name: ' 生产 ', parentId: 'f0' }), { id: 'f1', name: '生产', parentId: 'f0' });
  assert.equal(FolderSchema.parse({ id: 'f1', name: '根' }).parentId, undefined);
  assert.throws(() => FolderSchema.parse({ id: 'f1', name: '   ' }));
  assert.throws(() => FolderSchema.parse({ id: 'f1', name: 'x'.repeat(41) }));
});
