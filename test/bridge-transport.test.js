import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import {
  SshPool,
  SshConn,
  SshError,
  wrapBridgeSock,
  HOST_KEY_UNKNOWN_STAGE,
} from '../src/ssh/pool.js';

/** A fake exec channel: an EventEmitter with the two things a bridge channel needs. */
function makeChannel(name = 'ch') {
  const channel = new EventEmitter();
  channel.name = name;
  channel.stderr = new EventEmitter();
  channel.destroyed = 0;
  channel.destroy = () => { channel.destroyed += 1; };
  return channel;
}

/** A fake jump connection that answers the probe and opens one exec channel. */
function fakeJumpHost(probe = 'PY3') {
  const calls = [];
  const channel = makeChannel('bridge-channel');
  const jump = {
    id: 'jump',
    isJump: false,
    calls,
    connect: async () => { calls.push('connect'); },
    exec: async () => { calls.push('probe'); return { stdout: probe, stderr: '', code: 0 }; },
    client: {
      exec: (cmd, cb) => { calls.push('exec:' + cmd); cb(null, channel); },
    },
  };
  return { jump, channel, calls };
}

function poolWith(hosts, jump) {
  const pool = new SshPool({ getHost: (id) => hosts[id] });
  pool._acquire = async (cfg) => { pool.acquired = cfg; return jump; };
  return pool;
}

// ---------------------------------------------------------------------------
// P0 #1 — wrapBridgeSock: a bridge channel is a remote process
// ---------------------------------------------------------------------------

test('wrapBridgeSock destroys the previous channel on reconnect and teardown is idempotent', async () => {
  const destroyed = [];
  let n = 0;
  const sock = async () => {
    n += 1;
    const name = 'ch' + n;
    return { name, destroy() { destroyed.push(name); } };
  };
  const { sock: wrapped, teardown } = wrapBridgeSock(sock, { jumpExec: 'jump' });

  const first = await wrapped();
  assert.equal(first.name, 'ch1');
  const second = await wrapped();
  assert.deepEqual(destroyed, ['ch1'], 'reconnect must destroy the previous channel');
  assert.equal(second.name, 'ch2');

  teardown();
  assert.deepEqual(destroyed, ['ch1', 'ch2'], 'teardown destroys the current channel');
  teardown();
  assert.deepEqual(destroyed, ['ch1', 'ch2'], 'teardown is idempotent');
});

test('wrapBridgeSock leaves a non-bridge transport untouched', () => {
  const factory = async () => ({});
  const same = wrapBridgeSock(factory, { proxyJump: 'jump' });
  assert.equal(same.sock, factory);
  assert.equal(same.teardown, null);

  const direct = wrapBridgeSock(undefined, { jumpExec: 'jump' });
  assert.equal(direct.sock, undefined);
  assert.equal(direct.teardown, null);
});

// ---------------------------------------------------------------------------
// P0 #2 — SshConn._onClose / _teardownSock
// ---------------------------------------------------------------------------

test('SshConn._onClose marks the connection dead and tears the bridge down', () => {
  let calls = 0;
  const conn = new SshConn({ id: 'h' }, { onSockTeardown: () => { calls += 1; } });
  conn._onClose();
  assert.equal(conn._dead, true);
  assert.equal(calls, 1);
  conn._onClose();
  assert.equal(calls, 2, 'teardown stays armed (idempotent closure, not one-shot)');
});

test('SshConn._onClose ignores an intentional close', () => {
  let calls = 0;
  const conn = new SshConn({ id: 'h' }, { onSockTeardown: () => { calls += 1; } });
  conn._isClosing = true;
  conn._onClose();
  assert.equal(calls, 0);
  assert.equal(conn._dead, false);
});

test('SshConn._teardownSock swallows teardown errors and does not disarm', () => {
  let calls = 0;
  const conn = new SshConn({ id: 'h' }, {
    onSockTeardown: () => { calls += 1; throw new Error('teardown boom'); },
  });
  assert.doesNotThrow(() => conn._teardownSock());
  conn._teardownSock();
  assert.equal(calls, 2);
});

