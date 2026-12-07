// dsh-remote-workspace — UI bridge helpers (remote Files sidebar + terminal).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import { remoteTarget, entryType, versionOf, pageOf, sshTerminalArgv, shellQuote, uniqueUploadName, remoteTextWindow, jumpChain, installTerminal, installTerminalLabels, installWorkspaceFiles, installRemoteFs, queueTerminalCwd, clearTerminalCwd, takeQueuedTerminalCwd } from '../src/compat/ui-bridge.js';
import { defaultIdentity, expandProxyCommand } from '../src/ssh/pool.js';
import { existsSync, promises as fsp } from 'node:fs';
import { mapRemoteToLocal, encodeRemotePath } from '../src/workspace/router.js';

const ROOT = path.join(os.tmpdir(), 'dsh-ui-bridge-root');
process.env.DSH_SSH_REMOTE_ROOT = ROOT;

test('remoteTarget maps a workspace-relative and an absolute path to the remote host', () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const rel = remoteTarget(root, 'src/index.js');
  assert.equal(rel.hostId, 'host-1');
  assert.equal(rel.remotePath, '/srv/app/src/index.js');
  assert.equal(rel.relativePath, 'src/index.js');
  const abs = remoteTarget(root, path.join(root, 'src', 'index.js'));
  assert.equal(abs.remotePath, '/srv/app/src/index.js');
  const self = remoteTarget(root, root);
  assert.equal(self.remotePath, '/srv/app');
  assert.equal(self.relativePath, '');
  // A literal entry name starting with `..` is still inside the placeholder root.
  const dotted = remoteTarget(root, path.join(root, '..notes'));
  assert.equal(dotted.remotePath, '/srv/app/..notes');
  assert.equal(dotted.relativePath, '..notes');
});

test('remoteTarget returns null for local workspaces and paths outside the workspace', () => {
  assert.equal(remoteTarget('/Users/me/project', 'a.txt'), null);
  const root = mapRemoteToLocal('host-1', '/srv/app');
  assert.equal(remoteTarget(root, ROOT + '/other'), null);
  assert.equal(remoteTarget(root, '/etc/passwd'), null);
});

test('remoteTarget ignores malformed placeholder roots', () => {
  assert.equal(remoteTarget(path.join(ROOT, 'host-1', 'not-base64!'), 'a'), null);
  assert.equal(remoteTarget(path.join(ROOT, '..', 'x', encodeRemotePath('/srv')), 'a'), null);
});

test('remoteTarget maps the remote machine absolute spelling inside the workspace root', () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  // Tool results, produced-file paths and conversation links carry this spelling.
  const inside = remoteTarget(root, '/srv/app/docs/README.md');
  assert.deepEqual(inside, {
    hostId: 'host-1',
    remotePath: '/srv/app/docs/README.md',
    relativePath: 'docs/README.md',
    localPath: '/srv/app/docs/README.md',
  });
  const self = remoteTarget(root, '/srv/app/');
  assert.equal(self.remotePath, '/srv/app');
  assert.equal(self.relativePath, '');
  // `.`/`..` are folded first, so a lexical escape does not become a remote read.
  assert.equal(remoteTarget(root, '/srv/app/../etc/passwd'), null);
  // A shared prefix is not a child of the workspace root.
  assert.equal(remoteTarget(root, '/srv/application/main.js'), null);
  // Outside the remote workspace root the spelling is indistinguishable from a
  // local path, so it stays local.
  assert.equal(remoteTarget(root, '/tmp/gen_office.py'), null);
});

test('remoteTarget treats every absolute path as remote when the workspace root is /', () => {
  const root = mapRemoteToLocal('host-1', '/');
  const target = remoteTarget(root, '/tmp/x');
  assert.equal(target.remotePath, '/tmp/x');
  assert.equal(target.relativePath, 'tmp/x');
});

/** Fake pooled connection: records SFTP calls, never reaches the network. */
function fakePool(conn) {
  const acquired = [];
  return {
    acquired,
    pool: {
      getHost: (id) => ({ id, name: 'host' }),
      acquire: async (cfg) => { acquired.push(cfg); return conn; },
      release: () => { acquired.push('release'); },
    },
  };
}

