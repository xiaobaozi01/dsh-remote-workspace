// service.js imports @deepseek-ai/* host packages that are not resolvable from
// a standalone `node --test`. The two functions under test are self-contained
// (they only touch their arguments and properties of `this`), so we lift their
// source text and evaluate it in isolation. The rest of service.js is not run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const source = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/remote/service.js'),
  'utf8',
);

function liftFunction(name) {
  const start = source.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, 'cannot find function ' + name);
  const end = source.indexOf('\n}\n', start);
  assert.notEqual(end, -1, 'cannot find the end of ' + name);
  return new Function(source.slice(start, end + 3) + '\nreturn ' + name + ';')();
}

function liftAsyncMethod(name) {
  const start = source.indexOf('  async ' + name + '(');
  assert.notEqual(start, -1, 'cannot find method ' + name);
  const end = source.indexOf('\n  }\n', start);
  assert.notEqual(end, -1, 'cannot find the end of ' + name);
  const holder = new Function('return {' + source.slice(start, end + 5) + '}')();
  return holder[name];
}

const connectionShape = liftFunction('connectionShape');
const invalidateHostConnections = liftAsyncMethod('_invalidateHostConnections');

const base = { host: '10.0.0.1', port: 22, user: 'paas', auth: { type: 'password', password: 'p' } };

// P0 #5 — connectionShape: transport fields are part of connection identity
test('connectionShape changes when jumpExec or bridgeCommand changes', () => {
  const plain = connectionShape(base);
  const withJump = connectionShape({ ...base, jumpExec: 'jump' });
  const withOtherJump = connectionShape({ ...base, jumpExec: 'jump2' });
  const withCommand = connectionShape({ ...base, jumpExec: 'jump', bridgeCommand: 'nc %h %p' });
  assert.notEqual(plain, withJump);
  assert.notEqual(withJump, withOtherJump);
  assert.notEqual(withJump, withCommand);
});

test('connectionShape ignores non-transport fields such as name and folderId', () => {
  const a = connectionShape({ ...base, name: 'a', folderId: 'f1' });
  const b = connectionShape({ ...base, name: 'b', folderId: 'f2' });
  assert.equal(a, b);
});

// P0 #5 — _invalidateHostConnections: both jump kinds are dependency edges
test('_invalidateHostConnections walks proxyJump and jumpExec dependencies transitively', async () => {
  const hosts = {
    A: { id: 'A' },
    B: { id: 'B', jumpExec: 'A' },
    C: { id: 'C', jumpExec: 'B' },
    D: { id: 'D', jumpExec: 'C' },
    E: { id: 'E', proxyJump: 'A' },
    F: { id: 'F', jumpExec: 'Z' },
    G: { id: 'G', proxyJump: 'F' },
  };
  const invalidated = [];
  const cacheDeleted = [];
  const ctx = {
    readState: () => ({ hosts }),
    presenceCache: { delete: (id) => cacheDeleted.push(id) },
    capabilityCache: { delete: () => {} },
    sshPool: { invalidate: async (id) => { invalidated.push(id); } },
  };

  await invalidateHostConnections.call(ctx, 'A');

  assert.deepEqual([...invalidated].sort(), ['A', 'B', 'C', 'D', 'E']);
  assert.deepEqual([...cacheDeleted].sort(), ['A', 'B', 'C', 'D', 'E']);
  assert.ok(!invalidated.includes('F'), 'an unrelated jumpExec chain stays');
  assert.ok(!invalidated.includes('G'), 'an unrelated ProxyJump chain stays');
});

test('_invalidateHostConnections returns early for an empty host id', async () => {
  let called = false;
  const ctx = { readState: () => { called = true; return { hosts: {} }; } };
  await invalidateHostConnections.call(ctx, '');
  assert.equal(called, false);
});
