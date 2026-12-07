// dsh-remote-workspace — non-interactive password source for the OpenSSH terminal.
//
// The bottom terminal deliberately reuses the local OpenSSH client (`ssh -tt`)
// so resize/scrollback/PTY semantics stay identical to the system terminal.
// Password hosts cannot be authenticated by an argv secret; OpenSSH's supported
// seam is SSH_ASKPASS. The helper reads from a private temporary directory, so
// the password never appears in argv, environment values, or logs. The Windows
// helper sets a user-only ACL before the secret is written and consumes it once.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ASKPASS_DIR_PREFIX = 'dsh-rw-askpass-';

/**
 * Create a temporary askpass helper for one terminal.
 * @param {string} password stored host password
 * @param {{ root?: string, user?: string, host?: string }} [options]
 * @returns {{ env: Record<string,string>, dir: string, dispose: () => void }}
 */
export function createPasswordAskpass(password, options = {}) {
  const windows = process.platform === 'win32';
  const value = String(password ?? '');
  if (windows && (/[\r\n\0]/.test(value) || Buffer.byteLength(value) > 1023)) {
    throw new Error('SSH_ASKPASS_INVALID_PASSWORD: Windows OpenSSH Askpass requires a single line of at most 1023 UTF-8 bytes');
  }
  const root = options.root || tmpdir();
  const dir = mkdtempSync(join(root, ASKPASS_DIR_PREFIX));
  const secret = join(dir, 'secret');
  let executable;
  try {
    if (windows) {
      if (process.arch !== 'x64' && process.arch !== 'arm64') {
        throw new Error('SSH_ASKPASS_SETUP_FAILED: Windows Askpass requires x64 or ARM64');
      }
      executable = fileURLToPath(new URL('./windows-askpass/askpass-' + process.arch + '.exe', import.meta.url));
      const result = spawnSync(executable, ['--protect', dir], { windowsHide: true, stdio: 'ignore', timeout: 5_000 });
      if (result.status !== 0) {
        throw new Error('SSH_ASKPASS_SETUP_FAILED: could not secure the Windows Askpass directory', { cause: result.error });
      }
      writeFileSync(secret, value, { flag: 'wx' });
    } else {
      chmodSync(dir, 0o700);
      executable = join(dir, 'askpass.sh');
      writeFileSync(executable, '#!/bin/sh\nexec cat "$DSH_RW_ASKPASS_FILE"\n', { mode: 0o700, flag: 'wx' });
      chmodSync(executable, 0o700);
      writeFileSync(secret, value + '\n', { mode: 0o600, flag: 'wx' });
      chmodSync(secret, 0o600);
    }
  } catch (error) {
    try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
    throw error;
  }
  let disposed = false;
  return {
    dir,
    env: {
      SSH_ASKPASS: executable,
      SSH_ASKPASS_REQUIRE: 'force',
      DSH_RW_ASKPASS_FILE: secret,
      ...(windows && {
        DSH_RW_ASKPASS_DSH_PID: String(process.pid),
        DSH_RW_ASKPASS_PROMPT: `${options.user}@${String(options.host).toLowerCase()}'s password: `,
      }),
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      try { rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
    },
  };
}

/**
 * Remove askpass directories left by a crash. Active terminals are far younger
 * than the default day, so this is safe to call at plugin startup.
 * @param {{ root?: string, now?: number, maxAgeMs?: number }} [options]
 * @returns {number} removed directory count
 */
export function cleanupStaleAskpassDirs(options = {}) {
  const root = options.root || tmpdir();
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const maxAge = Number.isFinite(options.maxAgeMs) ? options.maxAgeMs : 24 * 60 * 60 * 1000;
  let removed = 0;
  let names;
  try { names = readdirSync(root); } catch { return 0; }
  for (const name of names) {
    if (!name.startsWith(ASKPASS_DIR_PREFIX)) continue;
    const dir = join(root, name);
    try {
      const info = statSync(dir);
      if (!info.isDirectory()) continue;
      if (now - info.mtimeMs < maxAge) continue;
      rmSync(dir, { recursive: true, force: true });
      removed += 1;
    } catch { /* race with dispose or permissions: leave it */ }
  }
  return removed;
}
