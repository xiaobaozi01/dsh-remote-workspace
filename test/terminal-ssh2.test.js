// ssh2 terminal fallback: DSH executable lookup, handle contract, error text.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import os from 'node:os';
import path from 'node:path';
import { installTerminal, queueTerminalCwd, clearTerminalCwd } from '../src/compat/ui-bridge.js';
import { setSshClientLoader, SshPool } from '../src/ssh/pool.js';
import { mapRemoteToLocal } from '../src/workspace/router.js';
import {
  SSH2_TERMINAL,
  createSsh2Terminal,
  detectSshAvailability,
  formatSshTerminalError,
  isMissingExecutableError,
  sshTerminalCommand,
} from '../src/ssh/terminal.js';

process.env.DSH_SSH_REMOTE_ROOT = path.join(os.tmpdir(), 'dsh-terminal-ssh2-placeholders');

after(() => { setSshClientLoader(null); });

const SSH_COMMAND = process.platform === 'win32' ? 'ssh.exe' : 'ssh';
const HOST_KEY = Buffer.concat([
  Buffer.from([0, 0, 0, 11]),
  Buffer.from('ssh-ed25519'),
  Buffer.from('fake-host-key-material'),
]);

function notFoundError(command = 'ssh') {
  const error = new Error('subprocess-local: command ' + JSON.stringify(command) + ' was not found on PATH');
  error.name = 'SubprocessExecutableNotFoundError';
  error.code = 'SUBPROCESS_EXECUTABLE_NOT_FOUND';
  return error;
}

class FakeChannel extends EventEmitter {
  constructor() {
    super();
    this.writes = [];
    this.windows = [];
    this.ended = false;
    this.closed = false;
  }
  write(data) { this.writes.push(String(data)); return true; }
  setWindow(rows, cols, height, width) { this.windows.push([rows, cols, height, width]); }
  end() { this.ended = true; }
  close() { this.closed = true; }
}

class FakeClient extends EventEmitter {
  constructor(script) {
    super();
    this.script = script;
    this.ended = false;
    this.execCalls = [];
    this.channel = null;
  }
  connect(options) {
    this.options = options;
    setImmediate(() => {
      if (this.script.onConnect) this.script.onConnect(this, options);
      else this.emit('ready');
    });
  }
  end() { this.ended = true; }
  exec(command, options, callback) {
    this.execCalls.push({ command, options });
    const channel = new FakeChannel();
    this.channel = channel;
    setImmediate(() => {
      if (this.script.onExec) this.script.onExec(this, channel, command, options, callback);
      else callback(null, channel);
    });
  }
}

/** Install one fake ssh2 Client constructor and return every instance it creates. */
function installFakeSsh(script = {}) {
  const clients = [];
  class Client extends FakeClient {
    constructor() {
      super(script);
      clients.push(this);
    }
  }
  setSshClientLoader(() => ({ Client }));
  return clients;
}

function hostConfig(overrides = {}) {
  return {
    id: 'host-1',
    name: 'prod',
    host: '10.0.0.1',
    port: 22,
    user: 'root',
    auth: { type: 'password', password: 'secret-value' },
    knownHostsPath: path.join(os.tmpdir(), 'dsh-terminal-ssh2-known-hosts'),
    acceptNew: true,
    connectTimeoutMs: 5_000,
    ...overrides,
  };
}

