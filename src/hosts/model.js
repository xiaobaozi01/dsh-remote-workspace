// dsh-remote-workspace — pure host-model for the settings-page SSH host editor.
// Canonical copy of the form/serialization logic; unit-tested under node --test.
// The client bundle (client.js) carries an inlined, verbatim copy of the pure
// functions below (the web ModuleLoader cannot resolve relative imports), so any
// change here MUST be mirrored there. Everything here is plain ESM with zero
// imports — safe for node --test and for the browser.
//
// Settings shape: hosts is a DICT keyed by host id (string), not an array. The
// stored value must survive a merge where the wire never echoes the write-only
// password — with a dict, omitting auth.password preserves the stored value, and
// a set/unset path op ['hosts', <id>] replaces or removes exactly one entry. Since
// the settings wire is not exposed to configuration clients, all CRUD rides the
// Typert remote (SshRemoteService.listHosts/saveHost/deleteHost); the pure
// functions here implement the write-only secret semantics.

/** Port: number | null. '' / absent / invalid -> null (default 22 applied later). */
export function normalizePort(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
  return n;
}

export const AUTH_TYPES = ['key', 'password'];

/** Longest accepted folder name (after trimming). */
export const MAX_FOLDER_NAME = 40;
/** Longest accepted folder id. */
export const MAX_FOLDER_ID_LENGTH = 128;

/** Control characters are rejected anywhere the value is persisted. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * Validate one host form (the browser form state, all strings).
 * Returns { ok:true, value } | { ok:false, errors:{ field: message } }.
 * value = { name, host, port(number|null), user, authType, privateKeyPath }.
 */
export function validateHostForm(form, options = {}) {
  const errors = {};
  const name = String(form?.name ?? '').trim();
  const host = String(form?.host ?? '').trim();
  const user = String(form?.user ?? '').trim();
  const authType = form?.authType === 'password' ? 'password'
    : form?.authType === 'agent' ? 'agent' : 'key';
  const privateKeyPath = String(form?.privateKeyPath ?? '').trim();
  const newPassword = String(form?.newPassword ?? '').trim();
  const hasStoredPassword = options?.hasStoredPassword === true;
  const folderId = String(form?.folderId ?? '').trim();
  const port = normalizePort(form?.port);
  if (!name) errors.name = 'required';
  if (!host) errors.host = 'required';
  else if (host.includes(' ')) errors.host = 'noSpaces';
  if (form?.port !== undefined && form?.port !== null && form?.port !== '' && port === null) errors.port = 'range';
  if (!user) errors.user = 'required';
  // Test and save share this validator: a credential the chosen auth method
  // cannot work without is a required field, except when editing a stored
  // password and the user leaves the write-only field blank.
  if (authType === 'password' && newPassword === '' && !hasStoredPassword) errors.newPassword = 'passwordRequired';
  if (authType === 'key' && privateKeyPath === '') errors.privateKeyPath = 'keyRequired';
  if (folderId.length > MAX_FOLDER_ID_LENGTH) errors.folderId = 'tooLong';
  else if (CONTROL_CHARS.test(folderId)) errors.folderId = 'controlChars';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, host, port, user, authType, privateKeyPath, folderId } };
}

/** Human display name of a stored (possibly redacted) HostConfig. */
export function displayHostTitle(host) {
  const name = host?.name && String(host.name).trim() ? String(host.name).trim() : '';
  const id = host?.id ? String(host.id) : '';
  const hostPart = host?.host ? String(host.host) : '';
  return name || (hostPart ? hostPart + (id ? ' (' + id + ')' : '') : id || '(unnamed)');
}

/** Redacted auth mode: 'password' when the union discriminator says so. */
export function displayAuthType(host) {
  return host?.auth && host.auth.type === 'password' ? 'password' : 'key';
}

/**
 * Three-way auth mode for the editor and cards. Stored HostConfig still has
 * only two auth types; a key-auth entry without a privateKeyPath is the
 * SSH-agent/default-identity mode.
 */
export function displayAuthMode(host) {
  if (host?.auth && host.auth.type === 'password') return 'password';
  if (host?.auth && host.auth.type === 'key' && String(host.auth.privateKeyPath ?? '').trim() !== '') return 'key';
  return 'agent';
}

