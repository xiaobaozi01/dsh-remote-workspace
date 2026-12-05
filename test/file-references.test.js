// dsh-remote-workspace — remote `@file` completion bridge.
// The stock provider walks the Harness host fs; these tests pin the remote
// behavior: placeholder cwds are served from the SSH workspace, local cwds and
// other providers keep the original implementation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import {
  buildFileReferenceScanCommand,
  installFileReferences,
  isRepresentableReferencePath,
  normalizeReferenceConfig,
  parseFileReferenceScanOutput,
  rankFileReferenceCandidates,
  visibleForGlobalQuery,
} from '../src/compat/file-references.js';
import { mapRemoteToLocal } from '../src/workspace/router.js';

const ROOT = path.join(os.tmpdir(), 'dsh-file-references-root');
process.env.DSH_SSH_REMOTE_ROOT = ROOT;

const REMOTE_CWD = mapRemoteToLocal('host-1', '/srv/app');
const LOCAL_CWD = '/Users/me/project';
const remoteAgent = { session: { header: { cwd: REMOTE_CWD } } };
const localAgent = { session: { header: { cwd: LOCAL_CWD } } };

/** Fake pooled connection: records SFTP/exec calls, never reaches the network. */
function fakePool(conn) {
  const state = { acquired: [], released: 0 };
  return {
    state,
    pool: {
      getHost: (id) => ({ id, name: 'host' }),
      acquire: async (cfg) => { state.acquired.push(cfg); return conn; },
      release: () => { state.released += 1; },
    },
  };
}

function fakeConn({ listDir, exec } = {}) {
  return {
    fs: async () => ({ listDir: listDir ?? (async () => []) }),
    exec: exec ?? (async () => ({ code: 0, stdout: '', stderr: '' })),
  };
}

function fakeService(config = {}) {
  const calls = [];
  const service = {
    config: { maxResults: 20, maxEntries: 50, excludedDirectories: ['.git', 'node_modules'], ...config },
    list: async (agent, query, signal) => { calls.push({ agent, query, signal }); return [{ path: 'local.txt', kind: 'file' }]; },
  };
  return { service, calls };
}

test('normalizeReferenceConfig follows the provider limits and fallbacks', () => {
  assert.deepEqual(normalizeReferenceConfig(undefined), {
    maxResults: 20,
    maxEntries: 50000,
    excludedDirectories: ['.git', 'node_modules'],
  });
  assert.deepEqual(normalizeReferenceConfig({
    maxResults: 7,
    maxEntries: 9,
    excludedDirectories: ['.git', 'dist'],
  }), { maxResults: 7, maxEntries: 9, excludedDirectories: ['.git', 'dist'] });
  // Invalid numeric/name values fall back instead of producing a broken scan.
  assert.deepEqual(normalizeReferenceConfig({
    maxResults: 0,
    maxEntries: -1,
    excludedDirectories: ['ok', '', 'a/b'],
  }), { maxResults: 20, maxEntries: 50000, excludedDirectories: ['ok'] });
  // An explicit empty exclusion list means "exclude nothing".
  assert.deepEqual(normalizeReferenceConfig({ excludedDirectories: [] }).excludedDirectories, []);
});

test('the scan command prunes only excluded directories and caps output', () => {
  const dirs = buildFileReferenceScanCommand('/srv/app', ['.git', 'node_modules'], 'd');
  assert.match(dirs, /^find '\/srv\/app' -mindepth 1 \\\( -type d \\\( -name '\.git' -o -name 'node_modules' \\\) \\\) -prune -o -type d -print0 \| head -c \d+$/);
  const files = buildFileReferenceScanCommand('/srv/app', [], 'f');
  assert.match(files, /-mindepth 1 -type f -print0 \| head -c \d+$/);
  assert.doesNotMatch(files, /-prune/);
  // A root with a quote stays one shell word.
  assert.ok(buildFileReferenceScanCommand("/srv/it's", [], 'd').includes("'/srv/it'\\''s'"));
});

