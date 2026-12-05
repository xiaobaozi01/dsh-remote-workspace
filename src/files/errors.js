// dsh-remote-workspace — classify remote errors so the UI can show an
// actionable sentence instead of a raw runtime message.
//
// Two layers live here:
//   1. remoteErrorKind() — the original, deliberately tiny classifier used by
//      the legacy error states (runtime / offline / other).
//   2. structuredRemoteError() — the unified per-operation error descriptor for
//      remote file, preview and transfer failures: operation + failing phase +
//      source/target path + symbolic code + retry policy + redacted detail.
//
// The descriptor is derived from the ACTUAL request (operation/path/account
// supplied by the caller) and from the actual failure (SshError.stage, SFTP
// status, Node errno), never from a permission guess based on rwx/owner/group.
// Those fields stay display-only in the Details card.
//
// A short-lived cache keyed by connection session + channel + path + operation
// keeps repeated UI polls from re-firing the same failing request. Reconnects,
// account switches and permission changes invalidate it; a manual retry bypasses
// it. The client bundle mirrors this module (it cannot import host ESM), so keep
// the two classifiers in sync.

const RUNTIME = /Client is not a constructor|ssh2 Client|SSH runtime unavailable|ssh runtime/i;
const OFFLINE = /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timed out|timeout|connect .* failed|network is unreachable|no route to host|connection refused|connection reset|socket hang up|Not connected|ECONNRESET|EPIPE|ssh.*closed|connection.*lost/i;
const PERMISSION = /SSH_FX_PERMISSION_DENIED|permission denied|not permitted|operation not permitted|access denied|\bEACCES\b|\bEPERM\b/i;
const SFTP_FAILURE = /\bSSH_FX_FAILURE\b|(?:^|[: ])Failure(?:$|[ (])/;
const NOT_FOUND = /SSH_FX_NO_SUCH_FILE|no such file|\bENOENT\b|not found/i;
const ALREADY_EXISTS = /already exists|file exists|SSH_FX_FILE_ALREADY_EXISTS|\bEEXIST\b|target-exists/i;
const TIMEOUT = /timed?\s*out|timeout|ETIMEDOUT/i;
const DISK_FULL = /ENOSPC|no space|disk full|quota exceeded|ENOSPC/i;
const UNSUPPORTED = /ENOTSUP|EOPNOTSUPP|not supported|unsupported|SFTP subsystem|sftp-open/i;
const LOCAL_WRITE = /NotAllowedError|SecurityError|AbortError:.*write|local.*write|写入本地|本地文件写入权限|createWritable|NoModificationAllowedError/i;
const READ_ONLY = /EROFS|read-only file system|read-only filesystem/i;

/** Symbolic names for the SFTP protocol status codes ssh2 exposes as err.code. */
export const SFTP_STATUS_NAMES = Object.freeze({
  0: 'SSH_FX_OK',
  1: 'SSH_FX_EOF',
  2: 'SSH_FX_NO_SUCH_FILE',
  3: 'SSH_FX_PERMISSION_DENIED',
  4: 'SSH_FX_FAILURE',
  5: 'SSH_FX_BAD_MESSAGE',
  6: 'SSH_FX_NO_CONNECTION',
  7: 'SSH_FX_CONNECTION_LOST',
  8: 'SSH_FX_OP_UNSUPPORTED',
});

/** Operation names accepted by structuredRemoteError (normalized to these). */
export const REMOTE_FILE_OPERATIONS = Object.freeze([
  'list', 'read', 'preview', 'create', 'replace', 'rename', 'delete',
  'chmod', 'chown', 'copy', 'move', 'stat', 'transfer', 'upload', 'download',
]);

const OPERATION_ALIASES = {
  'sftp-readdir': 'list', opendir: 'list', browse: 'list', directory: 'list',
  'read-text': 'read', open: 'read', stat: 'stat', 'sftp-stat': 'stat',
  'sftp-read': 'read', 'sftp-write': 'replace', write: 'replace', overwrite: 'replace',
  'create-file': 'create', mkdir: 'create', 'sftp-rename': 'rename', move: 'move',
  'sftp-unlink': 'delete', unlink: 'delete', remove: 'delete',
  chmod: 'chmod', chown: 'chown', copy: 'copy', upload: 'upload', download: 'download',
};

const PHASE_BY_STAGE = {
  connect: 'connect', 'ssh-runtime': 'connect', auth: 'connect', 'resolve-host': 'connect',
  'sftp-open': 'channel', 'host-key-unknown': 'connect',
  'sftp-readdir': 'list', opendir: 'list',
  'sftp-open-file': 'open', 'sftp-read': 'read', 'sftp-write': 'write',
  'sftp-rename': 'rename', 'sftp-unlink': 'delete', 'sftp-stat': 'stat',
  'sftp-mkdir': 'create', 'sftp-rmdir': 'delete',
  'sftp-chmod': 'attribute', 'sftp-chown': 'attribute', 'sftp-utimes': 'attribute',
  'local-write': 'local-write', 'local-open': 'local-write',
  exec: 'exec', 'exec-write': 'write', 'exec-rename': 'rename',
  // File/preview/transfer request stages (structuredRemoteError callers).
  'read-text': 'read', 'write-text': 'write', 'create-file': 'create', mkdir: 'create',
  delete: 'delete', rename: 'rename', chmod: 'attribute', chown: 'attribute', copy: 'copy', move: 'move',
  upload: 'write', download: 'read', 'upload-write': 'write', 'upload-publish': 'rename',
  'read-source': 'read', 'create-target': 'create', 'replace-target': 'rename',
  attribute: 'attribute', publish: 'rename', verify: 'verify',
};

/** Operation implied by a failure stage when the caller omitted one. */
const OPERATION_BY_STAGE = {
  'sftp-readdir': 'list', opendir: 'list', 'list-remote-dir': 'list',
  'sftp-read': 'read', 'read-text': 'read', preview: 'preview', 'sftp-open-file': 'read',
  'sftp-write': 'replace', 'write-text': 'replace', 'upload-write': 'upload',
  'sftp-mkdir': 'create', 'create-file': 'create', mkdir: 'create',
  'sftp-rename': 'rename', rename: 'rename', 'sftp-unlink': 'delete', delete: 'delete',
  'sftp-stat': 'stat', 'sftp-chmod': 'chmod', 'sftp-chown': 'chown', chmod: 'chmod', chown: 'chown',
  copy: 'copy', move: 'move', upload: 'upload', download: 'download',
  'read-source': 'copy', 'create-target': 'copy', 'replace-target': 'copy',
};

/** Normalize an operation name (keeps unknown values readable). */
export function normalizeRemoteOperation(value) {
  const text = String(value == null ? '' : value).trim().toLowerCase();
  if (text === '') return 'unknown';
  return OPERATION_ALIASES[text] || text;
}

function detailString(error) {
  if (error instanceof Error) return String(error.message || '');
  if (error && typeof error === 'object' && typeof error.message === 'string') return error.message;
  return String(error == null ? '' : error);
}

/** Redact credentials/keys from a technical detail string; keep paths and code. */
export function redactRemoteDetail(error) {
  let text = detailString(error);
  text = text.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, '[redacted private key]');
  text = text.replace(/(password|passwd|passphrase|token|secret|authorization)\s*[:=]\s*\S+/gi, '$1=[redacted]');
  text = text.replace(/(Authorization:\s*)\S+/gi, '$1[redacted]');
  // Long base64-ish blobs are almost always key material or payload snippets.
  text = text.replace(/[A-Za-z0-9+/]{120,}={0,2}/g, '[redacted]');
  text = text.replace(/\u0000/g, '');
  if (text.length > 800) text = text.slice(0, 800) + '…';
  return text;
}

