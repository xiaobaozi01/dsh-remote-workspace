import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Context } from '@deepseek-ai/cordis';
import { SshRemoteService } from '../src/remote/service.js';
import { mapRemoteToLocal } from '../src/workspace/router.js';
import { takeQueuedTerminalCwd, installTerminal } from '../src/compat/ui-bridge.js';

const HOST = { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'key' } };

function makeService({ files = {}, execImpl, fsKind } = {}) {
  const state = { files: new Map(Object.entries(files)), commands: [] };
  const fs = {
    async stat(p) {
      if (state.files.has(p)) return { type: 'file', size: 10, mtime: 1 };
      return undefined;
    },
    async listDir() { return Array.from(state.files.keys()).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1), type: 'file' })); },
    async rename(from, to) { state.files.set(to, state.files.get(from)); state.files.delete(from); },
    async mkdir(p) { state.files.set(p, Buffer.alloc(0)); },
    async writeFileAtomic(p, data) { state.files.set(p, Buffer.from(data)); },
  };
  if (fsKind) fs.kind = fsKind;
  const conn = {
    fs: async () => fs,
    exec: async (cmd, opts) => {
      state.commands.push({ cmd, opts });
      return execImpl ? execImpl(cmd, opts, state) : { code: 0, stdout: '', stderr: '' };
    },
  };
  const pool = { acquire: async () => conn, release: () => {}, testConnection: async () => ({}) };
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, pool);
  svc.setHostsTable({ get: () => HOST });
  svc.setStoredResolver(() => HOST);
  return { svc, state, ctx };
}

test('rename validates and moves within the same directory', async () => {
  const { svc, state, ctx } = makeService({ files: { '/data/a.txt': 'x' } });
  const result = await svc.renameRemotePath('h1', '/data/a.txt', 'b.txt');
  assert.equal(result.path, '/data/b.txt');
  assert.equal(state.files.has('/data/b.txt'), true);
  await assert.rejects(() => svc.renameRemotePath('h1', '/data/a.txt', '../x'), /invalid file name/);
  ctx.dispose?.();
});

test('chmod/chown execute quoted remote commands', async () => {
  const { svc, state, ctx } = makeService();
  await svc.chmodRemotePath('h1', '/data/a.txt', 0o755);
  assert.match(state.commands[0].cmd, /^chmod 755 '\/data\/a.txt'$/);
  await svc.chownRemotePath('h1', '/data/a.txt', 'u', 'g');
  assert.match(state.commands[1].cmd, /^chown 'u:g' '\/data\/a.txt'$/);
  await assert.rejects(() => svc.chownRemotePath('h1', '/data/a.txt', 'a:b', 'g'), /invalid owner/);
  ctx.dispose?.();
});

test('compress picks a unique archive in the parent and runs tar', async () => {
  const { svc, state, ctx } = makeService({ files: { '/data/docs.tar.gz': 'old' } });
  const result = await svc.compressRemotePath('h1', '/data/docs', 'tar.gz');
  assert.equal(result.path, '/data/docs (1).tar.gz');
  assert.match(state.commands[0].cmd, /tar -czf/);
  assert.match(state.commands[0].cmd, /-C '\/data' '.\/docs'/);
  ctx.dispose?.();
});

test('capability probe reports installed remote tools', async () => {
  const { svc, ctx } = makeService({
    execImpl: (cmd) => {
      if (cmd.includes('for c in')) return { code: 0, stdout: 'tar\nzip\ngrep\n', stderr: '' };
      if (cmd.includes('__dsh_probe__')) return { code: 1, stdout: '', stderr: '' };
      return { code: 0, stdout: '', stderr: '' };
    },
  });
  const caps = await svc.probeRemoteCapabilities('h1');
  assert.equal(caps.tar, true);
  assert.equal(caps.zip, true);
  assert.equal(caps.unzip, false);
  assert.equal(caps.grep, true);
  assert.equal(caps.diff, false);
  assert.equal(caps.checksum, false);
  assert.equal(caps.channel, 'sftp');
  ctx.dispose?.();
});

test('capability probe reports the exec fallback channel when SFTP is unavailable', async () => {
  const { svc, ctx } = makeService({ fsKind: 'exec' });
  const caps = await svc.probeRemoteCapabilities('h1', true);
  assert.equal(caps.channel, 'exec');
  ctx.dispose?.();
});

test('zip compression runs from the source parent directory', async () => {
  const { svc, state, ctx } = makeService();
  const result = await svc.compressRemotePath('h1', '/data/docs', 'zip');
  assert.equal(result.path, '/data/docs.zip');
  assert.match(state.commands[0].cmd, /^cd '\/data' && zip -r '\/data\/docs\.zip' '\.\/docs'$/);
  ctx.dispose?.();
});

