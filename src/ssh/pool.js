// dsh-remote-workspace — SSH connection core.
// Plain ESM, depends only on ssh2. Provides:
//   SshError, shellQuoteSingle/buildRemoteCommand, known_hosts helpers,
//   SshConn (exec / execStream / sftp), SshPool (acquire/release/invalidate/testConnection/dispose).
import { createHmac, createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { Duplex } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import { ExecFs } from './exec-fs.js'; // exec+base64 fallback used when SFTP is disabled

// TOFU structured error stage: when the hostVerifier hits 'unknown', the SshError
// carries this stage plus fingerprint/rawKeyBase64/keyType for the frontend dialog
// to show the fingerprint and save trust.
export const HOST_KEY_UNKNOWN_STAGE = 'host-key-unknown';

export class SshError extends Error {
  constructor({ hostId, stage, message, cause, host, port, fingerprint, rawKeyBase64, keyType, code, sftpStatus, operation, source, target, path, retry, reason, originalIntact, backupPath }) {
    super(message);
    this.name = 'SshError';
    this.hostId = hostId ?? '';
    this.stage = stage ?? 'unknown';
    if (host !== undefined) this.host = host;
    if (port !== undefined) this.port = port;
    if (fingerprint !== undefined) this.fingerprint = fingerprint;
    if (rawKeyBase64 !== undefined) this.rawKeyBase64 = rawKeyBase64;
    if (keyType !== undefined) this.keyType = keyType;
    // Structured remote-file fields: the gateway still only forwards `message`,
    // but host-side handlers/tests can inspect the real operation and paths.
    if (code !== undefined) this.code = code;
    if (sftpStatus !== undefined) this.sftpStatus = sftpStatus;
    if (operation !== undefined) this.operation = operation;
    if (source !== undefined) this.source = source;
    if (target !== undefined) this.target = target;
    if (path !== undefined) this.path = path;
    if (retry !== undefined) this.retry = retry;
    // Replace/rename outcome markers: `originalIntact` says the previous file is
    // still recoverable (at `backupPath` when it is not at the original path),
    // which is what enables the UI's "Save as" fallback.
    if (reason !== undefined) this.reason = reason;
    if (originalIntact !== undefined) this.originalIntact = originalIntact;
    if (backupPath !== undefined) this.backupPath = backupPath;
    if (cause !== undefined) this.cause = cause;
  }

  // Hitting 'unknown' (not 'mismatch') is the trustable path (TOFU).
  get isHostKeyUnknown() { return this.stage === HOST_KEY_UNKNOWN_STAGE; }

  // Explicit JSON serialization so structured fields survive in-process JSON round-trips (wire/debug).
  toJSON() {
    const out = { name: this.name, message: this.message, hostId: this.hostId, stage: this.stage };
    if (this.host !== undefined) out.host = this.host;
    if (this.port !== undefined) out.port = this.port;
    if (this.fingerprint !== undefined) out.fingerprint = this.fingerprint;
    if (this.rawKeyBase64 !== undefined) out.rawKeyBase64 = this.rawKeyBase64;
    if (this.keyType !== undefined) out.keyType = this.keyType;
    if (this.code !== undefined) out.code = this.code;
    if (this.sftpStatus !== undefined) out.sftpStatus = this.sftpStatus;
    if (this.operation !== undefined) out.operation = this.operation;
    if (this.source !== undefined) out.source = this.source;
    if (this.target !== undefined) out.target = this.target;
    if (this.path !== undefined) out.path = this.path;
    if (this.retry !== undefined) out.retry = this.retry;
    if (this.reason !== undefined) out.reason = this.reason;
    if (this.originalIntact !== undefined) out.originalIntact = this.originalIntact;
    if (this.backupPath !== undefined) out.backupPath = this.backupPath;
    return out;
  }
}


// ssh2 is loaded lazily, then memoized. A top-level `import { Client }` binding
// that turns undefined after a plugin hot-reload/install would make every new
// connection throw the raw "Client is not a constructor" TypeError; a retry
// here can reload the module without restarting the whole host. Failures are
// not cached, successes are.
let clientCtorPromise = null;
let clientLoader = () => import('ssh2');

/**
 * Replace the module loader (tests only). Passing a non-function restores the
 * real `import('ssh2')`.
 */
export function setSshClientLoader(loader) {
  clientLoader = typeof loader === 'function' ? loader : () => import('ssh2');
  clientCtorPromise = null;
}

/** Drop the cached constructor so the next connect resolves ssh2 again. */
export function resetSshClientCache() { clientCtorPromise = null; }

/**
 * Resolve the ssh2 Client constructor, or throw a SshError whose message tells
 * the user what to do (restart DSH) instead of a raw TypeError.
 * @returns {Promise<Function>}
 */
export async function loadSshClientCtor() {
  if (clientCtorPromise === null) {
    clientCtorPromise = Promise.resolve()
      .then(() => clientLoader())
      .then((mod) => {
        const ctor = mod && mod.Client;
        if (typeof ctor !== 'function') {
          try {
            console.warn('[dsh-remote-workspace] ssh2 Client is missing; module keys:', mod && typeof mod === 'object' ? Object.keys(mod) : typeof mod);
          } catch { /* logging is best effort */ }
          throw new SshError({
            stage: 'ssh-runtime',
            message: 'SSH runtime unavailable: ssh2 Client is not loaded; restart DSH',
          });
        }
        return ctor;
      })
      .catch((err) => {
        clientCtorPromise = null; // a failed load must be retryable
        throw err;
      });
  }
  return clientCtorPromise;
}

function isNotConnectedError(err) {
  const msg = err?.message ?? String(err);
  return msg.includes('Not connected');
}

// ---------- command assembly (single-quote escape: ' -> '\'' ) ----------
export function shellQuoteSingle(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

export function buildRemoteCommand(cmd, cwd) {
  return cwd ? "cd " + shellQuoteSingle(cwd) + " && " + cmd : cmd;
}

// ---------- known_hosts ----------
// Line: [marker] hostpat keytype base64key [comment]; hostpat = host | host:port | [host]:port | hashed | wildcard.
// Supports exact host/port match plus OpenSSH hashed entries (|1|<saltB64>|<hashB64>,
// HashKnownHosts yes). Wildcard host patterns remain unsupported (documented).
export function parseKnownHosts(text) {
  const entries = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    let i = 0;
    let marker;
    if (parts[i] === '@cert-authority' || parts[i] === '@revoked') marker = parts[i++];
    const hostPat = parts[i++];
    const keyType = parts[i++];
    const key = parts[i++];
    if (!hostPat || !keyType || !key) continue;
    const entry = { marker, hostPat, keyType, key };
    // hashed hostpat: |1|<saltB64>|<hashB64> — OpenSSH host_hash = HMAC-SHA1(salt, host)
    if (hostPat.startsWith('|')) {
      const seg = hostPat.split('|'); // ['', '1', salt, hash]
      if (seg[1] === '1' && seg[2] && seg[3]) {
        entry.hashed = true;
        entry.hashedSalt = seg[2];
        entry.hashedHash = seg[3];
      }
    }
    entries.push(entry);
  }
  return entries;
}

export function knownHostsPatterns(host, port) {
  const patterns = [host];
  if (port && port !== 22) patterns.push('[' + host + ']:' + port);
  return patterns;
}

// key: raw host key Buffer (ssh2 hostVerifier input). Returns 'match' | 'mismatch' | 'unknown'.
export function checkHostKey(host, port, key, entries) {
  const patterns = knownHostsPatterns(host, port);
  const b64 = key.toString('base64');
  let seen = false;
  for (const e of entries) {
    if (e && e.hashed) {
      // OpenSSH hashed host: digest = HMAC-SHA1(key=salt, msg=host), stored base64.
      const digest = createHmac('sha1', Buffer.from(e.hashedSalt, 'base64')).update(host).digest('base64');
      if (digest === e.hashedHash) {
        seen = true;
        if (e.key === b64) return 'match';
      }
      continue;
    }
    if (!patterns.includes(e.hostPat)) continue;
    seen = true;
    if (e.key === b64) return 'match';
  }
  return seen ? 'mismatch' : 'unknown';
}

// OpenSSH-style SHA256 fingerprint: base64(SHA256(rawKey)) without trailing '=' padding,
// prefixed "SHA256:" (matches ssh-keygen -lf).
export function sshKeyFingerprint(key) {
  const b64 = createHash('sha256').update(key).digest('base64');
  return 'SHA256:' + b64.replace(/=+$/, '');
}

// Parse the algorithm name from the first field of an SSH public-key blob:
// <uint32 len><algo bytes><...>. Returns '' on failure.
export function sshKeyTypeFromBlob(key) {
  try {
    if (!Buffer.isBuffer(key) || key.length < 5) return '';
    const len = key.readUInt32BE(0);
    if (len <= 0 || 4 + len > key.length) return '';
    return key.toString('utf8', 4, 4 + len);
  } catch {
    return '';
  }
}

// Throws SshError on mismatch (hard reject, stage 'verify-host-key'; v1 offers no
// "still trust" override) or — unless acceptNew — on unknown, in which case the stage
// is 'host-key-unknown' with host/port/fingerprint/rawKeyBase64/keyType set for the
// frontend TOFU dialog.
export function verifyHostKey(host, port, key, entries, opts = {}) {
  const v = checkHostKey(host, port, key, entries);
  const where = opts.knownHostsPath ? ' (' + opts.knownHostsPath + ')' : '';
  if (v === 'match') return;
  if (v === 'unknown' && opts.acceptNew) return; // dev/test fallback only
  const addr = host + ':' + (port ?? 22);
  if (v === 'unknown') {
    throw new SshError({
      hostId: opts.hostId ?? '',
      stage: HOST_KEY_UNKNOWN_STAGE,
      message: 'unknown host key for ' + addr + where,
      host,
      port: port ?? 22,
      fingerprint: sshKeyFingerprint(key),
      rawKeyBase64: key.toString('base64'),
      keyType: sshKeyTypeFromBlob(key),
    });
  }
  // mismatch: stay a hard reject (current stage; no fingerprint/rawKey; no trust option)
  throw new SshError({
    hostId: opts.hostId ?? '',
    stage: 'verify-host-key',
    message: 'host key mismatch for ' + addr + where,
  });
}

// ssh2 hostVerifier: records rejection reason on connState for surfacing as SshError.
export function makeHostVerifier(connState, opts) {
  return (key, verify) => {
    // The test dialog maps this to its "主机密钥校验" step. Keep the call outside
    // the try so a failing verifier still records that the step was reached.
    if (typeof opts.onStage === 'function') {
      try { opts.onStage('hostkey'); } catch { /* progress reporting is best effort */ }
    }
    let err = null;
    try { verifyHostKey(opts.host, opts.port, key, opts.entries, opts); }
    catch (e) { err = e; }
    connState.verifyError = err;
    verify(err == null);
  };
}

function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

// OpenSSH default known_hosts path: ~/.ssh/known_hosts (os.homedir() resolves on Windows).
// Single source of truth for settings.js HostConfigSchema.knownHostsPath's default.
export function defaultKnownHostsPath() {
  return path.join(os.homedir(), '.ssh', 'known_hosts');
}

// Build one known_hosts line (no newline): <hostpat> <keytype> <base64>.
// hostpat uses the non-default-port form from knownHostsPatterns ([host]:port or host), matching verification.
export function knownHostsLine(host, port, keyType, keyBase64) {
  const pats = knownHostsPatterns(host, port);
  return pats[pats.length - 1] + ' ' + keyType + ' ' + keyBase64;
}

// Append one user-confirmed host public key to known_hosts (TOFU trust-save path).
// Idempotent: does not re-append when host+keytype+key (plain entry) already exists;
// newline-safe (appends fine whether or not the file ends with a newline / is empty).
// Security: the caller must pass the exact key the user saw (the frontend returns the
// rawKeyBase64 captured on failure); the host never re-handshakes to fetch the key
// (avoids TOCTOU). keyType is derived from rawKey as a fallback.
// @returns { appended: boolean, path }
export async function appendKnownHost(path, host, port, keyType, keyBase64, opts = {}) {
  const fp = expandHome(path);
  let text = '';
  try {
    text = await readFile(fp, 'utf8');
  } catch (err) {
    if (err && err.code === 'ENOENT') text = '';
    else {
      throw new SshError({
        hostId: opts.hostId ?? '',
        stage: 'trust-host-key',
        message: 'cannot read known_hosts ' + path + ': ' + err.message,
        cause: err,
      });
    }
  }
  const patterns = knownHostsPatterns(host, port);
  const entries = parseKnownHosts(text);
  if (opts.rejectMismatch) {
    verifyHostKey(host, port, Buffer.from(keyBase64, 'base64'), entries, {
      hostId: opts.hostId, knownHostsPath: path, acceptNew: true,
    });
  }
  for (const e of entries) {
    if (e && e.hashed) continue; // hashed entries cannot be compared as plaintext; skip
    if (patterns.includes(e.hostPat) && e.keyType === keyType && e.key === keyBase64) {
      return { appended: false, path };
    }
  }
  const line = knownHostsLine(host, port, keyType, keyBase64);
  const body = text.trim();
  const next = (body === '' ? '' : (text.endsWith('\n') ? text : text + '\n')) + line + '\n';
  await writeFile(fp, next, 'utf8');
  return { appended: true, path };
}

// ---------- SshConn ----------
export class SshConn {
  constructor(cfg = {}, options = {}) {
    this.id = cfg.id ?? '';
    this.cfg = cfg;
    this.options = options;
    this.client = null;
    this._ready = null;       // connect promise (idempotent)
    this._sftpPromise = null;
    this._sftpUnavailable = false; // whether SFTP probing failed on this connection (decided on first fs())
    this.verifyError = null;  // set by makeHostVerifier
    this._dead = false; // becomes true when the underlying ssh2 client emits close unexpectedly
    this.busy = 0; // in-flight exec/execStream calls; the pool never evicts a busy connection
    this.onStage = typeof options.onStage === 'function' ? options.onStage : null;
    this.lastUsed = Date.now();
    this.isJump = false; // set when another host tunnels through this connection (never evict)
    this._isClosing = false; // true while dispose() is intentionally closing the client
    // Bridge transports are remote processes; the pool hands us a teardown so a
    // failed or closed target connection never leaves one running.
    this._teardownSockFn = typeof options.onSockTeardown === 'function' ? options.onSockTeardown : null;
    // Called when the ssh2 client dies unexpectedly (keepalive failure, network drop, remote close).
    // Marks the connection as dead and clears cached state so the next connect() can rebuild.
    // Ignored when the close was caused by an intentional dispose().
    this._onClose = () => {
      if (this._isClosing) return;
      this._dead = true;
      this.client = null;
      this._ready = null;
      this._sftpPromise = null;
      this._sftpUnavailable = false;
      // The client is gone, so its exec channel is dead: release the remote
      // forwarder now instead of waiting for a dispose() that may never come.
      this._teardownSock();
    };
  }

  get hostId() { return this.id; }

  /**
   * Release the bridge channel owned by this connection. Idempotent by
   * construction (the closure drops its channel), and deliberately not
   * one-shot: the same SshConn reconnects and opens a new channel after a
   * failed connect, and that one must be released too.
   */
  _teardownSock() {
    const fn = this._teardownSockFn;
    if (!fn) return;
    try {
      fn();
    } catch {
      // Teardown must never mask the original connection error.
    }
  }

  // Clear cached state after a dead connection so the next connect() rebuilds from scratch.
  _resetDeadState() {
    this._dead = false;
    this._isClosing = false;
    this._ready = null;
    this.client = null;
    this._sftpPromise = null;
    this._sftpUnavailable = false;
    this.verifyError = null;
  }

  /** Report one connection milestone to the caller (the test dialog's step list). */
  _stage(name) {
    if (this.onStage === null) return;
    try { this.onStage(name); } catch { /* progress reporting must never break connect */ }
  }

  async _loadPrivateKey() {
    const auth = this.cfg.auth;
    if (auth && auth.type === 'key' && auth.privateKeyPath) return readFile(expandHome(auth.privateKeyPath));
    // No explicit identity: prefer the agent, but fall back to the standard
    // ~/.ssh identities. The desktop app is launched by launchd and often has no
    // SSH_AUTH_SOCK, which would otherwise leave key-auth hosts unusable.
    if (process.env.SSH_AUTH_SOCK) return undefined;
    const fallback = await defaultIdentity();
    return fallback === undefined ? undefined : readFile(fallback);
  }

  async _readKnownHosts() {
    const p = this.cfg.knownHostsPath || defaultKnownHostsPath();
    try { return parseKnownHosts(await readFile(expandHome(p), 'utf8')); }
    catch (err) {
      if (err && err.code === 'ENOENT') return []; // missing file = no records (same meaning as OpenSSH), not a config error
      if (this.cfg.acceptNew) return [];
      throw new SshError({ hostId: this.id, stage: 'known-hosts', message: 'cannot read known_hosts ' + p + ': ' + err.message, cause: err });
    }
  }

  async connect() {
    // Lazy reconnect: a dead connection clears its cached promise so the next call rebuilds.
    if (this._dead) this._resetDeadState();
    if (this._ready) return this._ready;
    this._ready = (async () => {
      try {
        return await this._connectInner();
      } catch (err) {
        this._teardownSock();
        // Keep the failure visible but allow a later retry: clear the rejected promise
        // when the error indicates the connection is dead.
        if (isNotConnectedError(err) || (err instanceof SshError && err.stage === 'not-connected')) {
          this._ready = null;
          this._dead = true;
        }
        // Unified error surface: bottom-level errors (private key / known_hosts reads) carry hostId/stage too
        if (err instanceof SshError) throw err;
        throw new SshError({ hostId: this.id, stage: 'connect', message: err?.message ?? String(err), cause: err });
      }
    })();
    return this._ready;
  }

  async _connectInner() {
      const entries = await this._readKnownHosts();
      const privateKey = await this._loadPrivateKey();
      const ClientCtor = await loadSshClientCtor();
      const client = new ClientCtor();
      this.client = client;
      // Track intentional close to avoid marking dispose as a dead connection.
      this._isClosing = false;
      this._dead = false;
      const { host, port = 22, user } = this.cfg;
      const opts = {
        host, port, username: user,
        readyTimeout: this.cfg.connectTimeoutMs ?? 10_000,
        keepaliveInterval: this.cfg.keepaliveIntervalMs ?? 15_000,
        hostVerifier: makeHostVerifier(this, {
          host, port, entries,
          acceptNew: this.cfg.acceptNew,
          hostId: this.id,
          knownHostsPath: this.cfg.knownHostsPath,
          onStage: () => this._stage('hostkey'),
        }),
      };
      if (typeof this.options.sock === 'function') opts.sock = await this.options.sock();
      if (opts.sock !== undefined) this._stage('tcp');
      const auth = this.cfg.auth;
      if (auth?.type === 'password') opts.password = auth.password;
      else if (privateKey) opts.privateKey = privateKey;
      if (process.env.SSH_AUTH_SOCK) opts.agent = process.env.SSH_AUTH_SOCK; // agent auth fallback
      await new Promise((resolve, reject) => {
        let settled = false;
        // Milestones for the connection-test dialog. `connect` is the TCP socket;
        // `handshake` is protocol/kex (host-key verification happens inside it);
        // `ready` is the completed user authentication.
        client.once('connect', () => this._stage('tcp'));
        client.once('handshake', () => { this._stage('tcp'); this._stage('handshake'); });
        client.once('ready', () => this._stage('auth'));
        client.on('ready', () => { if (!settled) { settled = true; resolve(); } });
        client.on('error', (err) => {
          if (settled) return;
          settled = true;
          // When the hostVerifier rejects (unknown/mismatch), ssh2 only reports
          // "Host denied (verification failed)" — override with our own verify-host-key
          // category message so the user/UI sees the concrete reason. On unknown (TOFU)
          // the fingerprint/rawKeyBase64/keyType/host/port are carried out for the
          // frontend dialog to show the fingerprint and call trustHostKey.
          const vErr = this.verifyError;
          reject(new SshError({
            hostId: this.id,
            stage: vErr ? vErr.stage : 'connect',
            message: vErr ? vErr.message : err.message,
            cause: err,
            ...(vErr ? {
              host: vErr.host, port: vErr.port, fingerprint: vErr.fingerprint,
              rawKeyBase64: vErr.rawKeyBase64, keyType: vErr.keyType,
            } : {}),
          }));
        });
        client.connect(opts);
      });
      if (this.verifyError) { await this._close(); throw this.verifyError; }
      // Detect remote-initiated or keepalive-driven disconnects. ssh2 emits 'close'
      // for network failures, keepalive timeouts, and remote sshd closes; dispose()
      // sets _isClosing so the handler ignores intentional shutdowns.
      client.on('close', this._onClose);
      client.on('end', this._onClose);
      client.on('error', this._onClose);
      return this;
  }

  async _close() {
    this._teardownSock();
    if (this.client) {
      const c = this.client;
      // Mark intentional shutdown so the 'close' handler does not flag this as dead.
      this._isClosing = true;
      try { c.removeListener('close', this._onClose); } catch { /* noop */ }
      try { c.removeListener('end', this._onClose); } catch { /* noop */ }
      try { c.removeListener('error', this._onClose); } catch { /* noop */ }
      this.client = null;
      this._sftpPromise = null;
      this._sftpUnavailable = false; // reset the probe after reconnect (a fresh SshConn already resets; this is a safety net)
      try { c.end(); } catch { /* noop */ }
    } else {
      // Even without a client, clear dead state on explicit dispose so a later
      // connect starts clean.
      this._isClosing = true;
    }
    // Reset closing flag after the synchronous end() call; asynchronous 'close'
    // will be ignored due to listener removal, but keep flag for safety.
    this._isClosing = false;
    // Clear dead marker on intentional close so a subsequent connect rebuilds normally.
    this._dead = false;
    this._ready = null;
  }

  _ensureOpen() {
    if (!this.client) throw new SshError({ hostId: this.id, stage: 'not-connected', message: 'connection not open (host ' + (this.cfg.host ?? this.id) + ')' });
  }

  async _doExecChannel(cmd, opts = {}) {
    this._ensureOpen();
    const full = buildRemoteCommand(cmd, opts.cwd);
    const stream = await new Promise((resolve, reject) => {
      let s;
      try {
        // ssh2 throws "Not connected" synchronously when the connection is dead — wrap in SshError
        s = this.client.exec(full, (err, opened) => {
          if (err) reject(new SshError({ hostId: this.id, stage: 'exec-open', message: err.message, cause: err }));
          else resolve(opened);
        });
      } catch (err) {
        reject(new SshError({ hostId: this.id, stage: 'exec-open', message: err?.message ?? String(err), cause: err }));
      }
    });
    // Hold the connection out of the pool's eviction set until the channel closes;
    // a long exec must never be evicted to make room for another host.
    this.busy += 1;
    let released = false;
    const releaseBusy = () => {
      if (released) return;
      released = true;
      this.busy = Math.max(0, this.busy - 1);
      this.lastUsed = Date.now();
    };
    stream.once('close', releaseBusy);
    stream.once('error', releaseBusy);
    return stream;
  }

  async _execChannel(cmd, opts = {}) {
    try {
      await this.connect();
      return await this._doExecChannel(cmd, opts);
    } catch (err) {
      if (!isNotConnectedError(err)) throw err;
      // Transparent single retry: clear dead state, reconnect, and re-attempt once.
      // Streaming exec that has already started is not retried (caller handles mid-stream errors).
      this._dead = true;
      this._resetDeadState();
      try {
        await this.connect();
        return await this._doExecChannel(cmd, opts);
      } catch (err2) {
        throw new SshError({ hostId: this.id, stage: 'exec-open', message: 'reconnect failed after disconnect: ' + (err2?.message ?? String(err2)), cause: err2 });
      }
    }
  }

  async exec(cmd, opts = {}) {
    const stream = await this._execChannel(cmd, opts);
    const out = [];
    const errOut = [];
    let outBytes = 0;
    let errBytes = 0;
    const settled = await new Promise((resolve, reject) => {
      let done = false;
      let timer = null;
      let onAbort = null;
      const finish = (fn, value) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        if (onAbort && opts.signal) opts.signal.removeEventListener('abort', onAbort);
        fn(value);
      };
      if (opts.signal) {
        onAbort = () => {
          try { stream.close(); } catch { /* noop */ }
          finish(reject, new SshError({ hostId: this.id, stage: 'exec-aborted', message: 'remote operation canceled' }));
        };
        if (opts.signal.aborted) onAbort();
        else opts.signal.addEventListener('abort', onAbort, { once: true });
      }
      timer = opts.timeoutMs
        ? setTimeout(() => {
            try { stream.close(); } catch { /* noop */ }
            finish(reject, new SshError({ hostId: this.id, stage: 'exec-timeout', message: 'exec timed out after ' + opts.timeoutMs + 'ms: ' + cmd }));
          }, opts.timeoutMs)
        : null;
      stream.on('data', (d) => {
        outBytes += d.length;
        if (opts.maxStdoutBytes !== undefined && outBytes > opts.maxStdoutBytes) {
          // Large-output guard: abort once output exceeds the bound (the tool layer maps
          // it to SEARCH_RAW_OUTPUT_OVERFLOW), preventing memory blowup.
          try { stream.close(); } catch { /* noop */ }
          finish(reject, new SshError({ hostId: this.id, stage: 'exec-output-overflow', message: 'exec output exceeded ' + opts.maxStdoutBytes + ' bytes: ' + cmd }));
          return;
        }
        out.push(d);
      });
      stream.stderr.on('data', (d) => {
        // Count stderr against the same bound: a command that floods stderr would
        // otherwise grow the host heap without limit.
        errBytes += d.length;
        if (opts.maxStdoutBytes !== undefined && outBytes + errBytes > opts.maxStdoutBytes) {
          try { stream.close(); } catch { /* noop */ }
          finish(reject, new SshError({ hostId: this.id, stage: 'exec-output-overflow', message: 'exec output exceeded ' + opts.maxStdoutBytes + ' bytes: ' + cmd }));
          return;
        }
        errOut.push(d);
      });
      stream.on('close', (c, sig) => finish(resolve, { code: c ?? -1, signal: sig ?? null }));
      stream.on('error', (e) => finish(reject, new SshError({ hostId: this.id, stage: 'exec', message: e.message, cause: e })));
    });
    return { code: settled.code, signal: settled.signal, stdout: Buffer.concat(out).toString('utf8'), stderr: Buffer.concat(errOut).toString('utf8') };
  }

  // Yields {stream:'stdout'|'stderr', chunk:Buffer}, then a final {exitCode:number}.
  async *execStream(cmd, opts = {}) {
    const stream = await this._execChannel(cmd, opts);
    const queue = [];
    let ended = false;
    let err = null;
    let exitCode = -1;
    let wake;
    const notify = () => { if (wake) { const w = wake; wake = undefined; w(); } };
    stream.on('data', (d) => { queue.push({ w: 'stdout', c: d }); notify(); });
    stream.stderr.on('data', (d) => { queue.push({ w: 'stderr', c: d }); notify(); });
    stream.on('error', (e) => { err = e; ended = true; notify(); });
    stream.on('close', (c) => { exitCode = c ?? -1; ended = true; notify(); });
    for (;;) {
      if (queue.length) { const it = queue.shift(); yield { stream: it.w, chunk: it.c }; continue; }
      if (ended) break;
      await new Promise((r) => { wake = r; if (queue.length || ended) { wake = undefined; r(); } });
    }
    if (err) throw new SshError({ hostId: this.id, stage: 'exec-stream', message: err.message, cause: err });
    yield { exitCode };
  }

  async _doSftpOpen() {
    this._ensureOpen();
    if (!this._sftpPromise) {
      this._sftpPromise = new Promise((resolve, reject) => {
        try {
          this.client.sftp((err, sftp) => {
            if (err) reject(new SshError({ hostId: this.id, stage: 'sftp-open', message: err.message, cause: err }));
            else resolve(sftp);
          });
        } catch (err) {
          // ssh2 throws "Not connected" synchronously when the connection is dead — wrap in SshError
          reject(new SshError({ hostId: this.id, stage: 'sftp-open', message: err?.message ?? String(err), cause: err }));
        }
      });
    }
    return new SftpWrapper(this, await this._sftpPromise);
  }

  async sftp() {
    try {
      await this.connect();
      return await this._doSftpOpen();
    } catch (err) {
      if (!isNotConnectedError(err)) throw err;
      this._dead = true;
      this._resetDeadState();
      try {
        await this.connect();
        return await this._doSftpOpen();
      } catch (err2) {
        throw new SshError({ hostId: this.id, stage: 'sftp-open', message: 'reconnect failed after disconnect: ' + (err2?.message ?? String(err2)), cause: err2 });
      }
    }
  }

  // Unified file-access entry. When SFTP is available -> SftpWrapper (byte-identical
  // behavior); when the SFTP subsystem is disabled / channel refused -> mark this
  // connection sftpAvailable=false and return ExecFs (exec channel + base64 fallback,
  // see exec-fs.js). Capability probing happens once on first call and is cached;
  // reconnects (pool.invalidate creates a fresh SshConn) reset it.
  // cfg.forceExecFs is a test switch that forces the exec fallback (for real no-sftp
  // simulation) without touching the remote sshd.
  async fs() {
    this.lastUsed = Date.now();
    await this.connect();
    this._ensureOpen();
    if (this.cfg.forceExecFs || this._sftpUnavailable) return new ExecFs(this);
    try {
      return await this.sftp();
    } catch (err) {
      // SFTP subsystem unavailable -> fall back; do not cache the failed sftp promise
      // (avoid later sftp() reusing a rejected promise).
      this._sftpUnavailable = true;
      this._sftpPromise = null;
      return new ExecFs(this);
    }
  }

  async dispose() { await this._close(); }
}