async function waitFor(predicate, label = 'condition', timeoutMs = 3_000) {
  const started = Date.now();
  for (;;) {
    const value = predicate();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for ' + label);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

function collect(handle) {
  const state = { chunks: [], text: () => state.chunks.map((chunk) => Buffer.from(chunk).toString('utf8')).join('') };
  handle.output.on('data', (chunk) => state.chunks.push(chunk));
  return state;
}

function fakeMissingSsh() {
  return {
    async resolveExecutable() { throw notFoundError(); },
    async spawnTerminal() { throw new Error('the OpenSSH path must not be used when ssh is missing'); },
  };
}

test('sshTerminalCommand quotes the directory and only chooses a shell after a successful cd', () => {
  assert.equal(
    sshTerminalCommand("/srv/it's here"),
    "cd -- '/srv/it'\\''s here' || exit 1; if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi",
  );
  const command = sshTerminalCommand('/srv/missing');
  assert.ok(command.indexOf('|| exit 1') < command.indexOf('command -v bash'));
  assert.ok(command.indexOf('command -v bash') < command.indexOf('exec bash -l'));
  assert.ok(command.indexOf('exec bash -l') < command.indexOf('exec sh -l'));
  assert.equal(command.includes('&& exec bash'), false);
  assert.equal(command.includes('exec bash -l || exec sh -l'), false);
});

test('detectSshAvailability looks up ssh in the terminal environment', async () => {
  const calls = [];
  const env = { PATH: '/terminal/bin' };
  const subprocess = {
    async resolveExecutable(command, lookupEnv) {
      calls.push({ command, lookupEnv });
      throw notFoundError();
    },
  };
  const result = await detectSshAvailability(subprocess, env);
  assert.equal(result.available, false);
  assert.deepEqual(calls, [{ command: SSH_COMMAND, lookupEnv: env }]);
});

test('detectSshAvailability only reports missing for a completed lookup miss', async () => {
  assert.deepEqual(await detectSshAvailability(undefined), {
    available: true, path: SSH_COMMAND, reason: 'lookup-unavailable',
  });
  assert.deepEqual(
    await detectSshAvailability({ async resolveExecutable() { return '/usr/bin/ssh'; } }),
    { available: true, path: '/usr/bin/ssh' },
  );
  assert.equal((await detectSshAvailability({ async resolveExecutable() { throw notFoundError(); } })).available, false);
  const enoent = Object.assign(new Error('spawn ssh ENOENT'), { code: 'ENOENT' });
  assert.equal((await detectSshAvailability({ async resolveExecutable() { throw enoent; } })).available, false);
  // A lookup that fails for another reason keeps the OpenSSH path.
  const inconclusive = await detectSshAvailability({ async resolveExecutable() { throw new Error('provider exploded'); } });
  assert.equal(inconclusive.available, true);
  assert.equal(inconclusive.path, SSH_COMMAND);
  assert.equal(inconclusive.reason, 'lookup-failed');
  assert.match(String(inconclusive.error?.message), /provider exploded/);
});

test('detectSshAvailability propagates caller cancellation instead of falling back', async () => {
  const controller = new AbortController();
  controller.abort(new Error('cancelled'));
  await assert.rejects(
    () => detectSshAvailability({ async resolveExecutable() { throw new Error('should not run'); } }, undefined, controller.signal),
    /cancelled/,
  );
});

test('isMissingExecutableError recognizes the DSH lookup contract', () => {
  assert.equal(isMissingExecutableError(notFoundError()), true);
  assert.equal(isMissingExecutableError(Object.assign(new Error('x'), { code: 'ENOENT' })), true);
  assert.equal(isMissingExecutableError(new Error('some other failure')), false);
  assert.equal(isMissingExecutableError(null), false);
});

test('formatSshTerminalError names the host, fingerprint and failure kind', () => {
  const unknown = Object.assign(new Error('unknown host key for 10.0.0.1:22 (/home/u/.ssh/known_hosts)'), {
    stage: 'host-key-unknown',
    fingerprint: 'SHA256:abc123',
  });
  const hostKeyText = formatSshTerminalError(unknown, hostConfig());
  assert.match(hostKeyText, /host key is not trusted/);
  assert.match(hostKeyText, /SHA256:abc123/);
  assert.match(hostKeyText, /known_hosts/);

  const mismatch = Object.assign(new Error('host key mismatch for 10.0.0.1:22'), { stage: 'verify-host-key' });
  assert.match(formatSshTerminalError(mismatch, hostConfig()), /host key verification failed/);

  const auth = new Error('All configured authentication methods failed');
  const authText = formatSshTerminalError(auth, hostConfig());
  assert.match(authText, /authentication failed/);
  assert.match(authText, /password/);
  assert.equal(authText.includes('secret-value'), false);

  const network = new Error('connect ECONNREFUSED 10.0.0.1:22');
  assert.match(formatSshTerminalError(network, hostConfig()), /connection to root@10\.0\.0\.1:22 failed: connect ECONNREFUSED/);

  const channel = new Error('Channel open failure');
  assert.match(formatSshTerminalError({ kind: 'channel', error: channel }, hostConfig()), /could not start the remote shell/);
});

test('installTerminal passes the resolved executable path as one argv entry', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const executable = process.platform === 'win32' ? 'C:\\Program Files\\OpenSSH\\ssh.exe' : '/opt/Local Tools/ssh';
  const resolved = [];
  const calls = [];
  const subprocess = {
    async resolveExecutable(command) { resolved.push(command); return executable; },
    async spawnTerminal(spec) { calls.push(spec); return { done: Promise.resolve({ exitCode: 0 }) }; },
  };
  installTerminal(subprocess, {
    getHost: () => hostConfig({ auth: { type: 'key', privateKeyPath: '/tmp/unused-key' } }),
  });
  const handle = await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24, env: { KEEP: '1' } });
  assert.deepEqual(resolved, [SSH_COMMAND]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].argv.slice(0, 2), [executable, '-tt']);
  assert.equal(calls[0].env.KEEP, '1');
  assert.equal(handle[SSH2_TERMINAL], undefined);
});

