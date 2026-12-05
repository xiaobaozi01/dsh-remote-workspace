// dsh-remote-workspace — authenticated streaming routes for large remote files.
// The browser sends/receives octet streams; no JSON/base64 and no whole-file
// buffering. Uploads write a hidden temp file and rename on success; downloads
// support HTTP Range for resumes.
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { posix } from 'node:path';
import {
  contentDisposition, isTransferId, normalizeRemoteDir, parseRangeHeader,
  sanitizeTransferName, uniqueTransferName,
} from './paths.js';
import { redactRemoteDetail } from '../files/errors.js';

export const TRANSFER_UPLOAD_PATH = '/api/remote-workspace/transfer/upload';
export const TRANSFER_DOWNLOAD_PATH = '/api/remote-workspace/transfer/download';
export const TRANSFER_UPLOAD_STATUS_PATH = '/api/remote-workspace/transfer/upload-status';
export const TRANSFER_UPLOAD_CANCEL_PATH = '/api/remote-workspace/transfer/upload-cancel';
export const TRANSFER_UPLOAD_ROUTE = 'api/remote-workspace/transfer/upload';
export const TRANSFER_DOWNLOAD_ROUTE = 'api/remote-workspace/transfer/download';
export const TRANSFER_UPLOAD_STATUS_ROUTE = 'api/remote-workspace/transfer/upload-status';
export const TRANSFER_UPLOAD_CANCEL_ROUTE = 'api/remote-workspace/transfer/upload-cancel';

function json(status, value) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function transferError(status, code, message, extra = {}) {
  return json(status, { ok: false, error: { code, message }, ...extra });
}

/**
 * Structured transfer failure: operation + failing phase + source/target path +
 * symbolic code + retry policy. Kept alongside the legacy error body fields so
 * both the transfer panel and the batched-item view can consume it.
 */
function transferFailure(status, info) {
  const {
    code, message, operation = 'transfer', stage = 'transfer', path = '',
    source = '', target = '', extra = {}, retry = {},
  } = info;
  return json(status, {
    ok: false,
    error: { code, message },
    operation,
    stage,
    phase: stage,
    code,
    path,
    source,
    target,
    retryable: retry.manual !== false,
    detail: redactRemoteDetail(message),
    retry: {
      manual: retry.manual !== false,
      bypassCache: retry.bypassCache !== false,
      auto: retry.auto === true,
      verifyFirst: retry.verifyFirst === true,
      renameFirst: retry.renameFirst === true,
    },
    ...extra,
  });
}

/** Accept several query spellings for the explicit-delivery upload mode. */
function isExclusiveUpload(url) {
  const value = (key) => String(url.searchParams.get(key) ?? '').trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(value('exclusive'))) return true;
  if (['1', 'true', 'yes', 'on'].includes(value('noOverwrite'))) return true;
  if (['1', 'true', 'yes', 'on'].includes(value('no-overwrite'))) return true;
  const mode = value('mode');
  return mode === 'exclusive' || mode === 'deliver' || mode === 'delivery';
}

/** Numeric mtime in epoch seconds (accepts milliseconds too); null when absent. */
function mtimeOf(url) {
  const raw = url.searchParams.get('mtime');
  if (raw == null || raw === '') return null;
  let n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n > 1e12) n = Math.floor(n / 1000);
  return Math.floor(n);
}

/** Optional octal permission bits for the post-publish attribute step. */
function permOf(url) {
  const raw = url.searchParams.get('perm');
  if (raw == null || raw === '') return null;
  const n = Number.parseInt(raw, 8);
  if (!Number.isInteger(n) || n < 0 || n > 0o7777) return null;
  return n;
}

function sftpStatusOf(err) {
  const n = Number(err && (err.sftpStatus ?? err.code));
  return Number.isInteger(n) && n >= 0 && n <= 8 ? n : null;
}

function isTargetExists(err) {
  const text = String((err && err.message) || '');
  return (err && (err.code === 'TARGET_EXISTS' || err.code === 'EEXIST' || err.reason === 'exists'))
    || /target-exists|already exists|file exists/i.test(text);
}

/** Best-effort exclusive publish: real wrappers provide renameExclusive; test
 * doubles that only expose stat+rename still get a server-side existence guard
 * (never a client-side stat). Capability-less backends are refused. */
