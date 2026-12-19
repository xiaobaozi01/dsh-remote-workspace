// Local directory inspection for chat links that point at this machine.
// Only the metadata needed by the read-only local directory view crosses the
// Host Remote: names, kinds and a bounded entry list, never file contents.
import { readdir, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

export const LOCAL_DIRECTORY_MAX_ENTRIES = 2000;

export class LocalDirectoryError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'LocalDirectoryError';
    this.code = code;
  }
}

function checkedLocalPath(target) {
  if (typeof target !== 'string' || target === '' || /[\u0000-\u001f\u007f]/.test(target)) {
    throw new LocalDirectoryError('local-path/invalid', 'a valid local absolute path is required');
  }
  if (!isAbsolute(target)) {
    throw new LocalDirectoryError('local-path/invalid', 'a local absolute path is required');
  }
  return target;
}

function fsFailure(error, target) {
  if (error instanceof LocalDirectoryError) return error;
  const code = error && typeof error === 'object' ? error.code : undefined;
  if (code === 'ENOENT') return new LocalDirectoryError('local-path/not-found', `local path not found: ${target}`);
  if (code === 'EACCES' || code === 'EPERM') return new LocalDirectoryError('local-path/permission', `local path is not readable: ${target}`);
  if (code === 'ENOTDIR') return new LocalDirectoryError('local-path/not-directory', `local path is not a directory: ${target}`);
  const detail = error instanceof Error ? error.message : String(error);
  return new LocalDirectoryError('local-path/failed', `cannot inspect local path: ${detail}`);
}

function kindOf(info) {
  return info.isDirectory() ? 'directory' : info.isFile() ? 'file' : 'other';
}

/**
 * Whether a local path exists and what it is.
 * @param {string} target absolute path on this machine.
 * @returns {Promise<{type: 'directory'|'file'|'other'}>}
 */
export async function inspectLocalPath(target) {
  const local = checkedLocalPath(target);
  try {
    const info = await stat(local);
    return { type: kindOf(info) };
  } catch (error) {
    throw fsFailure(error, local);
  }
}

function compareEntries(a, b) {
  const rank = { directory: 0, file: 1, other: 2 };
  if (rank[a.type] !== rank[b.type]) return rank[a.type] - rank[b.type];
  const aLower = a.name.toLowerCase();
  const bLower = b.name.toLowerCase();
  if (aLower < bLower) return -1;
  if (aLower > bLower) return 1;
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

/**
 * Read one local directory without going through SSH/SFTP.
 * A symlink uses the kind of its destination; a dangling or unreadable link is
 * reported as `other` so the view can leave it inert instead of failing the list.
 * @param {string} target absolute directory path on this machine.
 * @returns {Promise<{path: string, entries: {name: string, type: string}[], truncated: boolean}>}
 */
export async function listLocalDirectory(target) {
  const local = checkedLocalPath(target);
  try {
    const info = await stat(local);
    if (!info.isDirectory()) {
      throw new LocalDirectoryError('local-path/not-directory', `local path is not a directory: ${local}`);
    }
    const dirents = await readdir(local, { withFileTypes: true });
    const entries = [];
    for (const entry of dirents) {
      if (entry.isDirectory()) entries.push({ name: entry.name, type: 'directory' });
      else if (entry.isFile()) entries.push({ name: entry.name, type: 'file' });
      else if (entry.isSymbolicLink()) {
        let type = 'other';
        try { type = kindOf(await stat(join(local, entry.name))); } catch { /* dangling link */ }
        entries.push({ name: entry.name, type });
      } else entries.push({ name: entry.name, type: 'other' });
    }
    entries.sort(compareEntries);
    return {
      path: local,
      entries: entries.slice(0, LOCAL_DIRECTORY_MAX_ENTRIES),
      truncated: entries.length > LOCAL_DIRECTORY_MAX_ENTRIES,
    };
  } catch (error) {
    throw fsFailure(error, local);
  }
}