// ---------------------------------------------------------------------------
// P0 #3 — SshPool._sock jumpExec branch / _execBridge
// ---------------------------------------------------------------------------

test('jumpExec wins over proxyJump and proxyCommand and opens a bridge channel', async () => {
  const { jump, channel, calls } = fakeJumpHost('PY3');
  const hosts = { jump: { id: 'jump', host: 'jump.example' } };
  const pool = poolWith(hosts, jump);
  const cfg = {
    id: 'tgt', host: '10.0.0.5', port: 22, user: 'paas',
    jumpExec: 'jump', proxyJump: 'ignored', proxyCommand: 'ignored-command %h',
  };
  const stages = [];
  const factory = await pool._sock(cfg, new Set(['tgt']), (s) => stages.push(s));
  assert.equal(typeof factory, 'function', 'jumpExec must produce a transport factory');
  assert.equal(pool.acquired.id, 'jump', 'the jumpExec host is what gets acquired');
  assert.deepEqual(stages, [], 'no stage before the channel exists');

  const opened = await factory();
  assert.equal(opened, channel);
  assert.deepEqual(stages, ['bridge']);
  assert.equal(jump.isJump, true);
  const execCall = calls.find((c) => c.startsWith('exec:'));
  assert.ok(execCall && execCall.startsWith('exec:python3 -c'), 'probe PY3 selects the python3 command');
});

test('an explicit bridgeCommand is expanded with %h/%p and skips the probe', async () => {
  const { jump, calls } = fakeJumpHost();
  const pool = poolWith({ jump: { id: 'jump' } }, jump);
  const cfg = { id: 'tgt', host: '10.0.0.9', port: 2222, user: 'paas', jumpExec: 'jump', bridgeCommand: 'nc %h %p' };
  const factory = await pool._sock(cfg, new Set(), undefined);
  await factory();
  assert.ok(calls.includes('exec:nc 10.0.0.9 2222'), calls.join(' | '));
  assert.ok(!calls.includes('probe'), 'bridgeCommand must not trigger detection');
});

test('a missing jump host is a bridge-stage SshError', async () => {
  const pool = new SshPool({ getHost: () => undefined });
  await assert.rejects(
    pool._execBridge({ id: 't', host: 'x', jumpExec: 'nope' }, new Set(), undefined),
    (e) => e instanceof SshError && e.stage === 'bridge' && /not configured/.test(e.message),
  );
});

test('host-key-unknown from the jump hop is passed through untouched', async () => {
  const hosts = { jump: { id: 'jump' } };
  const pool = new SshPool({ getHost: (id) => hosts[id] });
  pool._acquire = async () => {
    throw new SshError({ hostId: 't', stage: HOST_KEY_UNKNOWN_STAGE, message: 'unknown host key' });
  };
  await assert.rejects(
    pool._execBridge({ id: 't', host: 'x', jumpExec: 'jump' }, new Set(), undefined),
    (e) => e.stage === HOST_KEY_UNKNOWN_STAGE,
  );
});

test('any other jump-hop failure is attributed to the bridge stage', async () => {
  const hosts = { jump: { id: 'jump' } };
  const pool = new SshPool({ getHost: (id) => hosts[id] });
  pool._acquire = async () => { throw new Error('boom'); };
  await assert.rejects(
    pool._execBridge({ id: 't', host: 'x', jumpExec: 'jump' }, new Set(), undefined),
    (e) => e instanceof SshError && e.stage === 'bridge' && /boom/.test(e.message),
  );
});

test('a probe that finds no bridge program fails in the bridge stage with a readable message', async () => {
  const { jump } = fakeJumpHost('NONE');
  const pool = poolWith({ jump: { id: 'jump' } }, jump);
  await assert.rejects(
    pool._sock({ id: 't', host: 'x', jumpExec: 'jump' }, new Set(), undefined),
    (e) => e instanceof SshError && e.stage === 'bridge' && /no nc\/socat\/python3/.test(e.message),
  );
});