test('scan output parses NUL records, drops a byte-truncated tail and stays inside root', () => {
  const parsed = parseFileReferenceScanOutput(
    '/srv/app/b\0/srv/app/a c\0/srv/app/dir/x\0/srv/other/y\0',
    '/srv/app', 'f', 10,
  );
  assert.deepEqual(parsed, [
    { path: 'b', kind: 'file' },
    { path: 'a c', kind: 'file' },
    { path: 'dir/x', kind: 'file' },
  ]);
  // No trailing NUL → the last record was cut by head -c and must be dropped.
  assert.deepEqual(parseFileReferenceScanOutput('/srv/app/a\0/srv/app/partial', '/srv/app', 'd', 10), [
    { path: 'a', kind: 'directory' },
  ]);
  // Root "/" keeps every absolute child.
  assert.deepEqual(parseFileReferenceScanOutput('/tmp/x\0', '/', 'f', 10), [{ path: 'tmp/x', kind: 'file' }]);
  // A real newline in a filename cannot be spelled by the host @ grammar; the
  // scanner drops it (the entry stays visible in the panel, not as a candidate).
  assert.deepEqual(parseFileReferenceScanOutput('/srv/app/a\nb\0/srv/app/c\0', '/srv/app', 'f', 10), [
    { path: 'c', kind: 'file' },
  ]);
  assert.deepEqual(parseFileReferenceScanOutput('/srv/app/quote"name\0', '/srv/app', 'f', 10), []);
  // A backslash is a legal POSIX filename character and stays verbatim.
  assert.deepEqual(parseFileReferenceScanOutput('/srv/app/a\\b\0', '/srv/app', 'f', 10), [
    { path: 'a\\b', kind: 'file' },
  ]);
  assert.deepEqual(parseFileReferenceScanOutput('', '/srv/app', 'f', 10), []);
});

test('the host @ grammar representability helper matches the editor grammar', () => {
  assert.equal(isRepresentableReferencePath('alpha\\beta.txt'), true);
  assert.equal(isRepresentableReferencePath('my docs/a b.txt'), true);
  assert.equal(isRepresentableReferencePath('quote"name.txt'), false);
  assert.equal(isRepresentableReferencePath('line\nbreak.txt'), false);
  assert.equal(isRepresentableReferencePath('tab\tname.txt'), false);
  assert.equal(isRepresentableReferencePath(''), false);
});

test('ranking matches the stock provider: exact, prefix, substring, subsequence, dirs first', () => {
  const candidates = [
    { path: 'src/main.ts', kind: 'file' },
    { path: 'main.ts', kind: 'file' },
    { path: 'src/main', kind: 'directory' },
    { path: 'docs/main.md', kind: 'file' },
    { path: 'src/m.a.i.n.ts', kind: 'file' },
    { path: 'unrelated.txt', kind: 'file' },
  ];
  const ranked = rankFileReferenceCandidates(candidates, 'main', 10);
  assert.deepEqual(ranked.map((candidate) => candidate.path), [
    'src/main',        // exact name + directory bonus
    'main.ts',         // prefix, shorter path first
    'src/main.ts',     // prefix
    'docs/main.md',    // prefix (longer path)
    'src/m.a.i.n.ts',  // subsequence
  ]);
  // Empty query: directories first, then path length, then text.
  const empty = rankFileReferenceCandidates([
    { path: 'b.txt', kind: 'file' },
    { path: 'a.txt', kind: 'file' },
    { path: 'zdir', kind: 'directory' },
  ], '', 2);
  assert.deepEqual(empty, [
    { path: 'zdir', kind: 'directory' },
    { path: 'a.txt', kind: 'file' },
  ]);
  // Hidden segments only appear when the user asked for dots.
  assert.equal(visibleForGlobalQuery('src/main.ts', 'main'), true);
  assert.equal(visibleForGlobalQuery('src/.hidden', 'main'), false);
  assert.equal(visibleForGlobalQuery('src/.hidden', '.hid'), true);
});

test('a local cwd delegates to the original provider byte-for-byte', async () => {
  const { service, calls } = fakeService();
  const { state, pool } = fakePool(fakeConn());
  installFileReferences(service, pool, {});
  assert.equal(await service.list(localAgent, 'x', undefined).then((rows) => rows[0].path), 'local.txt');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].query, 'x');
  // Idempotent install: one wrapper, not a second layer.
  assert.equal(installFileReferences(service, pool, {}), service);
  await service.list(localAgent, 'y', undefined);
  assert.equal(calls.length, 2);
  // The remote bridge must never dial SSH for a local session.
  assert.equal(state.acquired.length, 0);
});