/**
 * Build the persisted HostConfig for one form + optional new password.
 * auth.password is included ONLY when newPassword is non-empty (write-only
 * direction); a blank password means "keep the stored value" and the merge
 * layer preserves it (dict shape).
 */
export function buildHostConfig(form, existingId, newPassword) {
  const value = String(form?.newPassword ?? '');
  const password = value.trim();
  const keyPath = String(form?.privateKeyPath ?? '').trim();
  const auth = form?.authType === 'password'
    ? (password ? { type: 'password', password } : { type: 'password' })
    : form?.authType === 'agent'
      ? { type: 'key', privateKeyPath: '' }
      : { type: 'key', ...(keyPath ? { privateKeyPath: keyPath } : {}) };
  const cfg = {
    id: existingId ?? newHostId(),
    name: String(form?.name ?? '').trim(),
    host: String(form?.host ?? '').trim(),
    port: normalizePort(form?.port) ?? 22,
    user: String(form?.user ?? '').trim(),
    auth,
  };
  const folderId = String(form?.folderId ?? '').trim();
  if (folderId) cfg.folderId = folderId;
  const known = form?.knownHostsPath !== undefined && form.knownHostsPath !== null
    ? String(form.knownHostsPath).trim() : '';
  if (known) cfg.knownHostsPath = known;
  if (form?.connectTimeoutMs) cfg.connectTimeoutMs = Number(form.connectTimeoutMs);
  return cfg;
}

/** New stable host id (uuid v4; fallback for non-crypto environments). */
/**
 * Stable avatar tint index for a host id (deterministic across renders and
 * clients so the same host keeps its color everywhere).
 * @param id host id
 * @returns integer 0..4
 */
export function avatarIndexOf(id) {
  const text = String(id == null ? '' : id);
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(hash) % 5;
}

export function newHostId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'h-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/** Secret slot path for one host's password in the settings section. */
export function secretPathFor(hostId) {
  return ['hosts', String(hostId), 'auth', 'password'];
}

/** Whether the redacted describe() secrets list reports a set password for hostId. */
export function isHostSecretSet(secrets, hostId) {
  if (!Array.isArray(secrets)) return false;
  const target = ['hosts', String(hostId), 'auth', 'password'];
  return secrets.some((s) => s && s.set === true && Array.isArray(s.path)
    && s.path.length === target.length && s.path.every((p, i) => p === target[i]));
}

/** Sort hosts dict into a display list (by name, then id). */
export function sortedHosts(hosts) {
  if (!hosts || typeof hosts !== 'object') return [];
  return Object.entries(hosts)
    .map(([id, host]) => ({ ...host, id: String(host?.id ?? id) }))
    .sort((a, b) => {
      const an = displayHostTitle(a).toLowerCase();
      const bn = displayHostTitle(b).toLowerCase();
      return an < bn ? -1 : an > bn ? 1 : 0;
    });
}

/** Normalize a folders value (dict keyed by id, or array) into an array. */
function folderArray(folders) {
  if (!folders) return [];
  if (Array.isArray(folders)) return folders.filter((f) => f && typeof f === 'object');
  return Object.entries(folders).map(([id, f]) => ({ ...(f && typeof f === 'object' ? f : {}), id: String(f?.id ?? id) }));
}

/** Id → folder map for the tree helpers. */
function folderMapOf(folders) {
  const map = new Map();
  for (const folder of folderArray(folders)) {
    if (!folder.id) continue;
    map.set(String(folder.id), folder);
  }
  return map;
}

/** Effective parent: a missing/unknown/self parent, or any cycle, resolves to the root (''). */
function effectiveFolderParent(map, id) {
  const folder = map.get(id);
  if (!folder) return '';
  const parent = String(folder.parentId ?? '').trim();
  if (!parent) return '';
  if (!map.has(parent) || parent === id) return '';
  let cursor = parent;
  let guard = 0;
  while (cursor && guard <= map.size) {
    if (cursor === id) return '';
    const current = map.get(cursor);
    if (!current) return '';
    cursor = String(current.parentId ?? '').trim();
    guard += 1;
  }
  return parent;
}

