// dsh-remote-workspace — make the built-in UI work inside a remote workspace.
//
// The agent tools are routed per session, but two UI surfaces still talk to the
// local machine: the Files sidebar (workspaceFiles service → ctx.fs) and the
// Terminal panel (subprocess.spawnTerminal). This module bridges both at their
// public seams, without forking DSH:
//
//   workspaceFiles.list/read/readBytes/stat/changes/relativePath
//     → placeholder-scoped paths, and absolute paths inside the remote workspace
//       root (the spelling tool results and conversation links carry), are served
//       over SFTP; local paths delegate to the original implementation unchanged.
//   subprocess.spawnTerminal
//     → when the requested cwd is a placeholder, the local PTY runs
//       `ssh -tt <host> '<cd into remote>; exec bash -l (or sh -l)'` instead of
//       a local shell, so resize/scrollback/input all keep working through the
//       official terminal implementation. Hosts with a ProxyJump chain, and
//       machines without a local `ssh`, open the same shell over ssh2
//       (terminal.js), which authenticates every jump hop from its stored host config.
//
// Everything is additive: without a remote workspace both services behave
// exactly as before.
import os from 'node:os';
import path from 'node:path';
import { posix } from 'node:path';
import { mapLocalFileToRemote, mapLocalToRemote } from '../workspace/router.js';
import { cleanupStaleAskpassDirs, createPasswordAskpass } from '../ssh/askpass.js';
import { createSsh2Terminal, detectSshAvailability, sshTerminalCommand } from '../ssh/terminal.js';
import { installFileReferences } from './file-references.js';

/**
 * Map a workspace root + target path to the remote host/path, or null when local.
 *
 * Two spellings name a remote file. The placeholder spelling is the workspace
 * root itself: a relative path, or an absolute path under the placeholder
 * directory (the Files tree, the terminal and uploads pass those). The remote
 * machine's own spelling is a POSIX absolute path inside the remote workspace
 * root: tool results, produced-file paths and conversation file links carry it,
 * and the placeholder directory cannot represent it. Anything else — a local
 * path, or an absolute path outside the remote workspace root, which cannot be
 * told apart from a local one — stays local.
 */
export function remoteTarget(workspaceRoot, targetPath) {
  if (typeof workspaceRoot !== 'string' || workspaceRoot.length === 0) return null;
  const root = mapLocalToRemote(workspaceRoot);
  if (root === null) return null;
  const requested = typeof targetPath === 'string' ? targetPath : '';
  if (requested.includes('\u0000')) return null;
  // 1) Placeholder-scoped: a relative path, or an absolute path under the root.
  const target = requested.length > 0
    ? (path.isAbsolute(requested) ? path.normalize(requested) : path.resolve(workspaceRoot, requested))
    : workspaceRoot;
  const rel = path.relative(workspaceRoot, target);
  // `..`/`../x` escape the placeholder root; `..notes` is a literal entry name.
  const outsidePlaceholder = rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);
  if (!outsidePlaceholder) {
    const relPosix = rel.split(path.sep).join('/');
    const remotePath = rel === '' ? root.remotePath : posix.join(root.remotePath, relPosix);
    return { hostId: root.hostId, remotePath, relativePath: relPosix, localPath: target };
  }
  // 2) The remote machine's own absolute spelling, inside its workspace root.
  if (posix.isAbsolute(requested)) {
    const normalized = posix.normalize(requested);
    const remotePath = normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized;
    const rawBase = posix.normalize(root.remotePath);
    const base = rawBase.length > 1 ? rawBase.replace(/\/+$/, '') : rawBase;
    const inside = base === '/'
      ? remotePath.startsWith('/')
      : remotePath === base || remotePath.startsWith(base + '/');
    if (inside) {
      return {
        hostId: root.hostId,
        remotePath,
        relativePath: posix.relative(base, remotePath),
        localPath: remotePath,
      };
    }
  }
  return null;
}

/**
 * Resolve a child path against a base file in either spelling: a POSIX-absolute
 * base (a remote path, or a placeholder path on macOS/Linux) joins with `posix`,
 * any other base keeps the platform's `path.resolve` behavior.
 */
function resolveAgainstBase(base, child) {
  const baseText = typeof base === 'string' ? base : String(base ?? '');
  if (baseText.startsWith('/')) {
    const childText = String(child ?? '').replace(/\\/g, '/');
    return posix.isAbsolute(childText) ? posix.normalize(childText) : posix.join(posix.dirname(baseText), childText);
  }
  return path.resolve(path.dirname(baseText), String(child ?? ''));
}