function sftpStatusOf(error) {
  const value = error && typeof error === 'object' ? (error.sftpStatus ?? error.code) : undefined;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= 8 ? n : null;
}

function symbolicCodeOf(error, status, kind) {
  if (status !== null) return SFTP_STATUS_NAMES[status] || 'SSH_FX_' + status;
  const raw = error && typeof error === 'object' ? error.code : '';
  if (typeof raw === 'string' && /^[A-Z][A-Z0-9_]+$/.test(raw)) return raw;
  if (kind === 'permission') return 'SSH_FX_PERMISSION_DENIED';
  if (kind === 'sftp-failure') return 'SSH_FX_FAILURE';
  if (kind === 'not-found') return 'SSH_FX_NO_SUCH_FILE';
  if (kind === 'exists') return 'TARGET_EXISTS';
  if (kind === 'connection') return 'CONNECTION_LOST';
  if (kind === 'timeout') return 'TIMEOUT';
  if (kind === 'local-write') return 'LOCAL_WRITE_FAILED';
  if (kind === 'read-only') return 'EROFS';
  if (kind === 'unsupported') return 'UNSUPPORTED';
  return 'REMOTE_ERROR';
}

/** True for an explicit SFTP/OS permission denial (status 3 / EACCES / EPERM). */
export function isPermissionDenied(error) {
  if (sftpStatusOf(error) === 3) return true;
  return PERMISSION.test(detailString(error));
}

