// dsh-remote-workspace — functional unit test of the host Typert remote service.
// Requires the peer deps installed by pnpm install (cordis + typert-protocol
// live under packages/dsh-ssh/node_modules). Verifies the service registers a
// visible typertRemote binding and that testConnection merges stored secrets
// before delegating to the pool.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { bindTypertRemote, remoteMethods } from '@deepseek-ai/dsh-typert-protocol';
import { SshRemoteService, parseSemver, compareSemver, latestVersionTag } from '../src/remote/service.js';
import { SshError, HOST_KEY_UNKNOWN_STAGE, sshKeyFingerprint, sshKeyTypeFromBlob, knownHostsLine } from '../src/ssh/pool.js';
import { encodeRemotePath, mapRemoteToLocal } from '../src/workspace/router.js';
import { HOST_TYPERT_CONTRIBUTION } from '../src/remote/contract.js';

test('SshRemoteService registers a typertRemote binding for namespace ssh', () => {
  const ctx = new Context();
  const calls = [];
  const pool = { testConnection: async (cfg) => { calls.push(cfg); return { ok: true, banner: 'echo ok' }; } };
  const svc = new SshRemoteService(ctx, pool);
  // ctx.get returns a traced proxy; the gateway unwraps via symbols.original
  // and then requires binding.service === original — check that relation here.
  const proxy = ctx.get('ssh');
  assert.equal(typeof proxy.testConnection, 'function');
  assert.equal(svc.typertRemote.service, svc);
  assert.equal(svc.typertRemote.serviceKey, 'ssh');
  assert.equal(svc.typertRemote.namespace, 'ssh');
  ctx.dispose?.();
});

test('remoteMethods on the plain-JS service is empty (no decorators) — strict contribution carries the endpoint', () => {
  // Uses the strict-registry route (ctx.typert.register) over SRC decorators,
  // so the endpoint identity comes from HOST_TYPERT_CONTRIBUTION, not decorator markers.
  const ctx = new Context();
  const pool = { testConnection: async () => ({ ok: false, error: 'x' }) };
  const svc = new SshRemoteService(ctx, pool);
  assert.equal(remoteMethods(svc).length, 0);
  assert.equal(HOST_TYPERT_CONTRIBUTION.invocations[0].namespace + '/' + HOST_TYPERT_CONTRIBUTION.invocations[0].method, 'ssh/testConnection');
  assert.equal(HOST_TYPERT_CONTRIBUTION.invocations[0].service, 'ssh');
  ctx.dispose?.();
});

test('testConnection merges stored password into the pool call when the form left it blank', async () => {
  const ctx = new Context();
  const calls = [];
  const pool = { testConnection: async (cfg) => { calls.push(cfg); return { ok: true, banner: 'ok' }; } };
  const svc = new SshRemoteService(ctx, pool);
  svc.setStoredResolver((id) => (id === 'h1' ? {
    id: 'h1', host: 'h', port: 22, user: 'u',
    auth: { type: 'password', password: 'stored-secret' },
    knownHostsPath: '/tmp/kh',
  } : undefined));
  const result = await svc.testConnection({ cfg: { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'password' } } });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].auth.password, 'stored-secret');
  assert.equal(calls[0].knownHostsPath, '/tmp/kh');
  ctx.dispose?.();
});

test('testConnection keeps a full saved known_hosts/timeout/keepalive config for the retest', async () => {
  const ctx = new Context();
  const calls = [];
  const pool = { testConnection: async (cfg) => { calls.push(cfg); return { ok: true, banner: 'ok' }; } };
  const svc = new SshRemoteService(ctx, pool);
  const stored = {
    id: 'h1', host: '127.0.0.1', port: 2222, user: 'u',
    auth: { type: 'key', privateKeyPath: '/tmp/id' },
    knownHostsPath: '/tmp/custom-known_hosts', connectTimeoutMs: 4_321, keepaliveIntervalMs: 8_765,
  };
  svc.setStoredResolver((id) => (id === 'h1' ? stored : undefined));
  // The connection list sends the whole saved host (the post-trust retest path).
  const full = { ...stored, auth: { type: 'key' }, connectedAt: 1 };
  await svc.testConnection({ cfg: full });
  assert.equal(calls[0].knownHostsPath, '/tmp/custom-known_hosts');
  assert.equal(calls[0].connectTimeoutMs, 4_321);
  assert.equal(calls[0].keepaliveIntervalMs, 8_765);
  assert.equal(calls[0].auth.privateKeyPath, '/tmp/id');

  // A partial cfg (id only) still inherits every stored transport field.
  await svc.testConnection({ cfg: { id: 'h1' } });
  assert.equal(calls[1].knownHostsPath, '/tmp/custom-known_hosts');
  assert.equal(calls[1].connectTimeoutMs, 4_321);
  assert.equal(calls[1].keepaliveIntervalMs, 8_765);
  ctx.dispose?.();
});

test('testConnection passes a typed client password through (client wins)', async () => {
  const ctx = new Context();
  const calls = [];
  const pool = { testConnection: async (cfg) => { calls.push(cfg); return { ok: false, error: 'boom' }; } };
  const svc = new SshRemoteService(ctx, pool);
  const result = await svc.testConnection({ cfg: { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'typed' } } });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'boom');
  assert.equal(calls[0].auth.password, 'typed');
  ctx.dispose?.();
});

test('testConnection tolerates malformed requests (empty cfg -> key default, no throw)', async () => {
  const ctx = new Context();
  const calls = [];
  const pool = { testConnection: async (cfg) => { calls.push(cfg); return { ok: false, error: 'no host' }; } };
  const svc = new SshRemoteService(ctx, pool);
  const result = await svc.testConnection(null);
  assert.equal(result.ok, false);
  assert.equal(calls[0].auth.type, 'key');
  ctx.dispose?.();
});

test('bindTypertRemote is the exact binding shape the gateway validates', () => {
  // dsh-api-gateway readBinding requires service === original, serviceKey, namespace strings.
  const holder = { key: 'x' };
  const binding = bindTypertRemote(holder, 'ssh');
  assert.equal(binding.service, holder);
  assert.equal(binding.serviceKey, 'ssh');
  assert.equal(binding.namespace, 'ssh');
});

// ---------- CRUD over the Typert channel (storage-domain backed) ----------

/** Minimal in-memory `hosts` table double (get/entries/put/delete). */
function makeHostsTable(initialHosts) {
  const records = new Map(Object.entries(initialHosts ?? {}));
  return {
    lastWrite: null,
    get: (id) => records.get(id),
    entries: () => records.entries(),
    _records: records,
    async put(id, value) { this.lastWrite = { op: 'put', id, value }; records.set(id, value); },
    async delete(id) { this.lastWrite = { op: 'delete', id }; records.delete(id); },
  };
}

function makeService(pool, table) {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, pool ?? { testConnection: async () => ({ ok: false, error: 'x' }) });
  svc.setHostsTable(table);
  return { ctx, svc };
}

test('listHosts returns the REDACTED dict + secrets + writable', () => {
  const table = makeHostsTable({
    h1: { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 's3cret' }, knownHostsPath: '/tmp/kh' },
    h2: { id: 'h2', name: 'keybox', host: 'k', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '~/.ssh/id' } },
  });
  const { ctx, svc } = makeService({}, table);
  const result = svc.listHosts();
  assert.deepEqual(result.hosts.h1.auth, { type: 'password' }); // password stripped
  assert.equal(result.hosts.h1.knownHostsPath, '/tmp/kh');       // non-secret fields survive
  assert.deepEqual(result.hosts.h2.auth, { type: 'key', privateKeyPath: '~/.ssh/id' });
  assert.equal(result.revision, 0);
  assert.deepEqual(result.secrets, [{ path: ['hosts', 'h1', 'auth', 'password'], set: true }]);
  assert.equal(result.writable, true);
  assert.equal(table.get('h1').auth.password, 's3cret'); // store untouched
  ctx.dispose?.();
});

test('listHosts tolerates a missing hosts table (empty state)', () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, { testConnection: async () => ({ ok: false, error: 'x' }) });
  const result = svc.listHosts();
  assert.deepEqual(result.hosts, {});
  assert.deepEqual(result.secrets, []);
  assert.equal(result.revision, 0);
  assert.equal(result.writable, true);
  ctx.dispose?.();
});