test('installWorkspaceFiles serves a remote absolute path over SFTP', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = { stat: [], readText: [], readBytes: [], exec: [] };
  const info = { type: 'file', size: 10, mtime: 7 };
  const conn = {
    // A non-zero awk exit makes the read fall back to the bounded full read.
    exec: async (cmd) => { calls.exec.push(cmd); return { code: 127, stdout: '', stderr: '' }; },
    fs: async () => ({
      stat: async (p) => { calls.stat.push(p); return info; },
      readText: async (p) => { calls.readText.push(p); return 'alpha\nbeta'; },
      readBytes: async (p) => { calls.readBytes.push(p); return Buffer.from('bytes'); },
      listDir: async () => [],
    }),
  };
  const rejected = () => { throw new Error('local implementation used'); };
  const service = {
    config: {},
    list: rejected, read: rejected, readBytes: rejected, stat: rejected, relativePath: rejected,
    changes: async function* () {},
  };
  installWorkspaceFiles(service, fakePool(conn).pool, { logger: { info() {} } });
  const scope = { sessionId: 's', workspaceRoot: root };

  const stat = await service.stat(scope, '/srv/app/notes.txt', undefined);
  assert.equal(stat.absolutePath, '/srv/app/notes.txt');
  assert.equal(stat.version, 'sftp:7:10');
  assert.equal(stat.bytes, 10);
  assert.deepEqual(calls.stat, ['/srv/app/notes.txt']);

  const page = await service.read(scope, '/srv/app/notes.txt', { offset: 1 }, undefined);
  assert.equal(page.absolutePath, '/srv/app/notes.txt');
  assert.equal(page.text, 'alpha\nbeta');
  assert.equal(page.lines, 2);
  assert.equal(page.eof, true);
  assert.deepEqual(calls.readText, ['/srv/app/notes.txt']);

  const bytes = await service.readBytes(scope, 'logo.png', {
    baseFile: '/srv/app/docs/readme.md',
    range: { offset: 0, length: 3 },
  }, undefined);
  assert.equal(bytes.absolutePath, '/srv/app/docs/logo.png');
  assert.deepEqual(calls.readBytes, ['/srv/app/docs/logo.png']);
  assert.deepEqual([...bytes.data], [...Buffer.from('byt')]);

  // A remote base file resolves its relative references in the remote spelling.
  assert.equal(await service.relativePath(scope, '/srv/app/docs/readme.md', 'img.png', undefined),
    '/srv/app/docs/img.png');
});

test('installRemoteFs serves placeholder paths over SFTP with the shared version token', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const localFile = path.join(root, 'data.xlsx');
  const calls = { stat: [], readBytes: [] };
  const info = { type: 'file', size: 5, mtime: 9 };
  const conn = {
    fs: async () => ({
      stat: async (p) => { calls.stat.push(p); return p === '/srv/app/data.xlsx' ? info : undefined; },
      readBytes: async (p) => { calls.readBytes.push(p); return Buffer.from('BER'); },
    }),
  };
  const rejected = () => { throw new Error('local implementation used'); };
  const service = {
    resolve: async (p) => ({ targetKey: 'local:' + p, displayPath: p }),
    processPath: (target) => target.displayPath,
    stat: rejected,
    readBytes: rejected,
  };
  installRemoteFs(service, fakePool(conn).pool, { logger: { info() {} } });

  const target = await service.resolve(localFile);
  assert.equal(target.targetKey, 'ssh:host-1\u0000/srv/app/data.xlsx');
  assert.equal(service.processPath(target), localFile);
  assert.deepEqual(await service.stat(target), { type: 'file', version: 'sftp:9:5', size: 5 });
  assert.deepEqual([...await service.readBytes(target, undefined, 10)], [...Buffer.from('BER')]);
  assert.deepEqual(calls.stat, ['/srv/app/data.xlsx', '/srv/app/data.xlsx']);
  assert.deepEqual(calls.readBytes, ['/srv/app/data.xlsx']);
  await assert.rejects(() => service.readBytes(target, undefined, 1), (error) => error.code === 'FS_TOO_LARGE');

  // Local paths and local targets keep the original service.
  const localTarget = await service.resolve('/Users/me/project/a.txt');
  assert.equal(localTarget.targetKey, 'local:/Users/me/project/a.txt');
  await assert.rejects(() => service.stat(localTarget), /local implementation used/);
  await assert.rejects(() => service.readBytes(localTarget, undefined, 10), /local implementation used/);
});

