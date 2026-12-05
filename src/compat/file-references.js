// dsh-remote-workspace — remote `@file` completion bridge.
//
// DSH's Web `@` trigger calls the `fileReferences/list` Remote, whose host
// adapter (dsh-api-session-controller) forwards to the composed
// `ctx.fileReferences` provider. The stock provider (dsh-file-reference-local)
// walks the Harness host filesystem with node:fs, rooted at the addressed
// session's cwd. A remote-workspace session's cwd is our local placeholder
// directory, so `@` listed the placeholder instead of the remote workspace.
//
// This module patches the provider INSTANCE's `list(agent, query, signal)` for
// placeholder cwds only:
//   - directory-scoped queries (empty query, or one containing "/") list that
//     directory live over SFTP;
//   - bare fuzzy queries use one bounded remote `find` index (directories and
//     files), ranked exactly like the stock provider, cached per agent and
//     invalidated on that agent's tool results.
// Candidates are workspace-relative POSIX paths, the spelling the routed
// remote read/edit tools resolve against the remote workspace root. Local
// sessions (and every non-placeholder cwd) delegate to the original provider
// byte-for-byte. Failures degrade to no candidates: the Web trigger is quiet
// by contract, so an unreachable host must never surface an error banner.
import { posix } from 'node:path';
import { routeByCwd } from '../workspace/router.js';
import { shellQuoteSingle } from '../ssh/pool.js';

/** Candidate rows rendered for one query (stock provider default). */
const DEFAULT_MAX_RESULTS = 20;
/** Entries retained in one remote workspace index (stock provider default). */
const DEFAULT_MAX_ENTRIES = 50000;
/** Conservative fallback when the provider config is unavailable. */
const DEFAULT_EXCLUDED_DIRECTORIES = ['.git', 'node_modules'];
/** Server-side byte cap for one `find` stream (kept clear of exec overflow). */
const SCAN_MAX_BYTES = 8 * 1024 * 1024;
/** Slack for stderr/protocol overhead above the stdout cap. */
const SCAN_MAX_STDOUT_BYTES = SCAN_MAX_BYTES + 4 * 1024 * 1024;
/** One index scan must not hold a completion request open indefinitely. */
const SCAN_TIMEOUT_MS = 15000;
/** A cached index is reused this long; tool results invalidate it earlier. */
const INDEX_TTL_MS = 30000;

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Root spelling shared by containment, relative-path and scan parsing. */
function normalizeRemoteRoot(root) {
  const text = typeof root === 'string' && root.length > 0 ? posix.normalize(root) : '/';
  return text.length > 1 ? text.replace(/\/+$/, '') : text;
}

/** Whether a normalized absolute path is the remote root or inside it. */
function insideRemoteRoot(root, target) {
  const base = normalizeRemoteRoot(root);
  if (base === '/') return typeof target === 'string' && target.startsWith('/');
  return target === base || target.startsWith(base + '/');
}

/** Read the provider's own limits so remote completion matches the deployment. */
export function normalizeReferenceConfig(raw) {
  const config = raw && typeof raw === 'object' ? raw : {};
  const maxResults = Number.isSafeInteger(config.maxResults) && config.maxResults > 0
    ? config.maxResults : DEFAULT_MAX_RESULTS;
  const maxEntries = Number.isSafeInteger(config.maxEntries) && config.maxEntries > 0
    ? config.maxEntries : DEFAULT_MAX_ENTRIES;
  let excluded = DEFAULT_EXCLUDED_DIRECTORIES.slice();
  if (Array.isArray(config.excludedDirectories)) {
    excluded = config.excludedDirectories
      .filter((name) => typeof name === 'string' && name.length > 0 && !name.includes('/') && !name.includes('\\'));
  }
  return { maxResults, maxEntries, excludedDirectories: excluded };
}