test('a remote empty query lists the remote workspace root over SFTP', async () => {
  const listed = [];
  const conn = fakeConn({
    listDir: async (p) => {
      listed.push(p);
      return [
        { name: 'src', type: 'dir' },
        { name: 'README.md', type: 'file' },
        { name: '.env', type: 'file' },
        { name: 'node_modules', type: 'dir' },
        { name: 'link', type: 'link' },
        { name: 'socket', type: 'other' },
      ];
    },
  });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {});
  const rows = await service.list(remoteAgent, '', undefined);
  assert.deepEqual(listed, ['/srv/app']);
  assert.deepEqual(rows, [
    { path: 'src', kind: 'directory' },
    { path: 'README.md', kind: 'file' },
  ]);
});

test('a directory-scoped query descends the remote tree and filters the fragment', async () => {
  const listed = [];
  const conn = fakeConn({
    listDir: async (p) => {
      listed.push(p);
      if (p === '/srv/app') return [{ name: 'src', type: 'dir' }];
      if (p === '/srv/app/src') {
        return [
          { name: 'main.ts', type: 'file' },
          { name: 'markdown.md', type: 'file' },
          { name: 'other.ts', type: 'file' },
        ];
      }
      return [];
    },
  });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {});
  const rows = await service.list(remoteAgent, 'src/ma', undefined);
  assert.deepEqual(rows, [
    { path: 'src/main.ts', kind: 'file' },
    { path: 'src/markdown.md', kind: 'file' },
  ]);
  assert.ok(listed.includes('/srv/app/src'));
});

test('directory traversal cannot escape the workspace root', async () => {
  const listed = [];
  const conn = fakeConn({
    listDir: async (p) => { listed.push(p); return []; },
  });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {});
  assert.deepEqual(await service.list(remoteAgent, '../etc/', undefined), []);
  assert.deepEqual(await service.list(remoteAgent, 'src/../../x/', undefined), []);
  assert.deepEqual(listed, []);
});

test('a symlinked directory segment is refused', async () => {
  const conn = fakeConn({
    listDir: async (p) => {
      if (p === '/srv/app') return [{ name: 'src', type: 'link' }];
      return [];
    },
  });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {});
  assert.deepEqual(await service.list(remoteAgent, 'src/', undefined), []);
});

test('a bare query scans the remote workspace twice (dirs + files) and caches', async () => {
  const commands = [];
  const conn = fakeConn({
    exec: async (cmd) => {
      commands.push(cmd);
      if (!cmd.includes('-type f -print0')) return { code: 0, stdout: '/srv/app/src\0', stderr: '' };
      return { code: 0, stdout: '/srv/app/src/main.ts\0/srv/app/README.md\0', stderr: '' };
    },
  });
  const { service } = fakeService({ maxResults: 5, maxEntries: 10 });
  installFileReferences(service, fakePool(conn).pool, {});
  const rows = await service.list(remoteAgent, 'main', undefined);
  assert.deepEqual(rows, [{ path: 'src/main.ts', kind: 'file' }]);
  assert.equal(commands.length, 2);
  assert.match(commands[0], /-type d -print0/);
  assert.match(commands[1], /-type f -print0/);
  // A second query inside the TTL reuses the index: no new scans.
  const again = await service.list(remoteAgent, 'readme', undefined);
  assert.deepEqual(again, [{ path: 'README.md', kind: 'file' }]);
  assert.equal(commands.length, 2);
});

test('tool results invalidate the index for the addressed agent only', async () => {
  let handler = null;
  const agents = { get: (id) => (id === 's1' ? remoteAgent : undefined) };
  const conn = fakeConn({
    exec: async (cmd) => {
      if (!cmd.includes('-type f -print0')) return { code: 0, stdout: '/srv/app/src\0', stderr: '' };
      return { code: 0, stdout: '/srv/app/src/main.ts\0', stderr: '' };
    },
  });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {
    agents,
    on(event, fn) { if (event === 'session/event') handler = fn; },
  });
  await service.list(remoteAgent, 'main', undefined);
  const exec = conn.exec;
  let scans = 0;
  conn.exec = async (cmd) => { scans += 1; return exec(cmd); };
  // A non-result event keeps the cache.
  handler({ id: 's1' }, { type: 'tool/start' });
  await service.list(remoteAgent, 'main', undefined);
  assert.equal(scans, 0);
  // The addressed agent's tool result invalidates it.
  handler({ id: 's1' }, { type: 'tool/result' });
  await service.list(remoteAgent, 'main', undefined);
  assert.equal(scans, 2);
});