test('installWorkspaceFiles leaves local scopes and root-outside paths to the original service', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = [];
  const local = (name) => async () => { calls.push(name); return { local: true }; };
  const service = {
    config: {},
    list: local('list'), read: local('read'), readBytes: local('readBytes'),
    stat: local('stat'), relativePath: local('relativePath'),
    changes: async function* () { yield { kind: 'local' }; },
  };
  const conn = { fs: async () => { throw new Error('SFTP must not be used'); } };
  installWorkspaceFiles(service, fakePool(conn).pool, {});
  const remoteScope = { sessionId: 's', workspaceRoot: root };

  assert.deepEqual(await service.stat({ sessionId: 's', workspaceRoot: '/Users/me/project' }, 'a.txt'),
    { local: true });
  assert.deepEqual(await service.read(remoteScope, '/etc/passwd', {}, undefined), { local: true });
  assert.deepEqual(await service.read(remoteScope, '/tmp/gen_office.py', {}, undefined), { local: true });
  assert.deepEqual(calls, ['stat', 'read', 'read']);
});

test('entryType maps SFTP types to the Files vocabulary', () => {
  assert.equal(entryType('dir'), 'directory');
  assert.equal(entryType('link'), 'symlink');
  assert.equal(entryType('file'), 'file');
  assert.equal(entryType('other'), 'other');
  assert.equal(entryType(undefined), 'other');
});

test('versionOf is stable for one stat and changes with size', () => {
  assert.equal(versionOf({ mtime: 10, size: 2 }), 'sftp:10:2');
  assert.notEqual(versionOf({ mtime: 10, size: 2 }), versionOf({ mtime: 10, size: 3 }));
});

test('pageOf slices lines with offset/limit and eof', () => {
  const text = 'a\nb\nc\nd';
  assert.deepEqual(pageOf(text, 1, 2, 1024), { text: 'a\nb', lines: 2, eof: false });
  assert.deepEqual(pageOf(text, 3, 10, 1024), { text: 'c\nd', lines: 2, eof: true });
  assert.deepEqual(pageOf(text, 2, 1, 1024), { text: 'b', lines: 1, eof: false });
  assert.throws(() => pageOf('x'.repeat(100), 1, 1, 10), /byte cap/);
});

test('sshTerminalArgv carries port, key and the remote cwd command', () => {
  const argv = sshTerminalArgv(
    { host: 'example.internal', port: 2222, user: 'dev', auth: { type: 'key', privateKeyPath: '/keys/id' } },
    '/srv/app dir',
  );
  assert.equal(argv[0], 'ssh');
  assert.ok(argv.includes('-tt'));
  assert.deepEqual(argv.slice(argv.indexOf('-p'), argv.indexOf('-p') + 2), ['-p', '2222']);
  assert.deepEqual(argv.slice(argv.indexOf('-i'), argv.indexOf('-i') + 2), ['-i', '/keys/id']);
  assert.ok(argv.includes('dev@example.internal'));
  assert.equal(argv.at(-1), "cd -- '/srv/app dir' || exit 1; if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi");
});

test('shellQuote escapes single quotes', () => {
  assert.equal(shellQuote("a'b"), "'a'\\''b'");
});

test('uniqueUploadName keeps names safe and avoids collisions', () => {
  assert.equal(uniqueUploadName('report.pdf', new Set()), 'report.pdf');
  assert.equal(uniqueUploadName('report.pdf', new Set(['report.pdf'])), 'report (1).pdf');
  assert.equal(uniqueUploadName('report.pdf', new Set(['report.pdf', 'report (1).pdf'])), 'report (2).pdf');
  assert.equal(uniqueUploadName('../../etc/passwd', new Set()), 'passwd');
  assert.equal(uniqueUploadName('', new Set()), 'upload');
});

test('remoteTextWindow parses an awk window and total count', async () => {
  const calls = [];
  const conn = { exec: async (cmd, opts) => { calls.push({ cmd, opts }); return { code: 0, stdout: 'b\nc\n', stderr: '4' }; } };
  const page = await remoteTextWindow(conn, '/srv/a b.log', 2, 2, 1024);
  assert.deepEqual(page, { text: 'b\nc', lines: 2, eof: false });
  assert.ok(calls[0].cmd.includes("'/srv/a b.log'"));
  assert.ok(calls[0].cmd.includes('-v s=2'));
});

test('remoteTextWindow reports eof and handles a failed command', async () => {
  const ok = { exec: async () => ({ code: 0, stdout: 'x\n', stderr: '1' }) };
  assert.deepEqual(await remoteTextWindow(ok, '/f', 1, 5, 1024), { text: 'x', lines: 1, eof: true });
  const missing = { exec: async () => ({ code: 127, stdout: '', stderr: 'awk: not found' }) };
  assert.equal(await remoteTextWindow(missing, '/f', 1, 5, 1024), null);
});

