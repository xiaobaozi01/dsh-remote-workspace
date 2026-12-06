// Opt-in integration test for the ssh2 interactive-terminal fallback.
//
// It uses a REAL ssh2 connection to a REAL sshd. Two "no ssh for the terminal"
// situations are covered:
//   - the host process PATH itself has no OpenSSH client;
//   - the host PATH has ssh, but the terminal spawn's own env (spec.env.PATH)
//     does not — the lookup must follow the terminal environment.
// A third case opens a terminal at a nonexistent remote directory and expects
// the cd failure to end the session with its diagnostic (instead of starting a
// shell in the login directory). A fourth runs the shared terminal command on a
// remote PATH containing only `sh`, then checks that `pwd` reports the selected
// directory (the Bash fallback must be chosen before exec, not after). The whole
// plugin path is exercised:
//
//   SshRemoteService.openRemoteTerminal(session, host, subdir)
//     -> queueTerminalCwd
//     -> terminalController.create (mocked like DSH)
//     -> subprocess.spawnTerminal (the real installTerminal wrapper)
//     -> ssh2 PTY channel
//     -> write("pwd\n")  => the selected remote subdirectory
//
// Run it explicitly (skipped otherwise):
//   DSH_RW_TEST_SSH=1 \
//   DSH_RW_TEST_SSH_HOST=127.0.0.1 DSH_RW_TEST_SSH_PORT=2222 \
//   DSH_RW_TEST_SSH_USER=<user> DSH_RW_TEST_SSH_KEY=/absolute/private_key \
//   node --test test/terminal-ssh2.integration.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { Context } from '@deepseek-ai/cordis';
import { constants } from 'node:fs';
import { access, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { generateKeyPairSync } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { SshPool, shellQuoteSingle } from '../src/ssh/pool.js';
import { SshRemoteService } from '../src/remote/service.js';
import { installTerminal } from '../src/compat/ui-bridge.js';
import { mapRemoteToLocal } from '../src/workspace/router.js';
import { SSH2_TERMINAL, sshTerminalCommand } from '../src/ssh/terminal.js';

const enabled = process.env.DSH_RW_TEST_SSH === '1';
const skip = enabled ? false : 'set DSH_RW_TEST_SSH=1 and DSH_RW_TEST_SSH_* to run';

const HOST = process.env.DSH_RW_TEST_SSH_HOST ?? '127.0.0.1';
const PORT = Number(process.env.DSH_RW_TEST_SSH_PORT ?? '22');
const USER = process.env.DSH_RW_TEST_SSH_USER ?? '';
const KEY = process.env.DSH_RW_TEST_SSH_KEY ?? '';
const PLACEHOLDER_ROOT = path.join(os.tmpdir(), 'dsh-rw-terminal-placeholders');
process.env.DSH_SSH_REMOTE_ROOT = PLACEHOLDER_ROOT;

function hostConfig(overrides = {}) {
  return {
    id: 'host-1',
    name: 'local-test',
    host: HOST,
    port: PORT,
    user: USER,
    auth: { type: 'key', privateKeyPath: KEY },
    knownHostsPath: path.join(os.tmpdir(), 'dsh-rw-terminal-known-hosts-missing'),
    acceptNew: true,
    connectTimeoutMs: 10_000,
    keepaliveIntervalMs: 10_000,
    ...overrides,
  };
}

/**
 * Find one executable the same way DSH's local provider does: scan a PATH
 * string, require a regular X_OK file. Used both by the fake provider and by
 * the tests' own "the host really has ssh" precondition.
 */
async function findExecutableOnPath(search, command) {
  for (const dir of String(search || '').split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.resolve(dir, command);
    try {
      const info = await stat(candidate);
      if (!info.isFile()) continue;
      await access(candidate, constants.X_OK);
      return candidate;
    } catch {
      // try the next PATH entry
    }
  }
  return undefined;
}

/**
 * A stand-in for DSH's local subprocess provider. `resolveExecutable` follows
 * the same contract (scan the caller's PATH, X_OK, SUBPROCESS_EXECUTABLE_NOT_FOUND)
 * so pointing a PATH at an empty directory is a real "OpenSSH is not installed"
 * situation for the plugin. Any call to the OpenSSH spawn path fails loudly.
 * The lookup deliberately uses the explicit `env.PATH` when present: that is
 * how the terminal environment can differ from the host process environment.
 */
function fakeSubprocess() {
  return {
    async resolveExecutable(command, env, signal) {
      signal?.throwIfAborted?.();
      const search = (env && env.PATH) || process.env.PATH || '';
      const found = await findExecutableOnPath(search, command);
      if (found !== undefined) return found;
      const error = new Error('subprocess-local: command ' + JSON.stringify(command) + ' was not found on PATH');
      error.name = 'SubprocessExecutableNotFoundError';
      error.code = 'SUBPROCESS_EXECUTABLE_NOT_FOUND';
      throw error;
    },
    async spawnTerminal() {
      throw new Error('the OpenSSH terminal path must not be used when ssh is missing');
    },
  };
}

function collect(handle) {
  const state = {
    chunks: [],
    ended: false,
    text() { return state.chunks.map((chunk) => Buffer.from(chunk).toString('utf8')).join(''); },
  };
  handle.output.on('data', (chunk) => state.chunks.push(chunk));
  handle.output.on('end', () => { state.ended = true; });
  return state;
}

async function waitForText(state, pattern, timeoutMs = 20_000) {
  const started = Date.now();
  for (;;) {
    if (pattern.test(state.text())) return state.text();
    if (Date.now() - started > timeoutMs) {
      throw new Error('timed out waiting for terminal output; got: ' + JSON.stringify(state.text().slice(-2_000)));
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Open a terminal at `remotePath` through the plugin service and DSH-shaped
 * controller.
 *
 * Without `terminalEnv`, the host process PATH is set to `noSshPath` (the
 * "this machine has no OpenSSH" scenario). With `terminalEnv`, the host PATH
 * stays untouched and the terminal spawn carries its own environment — the
 * "host has ssh, terminal PATH does not" scenario.
 */
async function openTerminal({ pool, cfg, hostId, remoteRoot, remotePath, noSshPath, terminalEnv }) {
  const subprocess = fakeSubprocess();
  const previousPath = process.env.PATH;
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, pool);
  svc.env = { DSH_SSH_REMOTE_ROOT: PLACEHOLDER_ROOT };
  installTerminal(subprocess, pool, {});
  const placeholder = mapRemoteToLocal(hostId, remoteRoot, svc.env);
  const agent = { id: 'a1', session: { id: 's1', header: { cwd: placeholder } } };
  const env = terminalEnv ?? { DSH_SESSION_ID: agent.id };
  let handle = null;
  svc.ctx.get = (key) => {
    if (key === 'agents') return { get: (id) => (String(id) === 's1' ? agent : undefined) };
    if (key === 'terminalController') {
      return {
        async create(_agent, request) {
          handle = await subprocess.spawnTerminal({
            argv: ['zsh', '-l'],
            cwd: placeholder,
            cols: request.cols,
            rows: request.rows,
            terminalType: 'xterm-256color',
            env,
            graceMs: 1_000,
          });
          return { id: 'term-1' };
        },
      };
    }
    return undefined;
  };
  if (terminalEnv === undefined) process.env.PATH = noSshPath;
  try {
    const result = await svc.openRemoteTerminal('s1', hostId, remotePath);
    return { handle, result, output: collect(handle), ctx, svc, subprocess, cfg };
  } finally {
    process.env.PATH = previousPath;
  }
}

async function makeRemoteRoot(pool, cfg) {
  const conn = await pool.acquire(cfg);
  const made = await conn.exec('mktemp -d /tmp/dsh-rw-terminal.XXXXXX', { timeoutMs: 10_000 });
  assert.equal(made.code, 0, made.stderr);
  const root = String(made.stdout).trim();
  assert.match(root, /^\/tmp\/dsh-rw-terminal\./);
  return root;
}

/** Remove the remote root through a fresh pooled connection, then dispose the pool. */
async function cleanupRemoteRoot(pool, cfg, root) {
  try {
    const conn = await pool.acquire(cfg);
    await conn.exec('rm -rf ' + shellQuoteSingle(root), { timeoutMs: 10_000 });
  } catch { /* best effort */ }
  try { await pool.dispose?.(); } catch { /* best effort */ }
}


test('missing ssh: the ssh2 fallback opens in the selected subdirectory and pwd reports it', { skip, timeout: 60_000 }, async (t) => {
  assert.ok(USER !== '', 'DSH_RW_TEST_SSH_USER is required');
  assert.ok(KEY !== '', 'DSH_RW_TEST_SSH_KEY is required');
  const cfg = hostConfig();
  const pool = new SshPool({ getHost: () => cfg });
  let root = '';
  let noSshPath = '';
  let opened = null;
  t.after(async () => {
    try { await opened?.handle?.terminate(); } catch { /* best effort */ }
    try { await opened?.ctx?.dispose?.(); } catch { /* best effort */ }
    if (noSshPath !== '') await rm(noSshPath, { recursive: true, force: true });
    if (root !== '') await cleanupRemoteRoot(pool, cfg, root);
    else { try { await pool.dispose?.(); } catch { /* best effort */ } }
  });
  root = await makeRemoteRoot(pool, cfg);
  const subDir = path.posix.join(root, 'subdir');
  const conn = await pool.acquire(cfg);
  const made = await conn.exec('mkdir -p ' + shellQuoteSingle(subDir), { timeoutMs: 10_000 });
  assert.equal(made.code, 0, made.stderr);

  noSshPath = await mkdtemp(path.join(os.tmpdir(), 'dsh-rw-no-ssh-path-'));
  opened = await openTerminal({
    pool, cfg, hostId: cfg.id, remoteRoot: root, remotePath: subDir, noSshPath,
  });
  assert.equal(opened.handle[SSH2_TERMINAL], true, 'the ssh2 fallback handle was returned');
  assert.equal(opened.result.cwd, subDir);
  await opened.handle.write('pwd\n');
  const expected = escapeRegExp(path.posix.basename(subDir));
  const text = await waitForText(opened.output, new RegExp('(?:^|\\n)/[^\\n]*' + expected + '[^\\n]*\\r?\\n'));
  assert.match(text, new RegExp('/[^\\n]*' + expected));
  await opened.handle.resize(120, 40);
  await opened.handle.terminate();
  await opened.handle.done;
  assert.equal(opened.handle.output.writableEnded, true);
});

test('terminal env without ssh: a host PATH that has ssh must not override it', { skip, timeout: 60_000 }, async (t) => {
  assert.ok(USER !== '', 'DSH_RW_TEST_SSH_USER is required');
  assert.ok(KEY !== '', 'DSH_RW_TEST_SSH_KEY is required');
  const hostSsh = await findExecutableOnPath(process.env.PATH, 'ssh');
  assert.ok(hostSsh !== undefined, 'this regression needs ssh on the host PATH to prove the terminal env wins');
  const cfg = hostConfig();
  const pool = new SshPool({ getHost: () => cfg });
  let root = '';
  let noSshPath = '';
  let opened = null;
  t.after(async () => {
    try { await opened?.handle?.terminate(); } catch { /* best effort */ }
    try { await opened?.ctx?.dispose?.(); } catch { /* best effort */ }
    if (noSshPath !== '') await rm(noSshPath, { recursive: true, force: true });
    if (root !== '') await cleanupRemoteRoot(pool, cfg, root);
    else { try { await pool.dispose?.(); } catch { /* best effort */ } }
  });
  root = await makeRemoteRoot(pool, cfg);
  const subDir = path.posix.join(root, 'subdir');
  const conn = await pool.acquire(cfg);
  const made = await conn.exec('mkdir -p ' + shellQuoteSingle(subDir), { timeoutMs: 10_000 });
  assert.equal(made.code, 0, made.stderr);

  noSshPath = await mkdtemp(path.join(os.tmpdir(), 'dsh-rw-no-ssh-path-'));
  opened = await openTerminal({
    pool, cfg, hostId: cfg.id, remoteRoot: root, remotePath: subDir, noSshPath,
    // The host process PATH still finds `ssh` (asserted above); the terminal's
    // own spawn environment is the one without it.
    terminalEnv: { DSH_SESSION_ID: 'a1', PATH: noSshPath },
  });
  assert.equal(opened.handle[SSH2_TERMINAL], true, 'the terminal env lookup must choose ssh2');
  assert.equal(opened.result.cwd, subDir);
  await opened.handle.write('pwd\n');
  const expected = escapeRegExp(path.posix.basename(subDir));
  await waitForText(opened.output, new RegExp('(?:^|\\n)/[^\\n]*' + expected + '[^\\n]*\\r?\\n'));
  await opened.handle.terminate();
  await opened.handle.done;
});

test('a missing remote directory ends the terminal with the cd reason instead of starting sh elsewhere', { skip, timeout: 40_000 }, async (t) => {
  assert.ok(USER !== '', 'DSH_RW_TEST_SSH_USER is required');
  assert.ok(KEY !== '', 'DSH_RW_TEST_SSH_KEY is required');
  const cfg = hostConfig();
  const pool = new SshPool({ getHost: () => cfg });
  let root = '';
  let noSshPath = '';
  let opened = null;
  t.after(async () => {
    try { await opened?.handle?.terminate(); } catch { /* best effort */ }
    try { await opened?.ctx?.dispose?.(); } catch { /* best effort */ }
    if (noSshPath !== '') await rm(noSshPath, { recursive: true, force: true });
    if (root !== '') await cleanupRemoteRoot(pool, cfg, root);
    else { try { await pool.dispose?.(); } catch { /* best effort */ } }
  });
  root = await makeRemoteRoot(pool, cfg);
  const missing = path.posix.join(root, 'missing-dir-' + process.pid);
  noSshPath = await mkdtemp(path.join(os.tmpdir(), 'dsh-rw-no-ssh-path-'));
  opened = await openTerminal({
    pool, cfg, hostId: cfg.id, remoteRoot: root, remotePath: missing, noSshPath,
  });
  assert.equal(opened.handle[SSH2_TERMINAL], true);
  // The old `cd ... && exec bash -l || exec sh -l` started a login shell in the
  // home directory and never settled done; awaiting it is the regression.
  const outcome = await opened.handle.done;
  assert.equal(outcome.exitCode, 1, 'a failed cd must exit with status 1');
  const text = await waitForText(opened.output, /cd[^\n]*(?:no such file or directory|not a directory)/i);
  assert.ok(text.includes('missing-dir-'), 'the diagnostic names the requested directory');
  assert.equal(/\$ $/m.test(text), false, 'no interactive shell prompt was started');
});

test('a remote PATH with only sh still starts a shell in the selected directory', { skip, timeout: 60_000 }, async (t) => {
  assert.ok(USER !== '', 'DSH_RW_TEST_SSH_USER is required');
  assert.ok(KEY !== '', 'DSH_RW_TEST_SSH_KEY is required');
  const cfg = hostConfig();
  const pool = new SshPool({ getHost: () => cfg });
  let root = '';
  t.after(async () => {
    if (root !== '') await cleanupRemoteRoot(pool, cfg, root);
    else { try { await pool.dispose?.(); } catch { /* best effort */ } }
  });
  root = await makeRemoteRoot(pool, cfg);
  const subDir = path.posix.join(root, 'subdir');
  // A remote PATH containing only a `sh` symlink: `command -v bash` fails, the
  // way a minimal host without Bash looks to the terminal command.
  const onlyShDir = path.posix.join(root, 'only-sh');
  const conn = await pool.acquire(cfg);
  const prepared = await conn.exec(
    'mkdir -p ' + shellQuoteSingle(subDir) + ' && mkdir -p ' + shellQuoteSingle(onlyShDir)
    + ' && ln -s /bin/sh ' + shellQuoteSingle(path.posix.join(onlyShDir, 'sh')),
    { timeoutMs: 10_000 },
  );
  assert.equal(prepared.code, 0, prepared.stderr);
  const probe = await conn.exec(
    'PATH=' + shellQuoteSingle(onlyShDir)
    + ' /bin/sh -c "command -v bash >/dev/null 2>&1 && echo BASH || echo SH_ONLY"',
    { timeoutMs: 10_000 },
  );
  assert.match(String(probe.stdout), /SH_ONLY/, 'the test PATH must not contain bash');

  // The exact command both transports use; the PATH prefix is only the test's
  // way to reproduce a remote that has sh but no bash. The ssh2 handle sends
  // exactly this string (asserted in terminal-ssh2.test.js), so running it in a
  // real PTY exercises the same shell-selection logic.
  const command = 'PATH=' + shellQuoteSingle(onlyShDir) + '; export PATH; ' + sshTerminalCommand(subDir);
  const stream = await new Promise((resolve, reject) => {
    conn.client.exec(command, {
      pty: { term: 'xterm-256color', cols: 100, rows: 28, width: 0, height: 0 },
    }, (error, channel) => (error ? reject(error) : resolve(channel)));
  });
  const output = {
    chunks: [],
    text() { return output.chunks.map((chunk) => Buffer.from(chunk).toString('utf8')).join(''); },
  };
  stream.on('data', (chunk) => output.chunks.push(chunk));
  const closed = new Promise((resolve, reject) => {
    stream.on('close', (code) => resolve(code));
    stream.on('error', reject);
  });
  try {
    stream.write('pwd\n');
    const expected = escapeRegExp(path.posix.basename(subDir));
    await waitForText(output, new RegExp('(?:^|\\n)/[^\\n]*' + expected + '[^\\n]*\\r?\\n'));
  } finally {
    try { stream.write('exit\n'); } catch { /* already closed */ }
    stream.close();
    await Promise.race([closed.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2_000))]);
  }
});

test('missing ssh: unknown host keys show the concrete fingerprint reason', { skip, timeout: 40_000 }, async (t) => {
  assert.ok(USER !== '', 'DSH_RW_TEST_SSH_USER is required');
  assert.ok(KEY !== '', 'DSH_RW_TEST_SSH_KEY is required');
  const cfg = hostConfig({
    acceptNew: false,
    knownHostsPath: path.join(os.tmpdir(), 'dsh-rw-terminal-unknown-' + process.pid),
  });
  const pool = new SshPool({ getHost: () => cfg });
  const noSshPath = await mkdtemp(path.join(os.tmpdir(), 'dsh-rw-no-ssh-path-'));
  let opened = null;
  t.after(async () => {
    try { await opened?.handle?.terminate(); } catch { /* best effort */ }
    try { await opened?.ctx?.dispose?.(); } catch { /* best effort */ }
    await rm(noSshPath, { recursive: true, force: true });
    try { await pool.dispose?.(); } catch { /* best effort */ }
  });
  opened = await openTerminal({
    pool, cfg, hostId: cfg.id, remoteRoot: '/tmp', remotePath: '/tmp', noSshPath,
  });
  await assert.rejects(() => opened.handle.done, (error) => {
    assert.match(error.message, /host key is not trusted/);
    assert.match(error.message, /unknown host key/);
    assert.match(error.message, /SHA256:/);
    assert.match(error.message, /dsh-rw-terminal-unknown-/);
    return true;
  });
});

test('missing ssh: authentication failures show the concrete reason', { skip, timeout: 40_000 }, async (t) => {
  assert.ok(USER !== '', 'DSH_RW_TEST_SSH_USER is required');
  assert.ok(KEY !== '', 'DSH_RW_TEST_SSH_KEY is required');
  // A valid key that this sshd does not authorize: deterministic auth failure.
  const keyDir = await mkdtemp(path.join(os.tmpdir(), 'dsh-rw-unauthorized-key-'));
  const unauthorizedKey = path.join(keyDir, 'id_rsa');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  await writeFile(unauthorizedKey, privateKey.export({ type: 'pkcs1', format: 'pem' }), { mode: 0o600 });
  const cfg = hostConfig({ acceptNew: true, auth: { type: 'key', privateKeyPath: unauthorizedKey } });
  const pool = new SshPool({ getHost: () => cfg });
  const noSshPath = await mkdtemp(path.join(os.tmpdir(), 'dsh-rw-no-ssh-path-'));
  const previousAgent = process.env.SSH_AUTH_SOCK;
  delete process.env.SSH_AUTH_SOCK;
  let opened = null;
  t.after(async () => {
    if (previousAgent === undefined) delete process.env.SSH_AUTH_SOCK;
    else process.env.SSH_AUTH_SOCK = previousAgent;
    try { await opened?.handle?.terminate(); } catch { /* best effort */ }
    try { await opened?.ctx?.dispose?.(); } catch { /* best effort */ }
    await rm(noSshPath, { recursive: true, force: true });
    await rm(keyDir, { recursive: true, force: true });
    try { await pool.dispose?.(); } catch { /* best effort */ }
  });
  opened = await openTerminal({
    pool, cfg, hostId: cfg.id, remoteRoot: '/tmp', remotePath: '/tmp', noSshPath,
  });
  await assert.rejects(() => opened.handle.done, (error) => {
    assert.match(error.message, /authentication failed/);
    assert.match(error.message, /All configured authentication methods failed/);
    assert.match(error.message, /configured method: key\/SSH Agent/);
    return true;
  });
});
