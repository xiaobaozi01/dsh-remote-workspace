// Opt-in integration test against a real SSH/SFTP host.
//
// Reproduces the acceptance workspace for the file-reference fixes:
//   <root>/alpha\beta.txt     literal backslash in the file name
//   <root>/alpha/beta.txt     a real subdirectory with the same-looking tail
//   <root>/quote"name.txt     unrepresentable by the host @ grammar
//   <root>/line\nbreak.txt    real newline, also unrepresentable
//   <root>/plain.txt          plain control file
//   <root>/spaced dir/a b.txt directory + file names containing spaces
//
// Run it explicitly (the suite is skipped otherwise):
//   DSH_RW_TEST_SSH=1 \
//   DSH_RW_TEST_SSH_HOST=127.0.0.1 DSH_RW_TEST_SSH_PORT=2222 \
//   DSH_RW_TEST_SSH_USER=<user> DSH_RW_TEST_SSH_KEY=/absolute/private_key \
//   node --test test/remote-file-names.integration.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { SshPool, shellQuoteSingle } from '../src/ssh/pool.js';
import { mapRemoteToLocal, resolveRemotePath } from '../src/workspace/router.js';
import { installFileReferences, isRepresentableReferencePath } from '../src/compat/file-references.js';

const enabled = process.env.DSH_RW_TEST_SSH === '1';
const skip = enabled ? false : 'set DSH_RW_TEST_SSH=1 and DSH_RW_TEST_SSH_* to run';

const HOST = process.env.DSH_RW_TEST_SSH_HOST ?? '127.0.0.1';
const PORT = Number(process.env.DSH_RW_TEST_SSH_PORT ?? '22');
const USER = process.env.DSH_RW_TEST_SSH_USER ?? '';
const KEY = process.env.DSH_RW_TEST_SSH_KEY ?? '';

const BACKSLASH_NAME = 'alpha\\beta.txt';
const SUBPATH_NAME = 'alpha/beta.txt';
const QUOTE_NAME = 'quote"name.txt';
const NEWLINE_NAME = 'line\nbreak.txt';
const PLAIN_NAME = 'plain.txt';
const SPACED_DIR = 'spaced dir';
const SPACED_FILE = 'spaced dir/a b.txt';