/** Host @ grammar: no embedded double quote and no control chars (a real newline is one). */
const UNREPRESENTABLE_REFERENCE_PATH = /[\u0000-\u001f\u007f-\u009f"]/u;

/**
 * Whether the host `@` grammar can spell this workspace-relative path.
 * The grammar rejects `"` and control characters (including a real newline in
 * a filename); such candidates must never be offered by either entry point.
 */
export function isRepresentableReferencePath(path) {
  return typeof path === 'string' && path.length > 0 && !UNREPRESENTABLE_REFERENCE_PATH.test(path);
}

/** Hidden segments stay out of global queries unless the user asked for dots. */
export function visibleForGlobalQuery(path, query) {
  if (query.startsWith('.') || query.includes('/.')) return true;
  return !path.split('/').some((segment) => segment.startsWith('.'));
}

function kindRank(kind) {
  return kind === 'directory' ? 0 : 1;
}

function subsequenceScore(target, query) {
  let targetIndex = 0;
  let gap = 0;
  for (const character of query) {
    const found = target.indexOf(character, targetIndex);
    if (found < 0) return undefined;
    gap += found - targetIndex;
    targetIndex = found + 1;
  }
  return Math.max(0, 100 - gap);
}

/** Stock provider ranking: exact > prefix > substring > path > subsequence. */
function scoreCandidate(candidate, query) {
  if (query === '') return 0;
  const path = candidate.path.toLowerCase();
  const name = path.slice(path.lastIndexOf('/') + 1);
  const needle = query.toLowerCase();
  const directoryBonus = candidate.kind === 'directory' ? 25 : 0;
  if (name === needle) return 1000 + directoryBonus;
  if (name.startsWith(needle)) return 900 + directoryBonus;
  if (name.includes(needle)) return 700 + directoryBonus;
  if (path.includes(needle)) return 500 + directoryBonus;
  const subsequence = subsequenceScore(path, needle);
  return subsequence === undefined ? undefined : 300 + subsequence + directoryBonus;
}

/** Rank and cap candidates exactly like the stock file-reference provider. */
export function rankFileReferenceCandidates(candidates, query, limit) {
  const ranked = [];
  for (const candidate of candidates) {
    const score = scoreCandidate(candidate, query);
    if (score === undefined) continue;
    ranked.push({ candidate, score });
  }
  ranked.sort((left, right) => right.score - left.score
    || kindRank(left.candidate.kind) - kindRank(right.candidate.kind)
    || (query === '' ? 0 : left.candidate.path.length - right.candidate.path.length)
    || compareText(left.candidate.path, right.candidate.path));
  return ranked.slice(0, limit).map((entry) => entry.candidate);
}

/**
 * Remote shell command for one half of the workspace index.
 * @param root - normalized remote workspace root.
 * @param excludedDirectories - directory basenames to prune.
 * @param kind - 'd' for directories, 'f' for files.
 * @returns a POSIX sh command emitting NUL-separated absolute paths.
 */
export function buildFileReferenceScanCommand(root, excludedDirectories, kind) {
  const type = kind === 'd' ? '-type d' : '-type f';
  const names = Array.isArray(excludedDirectories)
    ? excludedDirectories.filter((name) => typeof name === 'string' && name.length > 0 && !name.includes('/') && !name.includes('\\'))
    : [];
  // Only DIRECTORIES with an excluded basename are pruned (a file literally
  // named ".git" is still listed), matching the stock provider's readdir loop.
  const prune = names.length > 0
    ? '\\( -type d \\( ' + names.map((name) => '-name ' + shellQuoteSingle(name)).join(' -o ') + ' \\) \\) -prune -o '
    : '';
  return 'find ' + shellQuoteSingle(normalizeRemoteRoot(root)) + ' -mindepth 1 ' + prune
    + type + ' -print0 | head -c ' + SCAN_MAX_BYTES;
}

/**
 * Parse one NUL-separated `find -print0` stream into relative candidates.
 * A byte-truncated tail (no trailing NUL) is dropped, never half-listed.
 */
export function parseFileReferenceScanOutput(stdout, remoteRoot, kind, limit) {
  const text = typeof stdout === 'string' ? stdout : '';
  if (text === '') return [];
  const root = normalizeRemoteRoot(remoteRoot);
  const candidateKind = kind === 'd' ? 'directory' : 'file';
  const parts = text.split('\u0000');
  // The final element is either the empty string after the last NUL or the
  // partial record left by the byte cap; drop it in both cases.
  parts.pop();
  const candidates = [];
  const cap = Number.isSafeInteger(limit) && limit > 0 ? limit : DEFAULT_MAX_ENTRIES;
  for (const raw of parts) {
    if (raw === '') continue;
    // Remote hosts are POSIX: a backslash is a legal filename character, so the
    // scanned path stays verbatim ("/" is the only separator).
    const absolute = posix.normalize(raw);
    if (!insideRemoteRoot(root, absolute)) continue;
    const relative = posix.relative(root, absolute);
    if (relative === '' || relative === '..' || relative.startsWith('../') || posix.isAbsolute(relative)) continue;
    if (relative.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) continue;
    if (!isRepresentableReferencePath(relative)) continue;
    candidates.push({ path: relative, kind: candidateKind });
    if (candidates.length >= cap) break;
  }
  return candidates;
}

/** Produce remote candidates for one `@` query (directory listing or fuzzy index). */
export function listRemoteCandidates(pool, route, agent, rawQuery, signal, serviceConfig, indexes) {
  const config = normalizeReferenceConfig(serviceConfig);
  const root = normalizeRemoteRoot(route.remoteCwd);
  // POSIX remote workspace: "\\" is part of a filename, not a separator.
  const query = String(rawQuery == null ? '' : rawQuery);
  // The @ namespace is strictly workspace-relative: an absolute path or any
  // "."/".." traversal segment can only name something outside the session's
  // own workspace root (or produce absolute candidates), so it is rejected
  // before any SFTP/exec work. Deeper defense-in-depth stays in the listing and
  // scan parsers (containment, symlink refusal, relative output).
  if (query.startsWith('/')) return [];
  if (query.split('/').some((segment) => segment === '.' || segment === '..')) return [];
  signal?.throwIfAborted?.();
  const slash = query.lastIndexOf('/');
  if (query === '' || slash >= 0) {
    const directory = slash < 0 ? '' : query.slice(0, slash + 1);
    const fragment = slash < 0 ? '' : query.slice(slash + 1);
    return withConn(pool, route.hostId, (conn) =>
      listRemoteDirectory(conn, root, directory, fragment, config, signal)).then((rows) => {
      throwIfAborted(signal);
      return rows;
    });
  }
  return indexCandidates(pool, route, agent, root, query, signal, config, indexes);
}

/** Single-level remote listing for a directory-scoped query. */
async function listRemoteDirectory(conn, root, displayDirectory, fragment, config, signal) {
  const requested = typeof displayDirectory === 'string' ? displayDirectory : '';
  if (requested.includes('\u0000')) return [];
  const segments = requested.split('/').filter((segment) => segment !== '');
  if (segments.some((segment) => config.excludedDirectories.includes(segment))) return [];
  const resolved = posix.resolve(root, requested === '' ? '.' : requested);
  if (!insideRemoteRoot(root, resolved)) return [];
  throwIfAborted(signal);
  const fs = await conn.fs();
  throwIfAborted(signal);
  // Walk the resolved segments one by one so a directory symlink is never
  // followed (the stock provider lstat()s each segment and rejects links).
  const relativeDirectory = posix.relative(root, resolved);
  let current = root;
  if (relativeDirectory !== '') {
    for (const segment of relativeDirectory.split('/')) {
      if (segment === '') continue;
      const entries = await fs.listDir(current);
      throwIfAborted(signal);
      const entry = entries.find((item) => item.name === segment);
      if (!entry || entry.type !== 'dir') return [];
      current = posix.join(current, segment);
    }
  }
  const entries = await fs.listDir(current);
  throwIfAborted(signal);
  const candidates = [];
  const prefix = requested;
  for (const entry of entries) {
    if (entry.name.startsWith('.') && !fragment.startsWith('.')) continue;
    if (entry.type === 'dir') {
      if (config.excludedDirectories.includes(entry.name)) continue;
    } else if (entry.type !== 'file') {
      continue;
    }
    const candidatePath = prefix + entry.name;
    // A quote/control char anywhere in the relative path cannot be spelled by
    // the host @ grammar; omit it here so @ and right-click agree.
    if (!isRepresentableReferencePath(candidatePath)) continue;
    candidates.push({ path: candidatePath, kind: entry.type === 'dir' ? 'directory' : 'file' });
  }
  return rankFileReferenceCandidates(candidates, fragment, config.maxResults);
}

/** Rank a bare (no slash) query against the cached remote index. */
async function indexCandidates(pool, route, agent, root, query, signal, config, indexes) {
  let entry = indexes.get(agent);
  if (!entry || entry.hostId !== route.hostId || entry.remoteRoot !== root) {
    entry = { hostId: route.hostId, remoteRoot: root, at: 0, entries: null, pending: null };
    indexes.set(agent, entry);
  }
  let entries;
  if (entry.entries !== null && Date.now() - entry.at < INDEX_TTL_MS) {
    entries = entry.entries;
  } else if (entry.pending !== null) {
    entries = await withStaleFallback(entry, () => waitForPromise(entry.pending, signal), signal);
  } else {
    const pending = withConn(pool, route.hostId, (conn) => scanRemoteIndex(conn, root, config))
      .then((found) => {
        entry.entries = found;
        entry.at = Date.now();
        entry.pending = null;
        return found;
      }, (error) => {
        entry.pending = null;
        throw error;
      });
    entry.pending = pending;
    entries = await withStaleFallback(entry, () => waitForPromise(pending, signal), signal);
  }
  signal?.throwIfAborted?.();
  const visible = entries.filter((candidate) => visibleForGlobalQuery(candidate.path, query));
  return rankFileReferenceCandidates(visible, query, config.maxResults);
}

/** One bounded index scan: directories then files, NUL-separated. */
async function scanRemoteIndex(conn, root, config) {
  const collect = async (kind) => {
    const command = buildFileReferenceScanCommand(root, config.excludedDirectories, kind);
    const result = await conn.exec(command, {
      timeoutMs: SCAN_TIMEOUT_MS,
      maxStdoutBytes: SCAN_MAX_STDOUT_BYTES,
    });
    return parseFileReferenceScanOutput(result && result.stdout, root, kind, config.maxEntries);
  };
  const directories = await collect('d');
  const files = await collect('f');
  return directories.concat(files).slice(0, config.maxEntries);
}

/** Acquire one pooled connection and always hand the slot back. */
async function withConn(pool, hostId, fn) {
  const cfg = pool.getHost(hostId);
  if (!cfg) throw new Error('SSH host "' + hostId + '" is not configured');
  const conn = await pool.acquire({ ...cfg, id: hostId });
  try {
    return await fn(conn);
  } finally {
    pool.release(conn);
  }
}

/** Throw the caller's abort reason when the signal already fired. */
function throwIfAborted(signal) {
  if (!signal || !signal.aborted) return;
  throw signal.reason instanceof Error ? signal.reason : new Error('file search aborted');
}

/** Keep answering from the previous index when a background refresh fails. */
async function withStaleFallback(entry, wait, signal) {
  try {
    return await wait();
  } catch (error) {
    throwIfAborted(signal);
    if (entry.entries !== null) return entry.entries;
    throw error;
  }
}

/** Reject with the caller's abort reason, or resolve with the promise value. */
function waitForPromise(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(signal.reason instanceof Error ? signal.reason : new Error('file search aborted'));
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason instanceof Error ? signal.reason : new Error('file search aborted'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then((value) => {
      signal.removeEventListener('abort', onAbort);
      resolve(value);
    }, (error) => {
      signal.removeEventListener('abort', onAbort);
      reject(error);
    });
  });
}