/** Human-readable folder path ("生产 / 华东"); '' for the root or an unknown id. */
export function folderPath(folders, id) {
  const map = folderMapOf(folders);
  const names = [];
  let cursor = String(id ?? '').trim();
  let guard = 0;
  while (cursor && map.has(cursor) && guard <= map.size) {
    names.unshift(String(map.get(cursor).name ?? '').trim() || cursor);
    cursor = effectiveFolderParent(map, cursor);
    guard += 1;
  }
  return names.join(' / ');
}

/** True when candidateId is folderId itself or one of its descendants. */
export function isFolderSelfOrDescendant(folders, folderId, candidateId) {
  const id = String(folderId ?? '').trim();
  let cursor = String(candidateId ?? '').trim();
  if (!id || !cursor) return false;
  const map = folderMapOf(folders);
  let guard = 0;
  while (cursor && guard <= map.size) {
    if (cursor === id) return true;
    const folder = map.get(cursor);
    if (!folder) return false;
    cursor = effectiveFolderParent(map, cursor);
    guard += 1;
  }
  return false;
}

/** A folder may move to the root or under an existing folder that is not itself/a descendant. */
export function canMoveFolder(folders, folderId, parentId) {
  const id = String(folderId ?? '').trim();
  const parent = String(parentId ?? '').trim();
  if (!id) return false;
  if (!parent) return true;
  const map = folderMapOf(folders);
  if (!map.has(parent)) return false;
  return !isFolderSelfOrDescendant(folders, id, parent);
}

/** True when a sibling (same parent) already uses the name, ignoring exceptId. */
export function folderNameTaken(folders, parentId, name, exceptId) {
  const parent = String(parentId ?? '').trim();
  const wanted = String(name ?? '').trim().toLowerCase();
  if (!wanted) return false;
  const map = folderMapOf(folders);
  for (const folder of map.values()) {
    if (exceptId && String(folder.id) === String(exceptId)) continue;
    if (effectiveFolderParent(map, String(folder.id)) !== parent) continue;
    if (String(folder.name ?? '').trim().toLowerCase() === wanted) return true;
  }
  return false;
}

/** All folder ids in the subtree rooted at id (including the root folder). */
export function folderSubtreeIds(folders, id) {
  const rootId = String(id ?? '').trim();
  const out = new Set();
  if (!rootId) return out;
  const map = folderMapOf(folders);
  if (!map.has(rootId)) return out;
  const queue = [rootId];
  while (queue.length > 0) {
    const current = queue.shift();
    if (out.has(current)) continue;
    out.add(current);
    for (const folder of map.values()) {
      if (effectiveFolderParent(map, String(folder.id)) === current) queue.push(String(folder.id));
    }
  }
  return out;
}

/** Counts shown in the delete-folder confirmation (folders exclude the folder itself). */
export function folderDeleteSummary(folders, hosts, id) {
  const rootId = String(id ?? '').trim();
  const ids = folderSubtreeIds(folders, rootId);
  let folderCount = 0;
  for (const folderId of ids) if (folderId !== rootId) folderCount += 1;
  const list = Array.isArray(hosts)
    ? hosts
    : Object.entries(hosts ?? {}).map(([key, host]) => ({ ...(host && typeof host === 'object' ? host : {}), id: String(host?.id ?? key) }));
  let hostCount = 0;
  for (const host of list) {
    if (host && ids.has(String(host.folderId ?? '').trim())) hostCount += 1;
  }
  return { folders: folderCount, hosts: hostCount };
}

/** Validate one editable folder form. */
export function validateFolderForm(form) {
  const errors = {};
  const name = String(form?.name ?? '').trim();
  const parentId = String(form?.parentId ?? '').trim();
  if (!name) errors.name = 'required';
  else if (name.length > MAX_FOLDER_NAME) errors.name = 'tooLong';
  else if (CONTROL_CHARS.test(name)) errors.name = 'controlChars';
  if (parentId.length > MAX_FOLDER_ID_LENGTH) errors.parentId = 'tooLong';
  else if (CONTROL_CHARS.test(parentId)) errors.parentId = 'controlChars';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, parentId } };
}

