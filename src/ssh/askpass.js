// dsh-remote-workspace — non-interactive password source for the OpenSSH terminal.
//
// The bottom terminal deliberately reuses the local OpenSSH client (`ssh -tt`)
// so resize/scrollback/PTY semantics stay identical to the system terminal.
// Password hosts cannot be authenticated by an argv secret; OpenSSH's supported
// seam is SSH_ASKPASS. The helper script reads a 0600 secret file inside a 0700
// temporary directory, so the password never appears in argv, environment
// values, or logs, and the directory is removed when the PTY exits.
import { chmodSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const ASKPASS_DIR_PREFIX = 'dsh-rw-askpass-';

/**
 * Create a temporary askpass helper for one terminal.
 * @param {string} password stored host password
 * @param {{ platform?: NodeJS.Platform, root?: string }} [options] test seams
 * @returns {{ env: Record<string,string>, dir: string, dispose: () => void }}
 */
export function createPasswordAskpass(password, options = {}) {
  const platform = options.platform || process.platform;
  if (platform === 'win32') {
    throw new Error('SSH_PASSWORD_UNSUPPORTED: password terminals are not supported on Windows yet');
  }
  const root = options.root || tmpdir();
  const dir = mkdtempSync(join(root, ASKPASS_DIR_PREFIX));
  chmodSync(dir, 0o700);
  const script = join(dir, 'askpass.sh');
  const secret = join(dir, 'secret');
  writeFileSync(script, '#!/bin/sh\nexec cat "$DSH_RW_ASKPASS_FILE"\n', { mode: 0o700 });
  chmodSync(script, 0o700);
  writeFileSync(secret, String(password == null ? '' : password) + '\n', { mode: 0o600 });
  chmodSync(secret, 0o600);
  let disposed = false;
  return {
    dir,
    env: {
      SSH_ASKPASS: script,
      SSH_ASKPASS_REQUIRE: 'force',
      DSH_RW_ASKPASS_FILE: secret,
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