/** SFTP entry type → the fs vocabulary the Files sidebar renders. */
export function entryType(type) {
  if (type === 'dir') return 'directory';
  if (type === 'link') return 'symlink';
  if (type === 'file') return 'file';
  return 'other';
}

/** Stable version token for one remote file (identity is content-ish, not a hash). */
export function versionOf(info) {
  return 'sftp:' + String(info?.mtime ?? 0) + ':' + String(info?.size ?? 0);
}

/** Slice one page of lines with the same offset/limit/eof semantics as the local reader. */
export function pageOf(text, offset, limit, maxBytes) {
  const start = Math.max(1, offset);
  const lines = String(text).split('\n');
  const slice = lines.slice(start - 1, start - 1 + Math.max(1, limit));
  const body = slice.join('\n');
  if (Buffer.byteLength(body, 'utf8') > maxBytes) {
    throw new Error(`lines ${start}-${start + slice.length - 1} exceed the ${maxBytes} byte cap`);
  }
  return {
    text: body,
    lines: slice.length,
    eof: start - 1 + slice.length >= lines.length,
  };
}

/** Quote one argument for a POSIX shell command line. */
export function shellQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

/**
 * argv for an interactive SSH shell that lands in `remoteCwd`.
 * Hosts with ProxyJump are not handled here: they use the ssh2 terminal, which
 * authenticates every hop from its stored HostConfig (see spawnRemoteTerminal).
 */
export function sshTerminalArgv(host, remoteCwd, executable = 'ssh') {
  const args = [executable, '-tt'];
  if (host.proxyCommand) {
    // ssh expands %h/%p/%r in ProxyCommand itself.
    args.push('-o', 'ProxyCommand=' + String(host.proxyCommand));
  }
  if (host.port && host.port !== 22) args.push('-p', String(host.port));
  if (host.auth && host.auth.type === 'key' && host.auth.privateKeyPath) {
    let keyPath = String(host.auth.privateKeyPath);
    if (keyPath === '~') keyPath = os.homedir();
    else if (keyPath.startsWith('~/')) keyPath = path.join(os.homedir(), keyPath.slice(2));
    args.push('-i', keyPath);
  }
  args.push('-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=3');
  // Password terminals authenticate through SSH_ASKPASS (see installTerminal).
  // Cap a failed fallback at one prompt so a wrong/absent password cannot flood
  // the PTY with "password:" lines.
  if (host.auth && host.auth.type === 'password') {
    args.push('-o', 'NumberOfPasswordPrompts=1');
    if (process.platform === 'win32') args.push('-o', 'PreferredAuthentications=password');
  }
  args.push(String(host.user) + '@' + String(host.host));
  args.push(sshTerminalCommand(remoteCwd));
  return args;
}

/** Pick a free file name in a remote directory (`report.pdf` → `report (1).pdf`). */
export function uniqueUploadName(name, taken) {
  const safe = posix.basename(String(name || 'upload').replace(/\\/g, '/')).replace(/\u0000/g, '').trim() || 'upload';
  const ext = posix.extname(safe);
  const stem = ext === '' ? safe : safe.slice(0, -ext.length);
  let candidate = safe;
  for (let i = 1; i < 1000 && taken.has(candidate); i += 1) candidate = stem + ' (' + i + ')' + ext;
  return candidate;
}

/** Write uploaded bytes into the remote workspace and return the final remote path. */
export async function writeRemoteUpload(pool, hostId, dir, name, data) {
  return withConn(pool, hostId, async (conn) => {
    const fs = await conn.fs();
    const existing = new Set((await fs.listDir(dir)).map((entry) => entry.name));
    const finalName = uniqueUploadName(name, existing);
    const target = posix.join(dir, finalName);
    await fs.writeFileAtomic(target, data);
    return target;
  });
}

/** Read one line window remotely without downloading the whole file (awk + stderr total). */
export async function remoteTextWindow(conn, remotePath, offset, limit, maxBytes) {
  const last = offset + limit - 1;
  const cmd = "LC_ALL=C awk -v s=" + offset + " -v e=" + last
    + " 'NR>=s && NR<=e {print} END {print NR > \"/dev/stderr\"}' " + shellQuote(remotePath);
  let out;
  try {
    out = await conn.exec(cmd, { timeoutMs: 20000, maxStdoutBytes: Math.max(maxBytes + 65536, 131072) });
  } catch {
    return null; // awk missing / output overflow: caller falls back to a bounded full read
  }
  if (out.code !== 0) return null;
  const total = Number.parseInt(String(out.stderr || '').trim(), 10);
  if (!Number.isInteger(total) || total < 0) return null;
  let text = String(out.stdout || '');
  if (text.endsWith('\n')) text = text.slice(0, -1);
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new Error('workspace-file/too-large: page exceeds the ' + maxBytes + ' byte cap');
  if (text.includes('\u0000')) throw new Error('workspace-file/not-text: contains NUL bytes');
  return { text, lines: text === '' ? 0 : text.split('\n').length, eof: last >= total };
}

