// Password terminal askpass helper: secret isolation, permissions, cleanup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, utimesSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ASKPASS_DIR_PREFIX, cleanupStaleAskpassDirs, createPasswordAskpass } from '../src/ssh/askpass.js';

test('askpass puts the password in a 0600 secret and a 0700 reader script', () => {
  const root = path.join(os.tmpdir(), 'dsh-rw-askpass-test-' + process.pid);
  mkdirSync(root, { recursive: true });
  const helper = createPasswordAskpass('s3cret value', { root });
  try {
    assert.equal(statSync(helper.dir).mode & 0o777, 0o700);
    const script = readFileSync(helper.env.SSH_ASKPASS, 'utf8');
    assert.match(script, /DSH_RW_ASKPASS_FILE/);
    assert.equal(script.includes('s3cret value'), false);
    assert.equal(statSync(helper.env.SSH_ASKPASS).mode & 0o777, 0o700);
    assert.equal(readFileSync(helper.env.DSH_RW_ASKPASS_FILE, 'utf8'), 's3cret value\n');
    assert.equal(statSync(helper.env.DSH_RW_ASKPASS_FILE).mode & 0o777, 0o600);
    assert.equal(helper.env.SSH_ASKPASS_REQUIRE, 'force');
  } finally {
    helper.dispose();
  }
  assert.equal(existsSync(helper.dir), false);
  helper.dispose();
});

test('win32 password askpass is refused before a PTY is created', () => {
  assert.throws(
    () => createPasswordAskpass('x', { platform: 'win32', root: os.tmpdir() }),
    /SSH_PASSWORD_UNSUPPORTED/,
  );
});

test('stale askpass directories are removed without touching active ones', () => {
  const root = path.join(os.tmpdir(), 'dsh-rw-askpass-stale-' + process.pid);
  mkdirSync(root, { recursive: true });
  const stale = path.join(root, ASKPASS_DIR_PREFIX + 'old');
  const active = path.join(root, ASKPASS_DIR_PREFIX + 'new');
  mkdirSync(stale, { recursive: true });
  mkdirSync(active, { recursive: true });
  const old = Date.now() / 1000 - 2 * 24 * 60 * 60;
  utimesSync(stale, old, old);
  const removed = cleanupStaleAskpassDirs({ root, now: Date.now(), maxAgeMs: 24 * 60 * 60 * 1000 });
  assert.equal(removed, 1);
  assert.equal(existsSync(stale), false);
  assert.equal(existsSync(active), true);
});
