// dsh-remote-workspace — pure helpers for the per-item copy/move report.
//
// copyRemotePaths returns one result per source so a partial batch failure keeps
// the successful items and the UI can retry only the failures. This module is the
// canonical copy of that bookkeeping; client.js inlines a verbatim mirror (the
// browser bundle cannot import host ESM). Keep the two in sync.
//
// Item shape:
//   { source, target, ok, stage, code, message, retryable?, warnings?, unconfirmed? }
// stage is one of: read-source | create-target | replace-target | attribute | done.

/** Coarse UI stage for an item (copy failures name the phase that failed). */
export function copyItemStage(item) {
  const stage = String((item && item.stage) || '');
  if (stage === 'read-source' || stage === 'source') return 'read';
  if (stage === 'replace-target' || stage === 'attribute') return 'replace';
  if (stage === 'create-target' || stage === 'copy' || stage === 'move') return 'create';
  if (stage === 'done') return 'done';
  return stage || 'unknown';
}

/** Totals for the batch summary shown under the queue. */
export function summarizeCopyItems(items) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const done = list.filter((item) => item.ok === true).length;
  const failed = list.length - done;
  const warnings = list.reduce((sum, item) => sum + (Array.isArray(item.warnings) ? item.warnings.length : 0), 0);
  const unconfirmed = list.filter((item) => !item.ok && item.unconfirmed === true).length;
  return { total: list.length, done, failed, warnings, unconfirmed };
}

/**
 * Items a retry should send. Successful items are never re-sent; an item marked
 * non-retryable (e.g. a permanent name conflict) stays failed unless forced.
 */
export function retryableCopyItems(items, { force = false } = {}) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  return list.filter((item) => {
    if (item.ok === true) return false;
    if (force) return true;
    return item.retryable !== false;
  });
}

/** True when a retry must re-read the server before sending anything. */
export function copyItemsNeedingVerify(items) {
  return (Array.isArray(items) ? items : []).filter((item) => item && item.ok !== true && item.verifyFirst === true);
}

/**
 * Merge a retry result into the previous report: the source path is the identity.
 * Successful previous items survive even if they were not part of the retry, and a
 * retried item replaces its old entry.
 */
export function mergeCopyItems(previous, retried) {
  const merged = [];
  const index = new Map();
  for (const item of Array.isArray(previous) ? previous : []) {
    if (!item) continue;
    const key = String(item.source || '');
    if (key === '' || index.has(key)) {
      merged.push(item);
      continue;
    }
    index.set(key, merged.length);
    merged.push(item);
  }
  for (const item of Array.isArray(retried) ? retried : []) {
    if (!item) continue;
    const key = String(item.source || '');
    if (key !== '' && index.has(key)) {
      merged[index.get(key)] = item;
    } else {
      if (key !== '') index.set(key, merged.length);
      merged.push(item);
    }
  }
  return merged;
}

/** Display name for one item (basename of the source, fallback to the target). */
export function copyItemName(item) {
  const text = String((item && (item.target || item.source)) || '');
  const trimmed = text.replace(/\/+$/, '');
  const slash = trimmed.lastIndexOf('/');
  return slash >= 0 ? trimmed.slice(slash + 1) : trimmed;
}
