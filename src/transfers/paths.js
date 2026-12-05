// dsh-remote-workspace — pure helpers for large-file transfers.
import { posix } from 'node:path';

/** Keep one safe leaf name; never allow separators or control characters. */
export function sanitizeTransferName(value) {
  const text = String(value == null ? '' : value).replace(/[\\/\u0000-\u001f\u007f]/g, '_').trim();
  if (text === '' || text === '.' || text === '..') return 'file';
  return text.slice(0, 255);
}

/** Add " (n)" before the extension until the name is not in existing. */
export function uniqueTransferName(name, existing) {
  const taken = new Set(Array.from(existing || [], (value) => String(value)));
  const safe = sanitizeTransferName(name);
  if (!taken.has(safe)) return safe;
  const dot = safe.lastIndexOf('.');
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  const ext = dot > 0 ? safe.slice(dot) : '';
  for (let n = 1; n < 10000; n += 1) {
    const candidate = stem + ' (' + n + ')' + ext;
    if (!taken.has(candidate)) return candidate;
  }
  return safe + ' (' + Date.now() + ')';
}

/** A UUID is the only temp-file key accepted from the client. */
export function isTransferId(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/** Parse a single HTTP Range header. Returns null (no range), 'invalid', or {start,end}. */
export function parseRangeHeader(header, size) {
  if (header == null || header === '') return null;
  if (!Number.isSafeInteger(size) || size < 0) return 'invalid';
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (match === null) return 'invalid';
  const hasStart = match[1] !== '';
  const hasEnd = match[2] !== '';
  if (!hasStart && !hasEnd) return 'invalid';
  if (!hasStart) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return 'invalid';
    return { start: Math.max(0, size - suffix), end: Math.max(0, size - 1) };
  }
  const start = Number(match[1]);
  if (!Number.isSafeInteger(start) || start < 0 || start >= size) return 'invalid';
  const end = hasEnd ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(end) || end < start) return 'invalid';
  return { start, end: Math.min(end, size - 1) };
}

/** Normalize a remote directory and reject a relative/traversal path. */
export function normalizeRemoteDir(value) {
  const text = String(value == null ? '' : value).trim();
  if (text === '' || !posix.isAbsolute(text) || text.includes('\u0000')) return null;
  const normalized = posix.normalize(text);
  if (!posix.isAbsolute(normalized)) return null;
  return normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized;
}

/** Content-Disposition with a conservative ASCII fallback plus RFC 5987 name. */
export function contentDisposition(name) {
  const safe = sanitizeTransferName(name);
  const ascii = safe.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
  return 'attachment; filename="' + ascii + '"; filename*=UTF-8\'\'' + encodeURIComponent(safe);
}

export function formatTransferTitle(direction, name) {
  return (direction === 'download' ? 'Download ' : 'Upload ') + name;
}