/** Structural validation of one stored folder. */
export function validateFolderConfig(folder) {
  if (!folder || typeof folder !== 'object') return { ok: false, errors: { folder: 'not-an-object' } };
  const errors = {};
  const id = String(folder.id ?? '').trim();
  if (!id) errors.id = 'required';
  else if (CONTROL_CHARS.test(id)) errors.id = 'controlChars';
  const name = String(folder.name ?? '').trim();
  if (!name) errors.name = 'required';
  else if (name.length > MAX_FOLDER_NAME) errors.name = 'tooLong';
  else if (CONTROL_CHARS.test(name)) errors.name = 'controlChars';
  const parentId = String(folder.parentId ?? '').trim();
  if (parentId.length > MAX_FOLDER_ID_LENGTH) errors.parentId = 'tooLong';
  else if (CONTROL_CHARS.test(parentId)) errors.parentId = 'controlChars';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { ...folder, id, name, parentId } };
}

/** New stable folder id. */
export function newFolderId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'f-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/**
 * Build the connection tree for rendering. Folders sort by name, hosts by
 * display title; folders come before hosts at every level. Unknown parents and
 * cycles resolve to the root (data is never dropped).
 * @param hosts hosts dict (or array)
 * @param folders folders dict (or array)
 * @returns nodes: { type:'folder', id, name, depth, children } | { type:'host', host, depth }
 */
export function buildHostTree(hosts, folders) {
  const map = folderMapOf(folders);
  const hostList = Array.isArray(hosts)
    ? hosts.filter(Boolean)
    : Object.entries(hosts ?? {}).map(([key, host]) => ({ ...(host && typeof host === 'object' ? host : {}), id: String(host?.id ?? key) }));
  const byName = (a, b) => {
    const an = String(a.name ?? '').toLowerCase();
    const bn = String(b.name ?? '').toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  };
  const childFolders = new Map();
  for (const folder of map.values()) {
    const id = String(folder.id);
    const parent = effectiveFolderParent(map, id);
    if (!childFolders.has(parent)) childFolders.set(parent, []);
    childFolders.get(parent).push(folder);
  }
  const hostsByFolder = new Map();
  for (const host of hostList) {
    const folderId = String(host.folderId ?? '').trim();
    const parent = folderId && map.has(folderId) ? folderId : '';
    if (!hostsByFolder.has(parent)) hostsByFolder.set(parent, []);
    hostsByFolder.get(parent).push(host);
  }
  const byTitle = (a, b) => {
    const an = displayHostTitle(a).toLowerCase();
    const bn = displayHostTitle(b).toLowerCase();
    return an < bn ? -1 : an > bn ? 1 : 0;
  };
  const build = (folder, depth) => {
    const id = String(folder.id);
    const children = [];
    for (const sub of (childFolders.get(id) ?? []).slice().sort(byName)) children.push(build(sub, depth + 1));
    for (const host of (hostsByFolder.get(id) ?? []).slice().sort(byTitle)) children.push({ type: 'host', host, depth: depth + 1 });
    return { type: 'folder', id, name: String(folder.name ?? '').trim() || id, depth, children };
  };
  const nodes = [];
  for (const folder of (childFolders.get('') ?? []).slice().sort(byName)) nodes.push(build(folder, 0));
  for (const host of (hostsByFolder.get('') ?? []).slice().sort(byTitle)) nodes.push({ type: 'host', host, depth: 0 });
  return nodes;
}

/**
 * Merge a partial save patch over the STORED (unredacted) host config —
 * the host-side secret semantics of the write-only password field.
 * @param current the stored HostConfig from the settings dict, or undefined
 *   for a brand-new host.
 * @param patch the client-sent patch (the form's HostConfig; auth.password
 *   present ONLY when the user typed a new password).
 * @param id the host id the entry is written under (always authoritative).
 * @returns the full next HostConfig for the settings mutate set-op.
 *
 * Semantics:
 *   - patch.auth.type === 'password' && no password  -> keep stored password
 *     (blank write-only field = unchanged).
 *   - patch.auth.type === 'password' && password     -> overwrite password.
 *   - patch.auth.type === 'key'                      -> password cleared
 *     (auth switch drops the stored secret).
 */
