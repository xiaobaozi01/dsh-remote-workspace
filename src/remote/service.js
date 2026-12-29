// dsh-remote-workspace — host-side Typert remote for the settings-page host editor.
// Settings are not exposed to configuration clients over the wire (the official
// gateway hard-whitelists namespaces — dsh-host-apiproxy/lib/index.js:888
// WEB_SETTINGS_NAMESPACES), so the whole host CRUD lives here:
//   - SshRemoteService: a Cordis Service under key 'ssh' carrying a visible
//     typertRemote binding (bindTypertRemote) — the gateway's validateBinding
//     requires exactly this shape (dsh-api-gateway/lib/index.js:282).
//   - ctx.typert.register(HOST_TYPERT_CONTRIBUTION): strict descriptors so the
//     gateway claims /api/ssh/{testConnection,listHosts,saveHost,deleteHost}
//     (claimsEndpoint) and dispatches to ctx.get('ssh').<method>(...).
// The unredacted stored hosts come from ctx.settings.get('dsh-ssh-hosts') so a
// password-auth host can be tested/saved even when the form left the password
// blank; listHosts redacts before the value leaves the process.
import { Service } from '@deepseek-ai/cordis';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, isAbsolute, posix, resolve } from 'node:path';
import { bindTypertRemote } from '@deepseek-ai/dsh-typert-protocol';
import { SshError, HOST_KEY_UNKNOWN_STAGE, shellQuoteSingle, sshKeyFingerprint, sshKeyTypeFromBlob, appendKnownHost, defaultKnownHostsPath } from '../ssh/pool.js';
import { createPlaceholderDir, hostDisplayName, placeholderDisplayName, placeholderWorkspaceTitle } from '../workspace/placeholder.js';
import { encodeRemotePath, mapLocalToRemote, remoteRoot } from '../workspace/router.js';
import { HOST_TYPERT_CONTRIBUTION, REMOTE_SERVICE, assertContributionShape } from './contract.js';
import { summarizeCopyItems } from './copy-report.js';
import { mergeTestConfig, mergeHostPatch, validateHostConfig, formatHostErrors, redactHosts, hostsSecretsList } from '../hosts/model.js';
import { validateFolderConfig, folderNameTaken, canMoveFolder, folderSubtreeIds, folderPath } from '../hosts/model.js';
import { readHostsDoc } from '../hosts/domain.js';
import { remoteTextWindow, pageOf, queueTerminalCwd, clearTerminalCwd } from '../compat/ui-bridge.js';
import { lsMetaOf } from '../files/ls.js';
import { inspectLocalPath as inspectLocalPathInfo, listLocalDirectory as listLocalDirectoryView } from '../files/local-dir.js';
import {
  archiveNameFor, detectArchiveFormat, extractDirNameFor, isSafeArchiveEntry,
  isValidOwnerPart, isValidRemoteName, uniqueArchiveName,
} from '../files/actions.js';
import { uniqueTransferName } from '../transfers/paths.js';
import {
  buildRemoteNameSearchCommand, parseRemoteNameSearchOutput, rankNameSearchEntries,
  toWorkdirRelative, NAME_SEARCH_MAX_RESULTS, NAME_SEARCH_MAX_QUERY,
} from '../tools/search-core.js';
import { scanSshConfig as scanLocalSshConfig } from '../hosts/config-scan.js';

// ── TOFU host-side structured error surface ────────────────────────────────
// The gateway (dsh-api-gateway) serializes only the message of a thrown error
// (see rpcFailure: code/message/details), dropping structured fields
// (stage/fingerprint/rawKeyBase64 etc.). So host-key-unknown is always reported as
// a method return value, not thrown — testConnection already returns {ok:false,error};
// browsing methods (resolveRemoteHome/listRemoteDir) return the same shape on a
// connect-stage host-key-unknown, which the frontend uses to show the trust dialog.
function isHostKeyUnknown(err) {
  return err instanceof SshError && err.isHostKeyUnknown;
}
// Unified structured host-key-unknown return value (same fields as ssh-core's testConnection).
function hostKeyUnknownResult(err) {
  return {
    ok: false,
    stage: HOST_KEY_UNKNOWN_STAGE,
    hostId: err.hostId,
    host: err.host,
    port: err.port,
    fingerprint: err.fingerprint,
    rawKeyBase64: err.rawKeyBase64,
    keyType: err.keyType,
    message: err.message,
  };
}
// Try to connect with the stored cfg. Returns { result: 'host-key-unknown', ... } on
// a host-key-unknown, rethrows other errors, and { result: 'conn', conn } on success.
async function acquireStoredOrHostKeyUnknown(acquireFn, id) {
  try {
    const conn = await acquireFn(id);
    return { result: 'conn', conn };
  } catch (err) {
    if (isHostKeyUnknown(err)) return { result: 'host-key-unknown', err };
    throw err;
  }
}

/**
 * The connection-affecting fields of a stored HostConfig. A change in any of
 * them means pooled connections built from the old record are stale.
 */
function connectionShape(host) {
  const h = host && typeof host === 'object' ? host : {};
  const auth = h.auth && typeof h.auth === 'object' ? h.auth : {};
  return JSON.stringify([
    String(h.host ?? ''),
    Number(h.port ?? 22) || 22,
    String(h.user ?? ''),
    String(auth.type ?? ''),
    String(auth.privateKeyPath ?? ''),
    String(auth.password ?? ''),
    String(h.knownHostsPath ?? ''),
    String(h.proxyJump ?? ''),
    String(h.proxyCommand ?? ''),
    Number(h.connectTimeoutMs ?? 0),
    Number(h.keepaliveIntervalMs ?? 0),
  ]);
}

/**
 * True when a stored title is one of the shapes this plugin auto-generated for a
 * placeholder workspace and can therefore be safely rewritten: the base64
 * segment, "basename · host" (older), or "host / basename" (previous). A title a
 * user typed themselves matches none of these and is preserved.
 * @param title current stored title.
 * @param remotePath absolute remote path of the placeholder.
 * @param hostName host display name (or host id) for the host-prefixed shapes.
 */
function isLegacyPlaceholderTitle(title, remotePath, hostName) {
  if (typeof title !== 'string' || title.length === 0) return false;
  const base = remotePath.split('/').filter(Boolean).pop() || 'root';
  return title === encodeRemotePath(remotePath)
    || title === hostName + ' / ' + base
    || title === base + ' · ' + hostName;
}

// ── Update check (GitHub tags) ─────────────────────────────────────────────
// The desktop Harness has no update prompt for third-party plugins (only the
// official catalog gets installTarget/Update). Upstream reads its own repo's
// tags; this fork has no release repo yet, so the probe is disabled and the
// settings footer only shows the installed version. Re-enable by setting
// UPDATE_CHECK_ENABLED to true and pointing UPDATE_REPO at the new repo.
const UPDATE_REPO = 'xiaobaozi01/dsh-remote-workspace';
const UPDATE_CHECK_ENABLED = false;
const UPDATE_TAGS_URL = 'https://api.github.com/repos/' + UPDATE_REPO + '/tags?per_page=100';
const UPDATE_RELEASES_URL = 'https://github.com/' + UPDATE_REPO + '/releases';
const UPDATE_TTL_MS = 6 * 60 * 60 * 1000;
const UPDATE_FAILURE_TTL_MS = 10 * 60 * 1000;
const PLUGIN_VERSION = (() => {
  try {
    return String(JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version || '0.0.0');
  } catch {
    return '0.0.0';
  }
})();