/**
 * Install the UI bridge on a host context.
 * @param ctx - plugin context carrying workspaceFiles / subprocess / sshPool.
 */
export function installUiBridge(ctx) {
  try { cleanupStaleAskpassDirs(); } catch { /* best effort */ }
  ctx.inject(['workspaceFiles', 'sshPool'], (scope) => {
    installWorkspaceFiles(scope.workspaceFiles, scope.sshPool, scope);
  });
  ctx.inject(['fs', 'sshPool'], (scope) => {
    installRemoteFs(scope.fs, scope.sshPool, scope);
  });
  ctx.inject(['subprocess', 'sshPool'], (scope) => {
    installTerminal(scope.subprocess, scope.sshPool, { logger: scope.logger ?? ctx.logger });
  });
  ctx.inject(['fileUploads', 'agents', 'sshPool'], (scope) => {
    installUploads(scope.fileUploads, scope.agents, scope.sshPool);
  });
  ctx.inject(['terminalController', 'sshPool'], (scope) => {
    installTerminalLabels(scope.terminalController, scope.sshPool);
  });
  // `@file` completion: the stock provider walks the local placeholder cwd.
  // Serve placeholder sessions from the remote workspace instead (the provider
  // is read through the service on every Remote call, so patching the instance
  // covers both host callers and the Web `fileReferences/list` Remote).
  ctx.inject(['fileReferences', 'sshPool', 'agents'], (scope) => {
    installFileReferences(scope.fileReferences, scope.sshPool, scope);
  });
}

/** Acquire one pooled connection and always hand the slot back. */
async function withConn(pool, hostId, fn) {
  const cfg = pool.getHost(hostId);
  if (!cfg) throw new Error('SSH host "' + hostId + '" is not configured');
  const conn = await pool.acquire({ ...cfg, id: hostId });
  try {
    return await fn(conn);
  } finally {
    pool.release();
  }
}

