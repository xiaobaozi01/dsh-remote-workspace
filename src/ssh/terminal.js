// dsh-remote-workspace — ssh2 fallback for the interactive terminal.
//
// The native terminal panel normally runs a local `ssh -tt` process. That needs
// an OpenSSH client on the machine running DSH. A host with a ProxyJump chain
// uses this module regardless (the per-hop stored auth/topology cannot be
// expressed by the local ssh command line). When the DSH executable lookup
// (`subprocess.resolveExecutable`) cannot find `ssh`, this module also opens
// the interactive shell over ssh2 and exposes it as a DSH
// `SubprocessTerminalHandle` (output / done / write / resize / inspect* /
// signal* / terminate), so the official right-sidebar terminal renders it
// unchanged:
//
//   subprocess.spawnTerminal (remote placeholder cwd)
//     -> host has proxyJump -> createSsh2Terminal(...) here
//     -> detectSshAvailability(subprocess, spec.env)   (DSH executable lookup)
//        found    -> the existing local `ssh -tt` bridge (ui-bridge.js)
//        missing  -> createSsh2Terminal(...) here
//
// The connection reuses the stored HostConfig (password / private key / agent,
// ProxyCommand / ProxyJump, known_hosts, timeouts) through SshConn and the
// pool's dedicated transport factory. A remote PTY is requested with
// `client.exec("cd -- <dir> || exit 1; if command -v bash ...; then exec bash -l;
// else exec sh -l; fi", { pty })`, so the selected remote subdirectory, keyboard
// input, Ctrl+C and window changes all behave like the OpenSSH path. The
// `|| exit 1` is deliberate: a failed `cd` ends the session with the shell's
// own diagnostic instead of silently starting a shell in the login directory.
// The explicit `command -v bash` check avoids `exec bash -l || exec sh -l`,
// where a missing Bash makes the non-interactive shell exit with 127 before the
// `sh` fallback can run. Authentication, host-key and network failures reject
// `done` with a concrete reason, which BrowserTerminal publishes as
// `info.error` in the native terminal panel.
import { PassThrough } from 'node:stream';
import { HOST_KEY_UNKNOWN_STAGE, SshConn, shellQuoteSingle, wrapBridgeSock } from './pool.js';

/** Marks a handle produced by the ssh2 fallback (tests and diagnostics). */
export const SSH2_TERMINAL = Symbol('dsh-remote-workspace.ssh2-terminal');

const DEFAULT_TERM = 'xterm-256color';
const MIN_COLS = 2;
const MAX_COLS = 500;
const MIN_ROWS = 1;
const MAX_ROWS = 200;
const SSH_COMMAND = process.platform === 'win32' ? 'ssh.exe' : 'ssh';

// ssh2 reports authentication failures as "All configured authentication
// methods failed"; OpenSSH-style messages also appear for some servers.
const AUTH_FAILURE = /authentication|permission denied|publickey|password|no auth|unable to authenticate|all configured authentication methods/i;

/** One command line, shared by the OpenSSH argv and the ssh2 exec channel. */
export function sshTerminalCommand(remoteCwd) {
  // A failed `cd` must end the session: `cd ... && exec bash -l || exec sh -l`
  // would otherwise run `sh -l` in the login directory and hide the reason.
  // After a successful `cd`, check Bash explicitly: `exec bash -l || exec sh -l`
  // cannot recover from a missing bash because a non-interactive shell exits
  // with 127 when `exec` fails, before evaluating the `||`.
  return 'cd -- ' + shellQuoteSingle(remoteCwd) + ' || exit 1; '
    + 'if command -v bash >/dev/null 2>&1; then exec bash -l; else exec sh -l; fi';
}