/** Parse "1.2.3" or "v1.2.3" into [major, minor, patch]; null for anything else (rc/, nightly, etc.). */
export function parseSemver(value) {
  if (typeof value !== 'string') return null;
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(value.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Semver ordering for parseSemver tuples: negative when a < b, 0 when equal, positive when a > b. */
export function compareSemver(a, b) {
  if (!a || !b) return 0;
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/**
 * Highest stable semver tag in a GitHub tags payload.
 * @param tags - API payload: [{ name: 'v1.2.3' }, ...] (strings also accepted).
 * @returns { tag, version, semver } | null when the repo has no stable tag yet.
 */
export function latestVersionTag(tags) {
  if (!Array.isArray(tags)) return null;
  let best = null;
  for (const entry of tags) {
    const raw = typeof entry === 'string' ? entry : entry && typeof entry.name === 'string' ? entry.name : '';
    const semver = parseSemver(raw);
    if (!semver) continue;
    if (best === null || compareSemver(semver, best.semver) > 0) {
      const name = raw.trim();
      best = { tag: name, version: name.replace(/^v/, ''), semver };
    }
  }
  return best;
}

// Reuse window for reachability probes. The client polls every 10s from two
// places (sidebar rows and the session header); one window equals that cadence,
// so each tick re-probes while two callers landing in the same window share one
// SSH dial (see probeHostPresence: the timestamp is taken when the probe starts,
// otherwise a slow probe would make the next tick look fresh).
const PRESENCE_TTL_MS = 10_000;
// Same cadence for the file-channel probe behind the header's SFTP dot; it runs
// on the pooled connection, so it costs two execs, not a new SSH login.
const CAPABILITY_TTL_MS = 10_000;
function handlePathJoin(...parts) { return parts.join('/').replace(/\/+/g, '/'); }
function messageOfError(err) {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && typeof err.message === 'string') return err.message;
  return String(err == null ? '' : err);
}

/** Numeric SFTP status (SSH_FX_*) carried by an ssh2 error, or null. */
function remoteSftpStatus(err) {
  const value = Number(err && (err.sftpStatus ?? err.code));
  return Number.isInteger(value) && value >= 0 && value <= 8 ? value : null;
}

/** A stable symbolic code for one copy item failure (SFTP status first). */
function remoteFailureCode(err, fallback) {
  const status = remoteSftpStatus(err);
  if (status === 3) return 'SSH_FX_PERMISSION_DENIED';
  if (status === 4) return 'SSH_FX_FAILURE';
  if (status === 2) return 'SSH_FX_NO_SUCH_FILE';
  if (status === 6 || status === 7) return 'SSH_FX_CONNECTION_LOST';
  if (status === 8) return 'SSH_FX_OP_UNSUPPORTED';
  if (err && typeof err.code === 'string' && /^[A-Z][A-Z0-9_]+$/.test(err.code)) return err.code;
  if (err && (err.reason === 'exists' || err.code === 'EEXIST')) return 'TARGET_EXISTS';
  const text = messageOfError(err);
  if (/permission denied|not permitted|access denied|EACCES|EPERM/i.test(text)) return 'SSH_FX_PERMISSION_DENIED';
  if (/no such file|ENOENT/i.test(text)) return 'SSH_FX_NO_SUCH_FILE';
  if (/not connected|econnreset|econnrefused|etimedout|enotfound|socket hang up|connection (?:lost|closed)|ssh.*closed/i.test(text)) return 'SSH_FX_CONNECTION_LOST';
  if (/\bFailure\b/.test(text)) return 'SSH_FX_FAILURE';
  return fallback;
}

/**
 * Build the per-item failure: stage, code, message, retry policy. A connection
 * failure is marked verifyFirst so the UI re-reads the server before re-sending.
 */
function copyFailure(err, stage, fallbackCode, side) {
  const text = messageOfError(err);
  const code = remoteFailureCode(err, fallbackCode);
  const permission = code === 'SSH_FX_PERMISSION_DENIED' || /permission denied|not permitted|access denied|EACCES|EPERM/i.test(text);
  const connection = code === 'SSH_FX_CONNECTION_LOST'
    || /not connected|econnreset|econnrefused|etimedout|enotfound|socket hang up|connection (?:lost|closed)|ssh.*closed/i.test(text);
  const resolvedSide = side || inferCopySide(err, stage);
  return {
    ok: false,
    stage,
    side: resolvedSide,
    code,
    message: text,
    retryable: true,
    needsPermission: permission,
    verifyFirst: connection,
    unconfirmed: connection,
  };
}

/**
 * Which side of a copy/move failed, when the message makes it identifiable.
 * read-source is always the source; command failures are classified from the
 * remote stderr (source stat/read errors vs destination write errors).
 */
function inferCopySide(err, stage) {
  if (stage === 'read-source') return 'source';
  const text = messageOfError(err);
  if (/cannot stat|no such file|not found|source/i.test(text)) return 'source';
  if (/permission denied|not permitted|access denied|read-only|file exists|already exists|is a directory|no space|quota|destination|target/i.test(text)) return 'target';
  return 'unknown';
}

/**
 * Publish a staged copy without clobbering. Prefers the backend's exclusive
 * rename; a backend that can only stat+rename is still guarded server-side, and
 * one that cannot publish at all is refused (the target stays untouched).
 */
async function publishRemoteExclusive(fs, temp, target, hostId, stage) {
  if (fs && typeof fs.renameExclusive === 'function') {
    await fs.renameExclusive(temp, target);
    return;
  }
  if (!fs || typeof fs.stat !== 'function' || typeof fs.rename !== 'function') {
    throw new SshError({ hostId, stage, code: 'EXCLUSIVE_UNSUPPORTED', message: 'the remote backend cannot publish without overwriting' });
  }
  if (await fs.stat(target)) {
    throw new SshError({ hostId, stage, code: 'TARGET_EXISTS', reason: 'exists', message: 'a file or folder with that name already exists' });
  }
  await fs.rename(temp, target);
}

/**
 * Best-effort mode/mtime preservation after a copy. A failure here is an
 * attribute warning, never a lost file: the content already landed.
 */
async function preserveRemoteAttributes(fs, sourceStat, target) {
  const warnings = [];
  const mode = Number(sourceStat && sourceStat.mode);
  const mtime = Number(sourceStat && sourceStat.mtime);
  if (Number.isInteger(mode) && mode > 0 && typeof fs.chmod === 'function') {
    try {
      await fs.chmod(target, mode & 0o7777);
    } catch (err) {
      warnings.push({ code: 'permission-not-preserved', stage: 'attribute', path: target, message: messageOfError(err) });
    }
  }
  if (Number.isFinite(mtime) && mtime > 0 && typeof fs.utimes === 'function') {
    try {
      await fs.utimes(target, mtime, mtime);
    } catch (err) {
      warnings.push({ code: 'mtime-not-preserved', stage: 'attribute', path: target, message: messageOfError(err) });
    }
  }
  return warnings;
}

// Remote text preview bounds (right-sidebar file tab): one page, and the largest
// file the fallback path will read whole when the awk window is unavailable.
const READ_TEXT_PAGE_BYTES = 2 * 1024 * 1024;
const READ_TEXT_MAX_FILE_BYTES = 32 * 1024 * 1024;
const READ_TEXT_MAX_LINES = 5000;

export class SshRemoteService extends Service {
  constructor(ctx, sshPool) {
    super(ctx, REMOTE_SERVICE);
    this.typertRemote = bindTypertRemote(this, REMOTE_SERVICE);
    this.sshPool = sshPool;
    this.resolveStored = () => undefined;
    this.testHostKeyPrompts = new Map();
    this.trustWriteTail = Promise.resolve();
    this.hostsTable = null; // opened dsh-ssh-hosts `hosts` table — set inside ctx.inject
    this.foldersTable = null; // opened dsh-ssh-hosts `folders` table — set inside ctx.inject
    // workspaceRegistry resolved lazily (defaults to Cordis ctx.get; a test can inject a stub).
    // A placeholder workspace record's title must be written explicitly at creation
    // (the official workspace.create wire carries no title).
    this.resolveWorkspaceRegistry = () => this.ctx?.get?.('workspaceRegistry');
    this.env = process.env;
    this.operations = new Map();
    this.capabilityCache = new Map(); // environment for placeholder-root resolution (DSH_SSH_REMOTE_ROOT > DSH_HOME > ~/.dsh); injectable in tests
    // Sidebar presence probes: cached per host id (see workspacePresence) and
    // de-duplicated so overlapping polls never open parallel connections.
    this.presenceCache = new Map(); // hostId → { at, status }
    this.presenceInflight = new Map(); // hostId → Promise<'online' | 'offline'>
    this.titleMigration = null; // in-flight legacy title pass (retried until clean)
    // Update check state: one GitHub tags read per TTL (shorter after a failure),
    // and an injectable fetch so tests never touch the network.
    this.version = PLUGIN_VERSION;
    this.updateCheckEnabled = UPDATE_CHECK_ENABLED;
    this.updateResult = null;
    this.updateCheckedAt = 0;
    this.updateInflight = null;
    this.fetchImpl = (...args) => fetch(...args);
    // Terminal allocations are serialized so the one-shot remote-cwd hand-off
    // (src/compat/ui-bridge.js queueTerminalCwd) can only be consumed by the
    // allocation that queued it, even when two tabs are opened at once.
    this.terminalLaunchTail = Promise.resolve();
  }

  /** Inject-time hook: supply the stored-host lookup (domain access is only safe inside ctx.inject). */
  setStoredResolver(fn) {
    this.resolveStored = typeof fn === 'function' ? fn : () => undefined;
  }

  /** Inject-time hook: supply the opened domain `hosts` table for CRUD reads/writes. */
  setHostsTable(table) {
    this.hostsTable = table && typeof table.entries === 'function' ? table : null;
  }

  /** Inject-time hook: supply the opened domain `folders` table for tree CRUD. */
  setFoldersTable(table) {
    this.foldersTable = table && typeof table.entries === 'function' ? table : null;
  }

  /** The stored (unredacted) HostConfig for one host id, or undefined. */
  getStoredHost(id) {
    if (!id || !this.hostsTable) return undefined;
    try {
      return this.hostsTable.get(String(id)) ?? undefined;
    } catch {
      return undefined;
    }
  }

  /** One stored folder, or undefined. */
  getStoredFolder(id) {
    if (!id || !this.foldersTable) return undefined;
    try {
      return this.foldersTable.get(String(id)) ?? undefined;
    } catch {
      return undefined;
    }
  }

  /** Current folders dict (tolerant of an unopened table). */
  readFolders() {
    const folders = {};
    if (!this.foldersTable) return folders;
    try {
      for (const [id, folder] of this.foldersTable.entries()) folders[id] = folder;
    } catch {
      // unopened/closed table: keep the empty dict
    }
    return folders;
  }

  /** Inject-time hook: supply the workspaceRegistry lookup (defaults to lazy ctx.get). */
  setWorkspaceRegistry(fn) {
    this.resolveWorkspaceRegistry = typeof fn === 'function' ? fn : () => undefined;
  }

  /** Current hosts + folders state (UNREDACTED) and writability. */
  readState() {
    const { hosts, folders } = readHostsDoc(this.hostsTable, this.foldersTable);
    // The domain form serializes writes itself and has no namespace revision;
    // listHosts keeps the `revision` field (always 0) so the existing client
    // contract and its optimistic-concurrency code path stay wire-compatible.
    return { hosts, folders, revision: 0, writable: true };
  }

  /** Map a storage write rejection to a clear, wire-safe error. */
  wrapWriteError(error, verb) {
    const raw = error instanceof Error ? error : error && typeof error === 'object' ? error : { message: String(error) };
    const text = String(raw.message ?? '');
    return new Error(verb + '失败: ' + text);
  }

  /**
   * Create or update one folder. Nested folders are a parentId chain; saving a
   * new parent moves the folder, with self/descendant targets rejected.
   * @param id folder id (stable; generated by the client for a new folder)
   * @param patch { name, parentId } form values
   * @returns { ok: true }
   */
  async saveFolder(id, patch, revision) {
    const folderId = id != null ? String(id) : '';
    if (!folderId) throw new Error('saveFolder: folder id is required');
    const table = this.foldersTable;
    if (!table) throw new Error('saveFolder: storage unavailable');
    const folders = this.readFolders();
    const current = folders[folderId];
    const p = patch && typeof patch === 'object' ? patch : {};
    const next = {
      id: folderId,
      name: p.name !== undefined ? String(p.name).trim() : String(current?.name ?? '').trim(),
      parentId: p.parentId !== undefined ? String(p.parentId).trim() : String(current?.parentId ?? '').trim(),
    };
    const checked = validateFolderConfig(next);
    if (!checked.ok) throw new Error('saveFolder: 文件夹配置无效 (' + formatHostErrors(checked.errors) + ')');
    if (next.parentId && !folders[next.parentId]) throw new Error('saveFolder: 目标文件夹不存在');
    if (!canMoveFolder(folders, folderId, next.parentId)) throw new Error('saveFolder: 不能把文件夹移动到自身或子文件夹');
    if (folderNameTaken(folders, next.parentId, next.name, folderId)) throw new Error('saveFolder: 同一目录下已有同名文件夹');
    try {
      await table.put(folderId, next);
    } catch (error) {
      throw this.wrapWriteError(error, '保存文件夹');
    }
    return { ok: true };
  }

  /**
   * Delete one folder subtree: every descendant folder and every connection in
   * them. Missing folders are idempotent. @returns { ok: true }
   */
  async deleteFolder(id, revision) {
    const folderId = id != null ? String(id) : '';
    if (!folderId) throw new Error('deleteFolder: folder id is required');
    const table = this.foldersTable;
    if (!table) throw new Error('deleteFolder: storage unavailable');
    const folders = this.readFolders();
    if (!folders[folderId]) return { ok: true };
    const subtree = folderSubtreeIds(folders, folderId);
    const hostIds = [];
    if (this.hostsTable) {
      try {
        for (const [hostId, host] of this.hostsTable.entries()) {
          if (subtree.has(String(host?.folderId ?? '').trim())) hostIds.push(hostId);
        }
      } catch {
        // unreadable table: let the deletes below surface the real failure
      }
    }
    try {
      for (const hostId of hostIds) await this.hostsTable.delete(hostId);
      for (const subId of subtree) await table.delete(subId);
    } catch (error) {
      throw this.wrapWriteError(error, '删除文件夹');
    }
    return { ok: true };
  }

  /**
   * Move one connection or folder to a parent folder ('' = root). Cycles are
   * rejected for folders; the target folder must exist for both kinds.
   * @param kind 'host' | 'folder'
   * @param id node id
   * @param parentId destination folder id, '' for the root
   * @returns { ok: true }
   */
  async moveNode(kind, id, parentId, revision) {
    const nodeKind = String(kind ?? '');
    const nodeId = id != null ? String(id) : '';
    const parent = parentId != null ? String(parentId).trim() : '';
    if (!nodeId) throw new Error('moveNode: node id is required');
    const folders = this.readFolders();
    if (parent && !folders[parent]) throw new Error('moveNode: 目标文件夹不存在');
    try {
      if (nodeKind === 'host') {
        const host = this.getStoredHost(nodeId);
        if (!host) throw new Error('moveNode: 主机不存在');
        if (!this.hostsTable) throw new Error('moveNode: storage unavailable');
        const next = { ...host, id: nodeId };
        if (parent) next.folderId = parent;
        else delete next.folderId;
        await this.hostsTable.put(nodeId, next);
        return { ok: true };
      }
      if (nodeKind === 'folder') {
        if (!folders[nodeId]) throw new Error('moveNode: 文件夹不存在');
        if (!canMoveFolder(folders, nodeId, parent)) throw new Error('moveNode: 不能把文件夹移动到自身或子文件夹');
        if (!this.foldersTable) throw new Error('moveNode: storage unavailable');
        const next = { ...folders[nodeId], id: nodeId };
        if (parent) next.parentId = parent;
        else delete next.parentId;
        await this.foldersTable.put(nodeId, next);
        return { ok: true };
      }
    } catch (error) {
      if (error instanceof Error && /^moveNode: (主机不存在|文件夹不存在|不能把|storage unavailable)/.test(error.message)) throw error;
      throw this.wrapWriteError(error, '移动节点');
    }
    throw new Error('moveNode: kind must be host or folder');
  }

  /**
   * Test a connection. request = { cfg: partial HostConfig }. Secret/auth
   * gaps are filled from the stored (unredacted) settings value when present.
   * @returns { ok: true, banner? } | { ok: false, error }  (SshPool.testConnection)
   */
  async testConnection(request) {
    const req = request && typeof request === 'object' ? request : {};
    const cfg = req.cfg && typeof req.cfg === 'object' ? req.cfg : {};
    let stored;
    try {
      stored = this.resolveStored(cfg.id) ?? undefined;
    } catch {
      stored = undefined;
    }
    const effective = mergeTestConfig(cfg, stored);
    const result = await this.sshPool.testConnection(effective);
    if (result?.stage !== HOST_KEY_UNKNOWN_STAGE) return result;

    // The rejected endpoint can be the draft itself or a saved jump host.
    // Keep its address and trust file on the service so the confirmation
    // cannot substitute a different endpoint or file.
    const direct = result.hostId === (effective.id ?? '');
    const tested = direct ? effective : this.resolveStored(result.hostId);
    if (!tested || tested.host !== result.host || (tested.port ?? 22) !== result.port) return result;
    const path = (direct ? stored?.knownHostsPath : tested.knownHostsPath) || defaultKnownHostsPath();
    if ((tested.knownHostsPath || defaultKnownHostsPath()) !== path) return result;
    const trustPrompt = randomUUID();
    const prompts = this.testHostKeyPrompts;
    if (prompts.size >= 128) prompts.delete(prompts.keys().next().value);
    prompts.set(trustPrompt, {
      hostId: result.hostId, host: result.host, port: result.port,
      knownHostsPath: path, fingerprint: result.fingerprint, rawKeyBase64: result.rawKeyBase64,
    });
    return { ...result, trustPrompt };
  }

  /**
   * List hosts for the editor: REDACTED dict + revision (optimistic
   * concurrency for saveHost/deleteHost) + secrets + writability.
   * @returns { hosts: {id: redacted HostConfig}, secrets: [{path, set}], revision, writable }
   */
  listHosts() {
    const { hosts, folders, revision, writable } = this.readState();
    return { hosts: redactHosts(hosts), folders, secrets: hostsSecretsList(hosts), revision, writable };
  }

  /**
   * Discover hosts already configured for the local OpenSSH client
   * (~/.ssh/config, ~/.ssh/config.d/* and Include files). VS Code's Remote-SSH
   * extension reads the same file, so this is the "import what I already have"
   * source for the settings page. Read-only; never throws for a missing file.
   * @returns { sources: string[], hosts: [{alias,host,port,user,identityFile,proxyJump}], errors: string[] }
   */
  async scanSshConfig() {
    const result = await scanLocalSshConfig();
    return { sources: result.sources, hosts: result.hosts, errors: result.errors };
  }

  /**
   * Drop pooled connections whose transport was built from a changed or deleted
   * host: the host itself and every host whose ProxyJump chain reaches it
   * (transitively). Their stored config changed, so an open SshConn (or a
   * tunnel through an open jump host) would keep using the old endpoint/auth
   * until it happened to die. Also clear the short-lived presence/capability
   * caches so the UI re-probes the new topology. Failures are non-fatal: the
   * store write already succeeded and a later operation reconnects anyway.
   */
  async _invalidateHostConnections(hostId) {
    const id = String(hostId ?? '');
    if (!id) return;
    let hosts = {};
    try {
      hosts = this.readState().hosts || {};
    } catch {
      hosts = {};
    }
    const affected = new Set([id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const [candidateId, host] of Object.entries(hosts)) {
        if (affected.has(candidateId)) continue;
        const jump = host && typeof host.proxyJump === 'string' ? host.proxyJump.trim() : '';
        if (jump && affected.has(jump)) {
          affected.add(candidateId);
          grew = true;
        }
      }
    }
    for (const affectedId of affected) {
      try { this.presenceCache?.delete?.(affectedId); } catch { /* cache only */ }
      try { this.capabilityCache?.delete?.(affectedId); } catch { /* cache only */ }
    }
    const pool = this.sshPool;
    if (!pool || typeof pool.invalidate !== 'function') return;
    await Promise.all([...affected].map((affectedId) => {
      try {
        return Promise.resolve(pool.invalidate(affectedId)).catch(() => {});
      } catch {
        return undefined;
      }
    }));
  }

  /**
   * Create or update one host. Positional wire args (Typert dispatch order):
   *   id     the host id the entry is written under (authoritative).
   *   patch  the form HostConfig (auth.password present ONLY when the user
   *          typed a new one; omitted/blank = keep the stored secret).
   *   revision  the settings revision listHosts returned — optimistic
   *          concurrency: a namespace that moved past it rejects the write
   *          with SETTINGS_CONFLICT so the client can prompt a refresh.
   * The patch is merged over the stored entry with the write-only-password
   * semantics (blank = keep stored; switch to key = clear), re-validated
   * host-side (remote values are not trusted), then written as one settings
   * mutate set-op. @returns { ok: true }
   */
  async saveHost(id, patch, revision) {
    const hostId = id != null ? String(id) : '';
    if (!hostId) throw new Error('saveHost: host id is required');
    const table = this.hostsTable;
    if (!table) throw new Error('saveHost: storage unavailable');
    const current = this.getStoredHost(hostId);
    const next = mergeHostPatch(current, patch, hostId);
    const checked = validateHostConfig(next);
    if (!checked.ok) throw new Error('saveHost: 主机配置无效 (' + formatHostErrors(checked.errors) + ')');
    if (next.folderId && !this.getStoredFolder(next.folderId)) throw new Error('saveHost: 文件夹不存在 (' + next.folderId + ')');
    try {
      await table.put(hostId, { ...next, id: hostId });
    } catch (error) {
      throw this.wrapWriteError(error, '保存主机');
    }
    // Renames/folder moves do not change how a connection is built; tearing
    // down live sessions for them would only surprise the user. Everything
    // else (endpoint, auth, transport, timeouts) must take effect immediately.
    if (!current || connectionShape(current) !== connectionShape(next)) {
      await this._invalidateHostConnections(hostId);
    }
    return { ok: true };
  }

  /**
   * Delete one host entry (settings mutate unset of ['hosts', id]). Missing
   * ids are idempotent. revision is the same optimistic-concurrency guard as
   * saveHost. @returns { ok: true }
   */
  async deleteHost(id, revision) {
    const hostId = id != null ? String(id) : '';
    if (!hostId) throw new Error('deleteHost: host id is required');
    const table = this.hostsTable;
    if (!table) throw new Error('deleteHost: storage unavailable');
    if (this.getStoredHost(hostId) === undefined) return { ok: true };
    try {
      await table.delete(hostId);
    } catch (error) {
      throw this.wrapWriteError(error, '删除主机');
    }
    // Dependents still reference the removed id; drop their pooled tunnels so
    // the next operation reports the missing jump host instead of reusing it.
    await this._invalidateHostConnections(hostId);
    return { ok: true };
  }

  // ---------- Remote directory browsing + placeholder creation ----------
  // Connection endpoints resolve the STORED (unredacted) HostConfig and reuse the
  // connection pool; failures become SshError.
  async _acquireStored(hostId) {
    const id = hostId != null ? String(hostId) : '';
    if (!id) throw new SshError({ hostId: id, stage: 'resolve-host', message: 'host id is required' });
    const cfg = this.resolveStored(id);
    if (!cfg || typeof cfg !== 'object') {
      throw new SshError({ hostId: id, stage: 'resolve-host', message: 'remote host "' + id + '" is not configured in dsh-ssh-hosts' });
    }
    return this.sshPool.acquire({ ...cfg, id });
  }

  async _withRemote(hostId, fn) {
    const id = hostId != null ? String(hostId) : '';
    const aq = await acquireStoredOrHostKeyUnknown((h) => this._acquireStored(h), id);
    if (aq.result === 'host-key-unknown') return hostKeyUnknownResult(aq.err);
    const conn = aq.conn;
    try {
      return await fn(conn);
    } finally {
      this.sshPool.release(conn);
    }
  }

  async _execChecked(conn, hostId, cmd, stage, timeoutMs = 30000, signal) {
    const r = await conn.exec(cmd, { timeoutMs, maxStdoutBytes: 4 * 1024 * 1024, signal });
    if (r.code !== 0) {
      const tail = String(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join('\n');
      throw new SshError({ hostId, stage, message: (tail || 'remote command failed') + ' (exit ' + r.code + ')' });
    }
    return r;
  }

  _absoluteRemote(value, stage) {
    const target = typeof value === 'string' ? posix.normalize(value) : '';
    if (!posix.isAbsolute(target) || target.includes('\u0000') || target === '/') {
      throw new SshError({ hostId: '', stage, message: stage + ': absolute path required' });
    }
    return target;
  }

  /**
   * Resolve a terminal target. This is deliberately separate from
   * `_absoluteRemote`: a remote workspace may legitimately be the filesystem
   * root '/', and a terminal may start there or anywhere below it. File
   * mutations keep `_absoluteRemote`'s root guard (deleting '/' stays refused).
   * @param value - requested remote directory
   * @returns normalized absolute path, including '/'
   */
  _absoluteTerminalPath(value) {
    const target = typeof value === 'string' ? posix.normalize(value) : '';
    if (!posix.isAbsolute(target) || target.includes('\u0000')) {
      throw new SshError({ hostId: '', stage: 'terminal', message: 'terminal: absolute path required' });
    }
    return target;
  }

  async _uniqueChild(fs, parent, name) {
    const entries = await fs.listDir(parent);
    return uniqueTransferName(name, entries.map((entry) => entry.name));
  }

  async mkdirRemotePath(hostId, parent, name) {
    const id = String(hostId || '');
    const dir = this._absoluteRemote(parent, 'mkdir');
    if (!isValidRemoteName(name)) throw new SshError({ hostId: id, stage: 'mkdir', message: 'mkdirRemotePath: invalid name' });
    const target = posix.join(dir, String(name).trim());
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      if (await fs.stat(target)) throw new SshError({ hostId: id, stage: 'mkdir', code: 'TARGET_EXISTS', path: target, message: 'a file or folder with that name already exists' });
      await fs.mkdir(target);
      return { path: target };
    });
  }

  async createRemoteFile(hostId, parent, name) {
    const id = String(hostId || '');
    const dir = this._absoluteRemote(parent, 'create-file');
    if (!isValidRemoteName(name)) throw new SshError({ hostId: id, stage: 'create-file', message: 'createRemoteFile: invalid name' });
    const target = posix.join(dir, String(name).trim());
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      if (await fs.stat(target)) throw new SshError({ hostId: id, stage: 'create-file', code: 'TARGET_EXISTS', path: target, message: 'a file or folder with that name already exists' });
      try {
        await fs.writeFileAtomic(target, Buffer.alloc(0));
      } catch (err) {
        if (err && typeof err === 'object') { err.operation = 'create'; if (!err.path) err.path = target; }
        throw err;
      }
      return { path: target };
    });
  }

  async deleteRemotePaths(hostId, paths) {
    const id = String(hostId || '');
    const list = Array.from(Array.isArray(paths) ? paths : [], (value) => this._absoluteRemote(value, 'delete'));
    if (list.length === 0) return { deleted: [] };
    return this._withRemote(id, async (conn) => {
      await this._execChecked(conn, id, 'rm -rf ' + list.map(shellQuoteSingle).join(' '), 'delete', 5 * 60 * 1000);
      return { deleted: list };
    });
  }

  /**
   * Copy/move one or more remote paths into a directory.
   *
   * Batch semantics: every item returns a { source, target, ok, stage, code,
   * message } result, so a partial failure keeps the successful items and the
   * UI can retry only the failed ones. Stages distinguish reading the source,
   * creating a new target, and replacing an existing target.
   *
   * options.exclusive / options.noOverwrite / options.deliver (or a 5th boolean)
   * skips the target-directory listing entirely: the requested file name is
   * used as-is and the target is published with the backend's exclusive rename,
   * so a same-name file is rejected atomically instead of silently overwritten.
   * options.name supplies that explicit name for a single source.
   */
  async copyRemotePaths(hostId, paths, destDir, move, options) {
    const id = String(hostId || '');
    let opts = options;
    let doMove = !!move;
    if (move && typeof move === 'object') { opts = move; doMove = !!opts.move; }
    if (!opts || typeof opts !== 'object') opts = {};
    const noOverwrite = !!(opts.exclusive || opts.noOverwrite || opts.deliver);
    const explicitName = opts.name != null ? String(opts.name).trim() : (opts.targetName != null ? String(opts.targetName).trim() : '');
    const targetDir = this._absoluteRemote(destDir, doMove ? 'move' : 'copy');
    const sources = Array.from(Array.isArray(paths) ? paths : [], (value) => this._absoluteRemote(value, doMove ? 'move' : 'copy'));
    if (sources.length === 0) return { paths: [], items: [], total: 0, failed: 0, done: 0 };
    if (explicitName !== '' && !isValidRemoteName(explicitName)) {
      throw new SshError({ hostId: id, stage: doMove ? 'move' : 'copy', message: (doMove ? 'move' : 'copy') + ': invalid target name' });
    }
    if (explicitName !== '' && sources.length > 1) {
      throw new SshError({ hostId: id, stage: doMove ? 'move' : 'copy', message: (doMove ? 'move' : 'copy') + ': an explicit target name requires a single source' });
    }
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      const out = [];
      const items = [];
      const runItem = async (source) => {
        const base = explicitName !== '' ? explicitName : posix.basename(source);
        const item = {
          source, target: '', ok: false, stage: 'read-source', code: '', message: '',
          retryable: true, warnings: [], verifyFirst: false,
        };
        // 1. Read the source. Missing/unreadable source is its own phase, never
        //    reported as a target problem.
        let sourceStat;
        try {
          sourceStat = await fs.stat(source);
        } catch (err) {
          return Object.assign(item, copyFailure(err, 'read-source', 'SOURCE_UNREADABLE', 'source'));
        }
        if (!sourceStat) {
          return Object.assign(item, {
            ok: false, stage: 'read-source', code: 'SSH_FX_NO_SUCH_FILE',
            message: 'the source no longer exists', retryable: true,
          });
        }
        // 2. Create the target. Exclusive delivery skips the partner listing and
        //    publishes under the requested name; a duplicate is refused by the
        //    backend instead of being silently overwritten.
        if (noOverwrite) {
          const target = posix.join(targetDir, base);
          item.target = target;
          let existing;
          try {
            existing = await fs.stat(target);
          } catch (err) {
            return Object.assign(item, copyFailure(err, 'create-target', 'TARGET_UNVERIFIED', 'target'));
          }
          if (existing) {
            return Object.assign(item, {
              ok: false, stage: 'create-target', code: 'TARGET_EXISTS',
              message: 'a file or folder with that name already exists',
              retryable: true, renameFirst: true, side: 'target',
            });
          }
          const temp = posix.join(targetDir, '.dsh-copy-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8));
          try {
            await this._execChecked(conn, id, (doMove ? 'mv ' : 'cp -R ') + shellQuoteSingle(source) + ' ' + shellQuoteSingle(temp), doMove ? 'move' : 'copy');
            await publishRemoteExclusive(fs, temp, target, id, 'create-target');
            item.ok = true;
            item.stage = 'done';
            out.push(target);
            if (!doMove) item.warnings = await preserveRemoteAttributes(fs, sourceStat, target);
          } catch (err) {
            try { await fs.unlink(temp); } catch { /* best effort */ }
            Object.assign(item, copyFailure(err, 'create-target', doMove ? 'MOVE_FAILED' : 'COPY_FAILED', inferCopySide(err, 'create-target')));
            if (item.code === 'TARGET_EXISTS') item.renameFirst = true;
          }
          return item;
        }
        // Non-exclusive legacy behavior: pick a free name by listing the target
        // directory. The listing itself is a distinct failing phase.
        let target;
        try {
          target = posix.join(targetDir, await this._uniqueChild(fs, targetDir, base));
        } catch (err) {
          return Object.assign(item, copyFailure(err, 'create-target', 'TARGET_LIST_FAILED', 'target'));
        }
        item.target = target;
        try {
          await this._execChecked(conn, id, (doMove ? 'mv ' : 'cp -R ') + shellQuoteSingle(source) + ' ' + shellQuoteSingle(target), doMove ? 'move' : 'copy');
          item.ok = true;
          item.stage = 'done';
          out.push(target);
          if (!doMove) item.warnings = await preserveRemoteAttributes(fs, sourceStat, target);
        } catch (err) {
          Object.assign(item, copyFailure(err, 'create-target', doMove ? 'MOVE_FAILED' : 'COPY_FAILED', inferCopySide(err, 'create-target')));
        }
        return item;
      };
      for (const source of sources) items.push(await runItem(source));
      const summary = summarizeCopyItems(items);
      return { paths: out, items, ...summary };
    });
  }

  async duplicateRemotePath(hostId, path) {
    const source = this._absoluteRemote(path, 'duplicate');
    return this.copyRemotePaths(hostId, [source], posix.dirname(source), false);
  }

  async syncLocalRemote(hostId, remotePath, localPath, direction) {
    const id = String(hostId || '');
    const remote = this._absoluteRemote(remotePath, 'local-sync');
    const host = this.sshPool.getHost(id);
    if (!host) throw new SshError({ hostId: id, stage: 'local-sync', message: 'host not found' });
    if (!host.auth || host.auth.type !== 'key' || !host.auth.privateKeyPath) {
      throw new SshError({ hostId: id, stage: 'local-sync', message: 'local sync requires key authentication' });
    }
    let local = String(localPath || '').trim();
    if (local === '~') local = homedir();
    else if (local.startsWith('~/')) local = resolve(homedir(), local.slice(2));
    if (!isAbsolute(local)) throw new SshError({ hostId: id, stage: 'local-sync', message: 'local path must be absolute' });
    local = resolve(local);
    if (direction === 'download') mkdirSync(local, { recursive: true });
    const keyPath = host.auth.privateKeyPath === '~' ? homedir() : host.auth.privateKeyPath.startsWith('~/') ? resolve(homedir(), host.auth.privateKeyPath.slice(2)) : host.auth.privateKeyPath;
    const sshArgs = ['-p', String(host.port || 22), '-i', keyPath, '-o', 'UserKnownHostsFile=' + (host.knownHostsPath || defaultKnownHostsPath()), '-o', 'StrictHostKeyChecking=yes'];
    if (host.proxyCommand) sshArgs.push('-o', 'ProxyCommand=' + host.proxyCommand);
    const remoteTarget = String(host.user) + '@' + String(host.host) + ':' + shellQuoteSingle(remote + '/');
    const remoteArg = remoteTarget;
    const localArg = direction === 'download' ? local + '/' : local + '/';
    const source = direction === 'download' ? remoteArg : localArg;
    const dest = direction === 'download' ? localArg : remoteArg;
    const args = ['-a', '-e', 'ssh ' + sshArgs.map(shellQuoteSingle).join(' '), source, dest];
    await new Promise((resolvePromise, reject) => {
      const child = spawn('/usr/bin/rsync', args, { stdio: ['ignore', 'ignore', 'pipe'] });
      let stderr = '';
      const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (e) {} reject(new SshError({ hostId: id, stage: 'local-sync', message: 'local sync timed out' })); }, 30 * 60 * 1000);
      child.stderr.on('data', (chunk) => { stderr += chunk.toString(); if (stderr.length > 64 * 1024) stderr = stderr.slice(-64 * 1024); });
      child.on('error', (err) => { clearTimeout(timer); reject(new SshError({ hostId: id, stage: 'local-sync', message: err.message })); });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolvePromise();
        else reject(new SshError({ hostId: id, stage: 'local-sync', message: (stderr.trim().split('\n').slice(-3).join('\n') || 'rsync failed (exit ' + code + ')') }));
      });
    });
    return { direction, localPath: local, remotePath: remote };
  }

  async searchRemoteContent(hostId, basePath, query, maxResults) {
    const id = String(hostId || '');
    const base = this._absoluteRemote(basePath, 'content-search');
    const needle = String(query == null ? '' : query);
    if (needle.trim() === '' || needle.includes('\u0000')) return { entries: [], truncated: false };
    const limit = Math.max(1, Math.min(500, Number(maxResults) || 100));
    return this._withRemote(id, async (conn) => {
      // --null makes grep emit `path\0line:content\n`, so paths can contain
      // colons and newlines. LC_ALL=C keeps the
      // permission-denied diagnostics stable for classification. Supported by
      // GNU grep (Linux) and BSD grep (macOS); -H forces the file name even if
      // the base path is a single file.
      const r = await conn.exec(
        'LC_ALL=C grep -RInH --null --binary-files=without-match --exclude-dir=.git --exclude-dir=node_modules -e '
          + shellQuoteSingle(needle) + ' ' + shellQuoteSingle(base),
        { timeoutMs: 60 * 1000, maxStdoutBytes: 4 * 1024 * 1024 }
      );
      const stdout = String(r.stdout || '');
      const stderr = String(r.stderr || '');
      const entries = [];
      let offset = 0;
      while (offset < stdout.length && entries.length < limit) {
        const nameEnd = stdout.indexOf('\u0000', offset);
        if (nameEnd === -1) break;
        const path = stdout.slice(offset, nameEnd);
        const newline = stdout.indexOf('\n', nameEnd + 1);
        const recordEnd = newline === -1 ? stdout.length : newline;
        const rest = stdout.slice(nameEnd + 1, recordEnd);
        offset = newline === -1 ? stdout.length : newline + 1;
        const colon = rest.indexOf(':');
        if (!path || colon <= 0) continue;
        const lineNumber = Number(rest.slice(0, colon));
        if (!Number.isInteger(lineNumber) || lineNumber < 1) continue;
        entries.push({ path, line: lineNumber, text: rest.slice(colon + 1).slice(0, 500) });
      }
      const truncated = entries.length >= limit && offset < stdout.length;
      // grep exits 2 when any file could not be read, but it still prints the
      // matches from files it could read. Permission failures are a partial
      // result: keep the hits and report how many files were skipped. Any other
      // grep diagnostic remains a real execution failure.
      // grep includes literal path newlines in stderr too. Each diagnostic starts
      // with `grep: `; check the reason at the end of the whole diagnostic.
      const diagnostics = stderr.trimEnd().split(/\n(?=grep: )/).filter(Boolean);
      const permissionDenied = diagnostics.filter((diagnostic) => /^grep: \/[\s\S]+: Permission denied$/i.test(diagnostic)).length;
      const code = Number(r.code);
      if (code !== 0 && code !== 1) {
        if (code === 2 && permissionDenied > 0 && permissionDenied === diagnostics.length) {
          return { entries, truncated, skipped: permissionDenied };
        }
        const tail = stderr.trim().split('\n').slice(-2).join('\n');
        throw new SshError({ hostId: id, stage: 'content-search', message: tail || 'content search failed' });
      }
      return { entries, truncated, ...(permissionDenied > 0 ? { skipped: permissionDenied } : {}) };
    });
  }

  async openRemoteTerminal(sessionId, hostId, remotePath) {
    const id = String(hostId || '');
    const target = this._absoluteTerminalPath(remotePath);
    const agents = this.ctx?.get?.('agents');
    const terminals = this.ctx?.get?.('terminalController');
    const agent = agents && typeof agents.get === 'function' ? agents.get(String(sessionId || '')) : undefined;
    if (!agent) throw new SshError({ hostId: id, stage: 'terminal', message: 'openRemoteTerminal: session agent is not available' });
    if (!terminals || typeof terminals.create !== 'function') {
      throw new SshError({ hostId: id, stage: 'terminal', message: 'openRemoteTerminal: terminal controller is not available' });
    }
    // A terminal may only start inside this Session's remote workspace.
    const sessionCwd = agent.session && agent.session.header ? agent.session.header.cwd : undefined;
    const mapped = typeof sessionCwd === 'string' ? mapLocalToRemote(sessionCwd, this.env) : null;
    if (!mapped || mapped.hostId !== id) {
      throw new SshError({ hostId: id, stage: 'terminal', message: 'openRemoteTerminal: target is outside the Session workspace' });
    }
    const remoteRoot = posix.normalize(mapped.remotePath);
    const base = remoteRoot !== '/' ? remoteRoot.replace(/\/+$/, '') : '/';
    // A '/' workspace contains every absolute remote path; otherwise the target
    // must be the workspace root itself or one of its descendants.
    const inside = base === '/' || target === base || target.startsWith(base + '/');
    if (!inside) {
      throw new SshError({ hostId: id, stage: 'terminal', message: 'openRemoteTerminal: target is outside the Session workspace' });
    }
    // Serialize allocations so the one-shot cwd queued below is consumed by this
    // terminal, never by a concurrent tab opened at the same moment.
    const previous = this.terminalLaunchTail;
    let release;
    this.terminalLaunchTail = new Promise((resolve) => { release = resolve; });
    try {
      await previous.catch(() => {});
      // DSH allocates a user terminal at the Session workspace root. Hand the
      // subdirectory to the terminal bridge at spawn time so the local `ssh`
      // argv itself starts with `cd -- '<target>'`, instead of depending on a
      // post-mount web-terminal write that the real right Sidebar never applied.
      if (target !== base) {
        queueTerminalCwd({
          sessionId: String(sessionId || ''),
          agentId: agent.id !== undefined && agent.id !== null ? String(agent.id) : '',
          hostId: id,
          remoteRoot: base,
          remotePath: target,
        });
      }
      const terminal = await terminals.create(agent, {
        id: randomUUID(),
        cols: 100,
        rows: 28,
      }, new AbortController().signal);
      return { terminalId: terminal.id, cwd: target };
    } catch (err) {
      this.ctx?.logger?.warn?.('[dsh-remote-workspace] openRemoteTerminal failed: '
        + (err && err.stack ? String(err.stack) : String(err)));
      throw new SshError({
        hostId: id,
        stage: 'terminal',
        message: 'openRemoteTerminal: ' + (err && err.message ? String(err.message) : String(err)),
        cause: err,
      });
    } finally {
      clearTerminalCwd();
      release();
    }
  }

  async compareRemoteDirs(hostId, left, right) {
    const id = String(hostId || '');
    const a = this._absoluteRemote(left, 'compare');
    const b = this._absoluteRemote(right, 'compare');
    return this._withRemote(id, async (conn) => {
      const r = await conn.exec('diff -qr ' + shellQuoteSingle(a) + ' ' + shellQuoteSingle(b), { timeoutMs: 30 * 60 * 1000, maxStdoutBytes: 8 * 1024 * 1024 });
      if (r.code !== 0 && r.code !== 1) {
        const tail = String(r.stderr || r.stdout || '').trim().split('\n').slice(-3).join('\n');
        throw new SshError({ hostId: id, stage: 'compare', message: (tail || 'diff failed') + ' (exit ' + r.code + ')' });
      }
      const lines = String(r.stdout || '').split('\n').filter((line) => line !== '');
      return { lines, differences: lines.length };
    });
  }

  async syncRemoteDirs(hostId, source, target, deleteExtra) {
    const id = String(hostId || '');
    const from = this._absoluteRemote(source, 'sync');
    const to = this._absoluteRemote(target, 'sync');
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      if (!(await fs.stat(to))) await this._execChecked(conn, id, 'mkdir -p ' + shellQuoteSingle(to), 'sync-mkdir');
      const src = from.endsWith('/') ? from : from + '/';
      const dst = to.endsWith('/') ? to : to + '/';
      const cmd = 'rsync -a ' + (deleteExtra ? '--delete ' : '') + shellQuoteSingle(src) + ' ' + shellQuoteSingle(dst);
      await this._execChecked(conn, id, cmd, 'sync', 30 * 60 * 1000);
      return { source: from, target: to, deleted: !!deleteExtra };
    });
  }

  async writeRemoteText(hostId, path, content, expectedMtime, expectedSize) {
    const id = String(hostId || '');
    const target = this._absoluteRemote(path, 'write-text');
    const text = String(content == null ? '' : content);
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      const before = await fs.stat(target);
      if (!before || before.type !== 'file') throw new SshError({ hostId: id, stage: 'write-text', code: 'SSH_FX_NO_SUCH_FILE', path: target, message: 'writeRemoteText: file not found' });
      if (expectedMtime != null && Number(before.mtime) !== Number(expectedMtime)) {
        throw new SshError({ hostId: id, stage: 'write-text', code: 'CONFLICT', path: target, message: 'file changed on the remote side (mtime conflict)' });
      }
      if (expectedSize != null && Number(before.size) !== Number(expectedSize)) {
        throw new SshError({ hostId: id, stage: 'write-text', code: 'CONFLICT', path: target, message: 'file changed on the remote side (size conflict)' });
      }
      try {
        await fs.writeFileAtomic(target, Buffer.from(text, 'utf8'));
      } catch (err) {
        if (err && typeof err === 'object') { err.operation = 'replace'; if (!err.path) err.path = target; }
        throw err;
      }
      const after = await fs.stat(target);
      return { path: target, mtime: after?.mtime, size: after?.size };
    });
  }

  async listRemoteArchive(hostId, path) {
    const id = String(hostId || '');
    const archive = this._absoluteRemote(path, 'archive-list');
    const format = detectArchiveFormat(posix.basename(archive));
    if (format === null) throw new SshError({ hostId: id, stage: 'archive-list', message: 'listRemoteArchive: unsupported archive type' });
    return this._withRemote(id, async (conn) => {
      const cmd = format === 'zip'
        ? 'unzip -Z1 ' + shellQuoteSingle(archive)
        : (format === 'tar.gz' ? 'tar -tzf ' : 'tar -tf ') + shellQuoteSingle(archive);
      const result = await this._execChecked(conn, id, cmd, 'archive-list', 30 * 60 * 1000);
      const entries = String(result.stdout || '').split('\n').filter((entry) => entry !== '');
      return { format, entries };
    });
  }

  async checksumRemotePath(hostId, path) {
    const id = String(hostId || '');
    const source = this._absoluteRemote(path, 'checksum');
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      const stat = await fs.stat(source);
      if (stat && stat.type === 'dir') {
        throw new SshError({ hostId: id, stage: 'checksum', message: 'checksumRemotePath: directories do not have a file checksum' });
      }
      let result;
      try {
        result = await this._execChecked(conn, id, 'shasum -a 256 ' + shellQuoteSingle(source), 'checksum');
      } catch (err) {
        try {
          result = await this._execChecked(conn, id, 'sha256sum ' + shellQuoteSingle(source), 'checksum');
        } catch (err2) {
          result = await this._execChecked(conn, id, 'openssl dgst -sha256 ' + shellQuoteSingle(source), 'checksum');
        }
      }
      const output = String(result.stdout || '');
      const match = output.match(/\b[0-9a-f]{64}\b/i);
      if (!match) throw new SshError({ hostId: id, stage: 'checksum', message: 'checksumRemotePath: no sha256 output' });
      return { algorithm: 'sha256', hex: match[0].toLowerCase() };
    });
  }

  async renameRemotePath(hostId, path, newName) {
    const id = String(hostId || '');
    const source = typeof path === 'string' ? posix.normalize(path) : '';
    if (!posix.isAbsolute(source) || source.includes('\u0000')) {
      throw new SshError({ hostId: id, stage: 'rename', message: 'renameRemotePath: absolute source path required' });
    }
    if (!isValidRemoteName(newName)) {
      throw new SshError({ hostId: id, stage: 'rename', message: 'renameRemotePath: invalid file name' });
    }
    const target = posix.join(posix.dirname(source), String(newName).trim());
    if (target === source) return { path: target };
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      const exists = await fs.stat(target);
      if (exists) throw new SshError({ hostId: id, stage: 'rename', code: 'TARGET_EXISTS', source, target, message: 'a file or folder with that name already exists' });
      try {
        await fs.rename(source, target);
      } catch (err) {
        if (err && typeof err === 'object') { err.operation = 'rename'; if (!err.source) err.source = source; if (!err.target) err.target = target; }
        throw err;
      }
      return { path: target };
    });
  }

  async chmodRemotePath(hostId, path, mode) {
    const id = String(hostId || '');
    const target = typeof path === 'string' ? posix.normalize(path) : '';
    const bits = Number(mode);
    if (!posix.isAbsolute(target) || target.includes('\u0000')) {
      throw new SshError({ hostId: id, stage: 'chmod', message: 'chmodRemotePath: absolute path required' });
    }
    if (!Number.isInteger(bits) || bits < 0 || bits > 0o7777) {
      throw new SshError({ hostId: id, stage: 'chmod', message: 'chmodRemotePath: invalid mode' });
    }
    return this._withRemote(id, async (conn) => {
      await this._execChecked(conn, id, 'chmod ' + bits.toString(8) + ' ' + shellQuoteSingle(target), 'chmod');
      return { path: target, mode: bits };
    });
  }

  async chownRemotePath(hostId, path, owner, group) {
    const id = String(hostId || '');
    const target = typeof path === 'string' ? posix.normalize(path) : '';
    const ownerName = String(owner == null ? '' : owner).trim();
    const groupName = String(group == null ? '' : group).trim();
    if (!posix.isAbsolute(target) || target.includes('\u0000')) {
      throw new SshError({ hostId: id, stage: 'chown', message: 'chownRemotePath: absolute path required' });
    }
    if (!isValidOwnerPart(ownerName)) {
      throw new SshError({ hostId: id, stage: 'chown', message: 'chownRemotePath: invalid owner' });
    }
    if (groupName !== '' && !isValidOwnerPart(groupName)) {
      throw new SshError({ hostId: id, stage: 'chown', message: 'chownRemotePath: invalid group' });
    }
    const spec = groupName === '' ? ownerName : ownerName + ':' + groupName;
    return this._withRemote(id, async (conn) => {
      await this._execChecked(conn, id, 'chown ' + shellQuoteSingle(spec) + ' ' + shellQuoteSingle(target), 'chown');
      return { path: target };
    });
  }

  async compressRemotePath(hostId, path, format, operationId) {
    const id = String(hostId || '');
    const controller = new AbortController();
    if (operationId) this.operations.set(String(operationId), controller);
    const source = typeof path === 'string' ? posix.normalize(path) : '';
    const kind = format === 'zip' || format === 'tar' ? format : 'tar.gz';
    if (!posix.isAbsolute(source) || source.includes('\u0000')) {
      throw new SshError({ hostId: id, stage: 'compress', message: 'compressRemotePath: absolute path required' });
    }
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      const parent = posix.dirname(source);
      const base = posix.basename(source);
      const archive = posix.join(parent, uniqueArchiveName(archiveNameFor(base, kind), (await fs.listDir(parent)).map((e) => e.name)));
      const sourceArg = shellQuoteSingle('./' + base);
      let cmd;
      if (kind === 'zip') {
        cmd = 'cd ' + shellQuoteSingle(parent) + ' && zip -r ' + shellQuoteSingle(archive) + ' ' + sourceArg;
      } else {
        const flags = kind === 'tar.gz' ? '-czf' : '-cf';
        cmd = 'tar ' + flags + ' ' + shellQuoteSingle(archive) + ' -C ' + shellQuoteSingle(parent) + ' ' + sourceArg;
      }
      try {
        await this._execChecked(conn, id, cmd, 'compress', 30 * 60 * 1000, controller.signal);
      } finally {
        if (operationId) this.operations.delete(String(operationId));
      }
      return { path: archive, format: kind };
    });
  }

  async extractRemoteArchive(hostId, path, operationId) {
    const id = String(hostId || '');
    const controller = new AbortController();
    if (operationId) this.operations.set(String(operationId), controller);
    const archive = typeof path === 'string' ? posix.normalize(path) : '';
    const format = detectArchiveFormat(posix.basename(archive));
    if (!posix.isAbsolute(archive) || archive.includes('\u0000')) {
      throw new SshError({ hostId: id, stage: 'extract', message: 'extractRemoteArchive: absolute path required' });
    }
    if (format === null) throw new SshError({ hostId: id, stage: 'extract', message: 'extractRemoteArchive: unsupported archive type' });
    return this._withRemote(id, async (conn) => {
      const fs = await conn.fs();
      const parent = posix.dirname(archive);
      const name = posix.basename(archive);
      const wanted = extractDirNameFor(name);
      let destination = posix.join(parent, wanted);
      for (let i = 1; i < 1000; i += 1) {
        if (!(await fs.stat(destination))) break;
        destination = posix.join(parent, wanted + ' (' + i + ')');
      }
      const entryCommand = format === 'zip'
        ? 'unzip -Z1 ' + shellQuoteSingle(archive)
        : (format === 'tar.gz' ? 'tar -tzf ' : 'tar -tf ') + shellQuoteSingle(archive);
      const listed = await this._execChecked(conn, id, entryCommand, 'extract-list', 30 * 60 * 1000);
      const entries = String(listed.stdout || '').split('\n').filter((entry) => entry !== '');
      for (const entry of entries) {
        if (!isSafeArchiveEntry(entry)) {
          throw new SshError({ hostId: id, stage: 'extract', message: 'archive entry is not safe to extract: ' + entry });
        }
      }
      await this._execChecked(conn, id, 'mkdir -p ' + shellQuoteSingle(destination), 'extract-mkdir', 30000, controller.signal);
      const cmd = format === 'zip'
        ? 'unzip -o ' + shellQuoteSingle(archive) + ' -d ' + shellQuoteSingle(destination)
        : (format === 'tar.gz' ? 'tar -xzf ' : 'tar -xf ') + shellQuoteSingle(archive) + ' -C ' + shellQuoteSingle(destination) + ' --no-same-owner';
      try {
        await this._execChecked(conn, id, cmd, 'extract', 30 * 60 * 1000, controller.signal);
      } finally {
        if (operationId) this.operations.delete(String(operationId));
      }
      return { destination };
    });
  }

  async probeRemoteCapabilities(hostId, refresh) {
    const id = String(hostId || '');
    const cached = this.capabilityCache.get(id);
    if (!refresh && cached && Date.now() - cached.at < CAPABILITY_TTL_MS) return cached.value;
    return this._withRemote(id, async (conn) => {
      const script = 'for c in tar zip unzip grep diff rsync shasum sha256sum openssl; do command -v "$c" >/dev/null 2>&1 && echo "$c"; done';
      const result = await conn.exec(script, { timeoutMs: 10 * 1000, maxStdoutBytes: 64 * 1024 });
      if (result.code !== 0) {
        throw new SshError({ hostId: id, stage: 'capabilities', message: (String(result.stderr || '').trim() || 'capability probe failed') });
      }
      const tools = String(result.stdout || '').split('\n').map((line) => line.trim()).filter(Boolean);
      const set = new Set(tools);
      // The actual file channel: SFTP when the subsystem is available, otherwise
      // the exec/base64 fallback. Evidence keys and technical details use this.
      const fs = await conn.fs();
      const channel = fs && fs.kind === 'exec' ? 'exec' : 'sftp';
      let grep = set.has('grep');
      if (grep) {
        const probe = await conn.exec(
          'grep -RIn --binary-files=without-match --exclude-dir=.git -e __dsh_probe__ /dev/null',
          { timeoutMs: 10 * 1000, maxStdoutBytes: 16 * 1024 }
        );
        grep = probe.code === 0 || probe.code === 1;
      }
      const value = {
        tools,
        channel,
        tar: set.has('tar'),
        zip: set.has('zip'),
        unzip: set.has('unzip'),
        grep,
        diff: set.has('diff'),
        rsync: set.has('rsync'),
        checksum: set.has('shasum') || set.has('sha256sum') || set.has('openssl'),
        localRsync: existsSync('/usr/bin/rsync'),
      };
      this.capabilityCache.set(id, { at: Date.now(), value });
      return value;
    });
  }

  async cancelRemoteOperation(operationId) {
    const id = String(operationId || '');
    const controller = this.operations.get(id);
    if (!controller) return { canceled: false };
    controller.abort(new Error('canceled'));
    this.operations.delete(id);
    return { canceled: true };
  }

  /**
   * List a remote directory. request = { hostId, path } (wire positional args hostId, path).
   * @returns DirEntry[] = [{ name, type: 'dir'|'file'|'link'|'other', size?, mtime?,
   *   permissions, links, owner, group, target, longname }], sorted directories-first then by name.
   */
  async listRemoteDir(hostId, path) {
    const id = hostId != null ? String(hostId) : '';
    const target = typeof path === 'string' ? path : '';
    if (!target) throw new SshError({ hostId: id, stage: 'sftp-readdir', message: 'listRemoteDir: remote path is required' });
    const aq = await acquireStoredOrHostKeyUnknown((h) => this._acquireStored(h), id);
    if (aq.result === 'host-key-unknown') return hostKeyUnknownResult(aq.err); // TOFU: return a value, not throw (the gateway drops structured fields)
    const conn = aq.conn;
    const fs = await conn.fs();
    // A typed path is new here. Without this check `find <file>` succeeds with
    // no children, so a regular file would look like an empty directory and
    // could be adopted as a workspace. stat() follows a symlink to a directory.
    const targetStat = await fs.stat(target);
    if (!targetStat) {
      throw new SshError({ hostId: id, stage: 'sftp-readdir', message: 'listRemoteDir: remote path does not exist' });
    }
    if (targetStat.type !== 'directory') {
      throw new SshError({ hostId: id, stage: 'sftp-readdir', message: 'listRemoteDir: remote path is not a directory' });
    }
    const entries = await fs.listDir(target);
    return entries
      .map((e) => Object.assign({
        name: e.name,
        type: e.type,
        size: e.size,
        mtime: e.mtime,
        mode: e.mode,
        uid: e.uid,
        gid: e.gid,
        longname: e.longname || '',
      }, lsMetaOf(e)))
      .sort((a, b) => {
        const ad = a.type === 'dir' ? 0 : 1;
        const bd = b.type === 'dir' ? 0 : 1;
        if (ad !== bd) return ad - bd;
        return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
      });
  }

  /**
   * Workspace-wide filename search for the remote-file sidebar.
   * request = { hostId, path (search root), query }.
   * @returns { entries: [{ name, relPath, type:'file', size?, mtime?, permissions?, links?, owner?, group? }],
   *   truncated, scanned } — relevance ranked, files only, VCS dirs excluded.
   */
  async searchRemoteFiles(hostId, path, query) {
    const id = hostId != null ? String(hostId) : '';
    const target = typeof path === 'string' ? path : '';
    const needle = typeof query === 'string' ? query.trim() : '';
    if (!target) throw new SshError({ hostId: id, stage: 'search-name', message: 'searchRemoteFiles: remote path is required' });
    if (!needle) throw new SshError({ hostId: id, stage: 'search-name', message: 'searchRemoteFiles: query is required' });
    if (needle.length > NAME_SEARCH_MAX_QUERY) throw new SshError({ hostId: id, stage: 'search-name', message: 'searchRemoteFiles: query is too long' });
    const aq = await acquireStoredOrHostKeyUnknown((h) => this._acquireStored(h), id);
    if (aq.result === 'host-key-unknown') return hostKeyUnknownResult(aq.err);
    const conn = aq.conn;
    const cmd = buildRemoteNameSearchCommand(target, needle);
    const r = await conn.exec(cmd, { timeoutMs: 15000, maxStdoutBytes: 4 * 1024 * 1024 });
    if (r.code !== 0) {
      throw new SshError({
        hostId: id,
        stage: 'search-name',
        message: 'searchRemoteFiles failed (exit ' + r.code + ')'
          + (r.stderr && r.stderr.trim() ? ': ' + r.stderr.trim().slice(0, 400) : ''),
      });
    }
    const entries = [];
    for (const hit of parseRemoteNameSearchOutput(r.stdout)) {
      const relPath = toWorkdirRelative(hit.path, target);
      const name = hit.path.slice(hit.path.lastIndexOf('/') + 1);
      entries.push({
        name,
        relPath,
        type: 'file',
        size: hit.size,
        mtime: hit.mtime,
        permissions: hit.permissions,
        links: hit.links,
        owner: hit.owner,
        group: hit.group,
      });
    }
    const ranked = rankNameSearchEntries(entries.map((e) => ({ ...e, path: e.relPath })), needle)
      .slice(0, NAME_SEARCH_MAX_RESULTS)
      .map(({ path: _path, ...rest }) => rest);
    return {
      entries: ranked,
      truncated: entries.length > NAME_SEARCH_MAX_RESULTS,
      scanned: entries.length,
    };
  }

  /**
   * Metadata for a single remote path. request = { hostId, path }.
   * @returns { type: 'directory'|'file'|'other', size?, mtime? } | null (missing).
   * Does not use SftpWrapper.stat — it discards mtime; this reads the raw handle
   * (ssh-core's SftpWrapper exposes this.sftp, an existing API surface).
   */
  async statRemote(hostId, path) {
    const id = hostId != null ? String(hostId) : '';
    const target = typeof path === 'string' ? path : '';
    if (!target) throw new SshError({ hostId: id, stage: 'sftp-stat', message: 'statRemote: remote path is required' });
    const aq = await acquireStoredOrHostKeyUnknown((h) => this._acquireStored(h), id);
    if (aq.result === 'host-key-unknown') return hostKeyUnknownResult(aq.err); // TOFU: return a value, not throw
    const conn = aq.conn;
    // Use conn.fs() uniformly (SFTP or exec fallback) and fs.stat directly (carries mtime; missing → undefined).
    const fs = await conn.fs();
    const st = await fs.stat(target);
    return st === undefined ? null : st;
  }

  /**
   * Metadata for a path on this machine. Used only for a local file link in a
   * remote conversation; it never touches the SSH pool.
   * @param {string} path absolute local path.
   * @returns {Promise<{type: 'directory'|'file'|'other'}>}
   */
  async inspectLocalPath(path) {
    return inspectLocalPathInfo(path);
  }

  /**
   * Read one local directory for the read-only local directory page.
   * @param {string} path absolute local directory path.
   * @returns {Promise<{path: string, entries: {name: string, type: string}[], truncated: boolean}>}
   */
  async listLocalDirectory(path) {
    return listLocalDirectoryView(path);
  }

  /**
   * Resolve a session's workspace path to a remote workspace, if it is one.
   * Placeholder workspaces are local directories under the plugin's remote root;
   * mapping them back yields the host and the remote absolute path.
   * @param workspacePath the session cwd (local placeholder path when remote)
   * @returns { remote: false } for local paths, else
   *   { remote: true, hostId, hostName, remotePath, workspaceRoot }
   */
  workspaceInfo(workspacePath) {
    const input = workspacePath != null ? String(workspacePath) : '';
    if (!input) return { remote: false, reason: 'no-path' };
    const target = mapLocalToRemote(input, this.env);
    if (target === null) return { remote: false };
    let hostName = '';
    let account = '';
    let hostAddress = '';
    let hostPort = null;
    try {
      const host = this.sshPool.getHost(target.hostId);
      if (host) {
        hostName = String(host.name || host.host || '');
        account = String(host.user || '');
        hostAddress = String(host.host || '');
        hostPort = Number.isInteger(Number(host.port)) && Number(host.port) > 0 ? Number(host.port) : 22;
      }
    } catch {
      hostName = '';
      account = '';
      hostAddress = '';
      hostPort = null;
    }
    return {
      remote: true,
      hostId: target.hostId,
      hostName,
      // The SFTP/exec channel runs as this SSH login user. The permission-request
      // copy names it explicitly instead of guessing from file ownership.
      account,
      hostUser: account,
      // Display-only host identity for the remote workbench header; never a secret.
      hostAddress,
      hostPort,
      remotePath: target.remotePath,
      workspaceRoot: input,
    };
  }

  /**
   * One page of remote text for the right-sidebar preview. Uses the awk window
   * over SSH when possible and falls back to a bounded whole-file read; binary
   * (NUL) and over-cap files are refused rather than truncated.
   * @param hostId configured host id
   * @param remotePath absolute remote file path
   * @param offset 1-based first line (default 1)
   * @param limit page size in lines (default 2000, at most 5000)
   * @returns { text, lines, eof, bytes }
   */
  async readRemoteText(hostId, remotePath, offset, limit) {
    const id = hostId != null ? String(hostId) : '';
    const target = typeof remotePath === 'string' ? remotePath : '';
    if (!id) throw new SshError({ hostId: id, stage: 'read-text', message: 'readRemoteText: host id is required' });
    if (!target) throw new SshError({ hostId: id, stage: 'read-text', message: 'readRemoteText: remote path is required' });
    const start = Math.max(1, Number.parseInt(offset, 10) || 1);
    const count = Math.min(READ_TEXT_MAX_LINES, Math.max(1, Number.parseInt(limit, 10) || 2000));
    const conn = await this._acquireStored(id);
    const readError = (code, message) => new SshError({
      hostId: id, stage: 'read-text', operation: 'read', code, path: target, message,
    });
    try {
      const fs = await conn.fs();
      const info = await fs.stat(target);
      if (info === undefined) throw readError('SSH_FX_NO_SUCH_FILE', 'readRemoteText: 文件不存在');
      if (info.type !== 'file') throw readError('NOT_A_FILE', 'readRemoteText: 不是普通文件');
      const window = await remoteTextWindow(conn, target, start, count, READ_TEXT_PAGE_BYTES);
      if (window !== null) return { text: window.text, lines: window.lines, eof: window.eof, bytes: info.size };
      if (info.size !== undefined && info.size > READ_TEXT_MAX_FILE_BYTES) {
        throw readError('FILE_TOO_LARGE', 'readRemoteText: 文件超过 ' + Math.round(READ_TEXT_MAX_FILE_BYTES / 1024 / 1024) + 'MB');
      }
      const text = await fs.readText(target);
      if (text.includes('\u0000')) throw readError('BINARY_FILE', 'readRemoteText: 二进制文件');
      const page = pageOf(text, start, count, READ_TEXT_PAGE_BYTES);
      return { text: page.text, lines: page.lines, eof: page.eof, bytes: info.size };
    } catch (err) {
      if (err instanceof SshError) throw err;
      // Preserve the SFTP status (Permission Denied vs generic Failure) so the
      // preview pane can tell the user which one the server returned.
      const status = remoteSftpStatus(err);
      throw new SshError({
        hostId: id,
        stage: (err && err.stage) || 'read-text',
        operation: 'read',
        path: target,
        sftpStatus: status ?? undefined,
        code: status === null ? (err && typeof err.code === 'string' ? err.code : 'READ_FAILED') : undefined,
        cause: err,
        message: messageOfError(err),
      });
    } finally {
      this.sshPool.release(conn);
    }
  }

  /**
   * The remote login user's $HOME (exec echo $HOME). request = { hostId }.
   * @returns home absolute path string.
   */
  async resolveRemoteHome(hostId) {
    const id = hostId != null ? String(hostId) : '';
    const aq = await acquireStoredOrHostKeyUnknown((h) => this._acquireStored(h), id);
    if (aq.result === 'host-key-unknown') return hostKeyUnknownResult(aq.err); // TOFU: return a value, not throw
    const conn = aq.conn;
    const r = await conn.exec('echo $HOME', { timeoutMs: 15_000 });
    if (r.code !== 0) {
      throw new SshError({ hostId: id, stage: 'exec', message: 'resolveRemoteHome failed: exit ' + r.code + ': ' + r.stderr.trim() });
    }
    const home = r.stdout.trim();
    if (!home || !home.startsWith('/')) {
      throw new SshError({ hostId: id, stage: 'exec', message: 'resolveRemoteHome: unexpected $HOME value ' + JSON.stringify(home) });
    }
    return home;
  }

  /**
   * Save trust for a host key the user confirmed (TOFU trust-save): append it to
   * known_hosts. Inputs (passed back verbatim from what the frontend captured on
   * failure) are hostId + rawKeyBase64 + fingerprint, plus a prompt ID for a test.
   * TOCTOU guard: the key appended must be the exact one the user saw in the dialog —
   * the host never re-handshakes to fetch the key; before writing, the raw key's
   * fingerprint is checked against the confirmed fingerprint, and a mismatch is rejected.
   * The path is host.knownHostsPath || defaultKnownHostsPath() (same as connect).
   * appendKnownHost makes it idempotent (no duplicate when host+keytype+key exists).
   * @returns { ok: true, path, appended, keyType }
   */
  async trustHostKey(hostId, rawKeyBase64, fingerprint, trustPrompt) {
    const id = hostId != null ? String(hostId) : '';
    const prompt = trustPrompt != null ? this.testHostKeyPrompts.get(trustPrompt) : undefined;
    if (trustPrompt != null && (!prompt || prompt.hostId !== id || prompt.fingerprint !== fingerprint
      || prompt.rawKeyBase64 !== rawKeyBase64)) {
      throw new Error('trustHostKey: test confirmation does not match; test the connection again');
    }
    const cfg = prompt ?? this.resolveStored(id);
    if (!cfg || typeof cfg !== 'object') {
      throw new Error('trustHostKey: remote host "' + id + '" is not configured in dsh-ssh-hosts');
    }
    if (typeof rawKeyBase64 !== 'string' || rawKeyBase64 === '') {
      throw new Error('trustHostKey: raw host key is required');
    }
    let key;
    try { key = Buffer.from(rawKeyBase64, 'base64'); } catch { key = Buffer.alloc(0); }
    if (!key || key.length === 0) throw new Error('trustHostKey: invalid raw host key');
    // Fingerprint recheck: refuse a key whose fingerprint differs from the confirmed
    // one, preventing a tampered/miswritten key from landing on disk.
    const computed = sshKeyFingerprint(key);
    if (typeof fingerprint === 'string' && fingerprint !== '' && computed !== fingerprint) {
      throw new Error('trustHostKey: fingerprint does not match the confirmed key (refuse to write)');
    }
    const keyType = sshKeyTypeFromBlob(key);
    if (!/^[a-z0-9@._+-]+$/i.test(keyType) || typeof cfg.host !== 'string'
      || !cfg.host || /[\s\u0000-\u001f\u007f,*?!|#@]/.test(cfg.host)) {
      throw new Error('trustHostKey: invalid host or key type');
    }
    const path = cfg.knownHostsPath || defaultKnownHostsPath();
    const write = this.trustWriteTail.then(async () => {
      if (path === defaultKnownHostsPath()) await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      return appendKnownHost(path, cfg.host, cfg.port ?? 22, keyType, key.toString('base64'), {
        hostId: id, rejectMismatch: !!prompt,
      });
    });
    this.trustWriteTail = write.catch(() => {});
    const res = await write;
    if (prompt) this.testHostKeyPrompts.delete(trustPrompt);
    return { ok: true, path, appended: res.appended, keyType };
  }

  /**
   * Create the local placeholder directory for a remote directory (purely local, no connect).
   * request = { hostId, remotePath }. Validates that hostId exists in dsh-ssh-hosts;
   * encodes with src/router.js mapRemoteToLocal (root =
   * <DSH_SSH_REMOTE_ROOT | $DSH_HOME || ~/.dsh>/remote), fs.mkdir recursive creates the
   * real directory; idempotent when it already exists. @returns { localPath, hostId, remotePath }.
   *
   * The placeholder workspace record's title is the bare remote basename (e.g.
   * my-project); the sidebar renders the host as a separate chip from
   * ssh/workspacePresence metadata. The official
   * workspace.create wire only accepts { path } (dsh-host-apiproxy
   * workspaceCreateRequestSchema) and defaults the title to the directory basename, which
   * for a placeholder is the base64-encoded segment (unreadable, e.g. L2hvbWUv...; the actual
   * placeholder directory name stays encoded — only the display title is overridden).
   * We go through workspaceRegistry.create(path, title) directly (explicit titles are not
   * required to be unique, matching the local same-name convention). When the official flow
   * later adopts the same path, resolveByPath hits the existing record (created:false) and
   * the title is preserved. Old-signature titles are upgraded idempotently: ① base64-encoded
   * segment, ② "basename · host", ③ "host / basename"; anything else (user-edited or
   * already the new format) is left alone. Because localPath is built by this plugin's mapRemoteToLocal, the
   * upgrade only touches placeholder workspace records, never ordinary local workspaces. When
   * the registry is unavailable, fall back to the old behavior (no record write).
   */
  async createPlaceholder(hostId, remotePath) {
    const id = hostId != null ? String(hostId) : '';
    const target = typeof remotePath === 'string' ? remotePath : '';
    const { hosts } = this.readState();
    if (!Object.prototype.hasOwnProperty.call(hosts, id)) {
      throw new SshError({ hostId: id, stage: 'placeholder', message: 'createPlaceholder: remote host "' + id + '" is not configured in dsh-ssh-hosts' });
    }
    if (!target.startsWith('/')) {
      throw new SshError({ hostId: id, stage: 'placeholder', message: 'createPlaceholder: remote path must be absolute' });
    }
    try {
      const result = await createPlaceholderDir({ hostId: id, remotePath: target, env: this.env });
      const registry = this.resolveWorkspaceRegistry();
      if (registry && typeof registry.create === 'function') {
        // Title = bare remote basename. The host is not part of the name any more:
        // the sidebar draws it as a separate chip from ssh/workspacePresence, so
        // "host / project" would print the host twice. This is also the idempotent
        // upgrade target for auto-generated legacy titles (base64 segment,
        // "basename · host", "host / basename"); a user-edited title is left alone.
        // create() returns the existing entity when the path already has a record; because
        // localPath is built by this plugin's mapRemoteToLocal (placeholder-root/<hostId>/<base64>),
        // the upgrade only touches placeholder workspace records, never ordinary local workspaces.
        const title = placeholderWorkspaceTitle(target);
        const entity = await registry.create(result.localPath, title);
        if (entity && typeof entity.setTitle === 'function') {
          const legacy = typeof entity.title === 'string' ? entity.title : '';
          if (isLegacyPlaceholderTitle(legacy, target, hostDisplayName(hosts, id)) && legacy !== title) {
            await entity.setTitle(title);
          }
        }
      }
      return result;
    } catch (err) {
      if (err instanceof SshError) throw err;
      throw new SshError({ hostId: id, stage: 'placeholder', message: 'createPlaceholder: ' + (err?.message ?? String(err)), cause: err });
    }
  }

  // ---------- Sidebar presence (online / offline dots) ----------
  /**
   * Map placeholder workspaces back to their configured host.
   *
   * Local-only: reads the workspace registry entities the caller already listed,
   * the reversible router (`<root>/<hostId>/<base64url>`) and the stored host
   * records — it never dials. Hosts that are no longer configured are skipped,
   * so their rows get no identity (no icon, no dot).
   * hostFolder is the connection-tree path ('' when ungrouped), so sidebar
   * labels distinguish same-named connections that live in different folders.
   * @param entities workspace registry entities (registry.list()).
   * @returns [{ workspaceId, hostId, hostName, hostFolder, remotePath }]
   */
  _remoteWorkspaceStates(entities) {
    const states = [];
    const folders = this.readFolders();
    for (const entity of Array.isArray(entities) ? entities : []) {
      const localPath = entity && typeof entity.path === 'string' ? entity.path : '';
      let mapped;
      try {
        mapped = mapLocalToRemote(localPath, this.env);
      } catch {
        mapped = null;
      }
      if (!mapped) continue;
      let cfg;
      try {
        cfg = this.resolveStored(mapped.hostId);
      } catch {
        cfg = undefined;
      }
      if (!cfg || typeof cfg !== 'object') continue;
      const hostName = typeof cfg.name === 'string' && cfg.name.trim().length > 0 ? cfg.name.trim() : mapped.hostId;
      const hostFolder = folderPath(folders, cfg.folderId);
      states.push({ workspaceId: String(entity.id ?? ''), hostId: mapped.hostId, hostName, hostFolder, remotePath: mapped.remotePath });
    }
    return states;
  }

  /**
   * Sidebar identity only: which placeholder workspaces exist and on which host.
   *
   * Backs the server icon and host chip so a row renders as remote immediately,
   * instead of waiting for workspacePresence's reachability round-trip. Local
   * reads only: no SSH dial, no title migration (workspacePresence owns that).
   * @returns { states: [{ workspaceId, hostId, hostName, hostFolder, remotePath }] }
   */
  workspaceHosts() {
    const registry = this.resolveWorkspaceRegistry();
    if (!registry || typeof registry.list !== 'function') return { states: [] };
    let entities;
    try {
      entities = registry.list();
    } catch {
      return { states: [] };
    }
    return { states: this._remoteWorkspaceStates(entities) };
  }

  /**
   * Remote workspace health for the sidebar dots.
   *
   * Workspaces whose path is a placeholder (`<root>/<hostId>/<base64url>`, see
   * src/workspace/router.js) are mapped back to their host through the
   * reversible router, then each distinct host is probed once. A failed probe
   * (unreachable, auth rejected, unknown host key) is reported as "offline"
   * instead of thrown, so one dead host never blanks the whole list. Hosts that
   * are no longer configured are skipped — their rows get no dot.
   * @returns { states: [{ workspaceId, hostId, hostName, hostFolder, remotePath, status: 'online'|'offline' }] }
   */
  async workspacePresence() {
    const registry = this.resolveWorkspaceRegistry();
    if (!registry || typeof registry.list !== 'function') return { states: [] };
    let entities;
    try {
      entities = registry.list();
    } catch {
      return { states: [] };
    }
    // Upgrade the old auto titles (host baked into the name) to the bare basename;
    // the chip now carries the host. Retried on later polls while any legacy title
    // remains, so a first poll that races the stored-host resolver is not fatal.
    // In-flight de-dupe keeps writes from overlapping.
    if (this.titleMigration === null) {
      this.titleMigration = this.migratePlaceholderTitles(entities)
        .catch(() => 0)
        .finally(() => { this.titleMigration = null; });
    }
    const states = this._remoteWorkspaceStates(entities);
    const hostIds = [...new Set(states.map((state) => state.hostId))];
    const probed = await Promise.all(hostIds.map((hostId) => this.probeHostPresence(hostId)));
    const statusOf = new Map(hostIds.map((hostId, index) => [hostId, probed[index]]));
    return {
      states: states.map((state) => ({ ...state, status: statusOf.get(state.hostId) ?? 'offline' })),
    };
  }

  /**
   * Placeholder workspaces bound to one host, for the delete-confirmation dialog.
   *
   * This is a local registry read: no SSH probe, and deleting the host only
   * removes the connection record. Workspace records, placeholder directories
   * and every remote file stay untouched; the workspaces simply lose their
   * host until another connection is bound.
   *
   * @param hostId configured host id
   * @returns { hostId, workspaces: [{ workspaceId, title, remotePath, localPath }] }
   */
  async hostWorkspaces(hostId) {
    const id = hostId != null ? String(hostId) : '';
    // A failed association read must stay a failure: returning an empty list
    // would look identical to 「没有关联工作区」 and let the delete dialog skip
    // its confirmation. The dialog disables delete and offers a retry instead.
    let registry;
    try {
      registry = this.resolveWorkspaceRegistry();
    } catch (err) {
      throw new SshError({
        hostId: id,
        stage: 'host-workspaces',
        message: 'hostWorkspaces: workspace registry unavailable: ' + (err && err.message ? String(err.message) : String(err)),
        cause: err,
      });
    }
    if (!registry || typeof registry.list !== 'function') {
      throw new SshError({ hostId: id, stage: 'host-workspaces', message: 'hostWorkspaces: workspace registry is unavailable' });
    }
    let entities;
    try {
      entities = registry.list();
    } catch (err) {
      throw new SshError({
        hostId: id,
        stage: 'host-workspaces',
        message: 'hostWorkspaces: workspace list failed: ' + (err && err.message ? String(err.message) : String(err)),
        cause: err,
      });
    }
    const workspaces = [];
    for (const entity of Array.isArray(entities) ? entities : []) {
      const localPath = entity && typeof entity.path === 'string' ? entity.path : '';
      if (!localPath) continue;
      let mapped;
      try {
        mapped = mapLocalToRemote(localPath, this.env);
      } catch {
        mapped = null;
      }
      if (!mapped || mapped.hostId !== id) continue;
      const title = typeof entity.title === 'string' && entity.title.trim().length > 0
        ? entity.title.trim()
        : placeholderDisplayName(mapped.remotePath);
      workspaces.push({
        workspaceId: String(entity.id ?? ''),
        title,
        remotePath: mapped.remotePath,
        localPath,
      });
    }
    return { hostId: id, workspaces };
  }

  /**
   * Rewrite legacy auto-generated placeholder titles to the bare basename.
   *
   * Older releases encoded the host into the title ("host / project" or
   * "project · host") because the sidebar had no chip. The host is metadata now,
   * so leaving it in the name would print it twice. Only exact auto shapes are
   * touched (see isLegacyPlaceholderTitle); anything the user typed is kept.
   * @param entities workspace registry entities (registry.list()).
   * @returns number of titles rewritten.
   */
  async migratePlaceholderTitles(entities) {
    if (!Array.isArray(entities)) return 0;
    let renamed = 0;
    for (const entity of entities) {
      if (!entity || typeof entity.setTitle !== 'function' || typeof entity.path !== 'string') continue;
      let mapped;
      try {
        mapped = mapLocalToRemote(entity.path, this.env);
      } catch {
        mapped = null;
      }
      if (!mapped) continue;
      let cfg;
      try {
        cfg = this.resolveStored(mapped.hostId);
      } catch {
        cfg = undefined;
      }
      if (!cfg || typeof cfg !== 'object') continue;
      const hostName = typeof cfg.name === 'string' && cfg.name.trim().length > 0 ? cfg.name.trim() : mapped.hostId;
      const title = typeof entity.title === 'string' ? entity.title : '';
      const base = placeholderDisplayName(mapped.remotePath);
      if (title !== base && isLegacyPlaceholderTitle(title, mapped.remotePath, hostName)) {
        try {
          await entity.setTitle(base);
          renamed += 1;
        } catch {
          // A failed rename is harmless: the row still renders (host chip + old title).
        }
      }
    }
    return renamed;
  }

  /**
   * Version check against the repository's tags for the settings footer.
   *
   * A read-only, best-effort probe: GitHub being unreachable is reported as
   * `{ error: 'unreachable' }` and never throws, so opening Settings can never
   * fail because of it. Results are cached for 6h (10 min after a failure).
   * @param force - bypass the cache (a manual re-check).
   * @returns { current, latest, tag, updateAvailable, url, checkedAt, error }
   */
  async checkUpdate(force) {
    const now = Date.now();
    if (this.updateCheckEnabled !== true) {
      // No release repo for this fork: report the installed version and touch no network.
      this.updateResult = {
        current: this.version,
        latest: null,
        tag: null,
        updateAvailable: false,
        url: null,
        checkedAt: now,
        error: null,
      };
      this.updateCheckedAt = now;
      return this.updateResult;
    }
    const ttl = this.updateResult && this.updateResult.error ? UPDATE_FAILURE_TTL_MS : UPDATE_TTL_MS;
    if (!force && this.updateResult !== null && now - this.updateCheckedAt < ttl) return this.updateResult;
    // Two Settings surfaces (or a retry racing the first probe) share one request.
    if (this.updateInflight !== null) return this.updateInflight;
    const run = this.runUpdateCheck(now);
    this.updateInflight = run;
    try {
      return await run;
    } finally {
      if (this.updateInflight === run) this.updateInflight = null;
    }
  }

  /** One GitHub tags read; split out so checkUpdate can de-duplicate concurrent calls. */
  async runUpdateCheck(now) {
    let result;
    try {
      const response = await this.fetchImpl(UPDATE_TAGS_URL, {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': 'dsh-remote-workspace/' + this.version,
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!response || response.ok !== true) throw new Error('github tags: status ' + (response && response.status));
      const best = latestVersionTag(await response.json());
      const currentSemver = parseSemver(this.version);
      result = {
        current: this.version,
        latest: best === null ? null : best.version,
        tag: best === null ? null : best.tag,
        updateAvailable: best !== null && currentSemver !== null && compareSemver(best.semver, currentSemver) > 0,
        url: best === null ? UPDATE_RELEASES_URL : UPDATE_RELEASES_URL + '/tag/' + best.tag,
        checkedAt: now,
        error: null,
      };
    } catch {
      result = {
        current: this.version,
        latest: null,
        tag: null,
        updateAvailable: false,
        url: null,
        checkedAt: now,
        error: 'unreachable',
      };
    }
    this.updateResult = result;
    this.updateCheckedAt = now;
    return result;
  }

  /**
   * One cached reachability probe for a host. Result reuse window is
   * PRESENCE_TTL_MS; the window starts when the probe starts, so a probe that
   * takes a while still expires on schedule and the next tick re-dials.
   * Concurrent callers share one in-flight connection so a slow/offline host is
   * never dialed twice in parallel.
   * @param hostId configured host id.
   * @returns 'online' when the SSH banner/auth round-trip succeeds, else 'offline'.
   */
  async probeHostPresence(hostId) {
    const cached = this.presenceCache.get(hostId);
    if (cached && Date.now() - cached.at < PRESENCE_TTL_MS) return cached.status;
    const inflight = this.presenceInflight.get(hostId);
    if (inflight !== undefined) return inflight;
    const startedAt = Date.now();
    const probe = (async () => {
      let status = 'offline';
      try {
        const cfg = this.resolveStored(hostId);
        if (cfg && typeof cfg === 'object') {
          // Presence only reads `ok` (exec succeeded), so skip the SFTP
          // subsystem probe: it adds up to 8s and cannot change this answer.
          const result = await this.sshPool.testConnection(mergeTestConfig({ id: hostId }, cfg), { probeSftp: false });
          status = result && result.ok === true ? 'online' : 'offline';
        }
      } catch {
        status = 'offline';
      }
      this.presenceCache.set(hostId, { at: startedAt, status });
      return status;
    })();
    this.presenceInflight.set(hostId, probe);
    try {
      return await probe;
    } finally {
      if (this.presenceInflight.get(hostId) === probe) this.presenceInflight.delete(hostId);
    }
  }
}

/**
 * Register the remote service + typert contribution on a host ctx that already
 * owns the sshPool service. The typert registry and the hosts domain table are
 * reached through ctx.inject so activation never blocks on them.
 */
export function registerRemote(ctx, sshPool) {
  const service = new SshRemoteService(ctx, sshPool);
  ctx.inject(['typert'], (scope) => {
    // Fail fast on a malformed contribution instead of a silent gateway miss.
    assertContributionShape(HOST_TYPERT_CONTRIBUTION);
    scope.typert.register(HOST_TYPERT_CONTRIBUTION);
    scope.logger?.info('[dsh-remote-workspace] typert remote ' + HOST_TYPERT_CONTRIBUTION.package
      + ' registered (ssh/testConnection, ssh/listHosts, ssh/saveHost, ssh/deleteHost,'
      + ' ssh/listRemoteDir, ssh/statRemote, ssh/resolveRemoteHome, ssh/createPlaceholder, ssh/trustHostKey,'
      + ' ssh/workspacePresence, ssh/workspaceHosts)');
  });
  return service;
}