export function installWorkspaceFiles(service, pool, scope) {
  if (!service || service.__dshSshToolkitBridge) return service;
  const config = { maxLines: 5000, maxBytes: 2 * 1024 * 1024, maxFileBytes: 32 * 1024 * 1024, ...(service.config || {}) };
  const original = {
    list: service.list.bind(service),
    read: service.read.bind(service),
    readBytes: service.readBytes.bind(service),
    stat: service.stat.bind(service),
    changes: service.changes.bind(service),
    relativePath: service.relativePath.bind(service),
  };

  const remoteOf = (fileScope, p) => remoteTarget(fileScope?.workspaceRoot, p);

  service.list = async (fileScope, p, signal) => {
    const target = remoteOf(fileScope, p);
    if (target === null) return original.list(fileScope, p, signal);
    signal?.throwIfAborted?.();
    const entries = await withConn(pool, target.hostId, async (conn) => {
      const fs = await conn.fs();
      return fs.listDir(target.remotePath);
    });
    // Match the local backend's ordering so the tree is stable across backends.
    const sorted = [...entries].sort((left, right) => left.name.localeCompare(right.name));
    const capped = sorted.slice(0, config.maxEntries);
    return {
      path: target.relativePath,
      entries: capped.map((entry) => ({
        name: entry.name,
        type: entryType(entry.type),
        ...entry.size === undefined ? {} : { size: entry.size },
      })),
      truncated: sorted.length > capped.length,
    };
  };

  service.stat = async (fileScope, p, signal) => {
    const target = remoteOf(fileScope, p);
    if (target === null) return original.stat(fileScope, p, signal);
    signal?.throwIfAborted?.();
    const info = await withConn(pool, target.hostId, async (conn) => (await conn.fs()).stat(target.remotePath));
    if (info === undefined) throw new Error('workspace-file/not-found: "' + p + '"');
    return { absolutePath: target.localPath, version: versionOf(info), ...info.size === undefined ? {} : { bytes: info.size } };
  };

  service.read = async (fileScope, p, range, signal) => {
    const target = remoteOf(fileScope, p);
    if (target === null) return original.read(fileScope, p, range, signal);
    signal?.throwIfAborted?.();
    const offset = range?.offset ?? 1;
    const limit = range?.limit ?? config.maxLines;
    const page = await withConn(pool, target.hostId, async (conn) => {
      const fs = await conn.fs();
      const info = await fs.stat(target.remotePath);
      if (info === undefined) throw new Error('workspace-file/not-found: "' + p + '"');
      if (info.type !== 'file') throw new Error('workspace-file/not-file: "' + p + '"');
      // A remote awk window avoids downloading a multi-hundred-MB log just to
      // show its first page; fall back to a bounded full read when awk fails.
      const window = await remoteTextWindow(conn, target.remotePath, offset, limit, config.maxBytes);
      if (window !== null) return { info, ...window };
      if (info.size !== undefined && info.size > config.maxFileBytes) throw new Error('workspace-file/too-large: "' + p + '"');
      const text = await fs.readText(target.remotePath);
      if (text.includes('\u0000')) throw new Error('workspace-file/not-text: "' + p + '" contains NUL bytes');
      return { info, ...pageOf(text, offset, limit, config.maxBytes) };
    });
    return {
      absolutePath: target.localPath,
      version: versionOf(page.info),
      ...page.info.size === undefined ? {} : { bytes: page.info.size },
      offset,
      text: page.text,
      lines: page.lines,
      eof: page.eof,
    };
  };

  service.readBytes = async (fileScope, p, options, signal) => {
    const target = remoteOf(fileScope, p);
    if (target === null) return original.readBytes(fileScope, p, options, signal);
    signal?.throwIfAborted?.();
    const resolved = options?.baseFile === undefined
      ? target
      : remoteTarget(fileScope?.workspaceRoot, resolveAgainstBase(options.baseFile, p));
    if (resolved === null) throw new Error('workspace-file/outside-workspace: "' + p + '"');
    const { info, data } = await withConn(pool, resolved.hostId, async (conn) => {
      const fs = await conn.fs();
      const st = await fs.stat(resolved.remotePath);
      if (st === undefined) throw new Error('workspace-file/not-found: "' + p + '"');
      if (st.size !== undefined && st.size > config.maxFileBytes) throw new Error('workspace-file/too-large: "' + p + '"');
      return { info: st, data: await fs.readBytes(resolved.remotePath) };
    });
    const window = options?.range;
    const offset = window?.offset ?? 0;
    const length = window?.length ?? data.length;
    const slice = data.subarray(offset, offset + length);
    return {
      absolutePath: resolved.localPath,
      version: versionOf(info),
      ...info.size === undefined ? {} : { bytes: info.size },
      offset,
      data: slice,
      eof: offset + slice.length >= (info.size ?? data.length),
    };
  };

  // The Files tree waits for a `ready` item before it lists. Remote workspaces
  // have no local watcher, so emit ready immediately and poll the directory for
  // later changes instead of erroring out.
  service.changes = async function* (fileScope, p, signal) {
    const target = remoteOf(fileScope, p);
    if (target === null) return yield* original.changes(fileScope, p, signal);
    signal?.throwIfAborted?.();
    yield { kind: 'ready' };
    let last = await withConn(pool, target.hostId, async (conn) => (await conn.fs()).stat(target.remotePath)).catch(() => undefined);
    while (!signal?.aborted) {
      await new Promise((resolve) => {
        // Remove the abort listener when the timer wins, or a long-open Files panel
        // accumulates one listener per 3s tick on the same signal.
        const onAbort = () => { clearTimeout(timer); resolve(); };
        const timer = setTimeout(() => {
          signal?.removeEventListener?.('abort', onAbort);
          resolve();
        }, 3000);
        signal?.addEventListener?.('abort', onAbort, { once: true });
        if (signal?.aborted) onAbort();
      });
      if (signal?.aborted) return;
      const next = await withConn(pool, target.hostId, async (conn) => (await conn.fs()).stat(target.remotePath)).catch(() => undefined);
      if (versionOf(next) !== versionOf(last)) {
        last = next;
        yield { kind: 'change', absolutePath: target.localPath, version: versionOf(next) };
      }
    }
  };

  service.relativePath = async (fileScope, baseFile, p, signal) => {
    const base = remoteOf(fileScope, baseFile);
    if (base === null) return original.relativePath(fileScope, baseFile, p, signal);
    signal?.throwIfAborted?.();
    return resolveAgainstBase(base.localPath, p);
  };

  Object.defineProperty(service, '__dshSshToolkitBridge', { value: true, enumerable: false });
  scope?.logger?.info('[dsh-remote-workspace] Files sidebar bridged to remote workspaces');
  return service;
}