test('defaultIdentity prefers ed25519, then ecdsa, then rsa', async () => {
  const home = await fsp.mkdtemp(path.join(os.tmpdir(), 'dsh-identity-'));
  try {
    await fsp.mkdir(path.join(home, '.ssh'), { recursive: true });
    assert.equal(await defaultIdentity(home), undefined);
    await fsp.writeFile(path.join(home, '.ssh', 'id_rsa'), 'x');
    assert.equal(await defaultIdentity(home), path.join(home, '.ssh', 'id_rsa'));
    await fsp.writeFile(path.join(home, '.ssh', 'id_ed25519'), 'x');
    assert.equal(await defaultIdentity(home), path.join(home, '.ssh', 'id_ed25519'));
  } finally {
    await fsp.rm(home, { recursive: true, force: true });
  }
});

test('jumpChain is nearest-first and cycle-safe', () => {
  const hosts = {
    a: { id: 'a', proxyJump: 'b' },
    b: { id: 'b', proxyJump: 'c' },
    c: { id: 'c', proxyJump: 'a' },
  };
  assert.deepEqual(jumpChain((id) => hosts[id], hosts.a).map((h) => h.id), ['b', 'c']);
  assert.deepEqual(jumpChain(() => undefined, hosts.a), []);
  assert.deepEqual(jumpChain((id) => hosts[id], { id: 'solo' }), []);
});

test('sshTerminalArgv adds a -J chain before the target', () => {
  const argv = sshTerminalArgv(
    { host: 'target', port: 22, user: 'dev', auth: { type: 'key' } },
    '/srv/app',
    [{ host: 'jump1', port: 2222, user: 'ops' }, { host: 'jump2', port: 22, user: 'ops' }],
  );
  assert.deepEqual(argv.slice(argv.indexOf('-J'), argv.indexOf('-J') + 2), ['-J', 'ops@jump1:2222,ops@jump2']);
  assert.ok(argv.includes('dev@target'));
});

test('expandProxyCommand substitutes %h/%p/%r and leaves %% alone', () => {
  assert.equal(expandProxyCommand('ssh -W %h:%p %r', { host: 'h', port: 2222, user: 'u' }), 'ssh -W h:2222 u');
  assert.equal(expandProxyCommand('echo 100%%', { host: 'h', port: 22, user: 'u' }), 'echo 100%');
});

test('sshTerminalArgv passes ProxyCommand through when there is no jump chain', () => {
  const argv = sshTerminalArgv(
    { host: 'target', port: 22, user: 'dev', auth: { type: 'key' }, proxyCommand: 'ssh -W %h:%p bastion' },
    '/srv/app',
  );
  assert.deepEqual(argv.slice(argv.indexOf('-o'), argv.indexOf('-o') + 2), ['-o', 'ProxyCommand=ssh -W %h:%p bastion']);
  assert.equal(argv.includes('-J'), false);
});


test('terminal-controller spawn wrapper forwards the real five-argument contract', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = [];
  const controller = {
    async spawn(...args) {
      calls.push(args);
      return { info: { title: 'shell', cwd: 'local' } };
    },
    environment: () => ({ cwd: 'local' }),
  };
  const pool = { getHost: () => ({ name: 'prod', host: '10.0.0.1' }) };
  installTerminalLabels(controller, pool);
  const agent = { session: { header: { cwd: root } } };
  const owner = {};
  const prepare = async () => ({ argv: ['ssh'], env: {}, info: { cwd: root } });
  const signal = new AbortController().signal;
  const terminal = await controller.spawn(agent, owner, 'term-id', prepare, signal);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 5);
  assert.equal(calls[0][0], agent);
  assert.equal(calls[0][1], owner);
  assert.equal(calls[0][2], 'term-id');
  assert.equal(calls[0][3], prepare);
  assert.equal(calls[0][4], signal);
  assert.equal(terminal.info.title, 'prod');
  assert.equal(terminal.info.cwd, '/srv/app');
});

test('reinstalling terminal labels repoints the wrapper at the live pool', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const controller = {
    async spawn() { return { info: { title: 'shell', cwd: 'local' } }; },
  };
  installTerminalLabels(controller, { getHost: () => ({ name: 'prod-old' }) });
  installTerminalLabels(controller, { getHost: () => ({ name: 'prod-new' }) });
  const terminal = await controller.spawn(
    { session: { header: { cwd: root } } }, {}, 'term-id', async () => ({}), new AbortController().signal,
  );
  assert.equal(terminal.info.title, 'prod-new');
});