test('extract rejects traversal before writing', async () => {
  const { svc, state, ctx } = makeService({
    execImpl: (cmd) => ({ code: 0, stdout: '../evil\n', stderr: '' }),
  });
  await assert.rejects(() => svc.extractRemoteArchive('h1', '/data/a.tgz'), /not safe to extract/);
  assert.equal(state.commands.some((entry) => /mkdir|tar -x/.test(entry.cmd)), false);
  ctx.dispose?.();
});


test('mkdir/create/delete/copy/checksum issue safe commands', async () => {
  const { svc, state, ctx } = makeService({ files: { '/data/a.txt': 'a' } });
  await svc.mkdirRemotePath('h1', '/data', 'new dir');
  assert.equal(state.files.has('/data/new dir'), true);
  await svc.createRemoteFile('h1', '/data', 'empty.txt');
  assert.equal(state.files.has('/data/empty.txt'), true);
  await svc.copyRemotePaths('h1', ['/data/a.txt'], '/data', false);
  assert.match(state.commands.at(-1).cmd, /^cp -R '\/data\/a.txt' '\/data\/a \(1\)\.txt'$/);
  state.commands.length = 0;
  // checksum needs command output; use a separate service with a checksum fake.
  const sumSvc = makeService({ files: { '/data/a.txt': 'a' }, execImpl: () => ({ code: 0, stdout: 'a'.repeat(64) + '  /data/a.txt\n', stderr: '' }) });
  const sum = await sumSvc.svc.checksumRemotePath('h1', '/data/a.txt');
  assert.equal(sum.algorithm, 'sha256');
  assert.equal(sum.hex, 'a'.repeat(64));
  assert.equal(sumSvc.state.commands.at(-1).cmd, "shasum -a 256 '/data/a.txt'");
  await svc.deleteRemotePaths('h1', ['/data/a.txt']);
  assert.match(state.commands.at(-1).cmd, /^rm -rf '\/data\/a.txt'$/);
  ctx.dispose?.();
  sumSvc.ctx.dispose?.();
});


test('writeRemoteText checks mtime/size and writes atomically', async () => {
  const { svc, state, ctx } = makeService({ files: { '/data/a.txt': 'x' } });
  // fake stat returns mtime 1, size 10
  await assert.rejects(() => svc.writeRemoteText('h1', '/data/a.txt', 'new', 99, 10), /mtime conflict/);
  const result = await svc.writeRemoteText('h1', '/data/a.txt', 'new', 1, 10);
  assert.equal(state.files.get('/data/a.txt').toString(), 'new');
  assert.equal(result.size, 10);
  ctx.dispose?.();
});

test('listRemoteArchive returns tar entries', async () => {
  const { svc, state, ctx } = makeService({
    execImpl: () => ({ code: 0, stdout: 'docs/a.txt\ndocs/b.txt\n', stderr: '' }),
  });
  const result = await svc.listRemoteArchive('h1', '/data/docs.tgz');
  assert.equal(result.format, 'tar.gz');
  assert.deepEqual(result.entries, ['docs/a.txt', 'docs/b.txt']);
  assert.match(state.commands.at(-1).cmd, /tar -tzf/);
  ctx.dispose?.();
});


test('compare and sync directories use diff/rsync safely', async () => {
  const { svc, state, ctx } = makeService({
    execImpl: (cmd) => cmd.startsWith('diff ')
      ? { code: 1, stdout: 'Files /a/x and /b/x differ\n', stderr: '' }
      : { code: 0, stdout: '', stderr: '' },
  });
  const compared = await svc.compareRemoteDirs('h1', '/a', '/b');
  assert.equal(compared.differences, 1);
  await svc.syncRemoteDirs('h1', '/a', '/b', false);
  assert.match(state.commands.at(-1).cmd, /^rsync -a '\/a\/' '\/b\/'$/);
  ctx.dispose?.();
});


test('openRemoteTerminal creates one user terminal and queues its subdirectory cwd', async () => {
  const { svc, ctx } = makeService();
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-terminal-root' };
  const root = mapRemoteToLocal('h1', '/data', svc.env);
  const calls = [];
  let queued;
  svc.ctx.get = (key) => {
    if (key === 'agents') return { get: () => ({ id: 'a', session: { id: 's', header: { cwd: root } } }) };
    if (key === 'terminalController') {
      return {
        create: async (agent, request) => {
          calls.push(request);
          // The bridge consumes this during the real spawn; inspect it here.
          queued = takeQueuedTerminalCwd({ env: { DSH_SESSION_ID: 'a' } }, { hostId: 'h1', remotePath: '/data' });
          return { id: 'term-1' };
        },
      };
    }
    return undefined;
  };
  const result = await svc.openRemoteTerminal('s', 'h1', '/data/docs');
  assert.equal(result.terminalId, 'term-1');
  assert.equal(result.cwd, '/data/docs');
  assert.equal(queued, '/data/docs');
  assert.equal(calls.length, 1);
  assert.match(calls[0].id, /^[\w-]{1,128}$/);
  assert.equal(calls[0].cols, 100);
  assert.equal(calls[0].rows, 28);
  ctx.dispose?.();
});