test('saveHost creates a new host (put op, id authoritative, no stored secret)', async () => {
  const table = makeHostsTable({});
  const { ctx, svc } = makeService({}, table);
  const result = await svc.saveHost('h-new', { id: 'spoofed', name: 'n', host: 'h', port: 22, user: 'u', auth: { type: 'key' } }, 0);
  assert.deepEqual(result, { ok: true });
  assert.equal(table.lastWrite.op, 'put');
  assert.equal(table.lastWrite.id, 'h-new');
  assert.equal(table.get('h-new').id, 'h-new'); // id forced, patch.id ignored
  assert.equal(table.get('h-new').name, 'n');
  ctx.dispose?.();
});

test('saveHost edit keeps the stored password when the patch omits it', async () => {
  const table = makeHostsTable({
    h1: { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'stored' } },
  });
  const { ctx, svc } = makeService({}, table);
  await svc.saveHost('h1', { id: 'h1', name: 'box2', host: 'h', port: 22, user: 'u', auth: { type: 'password' } }, 0);
  const saved = table.get('h1');
  assert.equal(saved.name, 'box2');
  assert.deepEqual(saved.auth, { type: 'password', password: 'stored' });
  ctx.dispose?.();
});

test('saveHost overwrites the password when the patch carries one', async () => {
  const table = makeHostsTable({
    h1: { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'old' } },
  });
  const { ctx, svc } = makeService({}, table);
  await svc.saveHost('h1', { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'new' } }, 0);
  assert.deepEqual(table.get('h1').auth, { type: 'password', password: 'new' });
  ctx.dispose?.();
});

test('saveHost switching to key auth clears the stored password', async () => {
  const table = makeHostsTable({
    h1: { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'password', password: 'stored' } },
  });
  const { ctx, svc } = makeService({}, table);
  await svc.saveHost('h1', { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key', privateKeyPath: '~/.ssh/id' } }, 0);
  assert.deepEqual(table.get('h1').auth, { type: 'key', privateKeyPath: '~/.ssh/id' });
  assert.equal('password' in table.get('h1').auth, false);
  ctx.dispose?.();
});

test('saveHost rejects an invalid host config host-side (remote values not trusted)', async () => {
  const table = makeHostsTable({});
  const { ctx, svc } = makeService({}, table);
  await assert.rejects(() => svc.saveHost('h1', { name: '', host: 'h', user: 'u', auth: { type: 'key' } }, 0), /主机配置无效/);
  assert.equal(table.lastWrite, null); // nothing persisted
  ctx.dispose?.();
});

test('deleteHost deletes the entry and is idempotent for missing ids', async () => {
  const table = makeHostsTable({ h1: { id: 'h1', name: 'a', host: 'h', user: 'u', auth: { type: 'key' } } });
  const { ctx, svc } = makeService({}, table);
  const missing = await svc.deleteHost('nope', 0);
  assert.deepEqual(missing, { ok: true });
  assert.equal(table.lastWrite, null); // no write for a missing id

  await svc.deleteHost('h1', 0);
  assert.deepEqual(table.lastWrite, { op: 'delete', id: 'h1' });
  assert.equal(table.get('h1'), undefined);
  ctx.dispose?.();
});

test('saveHost throws a clear error when no storage table is wired', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, { testConnection: async () => ({ ok: false, error: 'x' }) });
  await assert.rejects(() => svc.saveHost('h1', { name: 'a', host: 'h', user: 'u', auth: { type: 'key' } }), /storage unavailable/);
  ctx.dispose?.();
});

// ---------- Remote directory browse + placeholder creation ----------

const M4_HOST = { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'key' } };

/** Fake connection pool: acquire captures received (STORED) config, returns fixed conn. */
function makeBrowsePool(conn, onAcquire) {
  return {
    acquire: async (cfg) => { if (onAcquire) onAcquire(cfg); return conn; },
    release: () => {},
    testConnection: async () => ({ ok: false, error: 'x' }),
  };
}

/** Service with settings + stored resolver (connection endpoints use resolveStored, placeholder uses settingsApi). */
function makeBrowseService(pool, table, stored) {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, pool ?? { testConnection: async () => ({ ok: false, error: 'x' }) });
  svc.setHostsTable(table);
  svc.setStoredResolver((id) => (stored && stored[id]) || undefined);
  return { ctx, svc };
}