/** True for the generic SFTP Failure status (status 4) — NOT a permission denial. */
export function isSftpGenericFailure(error) {
  if (sftpStatusOf(error) === 4) return true;
  return SFTP_FAILURE.test(detailString(error)) && !isPermissionDenied(error);
}

/** True for a transport/connection failure. */
export function isConnectionFailure(error) {
  return OFFLINE.test(detailString(error));
}

/** True for a failure writing the local destination (File System Access API / ENOSPC). */
export function isLocalWriteFailure(error) {
  if (error && typeof error === 'object' && (error.localWrite === true || error.stage === 'local-write' || error.stage === 'local-open')) return true;
  // File System Access API failures often carry only a DOMException name
  // ("NotAllowedError: The user aborted a request.") with no useful message.
  const name = error && typeof error === 'object' ? String(error.name || '') : '';
  return LOCAL_WRITE.test(name) || LOCAL_WRITE.test(detailString(error));
}

/**
 * Classify one remote failure into the unified kinds.
 * Explicit permission denial and a generic SFTP Failure are deliberately kept
 * apart: only the former is actionable as a permissions request.
 * @returns {'permission'|'sftp-failure'|'connection'|'local-write'|'not-found'|'exists'|'timeout'|'disk'|'runtime'|'unsupported'|'unknown'}
 */
export function classifyRemoteFailure(error) {
  const text = detailString(error);
  const status = sftpStatusOf(error);
  if (isLocalWriteFailure(error)) return 'local-write';
  // A read-only filesystem is a system limit, not a file ACL denial.
  if (READ_ONLY.test(text)) return 'read-only';
  if (status === 3 || PERMISSION.test(text)) {
    // An auth rejection ("Permission denied (publickey)") is a connection-level
    // problem, not a file ACL problem.
    if (/publickey|password|authentication|no auth|too many authentication/i.test(text)) return 'connection';
    return 'permission';
  }
  if (status === 6 || status === 7) return 'connection';
  if (status === 2 || NOT_FOUND.test(text)) return 'not-found';
  if (ALREADY_EXISTS.test(text)) return 'exists';
  if (status === 4 || SFTP_FAILURE.test(text)) return 'sftp-failure';
  if (isConnectionFailure(error)) return 'connection';
  if (TIMEOUT.test(text)) return 'timeout';
  if (DISK_FULL.test(text)) return 'disk';
  if (RUNTIME.test(text)) return 'runtime';
  if (status === 8 || UNSUPPORTED.test(text)) return 'unsupported';
  return 'unknown';
}