/** One fs-vocabulary failure (office-kit branches on `FS_TOO_LARGE`). */
function fsError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * Bridge the host `fs` service for files inside a remote placeholder workspace.
 *
 * DSH's Office converter (office-kit `render`) authorizes a source through
 * `workspaceFiles` and then reads the bytes through `fs.resolve` +
 * `fs.stat`/`fs.readBytes`. For a remote workspace those calls receive the
 * local placeholder path (what the workspaceFiles bridge reports as
 * `absolutePath`), which does not exist on disk. This adapter maps that path
 * back to its remote host/path over SFTP and returns the same version token the
 * workspaceFiles bridge reports, so the converter's freshness check passes.
 * Local paths keep the original implementation untouched.
 */
export function installRemoteFs(service, pool, scope) {
  if (!service || service.__dshSshFsBridge) return service;
  const original = {
    resolve: service.resolve.bind(service),
    processPath: service.processPath.bind(service),
    stat: service.stat.bind(service),
    readBytes: service.readBytes.bind(service),
  };
  const TAG = 'ssh:';
  const targetOf = (target) => {
    const key = target && typeof target === 'object' ? target.targetKey : undefined;
    if (typeof key !== 'string' || !key.startsWith(TAG)) return null;
    const parts = key.slice(TAG.length).split('\u0000');
    if (parts.length !== 2 || parts[0] === '' || parts[1] === '') return null;
    return { hostId: parts[0], remotePath: parts[1] };
  };
  const infoType = (type) => (type === 'file' ? 'file' : type === 'dir' || type === 'directory' ? 'directory' : 'other');

  service.resolve = async (targetPath, opts) => {
    opts?.signal?.throwIfAborted?.();
    const mapped = typeof targetPath === 'string' ? mapLocalFileToRemote(targetPath) : null;
    if (mapped === null) return original.resolve(targetPath, opts);
    return {
      targetKey: TAG + mapped.hostId + '\u0000' + mapped.remotePath,
      displayPath: targetPath,
    };
  };
  service.processPath = (target) => {
    if (targetOf(target) === null) return original.processPath(target);
    return target && typeof target.displayPath === 'string' ? target.displayPath : '';
  };
  service.stat = async (target, signal) => {
    const mapped = targetOf(target);
    if (mapped === null) return original.stat(target, signal);
    signal?.throwIfAborted?.();
    const info = await withConn(pool, mapped.hostId, async (conn) => (await conn.fs()).stat(mapped.remotePath));
    if (info === undefined) return undefined;
    return {
      type: infoType(info.type),
      version: versionOf(info),
      ...info.size === undefined ? {} : { size: info.size },
    };
  };
  service.readBytes = async (target, signal, maxBytes) => {
    const mapped = targetOf(target);
    if (mapped === null) return original.readBytes(target, signal, maxBytes);
    signal?.throwIfAborted?.();
    const limit = typeof maxBytes === 'number' && maxBytes > 0 ? maxBytes : Number.MAX_SAFE_INTEGER;
    const result = await withConn(pool, mapped.hostId, async (conn) => {
      const fs = await conn.fs();
      const st = await fs.stat(mapped.remotePath);
      if (st === undefined) throw fsError('FS_NOT_FOUND', 'remote file not found');
      if (st.type !== 'file') throw fsError('FS_NOT_REGULAR_FILE', 'remote path is not a regular file');
      if (st.size !== undefined && st.size > limit) throw fsError('FS_TOO_LARGE', 'remote file exceeds the read cap');
      return { info: st, data: await fs.readBytes(mapped.remotePath) };
    });
    if (result.data.length > limit) throw fsError('FS_TOO_LARGE', 'remote file exceeds the read cap');
    return result.data;
  };
  Object.defineProperty(service, '__dshSshFsBridge', { value: true, enumerable: false });
  scope?.logger?.info('[dsh-remote-workspace] host fs bridged for remote workspace files');
  return service;
}

/**
 * One upcoming terminal allocation may declare the remote directory it must start
 * in. DSH creates the terminal at the Session workspace root, so a subdirectory
 * has to reach the local `ssh` argv (`cd -- '<dir>'`) at spawn time. Typing the
 * `cd` after mount through a second web-terminal attachment is racy and was not
 * applied in the real right-sidebar terminal; this one-shot hand-off is
 * synchronous with the allocation that consumes it.
 */
