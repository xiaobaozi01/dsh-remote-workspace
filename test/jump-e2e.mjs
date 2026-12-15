// Real-protocol e2e check for ProxyJump connections (not part of `npm test`).
//
// Starts three in-process SSH servers (outer jump -> inner jump -> target), each
// requiring its own user key and resolving only the next hop's name. The plugin
// host configs point at names that do not resolve on this machine, so the only
// way to reach the target is through the chain the plugin builds. Exercises:
//   - SshPool.testConnection / acquire through a 2-hop chain with per-hop keys
//   - ProxyJump winning over ProxyCommand
//   - the interactive terminal over ssh2 through the chain
//   - SshRemoteService.saveHost invalidating the jump host and its dependents
//
// Run: node test/jump-e2e.mjs
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ssh2 from 'ssh2';
import { Context } from '@deepseek-ai/cordis';
import { SshPool } from '../src/ssh/pool.js';
import { installTerminal } from '../src/compat/ui-bridge.js';
import { SSH2_TERMINAL } from '../src/ssh/terminal.js';
import { mapRemoteToLocal } from '../src/workspace/router.js';
import { SshRemoteService } from '../src/remote/service.js';

function rsaKeyPair() {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return { privateKey, publicKey: ssh2.utils.parseKey(privateKey) };
}

