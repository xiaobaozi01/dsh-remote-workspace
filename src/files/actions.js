// dsh-remote-workspace — pure helpers for file-manager actions.
import { basename, extname, posix } from 'node:path';

/** Archive format from a suffix, or null. */
export function detectArchiveFormat(name) {
  const lower = String(name == null ? '' : name).toLowerCase();
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'tar.gz';
  if (lower.endsWith('.tar')) return 'tar';
  if (lower.endsWith('.zip')) return 'zip';
  return null;
}

export function archiveNameFor(name, format) {
  const suffix = format === 'zip' ? '.zip' : format === 'tar' ? '.tar' : '.tar.gz';
  return String(name == null ? '' : name) + suffix;
}

export function extractDirNameFor(name) {
  const text = String(name == null ? '' : name);
  const lower = text.toLowerCase();
  const suffix = lower.endsWith('.tar.gz') ? 7 : lower.endsWith('.tgz') ? 4 : lower.endsWith('.tar') ? 4 : lower.endsWith('.zip') ? 4 : 0;
  const stem = suffix > 0 ? text.slice(0, -suffix) : text;
  return stem === '' ? 'extracted' : stem;
}

/** ZipSlip / absolute / Windows-rooted entry rejection. */
export function isSafeArchiveEntry(entry) {
  const text = String(entry == null ? '' : entry);
  if (text === '' || text.includes('\u0000') || text.includes('\\')) return false;
  if (text.startsWith('/')) return false;
  if (/^[a-zA-Z]:/.test(text)) return false;
  const parts = text.split('/');
  return !parts.some((part) => part === '..');
}

/** Numeric permission bits from a 10-character ls -l mode string. */
export function parsePermissions(permissions) {
  const text = String(permissions == null ? '' : permissions);
  if (text.length < 10) return null;
  let mode = 0;
  const positions = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const values = [0o400, 0o200, 0o100, 0o040, 0o020, 0o010, 0o004, 0o002, 0o001];
  for (let i = 0; i < positions.length; i += 1) {
    const char = text[positions[i]];
    if (char === 's' || char === 't') mode |= values[i] | (i < 3 ? 0o4000 : i < 6 ? 0o2000 : 0o1000);
    else if (char === 'S' || char === 'T') mode |= i < 3 ? 0o4000 : i < 6 ? 0o2000 : 0o1000;
    else if (char === 'r' || char === 'w' || char === 'x') mode |= values[i];
  }
  return mode;
}

export function modeOfEntry(entry) {
  if (entry && typeof entry.mode === 'number') return entry.mode & 0o7777;
  return parsePermissions(entry && entry.permissions);
}

/** Toggle one execute bit; preserves rw and special bits. */
export function withExecuteBit(mode, who, enabled) {
  const base = (Number(mode) || 0) & 0o7777;
  const bit = who === 'owner' ? 0o100 : who === 'group' ? 0o010 : 0o001;
  return enabled ? (base | bit) : (base & ~bit);
}

export function executeBitsOf(mode) {
  const base = Number(mode) || 0;
  return { owner: !!(base & 0o100), group: !!(base & 0o010), other: !!(base & 0o001) };
}

/** Remote basename validation for rename/chown parts. */
export function isValidRemoteName(name) {
  const text = String(name == null ? '' : name).trim();
  if (text === '' || text === '.' || text === '..') return false;
  if (text.includes('/') || text.includes('\\') || text.includes('\u0000')) return false;
  if (/[\u0000-\u001f\u007f]/.test(text)) return false;
  return true;
}

export function isValidOwnerPart(value) {
  const text = String(value == null ? '' : value).trim();
  if (text === '' || text.startsWith('-')) return false;
  if (/[\s\u0000:/]/.test(text)) return false;
  return true;
}

export function archiveParent(path) {
  return posix.dirname(String(path == null ? '' : path));
}

export function archiveBase(path) {
  return basename(String(path == null ? '' : path));
}

export function stripArchiveSuffix(name) {
  const format = detectArchiveFormat(name);
  return format === null ? String(name) : extractDirNameFor(name);
}

export function isArchivePath(path) {
  return detectArchiveFormat(basename(String(path == null ? '' : path))) !== null;
}

export function extOf(path) {
  return extname(String(path == null ? '' : path));
}

/** Archive-aware unique naming: docs.tar.gz -> docs (1).tar.gz. */
export function uniqueArchiveName(name, existing) {
  const text = String(name == null ? '' : name);
  const taken = new Set(Array.from(existing || [], (value) => String(value)));
  if (!taken.has(text)) return text;
  const format = detectArchiveFormat(text);
  if (format === null) return text;
  const suffix = format === 'tar.gz' ? '.tar.gz' : format === 'tar' ? '.tar' : '.zip';
  const stem = text.slice(0, -suffix.length);
  for (let n = 1; n < 10000; n += 1) {
    const candidate = stem + ' (' + n + ')' + suffix;
    if (!taken.has(candidate)) return candidate;
  }
  return text;
}