test('installTerminal keeps the local ssh path when the lookup itself is inconclusive', async () => {
  const root = mapRemoteToLocal('host-1', '/srv/app');
  let spawned = 0;
  const subprocess = {
    async resolveExecutable() { throw new Error('lookup backend is down'); },
    async spawnTerminal() { spawned += 1; return { done: Promise.resolve({ exitCode: 0 }) }; },
  };
  installTerminal(subprocess, {
    getHost: () => hostConfig({ auth: { type: 'key', privateKeyPath: '/tmp/unused-key' } }),
  });
  await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24 });
  assert.equal(spawned, 1);
});

test('a ProxyJump host uses the ssh2 terminal even when local ssh is available', async () => {
  const clients = installFakeSsh();
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const lookups = [];
  const openSsh = [];
  const sockCalls = [];
  const subprocess = {
    async resolveExecutable(command) { lookups.push(command); return '/usr/bin/ssh'; },
    async spawnTerminal(spec) { openSsh.push(spec); return { done: Promise.resolve({ exitCode: 0 }) }; },
  };
  const target = hostConfig({ proxyJump: 'jump-1' });
  const jump = hostConfig({ id: 'jump-1', host: '10.0.0.2', auth: { type: 'key', privateKeyPath: '/tmp/jump-key' } });
  installTerminal(subprocess, {
    getHost: (id) => (id === 'jump-1' ? jump : target),
    sockFor: async (cfg) => { sockCalls.push(cfg); return undefined; },
  });
  const handle = await subprocess.spawnTerminal({ cwd: root, cols: 80, rows: 24 });
  assert.equal(handle[SSH2_TERMINAL], true);
  assert.equal(lookups.length, 0);
  assert.equal(openSsh.length, 0);
  await waitFor(() => sockCalls.length === 1, 'pool jump transport lookup');
  assert.equal(sockCalls[0].proxyJump, 'jump-1');
  const client = await waitFor(() => clients.at(-1) || null, 'ssh2 client');
  await waitFor(() => client.channel, 'PTY channel');
  await handle.terminate();
});

test('local terminals delegate untouched and never consult the executable lookup', async () => {
  const clients = installFakeSsh();
  let lookups = 0;
  const calls = [];
  const subprocess = {
    async resolveExecutable() { lookups += 1; throw notFoundError(); },
    async spawnTerminal(spec) { calls.push(spec); return { done: Promise.resolve({ exitCode: 0 }) }; },
  };
  installTerminal(subprocess, { getHost: () => hostConfig() });
  await subprocess.spawnTerminal({ cwd: path.join(os.tmpdir(), 'dsh-local-project'), cols: 80, rows: 24 });
  assert.equal(calls.length, 1);
  assert.equal(lookups, 0);
  assert.equal(clients.length, 0);
});

test('an OpenSSH failure is reported, not silently retried over ssh2', async () => {
  const clients = installFakeSsh();
  const subprocess = {
    async resolveExecutable() { return '/usr/bin/ssh'; },
    async spawnTerminal() { throw new Error('Permission denied (publickey)'); },
  };
  installTerminal(subprocess, {
    getHost: () => hostConfig({ auth: { type: 'key', privateKeyPath: '/tmp/unused-key' } }),
  });
  await assert.rejects(
    () => subprocess.spawnTerminal({ cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24 }),
    /Permission denied \(publickey\)/,
  );
  assert.equal(clients.length, 0);
});

