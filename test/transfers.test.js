import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Writable, Readable } from 'node:stream';
import { posix } from 'node:path';
import {
  contentDisposition, isTransferId, normalizeRemoteDir, parseRangeHeader,
  sanitizeTransferName, uniqueTransferName,
} from '../src/transfers/paths.js';
import { handleDownloadRequest, handleUploadRequest, handleUploadStatusRequest, handleUploadCancelRequest, installTransferRoutes } from '../src/transfers/routes.js';

const UUID = '11111111-1111-4111-8111-111111111111';

test('transfer paths: sanitize, unique, traversal, range', () => {
  assert.equal(sanitizeTransferName('../etc/passwd'), '.._etc_passwd');
  assert.equal(uniqueTransferName('a.tar.gz', ['a.tar.gz']), 'a.tar (1).gz');
  assert.equal(normalizeRemoteDir('/data/work/'), '/data/work');
  assert.equal(normalizeRemoteDir('data/work'), null);
  assert.equal(parseRangeHeader(null, 100), null);
  assert.deepEqual(parseRangeHeader('bytes=10-19', 100), { start: 10, end: 19 });
  assert.deepEqual(parseRangeHeader('bytes=-10', 100), { start: 90, end: 99 });
  assert.equal(parseRangeHeader('bytes=100-', 100), 'invalid');
  assert.match(contentDisposition('a b.txt'), /filename\*=UTF-8''a%20b\.txt/);
  assert.equal(isTransferId(UUID), true);
  assert.equal(isTransferId('nope'), false);
});

function fakeFs({ files = {}, reads = {} } = {}) {
  const state = { files: new Map(), renamed: [], unlinked: [], writes: [] };
  for (const [p, v] of Object.entries(files)) state.files.set(p, Buffer.from(v));
  return {
    _state: state,
    async stat(p) {
      if (state.files.has(p)) return { type: 'file', size: state.files.get(p).length };
      if (Object.prototype.hasOwnProperty.call(files, p)) return { type: 'file', size: Buffer.from(files[p]).length };
      return undefined;
    },
    async unlink(p) { state.unlinked.push(p); state.files.delete(p); },
    async listDir() { return Array.from(state.files.keys()).map((p) => ({ name: p.slice(p.lastIndexOf('/') + 1) })); },
    createWriteStream(p, options = {}) {
      const chunks = [];
      const out = new Writable({ write(chunk, _enc, cb) { chunks.push(Buffer.from(chunk)); cb(); } });
      out.on('finish', () => {
        const base = options.flags === 'a' ? (state.files.get(p) ?? Buffer.alloc(0)) : Buffer.alloc(0);
        state.files.set(p, Buffer.concat([base, ...chunks]));
        state.writes.push({ path: p, bytes: Buffer.concat(chunks).length });
      });
      return out;
    },
    async rename(from, to) {
      state.renamed.push([from, to]);
      state.files.set(to, state.files.get(from));
      state.files.delete(from);
    },
    createReadStream(p, opts) {
      const data = reads[p] ?? state.files.get(p) ?? Buffer.alloc(0);
      const start = opts?.start ?? 0;
      const end = opts?.end ?? data.length - 1;
      return Readable.from([data.subarray(start, end + 1)]);
    },
  };
}

function fakeSvc(fs) {
  const conn = { fs: async () => fs };
  return {
    getHost: (id) => (id === 'h1' ? { id: 'h1', host: 'h', port: 22, user: 'u', auth: { type: 'key' } } : undefined),
    acquire: async () => conn,
    release: () => {},
  };
}

test('upload route streams body to temp, renames, returns final name', async () => {
  const fs = fakeFs({ files: { '/data/existing.txt': 'x' } });
  const svc = fakeSvc(fs);
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode('hello ')); controller.enqueue(new TextEncoder().encode('world')); controller.close(); },
  });
  const req = new Request('http://x/api/remote-workspace/transfer/upload?hostId=h1&dir=%2Fdata&name=hello.txt&uploadId=' + UUID + '&offset=0', {
    method: 'POST', body: stream, duplex: 'half',
  });
  const response = await handleUploadRequest(req, svc);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.name, 'hello.txt');
  assert.equal(fs._state.files.get('/data/hello.txt').toString(), 'hello world');
  assert.equal(fs._state.renamed.length, 1);
});

