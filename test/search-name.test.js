import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRemoteNameSearchCommand, parseRemoteNameSearchOutput, rankNameSearchEntries, escapeFindName,
} from '../src/tools/search-core.js';

test('name search command: literal substring, VCS prune, metadata, candidate cap', () => {
  const cmd = buildRemoteNameSearchCommand('/data', 'read');
  assert.match(cmd, /find '\/data'/);
  assert.match(cmd, /-iname '\*read\*'/);
  assert.match(cmd, /-name \.git/);
  assert.match(cmd, /-printf '%T@\\t%M\\t%n\\t%u\\t%g\\t%s\\t%p\\n'/);
  assert.match(cmd, /head -n 2000/);
});

test('escapeFindName escapes find metacharacters', () => {
  assert.equal(escapeFindName('a*b?c[d]\\e'), 'a\\*b\\?c\\[d\\]\\\\e');
  assert.match(buildRemoteNameSearchCommand('/x', 'a*b'), /-iname '\*a\\\*b\*'/);
});

test('parseRemoteNameSearchOutput reads GNU rows and plain fallback paths', () => {
  const gnu = [
    '1700000000\t-rw-r--r--\t1\tu\tg\t265\t/data/docs/README.md',
    '1700000001\tdrwxr-xr-x\t2\tu\tg\t96\t/data/docs',
  ].join('\n');
  const parsed = parseRemoteNameSearchOutput(gnu);
  assert.equal(parsed[0].path, '/data/docs/README.md');
  assert.equal(parsed[0].size, 265);
  assert.equal(parsed[0].permissions, '-rw-r--r--');
  assert.equal(parsed[0].owner, 'u');
  assert.equal(parsed[1].path, '/data/docs');
  const plain = parseRemoteNameSearchOutput('/data/a.txt\n/data/b.txt\n');
  assert.deepEqual(plain.map((e) => e.path), ['/data/a.txt', '/data/b.txt']);
  assert.equal(plain[0].size, undefined);
});

test('rankNameSearchEntries: exact > prefix > substring, then shorter name/path', () => {
  const entries = [
    { path: 'z/readme.md' },
    { path: 'a/read-this.md' },
    { path: 'b/read.md' },
    { path: 'c/READ.md' },
  ];
  const ranked = rankNameSearchEntries(entries, 'read').map((e) => e.path);
  assert.deepEqual(ranked, ['b/read.md', 'c/READ.md', 'z/readme.md', 'a/read-this.md']);
});
