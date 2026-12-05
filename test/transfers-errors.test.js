import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyTransferFailure } from '../src/transfers/errors.js';

test('classifyTransferFailure maps actionable transfer failures', () => {
  assert.equal(classifyTransferFailure({ status: 401 }).kind, 'auth');
  assert.equal(classifyTransferFailure({ status: 404 }).kind, 'notfound');
  assert.equal(classifyTransferFailure({ status: 504 }).kind, 'timeout');
  assert.equal(classifyTransferFailure({ code: 'ENOSPC', message: 'no space left' }).kind, 'disk');
  assert.equal(classifyTransferFailure({ code: 'EACCES', message: 'permission denied' }).kind, 'permission');
  assert.equal(classifyTransferFailure({ code: 'X', message: 'exceeds limit' }).kind, 'limit');
  assert.equal(classifyTransferFailure({ message: 'TypeError: Failed to fetch' }).kind, 'offline');
  assert.equal(classifyTransferFailure({ status: 500, message: 'upload failed' }).kind, 'server');
  assert.equal(classifyTransferFailure({ message: 'weird' }).kind, 'unknown');
  assert.equal(classifyTransferFailure({ status: 404 }).retryable, false);
});

import { structuredTransferError, transferKindOf } from '../src/transfers/errors.js';

test('structuredTransferError carries operation/phase/path/retry and distinguishes denials from generic failure', () => {
  const denied = structuredTransferError(new Error('/opt/app/config.yml: Permission denied'), {
    operation: 'download', stage: 'read', path: '/opt/app/config.yml', hostId: 'h1', account: 'account_a',
  });
  assert.equal(denied.kind, 'permission');
  assert.equal(denied.transferKind, 'permission');
  assert.equal(denied.operation, 'download');
  assert.equal(denied.stage, 'read');
  assert.equal(denied.path, '/opt/app/config.yml');
  assert.equal(denied.retryable, true);
  assert.match(denied.permissionRequest, /account_a/);

  const failure = structuredTransferError(Object.assign(new Error('/opt/app: Failure'), { sftpStatus: 4 }), {
    operation: 'upload', stage: 'create-target', target: '/opt/app/x',
  });
  assert.equal(failure.kind, 'sftp-failure');
  assert.equal(failure.transferKind, 'server');
  assert.equal(failure.code, 'SSH_FX_FAILURE');

  const exists = structuredTransferError(Object.assign(new Error('target-exists'), { status: 409, code: 'target-exists' }), {
    operation: 'upload', stage: 'create-target', target: '/opt/app/x',
  });
  assert.equal(exists.kind, 'exists');
  assert.equal(exists.transferKind, 'exists');
  assert.equal(transferKindOf(exists), 'exists');

  const unsupported = structuredTransferError(Object.assign(new Error('cannot stream downloads'), { status: 501, code: 'channel-unsupported' }), {
    operation: 'download', stage: 'read', path: '/data/x',
  });
  assert.equal(unsupported.kind, 'unsupported');
  assert.equal(unsupported.transferKind, 'unsupported');
  assert.equal(unsupported.retryable, false);

  const local = structuredTransferError(Object.assign(new Error('The user aborted a request'), { name: 'NotAllowedError' }), {
    operation: 'download', stage: 'local-write', path: '/local/x',
  });
  assert.equal(local.kind, 'local-write');
  assert.equal(local.transferKind, 'local-write');
});