test('upload route resumes at a matching offset and rejects a mismatch', async () => {
  const fs = fakeFs({ files: { ['/data/.dsh-upload-' + UUID + '.part']: 'hello ' } });
  const svc = fakeSvc(fs);
  const make = (offset) => new Request('http://x/api/remote-workspace/transfer/upload?hostId=h1&dir=%2Fdata&name=resume.txt&uploadId=' + UUID + '&offset=' + offset, {
    method: 'POST', body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('world')); c.close(); } }), duplex: 'half',
  });
  const bad = await handleUploadRequest(make(99), svc);
  assert.equal(bad.status, 409);
  const ok = await handleUploadRequest(make(6), svc);
  assert.equal(ok.status, 200);
  assert.equal(fs._state.files.get('/data/resume.txt').toString(), 'hello world');
});

test('download route supports Range and returns the requested bytes', async () => {
  const data = Buffer.from('0123456789');
  const fs = fakeFs({ files: { '/data/a.bin': data } });
  const svc = fakeSvc(fs);
  const response = await handleDownloadRequest(new Request('http://x/api/remote-workspace/transfer/download?hostId=h1&remotePath=%2Fdata%2Fa.bin', {
    headers: { range: 'bytes=2-5' },
  }), svc);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get('content-length'), '4');
  assert.equal(response.headers.get('content-range'), 'bytes 2-5/10');
  const text = Buffer.from(await response.arrayBuffer()).toString();
  assert.equal(text, '2345');
});

test('download route rejects a non-absolute path', async () => {
  const svc = fakeSvc(fakeFs());
  const response = await handleDownloadRequest(new Request('http://x/api/remote-workspace/transfer/download?hostId=h1&remotePath=relative'), svc);
  assert.equal(response.status, 400);
});


test('installTransferRoutes registers exact streaming upload/download routes', () => {
  const routes = [];
  const ctx = {
    inject: (deps, fn) => fn({
      connection: { fetch: { register: (route) => { routes.push(route); return async () => {}; } } },
      logger: { warn: () => {} },
      effect: (fn) => fn(),
    }),
  };
  installTransferRoutes(ctx, {});
  assert.deepEqual(routes.map((r) => r.path), [
    '/api/remote-workspace/transfer/upload',
    '/api/remote-workspace/transfer/download',
    '/api/remote-workspace/transfer/upload-status',
    '/api/remote-workspace/transfer/upload-cancel',
  ]);
  assert.deepEqual(routes[0].methods, ['POST']);
  assert.equal(routes[0].requestBody, 'streaming');
  assert.deepEqual(routes[1].methods, ['GET', 'HEAD']);
});


test('upload-status and upload-cancel use the same temp path', async () => {
  const fs = fakeFs({ files: { ['/data/.dsh-upload-' + UUID + '.part']: 'hello ' } });
  const svc = fakeSvc(fs);
  const q = '?hostId=h1&dir=%2Fdata&uploadId=' + UUID;
  const status = await handleUploadStatusRequest(new Request('http://x/api/remote-workspace/transfer/upload-status' + q), svc);
  assert.equal(status.status, 200);
  assert.equal((await status.json()).uploaded, 6);
  const cancel = await handleUploadCancelRequest(new Request('http://x/api/remote-workspace/transfer/upload-cancel' + q, { method: 'POST' }), svc);
  assert.equal(cancel.status, 200);
  assert.equal(fs._state.files.has('/data/.dsh-upload-' + UUID + '.part'), false);
});