function dimension(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const rounded = Math.round(n);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

/** True when an executable lookup completed without finding the program. */
export function isMissingExecutableError(error) {
  if (!error || typeof error !== 'object') return false;
  const code = typeof error.code === 'string' ? error.code : '';
  if (code === 'SUBPROCESS_EXECUTABLE_NOT_FOUND' || code === 'ENOENT') return true;
  if (error.name === 'SubprocessExecutableNotFoundError') return true;
  return /was not found on PATH|is not an executable file/i.test(String(error.message ?? error));
}

/**
 * Resolve the local OpenSSH executable through the DSH subprocess provider.
 * The lookup uses the terminal's own explicit environment (`spec.env`), so it
 * agrees with the environment the OpenSSH process would actually be spawned
 * in: a host PATH containing `ssh` must not win over a terminal PATH without
 * it. Only a completed lookup with no executable triggers the ssh2 fallback; a
 * lookup API that is missing (older DSH) or fails for an unrelated reason keeps
 * the OpenSSH path using the platform's executable name.
 * @param subprocess - DSH subprocess service
 * @param env - the terminal spawn's explicit environment (its PATH is authoritative)
 * @param signal - allocation cancellation
 * @returns {{ available: boolean, path?: string, reason?: string, error?: unknown }}
 */
export async function detectSshAvailability(subprocess, env, signal) {
  if (!subprocess || typeof subprocess.resolveExecutable !== 'function') {
    return { available: true, path: SSH_COMMAND, reason: 'lookup-unavailable' };
  }
  try {
    signal?.throwIfAborted?.();
    const resolved = await subprocess.resolveExecutable(SSH_COMMAND, env, signal);
    signal?.throwIfAborted?.();
    return { available: true, path: String(resolved || SSH_COMMAND) };
  } catch (error) {
    // An aborted lookup is the caller's cancellation, not a missing client.
    signal?.throwIfAborted?.();
    if (isMissingExecutableError(error)) return { available: false, error };
    return { available: true, path: SSH_COMMAND, reason: 'lookup-failed', error };
  }
}

function hostLabel(host = {}) {
  const user = host && host.user ? String(host.user) : '';
  const name = host && host.host ? String(host.host) : 'host';
  const port = Number(host && host.port) || 22;
  return (user ? user + '@' : '') + name + ':' + port;
}

function configuredAuthLabel(host) {
  const auth = host && host.auth;
  return auth && auth.type === 'password' ? 'password' : 'key/SSH Agent';
}

/**
 * Turn a terminal transport failure into the sentence the native terminal
 * panel shows under the screen. `reason` is either an Error or a
 * { kind, error } object. Secrets are never part of these messages.
 */
export function formatSshTerminalError(reason, host = {}) {
  const error = reason && typeof reason === 'object' && reason.error ? reason.error : reason;
  const kind = reason && typeof reason === 'object' && reason.kind ? String(reason.kind) : '';
  const label = hostLabel(host);
  const stage = error && typeof error === 'object' && typeof error.stage === 'string' ? error.stage : '';
  const message = error && error.message ? String(error.message) : String(error == null ? '' : error);
  const detail = message === '' ? 'unknown error' : message;
  if (stage === HOST_KEY_UNKNOWN_STAGE) {
    const fingerprint = error && error.fingerprint ? ' Fingerprint ' + String(error.fingerprint) + '.' : '';
    return 'SSH host key is not trusted for ' + label + ': ' + detail + '.' + fingerprint
      + ' Add this host key to known_hosts (for example by connecting once with ssh, or trust it with Test connection in SSH Connections) and open the terminal again.';
  }
  if (stage === 'verify-host-key') {
    return 'SSH host key verification failed for ' + label + ': ' + detail
      + '. The server presented a different key than the one stored in known_hosts.';
  }
  if (stage === 'known-hosts') return 'SSH known_hosts error: ' + detail;
  if (stage === 'ssh-runtime') return detail;
  if (stage === 'proxy-jump') return 'SSH jump host failed for ' + label + ': ' + detail;
  if (AUTH_FAILURE.test(detail)) {
    return 'SSH authentication failed for ' + label + ': ' + detail
      + ' (configured method: ' + configuredAuthLabel(host) + ').';
  }
  if (kind === 'channel') return 'SSH could not start the remote shell on ' + label + ': ' + detail;
  if (kind === 'connection') return 'SSH connection to ' + label + ' was lost: ' + detail;
  return 'SSH connection to ' + label + ' failed: ' + detail;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/**
 * Open one interactive remote shell over ssh2 and return a DSH terminal handle.
 * The handle is available synchronously; authentication and the PTY channel
 * are established in the background so the native terminal tab opens first and
 * displays failures in place (matching the local `ssh -tt` behaviour).
 * @param options.pool - SshPool / SshPoolService (for the ProxyJump transport)
 * @param options.host - stored HostConfig (unredacted, with auth)
 * @param options.hostId - placeholder host id
 * @param options.remoteCwd - remote directory to start in
 * @param options.cols - initial terminal columns
 * @param options.rows - initial terminal rows
 * @param options.term - TERM advertised to the remote PTY
 * @param options.signal - allocation cancellation
 * @param options.logger - optional host logger
 */
export function createSsh2Terminal(options = {}) {
  const { pool, host, hostId, remoteCwd, cols, rows, term, signal, logger } = options;
  if (!host) throw new Error('SSH host is not configured for the terminal');
  const output = new PassThrough({ highWaterMark: 512 * 1024 });
  const outcome = deferred();
  // The controller attaches to `done` only after the handle is committed; a
  // failure that lands in between must not become an unhandled rejection.
  outcome.promise.catch(() => { /* a later BrowserTerminal consumes the real error */ });
  const label = hostLabel(host);
  let connection = null;
  let channel = null;
  let closing = false;
  let settled = false;
  let activity = 0;
  let terminatePromise = null;
  let wantCols = dimension(cols, MIN_COLS, MAX_COLS, 80);
  let wantRows = dimension(rows, MIN_ROWS, MAX_ROWS, 24);
  const queuedWrites = [];

  const closeConnection = () => {
    const current = connection;
    connection = null;
    if (!current) return;
    try { Promise.resolve(current.dispose()).catch(() => { /* already gone */ }); } catch { /* already gone */ }
  };

  const settle = (error, value) => {
    if (settled) return;
    settled = true;
    try { output.end(); } catch { /* already ended */ }
    if (error) outcome.reject(error);
    else outcome.resolve(value);
  };

  const fail = (reason) => {
    if (settled) return;
    const message = formatSshTerminalError(reason, host);
    try { logger?.warn?.('[dsh-remote-workspace] ssh2 terminal ' + label + ' failed: ' + message); } catch { /* logging is best effort */ }
    settle(new Error(message));
    closeConnection();
  };

  const writeChannel = (data) => {
    if (!channel || settled || closing) return false;
    try {
      channel.write(data);
      activity += 1;
      return true;
    } catch (error) {
      fail({ kind: 'connection', error });
      return false;
    }
  };

  const handle = {
    [SSH2_TERMINAL]: true,
    pid: 0,
    output,
    done: outcome.promise,
    async write(data) {
      if (settled || closing) throw new Error('SSH terminal is not running');
      const text = String(data);
      if (channel) {
        if (!writeChannel(text)) throw new Error('SSH terminal is not running');
        return;
      }
      // Typed before the PTY opened: deliver in order once it is ready.
      queuedWrites.push(text);
    },
    async resize(nextCols, nextRows) {
      wantCols = dimension(nextCols, MIN_COLS, MAX_COLS, wantCols);
      wantRows = dimension(nextRows, MIN_ROWS, MAX_ROWS, wantRows);
      if (!channel || settled || closing) return;
      try { channel.setWindow(wantRows, wantCols, 0, 0); } catch { /* the channel may be closing */ }
    },
    async inspectForeground() { return undefined; },
    async inspectActivity() { return { state: 'unknown', revision: activity }; },
    async signalForeground(signalName) {
      const name = String(signalName || '');
      // The remote PTY interprets the control character exactly like a key press.
      if (name === 'SIGINT') { writeChannel('\u0003'); return 0; }
      if (name === 'SIGTSTP') { writeChannel('\u001a'); return 0; }
      // No local process group exists for an ssh2 channel; closing it is the
      // only reliable way to end the remote session.
      await handle.terminate();
      return 0;
    },
    terminate() {
      if (terminatePromise) return terminatePromise;
      closing = true;
      terminatePromise = (async () => {
        settle(undefined, { exitCode: null, signal: null });
        if (channel) {
          try { channel.end(); } catch { /* already closed */ }
          try { channel.close(); } catch { /* already closed */ }
        }
        channel = null;
        const current = connection;
        connection = null;
        if (current) {
          try { await current.dispose(); } catch { /* already gone */ }
        }
      })();
      return terminatePromise;
    },
  };

  const start = async () => {
    signal?.throwIfAborted?.();
    const cfg = { ...host, id: hostId || host.id || '' };
    const sock = pool && typeof pool.sockFor === 'function' ? await pool.sockFor(cfg) : undefined;
    if (settled || closing) return;
    signal?.throwIfAborted?.();
    // A jumpExec bridge is a process running on the jump host: tie its lifetime
    // to this terminal connection, otherwise a failed start or a closed tab
    // leaves the bridge behind on the jump host.
    const bridge = wrapBridgeSock(sock, cfg);
    const conn = new SshConn(cfg, { sock: bridge.sock, onSockTeardown: bridge.teardown || undefined });
    connection = conn;
    await conn.connect();
    if (settled || closing) {
      try { await conn.dispose(); } catch { /* already gone */ }
      return;
    }
    const client = conn.client;
    if (!client || typeof client.exec !== 'function') {
      throw new Error('SSH connection is not usable for an interactive terminal');
    }
    client.on('error', (error) => { if (!settled && !closing) fail({ kind: 'connection', error }); });
    const clientClosed = () => {
      if (settled || closing) return;
      // The channel normally reports the remote exit first; give it one tick so
      // an ordinary "exit" is not misreported as a lost connection.
      setImmediate(() => {
        if (settled || closing) return;
        fail({
          kind: 'connection',
          error: new Error(channel
            ? 'SSH connection closed unexpectedly'
            : 'SSH connection closed before the terminal channel opened'),
        });
      });
    };
    client.on('close', clientClosed);
    client.on('end', clientClosed);
    try {
      client.exec(sshTerminalCommand(remoteCwd), {
        pty: { term: term || DEFAULT_TERM, cols: wantCols, rows: wantRows, width: 0, height: 0 },
      }, (error, stream) => {
        if (error) { fail({ kind: 'channel', error }); return; }
        if (settled || closing) {
          try { stream.close(); } catch { /* already closed */ }
          return;
        }
        channel = stream;
        stream.on('data', (chunk) => {
          activity += 1;
          if (settled) return;
          try { output.write(chunk); } catch { /* the reader went away */ }
        });
        stream.on('error', (streamError) => {
          if (!settled && !closing) fail({ kind: 'connection', error: streamError });
        });
        stream.on('close', (code, exitSignal) => {
          if (settled) return;
          settle(undefined, {
            exitCode: Number.isInteger(code) ? code : null,
            signal: typeof exitSignal === 'string' ? exitSignal : null,
          });
          closeConnection();
        });
        try { stream.setWindow(wantRows, wantCols, 0, 0); } catch { /* the channel may be closing */ }
        while (queuedWrites.length > 0 && !settled) {
          const data = queuedWrites.shift();
          try { stream.write(data); activity += 1; } catch { break; }
        }
      });
    } catch (error) {
      fail({ kind: 'channel', error });
    }
  };

  start().catch((error) => {
    if (signal?.aborted) {
      void handle.terminate();
      return;
    }
    fail({ kind: 'connect', error });
  });
  return handle;
}