export function mergeHostPatch(current, patch, id) {
  const cur = current && typeof current === 'object' ? current : {};
  const p = patch && typeof patch === 'object' ? patch : {};
  const curAuth = cur.auth && typeof cur.auth === 'object' ? cur.auth : undefined;
  const auth = p.auth && typeof p.auth === 'object' ? p.auth : undefined;
  let nextAuth;
  if (auth?.type === 'password') {
    nextAuth = { type: 'password' };
    if (auth.password) nextAuth.password = String(auth.password);
    else if (curAuth?.type === 'password' && curAuth.password) nextAuth.password = curAuth.password;
  } else if (auth?.type === 'key') {
    nextAuth = { type: 'key' };
    // An explicit empty path means "clear it" (SSH Agent). Only a missing
    // privateKeyPath field falls back to the stored key path.
    const keyPath = auth.privateKeyPath !== undefined
      ? String(auth.privateKeyPath ?? '').trim()
      : (curAuth?.type === 'key' ? (curAuth.privateKeyPath ?? '') : '');
    if (keyPath) nextAuth.privateKeyPath = keyPath;
  } else {
    nextAuth = curAuth ? { ...curAuth } : { type: 'key' };
  }
  const next = {
    id: String(id),
    name: p.name !== undefined ? String(p.name).trim() : (cur.name ?? ''),
    host: p.host !== undefined ? String(p.host).trim() : (cur.host ?? ''),
    port: p.port !== undefined ? normalizePort(p.port) ?? 22 : (cur.port ?? 22),
    user: p.user !== undefined ? String(p.user).trim() : (cur.user ?? ''),
    auth: nextAuth,
  };
  if (p.folderId !== undefined) {
    const folderId = String(p.folderId ?? '').trim();
    if (folderId) next.folderId = folderId;
  } else if (cur.folderId) {
    const folderId = String(cur.folderId).trim();
    if (folderId) next.folderId = folderId;
  }
  if (p.knownHostsPath !== undefined) {
    const known = String(p.knownHostsPath).trim();
    if (known) next.knownHostsPath = known;
  } else if (cur.knownHostsPath) {
    next.knownHostsPath = cur.knownHostsPath;
  }
  if (p.connectTimeoutMs !== undefined) next.connectTimeoutMs = Number(p.connectTimeoutMs);
  else if (cur.connectTimeoutMs !== undefined) next.connectTimeoutMs = cur.connectTimeoutMs;
  if (p.keepaliveIntervalMs !== undefined) next.keepaliveIntervalMs = Number(p.keepaliveIntervalMs);
  else if (cur.keepaliveIntervalMs !== undefined) next.keepaliveIntervalMs = cur.keepaliveIntervalMs;
  if (p.proxyJump !== undefined) {
    const jump = String(p.proxyJump).trim();
    if (jump) next.proxyJump = jump;
  } else if (cur.proxyJump) {
    next.proxyJump = cur.proxyJump;
  }
  if (p.proxyCommand !== undefined) {
    const command = String(p.proxyCommand).trim();
    if (command) next.proxyCommand = command;
  } else if (cur.proxyCommand) {
    next.proxyCommand = cur.proxyCommand;
  }
  if (p.jumpExec !== undefined) {
    const jumpExec = String(p.jumpExec).trim();
    if (jumpExec) next.jumpExec = jumpExec;
  } else if (cur.jumpExec) {
    next.jumpExec = cur.jumpExec;
  }
  if (p.bridgeCommand !== undefined) {
    const bridgeCommand = String(p.bridgeCommand).trim();
    if (bridgeCommand) next.bridgeCommand = bridgeCommand;
  } else if (cur.bridgeCommand) {
    next.bridgeCommand = cur.bridgeCommand;
  }
  return next;
}

/**
 * Structural HostConfig validation mirroring the HostConfigSchema rules in
 * src/settings.js — the HOST side re-validates everything the wire carries
 * (remote values are not trusted). Returns { ok:true, value } | { ok:false, errors }.
 */