test('a legacy boolean marker is repaired without an app restart', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = [];
  class Controller {
    async spawn(...args) {
      calls.push(args);
      return { info: { title: 'shell', cwd: 'local' } };
    }
    environment() { return { cwd: 'local' }; }
  }
  const controller = new Controller();
  // Reproduce the old installed wrapper: four params, wrong forwarding.
  const original = controller.spawn.bind(controller);
  controller.spawn = async (agent, owner, request, signal) => original(agent, owner, request, signal);
  Object.defineProperty(controller, '__dshSshToolkitLabels', { value: true, enumerable: false });
  installTerminalLabels(controller, { getHost: () => ({ name: 'prod' }) });
  const prepare = async () => ({});
  const signal = new AbortController().signal;
  const terminal = await controller.spawn(
    { session: { header: { cwd: root } } }, {}, 'term-id', prepare, signal,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].length, 5);
  assert.equal(calls[0][3], prepare);
  assert.equal(calls[0][4], signal);
  assert.equal(terminal.info.title, 'prod');
  assert.equal(terminal.info.cwd, '/srv/app');
});


test('a queued subdirectory becomes the ssh cd at spawn time, exactly once', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = [];
  const subprocess = {
    async spawnTerminal(spec) {
      calls.push(spec);
      return { done: Promise.resolve({ exitCode: 0 }) };
    },
  };
  const pool = {
    getHost: () => ({
      id: 'host-1', name: 'prod', host: '10.0.0.1', port: 22, user: 'root',
      auth: { type: 'key' },
    }),
  };
  clearTerminalCwd();
  installTerminal(subprocess, pool);
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/srv/app', remotePath: '/srv/app/src' });
  await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: { DSH_SESSION_ID: 'a1' } });
  assert.equal(calls[0].env.DSH_SSH_CWD, '/srv/app/src');
  assert.equal(calls[0].argv.at(-1), "cd -- '/srv/app/src' || exit 1; if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi");
  // One-shot: a second terminal in the same Session starts at the workspace root.
  await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: { DSH_SESSION_ID: 'a1' } });
  assert.equal(calls[1].argv.at(-1), "cd -- '/srv/app' || exit 1; if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi");
});

test('a queued subdirectory is ignored for another Session or host', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = [];
  const subprocess = {
    async spawnTerminal(spec) {
      calls.push(spec);
      return { done: Promise.resolve({ exitCode: 0 }) };
    },
  };
  const pool = {
    getHost: () => ({
      id: 'host-1', name: 'prod', host: '10.0.0.1', port: 22, user: 'root',
      auth: { type: 'key' },
    }),
  };
  clearTerminalCwd();
  installTerminal(subprocess, pool);
  queueTerminalCwd({ sessionId: 's2', agentId: 'a2', hostId: 'host-1', remoteRoot: '/srv/app', remotePath: '/srv/app/src' });
  await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: { DSH_SESSION_ID: 'other' } });
  assert.equal(calls[0].argv.at(-1), "cd -- '/srv/app' || exit 1; if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi");
  assert.equal(takeQueuedTerminalCwd({ env: { DSH_SESSION_ID: 'a2' } }, { hostId: 'host-1', remotePath: '/srv/app' }), '/srv/app/src');
  clearTerminalCwd();
});

test('a queued subdirectory outside the workspace root is never applied', () => {
  clearTerminalCwd();
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/srv/app', remotePath: '/srv/other' });
  assert.equal(takeQueuedTerminalCwd({ env: { DSH_SESSION_ID: 'a1' } }, { hostId: 'host-1', remotePath: '/srv/app' }), null);
  clearTerminalCwd();
});

test('a queued target under a filesystem-root workspace starts the ssh command there', async () => {
  const root = mapRemoteToLocal('host-1', '/');
  const calls = [];
  const subprocess = {
    async spawnTerminal(spec) {
      calls.push(spec);
      return { done: Promise.resolve({ exitCode: 0 }) };
    },
  };
  const pool = {
    getHost: () => ({
      id: 'host-1', name: 'prod', host: '10.0.0.1', port: 22, user: 'root',
      auth: { type: 'key' },
    }),
  };
  clearTerminalCwd();
  installTerminal(subprocess, pool);
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/', remotePath: '/tmp' });
  await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: { DSH_SESSION_ID: 'a1' } });
  assert.equal(calls[0].env.DSH_SSH_CWD, '/tmp');
  assert.equal(calls[0].argv.at(-1), "cd -- '/tmp' || exit 1; if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi");
});