/** Default manual-retry policy per kind. */
function retryPolicy(kind, operation) {
  if (kind === 'permission') return { manual: true, bypassCache: true, auto: false, needsPermission: true };
  if (kind === 'local-write') return { manual: true, bypassCache: false, auto: false, local: true };
  if (kind === 'read-only') return { manual: true, bypassCache: true, auto: false, readOnly: true };
  if (kind === 'connection' || kind === 'timeout' || kind === 'disk') {
    return { manual: true, bypassCache: true, auto: true, verifyFirst: kind === 'connection' };
  }
  if (kind === 'sftp-failure') return { manual: true, bypassCache: true, auto: false };
  if (kind === 'exists') return { manual: true, bypassCache: true, auto: false, renameFirst: true, operation: operation === 'create' || operation === 'upload' };
  return { manual: true, bypassCache: false, auto: false };
}

const OPERATION_LABELS = {
  list: { zh: '列出目录', en: 'list the directory', usage: '浏览目录', usageEn: 'browsing' },
  read: { zh: '读取', en: 'read', usage: '预览和下载', usageEn: 'preview and download' },
  preview: { zh: '读取', en: 'read', usage: '预览和下载', usageEn: 'preview and download' },
  upload: { zh: '上传', en: 'upload', usage: '上传文件', usageEn: 'uploading files' },
  create: { zh: '创建', en: 'create', usage: '创建文件或目录', usageEn: 'creating files' },
  replace: { zh: '写入', en: 'write', usage: '保存文件', usageEn: 'saving' },
  rename: { zh: '重命名', en: 'rename', usage: '重命名', usageEn: 'renaming' },
  move: { zh: '移动', en: 'move', usage: '移动文件', usageEn: 'moving files' },
  copy: { zh: '复制', en: 'copy', usage: '复制文件', usageEn: 'copying files' },
  delete: { zh: '删除', en: 'delete', usage: '删除文件', usageEn: 'deleting files' },
  chmod: { zh: '修改权限', en: 'change permissions on', usage: '修改权限', usageEn: 'changing permissions' },
  chown: { zh: '修改所有者', en: 'change ownership of', usage: '修改所有者', usageEn: 'changing ownership' },
  transfer: { zh: '传输', en: 'transfer', usage: '传输文件', usageEn: 'transferring files' },
  download: { zh: '下载', en: 'download', usage: '下载文件', usageEn: 'downloading files' },
  stat: { zh: '读取', en: 'read', usage: '查看文件信息', usageEn: 'inspecting files' },
};

/**
 * Build the copy-paste permission request shown in the preview pane.
 * Includes host, account, path, required operation and the redacted error code.
 * @returns string (localized by options.locale: 'zh' | 'en', default 'zh')
 */
export function remotePermissionRequest(context = {}, locale = 'zh') {
  const host = String(context.hostName || context.host || context.hostId || '').trim() || '远程服务器';
  const account = String(context.account || context.hostUser || context.user || '').trim() || '当前账号';
  const path = String(context.path || context.target || context.source || '').trim() || '/';
  const operation = normalizeRemoteOperation(context.operation || context.op || 'read');
  const label = OPERATION_LABELS[operation] || OPERATION_LABELS.read;
  const code = String(context.code || 'SSH_FX_PERMISSION_DENIED');
  const status = context.status === undefined || context.status === null ? '' : ' (' + context.status + ')';
  if (locale === 'en') {
    return 'Please grant the SSH account ' + account + ' on ' + host + ' permission to '
      + label.en + ' ' + path + ' (' + label.usageEn + '). The server returned ' + code + status + '.';
  }
  return '请为' + host + '上的 SSH 账号 ' + account + ' 授予 ' + path + ' 的' + label.zh + '权限，用于'
    + label.usage + '。服务器返回 ' + code + status + '。';
}