test('installTerminal looks up ssh in the terminal env, not the host process env', async () => {
  const clients = installFakeSsh();
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const lookupEnvs = [];
  const openSsh = [];
  const subprocess = {
    async resolveExecutable(command, env) {
      lookupEnvs.push({ command, env });
      if (env && env.PATH === '/terminal-without-ssh') throw notFoundError();
      return '/usr/bin/ssh';
    },
    async spawnTerminal(spec) {
      openSsh.push(spec);
      return { done: Promise.resolve({ exitCode: 0 }) };
    },
  };
  installTerminal(subprocess, { getHost: () => hostConfig(), sockFor: async () => undefined });

  const fallback = await subprocess.spawnTerminal({
    cwd: root, cols: 80, rows: 24, env: { PATH: '/terminal-without-ssh' },
  });
  assert.equal(fallback[SSH2_TERMINAL], true);
  assert.equal(openSsh.length, 0);
  assert.deepEqual(lookupEnvs[0], { command: SSH_COMMAND, env: { PATH: '/terminal-without-ssh' } });
  await waitFor(() => clients.length === 1, 'ssh2 client');

  const local = await subprocess.spawnTerminal({
    cwd: root, cols: 80, rows: 24, env: { PATH: '/terminal-with-ssh' },
  });
  assert.equal(local[SSH2_TERMINAL], undefined);
  assert.equal(openSsh.length, 1);
  assert.equal(openSsh[0].env.PATH, '/terminal-with-ssh');
  assert.deepEqual(lookupEnvs[1], { command: SSH_COMMAND, env: { PATH: '/terminal-with-ssh' } });
  await fallback.terminate();
});

test('installTerminal uses ssh2 when ssh is missing and reuses host auth and the queued subdirectory', async () => {
  const clients = installFakeSsh();
  const root = mapRemoteToLocal('host-1', '/srv/app');
  const pool = { getHost: () => hostConfig(), sockFor: async () => undefined };
  clearTerminalCwd();
  queueTerminalCwd({ sessionId: 's1', agentId: 'a1', hostId: 'host-1', remoteRoot: '/srv/app', remotePath: '/srv/app/src' });
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, pool);
  const handle = await subprocess.spawnTerminal({
    cwd: root, cols: 100, rows: 28, terminalType: 'xterm-256color', env: { DSH_SESSION_ID: 'a1' },
  });
  assert.equal(handle[SSH2_TERMINAL], true);
  const client = await waitFor(() => clients.at(-1) || null, 'ssh2 client');
  await waitFor(() => client.options, 'ssh2 connect options');
  await waitFor(() => client.channel, 'PTY channel');
  assert.equal(client.options.username, 'root');
  assert.equal(client.options.port, 22);
  assert.equal(client.options.password, 'secret-value');
  assert.equal(client.execCalls.length, 1);
  assert.equal(client.execCalls[0].command, sshTerminalCommand('/srv/app/src'));
  assert.deepEqual(client.execCalls[0].options.pty, {
    term: 'xterm-256color', cols: 100, rows: 28, width: 0, height: 0,
  });
  await handle.terminate();
});

test('the ssh2 handle forwards input, Ctrl+C, resize and output', async () => {
  const clients = installFakeSsh();
  const pool = { getHost: () => hostConfig(), sockFor: async () => undefined };
  clearTerminalCwd();
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, pool);
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24, terminalType: 'xterm-256color',
  });
  const output = collect(handle);
  const client = await waitFor(() => clients.at(-1) || null, 'ssh2 client');
  const channel = await waitFor(() => client.channel, 'PTY channel');
  channel.emit('data', Buffer.from('prompt$ '));
  await waitFor(() => output.text().includes('prompt$ '), 'terminal output');
  await handle.write('pwd\n');
  await handle.write('\u0003');
  assert.deepEqual(channel.writes, ['pwd\n', '\u0003']);
  await handle.resize(120, 40);
  assert.deepEqual(channel.windows.at(-1), [40, 120, 0, 0]);
  await handle.signalForeground('SIGINT');
  assert.equal(channel.writes.at(-1), '\u0003');
  assert.equal((await handle.inspectActivity()).state, 'unknown');
  assert.equal(await handle.inspectForeground(), undefined);
  await handle.terminate();
});

test('a remote exit resolves done with its exit code and closes the connection', async () => {
  const clients = installFakeSsh();
  const pool = { getHost: () => hostConfig(), sockFor: async () => undefined };
  clearTerminalCwd();
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, pool);
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24,
  });
  collect(handle);
  const client = await waitFor(() => clients.at(-1) || null, 'ssh2 client');
  const channel = await waitFor(() => client.channel, 'PTY channel');
  channel.emit('close', 7, null);
  assert.deepEqual(await handle.done, { exitCode: 7, signal: null });
  await waitFor(() => client.ended, 'connection end');
  assert.equal(handle.output.writableEnded, true);
});