test('a failed remote scan or listing yields no candidates instead of throwing', async () => {
  const failingExec = fakeConn({ exec: async () => { throw new Error('exec down'); } });
  const { service: execService } = fakeService();
  installFileReferences(execService, fakePool(failingExec).pool, {});
  assert.deepEqual(await execService.list(remoteAgent, 'main', undefined), []);

  const failingList = fakeConn({ listDir: async () => { throw new Error('sftp down'); } });
  const { service: listService } = fakeService();
  installFileReferences(listService, fakePool(failingList).pool, {});
  assert.deepEqual(await listService.list(remoteAgent, '', undefined), []);
  assert.deepEqual(await listService.list(remoteAgent, 'src/', undefined), []);
});

test('an aborted caller rejects while the shared scan still warms the cache', async () => {
  let release = null;
  const gate = new Promise((resolve) => { release = resolve; });
  let scans = 0;
  const conn = fakeConn({
    exec: async (cmd) => {
      scans += 1;
      await gate;
      if (!cmd.includes('-type f -print0')) return { code: 0, stdout: '/srv/app/src\0', stderr: '' };
      return { code: 0, stdout: '/srv/app/src/main.ts\0', stderr: '' };
    },
  });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {});
  const controller = new AbortController();
  const aborted = service.list(remoteAgent, 'main', controller.signal).then(
    () => 'resolved', () => 'rejected',
  );
  // The first exec is in flight; abort only the waiting caller, then let the
  // shared scan finish so it can warm the cache for later callers.
  for (let i = 0; i < 10 && scans < 1; i += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.equal(scans, 1);
  controller.abort();
  assert.equal(await aborted, 'rejected');
  release();
  for (let i = 0; i < 20 && scans < 2; i += 1) await new Promise((resolve) => setImmediate(resolve));
  const second = await service.list(remoteAgent, 'main', undefined);
  assert.deepEqual(second, [{ path: 'src/main.ts', kind: 'file' }]);
  assert.equal(scans, 2, 'the finished scan is cached for later callers');
});

test('a pre-aborted signal rejects before touching the connection', async () => {
  let calls = 0;
  const conn = fakeConn({ listDir: async () => { calls += 1; return []; } });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {});
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => service.list(remoteAgent, '', controller.signal));
  assert.equal(calls, 0);
});

test('absolute and traversal @ queries are rejected before any remote access', async () => {
  const listed = [];
  const conn = fakeConn({ listDir: async (p) => { listed.push(p); return []; } });
  const { service } = fakeService();
  installFileReferences(service, fakePool(conn).pool, {});
  for (const query of ['/srv/app/src/', 'src/../b/', './src/', '..', 'a/./b/']) {
    assert.deepEqual(await service.list(remoteAgent, query, undefined), [], query);
  }
  assert.deepEqual(listed, [], 'rejected queries never reach SFTP');
});