// Minimal SFTP wrapper over the ssh2 SFTPWrapper: readText/listDir plus raw-handle file IO.
export class SftpWrapper {
  constructor(conn, sftp) {
    this.conn = conn;
    this.sftp = sftp;
    this.kind = 'sftp';
  }

  _wrap(err, stage, p) {
    // ssh2 reports SFTP protocol failures as a numeric err.code (SSH_FX_*). Keep
    // it alongside the human message so the unified error classifier can tell an
    // explicit Permission Denied (3) from the generic Failure (4).
    const numeric = Number(err && err.code);
    const sftpStatus = Number.isInteger(numeric) && numeric >= 0 && numeric <= 8 ? numeric : undefined;
    return new SshError({
      hostId: this.conn.hostId,
      stage,
      message: p + ': ' + err.message,
      cause: err,
      sftpStatus,
      code: sftpStatus === undefined ? (err && typeof err.code === 'string' ? err.code : undefined) : undefined,
      path: p,
    });
  }

  readText(p) {
    return new Promise((resolve, reject) => {
      this.sftp.readFile(p, 'utf8', (err, data) => err ? reject(this._wrap(err, 'sftp-read', p)) : resolve(data));
    });
  }

  listDir(p) {
    return new Promise((resolve, reject) => {
      this.sftp.readdir(p, (err, list) => {
        if (err) return reject(this._wrap(err, 'sftp-readdir', p));
        resolve(list.map((e) => {
          const a = e.attrs;
          const type = typeof a.isDirectory === 'function' ? (a.isDirectory() ? 'dir' : a.isFile() ? 'file' : a.isSymbolicLink() ? 'link' : 'other') : 'other';
          return {
            name: e.filename,
            type,
            size: a.size,
            mtime: a.mtime,
            mode: typeof a.mode === 'number' ? a.mode : undefined,
            uid: typeof a.uid === 'number' ? a.uid : undefined,
            gid: typeof a.gid === 'number' ? a.gid : undefined,
            longname: typeof e.longname === 'string' ? e.longname : '',
          };
        }));
      });
    });
  }

