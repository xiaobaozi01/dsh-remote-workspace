// dsh-remote-workspace — remote permission/error model tests (node --test, no network).
// Covers the unified structured descriptor, the short-lived per-request cache, the
// copy batch report helpers, and writeFileAtomic's preserve-the-original contract.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REMOTE_ERROR_CACHE_TTL_MS, cachedRemoteError, classifyRemoteFailure, invalidateRemoteErrors,
  isConnectionFailure, isLocalWriteFailure, isPermissionDenied, isSftpGenericFailure,
  noteRemoteSuccess, redactRemoteDetail, rememberRemoteError, remoteEntryDetails,
  remotePermissionRequest, setRemoteErrorCacheClock, structuredRemoteError,
} from '../src/files/errors.js';
import {
  mergeCopyItems, retryableCopyItems, summarizeCopyItems, copyItemStage,
} from '../src/remote/copy-report.js';
import { SftpWrapper } from '../src/ssh/pool.js';

// ── classification: explicit denial vs generic Failure vs transport vs local write ──
test('permission denial, SFTP Failure, connection loss and local write are distinct kinds', () => {
  const denied = Object.assign(new Error('/opt/app/config.yml: Permission denied'), { sftpStatus: 3 });
  const failure = Object.assign(new Error('/opt/app: Failure'), { sftpStatus: 4 });
  const connection = new Error('Not connected');
  const local = Object.assign(new Error('The user aborted a request'), { name: 'NotAllowedError' });
  assert.equal(classifyRemoteFailure(denied), 'permission');
  assert.equal(classifyRemoteFailure(failure), 'sftp-failure');
  assert.equal(classifyRemoteFailure(connection), 'connection');
  assert.equal(classifyRemoteFailure(local), 'local-write');
  assert.equal(isPermissionDenied(denied), true);
  assert.equal(isSftpGenericFailure(failure), true);
  assert.equal(isSftpGenericFailure(denied), false);
  assert.equal(isConnectionFailure(connection), true);
  assert.equal(isLocalWriteFailure(local), true);
  // An SSH auth rejection is a connection problem, not a file ACL request.
  assert.equal(classifyRemoteFailure(new Error('Permission denied (publickey)')), 'connection');
  // SFTP connection-lost status codes.
  assert.equal(classifyRemoteFailure(Object.assign(new Error('x'), { sftpStatus: 6 })), 'connection');
  assert.equal(classifyRemoteFailure(new Error('EROFS: read-only file system')), 'read-only');
});

test('structuredRemoteError carries operation, phase, paths, code, retry and redacted detail', () => {
  const entry = { permissions: 'drwxr-xr-x', mode: 0o040755, links: '2', owner: 'root', group: 'wheel', type: 'dir' };
  const err = Object.assign(new Error('token=supersecret /opt/app/config.yml: Permission denied'), { sftpStatus: 3, stage: 'sftp-open-file' });
  const descriptor = structuredRemoteError(err, {
    operation: 'read', path: '/opt/app/config.yml', hostId: 'h1', hostName: '应用服务器',
    account: 'account_a', sessionId: 's1', channel: 'sftp', entry,
  });
  assert.equal(descriptor.ok, false);
  assert.equal(descriptor.kind, 'permission');
  assert.equal(descriptor.operation, 'read');
  assert.equal(descriptor.stage, 'sftp-open-file');
  assert.equal(descriptor.phase, 'open');
  assert.equal(descriptor.code, 'SSH_FX_PERMISSION_DENIED');
  assert.equal(descriptor.status, 3);
  assert.equal(descriptor.path, '/opt/app/config.yml');
  assert.equal(descriptor.account, 'account_a');
  assert.equal(descriptor.details.owner, 'root');
  assert.equal(descriptor.details.mode, '755');
  assert.equal(descriptor.retry.manual, true);
  assert.equal(descriptor.retry.bypassCache, true);
  const readOnly = structuredRemoteError(new Error('/mnt: EROFS read-only file system'), { operation: 'write', path: '/mnt/x' });
  assert.equal(readOnly.kind, 'read-only');
  assert.equal(readOnly.code, 'EROFS');
  assert.equal(readOnly.retry.readOnly, true);
  assert.doesNotMatch(descriptor.detail, /supersecret/);
  assert.match(descriptor.detail, /\[redacted\]/);
});

test('operation is inferred from the failing stage when the caller omitted it', () => {
  const d = structuredRemoteError(Object.assign(new Error('nope'), { stage: 'sftp-chmod', sftpStatus: 3 }));
  assert.equal(d.operation, 'chmod');
  assert.equal(d.phase, 'attribute');
  const copy = structuredRemoteError(new Error('x'), { stage: 'read-source' });
  assert.equal(copy.operation, 'copy');
  assert.equal(copy.phase, 'read');
});

test('permission request names host, account, path, operation and redacted code', () => {
  const text = remotePermissionRequest({
    hostName: '应用服务器', account: 'account_a', path: '/opt/app/config.yml',
    operation: 'read', code: 'SSH_FX_PERMISSION_DENIED', status: 3,
  });
  assert.match(text, /应用服务器/);
  assert.match(text, /account_a/);
  assert.match(text, /\/opt\/app\/config\.yml/);
  assert.match(text, /读取/);
  assert.match(text, /SSH_FX_PERMISSION_DENIED \(3\)/);
});

