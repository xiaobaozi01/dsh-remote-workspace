import { test } from 'node:test';
import assert from 'node:assert/strict';
import { permissionsFromMode, parseLongname, lsMetaOf, ownerNameOf, modeFromPermissions, octalModeOf } from '../src/files/ls.js';

test('permissionsFromMode covers types, rwx, setuid/setgid/sticky', () => {
  assert.equal(permissionsFromMode(0o100644), '-rw-r--r--');
  assert.equal(permissionsFromMode(0o40755), 'drwxr-xr-x');
  assert.equal(permissionsFromMode(0o120777), 'lrwxrwxrwx');
  assert.equal(permissionsFromMode(0o104755), '-rwsr-xr-x');
  assert.equal(permissionsFromMode(0o102755), '-rwxr-sr-x');
  assert.equal(permissionsFromMode(0o41777), 'drwxrwxrwt');
  assert.equal(permissionsFromMode(0o100600), '-rw-------');
  assert.equal(permissionsFromMode(undefined), '');
});

test('parseLongname reads permissions, links, owner, group and symlink target', () => {
  assert.deepEqual(parseLongname('drwxr-xr-x    3 zhangzhiheng wheel    96 Dec  3 23:18 docs'), {
    permissions: 'drwxr-xr-x', links: '3', owner: 'zhangzhiheng', group: 'wheel', target: '',
  });
  assert.deepEqual(parseLongname('-rw-r--r--    1 zhangzhiheng wheel   265 Dec  3 23:18 README.md'), {
    permissions: '-rw-r--r--', links: '1', owner: 'zhangzhiheng', group: 'wheel', target: '',
  });
  assert.equal(parseLongname('lrwxrwxrwx 1 u g 4 Jan 1 00:00 link -> ../target').target, '../target');
  assert.equal(parseLongname('lrwxrwxrwx 1 u g 4 Jan 1 00:00 a -> b -> c').target, 'b -> c');
  assert.deepEqual(parseLongname(''), { permissions: '', links: '', owner: '', group: '', target: '' });
});

test('lsMetaOf prefers explicit fields, then longname, then uid/gid/mode', () => {
  assert.deepEqual(lsMetaOf({
    permissions: '-rw-r--r--', links: 2, owner: 'root', group: 'wheel', target: '',
  }), { permissions: '-rw-r--r--', links: '2', owner: 'root', group: 'wheel', target: '' });
  assert.deepEqual(lsMetaOf({
    longname: '-rw-r--r-- 1 alice staff 1 Jan 1 00:00 x', mode: 0o100600, uid: 1, gid: 2,
  }), { permissions: '-rw-r--r--', links: '1', owner: 'alice', group: 'staff', target: '' });
  assert.deepEqual(lsMetaOf({ mode: 0o40700, uid: 1000, gid: 1000 }), {
    permissions: 'drwx------', links: '', owner: '1000', group: '1000', target: '',
  });
});

test('ownerNameOf shows owner, uid fallback, then em dash', () => {
  assert.equal(ownerNameOf({ owner: 'paas', uid: 1000 }), 'paas');
  assert.equal(ownerNameOf({ owner: '', uid: 1000 }), '1000');
  assert.equal(ownerNameOf({ owner: null, uid: null }), '—');
  assert.equal(ownerNameOf(null), '—');
});

test('modeFromPermissions parses symbolic modes including special bits', () => {
  assert.equal(modeFromPermissions('-r--------'), 0o400);
  assert.equal(modeFromPermissions('drwxrwxrwx'), 0o777);
  assert.equal(modeFromPermissions('drwxr-xr-x'), 0o755);
  assert.equal(modeFromPermissions('-rwsr-xr-x'), 0o4755);
  assert.equal(modeFromPermissions('drwxrws---'), 0o2770);
  assert.equal(modeFromPermissions('drwxrwxrwt'), 0o1777);
  assert.equal(modeFromPermissions(''), null);
});

test('octalModeOf shows 3 or 4 octal digits and em dash when unknown', () => {
  assert.equal(octalModeOf({ mode: 0o100400 }), '400');
  assert.equal(octalModeOf({ mode: 0o100777 }), '777');
  assert.equal(octalModeOf({ mode: 0o104755 }), '4755');
  assert.equal(octalModeOf({ mode: 0 }), '000');
  assert.equal(octalModeOf({ permissions: 'drwxr-xr-x' }), '755');
  assert.equal(octalModeOf({ longname: '-r-------- 1 root root 0 Jan 1 00:00 x' }), '400');
  assert.equal(octalModeOf({}), '—');
  assert.equal(octalModeOf(null), '—');
});