test('exclusive delivery rejects a same-name target server-side and keeps the original', async () => {
  const fs = fakeFs({ files: { '/data/out.txt': 'original' } });
  const svc = fakeSvc(fs);
  const req = new Request('http://x/api/remote-workspace/transfer/upload?hostId=h1&dir=%2Fdata&name=out.txt&uploadId=' + UUID + '&offset=0&exclusive=1', {
    method: 'POST',
    body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('replacement')); c.close(); } }),
    duplex: 'half',
  });
  const response = await handleUploadRequest(req, svc);
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.code, 'target-exists');
  assert.equal(body.operation, 'upload');
  assert.equal(body.stage, 'create-target');
  assert.equal(body.exclusive, true);
  assert.equal(fs._state.files.get('/data/out.txt').toString(), 'original');
  assert.equal([...fs._state.files.keys()].some((p) => p.includes('.dsh-upload-')), false);
});

test('exclusive delivery publishes a new name without listing the target directory', async () => {
  const fs = fakeFs();
  const svc = fakeSvc(fs);
  const req = new Request('http://x/api/remote-workspace/transfer/upload?hostId=h1&dir=%2Fdata&name=report.txt&uploadId=' + UUID + '&offset=0&exclusive=1', {
    method: 'POST',
    body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('report')); c.close(); } }),
    duplex: 'half',
  });
  const response = await handleUploadRequest(req, svc);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.name, 'report.txt');
  assert.equal(body.exclusive, true);
  assert.equal(fs._state.files.get('/data/report.txt').toString(), 'report');
});

test('attribute failures after a successful write are warnings, not a failed upload', async () => {
  const fs = fakeFs();
  fs.chmod = async () => { const err = new Error('chmod: Operation not permitted'); err.code = 3; throw err; };
  fs.utimes = async () => { throw new Error('utimes: not supported'); };
  const svc = fakeSvc(fs);
  const req = new Request('http://x/api/remote-workspace/transfer/upload?hostId=h1&dir=%2Fdata&name=warn.txt&uploadId=' + UUID + '&offset=0&perm=644&mtime=1700000000', {
    method: 'POST',
    body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('content')); c.close(); } }),
    duplex: 'half',
  });
  const response = await handleUploadRequest(req, svc);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.warnings.length, 2);
  assert.equal(body.warnings[0].code, 'mtime-not-preserved');
  assert.equal(body.warnings[1].code, 'permission-not-preserved');
  assert.equal(body.attributeWarning.code, 'mtime-not-preserved');
  assert.equal(fs._state.files.get('/data/warn.txt').toString(), 'content');
});

test('upload status confirms an already-published body before a resume retries', async () => {
  const fs = fakeFs({ files: { '/data/report.txt': 'report' } });
  const svc = fakeSvc(fs);
  const response = await handleUploadStatusRequest(new Request('http://x/api/remote-workspace/transfer/upload-status?hostId=h1&dir=%2Fdata&uploadId=' + UUID + '&name=report.txt&total=6'), svc);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.final, true);
  assert.equal(body.path, '/data/report.txt');
  assert.equal(body.uploaded, 6);
});

test('upload status does not mistake a pre-existing same-name file for this upload', async () => {
  const old = { type: 'file', size: 6, mtime: 1000 };
  const fs = { stat: async (p) => (p === '/data/report.txt' ? old : undefined) };
  const svc = fakeSvc(fs);
  const statusUrl = (query) => new Request('http://x/api/remote-workspace/transfer/upload-status?hostId=h1&dir=%2Fdata&uploadId=' + UUID + '&name=report.txt&total=6' + query);
  const stale = await (await handleUploadStatusRequest(statusUrl('&since=2000000000000&exclusive=1'), svc)).json();
  assert.equal(stale.final, false);
  const fresh = await (await handleUploadStatusRequest(statusUrl('&since=1000000&exclusive=1'), svc)).json();
  assert.equal(fresh.final, true);
});

test('exclusive upload status only accepts the exact requested name', async () => {
  const variant = { type: 'file', size: 6, mtime: Math.floor(Date.now() / 1000) };
  const fs = { stat: async (p) => (p === '/data/report (1).txt' ? variant : undefined) };
  const svc = fakeSvc(fs);
  const response = await handleUploadStatusRequest(new Request('http://x/api/remote-workspace/transfer/upload-status?hostId=h1&dir=%2Fdata&uploadId=' + UUID + '&name=report.txt&total=6&since=1000&exclusive=1'), svc);
  const body = await response.json();
  assert.equal(body.final, false);
});