test('listRemoteDir lists via SFTP with ls metadata and sorts directories first, then by name', async () => {
  const listDir = async () => [
    { name: 'zeta.txt', type: 'file', size: 3, mtime: 1, longname: '-rw-r--r-- 1 u g 3 Jan 1 00:00 zeta.txt', mode: 0o100644, uid: 1, gid: 2 },
    { name: 'alpha', type: 'dir', size: 0, mtime: 1, longname: 'drwxr-xr-x 2 u g 0 Jan 1 00:00 alpha', mode: 0o040755, uid: 1, gid: 2 },
    { name: 'beta.txt', type: 'file', size: 5, mtime: 2, longname: '-rw-r--r-- 1 u g 5 Jan 1 00:00 beta.txt', mode: 0o100644, uid: 1, gid: 2 },
    { name: 'Gamma', type: 'dir', size: 0, mtime: 3, longname: 'drwxr-xr-x 2 u g 0 Jan 1 00:00 Gamma', mode: 0o040755, uid: 1, gid: 2 },
  ];
  const conn = { sftp: async () => ({ listDir }), fs: async () => ({ stat: async () => ({ type: 'directory' }), listDir }), exec: async () => ({ code: 0, stdout: '', stderr: '' }) };
  let acquired = null;
  const { ctx, svc } = makeBrowseService(makeBrowsePool(conn, (cfg) => { acquired = cfg; }), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const result = await svc.listRemoteDir('h1', '/data');
  assert.deepEqual(result.map((e) => e.name), ['Gamma', 'alpha', 'beta.txt', 'zeta.txt']);
  assert.equal(result[0].type, 'dir');
  assert.equal(result[0].permissions, 'drwxr-xr-x');
  assert.equal(result[0].owner, 'u');
  assert.equal(result[0].group, 'g');
  assert.equal(result[0].links, '2');
  assert.deepEqual(acquired, { ...M4_HOST, id: 'h1' }); // acquire uses STORED config
  ctx.dispose?.();
});

test('listRemoteDir validates that its target is a directory before listing', async () => {
  let listCalls = 0;
  const conn = { fs: async () => ({
    stat: async (path) => path === '/data' ? { type: 'directory' }
      : path === '/file' ? { type: 'file' } : undefined,
    listDir: async () => { listCalls += 1; return []; },
  }) };
  const { ctx, svc } = makeBrowseService(makeBrowsePool(conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  assert.deepEqual(await svc.listRemoteDir('h1', '/data'), []);
  await assert.rejects(() => svc.listRemoteDir('h1', '/file'), (err) => err instanceof SshError && err.stage === 'sftp-readdir' && /not a directory/.test(err.message));
  await assert.rejects(() => svc.listRemoteDir('h1', '/missing'), (err) => err instanceof SshError && err.stage === 'sftp-readdir' && /does not exist/.test(err.message));
  assert.equal(listCalls, 1);
  ctx.dispose?.();
});

test('searchRemoteFiles runs the find command, relativizes and ranks hits', async () => {
  const calls = [];
  const stdout = [
    '1796311093\t-rw-r--r--\t1\tu\tg\t265\t/data/docs/readme.md',
    '1796311094\t-rw-r--r--\t1\tu\tg\t12\t/data/src/read-this.js',
    '1796311095\t-rw-r--r--\t1\tu\tg\t9\t/data/README.md',
  ].join('\n');
  const conn = {
    exec: async (cmd) => { calls.push(cmd); return { code: 0, stdout, stderr: '' }; },
    sftp: async () => ({ listDir: async () => [] }),
    fs: async () => ({ listDir: async () => [] }),
  };
  const { ctx, svc } = makeBrowseService(makeBrowsePool(conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const result = await svc.searchRemoteFiles('h1', '/data', 'read');
  assert.equal(calls.length, 1);
  assert.match(calls[0], /-iname '\*read\*'/);
  assert.deepEqual(result.entries.map((e) => e.relPath), ['README.md', 'docs/readme.md', 'src/read-this.js']);
  assert.equal(result.entries[0].name, 'README.md');
  assert.equal(result.entries[0].size, 9);
  assert.equal(result.entries[0].permissions, '-rw-r--r--');
  assert.equal(result.truncated, false);
  ctx.dispose?.();
});

test('searchRemoteFiles rejects an empty query', async () => {
  const { ctx, svc } = makeBrowseService(makeBrowsePool(null), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  await assert.rejects(() => svc.searchRemoteFiles('h1', '/data', '   '), /query is required/);
  ctx.dispose?.();
});

test('listRemoteDir rejects a missing remote path and an unconfigured host (SshError)', async () => {
  const { ctx, svc } = makeBrowseService(makeBrowsePool(null), makeHostsTable({}), {});
  await assert.rejects(() => svc.listRemoteDir('h1', ''), (err) => err instanceof SshError && err.stage === 'sftp-readdir' && /path is required/.test(err.message));
  await assert.rejects(() => svc.listRemoteDir('nope', '/x'), (err) => err instanceof SshError && err.stage === 'resolve-host' && /not configured/.test(err.message));
  ctx.dispose?.();
});

test('statRemote reads raw SFTP stat with mtime; ENOENT maps to null', async () => {
  const statRaw = (p, cb) => cb(null, { size: 42, mtime: 1234, isDirectory: () => true, isFile: () => false });
  const conn = { sftp: async () => ({ listDir: async () => [] }), fs: async () => ({ stat: async () => ({ type: 'directory', size: 42, mtime: 1234 }) }), exec: async () => ({ code: 0, stdout: '', stderr: '' }) };
  const { ctx, svc } = makeBrowseService(makeBrowsePool(conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  assert.deepEqual(await svc.statRemote('h1', '/data'), { type: 'directory', size: 42, mtime: 1234 });
  // ENOENT (ssh2 code 2) -> null
  const missingConn = { sftp: async () => ({ listDir: async () => [] }), fs: async () => ({ stat: async () => undefined }), exec: async () => ({ code: 0, stdout: '', stderr: '' }) };
  const svc2 = makeBrowseService(makeBrowsePool(missingConn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST }).svc;
  assert.equal(await svc2.statRemote('h1', '/nope'), null);
  ctx.dispose?.();
});

test('resolveRemoteHome execs echo $HOME and returns the absolute home', async () => {
  const exec = async () => ({ code: 0, stdout: '/home/devuser\n', stderr: '' });
  const conn = { sftp: async () => ({ listDir: async () => [] }), exec };
  const { ctx, svc } = makeBrowseService(makeBrowsePool(conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  assert.equal(await svc.resolveRemoteHome('h1'), '/home/devuser');
  // exec failure -> SshError(stage exec)
  const badExec = async () => ({ code: 127, stdout: '', stderr: 'command not found' });
  const svc2 = makeBrowseService(makeBrowsePool({ sftp: async () => ({ listDir: async () => [] }), exec: badExec }), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST }).svc;
  await assert.rejects(() => svc2.resolveRemoteHome('h1'), (err) => err instanceof SshError && err.stage === 'exec' && /exit 127/.test(err.message));
  ctx.dispose?.();
});

test('createPlaceholder validates the host in dsh-ssh-hosts and creates a real dir under env root', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: M4_HOST }), {});
    svc.env = { DSH_HOME: tmp };
    const result = await svc.createPlaceholder('h1', '/data/work');
    assert.equal(result.hostId, 'h1');
    assert.equal(result.remotePath, '/data/work');
    assert.ok(result.localPath.startsWith(tmp + pathMod.sep + 'remote' + pathMod.sep));
    assert.equal(result.localPath, pathMod.join(tmp, 'remote', 'h1', encodeRemotePath('/data/work')));
    assert.equal(fsMod.statSync(result.localPath).isDirectory(), true);
    // Real directory, not symlink (macOS /var -> /private canonical comparison)
    assert.equal(
      fsMod.realpathSync(result.localPath),
      pathMod.join(fsMod.realpathSync(tmp), 'remote', 'h1', encodeRemotePath('/data/work')),
    );
    // Idempotent
    assert.deepEqual(await svc.createPlaceholder('h1', '/data/work'), result);
    // Unconfigured host / relative path -> SshError
    await assert.rejects(() => svc.createPlaceholder('nope', '/x'), (err) => err instanceof SshError && err.stage === 'placeholder' && /not configured/.test(err.message));
    await assert.rejects(() => svc.createPlaceholder('h1', 'rel'), (err) => err instanceof SshError && err.stage === 'placeholder' && /must be absolute/.test(err.message));
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPlaceholder explicit registry: workspace title = bare remote basename', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const creates = [];
    const registry = {
      create: async (path, title) => {
        creates.push({ path, title });
        return { title, setTitle: async () => {} };
      },
    };
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: M4_HOST }), {});
    svc.env = { DSH_HOME: tmp };
    svc.setWorkspaceRegistry(() => registry);
    const result = await svc.createPlaceholder('h1', '/home/devuser/workspace');
    assert.equal(creates.length, 1);
    assert.equal(creates[0].path, result.localPath);
    // The host is metadata (sidebar chip), not part of the title.
    assert.equal(creates[0].title, 'workspace');
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPlaceholder auto-fixes legacy base64 title to basename, preserves user-edited title', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: M4_HOST }), {});
    svc.env = { DSH_HOME: tmp };
    // Legacy bug: title equals encoded segment -> auto-rename to basename
    const renames = [];
    svc.setWorkspaceRegistry(() => ({
      create: async (path, title) => ({
        title: encodeRemotePath('/data/work'),
        setTitle: async (t) => { renames.push(t); },
      }),
    }));
    await svc.createPlaceholder('h1', '/data/work');
    // Encoded segment upgrades to the plain basename.
    assert.deepEqual(renames, ['work']);
    // User-edited title (non-encoded) -> untouched
    const renames2 = [];
    svc.setWorkspaceRegistry(() => ({
      create: async () => ({
        title: 'my server',
        setTitle: async (t) => { renames2.push(t); },
      }),
    }));
    await svc.createPlaceholder('h1', '/data/work');
    assert.deepEqual(renames2, []);
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPlaceholder title stays the basename even when the host has a display name', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const creates = [];
    const registry = { create: async (path, title) => { creates.push({ path, title }); return { title, setTitle: async () => {} }; } };
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: { ...M4_HOST, name: 'devuser' } }), {});
    svc.env = { DSH_HOME: tmp };
    svc.setWorkspaceRegistry(() => registry);
    await svc.createPlaceholder('h1', '/home/devuser/workspace');
    assert.equal(creates[0].title, 'workspace');
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPlaceholder migrates the old `host / basename` title to the bare basename; idempotent', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: { ...M4_HOST, name: 'devuser' } }), {});
    svc.env = { DSH_HOME: tmp };
    // Previous public format: "host / basename" -> upgrade to the plain basename.
    const renames = [];
    svc.setWorkspaceRegistry(() => ({
      create: async () => ({ title: 'devuser / work', setTitle: async (t) => { renames.push(t); } }),
    }));
    await svc.createPlaceholder('h1', '/data/work');
    assert.deepEqual(renames, ['work']);
    // Idempotent: a plain basename, or a title the user typed, is left alone.
    const renames2 = [];
    svc.setWorkspaceRegistry(() => ({
      create: async () => ({ title: 'work', setTitle: async (t) => { renames2.push(t); } }),
    }));
    await svc.createPlaceholder('h1', '/data/work');
    assert.deepEqual(renames2, []);
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPlaceholder preserves user custom title containing host identifier, does not overwrite', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: { ...M4_HOST, name: 'devuser' } }), {});
    svc.env = { DSH_HOME: tmp };
    // User manually named title with host identifier (different from current format) -> untouched
    const renames = [];
    svc.setWorkspaceRegistry(() => ({
      create: async () => ({ title: 'work · my-note', setTitle: async (t) => { renames.push(t); } }),
    }));
    await svc.createPlaceholder('h1', '/data/work');
    assert.deepEqual(renames, []);
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPlaceholder migrates legacy `basename · host` format to the bare basename', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: { ...M4_HOST, name: 'devuser' } }), {});
    svc.env = { DSH_HOME: tmp };
    // Legacy auto title `work · devuser` (hostName=devuser) -> upgrade to the basename.
    const renames = [];
    svc.setWorkspaceRegistry(() => ({
      create: async () => ({ title: 'work · devuser', setTitle: async (t) => { renames.push(t); } }),
    }));
    await svc.createPlaceholder('h1', '/data/work');
    assert.deepEqual(renames, ['work']);
    // Already migrated -> idempotent no-op
    const renames2 = [];
    svc.setWorkspaceRegistry(() => ({
      create: async () => ({ title: 'work', setTitle: async (t) => { renames2.push(t); } }),
    }));
    await svc.createPlaceholder('h1', '/data/work');
    assert.deepEqual(renames2, []);
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

test('createPlaceholder registry failure -> SshError(stage placeholder), no silent fallback', async () => {
  const fsMod = await import('node:fs');
  const osMod = await import('node:os');
  const pathMod = await import('node:path');
  const tmp = fsMod.mkdtempSync(pathMod.join(osMod.tmpdir(), 'dsh-m4-svc-'));
  try {
    const { ctx, svc } = makeBrowseService(null, makeHostsTable({ h1: M4_HOST }), {});
    svc.env = { DSH_HOME: tmp };
    svc.setWorkspaceRegistry(() => ({
      create: async () => { throw new Error('registry boom'); },
    }));
    await assert.rejects(
      () => svc.createPlaceholder('h1', '/data'),
      (err) => err instanceof SshError && err.stage === 'placeholder' && /registry boom/.test(err.message),
    );
    ctx.dispose?.();
  } finally {
    fsMod.rmSync(tmp, { recursive: true, force: true });
  }
});

// TOFU: host-side trust persistence + structured host-key-unknown browse results
test('trustHostKey appends the confirmed key to a temp known_hosts, idempotently, fingerprint-validated', async () => {
  const ctx = new Context();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsh-ssh-trust-'));
  const kh = path.join(dir, 'known_hosts');
  try {
    const svc = new SshRemoteService(ctx, null);
    svc.setStoredResolver((id) => (id === 'h1' ? {
      id: 'h1', host: 'tofu.example', port: 2222, user: 'u', auth: { type: 'key' }, knownHostsPath: kh,
    } : undefined));
    // Build a raw host key blob with algorithm prefix (matches ssh2 hostVerifier shape)
    const algo = 'ssh-ed25519';
    const pre = Buffer.alloc(4); pre.writeUInt32BE(algo.length, 0);
    const blob = Buffer.concat([pre, Buffer.from(algo), Buffer.from('pubkey-bytes-here')]);
    const b64 = blob.toString('base64');
    const fp = sshKeyFingerprint(blob);
    const keyType = sshKeyTypeFromBlob(blob);
    const first = await svc.trustHostKey('h1', b64, fp);
    assert.equal(first.ok, true);
    assert.equal(first.appended, true);
    assert.equal(first.keyType, 'ssh-ed25519');
    assert.ok(readFileSync(kh, 'utf8').includes(knownHostsLine('tofu.example', 2222, keyType, b64)));
    // Idempotent
    const second = await svc.trustHostKey('h1', b64, fp);
    assert.equal(second.appended, false);
    // Fingerprint mismatch -> reject write
    await assert.rejects(() => svc.trustHostKey('h1', b64, 'SHA256:WRONG'), /does not match/);
    // Host not configured -> reject
    await assert.rejects(() => svc.trustHostKey('nope', b64, fp), /not configured/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    ctx.dispose?.();
  }
});

test('trustHostKey accepts a tested draft endpoint on a fresh profile without a saved host', async (t) => {
  const ctx = new Context();
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsh-ssh-draft-trust-'));
  t.after(() => {
    ctx.dispose?.();
    rmSync(dir, { recursive: true, force: true });
  });
  t.mock.method(os, 'homedir', () => dir);
  const kh = path.join(dir, '.ssh', 'known_hosts');
  const cfg = { id: 'draft', host: 'new.example', port: 2222 };
  const blob = Buffer.concat([Buffer.from([0, 0, 0, 11]), Buffer.from('ssh-ed25519'), Buffer.alloc(4)]);
  const rawKeyBase64 = blob.toString('base64');
  const fingerprint = sshKeyFingerprint(blob);
  const svc = new SshRemoteService(ctx, {
    testConnection: async ({ id, host, port }) => ({
      ok: false, stage: HOST_KEY_UNKNOWN_STAGE, hostId: id, host, port, rawKeyBase64, fingerprint,
    }),
  });

  const { trustPrompt } = await svc.testConnection({ cfg });
  assert.ok(trustPrompt);
  await assert.rejects(() => svc.trustHostKey('another-host', rawKeyBase64, fingerprint, trustPrompt), /does not match/);
  await assert.rejects(() => svc.trustHostKey(cfg.id, rawKeyBase64, 'SHA256:WRONG', trustPrompt), /does not match/);
  const outcome = await svc.trustHostKey(cfg.id, rawKeyBase64, fingerprint, trustPrompt);
  assert.equal(outcome.appended, true);
  assert.equal(readFileSync(kh, 'utf8'), knownHostsLine(cfg.host, cfg.port, 'ssh-ed25519', rawKeyBase64) + '\n');
  assert.equal(svc.resolveStored(cfg.id), undefined);
});

test('resolveRemoteHome surfaces a host-key-unknown as a structured VALUE (not a throw) for TOFU', async () => {
  const ctx = new Context();
  const unknownErr = new SshError({
    hostId: 'h1', stage: HOST_KEY_UNKNOWN_STAGE, message: 'unknown host key',
    host: 'tofu.example', port: 2222, fingerprint: 'SHA256:abc', rawKeyBase64: 'Zm9v', keyType: 'ssh-ed25519',
  });
  const pool = { acquire: async () => { throw unknownErr; } };
  const svc = new SshRemoteService(ctx, pool);
  svc.setStoredResolver((id) => (id === 'h1' ? { id: 'h1', host: 'tofu.example', port: 2222, user: 'u', auth: { type: 'key' } } : undefined));
  const res = await svc.resolveRemoteHome('h1');
  assert.equal(res.stage, HOST_KEY_UNKNOWN_STAGE);
  assert.equal(res.ok, false);
  assert.equal(res.host, 'tofu.example');
  assert.equal(res.port, 2222);
  assert.equal(res.fingerprint, 'SHA256:abc');
  assert.equal(res.rawKeyBase64, 'Zm9v');
  assert.equal(res.keyType, 'ssh-ed25519');
  ctx.dispose?.();
});

test('workspacePresence maps placeholder workspaces to hosts and caches each probe', async () => {
  const ctx = new Context();
  const probed = [];
  const probeOptions = [];
  const pool = {
    testConnection: async (cfg, options) => {
      probed.push(cfg.id);
      probeOptions.push(options);
      return cfg.id === 'h1' ? { ok: true, banner: 'ok' } : { ok: false, error: 'unreachable' };
    },
  };
  const svc = new SshRemoteService(ctx, pool);
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-presence-root' };
  const stored = {
    h1: { id: 'h1', host: 'a.example', port: 22, user: 'u', auth: { type: 'key' } },
    h2: { id: 'h2', host: 'b.example', port: 22, user: 'u', auth: { type: 'key' } },
  };
  svc.setStoredResolver((id) => stored[id]);
  svc.resolveWorkspaceRegistry = () => ({
    list: () => [
      { id: 'w1', path: '/tmp/dsh-presence-root/h1/' + encodeRemotePath('/srv/app') },
      { id: 'w2', path: '/tmp/dsh-presence-root/h2/' + encodeRemotePath('/data') },
      { id: 'w3', path: '/tmp/dsh-presence-root/gone/' + encodeRemotePath('/x') },
      { id: 'w4', path: '/Users/me/plain-local-folder' },
    ],
  });

  const first = await svc.workspacePresence();
  assert.deepEqual(first.states.map((s) => [s.workspaceId, s.hostId, s.remotePath, s.status]), [
    ['w1', 'h1', '/srv/app', 'online'],
    ['w2', 'h2', '/data', 'offline'],
  ]);
  assert.deepEqual(probed.sort(), ['h1', 'h2']);
  // Presence only reads `ok` (exec succeeded), so it must opt out of the SFTP probe.
  assert.deepEqual(probeOptions, [{ probeSftp: false }, { probeSftp: false }]);

  // Inside the 10s window: reuse the cache, no new connections.
  for (const entry of svc.presenceCache.values()) entry.at = Date.now() - 9_000;
  await svc.workspacePresence();
  assert.equal(probed.length, 2);

  // Past the window: probe again.
  for (const entry of svc.presenceCache.values()) entry.at = Date.now() - 11_000;
  await svc.workspacePresence();
  assert.equal(probed.length, 4);
  ctx.dispose?.();
});

test('probeHostPresence dates the cache entry from the probe start, not its end', async () => {
  const ctx = new Context();
  const pool = {
    testConnection: async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      return { ok: true };
    },
  };
  const svc = new SshRemoteService(ctx, pool);
  svc.setStoredResolver((id) => ({ id, host: id + '.example', port: 22, user: 'u', auth: { type: 'key' } }));
  const before = Date.now();
  assert.equal(await svc.probeHostPresence('h1'), 'online');
  const entry = svc.presenceCache.get('h1');
  // A 30ms probe must not push the window forward: the tick after next re-probes.
  assert.ok(entry.at >= before && entry.at - before < 20, 'cache timestamp should be the probe start');
  ctx.dispose?.();
});

test('workspacePresence de-duplicates concurrent probes and survives a missing registry', async () => {
  const ctx = new Context();
  let opens = 0;
  const pool = {
    testConnection: async () => {
      opens += 1;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return { ok: true, banner: 'ok' };
    },
  };
  const svc = new SshRemoteService(ctx, pool);
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-presence-root' };
  svc.setStoredResolver((id) => ({ id, host: id + '.example', port: 22, user: 'u', auth: { type: 'key' } }));
  svc.resolveWorkspaceRegistry = () => ({
    list: () => [{ id: 'w1', path: '/tmp/dsh-presence-root/h9/' + encodeRemotePath('/repo') }],
  });
  const [a, b] = await Promise.all([svc.workspacePresence(), svc.workspacePresence()]);
  assert.equal(a.states[0].status, 'online');
  assert.equal(b.states[0].status, 'online');
  assert.equal(opens, 1);

  svc.resolveWorkspaceRegistry = () => undefined;
  assert.deepEqual(await svc.workspacePresence(), { states: [] });
  ctx.dispose?.();
});

test('migratePlaceholderTitles rewrites only auto-generated host-prefixed titles', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, { testConnection: async () => ({ ok: true }) });
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-migrate-root' };
  svc.setStoredResolver((id) => (id === 'h1' ? { id: 'h1', name: 'devuser' } : undefined));
  const renames = [];
  const placeholder = (id, remote, title) => ({
    id,
    path: '/tmp/dsh-migrate-root/h1/' + encodeRemotePath(remote),
    title,
    setTitle: async (value) => { renames.push([id, value]); },
  });
  const entities = [
    placeholder('w1', '/data/work', 'devuser / work'),
    placeholder('w2', '/data/other', 'other · devuser'),
    placeholder('w3', '/data/kept', 'my custom name'),
    placeholder('w4', '/data/base', 'base'),
    { id: 'w5', path: '/Users/me/local-folder', title: 'devuser / local-folder', setTitle: async (value) => { renames.push(['w5', value]); } },
  ];
  const renamed = await svc.migratePlaceholderTitles(entities);
  assert.equal(renamed, 2);
  assert.deepEqual(renames, [['w1', 'work'], ['w2', 'other']]);
  ctx.dispose?.();
});

