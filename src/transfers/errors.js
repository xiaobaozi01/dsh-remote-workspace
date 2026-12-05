// dsh-remote-workspace — classify transfer failures into actionable UI kinds.
// Pure; the client bundle mirrors this classifier and owns localized wording.
//
// This is the transfer-specific facade over src/files/errors.js: the unified
// structured descriptor (operation/stage/code/paths/retry/redacted detail) is
// shared with remote browse/preview so a transfer failure and a file-operation
// failure describe themselves the same way. Batch transfers keep one descriptor
// per item; callers can retry just the items whose `retryable` flag is true.

import { structuredRemoteError, classifyRemoteFailure, remotePermissionRequest } from '../files/errors.js';

/** @returns {{kind:string, retryable:boolean}} */
export function classifyTransferFailure(input) {
  const status = Number(input && input.status);
  const code = String((input && input.code) || '');
  const message = String((input && input.message) || '');
  const text = (code + ' ' + message).toLowerCase();
  if (status === 401 || status === 403) return { kind: 'auth', retryable: true };
  if (status === 404) return { kind: 'notfound', retryable: false };
  if (status === 409 || /already exists|target-exists|file exists|\beexist\b/.test(text)) {
    return { kind: 'exists', retryable: true };
  }
  if (status === 408 || status === 504 || /timed?\s*out|timeout|etimedout/.test(text)) return { kind: 'timeout', retryable: true };
  if (/enospc|no space|disk full|quota exceeded/.test(text)) return { kind: 'disk', retryable: true };
  if (/erofs|read-only file system|read-only filesystem/.test(text)) return { kind: 'read-only', retryable: false };
  if (/eacces|eperm|permission denied|not permitted|access denied/.test(text)) return { kind: 'permission', retryable: true };
  if (/too large|exceeds? .*limit|payload too large|file size/.test(text)) return { kind: 'limit', retryable: false };
  if (/channel-unsupported|exclusive-unsupported/.test(text)) return { kind: 'unsupported', retryable: false };
  if (/failed to fetch|networkerror|network error|econnreset|econnrefused|enotfound|socket hang up|offline|ssh.*closed|connection.*lost/.test(text)) return { kind: 'offline', retryable: true };
  if (/unconfirmed|ambiguous|result unknown|未确认/.test(text)) return { kind: 'unconfirmed', retryable: false };
  if (status >= 500) return { kind: 'server', retryable: true };
  return { kind: 'unknown', retryable: true };
}

/** Map the unified kind to the transfer UI kind (localized copy keys live client-side). */
export function transferKindOf(descriptor) {
  const kind = descriptor && descriptor.kind;
  if (kind === 'permission') return 'permission';
  if (kind === 'connection' || kind === 'timeout') return 'offline';
  if (kind === 'not-found') return 'notfound';
  if (kind === 'exists') return 'exists';
  if (kind === 'disk') return 'disk';
  if (kind === 'local-write') return 'local-write';
  if (kind === 'read-only') return 'read-only';
  if (kind === 'sftp-failure') return 'server';
  if (kind === 'unsupported') return 'unsupported';
  return 'unknown';
}

/**
 * Structured transfer error used by batch uploads/downloads.
 * @param error thrown error or HTTP failure shape
 * @param context { operation:'upload'|'download', stage, path, source, target,
 *   sessionId, hostId, account, localWrite, status, code }
 */
export function structuredTransferError(error, context = {}) {
  const operation = context.operation === 'download' ? 'download' : 'upload';
  const status = Number(context.status ?? (error && error.status));
  const code = String(context.code || (error && error.code) || '');
  // HTTP/UI-level failures (425/401/403/413/5xx) are classified before falling
  // back to the shared remote classifier so transfer wording stays accurate.
  const descriptor = structuredRemoteError(error, { ...context, operation });
  // Keep the protocol status (SSH_FX_*) in `status` and expose the HTTP status
  // separately, so the permission request quotes the server's real code.
  if (Number.isFinite(status) && status > 0) descriptor.httpStatus = status;
  if (code !== '') descriptor.code = code;
  const uiKind = classifyTransferFailure({ status, code, message: String((error && error.message) || '') });
  if (descriptor.kind === 'unknown' && uiKind.kind !== 'unknown') {
    descriptor.kind = uiKind.kind === 'offline' ? 'connection'
      : uiKind.kind === 'notfound' ? 'not-found'
        : uiKind.kind === 'permission' ? 'permission'
          : uiKind.kind === 'auth' ? 'connection'
            : uiKind.kind === 'exists' ? 'exists'
              : uiKind.kind === 'read-only' ? 'read-only'
              : uiKind.kind === 'disk' ? 'disk'
                : uiKind.kind === 'timeout' ? 'timeout'
                  : uiKind.kind === 'server' ? 'sftp-failure'
                : uiKind.kind === 'unsupported' ? 'unsupported' : 'unknown';
  }
  descriptor.transferKind = transferKindOf(descriptor);
  descriptor.retryable = uiKind.retryable !== false;
  descriptor.retry = { ...descriptor.retry, manual: descriptor.retryable, auto: descriptor.retryable, bypassCache: descriptor.retryable };
  if (descriptor.kind === 'permission' && !descriptor.permissionRequest) {
    descriptor.permissionRequest = remotePermissionRequest(descriptor, context.locale === 'en' ? 'en' : 'zh');
  }
  return descriptor;
}

export { classifyRemoteFailure };