test('redactRemoteDetail removes key material and secrets but keeps paths and codes', () => {
  const detail = redactRemoteDetail('-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY----- password: hunter2 /a/b');
  assert.doesNotMatch(detail, /OPENSSH PRIVATE KEY/);
  assert.doesNotMatch(detail, /hunter2/);
  assert.match(detail, /\/a\/b/);
});

// ── short-lived cache: keyed by session+account+channel+path+operation ──────
test('error cache is per session/account/channel/path/operation and expires', () => {
  let now = 1_000;
  setRemoteErrorCacheClock(() => now);
  const req = { sessionId: 's1', account: 'account_a', channel: 'sftp', path: '/opt/app', operation: 'list' };
  const err = structuredRemoteError(Object.assign(new Error('Permission denied'), { sftpStatus: 3 }), req);
  rememberRemoteError(req, err);
  assert.equal(cachedRemoteError(req).kind, 'permission');
  assert.equal(cachedRemoteError({ ...req, account: 'account_b' }), null, 'account switch must not reuse');
  assert.equal(cachedRemoteError({ ...req, operation: 'read' }), null, 'operation change must not reuse');
  assert.equal(cachedRemoteError({ ...req, channel: 'exec' }), null, 'channel change must not reuse');
  now += REMOTE_ERROR_CACHE_TTL_MS;
  assert.equal(cachedRemoteError(req), null, 'expired entry');
  now = 1_000;
  rememberRemoteError(req, err);
  invalidateRemoteErrors({ hostId: 's1' });
  assert.equal(cachedRemoteError(req), null, 'reconnect invalidation');
  rememberRemoteError(req, err);
  invalidateRemoteErrors({ path: '/opt/app', operation: 'chmod' });
  assert.notEqual(cachedRemoteError(req), null, 'unrelated operation stays cached');
  invalidateRemoteErrors({ path: '/opt/app', operation: 'list' });
  assert.equal(cachedRemoteError(req), null, 'permission-change invalidation');
  rememberRemoteError(req, err);
  noteRemoteSuccess(req);
  assert.equal(cachedRemoteError(req), null, 'success clears the entry');
  setRemoteErrorCacheClock(null);
});

test('remoteEntryDetails exposes rwx/owner/group for the details card only', () => {
  const details = remoteEntryDetails({ permissions: '-rw-r--r--', mode: 0o100644, owner: 'deploy', group: 'staff', links: 1 });
  assert.deepEqual(details, { permissions: '-rw-r--r--', mode: '644', links: '1', owner: 'deploy', group: 'staff', target: '' });
});

// ── copy batch report ──────────────────────────────────────────────────────
const batch = [
  { source: '/a/ok.txt', target: '/b/ok.txt', ok: true, stage: 'done', code: '' },
  { source: '/a/denied.txt', target: '/b/denied.txt', ok: false, stage: 'read-source', code: 'SSH_FX_PERMISSION_DENIED', retryable: true },
  { source: '/a/exists.txt', target: '/b/exists.txt', ok: false, stage: 'create-target', code: 'TARGET_EXISTS', retryable: true, renameFirst: true },
  { source: '/a/gone.txt', target: '/b/gone.txt', ok: false, stage: 'create-target', code: 'EXCLUSIVE_UNSUPPORTED', retryable: false },
];

test('batch summary counts done/failed and retry skips successful items', () => {
  assert.deepEqual(summarizeCopyItems(batch), { total: 4, done: 1, failed: 3, warnings: 0, unconfirmed: 0 });
  const retry = retryableCopyItems(batch);
  assert.deepEqual(retry.map((item) => item.source), ['/a/denied.txt', '/a/exists.txt']);
  assert.equal(retry.some((item) => item.ok), false);
  assert.equal(copyItemStage(batch[1]), 'read');
  assert.equal(copyItemStage(batch[2]), 'create');
});

test('retry merge replaces only the retried failed items and keeps prior successes', () => {
  const merged = mergeCopyItems(batch, [
    { source: '/a/denied.txt', target: '/b/denied.txt', ok: true, stage: 'done', code: '' },
  ]);
  assert.equal(merged.length, 4);
  assert.equal(merged.filter((item) => item.ok).length, 2);
  assert.equal(merged.find((item) => item.source === '/a/ok.txt').ok, true);
  assert.equal(merged.find((item) => item.source === '/a/denied.txt').ok, true);
  assert.equal(merged.find((item) => item.source === '/a/exists.txt').ok, false);
});