test('openRemoteTerminal keeps the workspace-root launch unqueued and rejects outside paths', async () => {
  const { svc, ctx } = makeService();
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-terminal-root' };
  const root = mapRemoteToLocal('h1', '/data', svc.env);
  const calls = [];
  let queued = 'unset';
  svc.ctx.get = (key) => {
    if (key === 'agents') return { get: () => ({ id: 'a', session: { id: 's', header: { cwd: root } } }) };
    if (key === 'terminalController') {
      return {
        create: async () => {
          calls.push('create');
          queued = takeQueuedTerminalCwd({ env: { DSH_SESSION_ID: 'a' } }, { hostId: 'h1', remotePath: '/data' });
          return { id: 'term-2' };
        },
      };
    }
    return undefined;
  };
  const result = await svc.openRemoteTerminal('s', 'h1', '/data');
  assert.equal(result.cwd, '/data');
  assert.equal(queued, null);
  const nested = await svc.openRemoteTerminal('s', 'h1', '/data/src');
  assert.equal(nested.cwd, '/data/src');
  assert.equal(queued, '/data/src');
  await assert.rejects(() => svc.openRemoteTerminal('s', 'h1', '/tmp'), /outside the Session workspace/);
  assert.equal(calls.length, 2);
  ctx.dispose?.();
});


test('openRemoteTerminal supports a / workspace root and paths below it', async () => {
  const { svc, ctx } = makeService();
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-terminal-root' };
  const root = mapRemoteToLocal('h1', '/', svc.env);
  const calls = [];
  let queued = 'unset';
  svc.ctx.get = (key) => {
    if (key === 'agents') return { get: () => ({ id: 'a', session: { id: 's', header: { cwd: root } } }) };
    if (key === 'terminalController') {
      return {
        create: async () => {
          calls.push('create');
          queued = takeQueuedTerminalCwd({ env: { DSH_SESSION_ID: 'a' } }, { hostId: 'h1', remotePath: '/' });
          return { id: 'term-root-' + calls.length };
        },
      };
    }
    return undefined;
  };
  const atRoot = await svc.openRemoteTerminal('s', 'h1', '/');
  assert.equal(atRoot.cwd, '/');
  assert.equal(queued, null);
  const atTmp = await svc.openRemoteTerminal('s', 'h1', '/tmp');
  assert.equal(atTmp.cwd, '/tmp');
  assert.equal(queued, '/tmp');
  assert.equal(calls.length, 2);
  await assert.rejects(() => svc.openRemoteTerminal('s', 'h1', 'relative'), /absolute path required/);
  ctx.dispose?.();
});

test('openRemoteTerminal hands a /tmp target to the terminal bridge for a / workspace', async (t) => {
  // installTerminal maps spec.cwd through process.env (the production env);
  // mirror the service's test env for the duration of this case.
  const previousRoot = process.env.DSH_SSH_REMOTE_ROOT;
  process.env.DSH_SSH_REMOTE_ROOT = '/tmp/dsh-terminal-root';
  t.after(() => {
    if (previousRoot === undefined) delete process.env.DSH_SSH_REMOTE_ROOT;
    else process.env.DSH_SSH_REMOTE_ROOT = previousRoot;
  });
  const { svc, ctx } = makeService();
  svc.env = { DSH_SSH_REMOTE_ROOT: '/tmp/dsh-terminal-root' };
  const root = mapRemoteToLocal('h1', '/', svc.env);
  const host = { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'key' } };
  const calls = [];
  const subprocess = {
    async spawnTerminal(spec) {
      calls.push(spec);
      return { done: Promise.resolve({ exitCode: 0 }) };
    },
  };
  installTerminal(subprocess, { getHost: () => host });
  svc.ctx.get = (key) => {
    if (key === 'agents') return { get: () => ({ id: 'a', session: { id: 's', header: { cwd: root } } }) };
    if (key === 'terminalController') {
      return {
        create: async () => {
          await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: { DSH_SESSION_ID: 'a' } });
          return { id: 'term-bridged' };
        },
      };
    }
    return undefined;
  };
  const result = await svc.openRemoteTerminal('s', 'h1', '/tmp');
  assert.equal(result.cwd, '/tmp');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].env.DSH_SSH_CWD, '/tmp');
  assert.equal(calls[0].argv.at(-1), "cd -- '/tmp' || exit 1; if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi");
  ctx.dispose?.();
});