export function validateHostConfig(host) {
  if (!host || typeof host !== 'object') return { ok: false, errors: { host: 'not-an-object' } };
  const errors = {};
  if (!String(host.id ?? '')) errors.id = 'required';
  const name = String(host.name ?? '').trim();
  if (!name) errors.name = 'required';
  else if (CONTROL_CHARS.test(name)) errors.name = 'controlChars';
  const hostPart = String(host.host ?? '').trim();
  if (!hostPart) errors.host = 'required';
  else if (CONTROL_CHARS.test(hostPart)) errors.host = 'controlChars'; // newline would inject a known_hosts line
  else if (hostPart.includes(' ')) errors.host = 'noSpaces';
  if (normalizePort(host.port) === null) errors.port = 'range';
  const user = String(host.user ?? '').trim();
  if (!user) errors.user = 'required';
  else if (CONTROL_CHARS.test(user)) errors.user = 'controlChars';
  if (host.folderId !== undefined) {
    const folderId = String(host.folderId ?? '').trim();
    if (folderId.length > MAX_FOLDER_ID_LENGTH) errors.folderId = 'tooLong';
    else if (CONTROL_CHARS.test(folderId)) errors.folderId = 'controlChars';
  }
  if (host.knownHostsPath !== undefined) {
    const known = String(host.knownHostsPath);
    if (known && CONTROL_CHARS.test(known)) errors.knownHostsPath = 'controlChars';
  }
  const auth = host.auth && typeof host.auth === 'object' ? host.auth : {};
  if (auth.type !== 'key' && auth.type !== 'password') errors.auth = 'type';
  if (host.proxyJump !== undefined) {
    const jump = String(host.proxyJump).trim();
    if (jump && jump === String(host.id ?? '')) errors.proxyJump = 'self';
  }
  // jumpExec is mutually exclusive with proxyJump: an implicit precedence (the
  // way proxyJump currently shadows proxyCommand) would silently dial the wrong
  // topology when a host is migrated from one mode to the other.
  const jumpExec = String(host.jumpExec ?? '').trim();
  if (jumpExec) {
    if (jumpExec === String(host.id ?? '')) errors.jumpExec = 'self';
    else if (String(host.proxyJump ?? '').trim()) errors.jumpExec = 'conflict';
  }
  if (host.bridgeCommand !== undefined && CONTROL_CHARS.test(String(host.bridgeCommand))) {
    errors.bridgeCommand = 'controlChars';
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: host };
}

/** Error text for { ok:false, errors } — host-side saveHost rejection message. */
export function formatHostErrors(errors) {
  const e = errors && typeof errors === 'object' ? errors : {};
  return Object.entries(e).map(([k, v]) => k + '=' + v).join(', ') || 'invalid';
}

/**
 * Deep-clone a hosts dict with every auth.password stripped — the redacted
 * view sent to the client (listHosts). The wire must never see the secret.
 */
export function redactHosts(hosts) {
  const out = {};
  for (const [id, host] of Object.entries(hosts ?? {})) {
    if (!host || typeof host !== 'object') { out[id] = host; continue; }
    const h = { ...host };
    if (h.auth && typeof h.auth === 'object' && h.auth.type === 'password') {
      h.auth = { ...h.auth };
      delete h.auth.password;
    }
    out[id] = h;
  }
  return out;
}

/**
 * The redacted secrets list for a hosts dict (listHosts): one entry per host
 * that actually stores a password, shaped like the settings describe()
 * secrets slots ([{path, set}]) so the client's isHostSecretSet keeps working.
 */
export function hostsSecretsList(hosts) {
  const secrets = [];
  for (const [id, host] of Object.entries(hosts ?? {})) {
    if (host && typeof host === 'object' && host.auth && typeof host.auth === 'object'
      && host.auth.type === 'password' && host.auth.password) {
      secrets.push({ path: secretPathFor(id), set: true });
    }
  }
  return secrets;
}

/**
 * Merge a client-supplied test-connection config with the stored host config
 * (host-side, where the unredacted value IS available). Fills auth material
 * and defaults that the redacted form could not carry.
 * @param cfg the client-sent partial config (may omit the secret).
 * @param stored the stored HostConfig from ctx.settings.get('dsh-ssh-hosts'), or undefined.
 * @returns the effective HostConfig for SshPool.testConnection.
 */