  // Streaming primitives for large-file transfers (no whole-file buffering).
  createWriteStream(p, options = {}) {
    return this.sftp.createWriteStream(p, { mode: 0o600, ...options });
  }

  createReadStream(p, options = {}) {
    return this.sftp.createReadStream(p, { highWaterMark: 256 * 1024, ...options });
  }

  rename(from, to) {
    return new Promise((resolve, reject) => {
      this.sftp.rename(from, to, (err) => err ? reject(this._wrap(err, 'sftp-rename', from + ' -> ' + to)) : resolve());
    });
  }

  // Publish without clobbering: plain SSH_FXP_RENAME is exclusive on OpenSSH
  // (it fails with Failure when the target exists), which is what explicit
  // delivery relies on. Never falls back to unlink/overwrite.
  renameExclusive(from, to) {
    return new Promise((resolve, reject) => {
      this.sftp.rename(from, to, (err) => {
        if (!err) return resolve();
        const wrapped = this._wrap(err, 'sftp-rename', from + ' -> ' + to);
        const numeric = Number(err && err.code);
        const ambiguous = numeric === 4 || /failure|already exists|file exists/i.test(String(err && err.message));
        if (!ambiguous) return reject(wrapped);
        // SFTP Failure is generic: confirm the target actually exists before
        // calling it a name conflict, otherwise report the generic failure.
        if (typeof this.sftp.stat !== 'function') {
          wrapped.code = 'TARGET_EXISTS';
          wrapped.reason = 'exists';
          return reject(wrapped);
        }
        this.sftp.stat(to, (statErr) => {
          if (!statErr) {
            wrapped.code = 'TARGET_EXISTS';
            wrapped.reason = 'exists';
          }
          reject(wrapped);
        });
      });
    });
  }