test('exclusive delivery uses the backend exclusive rename and rejects a race without overwriting', async () => {
  const fs = fakeFs();
  fs.renameExclusive = async (from, to) => {
    // Simulate a competing writer landing between the pre-check and publish.
    fs._state.files.set(to, Buffer.from('raced'));
    const err = new Error('a file or folder with that name already exists');
    err.code = 'TARGET_EXISTS';
    err.reason = 'exists';
    throw err;
  };
  const svc = fakeSvc(fs);
  const req = new Request('http://x/api/remote-workspace/transfer/upload?hostId=h1&dir=%2Fdata&name=race.txt&uploadId=' + UUID + '&offset=0&exclusive=1', {
    method: 'POST',
    body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('mine')); c.close(); } }),
    duplex: 'half',
  });
  const response = await handleUploadRequest(req, svc);
  assert.equal(response.status, 409);
  const body = await response.json();
  assert.equal(body.code, 'target-exists');
  assert.equal(body.stage, 'create-target');
  assert.equal(fs._state.files.get('/data/race.txt').toString(), 'raced');
  assert.equal([...fs._state.files.keys()].some((p) => p.includes('.dsh-upload-')), false);
});

test('download performs an actual-read preflight and reports permission before streaming', async () => {
  const fs = fakeFs({ files: { '/data/secret.txt': 'secret' } });
  fs.readBytes = async () => {
    const err = new Error('/data/secret.txt: Permission denied');
    err.code = 3;
    throw err;
  };
  const svc = fakeSvc(fs);
  const response = await handleDownloadRequest(new Request('http://x/api/remote-workspace/transfer/download?hostId=h1&remotePath=%2Fdata%2Fsecret.txt'), svc);
  assert.equal(response.status, 403);
  const body = await response.json();
  assert.equal(body.code, 'permission-denied');
  assert.equal(body.operation, 'download');
  assert.equal(body.stage, 'read');
});

test('download reports an unsupported channel when the backend cannot stream', async () => {
  const fs = { stat: async () => ({ type: 'file', size: 10 }), readBytes: async () => Buffer.alloc(1) };
  const svc = fakeSvc(fs);
  const response = await handleDownloadRequest(new Request('http://x/api/remote-workspace/transfer/download?hostId=h1&remotePath=%2Fdata%2Fa.bin'), svc);
  assert.equal(response.status, 501);
  const body = await response.json();
  assert.equal(body.code, 'channel-unsupported');
});

test('upload reports an unsupported channel when the backend cannot stream writes', async () => {
  const fs = { stat: async () => undefined };
  const svc = fakeSvc(fs);
  const req = new Request('http://x/api/remote-workspace/transfer/upload?hostId=h1&dir=%2Fdata&name=a.txt&uploadId=' + UUID + '&offset=0', {
    method: 'POST',
    body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('x')); c.close(); } }),
    duplex: 'half',
  });
  const response = await handleUploadRequest(req, svc);
  assert.equal(response.status, 501);
  const body = await response.json();
  assert.equal(body.code, 'channel-unsupported');
});

test('upload status accepts an already-published file whose preserved mtime is old', async () => {
  const mtime = 1000; // epoch seconds; older than the upload start
  const fs = { stat: async (p) => (p === '/data/old.txt' ? { type: 'file', size: 6, mtime } : undefined) };
  const svc = fakeSvc(fs);
  const response = await handleUploadStatusRequest(new Request('http://x/api/remote-workspace/transfer/upload-status?hostId=h1&dir=%2Fdata&uploadId=' + UUID + '&name=old.txt&total=6&since=2000000000000&mtime=' + (mtime * 1000) + '&exclusive=1'), svc);
  const body = await response.json();
  assert.equal(body.final, true);
  assert.equal(body.path, '/data/old.txt');
});