/** Map an SshError/pool stage to the coarse phase the UI groups by. */
export function remoteFailurePhase(stage) {
  const key = String(stage == null ? '' : stage);
  if (PHASE_BY_STAGE[key]) return PHASE_BY_STAGE[key];
  if (/readdir|opendir|list/i.test(key)) return 'list';
  if (/connect|auth|host-key|resolve-host/i.test(key)) return 'connect';
  if (/write/i.test(key)) return 'write';
  if (/rename|publish/i.test(key)) return 'rename';
  if (/unlink|delete|rmdir/i.test(key)) return 'delete';
  if (/stat/i.test(key)) return 'stat';
  if (/open/i.test(key)) return 'open';
  if (/mkdir|create/i.test(key)) return 'create';
  if (/read/i.test(key)) return 'read';
  return key || 'unknown';
}

// ── short-lived operation cache ─────────────────────────────────────────────
// Keyed by connection session + channel + path + operation. The cache stores
// only the structured descriptor (never raw credentials) and is intentionally
// short-lived: the UI re-checks on reconnect, account switch or permission
// change, and a user-initiated retry always bypasses it.
export const REMOTE_ERROR_CACHE_TTL_MS = 5000;
const errorCache = new Map();
let cacheClock = () => Date.now();

function cacheKey(context = {}) {
  const session = String(context.sessionId || context.session || context.hostId || '*');
  const account = String(context.account || context.hostUser || '');
  const channel = String(context.channel || 'sftp');
  const path = String(context.path || context.target || context.source || '');
  const operation = normalizeRemoteOperation(context.operation || context.op || 'read');
  // The SSH login account is part of the identity: switching accounts must not
  // reuse a failure recorded for the previous identity.
  return [session, account, channel, path, operation].join('\u0000');
}

/** Test hook: replace the clock used by the TTL cache. */
export function setRemoteErrorCacheClock(fn) {
  cacheClock = typeof fn === 'function' ? fn : () => Date.now();
}

/** Read an unexpired cached descriptor for this request, or null. */
export function cachedRemoteError(context = {}) {
  const entry = errorCache.get(cacheKey(context));
  if (!entry) return null;
  if (cacheClock() - entry.at >= (entry.ttl ?? REMOTE_ERROR_CACHE_TTL_MS)) {
    errorCache.delete(cacheKey(context));
    return null;
  }
  return { ...entry.value, cached: true };
}

/** Remember a structured failure for this request (short TTL). */
export function rememberRemoteError(context = {}, descriptor, ttl = REMOTE_ERROR_CACHE_TTL_MS) {
  if (!descriptor || descriptor.ok === true) return descriptor;
  errorCache.set(cacheKey(context), { at: cacheClock(), ttl, value: descriptor });
  return descriptor;
}

/**
 * Invalidate cached failures. Pass a partial context to drop matching entries
 * (e.g. { hostId } after reconnect, { path, operation:'chmod' } after a change),
 * or nothing to clear the whole cache.
 */
export function invalidateRemoteErrors(filter = null) {
  if (!filter || typeof filter !== 'object') {
    errorCache.clear();
    return;
  }
  const match = (key) => {
    const parts = key.split('\u0000');
    const session = parts[0];
    const account = parts[1];
    const channel = parts[2];
    const path = parts[3];
    const operation = parts[4];
    if (filter.sessionId || filter.session || filter.hostId) {
      const wanted = String(filter.sessionId || filter.session || filter.hostId);
      if (session !== wanted && session !== '*') return false;
    }
    if (filter.account !== undefined && account !== String(filter.account)) return false;
    if (filter.channel && channel !== String(filter.channel)) return false;
    if (filter.path !== undefined && path !== String(filter.path)) return false;
    if (filter.operation && operation !== normalizeRemoteOperation(filter.operation)) return false;
    return true;
  };
  for (const key of [...errorCache.keys()]) if (match(key)) errorCache.delete(key);
}

/** Clear one cached failure after a successful retry. */
export function noteRemoteSuccess(context = {}) {
  errorCache.delete(cacheKey(context));
}