  chmod(p, mode) {
    return new Promise((resolve, reject) => {
      this.sftp.chmod(p, Number(mode), (err) => err ? reject(this._wrap(err, 'sftp-chmod', p)) : resolve());
    });
  }

  // Set mtime/atime (used best-effort after an upload so a timestamp failure is
  // a warning, never a lost file). ssh2 exposes utimes(path, atime, mtime, cb).
  utimes(p, atime, mtime) {
    return new Promise((resolve, reject) => {
      if (typeof this.sftp.utimes !== 'function') {
        return reject(new SshError({ hostId: this.conn.hostId, stage: 'sftp-utimes', message: p + ': utimes is not supported', path: p }));
      }
      this.sftp.utimes(p, Number(atime), Number(mtime), (err) => err ? reject(this._wrap(err, 'sftp-utimes', p)) : resolve());
    });
  }

  // stat metadata; returns undefined when the target does not exist (ENOENT); other errors become SshError.
  stat(p) {
    return new Promise((resolve, reject) => {
      this.sftp.stat(p, (err, attrs) => {
        if (err) {
          if (err && (err.code === 2 || err.code === 'ENOENT')) return resolve(undefined);
          return reject(this._wrap(err, 'sftp-stat', p));
        }
        const type = typeof attrs.isDirectory === 'function'
          ? (attrs.isDirectory() ? 'directory' : attrs.isFile() ? 'file' : 'other')
          : 'other';
        resolve({ type, size: attrs.size, mtime: attrs.mtime,
          mode: typeof attrs.mode === 'number' ? attrs.mode : undefined,
          uid: typeof attrs.uid === 'number' ? attrs.uid : undefined,
          gid: typeof attrs.gid === 'number' ? attrs.gid : undefined });
      });
    });
  }

