// workspaceInfo carries display-only host identity for the remote workbench header.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { Context } from '@deepseek-ai/cordis';
import { SshRemoteService } from '../src/remote/service.js';
import { mapRemoteToLocal } from '../src/workspace/router.js';

test('workspaceInfo returns address, port and login user for a remote placeholder', () => {
  const ctx = new Context();
  const env = { DSH_SSH_REMOTE_ROOT: path.join(os.tmpdir(), 'rw-workspace-info-test') };
  const pool = {
    getHost(id) {
      return id === 'h1'
        ? { id: 'h1', name: '生产机', host: '10.10.1.10', port: 2222, user: 'root', auth: { type: 'key', privateKeyPath: '/secret/key' } }
        : undefined;
    },
  };
  const svc = new SshRemoteService(ctx, pool);
  svc.env = env;
  const local = mapRemoteToLocal('h1', '/opt/GNS3MgmtService', env);
  const info = svc.workspaceInfo(local);
  assert.equal(info.remote, true);
  assert.equal(info.hostId, 'h1');
  assert.equal(info.hostName, '生产机');
  assert.equal(info.account, 'root');
  assert.equal(info.hostUser, 'root');
  assert.equal(info.hostAddress, '10.10.1.10');
  assert.equal(info.hostPort, 2222);
  assert.equal(info.remotePath, '/opt/GNS3MgmtService');
  // No secret material is exposed through the display projection.
  assert.equal('auth' in info, false);
  assert.equal('privateKeyPath' in info, false);
  assert.equal('password' in info, false);
  ctx.dispose?.();
});

test('workspaceInfo keeps local paths local', () => {
  const ctx = new Context();
  const svc = new SshRemoteService(ctx, { getHost: () => undefined });
  assert.deepEqual(svc.workspaceInfo('/tmp/local-project'), { remote: false });
  assert.deepEqual(svc.workspaceInfo(''), { remote: false, reason: 'no-path' });
  ctx.dispose?.();
});
