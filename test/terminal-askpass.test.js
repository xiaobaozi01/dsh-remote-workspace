// Password terminal askpass helper: secret isolation, permissions, cleanup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ASKPASS_DIR_PREFIX, cleanupStaleAskpassDirs, createPasswordAskpass } from '../src/ssh/askpass.js';

const windows = process.platform === 'win32';

test('askpass puts the password in a 0600 secret and a 0700 reader script', { skip: windows }, () => {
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

test('Windows Askpass only consumes the UTF-8 secret for the configured password prompt', { skip: !windows }, (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'dsh askpass test '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const password = 'páss %!& "word" 终端 ';
  const helper = createPasswordAskpass(password, { root, user: 'test', host: 'EXAMPLE.INVALID' });
  t.after(() => helper.dispose());
  const { SSH_ASKPASS, DSH_RW_ASKPASS_FILE, DSH_RW_ASKPASS_PROMPT } = helper.env;
  const env = { ...process.env, ...helper.env };
  assert.equal(DSH_RW_ASKPASS_PROMPT, "test@example.invalid's password: ");
  assert.equal(Object.values(helper.env).includes(password), false);

  const otherProcess = spawnSync(SSH_ASKPASS, [DSH_RW_ASKPASS_PROMPT], {
    env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 5_000,
  });
  assert.equal(otherProcess.status, 1);
  assert.equal(otherProcess.stdout, '');
  assert.equal(existsSync(DSH_RW_ASKPASS_FILE), true);

  // The intermediate process stands in for ssh.exe launched directly by DSH.
  const request = (prompt) => spawnSync(process.execPath, ['-e', `
    const { spawnSync } = require('node:child_process');
    const result = spawnSync(process.env.SSH_ASKPASS, [process.argv[1]], {
      stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000,
    });
    if (result.stdout) process.stdout.write(result.stdout);
    process.exitCode = result.status ?? 2;
  `, '--', prompt], { env, encoding: 'utf8', timeout: 7_000 });
  const wrongPrompt = request("test@jump.invalid's password: ");
  assert.equal(wrongPrompt.status, 1);
  assert.equal(wrongPrompt.stdout, '');
  assert.equal(existsSync(DSH_RW_ASKPASS_FILE), true);

  const reply = request(DSH_RW_ASKPASS_PROMPT);
  assert.equal(reply.status, 0);
  assert.equal(reply.stdout, password);
  assert.equal(existsSync(DSH_RW_ASKPASS_FILE), false);
  helper.dispose();
  assert.equal(existsSync(helper.dir), false);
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