const TERMINAL_CWD_TTL_MS = 30_000;
let pendingTerminalCwd = null;

/** Queue the remote cwd for the next terminal spawn of one Session/host/root. */
export function queueTerminalCwd(entry) {
  const remotePath = typeof entry?.remotePath === 'string' ? entry.remotePath : '';
  if (!remotePath || !remotePath.startsWith('/')) {
    pendingTerminalCwd = null;
    return;
  }
  pendingTerminalCwd = {
    sessionId: entry.sessionId ? String(entry.sessionId) : '',
    agentId: entry.agentId ? String(entry.agentId) : '',
    hostId: entry.hostId ? String(entry.hostId) : '',
    remoteRoot: typeof entry.remoteRoot === 'string' ? entry.remoteRoot : '',
    remotePath,
    at: Date.now(),
  };
}

/** Drop a queued cwd that no terminal spawn consumed. */
export function clearTerminalCwd() {
  pendingTerminalCwd = null;
}

/**
 * Consume the queued cwd when this spawn is the matching workspace-root launch.
 * A different Session, host or root leaves the entry for its own allocation.
 * @returns the remote directory to start in, or null for the normal root launch.
 */
export function takeQueuedTerminalCwd(spec, target, now = Date.now()) {
  const pending = pendingTerminalCwd;
  if (!pending) return null;
  if (now - pending.at > TERMINAL_CWD_TTL_MS) {
    pendingTerminalCwd = null;
    return null;
  }
  const env = spec && spec.env ? spec.env : {};
  const session = env.DSH_SESSION_ID ? String(env.DSH_SESSION_ID) : '';
  const sameSession = (pending.agentId !== '' && session === pending.agentId)
    || (pending.sessionId !== '' && session === pending.sessionId);
  const normalizeRoot = (value) => (value === '/' ? '/' : String(value).replace(/\/+$/, ''));
  if (!sameSession || !target || pending.hostId !== target.hostId) return null;
  const pendingRoot = normalizeRoot(pending.remoteRoot);
  const targetRoot = normalizeRoot(target.remotePath);
  // The Session cwd may itself have moved into a placeholder subdirectory; any
  // spawn inside this workspace root is still the allocation that queued the
  // target, so override it rather than only accepting an exact root match.
  // A '/' workspace contains every absolute path, including '/tmp'.
  const sameWorkspace = pendingRoot === '/'
    ? targetRoot.startsWith('/')
    : targetRoot === pendingRoot || targetRoot.startsWith(pendingRoot + '/');
  if (!sameWorkspace) return null;
  const candidate = pending.remotePath;
  const root = pendingRoot;
  const inside = root === '/' ? candidate.startsWith('/') : candidate === root || candidate.startsWith(root + '/');
  if (!inside) return null;
  pendingTerminalCwd = null;
  return candidate;
}

export function installTerminal(subprocess, pool, options = {}) {
  if (!subprocess || typeof subprocess.spawnTerminal !== 'function') return subprocess;
  // A plugin reinstall/hot-reload re-runs apply() with a fresh sshPool and a
  // newer wrapper implementation. Remove the previous own-property wrapper so
  // the service's prototype method is visible again, then install the current
  // version. Keeping the old closure would preserve stale pool/askpass logic.
  const previous = subprocess.__dshSshTerminalBridgeState || subprocess.__dshSshToolkitBridge;
  if (previous) {
    try { delete subprocess.spawnTerminal; } catch { /* non-configurable: keep the working wrapper */ }
    if (typeof subprocess.spawnTerminal !== 'function') return subprocess;
  }
  const state = { pool, subprocess, logger: options.logger };
  const original = subprocess.spawnTerminal.bind(subprocess);
  subprocess.spawnTerminal = (spec) => {
    const target = remoteTarget(spec?.cwd, spec?.cwd);
    if (target === null) return original(spec);
    const host = state.pool.getHost(target.hostId);
    // A placeholder workspace whose host was deleted must not silently open a
    // local shell in an empty directory.
    if (!host) throw new Error('SSH host "' + target.hostId + '" is not configured; add it in Settings → SSH Connections');
    if (host.auth && host.auth.type === 'password' && !host.auth.password) {
      throw new Error('SSH_PASSWORD_UNAVAILABLE: no stored password for this connection; edit the connection or use a private key/SSH Agent');
    }
    spec?.signal?.throwIfAborted?.();
    // Consume the one-shot remote subdirectory synchronously, before the async
    // transport probe, so a concurrent allocation can never steal this target.
    const remoteCwd = takeQueuedTerminalCwd(spec, target) || target.remotePath;
    return spawnRemoteTerminal({ state, original, spec, target, host, remoteCwd });
  };
  Object.defineProperty(subprocess, '__dshSshTerminalBridgeState', { value: state, enumerable: false, configurable: true });
  return subprocess;
}

