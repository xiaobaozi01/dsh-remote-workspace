import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRemoteSort, sortRemoteEntries } from '../src/files/sort.js';

const entries = [
  { name: 'file10', type: 'file', size: 10, mtime: 10 },
  { name: 'file2', type: 'file', size: 2, mtime: 20 },
  { name: 'alpha', type: 'dir', size: 0, mtime: 5 },
  { name: 'zeta', type: 'dir', size: 0, mtime: 30 },
  { name: 'missing', type: 'file' },
];

test('normalizeRemoteSort falls back to name/asc', () => {
  assert.deepEqual(normalizeRemoteSort(null), { key: 'name', dir: 'asc' });
  assert.deepEqual(normalizeRemoteSort({ key: 'size', dir: 'desc' }), { key: 'size', dir: 'desc' });
  assert.deepEqual(normalizeRemoteSort({ key: 'nope', dir: 'sideways' }), { key: 'name', dir: 'asc' });
});

test('name sort is numeric, locale-aware and directories first', () => {
  const names = sortRemoteEntries(entries, { key: 'name', dir: 'asc' }).map((e) => e.name);
  assert.deepEqual(names, ['alpha', 'zeta', 'file2', 'file10', 'missing']);
  const desc = sortRemoteEntries(entries, { key: 'name', dir: 'desc' }).map((e) => e.name);
  assert.deepEqual(desc, ['zeta', 'alpha', 'missing', 'file10', 'file2']);
});

test('size/time sorts apply direction only to values; missing stays last', () => {
  const sizes = sortRemoteEntries(entries, { key: 'size', dir: 'desc' }).map((e) => e.name);
  assert.deepEqual(sizes, ['alpha', 'zeta', 'file10', 'file2', 'missing']);
  const times = sortRemoteEntries(entries, { key: 'mtime', dir: 'asc' }).map((e) => e.name);
  assert.deepEqual(times, ['alpha', 'zeta', 'file10', 'file2', 'missing']);
});
