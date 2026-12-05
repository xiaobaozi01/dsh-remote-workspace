// dsh-remote-workspace — directory-entry ordering for the remote file tree.
// Host listRemoteDir returns directories-first/name; the sidebar lets the user
// re-sort a directory by name, size or mtime, with directories always first.
// Pure and locale-aware; the client bundle mirrors this function.

export const REMOTE_SORT_KEYS = ['name', 'size', 'mtime'];
export const REMOTE_SORT_DIRS = ['asc', 'desc'];

const nameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Coerce persisted/unknown input to a valid sort descriptor. */
export function normalizeRemoteSort(value) {
  const input = value && typeof value === 'object' ? value : {};
  const key = REMOTE_SORT_KEYS.includes(input.key) ? input.key : 'name';
  const dir = REMOTE_SORT_DIRS.includes(input.dir) ? input.dir : 'asc';
  return { key, dir };
}

function compareValue(a, b, key) {
  if (key === 'name') return nameCollator.compare(String(a.name || ''), String(b.name || ''));
  const av = a[key];
  const bv = b[key];
  const aMissing = typeof av !== 'number' || !Number.isFinite(av);
  const bMissing = typeof bv !== 'number' || !Number.isFinite(bv);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return av - bv;
}

/** Sort entries in place-free fashion: directories first, then key/direction. */
export function sortRemoteEntries(entries, sort) {
  const { key, dir } = normalizeRemoteSort(sort);
  const sign = dir === 'desc' ? -1 : 1;
  return entries.slice().sort((a, b) => {
    const ad = a.type === 'dir' ? 0 : 1;
    const bd = b.type === 'dir' ? 0 : 1;
    if (ad !== bd) return ad - bd;
    const byKey = compareValue(a, b, key);
    if (byKey !== 0) {
      // Missing values stay last regardless of direction.
      const aMissing = key !== 'name' && (typeof a[key] !== 'number' || !Number.isFinite(a[key]));
      const bMissing = key !== 'name' && (typeof b[key] !== 'number' || !Number.isFinite(b[key]));
      if (aMissing || bMissing) return byKey;
      return byKey * sign;
    }
    return nameCollator.compare(String(a.name || ''), String(b.name || ''));
  });
}
