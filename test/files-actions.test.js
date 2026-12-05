import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  archiveNameFor, detectArchiveFormat, executeBitsOf, extractDirNameFor,
  isSafeArchiveEntry, isValidOwnerPart, isValidRemoteName, modeOfEntry,
  parsePermissions, withExecuteBit,
} from '../src/files/actions.js';

test('archive names and detection', () => {
  assert.equal(detectArchiveFormat('a.tar.gz'), 'tar.gz');
  assert.equal(detectArchiveFormat('a.TGZ'), 'tar.gz');
  assert.equal(detectArchiveFormat('a.tar'), 'tar');
  assert.equal(detectArchiveFormat('a.zip'), 'zip');
  assert.equal(detectArchiveFormat('a.txt'), null);
  assert.equal(archiveNameFor('docs', 'tar.gz'), 'docs.tar.gz');
  assert.equal(extractDirNameFor('docs.tar.gz'), 'docs');
  assert.equal(extractDirNameFor('x.zip'), 'x');
});

test('archive entries reject traversal and Windows roots', () => {
  assert.equal(isSafeArchiveEntry('docs/a.txt'), true);
  assert.equal(isSafeArchiveEntry('docs/../a.txt'), false);
  assert.equal(isSafeArchiveEntry('/etc/passwd'), false);
  assert.equal(isSafeArchiveEntry('C:\\x'), false);
  assert.equal(isSafeArchiveEntry('\\\\server\\x'), false);
});

test('permission parsing and execute toggles preserve rw/special bits', () => {
  assert.equal(parsePermissions('-rw-r--r--'), 0o644);
  assert.equal(parsePermissions('drwxr-xr-x'), 0o755);
  assert.equal(parsePermissions('-rwsr-xr-t'), 0o5755);
  assert.equal(modeOfEntry({ permissions: '-rw-r--r--' }), 0o644);
  assert.equal(withExecuteBit(0o644, 'owner', true), 0o744);
  assert.equal(withExecuteBit(0o744, 'owner', false), 0o644);
  assert.equal(withExecuteBit(0o4755, 'other', true), 0o4755);
  assert.deepEqual(executeBitsOf(0o755), { owner: true, group: true, other: true });
  assert.deepEqual(executeBitsOf(0o644), { owner: false, group: false, other: false });
});

test('remote name/owner validation', () => {
  assert.equal(isValidRemoteName('new name.txt'), true);
  assert.equal(isValidRemoteName('../x'), false);
  assert.equal(isValidRemoteName('a/b'), false);
  assert.equal(isValidOwnerPart('zhangzhiheng'), true);
  assert.equal(isValidOwnerPart('wheel'), true);
  assert.equal(isValidOwnerPart('a:b'), false);
  assert.equal(isValidOwnerPart('-x'), false);
});