// ── writeFileAtomic: a failed overwrite must never lose the original ───────
function makeAtomicSftp({ publishFails = false } = {}) {
  const files = new Map([['/d/f.txt', Buffer.from('original')]]);
  const calls = [];
  const attrs = (buf) => ({ size: buf.length });
  const sftp = {
    extensions: {}, // no posix-rename extension: plain rename is exclusive
    writeFile(p, data, cb) { calls.push(['writeFile', p]); files.set(p, Buffer.from(data)); cb(null); },
    stat(p, cb) { if (files.has(p)) return cb(null, attrs(files.get(p))); return cb(Object.assign(new Error('no such file'), { code: 2 })); },
    rename(from, to, cb) {
      calls.push(['rename', from, to]);
      const data = files.get(from);
      if (!data) return cb(Object.assign(new Error('no such file'), { code: 2 }));
      // Plain SFTP rename is exclusive: a live target makes it fail.
      if (files.has(to)) return cb(Object.assign(new Error('Failure'), { code: 4 }));
      if (publishFails && /\.dsh-tmp-/.test(from) && to === '/d/f.txt') {
        return cb(Object.assign(new Error('Failure'), { code: 4 }));
      }
      files.delete(from);
      files.set(to, data);
      cb(null);
    },
    unlink(p, cb) { calls.push(['unlink', p]); files.delete(p); cb(null); },
  };
  return { sftp, files, calls };
}

test('writeFileAtomic replaces an existing file without unlinking the original first', async () => {
  const fake = makeAtomicSftp();
  const wrapper = new SftpWrapper({ hostId: 'h1' }, fake.sftp);
  await wrapper.writeFileAtomic('/d/f.txt', Buffer.from('updated'));
  assert.equal(fake.files.get('/d/f.txt').toString(), 'updated');
  assert.equal(fake.files.has('/d/f.txt'), true);
  // The only successful delete of the original target never happens before the
  // publish: exactly one backup rename and no direct unlink of /d/f.txt.
  assert.equal(fake.calls.some((c) => c[0] === 'unlink' && c[1] === '/d/f.txt'), false);
  assert.equal(fake.calls.filter((c) => c[0] === 'rename' && c[2] === '/d/f.txt').length, 2);
});

test('writeFileAtomic keeps the original when the publish step fails', async () => {
  const fake = makeAtomicSftp({ publishFails: true });
  const wrapper = new SftpWrapper({ hostId: 'h1' }, fake.sftp);
  await assert.rejects(
    () => wrapper.writeFileAtomic('/d/f.txt', Buffer.from('updated')),
    (err) => err.stage === 'sftp-rename' && err.originalIntact === true,
  );
  // Original content survived at the original path, and no temp file remains.
  assert.equal(fake.files.get('/d/f.txt').toString(), 'original');
  assert.equal([...fake.files.keys()].filter((p) => /\.dsh-tmp-|\.dsh-bak-/.test(p)).length, 0);
});

test('writeFileAtomic reports the backup path when restoring the original also fails', async () => {
  const files = new Map([['/d/f.txt', Buffer.from('original')]]);
  const sftp = {
    extensions: {},
    writeFile(p, data, cb) { files.set(p, Buffer.from(data)); cb(null); },
    stat(p, cb) { if (files.has(p)) return cb(null, { size: files.get(p).length }); return cb(Object.assign(new Error('no such file'), { code: 2 })); },
    rename(from, to, cb) {
      // Publishing to the real path is refused (target-exists Failure) so the
      // wrapper always takes the move-aside path; restoring also fails.
      if (to === '/d/f.txt') return cb(Object.assign(new Error('Failure'), { code: 4 }));
      if (files.has(to)) return cb(Object.assign(new Error('Failure'), { code: 4 }));
      const data = files.get(from);
      if (!data) return cb(Object.assign(new Error('no such file'), { code: 2 }));
      files.delete(from);
      files.set(to, data);
      cb(null);
    },
    unlink(p, cb) { files.delete(p); cb(null); },
  };
  const wrapper = new SftpWrapper({ hostId: 'h1' }, sftp);
  await assert.rejects(
    () => wrapper.writeFileAtomic('/d/f.txt', Buffer.from('updated')),
    (err) => err.originalIntact === false && typeof err.backupPath === 'string' && err.message.includes(err.backupPath),
  );
  const backup = [...files.keys()].find((p) => /\.dsh-bak-/.test(p));
  assert.ok(backup, 'the original is still recoverable under the reported backup path');
  assert.equal(files.get(backup).toString(), 'original');
});

test('SftpWrapper.renameExclusive reports an existing target as TARGET_EXISTS and never overwrites', async () => {
  const files = new Map([['/d/src', Buffer.from('new')], ['/d/dst', Buffer.from('old')]]);
  const sftp = {
    rename(from, to, cb) {
      if (files.has(to)) return cb(Object.assign(new Error('Failure'), { code: 4 }));
      const data = files.get(from);
      files.delete(from); files.set(to, data); cb(null);
    },
  };
  const wrapper = new SftpWrapper({ hostId: 'h1' }, sftp);
  await assert.rejects(
    () => wrapper.renameExclusive('/d/src', '/d/dst'),
    (err) => err.code === 'TARGET_EXISTS' && err.reason === 'exists',
  );
  assert.equal(files.get('/d/dst').toString(), 'old');
  assert.equal(files.get('/d/src').toString(), 'new');
});