test('deleting a host keeps its workspace records and their placeholder paths', async () => {
  const ctx = new Context();
  const table = makeHostsTable({ h1: { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' } } });
  const svc = new SshRemoteService(ctx, { testConnection: async () => ({ ok: true }) });
  svc.setHostsTable(table);
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-delete-host-root' };
  const localPath = '/tmp/dsh-delete-host-root/h1/' + encodeRemotePath('/srv/app');
  svc.resolveWorkspaceRegistry = () => ({ list: () => [{ id: 'w1', path: localPath, title: 'App' }] });
  assert.deepEqual(await svc.hostWorkspaces('h1'), {
    hostId: 'h1', workspaces: [{ workspaceId: 'w1', title: 'App', remotePath: '/srv/app', localPath }],
  });
  await svc.deleteHost('h1', 0);
  assert.equal(table.get('h1'), undefined);
  // The connection is gone, but the workspace record and its path remain.
  assert.deepEqual(await svc.hostWorkspaces('h1'), {
    hostId: 'h1', workspaces: [{ workspaceId: 'w1', title: 'App', remotePath: '/srv/app', localPath }],
  });
  ctx.dispose?.();
});

test('hostWorkspaces lists only placeholder workspaces bound to one host, with titles', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, { testConnection: async () => ({ ok: true }) });
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-host-workspaces-root' };
  svc.resolveWorkspaceRegistry = () => ({
    list: () => [
      { id: 'w1', path: '/tmp/dsh-host-workspaces-root/h1/' + encodeRemotePath('/srv/app'), title: 'App' },
      { id: 'w2', path: '/tmp/dsh-host-workspaces-root/h1/' + encodeRemotePath('/srv/logs'), title: '  ' },
      { id: 'w3', path: '/tmp/dsh-host-workspaces-root/h2/' + encodeRemotePath('/data'), title: 'Other' },
      { id: 'w4', path: '/Users/me/local-folder', title: 'Local' },
    ],
  });
  assert.deepEqual(await svc.hostWorkspaces('h1'), {
    hostId: 'h1',
    workspaces: [
      { workspaceId: 'w1', title: 'App', remotePath: '/srv/app', localPath: '/tmp/dsh-host-workspaces-root/h1/' + encodeRemotePath('/srv/app') },
      { workspaceId: 'w2', title: 'logs', remotePath: '/srv/logs', localPath: '/tmp/dsh-host-workspaces-root/h1/' + encodeRemotePath('/srv/logs') },
    ],
  });
  assert.deepEqual(await svc.hostWorkspaces('missing'), { hostId: 'missing', workspaces: [] });
  // An unavailable or failing registry is a query failure, never 「无关联」.
  svc.resolveWorkspaceRegistry = () => undefined;
  await assert.rejects(() => svc.hostWorkspaces('h1'), /workspace registry is unavailable/);
  svc.resolveWorkspaceRegistry = () => ({ list: () => { throw new Error('registry read failed'); } });
  await assert.rejects(() => svc.hostWorkspaces('h1'), /workspace list failed: registry read failed/);
  svc.resolveWorkspaceRegistry = () => { throw new Error('ctx unavailable'); };
  await assert.rejects(() => svc.hostWorkspaces('h1'), /workspace registry unavailable: ctx unavailable/);
  ctx.dispose?.();
});

test('workspacePresence reports the host display name and connection folder for the sidebar chip', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, { testConnection: async () => ({ ok: true, banner: 'ok' }) });
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-presence-root' };
  svc.setStoredResolver((id) => (id === 'h1' ? { id: 'h1', name: '  build-box  ', folderId: 'f2' } : undefined));
  svc.setFoldersTable(makeHostsTable({
    f1: { id: 'f1', name: '客户 A', parentId: '' },
    f2: { id: 'f2', name: '数据库', parentId: 'f1' },
  }));
  svc.resolveWorkspaceRegistry = () => ({
    list: () => [{ id: 'w1', path: '/tmp/dsh-presence-root/h1/' + encodeRemotePath('/srv/app') }],
  });
  const result = await svc.workspacePresence();
  assert.deepEqual(result.states, [{
    workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', hostFolder: '客户 A / 数据库', remotePath: '/srv/app', status: 'online',
  }]);
  ctx.dispose?.();
});