async function waitFor(predicate, label, timeoutMs = 15_000) {
  const started = Date.now();
  for (;;) {
    const value = predicate();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error('timed out waiting for ' + label);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/**
 * One SSH server. It accepts exactly one user public key and can forward
 * direct-tcpip channels to the next hop's real listening port.
 */
async function startServer({ label, hostKey, allowUser, nextPortFor, behavior }) {
  const tcpip = [];
  const execs = [];
  const clients = new Set();
  const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
    clients.add(client);
    client.on('error', () => {});
    client.on('close', () => clients.delete(client));
    client.on('authentication', (ctx) => {
      if (ctx.method !== 'publickey') return ctx.reject(['publickey']);
      if (ctx.key.algo !== allowUser.type
        || !ctx.key.data.equals(allowUser.getPublicSSH())
        || (ctx.signature && allowUser.verify(ctx.blob, ctx.signature, ctx.hashAlgo) !== true)) {
        return ctx.reject(['publickey']);
      }
      ctx.accept();
    });
    client.on('tcpip', (accept, reject, info) => {
      const stream = accept();
      tcpip.push({ destIP: info.destIP, destPort: info.destPort });
      const nextPort = typeof nextPortFor === 'function' ? nextPortFor(info) : nextPortFor;
      const socket = net.connect(nextPort, '127.0.0.1');
      socket.on('connect', () => { stream.pipe(socket); socket.pipe(stream); });
      socket.on('error', () => { try { stream.close(); } catch { /* gone */ } });
      stream.on('error', () => socket.destroy());
    });
    client.on('session', (acceptSession) => {
      const session = acceptSession();
      session.on('pty', (accept) => accept());
      session.on('sftp', (accept, reject) => {
        try { if (typeof reject === 'function') reject(); } catch { /* gone */ }
      });
      session.on('exec', (acceptExec, reject, info) => {
        execs.push(info.command);
        const stream = acceptExec();
        if (behavior === 'target' && /exec (bash|sh)/.test(info.command)) {
          // Interactive terminal: announce readiness, echo input, exit on "exit".
          stream.write('JUMP_TERMINAL_READY\r\n');
          stream.on('data', (data) => {
            const text = String(data);
            if (text.includes('exit')) {
              stream.write('BYE\r\n');
              stream.exit(0);
              stream.end();
            } else {
              stream.write('ECHO:' + text);
            }
          });
        } else {
          stream.write('REMOTE_EXEC:' + info.command + '\n');
          stream.exit(0);
          stream.end();
        }
      });
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    label,
    server,
    port: server.address().port,
    tcpip,
    execs,
    close() {
      for (const client of clients) { try { client.end(); } catch { /* gone */ } }
      server.close();
    },
  };
}

function writeKey(dir, name, privateKey) {
  const file = path.join(dir, name);
  writeFileSync(file, privateKey, { mode: 0o600 });
  return file;
}

function knownHostLine(host, port, hostPublicKey) {
  const names = port === 22 ? [host] : ['[' + host + ']:' + port];
  return names[0] + ' ssh-rsa ' + hostPublicKey.getPublicSSH().toString('base64');
}

const dir = mkdtempSync(path.join(os.tmpdir(), 'dsh-jump-e2e-'));
const cleanup = [];
try {
  const outerHost = rsaKeyPair();
  const innerHost = rsaKeyPair();
  const targetHost = rsaKeyPair();
  const outerUser = rsaKeyPair();
  const innerUser = rsaKeyPair();
  const targetUser = rsaKeyPair();
  const outerKeyPath = writeKey(dir, 'outer_user', outerUser.privateKey);
  const innerKeyPath = writeKey(dir, 'inner_user', innerUser.privateKey);
  const targetKeyPath = writeKey(dir, 'target_user', targetUser.privateKey);

  let targetServer;
  let innerServer;
  let outerServer;
  targetServer = await startServer({
    label: 'target', hostKey: targetHost.privateKey, allowUser: targetUser.publicKey,
    nextPortFor: () => 0, behavior: 'target',
  });
  cleanup.push(() => targetServer.close());
  innerServer = await startServer({
    label: 'inner', hostKey: innerHost.privateKey, allowUser: innerUser.publicKey,
    nextPortFor: (info) => {
      assert.equal(info.destIP, 'target.internal', 'inner jump must forward to the target name');
      return targetServer.port;
    },
    behavior: 'jump',
  });
  cleanup.push(() => innerServer.close());
  outerServer = await startServer({
    label: 'outer', hostKey: outerHost.privateKey, allowUser: outerUser.publicKey,
    nextPortFor: (info) => {
      if (info.destIP === 'inner.internal') return innerServer.port;
      if (info.destIP === 'target.internal') return targetServer.port;
      throw new Error('outer jump asked to reach unexpected host ' + info.destIP);
    },
    behavior: 'jump',
  });
  cleanup.push(() => outerServer.close());

  const knownHosts = path.join(dir, 'known_hosts');
  writeFileSync(knownHosts, [
    knownHostLine('127.0.0.1', outerServer.port, outerHost.publicKey),
    knownHostLine('inner.internal', 22, innerHost.publicKey),
    knownHostLine('target.internal', 22, targetHost.publicKey),
    '',
  ].join('\n'));

  const base = { port: 22, user: 'dev', knownHostsPath: knownHosts, connectTimeoutMs: 5_000 };
  const hosts = {
    outer: {
      ...base, id: 'outer', name: 'outer', host: '127.0.0.1', port: outerServer.port,
      auth: { type: 'key', privateKeyPath: outerKeyPath },
    },
    inner: {
      ...base, id: 'inner', name: 'inner', host: 'inner.internal',
      auth: { type: 'key', privateKeyPath: innerKeyPath }, proxyJump: 'outer',
    },
    target: {
      ...base, id: 'target', name: 'target', host: 'target.internal',
      auth: { type: 'key', privateKeyPath: targetKeyPath }, proxyJump: 'inner',
    },
  };
  const pool = new SshPool({ getHost: (id) => hosts[id], maxConnections: 8 });
  cleanup.push(() => pool.dispose());

  console.log('1) testConnection over a two-jump chain ...');
  const tested = await pool.testConnection(hosts.target);
  assert.equal(tested.ok, true, tested.error || 'testConnection failed');
  assert.equal(outerServer.tcpip.some((info) => info.destIP === 'inner.internal' && info.destPort === 22), true);
  assert.equal(innerServer.tcpip.some((info) => info.destIP === 'target.internal' && info.destPort === 22), true);
  assert.equal(targetServer.execs.some((command) => command === 'echo ok'), true);
  console.log('   OK; outer forwarded', JSON.stringify(outerServer.tcpip), ', inner forwarded', JSON.stringify(innerServer.tcpip));

  console.log('2) pooled exec through the chain ...');
  const conn = await pool.acquire({ ...hosts.target, id: 'exec-target' });
  const execResult = await conn.exec('echo via-chain');
  assert.match(execResult.stdout, /REMOTE_EXEC:echo via-chain/);
  assert.equal(execResult.code, 0);
  pool.release(conn);
  await pool.invalidate('exec-target');
  console.log('   OK; output:', JSON.stringify(execResult.stdout.trim()));

  console.log('3) ProxyJump wins over a failing ProxyCommand ...');
  const pcConn = await pool.acquire({
    ...hosts.target, id: 'pc-target',
    proxyCommand: 'node -e "process.exit(1)"',
  });
  const pcResult = await pcConn.exec('echo proxy-command-loses');
  assert.match(pcResult.stdout, /REMOTE_EXEC:echo proxy-command-loses/);
  pool.release(pcConn);
  await pool.invalidate('pc-target');
  console.log('   OK');

  console.log('4) interactive terminal through the chain ...');
  assert.equal(await pool.sockFor(hosts.target).then((sock) => typeof sock), 'function');
  const subprocess = {
    async resolveExecutable() { throw new Error('resolveExecutable must not be called for a jump host'); },
    async spawnTerminal() { throw new Error('the OpenSSH terminal must not be used for a jump host'); },
  };
  installTerminal(subprocess, pool);
  const handle = await subprocess.spawnTerminal({
    cwd: mapRemoteToLocal('target', '/tmp'),
    cols: 80, rows: 24, terminalType: 'xterm-256color', env: { TERM: 'xterm-256color' },
  });
  assert.equal(handle[SSH2_TERMINAL], true, 'jump host terminal must be the ssh2 transport');
  const output = [];
  handle.output.on('data', (chunk) => output.push(String(chunk)));
  await waitFor(() => output.join('').includes('JUMP_TERMINAL_READY'), 'terminal prompt');
  await handle.write('echo terminal-through-jump\n');
  await waitFor(() => output.join('').includes('ECHO:echo terminal-through-jump'), 'terminal echo');
  await handle.write('exit\n');
  const done = await handle.done;
  assert.equal(done.exitCode, 0, output.join(''));
  assert.match(output.join(''), /JUMP_TERMINAL_READY/);
  console.log('   OK; terminal output:', JSON.stringify(output.join('').slice(0, 120)));

  console.log('5) saveHost invalidation of jump host and dependents ...');
  const records = new Map(Object.entries({
    jump: {
      id: 'jump', name: 'jump', host: '127.0.0.1', port: outerServer.port, user: 'dev',
      auth: { type: 'key', privateKeyPath: outerKeyPath }, knownHostsPath: knownHosts, connectTimeoutMs: 5_000,
    },
    'via-jump': {
      id: 'via-jump', name: 'via-jump', host: 'target.internal', port: 22, user: 'dev',
      auth: { type: 'key', privateKeyPath: targetKeyPath }, knownHostsPath: knownHosts,
      connectTimeoutMs: 5_000, proxyJump: 'jump',
    },
  }));
  const table = {
    get: (id) => records.get(id),
    entries: () => records.entries(),
    async put(id, value) { records.set(id, { ...value, id }); },
    async delete(id) { records.delete(id); },
  };
  const pool2 = new SshPool({ getHost: (id) => records.get(id), maxConnections: 8 });
  cleanup.push(() => pool2.dispose());
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, pool2);
  svc.setHostsTable(table);
  svc.setStoredResolver((id) => records.get(id));
  const first = await pool2.acquire({ ...records.get('via-jump'), id: 'via-jump' });
  pool2.release(first);
  await svc.saveHost('jump', { ...records.get('jump'), name: 'jump-renamed' }, 0);
  const afterRename = await pool2.acquire({ ...records.get('via-jump'), id: 'via-jump' });
  assert.equal(afterRename, first, 'a rename must not tear down the pooled connection');
  pool2.release(afterRename);
  await svc.saveHost('jump', { ...records.get('jump'), port: 1 }, 0);
  await assert.rejects(
    () => pool2.acquire({ ...records.get('via-jump'), id: 'via-jump' }),
    /ECONNREFUSED|connect|proxy-jump/i,
    'changing the jump host must invalidate the dependent target connection',
  );
  await svc.saveHost('jump', { ...records.get('jump'), port: outerServer.port }, 0);
  const restored = await pool2.acquire({ ...records.get('via-jump'), id: 'via-jump' });
  assert.notEqual(restored, first);
  pool2.release(restored);
  await ctx.dispose?.();
  console.log('   OK; rename kept the connection, port change forced a reconnect with the new config');

  console.log('\nALL REAL JUMP-HOST CHECKS PASSED');
} finally {
  for (const fn of cleanup.reverse()) {
    try { fn(); } catch { /* best effort */ }
  }
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
}