test('closing the terminal tab terminates the channel and the ssh2 connection once', async () => {
  const clients = installFakeSsh();
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, { getHost: () => hostConfig(), sockFor: async () => undefined });
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24,
  });
  collect(handle);
  const client = await waitFor(() => clients.at(-1) || null, 'ssh2 client');
  const channel = await waitFor(() => client.channel, 'PTY channel');
  const first = handle.terminate();
  const second = handle.terminate();
  assert.equal(first, second);
  await first;
  assert.deepEqual(await handle.done, { exitCode: null, signal: null });
  assert.equal(channel.ended, true);
  assert.equal(channel.closed, true);
  await waitFor(() => client.ended, 'connection end');
  await assert.rejects(() => handle.write('late'), /not running/);
});

test('authentication failures reject done with the concrete reason and no secret', async () => {
  installFakeSsh({
    onConnect(client) {
      const error = new Error('All configured authentication methods failed');
      error.level = 'client-authentication';
      client.emit('error', error);
    },
  });
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, { getHost: () => hostConfig(), sockFor: async () => undefined });
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24,
  });
  collect(handle);
  await assert.rejects(() => handle.done, (error) => {
    assert.match(error.message, /authentication failed/);
    assert.match(error.message, /All configured authentication methods failed/);
    assert.match(error.message, /configured method: password/);
    assert.equal(error.message.includes('secret-value'), false);
    return true;
  });
  assert.equal(handle.output.writableEnded, true);
});

test('unknown host keys reject done with the fingerprint and known_hosts path', async () => {
  installFakeSsh({
    onConnect(client, options) {
      options.hostVerifier(HOST_KEY, (accepted) => {
        if (accepted) {
          client.emit('ready');
          return;
        }
        const error = new Error('Host denied (verification failed)');
        error.level = 'handshake';
        client.emit('error', error);
      });
    },
  });
  const host = hostConfig({
    acceptNew: false,
    knownHostsPath: path.join(os.tmpdir(), 'dsh-terminal-ssh2-empty-known-hosts'),
  });
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, { getHost: () => host, sockFor: async () => undefined });
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24,
  });
  collect(handle);
  await assert.rejects(() => handle.done, (error) => {
    assert.match(error.message, /host key is not trusted/);
    assert.match(error.message, /SHA256:/);
    assert.match(error.message, /dsh-terminal-ssh2-empty-known-hosts/);
    return true;
  });
});

test('network failures reject done with the underlying errno reason', async () => {
  installFakeSsh({
    onConnect(client) {
      client.emit('error', Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:22'), { code: 'ECONNREFUSED' }));
    },
  });
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, { getHost: () => hostConfig(), sockFor: async () => undefined });
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24,
  });
  collect(handle);
  await assert.rejects(() => handle.done, /connection to root@10\.0\.0\.1:22 failed: connect ECONNREFUSED/);
});

test('a connection dropped after the shell opened rejects done and ends the output', async () => {
  const clients = installFakeSsh();
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, { getHost: () => hostConfig(), sockFor: async () => undefined });
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24,
  });
  collect(handle);
  const client = await waitFor(() => clients.at(-1) || null, 'ssh2 client');
  await waitFor(() => client.channel, 'PTY channel');
  client.emit('close');
  await assert.rejects(() => handle.done, /connection to root@10\.0\.0\.1:22 was lost: SSH connection closed unexpectedly/);
  assert.equal(handle.output.writableEnded, true);
});

test('SshPool.sockFor exposes ProxyCommand/ProxyJump transports and keeps direct hosts direct', async () => {
  const pool = new SshPool({ getHost: () => undefined });
  assert.equal(await pool.sockFor({ id: 'direct', host: 'h', port: 22, user: 'u' }), undefined);
  const proxied = await pool.sockFor({ id: 'proxied', host: 'h', port: 22, user: 'u', proxyCommand: 'nc %h %p' });
  assert.equal(typeof proxied, 'function');
});

test('terminating while the connection is still being established does not hang', async () => {
  const clients = installFakeSsh({ onConnect() { /* never ready */ } });
  const subprocess = fakeMissingSsh();
  installTerminal(subprocess, { getHost: () => hostConfig(), sockFor: async () => undefined });
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('host-1', '/srv/app'), cols: 80, rows: 24,
  });
  collect(handle);
  const client = await waitFor(() => clients.at(-1) || null, 'ssh2 client');
  await handle.terminate();
  assert.deepEqual(await handle.done, { exitCode: null, signal: null });
  await waitFor(() => client.ended, 'connection end');
});

test('createSsh2Terminal refuses to run without a host', () => {
  assert.throws(() => createSsh2Terminal({ remoteCwd: '/srv/app' }), /host is not configured/);
});