test('file mutations still refuse the filesystem root', async () => {
  const { svc, ctx } = makeService();
  await assert.rejects(() => svc.deleteRemotePaths('h1', ['/']), /absolute path required/);
  await assert.rejects(() => svc.mkdirRemotePath('h1', '/', 'x'), /absolute path required/);
  ctx.dispose?.();
});

test('searchRemoteContent parses null-separated grep output and limits results', async () => {
  const { svc, state, ctx } = makeService({
    execImpl: () => ({
      code: 0,
      stdout: '/data/a.txt\0' + '3:hello world\n' + '/data/b.txt\0' + '9:hello again\n',
      stderr: '',
    }),
  });
  const result = await svc.searchRemoteContent('h1', '/data', 'hello', 1);
  assert.equal(result.entries.length, 1);
  assert.equal(result.entries[0].path, '/data/a.txt');
  assert.equal(result.entries[0].line, 3);
  assert.equal(result.entries[0].text, 'hello world');
  assert.equal(result.truncated, true);
  assert.match(state.commands.at(-1).cmd, /LC_ALL=C grep -RInH --null/);
  ctx.dispose?.();
});

test('searchRemoteContent preserves newlines in paths and counts matches instead of path fragments', async () => {
  const nestedPath = '/data/line\nbreak/part:one.txt';
  const filePath = '/data/another\nentry.txt';
  const { svc, ctx } = makeService({
    execImpl: () => ({
      code: 0,
      stdout: nestedPath + '\0' + '3:needle: first\n' + filePath + '\0' + '7:needle second\n',
      stderr: '',
    }),
  });
  const entries = [
    { path: nestedPath, line: 3, text: 'needle: first' },
    { path: filePath, line: 7, text: 'needle second' },
  ];
  assert.deepEqual(await svc.searchRemoteContent('h1', '/data', 'needle', 2), { entries, truncated: false });
  assert.deepEqual(await svc.searchRemoteContent('h1', '/data', 'needle', 1), { entries: entries.slice(0, 1), truncated: true });
  ctx.dispose?.();
});

test('searchRemoteContent keeps readable hits and reports permission-skipped files', async () => {
  const { svc, state, ctx } = makeService({
    execImpl: () => ({
      code: 2,
      stdout: '/data/readable.txt\0' + '3:needle here\n'
        + '/data/part:one.txt\0' + '7:needle: with colon in content\n',
      stderr: 'grep: /data/locked\nfile.txt: Permission denied\n',
    }),
  });
  const result = await svc.searchRemoteContent('h1', '/data', 'needle', 100);
  assert.deepEqual(result.entries, [
    { path: '/data/readable.txt', line: 3, text: 'needle here' },
    { path: '/data/part:one.txt', line: 7, text: 'needle: with colon in content' },
  ]);
  assert.equal(result.truncated, false);
  assert.equal(result.skipped, 1);
  assert.match(state.commands.at(-1).cmd, /--null/);
  ctx.dispose?.();
});

test('searchRemoteContent reports no matches separately from a permission-only skip', async () => {
  const { svc, ctx } = makeService({
    execImpl: () => ({ code: 2, stdout: '', stderr: 'grep: /data/locked.txt: Permission denied\n' }),
  });
  const result = await svc.searchRemoteContent('h1', '/data', 'missing', 100);
  assert.deepEqual(result.entries, []);
  assert.equal(result.truncated, false);
  assert.equal(result.skipped, 1);
  ctx.dispose?.();
});

test('searchRemoteContent still rejects a real grep execution failure', async () => {
  const { svc, ctx } = makeService({
    execImpl: () => ({ code: 2, stdout: '', stderr: 'grep: /data: No such file or directory\n' }),
  });
  await assert.rejects(() => svc.searchRemoteContent('h1', '/data', 'needle', 100), /No such file or directory/);
  ctx.dispose?.();
});

test('searchRemoteContent rejects when permission errors and a real failure are mixed', async () => {
  const { svc, ctx } = makeService({
    execImpl: () => ({
      code: 2,
      stdout: '/data/ok.txt\0' + '1:needle\n',
      stderr: 'grep: /data/locked\nfile.txt: Permission denied\ngrep: /data/Permission denied: No such file or directory\n',
    }),
  });
  await assert.rejects(() => svc.searchRemoteContent('h1', '/data', 'needle', 100), /No such file or directory/);
  ctx.dispose?.();
});