test('root workspace matching accepts /tmp while a /data workspace still rejects it', () => {
  const spec = { env: { DSH_SESSION_ID: 'a1' } };
  clearTerminalCwd();
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/', remotePath: '/tmp' });
  assert.equal(takeQueuedTerminalCwd(spec, { hostId: 'host-1', remotePath: '/' }), '/tmp');

  clearTerminalCwd();
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/data', remotePath: '/data/src' });
  assert.equal(takeQueuedTerminalCwd(spec, { hostId: 'host-1', remotePath: '/data' }), '/data/src');
  clearTerminalCwd();
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/data', remotePath: '/tmp' });
  assert.equal(takeQueuedTerminalCwd(spec, { hostId: 'host-1', remotePath: '/data' }), null);
  clearTerminalCwd();
});

test('a queued subdirectory expires instead of applying to a later terminal', () => {
  clearTerminalCwd();
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/srv/app', remotePath: '/srv/app/src' });
  const spec = { env: { DSH_SESSION_ID: 'a1' } };
  const target = { hostId: 'host-1', remotePath: '/srv/app' };
  assert.equal(takeQueuedTerminalCwd(spec, target, Date.now() + 30_001), null);
  assert.equal(takeQueuedTerminalCwd(spec, target), null);
});

test('password hosts get askpass env and one password attempt', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = [];
  const subprocess = {
    async spawnTerminal(spec) {
      calls.push(spec);
      return { done: Promise.resolve({ exitCode: 0 }) };
    },
  };
  const pool = {
    getHost: () => ({
      id: 'host-1', name: 'prod', host: '10.0.0.1', port: 22, user: 'root',
      auth: { type: 'password', password: 'secret-value' },
    }),
  };
  installTerminal(subprocess, pool);
  const handle = await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: { KEEP: '1' } });
  assert.ok(handle);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].env.KEEP, '1');
  assert.equal(calls[0].env.SSH_ASKPASS_REQUIRE, 'force');
  assert.ok(calls[0].env.SSH_ASKPASS);
  assert.ok(calls[0].env.DSH_RW_ASKPASS_FILE);
  if (process.platform === 'win32') {
    assert.equal(calls[0].argv[0], 'ssh.exe');
    assert.ok(calls[0].argv.includes('PreferredAuthentications=password'));
    assert.equal(calls[0].env.DSH_RW_ASKPASS_PROMPT, "root@10.0.0.1's password: ");
  } else {
    assert.equal(calls[0].argv[0], '/usr/bin/env');
    assert.ok(calls[0].argv.some((arg) => arg.startsWith('SSH_ASKPASS=')));
    assert.ok(calls[0].argv.includes('SSH_ASKPASS_REQUIRE=force'));
  }
  assert.ok(calls[0].argv.includes('-o'));
  assert.ok(calls[0].argv.includes('NumberOfPasswordPrompts=1'));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(existsSync(calls[0].env.DSH_RW_ASKPASS_FILE), false);
});

test('password hosts without a stored secret fail before spawning', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  let spawned = false;
  const subprocess = {
    async spawnTerminal() { spawned = true; return { done: Promise.resolve({ exitCode: 0 }) }; },
  };
  installTerminal(subprocess, {
    getHost: () => ({ id: 'host-1', host: 'h', port: 22, user: 'root', auth: { type: 'password', password: '' } }),
  });
  assert.throws(
    () => subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24 }),
    /SSH_PASSWORD_UNAVAILABLE/,
  );
  assert.equal(spawned, false);
});

test('key hosts never receive askpass environment', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const calls = [];
  const subprocess = {
    async spawnTerminal(spec) { calls.push(spec); return { done: Promise.resolve({ exitCode: 0 }) }; },
  };
  installTerminal(subprocess, {
    getHost: () => ({ id: 'host-1', host: 'h', port: 22, user: 'root', auth: { type: 'key', privateKeyPath: '/k' } }),
  });
  await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: {} });
  assert.equal(calls[0].env.SSH_ASKPASS, undefined);
  assert.equal(calls[0].env.SSH_ASKPASS_REQUIRE, undefined);
  assert.equal(calls[0].argv[0], process.platform === 'win32' ? 'ssh.exe' : 'ssh');
  assert.equal(calls[0].argv.includes('NumberOfPasswordPrompts=1'), false);
});