test('update helpers: stable semver only, highest tag wins', () => {
  assert.deepEqual(parseSemver('1.2.3'), [1, 2, 3]);
  assert.deepEqual(parseSemver('v1.2.3'), [1, 2, 3]);
  assert.equal(parseSemver('1.2'), null);
  assert.equal(parseSemver('v1.4.0-rc.1'), null);
  assert.equal(parseSemver(undefined), null);
  assert.equal(compareSemver([1, 2, 3], [1, 3, 0]), -1);
  assert.equal(compareSemver([1, 10, 0], [1, 9, 9]), 1);
  assert.equal(compareSemver([1, 2, 3], [1, 2, 3]), 0);
  const best = latestVersionTag([{ name: 'v1.4.0' }, { name: 'v1.10.0' }, { name: 'nightly' }, { name: 'v1.9.9' }]);
  assert.equal(best.tag, 'v1.10.0');
  assert.equal(best.version, '1.10.0');
  assert.equal(latestVersionTag([]), null);
  assert.equal(latestVersionTag('nope'), null);
});

test('checkUpdate compares the highest tag with the package version and caches', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, {});
  svc.version = '1.3.0';
  svc.updateCheckEnabled = true;
  let calls = 0;
  svc.fetchImpl = async () => {
    calls += 1;
    return { ok: true, status: 200, json: async () => [{ name: 'v1.4.0' }, { name: 'v1.2.0' }] };
  };
  const first = await svc.checkUpdate();
  assert.equal(first.current, '1.3.0');
  assert.equal(first.latest, '1.4.0');
  assert.equal(first.updateAvailable, true);
  assert.equal(first.error, null);
  assert.equal(first.url, 'https://github.com/xiaobaozi01/dsh-remote-workspace/releases/tag/v1.4.0');
  // Inside the 6h window the result is reused, without another request.
  await svc.checkUpdate();
  assert.equal(calls, 1);
  // force re-reads; same version as the newest tag is not an update.
  svc.version = '1.4.0';
  const same = await svc.checkUpdate(true);
  assert.equal(calls, 2);
  assert.equal(same.updateAvailable, false);
  ctx.dispose?.();
});