async function publishExclusive(fs, tempPath, finalPath) {
  if (typeof fs.renameExclusive === 'function') {
    await fs.renameExclusive(tempPath, finalPath);
    return;
  }
  if (typeof fs.stat !== 'function' || typeof fs.rename !== 'function') {
    const err = new Error('remote file backend cannot publish without overwriting');
    err.code = 'EXCLUSIVE_UNSUPPORTED';
    throw err;
  }
  const existing = await fs.stat(finalPath);
  if (existing) {
    const err = new Error('target exists');
    err.code = 'TARGET_EXISTS';
    err.reason = 'exists';
    throw err;
  }
  await fs.rename(tempPath, finalPath);
}

/** Apply timestamp/permission hints after the content landed; failures become warnings. */
async function applyAttributes(fs, path, url) {
  const warnings = [];
  const mtime = mtimeOf(url);
  if (mtime !== null) {
    if (typeof fs.utimes !== 'function') {
      warnings.push({ code: 'mtime-not-preserved', stage: 'attribute', message: 'the remote backend cannot set timestamps; modified time was not preserved' });
    } else {
      try {
        await fs.utimes(path, mtime, mtime);
      } catch (err) {
        warnings.push({ code: 'mtime-not-preserved', stage: 'attribute', message: 'modified time was not preserved: ' + (err instanceof Error ? err.message : String(err)) });
      }
    }
  }
  const perm = permOf(url);
  if (perm !== null) {
    if (typeof fs.chmod !== 'function') {
      warnings.push({ code: 'permission-not-preserved', stage: 'attribute', message: 'the remote backend cannot set permissions; mode was not preserved' });
    } else {
      try {
        await fs.chmod(path, perm);
      } catch (err) {
        warnings.push({ code: 'permission-not-preserved', stage: 'attribute', message: 'permissions were not preserved: ' + (err instanceof Error ? err.message : String(err)) });
      }
    }
  }
  return warnings;
}

function remotePathOf(value) {
  const text = String(value == null ? '' : value).trim();
  if (text === '' || !posix.isAbsolute(text) || text.includes('\u0000')) return null;
  const normalized = posix.normalize(text);
  return posix.isAbsolute(normalized) ? normalized : null;
}

function uploadTempName(uploadId) {
  return '.dsh-upload-' + uploadId + '.part';
}

async function acquireFor(svc, hostId) {
  const cfg = svc.getHost(hostId);
  if (!cfg || typeof cfg !== 'object') return null;
  const conn = await svc.acquire({ ...cfg, id: hostId });
  return { conn, cfg };
}

/**
 * POST streaming upload. Query: hostId, dir, name, uploadId, offset?, keep?
 * The body is the exact byte range starting at offset.
 */
