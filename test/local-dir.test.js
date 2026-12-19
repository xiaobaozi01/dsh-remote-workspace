// Local directory metadata for chat links: these helpers must stay on this
// machine and never pass through the SSH/SFTP bridge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  inspectLocalPath,
  listLocalDirectory,
  LOCAL_DIRECTORY_MAX_ENTRIES,
} from '../src/files/local-dir.js';

async function temporaryDir(t) {
  const root = await mkdtemp(join(tmpdir(), 'rw-local-dir-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('inspectLocalPath distinguishes local files and directories without reading contents', async (t) => {
  const root = await temporaryDir(t);
  const directory = join(root, 'docs');
  const file = join(root, 'notes.txt');
  await mkdir(directory);
  await writeFile(file, 'private contents');
  assert.deepEqual(await inspectLocalPath(directory), { type: 'directory' });
  assert.deepEqual(await inspectLocalPath(file), { type: 'file' });
  await assert.rejects(() => inspectLocalPath(join(root, 'missing')), (error) => error.code === 'local-path/not-found');
  await assert.rejects(() => inspectLocalPath('relative/path'), (error) => error.code === 'local-path/invalid');
  await assert.rejects(() => inspectLocalPath(root + '\u0000x'), (error) => error.code === 'local-path/invalid');
});

test('listLocalDirectory lists real entries only, directory-first and stable', async (t) => {
  const root = await temporaryDir(t);
  await mkdir(join(root, 'beta'));
  await mkdir(join(root, 'Alpha'));
  await writeFile(join(root, 'b.txt'), 'b');
  await writeFile(join(root, 'a.txt'), 'a');
  await symlink(join(root, 'Alpha'), join(root, 'aliasDir'));
  await symlink(join(root, 'a.txt'), join(root, 'aliasFile'));
  await symlink(join(root, 'missing-target'), join(root, 'dangling'));

  const listing = await listLocalDirectory(root);
  assert.equal(listing.path, root);
  assert.equal(listing.truncated, false);
  assert.deepEqual(listing.entries, [
    { name: 'aliasDir', type: 'directory' },
    { name: 'Alpha', type: 'directory' },
    { name: 'beta', type: 'directory' },
    { name: 'a.txt', type: 'file' },
    { name: 'aliasFile', type: 'file' },
    { name: 'b.txt', type: 'file' },
    { name: 'dangling', type: 'other' },
  ]);
  assert.equal('data' in listing.entries[0], false);
  await assert.rejects(() => listLocalDirectory(join(root, 'a.txt')), (error) => error.code === 'local-path/not-directory');
  await assert.rejects(() => listLocalDirectory(join(root, 'missing')), (error) => error.code === 'local-path/not-found');
});

test('listLocalDirectory caps very large directories and reports truncation', async (t) => {
  const root = await temporaryDir(t);
  const names = Array.from({ length: LOCAL_DIRECTORY_MAX_ENTRIES + 2 }, (_, index) => `f-${String(index).padStart(4, '0')}`);
  await Promise.all(names.map((name) => writeFile(join(root, name), '')));
  const listing = await listLocalDirectory(root);
  assert.equal(listing.entries.length, LOCAL_DIRECTORY_MAX_ENTRIES);
  assert.equal(listing.truncated, true);
  assert.equal(listing.entries[0].name, names[0]);
});