export function mergeTestConfig(cfg, stored) {
  const c = cfg && typeof cfg === 'object' ? cfg : {};
  const s = stored && typeof stored === 'object' ? stored : undefined;
  const id = c.id || (s ? s.id : undefined);
  const host = c.host || (s ? s.host : undefined) || '';
  const port = normalizePort(c.port) ?? (s && s.port) ?? 22;
  const user = c.user || (s ? s.user : undefined) || '';
  let auth = c.auth && typeof c.auth === 'object' ? c.auth : undefined;
  if (!auth && s && s.auth) auth = s.auth;
  if (auth && typeof auth === 'object') {
    if (auth.type === 'password' && !auth.password && s?.auth?.type === 'password' && s.auth.password) {
      auth = { type: 'password', password: s.auth.password };
    } else if (auth.type === 'key') {
      if (Object.prototype.hasOwnProperty.call(auth, 'privateKeyPath')) {
        const path = String(auth.privateKeyPath ?? '').trim();
        auth = path ? { type: 'key', privateKeyPath: path } : { type: 'key' };
      } else if (s?.auth?.type === 'key' && s.auth.privateKeyPath) {
        auth = { ...auth, privateKeyPath: s.auth.privateKeyPath };
      }
    }
  }
  const merged = {
    id,
    host,
    port,
    user,
    auth: auth ?? { type: 'key' },
  };
  // Transport fields must survive the test path too: a full saved HostConfig
  // from the connection list carries its custom known_hosts path and timeout/
  // keepalive, and dropping them made the post-trust retest fall back to the
  // default known_hosts and report host-key-unknown again. An explicit valid
  // value wins; an omitted field inherits the stored value. An explicitly empty
  // knownHostsPath clears it (presence semantics, same as mergeHostPatch), so a
  // cleared field is never silently restored.
  const positiveMs = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  if (c.knownHostsPath !== undefined && c.knownHostsPath !== null) {
    const known = String(c.knownHostsPath).trim();
    if (known) merged.knownHostsPath = known;
  } else if (s?.knownHostsPath) {
    merged.knownHostsPath = s.knownHostsPath;
  }
  const explicitTimeout = positiveMs(c.connectTimeoutMs);
  const storedTimeout = positiveMs(s?.connectTimeoutMs);
  const connectTimeout = explicitTimeout ?? storedTimeout;
  if (connectTimeout !== undefined) merged.connectTimeoutMs = connectTimeout;
  const explicitKeepalive = positiveMs(c.keepaliveIntervalMs);
  const storedKeepalive = positiveMs(s?.keepaliveIntervalMs);
  const keepalive = explicitKeepalive ?? storedKeepalive;
  if (keepalive !== undefined) merged.keepaliveIntervalMs = keepalive;
  // Test the topology the form shows, not just the direct target: ProxyJump and
  // ProxyCommand have to travel with the test config or "Test connection" dials
  // the target directly and fails for hosts reachable only through the chain.
  // An explicit '' from the form means "no jump"; an omitted key falls back to
  // the stored value (older clients send only the changed fields).
  const proxyJump = c.proxyJump !== undefined ? String(c.proxyJump).trim() : String(s?.proxyJump ?? '').trim();
  if (proxyJump) merged.proxyJump = proxyJump;
  const proxyCommand = c.proxyCommand !== undefined ? String(c.proxyCommand).trim() : String(s?.proxyCommand ?? '').trim();
  if (proxyCommand) merged.proxyCommand = proxyCommand;
  const jumpExec = c.jumpExec !== undefined ? String(c.jumpExec).trim() : String(s?.jumpExec ?? '').trim();
  if (jumpExec) merged.jumpExec = jumpExec;
  const bridgeCommand = c.bridgeCommand !== undefined ? String(c.bridgeCommand).trim() : String(s?.bridgeCommand ?? '').trim();
  if (bridgeCommand) merged.bridgeCommand = bridgeCommand;
  return merged;
}

/** Fold a transport rejection or an {ok:false} envelope into a message. */
export function messageOf(error) {
  if (error && typeof error === 'object') {
    if (error.message) return String(error.message);
    if (error.code) return String(error.code);
  }
  return String(error);
}