test('two remote workspaces on the same host stay isolated', async () => {
  const aCwd = mapRemoteToLocal('host-1', '/srv/a');
  const bCwd = mapRemoteToLocal('host-1', '/srv/b');
  const aAgent = { session: { header: { cwd: aCwd } } };
  const bAgent = { session: { header: { cwd: bCwd } } };
  const listed = [];
  const conn = fakeConn({
    listDir: async (p) => {
      listed.push(p);
      if (p === '/srv/a') return [{ name: 'a.txt', type: 'file' }];
      if (p === '/srv/b') return [{ name: 'b.txt', type: 'file' }];
      return [];
    },
    exec: async (cmd) => {
      // Deliberately mixed output: each workspace's parser must drop the other.
      if (!cmd.includes('-type f -print0')) return { code: 0, stdout: '/srv/a/src\0/srv/b/src\0', stderr: '' };
      return { code: 0, stdout: '/srv/a/a.txt\0/srv/b/b.txt\0', stderr: '' };
    },
  });
  const { service } = fakeService({ maxResults: 10, maxEntries: 10 });
  installFileReferences(service, fakePool(conn).pool, {});

  assert.deepEqual(await service.list(aAgent, '', undefined), [{ path: 'a.txt', kind: 'file' }]);
  assert.deepEqual(listed, ['/srv/a']);
  // Cross-workspace spellings are rejected before any SFTP round-trip.
  const before = listed.length;
  assert.deepEqual(await service.list(aAgent, '../b/', undefined), []);
  assert.deepEqual(await service.list(aAgent, '/srv/b/', undefined), []);
  assert.equal(listed.length, before);
  // A mixed find stream is filtered to the agent's own root and stays relative.
  const rowsA = await service.list(aAgent, 'txt', undefined);
  assert.deepEqual(rowsA.map((row) => row.path), ['a.txt']);
  assert.ok(rowsA.every((row) => !row.path.startsWith('/')));

  assert.deepEqual(await service.list(bAgent, '', undefined), [{ path: 'b.txt', kind: 'file' }]);
  assert.ok(listed.includes('/srv/b'));
  const rowsB = await service.list(bAgent, 'txt', undefined);
  assert.deepEqual(rowsB.map((row) => row.path), ['b.txt']);
});

test('unrepresentable names are filtered from the listing and the scan', async () => {
  const conn = fakeConn({
    listDir: async (p) => (p === '/srv/app' ? [
      { name: 'quote"name.txt', type: 'file' },
      { name: 'line\nbreak.txt', type: 'file' },
      { name: 'plain.txt', type: 'file' },
    ] : []),
    exec: async (cmd) => (cmd.includes('-type f -print0')
      ? { code: 0, stdout: '/srv/app/quote"name.txt\0/srv/app/line\nbreak.txt\0/srv/app/plain.txt\0', stderr: '' }
      : { code: 0, stdout: '', stderr: '' }),
  });
  const { service } = fakeService({ maxResults: 20, maxEntries: 100 });
  installFileReferences(service, fakePool(conn).pool, {});

  assert.deepEqual(await service.list(remoteAgent, '', undefined), [
    { path: 'plain.txt', kind: 'file' },
  ]);
  assert.deepEqual(await service.list(remoteAgent, 'line', undefined), []);
  assert.deepEqual(await service.list(remoteAgent, 'quote', undefined), []);
  assert.deepEqual(await service.list(remoteAgent, 'plain', undefined), [
    { path: 'plain.txt', kind: 'file' },
  ]);
});

test('a literal backslash query keeps its filename identity, not the subpath', async () => {
  const listed = [];
  const conn = fakeConn({
    listDir: async (p) => {
      listed.push(p);
      if (p === '/srv/app') {
        return [
          { name: 'alpha', type: 'dir' },
          { name: 'alpha\\beta.txt', type: 'file' },
        ];
      }
      if (p === '/srv/app/alpha') return [{ name: 'beta.txt', type: 'file' }];
      return [];
    },
    exec: async (cmd) => (cmd.includes('-type f -print0')
      ? { code: 0, stdout: '/srv/app/alpha\\beta.txt\0/srv/app/alpha/beta.txt\0', stderr: '' }
      : { code: 0, stdout: '/srv/app/alpha\0', stderr: '' }),
  });
  const { service } = fakeService({ maxResults: 20, maxEntries: 100 });
  installFileReferences(service, fakePool(conn).pool, {});

  assert.deepEqual(await service.list(remoteAgent, '', undefined), [
    { path: 'alpha', kind: 'directory' },
    { path: 'alpha\\beta.txt', kind: 'file' },
  ]);
  // "alpha\beta" is a filename, NOT the "alpha" directory.
  assert.deepEqual(await service.list(remoteAgent, 'alpha\\beta', undefined), [
    { path: 'alpha\\beta.txt', kind: 'file' },
  ]);
  // The real subdirectory still resolves through its "/" spelling.
  assert.deepEqual(await service.list(remoteAgent, 'alpha/', undefined), [
    { path: 'alpha/beta.txt', kind: 'file' },
  ]);
});