test('checkUpdate degrades to unreachable without throwing', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, {});
  svc.updateCheckEnabled = true;
  svc.fetchImpl = async () => { throw new Error('offline'); };
  const result = await svc.checkUpdate();
  assert.equal(result.error, 'unreachable');
  assert.equal(result.latest, null);
  assert.equal(result.updateAvailable, false);
  ctx.dispose?.();
});

test('saveHost clears a stored jump host / ProxyCommand when the form sends them empty', async () => {
  const table = makeHostsTable({
    h1: {
      id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' },
      proxyJump: 'jump-1', proxyCommand: 'ssh -W %h:%p bastion',
    },
  });
  const { ctx, svc } = makeService({}, table);
  await svc.saveHost('h1', {
    id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' },
    proxyJump: '', proxyCommand: '',
  }, 0);
  const saved = table.get('h1');
  assert.equal('proxyJump' in saved, false);
  assert.equal('proxyCommand' in saved, false);
  ctx.dispose?.();
});

test('saveHost invalidates the edited host and every ProxyJump dependent', async () => {
  const table = makeHostsTable({
    jump: { id: 'jump', name: 'jump', host: 'jump-old', port: 22, user: 'u', auth: { type: 'key' } },
    mid: { id: 'mid', name: 'mid', host: 'mid', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'jump' },
    target: { id: 'target', name: 'target', host: 'target', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'mid' },
    other: { id: 'other', name: 'other', host: 'other', port: 22, user: 'u', auth: { type: 'key' } },
  });
  const invalidated = [];
  const pool = {
    testConnection: async () => ({ ok: false, error: 'x' }),
    invalidate: async (id) => { invalidated.push(id); },
  };
  const { ctx, svc } = makeService(pool, table);
  await svc.saveHost('jump', {
    id: 'jump', name: 'jump', host: 'jump-new', port: 22, user: 'u', auth: { type: 'key' },
  }, 0);
  assert.deepEqual(invalidated.sort(), ['jump', 'mid', 'target']);
  ctx.dispose?.();
});

test('saveHost does not tear down sessions for a rename or folder-only change', async () => {
  const table = makeHostsTable({
    jump: { id: 'jump', name: 'jump', host: 'jump-old', port: 22, user: 'u', auth: { type: 'key' } },
    target: { id: 'target', name: 'target', host: 'target', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'jump' },
  });
  const invalidated = [];
  const { ctx, svc } = makeService({ invalidate: async (id) => { invalidated.push(id); } }, table);
  await svc.saveHost('jump', {
    id: 'jump', name: 'renamed', host: 'jump-old', port: 22, user: 'u', auth: { type: 'key' },
  }, 0);
  assert.deepEqual(invalidated, []);
  ctx.dispose?.();
});

test('saveHost invalidates dependents when a target changes its jump host', async () => {
  const table = makeHostsTable({
    jump: { id: 'jump', name: 'jump', host: 'jump', port: 22, user: 'u', auth: { type: 'key' } },
    target: { id: 'target', name: 'target', host: 'target', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'jump' },
    leaf: { id: 'leaf', name: 'leaf', host: 'leaf', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'target' },
  });
  const invalidated = [];
  const { ctx, svc } = makeService({ invalidate: async (id) => { invalidated.push(id); } }, table);
  await svc.saveHost('target', {
    id: 'target', name: 'target', host: 'target', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: '',
  }, 0);
  assert.deepEqual(invalidated.sort(), ['leaf', 'target']);
  ctx.dispose?.();
});

test('deleteHost invalidates the removed host and its transitive jump dependents', async () => {
  const table = makeHostsTable({
    jump: { id: 'jump', name: 'jump', host: 'jump', port: 22, user: 'u', auth: { type: 'key' } },
    mid: { id: 'mid', name: 'mid', host: 'mid', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'jump' },
    target: { id: 'target', name: 'target', host: 'target', port: 22, user: 'u', auth: { type: 'key' }, proxyJump: 'mid' },
    other: { id: 'other', name: 'other', host: 'other', port: 22, user: 'u', auth: { type: 'key' } },
  });
  const invalidated = [];
  const { ctx, svc } = makeService({ invalidate: async (id) => { invalidated.push(id); } }, table);
  await svc.deleteHost('jump', 0);
  assert.deepEqual(invalidated.sort(), ['jump', 'mid', 'target']);
  ctx.dispose?.();
});

test('testConnection forwards the jump host to the pool (settings test follows the chain)', async () => {
  const ctx = new Context();
  const calls = [];
  const pool = { testConnection: async (cfg) => { calls.push(cfg); return { ok: true, banner: 'ok' }; } };
  const svc = new SshRemoteService(ctx, pool);
  svc.setStoredResolver((id) => (id === 'h1' ? { id: 'h1', host: 'target', user: 'u', auth: { type: 'key' }, proxyJump: 'jump-1' } : undefined));
  await svc.testConnection({ cfg: { id: 'h1', host: 'target', user: 'u', auth: { type: 'key' }, proxyJump: 'jump-1' } });
  assert.equal(calls[0].proxyJump, 'jump-1');
  // Clearing the jump in the editor tests a direct connection, not the stored jump.
  await svc.testConnection({ cfg: { id: 'h1', host: 'target', user: 'u', auth: { type: 'key' }, proxyJump: '' } });
  assert.equal('proxyJump' in calls[1], false);
  ctx.dispose?.();
});

test('checkUpdate caches a failure briefly instead of hammering GitHub', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, {});
  svc.updateCheckEnabled = true;
  let calls = 0;
  svc.fetchImpl = async () => { calls += 1; throw new Error('offline'); };
  await svc.checkUpdate();
  await svc.checkUpdate();
  assert.equal(calls, 1);
  // force still re-reads (manual refresh path).
  await svc.checkUpdate(true);
  assert.equal(calls, 2);
  ctx.dispose?.();
});

test('checkUpdate de-duplicates concurrent probes', async () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, {});
  svc.updateCheckEnabled = true;
  let calls = 0;
  let release;
  svc.fetchImpl = () => {
    calls += 1;
    return new Promise((resolve) => {
      release = () => resolve({ ok: true, status: 200, json: async () => [{ name: 'v1.4.3' }] });
    });
  };
  const first = svc.checkUpdate(true);
  const second = svc.checkUpdate(true);
  await new Promise((resolve) => setImmediate(resolve));
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  ctx.dispose?.();
});

// ---------- connection-tree folders ----------

test('listHosts includes the folders dict', () => {
  const hosts = makeHostsTable({
    h1: { id: 'h1', name: 'box', host: 'h', port: 22, user: 'u', auth: { type: 'key' }, folderId: 'f1' },
  });
  const folders = makeHostsTable({ f1: { id: 'f1', name: '生产', parentId: '' } });
  const { ctx, svc } = makeService({}, hosts);
  svc.setFoldersTable(folders);
  const result = svc.listHosts();
  assert.deepEqual(result.folders, { f1: { id: 'f1', name: '生产', parentId: '' } });
  assert.equal(result.hosts.h1.folderId, 'f1');
  ctx.dispose?.();
});