  // Read the whole file as raw bytes (the maxBytes bound is decided by the caller
  // after stat; this only does a full read).
  // Pipelined: several reads in flight concurrently, cutting throughput loss on
  // high-RTT links (a single readFile is a small-window serial round trip; ~1 MiB/s
  // on public internet; pipelining gives ~N×).
  // ssh2 raw-read contract: read(handle, buf, off, len, position, cb) →
  // cb(err, bytesRead, data, position). At EOF ssh2 swallows the EOF status (cb has
  // no err and bytesRead=0) and does not close the handle — this method closes it.
  // Completion of pipelined reads cannot rely on EOF: OpenSSH's sftp-server replies
  // EOF immediately (no disk IO) to a READ past the file end but does disk IO for a
  // valid-position READ, so responses arrive out of order (EOF before late data).
  // Slot assembly: each request occupies a slot (in issue order) and writes only its
  // own slot; once all in-flight requests settle, slots are concatenated in slot
  // order. No new requests are issued after EOF (0 bytes).
  readBytes(p, { pipeline = 16, chunk = 256 * 1024, offset: startOffset = 0, length } = {}) {
    return new Promise((resolve, reject) => {
      this.sftp.open(p, 'r', (err, handle) => {
        if (err) return reject(this._wrap(err, 'sftp-read', p));
        const slots = []; // idx → { buf, n }; assembled by request slot
        let offset = Math.max(0, Number(startOffset) || 0); // advanced as requests are issued
        const limit = length === undefined ? Infinity : offset + Math.max(0, Number(length) || 0);
        let pending = 0;
        let eofSeen = false;
        let done = false;
        let failed = false;
        const assemble = () => {
          const total = slots.reduce((a, s) => a + s.n, 0);
          const out = Buffer.allocUnsafe(total);
          let o = 0;
          for (const s of slots) {
            if (s.n > 0) { s.buf.copy(out, o, 0, s.n); o += s.n; }
          }
          return out;
        };
        const finish = () => {
          if (done) return;
          done = true;
          this.sftp.close(handle, () => resolve(assemble()));
        };
        const fail = (e) => {
          if (failed) return;
          failed = true;
          try { this.sftp.close(handle, () => {}); } catch { /* noop */ }
          reject(this._wrap(e, 'sftp-read', p));
        };
        const pump = () => {
          if (failed || done || eofSeen) return;
          while (pending < pipeline) {
            if (failed || done || eofSeen) break; // guards against an infinite loop under synchronous callbacks
            if (offset >= limit) { eofSeen = true; break; }
            const idx = slots.length;
            const buf = Buffer.allocUnsafe(chunk);
            slots.push({ buf, n: 0 });
            const pos = offset;
            const len = Math.min(chunk, limit - pos);
            offset += len;
            pending++;
            this.sftp.read(handle, buf, 0, len, pos, (err2, bytesRead) => {
              pending--;
              if (failed || done) return;
              if (err2) return fail(err2);
              slots[idx].n = bytesRead;
              if (bytesRead === 0) eofSeen = true;
              // Refill before deciding we are done: with pipeline=1 the old order
              // finished after the first chunk and truncated the read.
              pump();
              if (pending === 0 && !done) return finish();
            });
          }
        };
        pump();
        if (eofSeen && pending === 0) finish();
      });
    });
  }

  // Atomic write: temp file in the same directory (owner-only) -> rename publish;
  // temp cleaned up on failure.
  //
  // Replacing an existing file is the delicate case. When the server advertises
  // posix-rename@openssh.com the extension atomically replaces the target. When
  // it does not, plain SSH_FXP_RENAME fails if the target exists. The old code
  // then unlinked the target and retried the rename — if that retry failed the
  // user's original file was already gone. We instead move the original aside to
  // a same-directory backup, publish the temp file, and restore the backup if the
  // publish fails. The original is therefore never unlinked before a successful
  // replace; at worst it survives under the reported backup path.
  writeFileAtomic(p, data) {
    const dir = path.dirname(p);
    const base = path.basename(p);
    const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    const tmp = path.join(dir, '.dsh-tmp-' + base + '-' + stamp);
    const dropTemp = () => { try { this.sftp.unlink(tmp, () => {}); } catch { /* best effort */ } };
    const rejectRename = (err, extra) => {
      const wrapped = this._wrap(err, 'sftp-rename', tmp + ' -> ' + p);
      if (extra) Object.assign(wrapped, extra);
      return wrapped;
    };
    return new Promise((resolve, reject) => {
      this.sftp.writeFile(tmp, data, (err) => {
        if (err) return reject(this._wrap(err, 'sftp-write', tmp));
        // Last-resort replace for servers without the posix-rename extension.
        const replaceWithBackup = (renameErr) => {
          this.sftp.stat(p, (statErr, attrs) => {
            if (statErr) {
              dropTemp();
              if (statErr.code === 2 /* SSH_FX_NO_SUCH_FILE */) return reject(rejectRename(renameErr));
              return reject(rejectRename(renameErr, { cause: statErr }));
            }
            const backup = path.join(dir, '.dsh-bak-' + base + '-' + stamp);
            this.sftp.rename(p, backup, (backupErr) => {
              if (backupErr) {
                // Could not move the original: it is still intact at p.
                dropTemp();
                return reject(rejectRename(renameErr, { cause: backupErr, originalIntact: true }));
              }
              this.sftp.rename(tmp, p, (publishErr) => {
                if (!publishErr) {
                  // Publish succeeded: the backup is now disposable.
                  try { this.sftp.unlink(backup, () => {}); } catch { /* best effort */ }
                  return resolve();
                }
                this.sftp.rename(backup, p, (restoreErr) => {
                  dropTemp();
                  if (restoreErr) {
                    return reject(rejectRename(publishErr, {
                      cause: restoreErr,
                      originalIntact: false,
                      backupPath: backup,
                      message: p + ': replace failed and the original was preserved at ' + backup,
                    }));
                  }
                  reject(rejectRename(publishErr, { originalIntact: true }));
                });
              });
            });
          });
        };
        if (typeof this.sftp.ext_openssh_rename === 'function' && this.sftp.extensions?.['posix-rename@openssh.com'] === '1') {
          this.sftp.ext_openssh_rename(tmp, p, (err2) => (err2 ? replaceWithBackup(err2) : resolve()));
        } else {
          // Plain SSH_FXP_RENAME is the exclusive/no-clobber primitive on OpenSSH:
          // a missing target publishes directly, an existing target fails and goes
          // through the backup path above.
          this.sftp.rename(tmp, p, (err2) => (err2 ? replaceWithBackup(err2) : resolve()));
        }
      });
    });
  }

  unlink(p) {
    return new Promise((resolve, reject) => {
      this.sftp.unlink(p, (err) => err ? reject(this._wrap(err, 'sftp-unlink', p)) : resolve());
    });
  }

  mkdir(p, attrs = {}) {
    return new Promise((resolve, reject) => {
      this.sftp.mkdir(p, attrs, (err) => err ? reject(this._wrap(err, 'sftp-mkdir', p)) : resolve());
    });
  }

  rmdir(p) {
    return new Promise((resolve, reject) => {
      this.sftp.rmdir(p, (err) => err ? reject(this._wrap(err, 'sftp-rmdir', p)) : resolve());
    });
  }
}