/**
 * Choose the terminal transport.
 *
 * A host with a jump chain (ProxyJump) always runs over ssh2: the chain is
 * authenticated from each hop's stored HostConfig (password, private key or
 * agent) and may itself contain jumps or ProxyCommand, none of which a local
 * `ssh -J user@host` line can reproduce. ssh2 uses the same pool transport as
 * files, tools and the connection test, so topology and credentials agree.
 *
 * Otherwise the DSH executable lookup decides: a completed lookup miss means
 * the machine running DSH has no OpenSSH client, so the interactive shell runs
 * over ssh2. A hit — or an unavailable / inconclusive lookup API (older DSH,
 * unexpected lookup error) — keeps the existing local `ssh -tt` behaviour
 * rather than silently switching transports.
 */
async function spawnRemoteTerminal({ state, original, spec, target, host, remoteCwd }) {
  // Both jump transports need the ssh2 terminal: a local `ssh -tt` line cannot
  // reproduce a per-hop stored credential chain, nor a bridge process that runs
  // inside the jump host (jumpExec).
  const proxyJump = String(host.proxyJump ?? '').trim();
  const jumpExec = String(host.jumpExec ?? '').trim();
  if (proxyJump !== '' || jumpExec !== '') {
    try {
      state.logger?.info?.('[dsh-remote-workspace] ' + (jumpExec !== '' ? 'jump bridge' : 'jump host')
        + ' configured; using the ssh2 terminal transport for '
        + String(host.user || '') + '@' + String(host.host || ''));
    } catch { /* logging is best effort */ }
    return createSsh2Terminal({
      pool: state.pool,
      host,
      hostId: target.hostId,
      remoteCwd,
      cols: spec?.cols,
      rows: spec?.rows,
      term: spec?.terminalType,
      signal: spec?.signal,
      logger: state.logger,
    });
  }
  // The lookup must use the terminal's own environment: the OpenSSH process is
  // spawned with `spec.env` layered over the provider base, so a host PATH that
  // finds ssh must not override a terminal PATH that does not.
  const availability = await detectSshAvailability(state.subprocess, spec?.env, spec?.signal);
  spec?.signal?.throwIfAborted?.();
  if (!availability.available) {
    try {
      state.logger?.info?.('[dsh-remote-workspace] local ssh not found ('
        + String(availability.error?.message ?? 'lookup miss') + '); using the ssh2 terminal fallback for '
        + String(host.user || '') + '@' + String(host.host || ''));
    } catch { /* logging is best effort */ }
    return createSsh2Terminal({
      pool: state.pool,
      host,
      hostId: target.hostId,
      remoteCwd,
      cols: spec?.cols,
      rows: spec?.rows,
      term: spec?.terminalType,
      signal: spec?.signal,
      logger: state.logger,
    });
  }
  return spawnOpenSshTerminal({ state, original, spec, host, remoteCwd, executable: availability.path });
}

/** The existing OpenSSH bridge: DSH PTY + a local `ssh -tt` process. */
function spawnOpenSshTerminal({ state, original, spec, host, remoteCwd, executable }) {
  let askpass = null;
  if (host.auth && host.auth.type === 'password') {
    if (!host.auth.password) {
      throw new Error('SSH_PASSWORD_UNAVAILABLE: no stored password for this connection; edit the connection or use a private key/SSH Agent');
    }
    askpass = createPasswordAskpass(host.auth.password, { user: host.user, host: host.host });
  }
  const env = {
    ...(spec.env || {}),
    ...(askpass ? askpass.env : {}),
    DSH_SSH_HOST: host.host,
    DSH_SSH_CWD: remoteCwd,
  };
  let spawned;
  try {
    // Keep the resolved path as one argv entry. ConPTY cannot expand a bare `ssh` to `ssh.exe`.
    const sshArgv = sshTerminalArgv(host, remoteCwd, executable);
    // Preserve the POSIX env wrapper for providers that scrub the environment.
    // On Windows DSH materializes the explicit env overrides for ssh.exe.
    const argv = askpass && process.platform !== 'win32'
      ? ['/usr/bin/env',
        'SSH_ASKPASS=' + askpass.env.SSH_ASKPASS,
        'SSH_ASKPASS_REQUIRE=force',
        'DSH_RW_ASKPASS_FILE=' + askpass.env.DSH_RW_ASKPASS_FILE,
        ...sshArgv]
      : sshArgv;
    spawned = original({
      ...spec,
      argv,
      cwd: os.tmpdir(),
      env,
    });
  } catch (err) {
    if (askpass) askpass.dispose();
    throw err;
  }
  if (askpass) {
    const cleanup = () => askpass.dispose();
    Promise.resolve(spawned).then((handle) => {
      if (handle?.done && typeof handle.done.then === 'function') {
        handle.done.then(cleanup, cleanup);
      } else {
        // A provider without a done promise still must not leak the secret.
        const timer = setTimeout(cleanup, 60_000);
        timer.unref?.();
      }
    }, cleanup);
  }
  return spawned;
}


