// dsh-remote-workspace — permission evidence state for remote files/directories.
//
// The UI must never infer access from rwx/owner/group: those are display-only.
// What a row shows comes from ACTUAL operation results, recorded per
//   session + account + channel + path + operation
// as one of: unconfirmed (no evidence yet) / success / denied / unsupported.
//
// A directory state is then derived from the independent list and write
// evidence: listing success + write denial is "read-only"; listing denial +
// write success (or an administrator confirming the delivery config) is a
// "delivery" folder; both denied is "restricted"; list-denied with no write
// evidence is "no-browse". client.js inlines a verbatim mirror (the browser
// bundle cannot import host ESM); keep the two in sync.

/** Statuses stored for one operation. */
export const ACCESS_STATUSES = Object.freeze(['unconfirmed', 'success', 'denied', 'unsupported']);

/** Directory states derived from list/write evidence. */
export const DIRECTORY_STATES = Object.freeze([
  'unconfirmed', 'normal', 'read-only', 'no-browse', 'delivery', 'restricted', 'unsupported',
]);

function text(value) {
  return String(value == null ? '' : value).trim();
}

/** Key for one evidence slot (NUL-separated; account is part of the identity). */
export function accessKey(context = {}) {
  return [
    text(context.sessionId || context.hostId || '*'),
    text(context.account || context.hostUser || ''),
    text(context.channel || 'sftp'),
    text(context.path || context.target || ''),
    text(context.operation || 'read').toLowerCase(),
  ].join('\u0000');
}

/**
 * Record an actual operation result.
 * @param state current map (not mutated)
 * @param context { sessionId, hostId, account, channel, path, operation }
 * @param outcome 'success' | 'denied' | 'unsupported' | 'other'
 * @param code symbolic error code (kept for the details card)
 * @returns new map; 'other' (connection, generic failure, …) leaves the last
 *   confirmed state untouched — an indeterminate error is not permission evidence.
 */
export function recordAccess(state, context, outcome, code = '') {
  if (outcome !== 'success' && outcome !== 'denied' && outcome !== 'unsupported') return state;
  const key = accessKey(context);
  const next = { ...(state || {}) };
  next[key] = {
    status: outcome,
    code: String(code || ''),
    operation: text(context.operation || 'read').toLowerCase(),
    path: text(context.path || context.target || ''),
    channel: text(context.channel || 'sftp'),
    at: Date.now(),
  };
  return next;
}

/** Read the last confirmed state for one operation (defaults to unconfirmed). */
export function accessStatus(state, context) {
  const entry = state && state[accessKey(context)];
  if (!entry) return { status: 'unconfirmed', code: '', at: 0 };
  return { ...entry };
}

/** Invalidate evidence by session/account/channel/path/operation (all when empty). */
export function invalidateAccess(state, filter = {}) {
  if (!filter || typeof filter !== 'object' || Object.keys(filter).length === 0) return {};
  const wanted = {
    sessionId: filter.sessionId || filter.hostId,
    account: filter.account,
    channel: filter.channel,
    path: filter.path,
    operation: filter.operation,
  };
  const next = {};
  for (const [key, entry] of Object.entries(state || {})) {
    const [sessionId, account, channel, path, operation] = key.split('\u0000');
    let matches = true;
    if (wanted.sessionId !== undefined && sessionId !== String(wanted.sessionId)) matches = false;
    if (wanted.account !== undefined && account !== String(wanted.account)) matches = false;
    if (wanted.channel !== undefined && channel !== String(wanted.channel)) matches = false;
    if (wanted.path !== undefined && path !== String(wanted.path)) matches = false;
    if (wanted.operation !== undefined && operation !== String(wanted.operation).toLowerCase()) matches = false;
    if (!matches) next[key] = entry;
  }
  return next;
}

/**
 * Derive the directory presentation state from independent evidence.
 * `deliveryConfirmed` is the administrator's explicit configuration; it only
 * applies while the directory still cannot be listed.
 */
export function directoryState({ list = 'unconfirmed', write = 'unconfirmed', deliveryConfirmed = false } = {}) {
  const listState = ACCESS_STATUSES.includes(list) ? list : 'unconfirmed';
  const writeState = ACCESS_STATUSES.includes(write) ? write : 'unconfirmed';
  if (listState === 'unsupported' || writeState === 'unsupported') return 'unsupported';
  if (listState === 'denied') {
    if (writeState === 'denied') return 'restricted';
    // A successful write proves capability but not a delivery; only an actual
    // delivery upload or the administrator's explicit confirmation marks it.
    if (deliveryConfirmed) return 'delivery';
    return 'no-browse';
  }
  if (listState === 'success') {
    if (writeState === 'denied') return 'read-only';
    return 'normal';
  }
  return 'unconfirmed';
}

/** True when the outcome is actionable permission evidence (not a transient error). */
export function accessOutcomeOf(descriptor) {
  const kind = descriptor && descriptor.kind;
  if (kind === 'unsupported') return 'unsupported';
  if (kind === 'permission') return 'denied';
  if (kind === 'read-only') return 'denied';
  return 'other';
}