export async function handleUploadRequest(request, svc) {
  if (request.method !== 'POST') return transferError(405, 'method-not-allowed', 'POST required');
  const url = new URL(request.url);
  const hostId = url.searchParams.get('hostId') ?? '';
  const dir = normalizeRemoteDir(url.searchParams.get('dir'));
  const rawName = String(url.searchParams.get('name') ?? '').trim();
  const name = sanitizeTransferName(rawName);
  const uploadId = url.searchParams.get('uploadId') ?? '';
  const offset = Number(url.searchParams.get('offset') ?? '0');
  const keep = url.searchParams.get('keep') === '1';
  const exclusive = isExclusiveUpload(url);
  if (hostId === '') return transferError(400, 'host-required', 'hostId is required');
  if (dir === null) return transferError(400, 'dir-invalid', 'dir must be an absolute remote path');
  if (exclusive && rawName === '') return transferError(400, 'name-required', 'an explicit file name is required for delivery');
  if (!isTransferId(uploadId)) return transferError(400, 'upload-id-invalid', 'uploadId must be a UUID');
  if (!Number.isSafeInteger(offset) || offset < 0) return transferError(400, 'offset-invalid', 'offset must be a non-negative integer');
  if (request.body === null) return transferError(400, 'body-required', 'request body is required');
  const acquired = await acquireFor(svc, hostId);
  if (acquired === null) return transferError(404, 'host-not-found', 'host is not configured');
  const { conn, cfg } = acquired;
  const tempPath = posix.join(dir, uploadTempName(uploadId));
  const finalPath = posix.join(dir, name);
  let stage = 'write';
  try {
    const fs = await conn.fs();
    if (typeof fs.createWriteStream !== 'function') {
      return transferFailure(501, {
        code: 'channel-unsupported',
        message: 'the remote file backend cannot stream uploads on this channel',
        operation: 'upload', stage: 'write', path: finalPath, target: finalPath,
        extra: { uploaded: offset, name, exclusive, account: cfg.user || '' },
        retry: { manual: false },
      });
    }
    // Explicit delivery publishes under exactly the requested name and rejects a
    // duplicate server-side. The guard runs before the body is consumed and the
    // final publish is the backend's exclusive rename, so a race still cannot
    // clobber an existing file.
    if (exclusive) {
      const existingTarget = await fs.stat(finalPath);
      if (existingTarget) {
        return transferFailure(409, {
          code: 'target-exists',
          message: 'a file named "' + name + '" already exists in the target directory',
          operation: 'upload', stage: 'create-target', path: finalPath, target: finalPath,
          extra: { uploaded: 0, name, exclusive: true, account: cfg.user || '' },
          retry: { manual: true, bypassCache: true, renameFirst: true },
        });
      }
    }
    const existing = await fs.stat(tempPath);
    if (offset > 0) {
      if (!existing || existing.size !== offset) {
        return transferError(409, 'offset-mismatch', 'remote partial size does not match offset', {
          uploaded: existing && typeof existing.size === 'number' ? existing.size : 0,
        });
      }
    } else if (existing) {
      await fs.unlink(tempPath);
    }
    const input = Readable.fromWeb(request.body);
    const output = fs.createWriteStream(tempPath, { flags: offset > 0 ? 'a' : 'w', mode: 0o600 });
    await pipeline(input, output, { signal: request.signal });
    stage = 'publish';
    let finalName = name;
    if (exclusive) {
      await publishExclusive(fs, tempPath, finalPath);
    } else {
      const entries = await fs.listDir(dir);
      finalName = uniqueTransferName(name, entries.map((entry) => entry.name));
      await fs.rename(tempPath, posix.join(dir, finalName));
    }
    const publishedPath = posix.join(dir, finalName);
    stage = 'attribute';
    const warnings = await applyAttributes(fs, publishedPath, url);
    const uploaded = (await fs.stat(publishedPath))?.size;
    return json(200, {
      ok: true,
      path: publishedPath,
      name: finalName,
      bytes: uploaded,
      exclusive,
      warnings,
      attributeWarning: warnings.length > 0 ? warnings[0] : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const fs = await Promise.resolve(conn.fs()).catch(() => null);
    const targetExists = exclusive && isTargetExists(err);
    if (targetExists) {
      try { await fs?.unlink(tempPath); } catch { /* best effort */ }
      return transferFailure(409, {
        code: 'target-exists',
        message: 'a file named "' + name + '" already exists in the target directory',
        operation: 'upload', stage: 'create-target', path: finalPath, target: finalPath,
        extra: { uploaded: 0, name, exclusive: true, account: cfg.user || '' },
        retry: { manual: true, bypassCache: true, renameFirst: true },
      });
    }
    if (request.signal.aborted && !keep) {
      try { await fs?.unlink(tempPath); } catch { /* best effort */ }
    }
    if (err && err.code === 'EXCLUSIVE_UNSUPPORTED') {
      return transferFailure(501, {
        code: 'exclusive-unsupported',
        message: 'this remote backend cannot publish without a client-side overwrite; the target was not touched',
        operation: 'upload', stage: 'create-target', path: finalPath, target: finalPath,
        extra: { uploaded: offset, name, exclusive: true, account: cfg.user || '' },
        retry: { manual: false },
      });
    }
    const status = sftpStatusOf(err);
    const permissionLike = status === 3 || /permission denied|not permitted|access denied|EACCES|EPERM/i.test(message);
    const connectionLike = /Not connected|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|socket hang up|connection (?:lost|closed)|ssh.*closed/i.test(message);
    if (permissionLike) {
      return transferFailure(403, {
        code: 'permission-denied',
        message,
        operation: 'upload', stage, path: finalPath, target: finalPath,
        extra: { uploaded: offset, name, exclusive, account: cfg.user || '' },
        retry: { manual: true, bypassCache: true },
      });
    }
    if (connectionLike) {
      return transferFailure(502, {
        code: 'connection-lost',
        message,
        operation: 'upload', stage, path: finalPath, target: finalPath,
        extra: { uploaded: offset, name, exclusive, account: cfg.user || '' },
        retry: { manual: true, bypassCache: true, verifyFirst: true },
      });
    }
    const code = status === 4 ? 'sftp-failure' : 'upload-failed';
    return transferFailure(500, {
      code,
      message,
      operation: 'upload', stage, path: finalPath, target: finalPath,
      extra: { uploaded: offset, name, exclusive, account: cfg.user || '' },
      retry: { manual: true, bypassCache: true, verifyFirst: connectionLike },
    });
  } finally {
    svc.release(conn);
  }
}

function uploadQuery(request) {
  const url = new URL(request.url);
  const hostId = url.searchParams.get('hostId') ?? '';
  const dir = normalizeRemoteDir(url.searchParams.get('dir'));
  const uploadId = url.searchParams.get('uploadId') ?? '';
  if (hostId === '') return { error: transferError(400, 'host-required', 'hostId is required') };
  if (dir === null) return { error: transferError(400, 'dir-invalid', 'dir must be an absolute remote path') };
  if (!isTransferId(uploadId)) return { error: transferError(400, 'upload-id-invalid', 'uploadId must be a UUID') };
  return { hostId, dir, uploadId };
}

/** GET upload-status: current temp-file size for pause/resume. */
export async function handleUploadStatusRequest(request, svc) {
  const q = uploadQuery(request);
  if (q.error) return q.error;
  const url = new URL(request.url);
  const rawName = String(url.searchParams.get('name') ?? '').trim();
  const name = rawName === '' ? '' : sanitizeTransferName(rawName);
  const totalRaw = Number(url.searchParams.get('total'));
  const total = Number.isFinite(totalRaw) && totalRaw >= 0 ? totalRaw : null;
  // `since` (epoch ms) and `exclusive` make the "was the body already published?"
  // check safe: only a file modified after this upload started counts, and an
  // exclusive delivery only ever publishes the exact requested name.
  const sinceRaw = Number(url.searchParams.get('since'));
  const since = Number.isFinite(sinceRaw) && sinceRaw > 0 ? sinceRaw : null;
  const exclusive = isExclusiveUpload(url);
  const expectedMtimeRaw = Number(url.searchParams.get('mtime'));
  const expectedMtime = Number.isFinite(expectedMtimeRaw) && expectedMtimeRaw > 0 ? expectedMtimeRaw : null;
  const acquired = await acquireFor(svc, q.hostId);
  if (acquired === null) return transferError(404, 'host-not-found', 'host is not configured');
  const { conn } = acquired;
  try {
    const fs = await conn.fs();
    const temp = await fs.stat(posix.join(q.dir, uploadTempName(q.uploadId)));
    if (temp && typeof temp.size === 'number') {
      return json(200, { ok: true, uploaded: temp.size, final: false });
    }
    // The body may have been published before the connection dropped. Verify the
    // server-side result first so a resumed upload cannot duplicate or overwrite
    // an already-completed file.
    if (name !== '') {
      const published = await findPublishedUpload(fs, q.dir, name, total, { since, exclusive, expectedMtime });
      if (published !== null) {
        return json(200, { ok: true, uploaded: published.size, final: true, path: published.path, name: published.name });
      }
    }
    return json(200, { ok: true, uploaded: 0, final: false });
  } catch (err) {
    return transferError(500, 'status-failed', err instanceof Error ? err.message : String(err));
  } finally {
    svc.release(conn);
  }
}

/** Locate an already-published upload (exact name, then the " (n)" variants). */
async function findPublishedUpload(fs, dir, name, total, options = {}) {
  const since = options.since == null ? null : Number(options.since);
  const exclusive = options.exclusive === true;
  const expectedMtime = options.expectedMtime == null ? null : Number(options.expectedMtime);
  const candidateExists = async (candidate) => {
    const stat = await fs.stat(posix.join(dir, candidate));
    if (!stat || stat.type === 'directory') return null;
    if (total !== null && typeof stat.size === 'number' && stat.size !== total) return null;
    // A pre-existing same-name file must not be mistaken for a published upload.
    // A preserved source mtime is expected to be older than `since`, so it is
    // accepted when it matches the client's file timestamp.
    const mtimeMatches = expectedMtime !== null && typeof stat.mtime === 'number'
      && Math.abs(stat.mtime * 1000 - expectedMtime) < 2000;
    if (!mtimeMatches && since !== null && typeof stat.mtime === 'number' && stat.mtime * 1000 < since - 2000) return null;
    return { name: candidate, path: posix.join(dir, candidate), size: typeof stat.size === 'number' ? stat.size : 0 };
  };
  const exact = await candidateExists(name);
  if (exact) return exact;
  if (exclusive) return null;
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let n = 1; n <= 50; n += 1) {
    const found = await candidateExists(stem + ' (' + n + ')' + ext);
    if (found) return found;
  }
  return null;
}

/** POST upload-cancel: remove the temp file left by a paused/failed upload. */
export async function handleUploadCancelRequest(request, svc) {
  const q = uploadQuery(request);
  if (q.error) return q.error;
  const acquired = await acquireFor(svc, q.hostId);
  if (acquired === null) return transferError(404, 'host-not-found', 'host is not configured');
  const { conn } = acquired;
  try {
    const fs = await conn.fs();
    const temp = posix.join(q.dir, uploadTempName(q.uploadId));
    const exists = await fs.stat(temp);
    if (exists) await fs.unlink(temp);
    return json(200, { ok: true });
  } catch (err) {
    return transferError(500, 'cancel-failed', err instanceof Error ? err.message : String(err));
  } finally {
    svc.release(conn);
  }
}

/** Classify a download failure into the structured transfer response. */
function downloadFailureResponse(err, remotePath) {
  const message = err instanceof Error ? err.message : String(err);
  const status = sftpStatusOf(err);
  const permissionLike = status === 3 || /permission denied|not permitted|access denied|EACCES|EPERM/i.test(message);
  const connectionLike = status === 6 || status === 7
    || /not connected|econnreset|econnrefused|etimedout|enotfound|socket hang up|connection (?:lost|closed)|ssh.*closed/i.test(message);
  const unsupportedLike = status === 8 || /not supported|unsupported|ENOTSUP|EOPNOTSUPP/i.test(message);
  if (permissionLike) {
    return transferFailure(403, {
      code: 'permission-denied', message, operation: 'download', stage: 'read',
      path: remotePath, target: remotePath, retry: { manual: true, bypassCache: true },
    });
  }
  if (unsupportedLike) {
    return transferFailure(501, {
      code: 'channel-unsupported', message, operation: 'download', stage: 'read',
      path: remotePath, target: remotePath, retry: { manual: false },
    });
  }
  if (connectionLike) {
    return transferFailure(502, {
      code: 'connection-lost', message, operation: 'download', stage: 'read',
      path: remotePath, target: remotePath, retry: { manual: true, bypassCache: true, verifyFirst: true },
    });
  }
  return transferFailure(500, {
    code: status === 4 ? 'sftp-failure' : 'download-failed', message,
    operation: 'download', stage: 'read', path: remotePath, target: remotePath,
    retry: { manual: true, bypassCache: true },
  });
}

/**
 * GET streaming download. Query: hostId, remotePath. Supports a single Range.
 */
export async function handleDownloadRequest(request, svc) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return transferError(405, 'method-not-allowed', 'GET required');
  const url = new URL(request.url);
  const hostId = url.searchParams.get('hostId') ?? '';
  const remotePath = remotePathOf(url.searchParams.get('remotePath'));
  if (hostId === '') return transferError(400, 'host-required', 'hostId is required');
  if (remotePath === null) return transferError(400, 'path-invalid', 'remotePath must be an absolute path');
  const acquired = await acquireFor(svc, hostId);
  if (acquired === null) return transferError(404, 'host-not-found', 'host is not configured');
  const { conn } = acquired;
  let released = false;
  const release = () => { if (!released) { released = true; svc.release(conn); } };
  try {
    const fs = await conn.fs();
    const stat = await fs.stat(remotePath);
    if (!stat || stat.type !== 'file' || typeof stat.size !== 'number') {
      release();
      return transferFailure(404, {
        code: 'file-not-found', message: 'remote file not found or not a regular file',
        operation: 'download', stage: 'read', path: remotePath, target: remotePath,
        retry: { manual: false },
      });
    }
    const range = parseRangeHeader(request.headers.get('range'), stat.size);
    if (range === 'invalid') {
      release();
      return new Response(null, { status: 416, headers: { 'content-range': 'bytes */' + stat.size, 'cache-control': 'no-store' } });
    }
    const start = range === null ? 0 : range.start;
    const end = range === null ? Math.max(0, stat.size - 1) : range.end;
    const length = stat.size === 0 ? 0 : end - start + 1;
    const headers = {
      'content-type': 'application/octet-stream',
      'content-length': String(length),
      'accept-ranges': 'bytes',
      'cache-control': 'no-store',
      'content-disposition': contentDisposition(remotePath.slice(remotePath.lastIndexOf('/') + 1)),
    };
    if (range !== null) headers['content-range'] = 'bytes ' + start + '-' + end + '/' + stat.size;
    if (request.method === 'HEAD' || stat.size === 0) {
      release();
      return new Response(null, { status: range === null ? 200 : 206, headers });
    }
    if (typeof fs.createReadStream !== 'function') {
      release();
      return transferFailure(501, {
        code: 'channel-unsupported',
        message: 'the remote file backend cannot stream downloads on this channel',
        operation: 'download', stage: 'read', path: remotePath, target: remotePath,
        retry: { manual: false },
      });
    }
    // Actual-read preflight on the same backend/channel as the preview. A stat
    // alone succeeds for a mode-0000 file; this makes the download fail with the
    // real permission status before any 200/headers are sent.
    if (length > 0 && typeof fs.readBytes === 'function') {
      try {
        await fs.readBytes(remotePath, { offset: start, length: 1 });
      } catch (err) {
        release();
        return downloadFailureResponse(err, remotePath);
      }
    }
    const nodeStream = fs.createReadStream(remotePath, { start, end });
    nodeStream.once('close', release);
    nodeStream.once('error', release);
    request.signal.addEventListener('abort', () => {
      try { nodeStream.destroy(); } catch { /* noop */ }
    }, { once: true });
    return new Response(Readable.toWeb(nodeStream), {
      status: range === null ? 200 : 206,
      headers,
    });
  } catch (err) {
    release();
    return downloadFailureResponse(err, remotePath);
  }
}