// ---------- SshPool ----------
/** Expand OpenSSH ProxyCommand tokens (%h/%p/%r/%%); ssh itself does the same for terminals. */
export function expandProxyCommand(template, { host, port, user }) {
  return String(template).replace(/%%|%[hpr]/g, (token) => {
    if (token === '%%') return '%';
    if (token === '%h') return String(host ?? '');
    if (token === '%p') return String(port ?? 22);
    return String(user ?? '');
  });
}

/** Run a local ProxyCommand and expose its stdio as the ssh2 transport. */
export function spawnProxyCommand(cfg) {
  const command = expandProxyCommand(cfg.proxyCommand, { host: cfg.host, port: cfg.port ?? 22, user: cfg.user });
  const child = spawn('/bin/sh', ['-c', command], { stdio: ['pipe', 'pipe', 'ignore'] });
  const stream = Duplex.from({ readable: child.stdout, writable: child.stdin });
  child.on('error', (error) => stream.destroy(error));
  stream.on('close', () => { try { child.kill(); } catch { /* already gone */ } });
  return stream;
}

// ---------- exec bridge: the jump host runs a one-shot forwarder ----------
// sshd's AllowTcpForwarding no disables direct-tcpip (proxyJump) but leaves
// exec alone. Instead of asking the jump host for a tunnel, run a small
// forwarder there and hand its exec channel to ssh2 as the target transport.
// Grouped per branch and short-circuited with exit: `A && x || B && y` parses as
// (((A && x) || B) && y), which prints every match and makes the last one win.
export const BRIDGE_PROBE_COMMAND = 'command -v python3 >/dev/null 2>&1 && { echo PY3; exit 0; }; '
  + 'command -v socat >/dev/null 2>&1 && { echo SOCAT; exit 0; }; '
  + 'command -v nc >/dev/null 2>&1 && { echo NC; exit 0; }; '
  + 'command -v python >/dev/null 2>&1 && { echo PY; exit 0; }; echo NONE';

export const BRIDGE_STDERR_LIMIT = 4096;

// Same script for python2 and python3: compile() accepts both bytes and str,
// unlike .decode() which would break on python2.
const PY_BRIDGE_SCRIPT = [
  'import socket,os,threading',
  's=socket.create_connection(("%H",%P))',
  'def rd():',
  '    while True:',
  '        d=os.read(0,4096)',
  '        if not d: break',
  '        s.sendall(d)',
  '    try:',
  '        s.shutdown(socket.SHUT_WR)',
  '    except Exception:',
  '        pass',
  't=threading.Thread(target=rd); t.daemon=True; t.start()',
  'while True:',
  '    d=s.recv(65536)',
  '    if not d: break',
  '    os.write(1,d)',
].join('\n');

/** Build the jump-host command for one detected bridge kind. */
export function buildBridgeCommand(kind, { host, port = 22 } = {}) {
  if (kind === 'SOCAT') return 'socat - TCP:' + host + ':' + port;
  if (kind === 'NC') return 'nc ' + host + ' ' + port;
  if (kind !== 'PY3' && kind !== 'PY') {
    throw new SshError({ hostId: '', stage: 'bridge', message: 'unsupported bridge program "' + kind + '"' });
  }
  const exe = kind === 'PY' ? 'python' : 'python3';
  const script = String(PY_BRIDGE_SCRIPT).split('%H').join(String(host)).split('%P').join(String(port));
  const b64 = Buffer.from(script, 'utf8').toString('base64');
  // base64 keeps quotes and newlines out of the remote shell's parsing.
  return exe + ' -c "import base64;exec(compile(base64.b64decode(\'' + b64 + '\'), \'<bridge>\', \'exec\'))"';
}

/**
 * Wrap a transport factory so the bridge channel it opens dies with the
 * connection. Ending an ssh2 client only sends EOF, and a forwarder blocked
 * in recv() outlives that, so the channel has to be destroyed explicitly.
 * @param sock - transport factory, or undefined for a direct connection.
 * @param cfg - resolved HostConfig; only jumpExec hosts own a channel.
 * @returns { sock, teardown } - teardown is null when there is nothing to own.
 */
export function wrapBridgeSock(sock, cfg) {
  if (typeof sock !== 'function' || !cfg || !cfg.jumpExec) {
    return { sock: sock, teardown: null };
  }
  let bridged = null;
  const wrapped = async () => {
    // A reconnect must not orphan the previous channel.
    const previous = bridged;
    if (previous && typeof previous.destroy === 'function') {
      try { previous.destroy(); } catch { /* already gone */ }
    }
    bridged = await sock();
    return bridged;
  };
  const teardown = () => {
    const channel = bridged;
    bridged = null;
    if (channel && typeof channel.destroy === 'function') {
      try { channel.destroy(); } catch { /* already gone */ }
    }
  };
  return { sock: wrapped, teardown: teardown };
}

/** Bounded stderr tail; MOTD noise precedes the real error on many jump hosts. */
function createStderrCollector(limit = BRIDGE_STDERR_LIMIT) {
  let text = '';
  return {
    push(chunk) {
      text += chunk.toString('utf8');
      if (text.length > limit) text = text.slice(-limit);
    },
    last() {
      const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      return lines.length ? lines[lines.length - 1] : '';
    },
    tail() {
      return text.trim();
    },
  };
}

/** Open one exec channel whose stdio becomes the SSH transport of the target. */
function openBridgeChannel(client, command, ids = {}) {
  return new Promise((resolve, reject) => {
    try {
      client.exec(command, (err, channel) => {
        if (err) {
          reject(new SshError({
            hostId: ids.hostId ?? '',
            stage: 'bridge',
            message: 'jump host "' + (ids.jumpHostId ?? '') + '" refused to start the bridge: ' + err.message,
            cause: err,
          }));
          return;
        }
        // Not draining stderr back-pressures the remote process and stalls the
        // tunnel, so collect a bounded tail instead of ignoring it.
        const stderr = createStderrCollector();
        channel.stderr.on('data', (chunk) => stderr.push(chunk));
        channel.on('exit', (code) => { channel.bridgeExitCode = code; });
        channel.on('close', () => { channel.bridgeStderr = stderr.tail(); });
        resolve(channel);
      });
    } catch (err) {
      reject(new SshError({
        hostId: ids.hostId ?? '',
        stage: 'bridge',
        message: 'cannot start the bridge on the jump host: ' + err.message,
        cause: err,
      }));
    }
  });
}

/** Ask the jump host once which bridge program it has (python3 > socat > nc > python). */
async function probeBridgeKind(conn, ids = {}) {
  let stdout = '';
  try {
    const result = await conn.exec(BRIDGE_PROBE_COMMAND, { timeoutMs: 8_000 });
    stdout = String(result && result.stdout ? result.stdout : '');
  } catch (err) {
    throw new SshError({
      hostId: ids.hostId ?? '',
      stage: 'bridge',
      message: 'cannot probe jump host "' + (ids.jumpHostId ?? '') + '" for a bridge program: ' + err.message,
      cause: err,
    });
  }
  const kind = stdout.trim().split(/\s+/).pop() || 'NONE';
  const known = ['PY3', 'SOCAT', 'NC', 'PY'];
  if (kind !== 'NONE' && known.indexOf(kind) === -1) {
    // A login banner or a non-POSIX shell can put arbitrary text on stdout.
    throw new SshError({
      hostId: ids.hostId ?? '',
      stage: 'bridge',
      message: 'unexpected bridge probe output from "' + (ids.jumpHostId ?? '') + '": ' + stdout.trim().slice(0, 120),
    });
  }
  if (kind === 'NONE') {
    throw new SshError({
      hostId: ids.hostId ?? '',
      stage: 'bridge',
      message: 'jump host "' + (ids.jumpHostId ?? '') + '" has no nc/socat/python3; set bridgeCommand explicitly or use another transport',
    });
  }
  return kind;
}

/** First conventional private key under ~/.ssh, in OpenSSH preference order. */
export async function defaultIdentity(home = os.homedir()) {
  for (const name of ['id_ed25519', 'id_ecdsa', 'id_rsa']) {
    const candidate = path.join(home, '.ssh', name);
    try {
      const info = await stat(candidate);
      if (info.isFile()) return candidate;
    } catch {
      // try the next conventional name
    }
  }
  return undefined;
}

// A full pool used to block forever (browse/probe acquires never call release()).
// Instead, evict a connection that has been idle for a moment; only when every
// connection is actively executing does the acquire wait, and then it fails with
// a clear error rather than hanging the caller.
const POOL_IDLE_EVICT_MS = 2_000;
const POOL_CAPACITY_WAIT_MS = 15_000;

/**
 * Ordered milestones of one connection test. The host reports timestamps for
 * the ones it reached; `buildTestSteps` turns them into UI-ready rows.
 */
export const TEST_CONNECTION_STEPS = ['tcp', 'bridge', 'handshake', 'hostkey', 'auth', 'exec', 'sftp'];