/**
 * Display-only file details (rwx, links, owner, group, target). These are NEVER
 * used to decide whether an operation is allowed: the SSH identity and the channel
 * policy decide that, and the server's answer is what the error reports. They are
 * surfaced in the Details / technical-details card so a user can copy them into a
 * permission request.
 * @param entry list entry ({ permissions, mode, links, owner, group, target, size, mtime })
 * @returns {{permissions:string, mode:string, links:string, owner:string, group:string, target:string}}
 */
export function remoteEntryDetails(entry = {}) {
  const source = entry && typeof entry === 'object' ? entry : {};
  const mode = Number(source.mode);
  const octal = Number.isInteger(mode) && mode >= 0 ? (mode & 0o7777).toString(8).padStart(3, '0') : '';
  return {
    permissions: String(source.permissions || ''),
    mode: octal,
    links: source.links == null ? '' : String(source.links),
    owner: String(source.owner || ''),
    group: String(source.group || ''),
    target: String(source.target || ''),
  };
}

/**
 * Build the unified structured descriptor for a remote file/preview/transfer
 * failure.
 * @param error thrown error (SshError or any Error)
 * @param context { operation, stage, sessionId, channel, hostId, hostName,
 *   account, path, source, target, localWrite, retryable, entry, details }
 * @returns descriptor
 */
export function structuredRemoteError(error, context = {}) {
  const stage = String(context.stage || (error && error.stage) || 'unknown');
  const operation = normalizeRemoteOperation(
    context.operation || context.op || (error && error.operation) || OPERATION_BY_STAGE[stage] || 'unknown',
  );
  const kind = classifyRemoteFailure(error);
  const status = sftpStatusOf(error);
  const code = symbolicCodeOf(error, status, kind);
  const path = String(context.path || context.target || context.source || (error && error.path) || '');
  const source = String(context.source || (error && error.source) || (['copy', 'move', 'rename'].includes(operation) ? path : ''));
  const target = String(context.target || (error && error.target) || (['copy', 'move', 'rename', 'create', 'replace'].includes(operation) ? path : ''));
  const detail = redactRemoteDetail(error);
  const retry = { ...retryPolicy(kind, operation), ...(context.retry || {}) };
  const entry = context.entry && typeof context.entry === 'object' ? context.entry : null;
  const details = remoteEntryDetails(entry || context.details || {});
  const descriptor = {
    ok: false,
    operation,
    stage,
    phase: remoteFailurePhase(stage),
    kind,
    status,
    code,
    source,
    target,
    path,
    hostId: String(context.hostId || (error && error.hostId) || ''),
    hostName: String(context.hostName || ''),
    account: String(context.account || context.hostUser || ''),
    sessionId: String(context.sessionId || ''),
    channel: String(context.channel || 'sftp'),
    retryable: retry.manual === true,
    retry,
    details,
    detail,
    message: redactRemoteDetail(error) || 'remote operation failed',
  };
  // Only keep real detail values so the UI can omit the card for an unknown entry.
  if (!Object.values(details).some((value) => value !== '')) delete descriptor.details;
  if (kind === 'permission') {
    descriptor.permissionRequest = remotePermissionRequest(descriptor, context.locale === 'en' ? 'en' : 'zh');
  }
  return descriptor;
}

/** Alias kept for callers that prefer the long name. */
export const classifyRemoteFileError = structuredRemoteError;
export const classifyRemoteError = structuredRemoteError;
export const describeRemoteError = structuredRemoteError;
export const remoteOperationError = structuredRemoteError;

/**
 * Classify one error message (legacy surface).
 * @param {unknown} error error or message
 * @returns {'runtime'|'offline'|'other'}
 */
export function remoteErrorKind(error) {
  const message = detailString(error);
  if (RUNTIME.test(message)) return 'runtime';
  if (OFFLINE.test(message)) return 'offline';
  return 'other';
}