test('remote file names: literal backslash vs subpath, quotes/newlines', { skip }, async (t) => {
  assert.ok(USER !== '', 'DSH_RW_TEST_SSH_USER is required');
  assert.ok(KEY !== '', 'DSH_RW_TEST_SSH_KEY is required');
  process.env.DSH_SSH_REMOTE_ROOT = path.join(os.tmpdir(), 'dsh-rw-names-placeholders');

  const cfg = {
    id: 'dsh-rw-names',
    host: HOST,
    port: PORT,
    user: USER,
    auth: { type: 'key', privateKeyPath: KEY },
    acceptNew: true,
    knownHostsPath: path.join(os.tmpdir(), 'dsh-rw-names-known-hosts'),
  };
  const pool = new SshPool({ getHost: () => cfg });
  const conn = await pool.acquire(cfg);
  let root = '';
  t.after(async () => {
    try { if (root !== '') await conn.exec('rm -rf ' + shellQuoteSingle(root), { timeoutMs: 10000 }); } catch { /* best effort */ }
    try { await pool.dispose?.(); } catch { /* best effort */ }
  });

  // Isolated remote directory (created over SSH, not the local checkout).
  const made = await conn.exec('mktemp -d /tmp/dsh-rw-file-names.XXXXXX', { timeoutMs: 10000 });
  assert.equal(made.code, 0, made.stderr);
  root = String(made.stdout).trim();
  assert.match(root, /^\/tmp\/dsh-rw-file-names\./);

  const files = [
    [BACKSLASH_NAME, 'BACKSLASH'],
    [SUBPATH_NAME, 'SUBPATH'],
    [QUOTE_NAME, 'QUOTE'],
    [NEWLINE_NAME, 'NEWLINE'],
    [PLAIN_NAME, 'PLAIN'],
    [SPACED_FILE, 'SPACED'],
  ];
  const script = ['mkdir -p ' + shellQuoteSingle(path.posix.join(root, 'alpha'))]
    .concat(['mkdir -p ' + shellQuoteSingle(path.posix.join(root, SPACED_DIR))])
    .concat(files.map(([name, content]) => 'printf %s ' + shellQuoteSingle(content)
      + ' > ' + shellQuoteSingle(path.posix.join(root, name))))
    .join(' && ');
  const built = await conn.exec(script, { timeoutMs: 15000 });
  assert.equal(built.code, 0, built.stderr);

  // 1) SFTP sees the two distinct entries, with the backslash preserved.
  const fs = await conn.fs();
  const entries = await fs.listDir(root);
  const names = entries.map((entry) => entry.name);
  assert.ok(names.includes(BACKSLASH_NAME), 'literal backslash name is listed');
  assert.ok(names.includes('alpha'), 'real subdirectory is listed');
  assert.ok(names.includes(QUOTE_NAME));
  assert.ok(names.includes(NEWLINE_NAME));
  assert.ok(names.includes(PLAIN_NAME));

  // 2) The read path the model/tool uses resolves each spelling to its own file.
  const placeholder = mapRemoteToLocal('host-1', root);
  const literalPath = resolveRemotePath(BACKSLASH_NAME, root, placeholder);
  assert.equal(literalPath, path.posix.join(root, BACKSLASH_NAME));
  assert.equal(await fs.readText(literalPath), 'BACKSLASH');
  const subPath = resolveRemotePath(SUBPATH_NAME, root, placeholder);
  assert.equal(subPath, path.posix.join(root, SUBPATH_NAME));
  assert.equal(await fs.readText(subPath), 'SUBPATH');
  assert.equal(await fs.readText(resolveRemotePath(SPACED_FILE, root, placeholder)), 'SPACED');

  // 3) The host @ candidate bridge must offer the literal name, not the subpath,
  //    and must omit the names the host grammar cannot spell.
  const original = async () => [];
  const service = {
    config: { maxResults: 50, maxEntries: 500, excludedDirectories: ['.git', 'node_modules'] },
    list: original,
  };
  installFileReferences(service, pool, {});
  const agent = { session: { header: { cwd: placeholder } } };

  const rootRows = await service.list(agent, '', undefined);
  const rootPaths = rootRows.map((row) => row.path);
  assert.ok(rootPaths.includes(BACKSLASH_NAME), 'root candidate keeps the literal backslash');
  assert.ok(rootPaths.includes('alpha'), 'real subdirectory is a candidate');
  assert.ok(rootPaths.includes(PLAIN_NAME));
  assert.ok(rootPaths.includes(SPACED_DIR));
  assert.equal(rootPaths.includes(QUOTE_NAME), false, 'quote name is not offered by @');
  assert.equal(rootPaths.includes(NEWLINE_NAME), false, 'newline name is not offered by @');
  assert.equal(rootPaths.includes(SUBPATH_NAME), false, 'subpath must not replace the literal name');

  const literalRows = await service.list(agent, 'alpha\\beta', undefined);
  assert.deepEqual(literalRows.map((row) => row.path), [BACKSLASH_NAME]);
  const subRows = await service.list(agent, 'alpha/', undefined);
  assert.deepEqual(subRows.map((row) => row.path), [SUBPATH_NAME]);
  assert.equal(isRepresentableReferencePath(QUOTE_NAME), false);
  assert.equal(isRepresentableReferencePath(NEWLINE_NAME), false);
  assert.equal(isRepresentableReferencePath(BACKSLASH_NAME), true);

  // 4) End-to-end: the candidate path, when read like the model would, returns
  //    the literal file's bytes — never the same-looking subpath file.
  const candidatePath = literalRows[0].path;
  const candidateRead = await fs.readText(resolveRemotePath(candidatePath, root, placeholder));
  assert.equal(candidateRead, 'BACKSLASH');
  assert.equal(await fs.readText(resolveRemotePath(subRows[0].path, root, placeholder)), 'SUBPATH');

  // 5) Regression guards for normal/spaced names and path containment.
  assert.deepEqual((await service.list(agent, 'pla', undefined)).map((row) => row.path), [PLAIN_NAME]);
  assert.deepEqual((await service.list(agent, 'spaced dir/', undefined)).map((row) => row.path), [SPACED_FILE]);
  assert.deepEqual(await service.list(agent, '../', undefined), []);
  assert.deepEqual(await service.list(agent, root + '/', undefined), []);
});