test('saveFolder creates, renames and rejects duplicate siblings / missing parents / cycles', async () => {
  const hosts = makeHostsTable({});
  const folders = makeHostsTable({
    f1: { id: 'f1', name: '生产', parentId: '' },
    f2: { id: 'f2', name: '华东', parentId: 'f1' },
  });
  const { ctx, svc } = makeService({}, hosts);
  svc.setFoldersTable(folders);
  await svc.saveFolder('f3', { name: '测试', parentId: '' }, 0);
  assert.equal(folders.get('f3').name, '测试');
  await assert.rejects(() => svc.saveFolder('f4', { name: '测试', parentId: '' }, 0), /同名/);
  await assert.rejects(() => svc.saveFolder('f4', { name: 'x', parentId: 'nope' }, 0), /目标文件夹不存在/);
  await assert.rejects(() => svc.saveFolder('f1', { name: '生产', parentId: 'f2' }, 0), /自身或子文件夹/);
  await svc.saveFolder('f2', { name: '华南', parentId: 'f1' }, 0);
  assert.equal(folders.get('f2').name, '华南');
  assert.equal(folders.get('f2').parentId, 'f1');
  ctx.dispose?.();
});

test('deleteFolder removes the subtree and its hosts', async () => {
  const hosts = makeHostsTable({
    h1: { id: 'h1', name: 'a', host: 'h', user: 'u', auth: { type: 'key' }, folderId: 'f2' },
    h2: { id: 'h2', name: 'b', host: 'h', user: 'u', auth: { type: 'key' }, folderId: 'f1' },
    h3: { id: 'h3', name: 'c', host: 'h', user: 'u', auth: { type: 'key' } },
  });
  const folders = makeHostsTable({
    f1: { id: 'f1', name: '生产', parentId: '' },
    f2: { id: 'f2', name: '华东', parentId: 'f1' },
    f3: { id: 'f3', name: '测试', parentId: '' },
  });
  const { ctx, svc } = makeService({}, hosts);
  svc.setFoldersTable(folders);
  assert.deepEqual(await svc.deleteFolder('f1', 0), { ok: true });
  assert.equal(folders.get('f1'), undefined);
  assert.equal(folders.get('f2'), undefined);
  assert.ok(folders.get('f3'));
  assert.equal(hosts.get('h1'), undefined);
  assert.equal(hosts.get('h2'), undefined);
  assert.ok(hosts.get('h3'));
  // idempotent
  assert.deepEqual(await svc.deleteFolder('f1', 0), { ok: true });
  ctx.dispose?.();
});

test('moveNode moves hosts and folders; rejects cycles and missing targets', async () => {
  const hosts = makeHostsTable({
    h1: { id: 'h1', name: 'a', host: 'h', user: 'u', auth: { type: 'key' }, folderId: 'f1' },
  });
  const folders = makeHostsTable({
    f1: { id: 'f1', name: '生产', parentId: '' },
    f2: { id: 'f2', name: '华东', parentId: 'f1' },
  });
  const { ctx, svc } = makeService({}, hosts);
  svc.setFoldersTable(folders);
  await svc.moveNode('host', 'h1', 'f2', 0);
  assert.equal(hosts.get('h1').folderId, 'f2');
  await svc.moveNode('host', 'h1', '', 0);
  assert.equal('folderId' in hosts.get('h1'), false);
  // While f2 is still inside f1, moving f1 under f2 must be rejected.
  await assert.rejects(() => svc.moveNode('folder', 'f1', 'f2', 0), /自身或子文件夹/);
  await svc.moveNode('folder', 'f2', '', 0);
  assert.equal('parentId' in folders.get('f2'), false);
  await assert.rejects(() => svc.moveNode('host', 'h1', 'nope', 0), /目标文件夹不存在/);
  await assert.rejects(() => svc.moveNode('host', 'missing', '', 0), /主机不存在/);
  ctx.dispose?.();
});


// ---------- right-sidebar remote file tab ----------

test('workspaceInfo maps a placeholder workspace and rejects local paths', () => {
  const ctx = new Context();
  const cfg = { id: 'h1', name: 'demo-host', host: '127.0.0.1', port: 2222, user: 'u', auth: { type: 'key' } };
  const pool = { getHost: (id) => (id === 'h1' ? cfg : undefined), testConnection: async () => ({ ok: false }) };
  const svc = new SshRemoteService(ctx, pool);
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/rw-test-root' };
  const placeholder = mapRemoteToLocal('h1', '/srv/project', svc.env);
  const info = svc.workspaceInfo(placeholder);
  assert.equal(info.remote, true);
  assert.equal(info.hostId, 'h1');
  assert.equal(info.hostName, 'demo-host');
  assert.equal(info.remotePath, '/srv/project');
  assert.equal(info.workspaceRoot, placeholder);
  assert.deepEqual(svc.workspaceInfo('/Users/me/project'), { remote: false });
  assert.deepEqual(svc.workspaceInfo(''), { remote: false, reason: 'no-path' });
  ctx.dispose?.();
});

test('readRemoteText pages through the awk window and refuses missing/binary files', async () => {
  const ctx = new Context();
  let released = 0;
  const makeConn = ({ exec, fs }) => ({
    exec: exec ?? (async () => ({ code: 0, stdout: 'line1\nline2\n', stderr: '2' })),
    fs: async () => fs ?? ({
      stat: async () => ({ type: 'file', size: 12 }),
      readText: async () => 'line1\nline2\n',
    }),
  });
  const poolFor = (conn) => ({
    getHost: (id) => (id === 'h1' ? { id: 'h1', host: 'h', user: 'u', auth: { type: 'key' } } : undefined),
    acquire: async () => conn,
    release: () => { released += 1; },
    testConnection: async () => ({ ok: false }),
  });
  const hostCfg = { id: 'h1', host: 'h', user: 'u', auth: { type: 'key' } };
  const svc = new SshRemoteService(ctx, poolFor(makeConn({})));
  svc.setStoredResolver((id) => (id === 'h1' ? hostCfg : undefined));
  const page = await svc.readRemoteText('h1', '/srv/project/README.md', 1, 2);
  assert.equal(page.text, 'line1\nline2');
  assert.equal(page.lines, 2);
  assert.equal(page.eof, true);
  assert.equal(page.bytes, 12);
  assert.equal(released, 1);
  await assert.rejects(() => svc.readRemoteText('', '/x', 1, 2), /host id is required/);
  await assert.rejects(() => svc.readRemoteText('h1', '', 1, 2), /remote path is required/);

  // Missing file: awk window falls back, stat reports missing.
  const ctxMissing = new Context();
  const missing = new SshRemoteService(ctxMissing, poolFor(makeConn({
    exec: async () => ({ code: 1, stdout: '', stderr: '' }),
    fs: { stat: async () => undefined, readText: async () => '' },
  })));
  missing.setStoredResolver((id) => (id === 'h1' ? hostCfg : undefined));
  await assert.rejects(() => missing.readRemoteText('h1', '/x', 1, 2), /文件不存在/);
  ctxMissing.dispose?.();

  // Binary content is refused instead of being rendered.
  const ctxBinary = new Context();
  const binary = new SshRemoteService(ctxBinary, poolFor(makeConn({
    exec: async () => ({ code: 1, stdout: '', stderr: '' }),
    fs: { stat: async () => ({ type: 'file', size: 3 }), readText: async () => 'a\u0000b' },
  })));
  binary.setStoredResolver((id) => (id === 'h1' ? hostCfg : undefined));
  await assert.rejects(() => binary.readRemoteText('h1', '/x', 1, 2), /二进制/);
  ctxBinary.dispose?.();
  ctx.dispose?.();
});

// ---------- remote copy: per-item stages, exclusive delivery, attribute warnings ----------

