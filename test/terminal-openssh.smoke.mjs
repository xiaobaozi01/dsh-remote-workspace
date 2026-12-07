import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { text } from 'node:stream/consumers';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import ssh2 from 'ssh2';
import { installTerminal } from '../src/compat/ui-bridge.js';
import { sshTerminalCommand } from '../src/ssh/terminal.js';
import { mapRemoteToLocal } from '../src/workspace/router.js';

async function localRuntime() {
  const require = createRequire(path.join(process.env.DSH_SMOKE_DEPS, 'package.json'));
  const { Context } = await import(pathToFileURL(require.resolve('@deepseek-ai/cordis')).href);
  const { LocalSubprocessRuntime } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-subprocess-local')).href);
  return new LocalSubprocessRuntime(new Context());
}

test('the DSH PTY launches the OpenSSH executable resolved by the terminal bridge', { timeout: 20_000 }, async (t) => {
  const runtime = await localRuntime();
  const command = process.platform === 'win32' ? 'ssh.exe' : 'ssh';
  const sshPath = await runtime.resolveExecutable(command);
  assert.ok(path.isAbsolute(sshPath));

  const subprocess = {
    resolveExecutable: runtime.resolveExecutable.bind(runtime),
    spawnTerminal(spec) {
      assert.deepEqual(spec.argv.slice(0, 2), [sshPath, '-tt']);
      // Check process startup through the real PTY without contacting an SSH server.
      return runtime.spawnTerminal({ ...spec, argv: [spec.argv[0], '-V'] });
    },
  };
  const host = { id: 'pty-smoke', host: 'example.invalid', port: 22, user: 'test', auth: { type: 'agent' } };
  installTerminal(subprocess, { getHost: (id) => id === host.id ? host : undefined });

  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal(host.id, '/tmp'),
    terminalType: 'xterm-256color',
    cols: 120,
    rows: 24,
    signal: t.signal,
  });
  t.after(() => handle.terminate());
  const [output, result] = await Promise.all([text(handle.output), handle.done]);
  assert.equal(result.exitCode, 0, output);
  assert.match(output, process.platform === 'win32' ? /OpenSSH_for_Windows/ : /OpenSSH/);
  t.diagnostic(`${sshPath}: ${output.trim()}`);
});

test('OpenSSH in the DSH PTY uses the stored password and cleans up after success or denial', { timeout: 30_000 }, async (t) => {
  const runtime = await localRuntime();
  const root = mkdtempSync(path.join(os.tmpdir(), 'dsh ssh login test '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } });
  const publicKey = ssh2.utils.parseKey(privateKey).getPublicSSH().toString('base64');
  const password = 'páss %!& "word" 终端 ';
  const user = 'askpass-test';
  const remoteCwd = '/srv/askpass-test';
  const attempts = [];
  const execs = [];
  const clients = new Set();
  const server = new ssh2.Server({ hostKeys: [privateKey] }, (client) => {
    clients.add(client);
    client.on('close', () => clients.delete(client));
    client.on('error', () => {});
    client.on('authentication', (ctx) => {
      if (ctx.method !== 'password') return ctx.reject(['password']);
      const accepted = ctx.username === user && ctx.password === password;
      attempts.push(accepted);
      if (accepted) ctx.accept();
      else ctx.reject(['password']);
    });
    client.on('session', (accept) => {
      const session = accept();
      session.on('pty', (acceptPty) => acceptPty());
      session.on('exec', (acceptExec, reject, info) => {
        execs.push(info.command);
        const channel = acceptExec();
        channel.write(`PWD ${remoteCwd}\r\n`);
        channel.exit(0);
        channel.end();
      });
    });
  });
  t.after(() => {
    for (const client of clients) client.end();
    server.close();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  const knownHosts = path.join(root, 'known_hosts');
  writeFileSync(knownHosts, `[127.0.0.1]:${port} ssh-rsa ${publicKey}\n`);
  const config = path.join(root, 'client.conf');
  writeFileSync(config, [
    `UserKnownHostsFile "${knownHosts.split(path.sep).join('/')}"`,
    'GlobalKnownHostsFile none',
    'StrictHostKeyChecking yes',
    'PreferredAuthentications password',
    'ConnectTimeout 5',
    '',
  ].join('\n'));

  const host = { id: 'login-smoke', host: '127.0.0.1', port, user, auth: { type: 'password', password } };
  let secretFile;
  const subprocess = {
    resolveExecutable: runtime.resolveExecutable.bind(runtime),
    spawnTerminal(spec) {
      secretFile = spec.env.DSH_RW_ASKPASS_FILE;
      assert.ok(existsSync(secretFile));
      assert.equal(spec.argv.some((arg) => arg.includes(host.auth.password)), false);
      assert.equal(Object.values(spec.env).some((value) => value.includes(host.auth.password)), false);
      const argv = [...spec.argv];
      argv.splice(argv.indexOf('-tt') + 1, 0, '-F', config);
      return runtime.spawnTerminal({ ...spec, argv });
    },
  };
  installTerminal(subprocess, { getHost: (id) => id === host.id ? host : undefined });

  const login = async (storedPassword) => {
    host.auth.password = storedPassword;
    const handle = await subprocess.spawnTerminal({
      cwd: mapRemoteToLocal(host.id, remoteCwd), terminalType: 'xterm-256color', cols: 120, rows: 24, signal: t.signal,
    });
    t.after(() => handle.terminate());
    const [output, { exitCode }] = await Promise.all([text(handle.output), handle.done]);
    assert.equal(existsSync(path.dirname(secretFile)), false);
    assert.equal(output.includes(storedPassword), false);
    return { exitCode, output };
  };

  const success = await login(password);
  assert.equal(success.exitCode, 0, success.output);
  assert.match(success.output, /PWD \/srv\/askpass-test/);
  assert.deepEqual(execs, [sshTerminalCommand(remoteCwd)]);
  const denied = await login('incorrect password');
  assert.equal(denied.exitCode, 255, denied.output);
  assert.match(denied.output, /Permission denied/);
  assert.deepEqual(attempts, [true, false]);
  assert.equal(execs.length, 1);
});