function installUploads(service, agents, pool) {
  if (!service || typeof service.uploadStream !== 'function' || service.__dshSshToolkitUpload) return service;
  const original = service.uploadStream.bind(service);
  service.uploadStream = async (request) => {
    const agent = agents.get(request.sessionId);
    const target = remoteTarget(agent?.session?.header?.cwd, agent?.session?.header?.cwd);
    if (target === null) return original(request);
    const chunks = [];
    let total = 0;
    for await (const chunk of request.data) {
      const bytes = Buffer.from(chunk);
      total += bytes.length;
      if (total > 256 * 1024 * 1024) throw new Error('upload exceeds the 256 MiB remote-write limit');
      chunks.push(bytes);
    }
    const data = Buffer.concat(chunks);
    await writeRemoteUpload(pool, target.hostId, target.remotePath, request.name, data);
    // Keep the normal attachment receipt (the message card and the model request
    // still work) while the bytes also land in the remote workspace.
    return original({ ...request, data: (async function* () { yield data; })() });
  };
  Object.defineProperty(service, '__dshSshToolkitUpload', { value: true, enumerable: false });
  return service;
}

export function installTerminalLabels(controller, pool) {
  if (!controller) return controller;
  // A plugin hot reload/reinstall re-enters here with a fresh sshPool. Keep the
  // one wrapper (never stack them) but repoint it at the live pool.
  const marker = '__dshSshTerminalState';
  const existing = controller[marker] || controller.__dshSshToolkitLabels;
  if (existing && typeof existing === 'object') {
    existing.pool = pool;
    controller[marker] = existing;
    return controller;
  }
  // Older releases installed a four-argument wrapper and marked the controller
  // with the boolean `true`. That wrapper is an own property shadowing the
  // prototype method and cannot be repaired in place; remove both own wrappers
  // so the original class methods are visible again, then install the fixed one.
  if (controller.__dshSshToolkitLabels === true) {
    try { delete controller.spawn; } catch { /* non-configurable: fall through */ }
    try { delete controller.environment; } catch { /* non-configurable: fall through */ }
  }
  const originalSpawn = controller.spawn.bind(controller);
  const state = { pool };
  // Forward the CALLER'S argument list untouched. DSH's private spawn signature
  // is `(agent, owner, id, prepare, signal)`; the previous wrapper assumed a
  // four-argument shape and shifted `prepare` into `signal`, so every terminal
  // launch failed at `signal.throwIfAborted()`.
  controller.spawn = async function (...args) {
    const terminal = await originalSpawn(...args);
    const agent = args[0];
    const target = remoteTarget(agent?.session?.header?.cwd, agent?.session?.header?.cwd);
    if (target !== null && terminal && terminal.info) {
      const host = state.pool.getHost(target.hostId);
      if (host) terminal.info.title = host.name || host.host;
      terminal.info.cwd = target.remotePath;
    }
    return terminal;
  };
  const originalEnvironment = typeof controller.environment === 'function' ? controller.environment.bind(controller) : null;
  if (originalEnvironment !== null) {
    controller.environment = (agent, signal) => {
      const environment = originalEnvironment(agent, signal);
      const target = remoteTarget(agent?.session?.header?.cwd, agent?.session?.header?.cwd);
      return target === null ? environment : { ...environment, cwd: target.remotePath };
    };
  }
  controller[marker] = state;
  try {
    Object.defineProperty(controller, '__dshSshToolkitLabels', { value: state, enumerable: false, configurable: true });
  } catch { /* legacy non-configurable marker: the dedicated state marker above is authoritative */ }
  return controller;
}