/** In-memory copy backend: `exec` runs cp/mv, fs mimics the SftpWrapper surface. */
function makeCopyBackend({ failExec = null, failChmod = false } = {}) {
  const files = new Map();
  const calls = { exec: [], chmod: [], utimes: [], renameExclusive: [] };
  const put = (p, data) => files.set(p, { data: Buffer.from(data), mode: 0o100644, mtime: 1000 });
  const stat = async (p) => {
    const entry = files.get(p);
    return entry ? { type: 'file', size: entry.data.length, mode: entry.mode, mtime: entry.mtime } : undefined;
  };
  const fs = {
    stat,
    async listDir(p) {
      const prefix = p.endsWith('/') ? p : p + '/';
      return [...files.keys()].filter((f) => f.startsWith(prefix) && !f.slice(prefix.length).includes('/'))
        .map((f) => ({ name: f.slice(prefix.length), type: 'file' }));
    },
    async renameExclusive(from, to) {
      calls.renameExclusive.push([from, to]);
      if (files.has(to)) throw new SshError({ hostId: 'h1', stage: 'create-target', code: 'TARGET_EXISTS', reason: 'exists', message: 'a file or folder with that name already exists' });
      const entry = files.get(from);
      if (!entry) throw new SshError({ hostId: 'h1', stage: 'create-target', message: 'no such file' });
      files.delete(from);
      files.set(to, entry);
    },
    async rename(from, to) {
      const entry = files.get(from);
      if (!entry) throw new SshError({ hostId: 'h1', stage: 'create-target', message: 'no such file' });
      files.delete(from);
      files.set(to, entry);
    },
    async unlink(p) { files.delete(p); },
    async chmod(p, mode) {
      calls.chmod.push([p, mode]);
      if (failChmod) throw new SshError({ hostId: 'h1', stage: 'sftp-chmod', sftpStatus: 3, message: p + ': Permission denied' });
      const entry = files.get(p);
      if (entry) entry.mode = mode;
    },
    async utimes(p, atime, mtime) {
      calls.utimes.push([p, atime, mtime]);
      const entry = files.get(p);
      if (entry) entry.mtime = mtime;
    },
  };
  const exec = async (cmd) => {
    calls.exec.push(cmd);
    if (failExec) throw new SshError({ hostId: 'h1', stage: 'copy', message: failExec });
    const match = /^(cp -R|mv) '([^']+)' '([^']+)'$/.exec(cmd);
    if (!match) return { code: 0, stdout: '', stderr: '' };
    const entry = files.get(match[2]);
    if (!entry) return { code: 1, stdout: '', stderr: 'cp: cannot stat: No such file or directory' };
    files.set(match[3], { data: Buffer.from(entry.data), mode: entry.mode, mtime: entry.mtime });
    if (match[1] === 'mv') files.delete(match[2]);
    return { code: 0, stdout: '', stderr: '' };
  };
  return { files, calls, put, conn: { fs: async () => fs, exec } };
}

test('copyRemotePaths returns one result per item with read/create stages and a summary', async () => {
  const backend = makeCopyBackend();
  backend.put('/data/a.txt', 'alpha');
  backend.put('/data/denied.txt', 'secret');
  const { ctx, svc } = makeBrowseService(makeBrowsePool(backend.conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const result = await svc.copyRemotePaths('h1', ['/data/a.txt', '/data/denied.txt'], '/data/dest', false);
  assert.deepEqual(result.items.map((item) => item.ok), [true, true]);
  assert.equal(result.done, 2);
  assert.equal(result.failed, 0);
  assert.equal(result.items[0].stage, 'done');
  assert.equal(result.items[0].warnings.length, 0);
  assert.equal(backend.calls.chmod.length, 2);
  assert.equal(backend.calls.utimes.length, 2);
  // Missing source: its own read phase, never blamed on the target.
  const missing = await svc.copyRemotePaths('h1', ['/data/nope.txt'], '/data/dest', false);
  assert.equal(missing.failed, 1);
  assert.equal(missing.items[0].stage, 'read-source');
  assert.equal(missing.items[0].code, 'SSH_FX_NO_SUCH_FILE');
  ctx.dispose?.();
});

test('copyRemotePaths delivery mode rejects an existing target and leaves it untouched', async () => {
  const backend = makeCopyBackend();
  backend.put('/data/a.txt', 'alpha');
  backend.put('/data/dest/a.txt', 'original');
  const { ctx, svc } = makeBrowseService(makeBrowsePool(backend.conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const result = await svc.copyRemotePaths('h1', ['/data/a.txt'], '/data/dest', { move: false, exclusive: true, name: 'a.txt' });
  assert.equal(result.failed, 1);
  assert.equal(result.items[0].stage, 'create-target');
  assert.equal(result.items[0].code, 'TARGET_EXISTS');
  assert.equal(result.items[0].renameFirst, true);
  assert.equal(backend.files.get('/data/dest/a.txt').data.toString(), 'original');
  // No target-directory listing was needed for delivery.
  assert.equal(backend.calls.exec.length, 0);
  ctx.dispose?.();
});

test('copyRemotePaths keeps a successful item and reports attribute warnings separately', async () => {
  const backend = makeCopyBackend({ failChmod: true });
  backend.put('/data/a.txt', 'alpha');
  const { ctx, svc } = makeBrowseService(makeBrowsePool(backend.conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const result = await svc.copyRemotePaths('h1', ['/data/a.txt'], '/data/dest', false);
  assert.equal(result.items[0].ok, true);
  assert.equal(result.items[0].stage, 'done');
  assert.equal(result.warnings, 1);
  assert.equal(result.items[0].warnings[0].code, 'permission-not-preserved');
  ctx.dispose?.();
});

test('copyRemotePaths marks a connection failure as needing verification before retry', async () => {
  const backend = makeCopyBackend({ failExec: 'Not connected' });
  backend.put('/data/a.txt', 'alpha');
  const { ctx, svc } = makeBrowseService(makeBrowsePool(backend.conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const result = await svc.copyRemotePaths('h1', ['/data/a.txt'], '/data/dest', false);
  assert.equal(result.items[0].ok, false);
  assert.equal(result.items[0].verifyFirst, true);
  assert.equal(result.items[0].unconfirmed, true);
  ctx.dispose?.();
});

test('copy/move item results distinguish source-side and target-side failures', async () => {
  const sourceSide = makeCopyBackend({ failExec: "cp: cannot stat '/data/a.txt': No such file or directory" });
  sourceSide.put('/data/a.txt', 'alpha');
  const one = makeBrowseService(makeBrowsePool(sourceSide.conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const sourceResult = await one.svc.copyRemotePaths('h1', ['/data/a.txt'], '/data/dest', false);
  assert.equal(sourceResult.items[0].ok, false);
  assert.equal(sourceResult.items[0].side, 'source');
  one.ctx.dispose?.();

  const targetSide = makeCopyBackend({ failExec: '/data/dest: Permission denied' });
  targetSide.put('/data/a.txt', 'alpha');
  const two = makeBrowseService(makeBrowsePool(targetSide.conn), makeHostsTable({ h1: M4_HOST }), { h1: M4_HOST });
  const targetResult = await two.svc.copyRemotePaths('h1', ['/data/a.txt'], '/data/dest', true);
  assert.equal(targetResult.items[0].ok, false);
  assert.equal(targetResult.items[0].side, 'target');
  assert.equal(targetResult.items[0].stage, 'create-target');
  assert.equal(targetResult.items[0].needsPermission, true);
  two.ctx.dispose?.();
});

test('workspaceHosts maps placeholder workspaces without probing a host', async () => {
  const ctx = new Context();
  let probed = 0;
  const pool = { testConnection: async () => { probed += 1; return { ok: true }; } };
  const svc = new SshRemoteService(ctx, pool);
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-presence-root' };
  svc.setStoredResolver((id) => (id === 'h1'
    ? { id: 'h1', name: 'build-box', host: 'a.example', port: 22, user: 'u', auth: { type: 'key' }, folderId: 'f2' }
    : undefined));
  svc.setFoldersTable(makeHostsTable({
    f1: { id: 'f1', name: '客户 A', parentId: '' },
    f2: { id: 'f2', name: '数据库', parentId: 'f1' },
  }));
  svc.resolveWorkspaceRegistry = () => ({
    list: () => [
      { id: 'w1', path: '/tmp/dsh-presence-root/h1/' + encodeRemotePath('/srv/app') },
      { id: 'w2', path: '/tmp/dsh-presence-root/gone/' + encodeRemotePath('/x') },
      { id: 'w3', path: '/Users/me/plain-local-folder' },
    ],
  });
  const index = await svc.workspaceHosts();
  assert.deepEqual(index.states.map((s) => [s.workspaceId, s.hostId, s.hostName, s.hostFolder, s.remotePath]), [
    ['w1', 'h1', 'build-box', '客户 A / 数据库', '/srv/app'],
  ]);
  // Identity is registry-only: decorating a row must not dial the host.
  assert.equal(probed, 0);

  svc.resolveWorkspaceRegistry = () => undefined;
  assert.deepEqual(await svc.workspaceHosts(), { states: [] });
  ctx.dispose?.();
});