/**
 * Separate deadline for the optional SFTP probe. SFTP is not required for a
 * working SSH account (file access falls back to exec), so an unresponsive
 * subsystem must never hang the whole connection test.
 */
export const SFTP_PROBE_TIMEOUT_MS = 8_000;

/**
 * Probe the SFTP subsystem under its own timeout.
 * @param conn - connected SshConn
 * @param timeoutMs - probe deadline; defaults to SFTP_PROBE_TIMEOUT_MS
 * @returns { ok: true } | { ok: false, timedOut?: boolean, error: string }
 */
export async function probeSftp(conn, timeoutMs = SFTP_PROBE_TIMEOUT_MS) {
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : SFTP_PROBE_TIMEOUT_MS;
  const probe = (async () => {
    const fs = await conn.sftp();
    await fs.listDir('.');
  })();
  // The race may reject long after the timeout; keep that from becoming an
  // unhandled rejection while the connection is being disposed.
  probe.catch(() => {});
  let timer;
  const deadline = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, timedOut: true, error: 'SFTP probe timed out after ' + limit + 'ms' }), limit);
  });
  try {
    return await Promise.race([
      probe.then(
        () => ({ ok: true }),
        (err) => ({ ok: false, error: err instanceof SshError ? err.message : String(err?.message ?? err) }),
      ),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Map the failing SshError to the step that should render as failed. */
export function classifyTestFailure(err) {
  if (err && err.isHostKeyUnknown) return 'hostkey';
  const stage = err && typeof err.stage === 'string' ? err.stage : '';
  if (stage === 'verify-host-key') return 'hostkey';
  if (stage === 'bridge') return 'bridge';
  const message = String(err && err.message ? err.message : err || '').toLowerCase();
  if (/bridge/.test(message)) return 'bridge';
  if (/host key|verification failed|known_hosts/.test(message)) return 'hostkey';
  if (/authentication|permission denied|publickey|password|no auth/.test(message)) return 'auth';
  if (/handshake|kex|algorithm|no matching|protocol/.test(message)) return 'handshake';
  if (stage === 'exec' || stage === 'exec-open') return 'exec';
  return 'tcp';
}

/**
 * Build the step list rendered by the connection-test dialog.
 * @param timings - { start, tcp?, handshake?, hostkey?, auth?, exec?, sftp? } epoch ms.
 * @param failedAt - step id to mark failed, or null.
 * @param extra - { sftpOk?: boolean }
 * @returns [{ id, status: 'ok'|'failed'|'warning'|'skipped', ms }]
 */
export function buildTestSteps(timings, failedAt = null, extra = {}) {
  let previous = Number(timings && timings.start) || 0;
  return TEST_CONNECTION_STEPS.map((id) => {
    const at = Number(timings && timings[id]);
    const reached = Number.isFinite(at) && at > 0;
    const ms = reached && previous > 0 ? Math.max(0, at - previous) : null;
    if (reached) previous = at;
    let status = reached ? 'ok' : 'skipped';
    if (failedAt === id) status = 'failed';
    else if (id === 'sftp' && extra.sftpOk === false && reached) status = 'warning';
    return { id, status, ms };
  });
}

export class SshPool {
  constructor(options = {}) {
    this.maxConnections = options.maxConnections ?? 4;
    this.idleEvictMs = options.idleEvictMs ?? POOL_IDLE_EVICT_MS;
    this.capacityWaitMs = options.capacityWaitMs ?? POOL_CAPACITY_WAIT_MS;
    this.conns = new Map();  // hostId -> SshConn
    this.waiters = [];
    this.disposed = false;
    this.getHost = typeof options.getHost === 'function' ? options.getHost : () => undefined;
    this.sftpProbeTimeoutMs = Number.isFinite(options.sftpProbeTimeoutMs) && options.sftpProbeTimeoutMs > 0
      ? options.sftpProbeTimeoutMs
      : SFTP_PROBE_TIMEOUT_MS;
    this.bridgeKinds = new Map(); // jump host id -> bridge kind detected once
  }

  /** Build the transport factory for one host: jump tunnel, ProxyCommand process, or direct. */
  async _sock(cfg, seen, onStage) {
    // jumpExec runs a forwarder inside the jump host; it is the only transport
    // that works when that sshd sets AllowTcpForwarding no.
    if (cfg.jumpExec) return this._execBridge(cfg, seen, onStage);
    // ProxyJump wins when both are configured, matching the editor hint and the
    // terminal path. A ProxyCommand imported from ssh_config must not silently
    // override a jump host the user picked in the connection manager.
    if (!cfg.proxyJump) {
      if (!cfg.proxyCommand) return undefined;
      // Same trust model as OpenSSH: the command comes from the user's own host
      // configuration and runs through /bin/sh on this machine.
      return async () => spawnProxyCommand(cfg);
    }
    const jumpCfg = this.getHost(cfg.proxyJump);
    if (!jumpCfg) throw new SshError({ hostId: cfg.id ?? '', stage: 'proxy-jump', message: 'ProxyJump host "' + cfg.proxyJump + '" is not configured' });
    const jumpConn = await this._acquire(jumpCfg, seen);
    // A live tunnel depends on this connection; evicting it would cut the target
    // session mid-run, so keep it out of the capacity eviction set.
    jumpConn.isJump = true;
    return async () => {
      await jumpConn.connect(); // reconnect the jump if it dropped
      return new Promise((resolve, reject) => {
        jumpConn.client.forwardOut('127.0.0.1', 0, cfg.host, cfg.port ?? 22, (err, stream) => {
          if (err) reject(new SshError({ hostId: cfg.id ?? '', stage: 'proxy-jump', message: 'tunnel through "' + cfg.proxyJump + '" failed: ' + err.message, cause: err }));
          else resolve(stream);
        });
      });
    };
  }

  /**
   * Transport that opens one exec channel on the jump host and uses it as the
   * target socket. Exec is not a forwarding channel, so AllowTcpForwarding no
   * does not apply.
   * @param cfg - resolved HostConfig carrying jumpExec and optional bridgeCommand.
   * @param seen - host ids already on this chain (cycle detection).
   * @param onStage - optional progress reporter for the 'bridge' milestone.
   * @returns a factory opening one bridge channel.
   */
  async _execBridge(cfg, seen, onStage) {
    const jumpCfg = this.getHost(cfg.jumpExec);
    if (!jumpCfg) {
      throw new SshError({ hostId: cfg.id ?? '', stage: 'bridge', message: 'jump host "' + cfg.jumpExec + '" is not configured' });
    }
    let jumpConn;
    try {
      jumpConn = await this._acquire(jumpCfg, seen);
    } catch (err) {
      // A host-key prompt must still reach the UI untouched; anything else means
      // the target transport never started, so report it as a bridge failure.
      if (err instanceof SshError && err.isHostKeyUnknown) throw err;
      throw new SshError({
        hostId: cfg.id ?? '',
        stage: 'bridge',
        message: 'cannot reach jump host "' + (jumpCfg.id ?? cfg.jumpExec) + '": ' + (err && err.message ? err.message : String(err)),
        cause: err,
      });
    }
    // The bridge channel lives on this connection; evicting it would cut the
    // target session, so keep it out of the capacity eviction set.
    jumpConn.isJump = true;
    const command = cfg.bridgeCommand
      ? expandProxyCommand(cfg.bridgeCommand, { host: cfg.host, port: cfg.port ?? 22, user: cfg.user })
      : await this._resolveBridge(jumpConn, cfg);
    return async () => {
      await jumpConn.connect(); // reconnect the jump if it dropped
      const channel = await openBridgeChannel(jumpConn.client, command, { hostId: cfg.id ?? '', jumpHostId: jumpCfg.id ?? '' });
      if (typeof onStage === 'function') onStage('bridge');
      return channel;
    };
  }

  /** Detect the jump host's bridge program once per host and reuse it. */
  async _resolveBridge(jumpConn, cfg) {
    const jumpId = String(jumpConn.id ?? '');
    let kind = this.bridgeKinds.get(jumpId);
    if (!kind) {
      kind = await probeBridgeKind(jumpConn, { hostId: cfg.id ?? '', jumpHostId: jumpId });
      this.bridgeKinds.set(jumpId, kind);
    }
    return buildBridgeCommand(kind, { host: cfg.host, port: cfg.port ?? 22 });
  }

  async acquire(cfg) {
    return this._acquire(cfg, new Set());
  }

  /**
   * Transport factory for one dedicated connection (the interactive terminal):
   * the same ProxyCommand / ProxyJump semantics as pooled connections, or
   * undefined for a direct TCP connection. The returned function is what
   * SshConn expects as its `sock` option.
   * @param cfg - resolved HostConfig
   * @returns {Promise<undefined | (() => Promise<import('node:stream').Duplex>)>}
   */
  async sockFor(cfg) {
    return this._sock(cfg, new Set([String(cfg?.id ?? cfg?.host ?? '')]));
  }

  /** Idle connection eligible for eviction (oldest first); never one that is executing. */
  _idleVictim(now) {
    let victim = null;
    for (const conn of this.conns.values()) {
      if (!conn || conn.busy > 0 || conn.isJump) continue;
      if (now - (conn.lastUsed || 0) < this.idleEvictMs) continue;
      if (victim === null || (conn.lastUsed || 0) < (victim.lastUsed || 0)) victim = conn;
    }
    return victim;
  }

  /** Least-recently-used connection that is not executing (last-resort eviction). */
  _lruIdleVictim() {
    let victim = null;
    for (const conn of this.conns.values()) {
      if (!conn || conn.busy > 0 || conn.isJump) continue;
      if (victim === null || (conn.lastUsed || 0) < (victim.lastUsed || 0)) victim = conn;
    }
    return victim;
  }

  /** Remove a specific connection from the pool by identity and dispose it. */
  async _evictConn(conn) {
    for (const [key, value] of this.conns) {
      if (value === conn) this.conns.delete(key);
    }
    if (conn && typeof conn.dispose === 'function') await conn.dispose().catch(() => {});
  }

  /** Wake one waiter (capacity freed) or time out; false means nothing was released. */
  _waitForCapacity() {
    return new Promise((resolve) => {
      let settled = false;
      const waiter = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        resolve(false);
      }, this.capacityWaitMs);
      // Deliberately referenced: Node's test runner cancels a pending promise once
      // the event loop has nothing left (ERR_TEST_FAILURE cancelledByParent).
      this.waiters.push(waiter);
    });
  }

  /** Make room for one more connection without blocking indefinitely. */
  async _ensureCapacity(cfg) {
    if (this.conns.size < this.maxConnections) return;
    let victim = this._idleVictim(Date.now());
    if (victim === null) {
      await this._waitForCapacity();
      // A waiter woken by dispose() must not proceed.
      if (this.disposed) throw new SshError({ hostId: cfg?.id ?? '', stage: 'pool-disposed', message: 'ssh pool is disposed' });
      victim = this._lruIdleVictim();
    }
    if (victim === null) {
      throw new SshError({
        hostId: cfg?.id ?? '',
        stage: 'pool-capacity',
        message: 'too many open SSH connections (max ' + this.maxConnections + '); close a session and retry',
      });
    }
    await this._evictConn(victim);
  }

  /** Connect one host, tunnelling through its configured jump host first. */
  async _acquire(cfg, seen) {
    if (this.disposed) throw new SshError({ hostId: cfg?.id ?? '', stage: 'pool-disposed', message: 'ssh pool is disposed' });
    const id = cfg.id ?? cfg.host;
    if (seen.has(id)) throw new SshError({ hostId: id, stage: 'proxy-jump', message: 'ProxyJump cycle detected at "' + id + '"' });
    seen.add(id);
    const existing = this.conns.get(id);
    if (existing) {
      // Only an explicitly dead connection (close event fired) is invalidated and rebuilt.
      // A missing client alone does not qualify: during an in-flight first connect the
      // client is not yet created, and that acquire must reuse the pending connect()
      // promise, not race it with a second connection.
      if (existing._dead) {
        await this.invalidate(id);
      } else {
        existing.lastUsed = Date.now();
        return existing.connect(); // reuse open conn; idempotent connect()
      }
    }
    await this._ensureCapacity(cfg);
    const sock = await this._sock(cfg, seen);
    // A bridge channel is a remote process: tie its lifetime to this connection.
    const bridge = wrapBridgeSock(sock, cfg);
    const conn = new SshConn(cfg, { sock: bridge.sock, onSockTeardown: bridge.teardown || undefined });
    conn.lastUsed = Date.now();
    this.conns.set(id, conn);
    try {
      return await conn.connect();
    } catch (err) {
      if (this.conns.get(id) === conn) this.conns.delete(id);
      throw err;
    }
  }

  // Keep the connection open for reuse; wake one waiter (capacity freed).
  release(conn) {
    if (conn && typeof conn === 'object') conn.lastUsed = Date.now();
    const w = this.waiters.shift();
    if (w) w();
  }

  invalidate(hostId) {
    const conn = this.conns.get(hostId);
    if (!conn) return Promise.resolve();
    this.conns.delete(hostId);
    return conn.dispose().catch(() => {});
  }

  /**
   * Reachability + capability probe for one host config.
   * @param cfg resolved HostConfig.
   * @param options.probeSftp - set false to skip the SFTP subsystem probe. The
   *   presence dots only consume `ok` (exec succeeded), so they opt out of a
   *   probe that can spend up to sftpProbeTimeoutMs for an unused answer.
   */
  async testConnection(cfg, options = {}) {
    const startedAt = Date.now();
    const timings = { start: startedAt };
    const mark = (name) => {
      if (!timings[name]) timings[name] = Date.now();
    };
    const resolved = { ...cfg, connectTimeoutMs: cfg.connectTimeoutMs ?? 10_000 };
    const seen = new Set([resolved.id]);
    let conn = null;
    try {
      const sock = await this._sock(resolved, seen, mark);
      if (sock !== undefined) mark('tcp');
      // Same ownership as the pool: a failed test must not leave a forwarder
      // running on a jump connection that is pinned and never evicted.
      const bridge = wrapBridgeSock(sock, resolved);
      conn = new SshConn(resolved, { sock: bridge.sock, onStage: mark, onSockTeardown: bridge.teardown || undefined });
      await conn.connect();

      // The session channel is the cheapest proof that the account can actually
      // run commands, not merely authenticate.
      let execOk = false;
      let execError = '';
      try {
        const r = await conn.exec('echo ok', { timeoutMs: 5_000 });
        mark('exec');
        execOk = r.code === 0;
        if (!execOk) execError = 'exit ' + r.code + ': ' + r.stderr.trim();
      } catch (err) {
        mark('exec');
        execError = err instanceof SshError ? err.message : String(err?.message ?? err);
      }

      // SFTP is reported separately: the workspace still has the exec fallback
      // when sshd has no SFTP subsystem, so a missing SFTP does not invalidate an
      // otherwise working SSH account. The dialog renders it as a warning.
      let sftpOk = false;
      let sftpError = '';
      let sftpTimedOut = false;
      if (execOk && options.probeSftp !== false) {
        // The SFTP probe has its own deadline: a subsystem that accepts the
        // channel but never answers would otherwise leave 「测试连接」 hanging.
        const probe = await probeSftp(conn, this.sftpProbeTimeoutMs);
        mark('sftp');
        sftpOk = probe.ok;
        if (!probe.ok) {
          sftpError = probe.error;
          sftpTimedOut = !!probe.timedOut;
        }
      }

      const ok = execOk;
      return {
        ok,
        banner: ok ? 'ok' : '',
        ...(ok ? {} : { error: execError }),
        steps: buildTestSteps(timings, ok ? null : 'exec', { sftpOk }),
        totalMs: Date.now() - startedAt,
        sftpOk,
        ...(sftpError ? { sftpError } : {}),
        ...(sftpTimedOut ? { sftpTimeout: true } : {}),
      };
    } catch (err) {
      // On unknown (TOFU), return the structured fields (same as the SshError thrown by
      // verifyHostKey) so the frontend dialog can show the fingerprint and call
      // trustHostKey; mismatch stays a hard reject (no trust option).
      if (err instanceof SshError && err.isHostKeyUnknown) {
        return {
          ok: false,
          error: err.message,
          stage: HOST_KEY_UNKNOWN_STAGE,
          hostId: err.hostId,
          host: err.host,
          port: err.port,
          fingerprint: err.fingerprint,
          rawKeyBase64: err.rawKeyBase64,
          keyType: err.keyType,
          steps: buildTestSteps(timings, 'hostkey', {}),
          totalMs: Date.now() - startedAt,
          sftpOk: false,
        };
      }
      return {
        ok: false,
        error: err instanceof SshError ? err.message : String(err?.message ?? err),
        steps: buildTestSteps(timings, classifyTestFailure(err), {}),
        totalMs: Date.now() - startedAt,
        sftpOk: false,
      };
    } finally {
      if (conn) await conn.dispose().catch(() => {});
    }
  }

  async dispose() {
    this.disposed = true;
    await Promise.all([...this.conns.values()].map((c) => c.dispose().catch(() => {})));
    this.conns.clear();
    for (const w of this.waiters.splice(0)) w();
  }
}