/** Register exact streaming routes on the authenticated DSH connection. */
export function installTransferRoutes(ctx, svc) {
  ctx.inject(['connection'], (scope) => {
    const connection = scope.connection;
    if (!connection || !connection.fetch || typeof connection.fetch.register !== 'function') return;
    const disposers = [];
    try {
      disposers.push(connection.fetch.register({
        path: TRANSFER_UPLOAD_PATH,
        methods: ['POST'],
        requestBody: 'streaming',
        fetch: (request) => handleUploadRequest(request, svc),
      }));
      disposers.push(connection.fetch.register({
        path: TRANSFER_DOWNLOAD_PATH,
        methods: ['GET', 'HEAD'],
        requestBody: 'buffered',
        fetch: (request) => handleDownloadRequest(request, svc),
      }));
      disposers.push(connection.fetch.register({
        path: TRANSFER_UPLOAD_STATUS_PATH,
        methods: ['GET'],
        requestBody: 'buffered',
        fetch: (request) => handleUploadStatusRequest(request, svc),
      }));
      disposers.push(connection.fetch.register({
        path: TRANSFER_UPLOAD_CANCEL_PATH,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: (request) => handleUploadCancelRequest(request, svc),
      }));
    } catch (err) {
      scope.logger?.warn?.('[dsh-remote-workspace] transfer routes unavailable: ' + (err?.message ?? String(err)));
    }
    scope.effect(() => () => { for (const dispose of disposers) { try { dispose(); } catch { /* noop */ } } }, 'dsh-remote-workspace: transfer routes');
  });
}