/**
 * Bridge `ctx.fileReferences.list` for remote-placeholder agents.
 *
 * The composited provider is read through the service on every Remote call
 * (`SessionFileReferences.list` does `this.ctx.fileReferences.list(...)`), so
 * replacing the instance method covers both host callers and the Web
 * `fileReferences/list` Remote without forking DSH. Local cwds delegate to the
 * original provider; other providers are only affected for cwds that decode as
 * this plugin's placeholder shape.
 *
 * @param service - the composed file-reference provider instance.
 * @param pool - sshPool (getHost/acquire/release).
 * @param scope - host scope carrying `agents` and event `on` (optional).
 * @returns the same service (idempotent).
 */
export function installFileReferences(service, pool, scope) {
  if (!service || typeof service.list !== 'function' || service.__dshSshFileReferencesBridge) return service;
  const originalList = service.list.bind(service);
  const indexes = new WeakMap();
  const agentsService = scope && scope.agents;
  service.list = async (agent, query, signal) => {
    const cwd = agent && agent.session && agent.session.header ? agent.session.header.cwd : undefined;
    const route = typeof cwd === 'string' && cwd !== '' ? routeByCwd(cwd) : { kind: 'local' };
    if (route.kind !== 'remote') return originalList(agent, query, signal);
    try {
      return await listRemoteCandidates(pool, route, agent, query, signal, service.config, indexes);
    } catch (error) {
      if (signal && signal.aborted) throw error;
      // Candidate discovery is quiet by contract (the Web trigger shows no
      // rows for a failed domain); never surface a host error here.
      return [];
    }
  };
  service.__dshSshFileReferencesBridge = true;
  // Mirror the stock provider: a tool result means the workspace likely moved,
  // so the next bare query rebuilds instead of serving a stale index.
  if (scope && typeof scope.on === 'function' && agentsService && typeof agentsService.get === 'function') {
    scope.on('session/event', (session, event) => {
      if (!event || event.type !== 'tool/result' || !session || session.id === undefined) return;
      const agent = agentsService.get(session.id);
      if (agent !== undefined) indexes.delete(agent);
    });
  }
  return service;
}
