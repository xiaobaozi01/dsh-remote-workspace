// dsh-remote-workspace — TRAMP-style exec+base64 file-access fallback layer.
// When the remote sshd has the SFTP subsystem disabled, every ssh2 SFTP file
// operation (the sftp-backed parts of read/write/edit/read_image/glob/grep, and
// remote-jobs log pulls) would fail. This layer implements minimal file-access
// semantics aligned with SftpWrapper using only what sshd always provides — the
// exec channel plus shell/coreutils (test/stat/find/mkdir/mv/rm, base64/dd) —
// keeping the remote install-free.
//
// Semantics aligned with SftpWrapper (see ssh-core.js) so upper layers can swap
// fs() without changing logic:
//   stat(path)   -> undefined (missing) | { type:'file'|'directory'|'other', size, mtime }
//   readBytes(path) -> Buffer (throws SshError when missing); binary-safe, large
//                      files chunked (dd iflag=skip_bytes,count_bytes)
//   readText(path)  -> string
//   writeFileAtomic(path, data) -> void (base64-chunked temp write + mv -f atomic
//                                   publish; temp cleaned up on failure)
//   listDir(path) -> [{ name, type:'dir'|'file'|'link'|'other', size, mtime }]
//   unlink / rmdir / mkdir / rename
//
// Parsing is locale-independent throughout: stat uses test -d/-f + stat -c
// '%s'/'%Y' (machine-readable, no human ls parsing); readdir uses find -printf;
// binaries are uniform base64; nothing extra is required on the remote.
//
// Documented limitations: readdir splits each line by '\t', so names containing
// tabs/newlines are skipped (rare); the chunk size bounds stdout/memory of a
// single exec.

import { SshError, shellQuoteSingle } from './pool.js';

const DEFAULT_TIMEOUT_MS = 30_000;
// Read chunk (source bytes): the command is tiny and base64 returns on stdout,
// bounded only by the exec buffer, so a large value is fine.
export const DEFAULT_READ_CHUNK_BYTES = 256 * 1024;
// Write chunk (source bytes): base64 is sent as a command-line argument, and the
// exec command string has a hard cap (~130-200KB: 131072 chars already defeated
// the shell, 262144 exec-open was rejected, 349524 dropped the connection). So
// write chunks must be small: 48KB source -> 65536 chars of base64 plus command
// overhead sits safely inside. SFTP being disabled is a rare fallback; a few
// extra exec rounds are acceptable.
export const DEFAULT_WRITE_CHUNK_BYTES = 48 * 1024;

export class ExecFs {
  constructor(conn, opts = {}) {
    this.conn = conn;
    this.kind = 'exec'; // explicit marker: exec fallback mode (for tests/ops introspection)
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.readChunkBytes = opts.readChunkBytes ?? opts.chunkBytes ?? DEFAULT_READ_CHUNK_BYTES;
    this.writeChunkBytes = opts.writeChunkBytes ?? DEFAULT_WRITE_CHUNK_BYTES;
    this.stagePrefix = opts.stagePrefix ?? 'execfs';
  }

  _err(stage, hint, message) {
    return new SshError({
      hostId: this.conn.hostId,
      stage: this.stagePrefix + '-' + stage,
      message: (hint ? hint + ': ' : '') + message,
    });
  }

  // Run one remote command and judge failure; a non-zero exit throws SshError (stage execfs-<stage>).
  async _exec(cmd, stage, hint) {
    const r = await this.conn.exec(cmd, { timeoutMs: this.timeoutMs });
    if (r.code !== 0) {
      const tail = (r.stderr || r.stdout || '').trim().split('\n').slice(-3).join('\n');
      throw this._err(stage, hint, 'exit ' + r.code + (tail ? ': ' + tail : ''));
    }
    return r;
  }

  // Existence + type + size + mtime, all machine-readable (test/stat -c), no human output parsing.
  // Missing -> undefined; present -> { type, size, mtime }.
  async stat(p) {
    const q = shellQuoteSingle(p);
    const cmd = '( test -e ' + q + ' || { printf "MISSING\n"; exit 0; };'
      + ' if test -d ' + q + '; then printf "DIR\n";'
      + ' elif test -f ' + q + '; then printf "FILE\n";'
      + ' else printf "OTHER\n"; fi;'
      + ' stat -c "%s" ' + q + ';'
      + ' stat -c "%Y" ' + q + ' )';
    const r = await this._exec(cmd, 'stat', p);
    const lines = r.stdout.split('\n');
    if (lines[0] === 'MISSING') return undefined;
    const type = lines[0] === 'DIR' ? 'directory' : lines[0] === 'FILE' ? 'file' : 'other';
    const size = Number(lines[1]);
    const mtime = Number(lines[2]);
    return {
      type,
      size: Number.isFinite(size) ? size : undefined,
      mtime: Number.isFinite(mtime) ? mtime : undefined,
    };
  }

  async exists(p) {
    return (await this.stat(p)) !== undefined;
  }

  // Whole-file binary read via base64; large files chunked by chunkBytes source bytes (dd iflag=skip_bytes,count_bytes).
  async readBytes(p, opts = {}) {
    const st = await this.stat(p);
    if (st === undefined) throw this._err('read', p, 'no such file');
    const chunk = opts.chunkBytes ?? this.readChunkBytes;
    const total = st.size ?? 0;
    const start = Math.max(0, Number(opts.offset) || 0);
    const end = opts.length === undefined ? total : Math.min(total, start + Math.max(0, Number(opts.length) || 0));
    const out = [];
    for (let off = start; off < end; off += chunk) {
      const n = Math.min(chunk, end - off);
      const cmd = 'dd if=' + shellQuoteSingle(p)
        + ' iflag=skip_bytes,count_bytes bs=131072 skip=' + off + ' count=' + n
        + ' 2>/dev/null | base64 -w0';
      const r = await this._exec(cmd, 'read', p);
      if (r.stdout) out.push(Buffer.from(r.stdout.trim(), 'base64'));
    }
    return Buffer.concat(out);
  }

  async readText(p) {
    return (await this.readBytes(p)).toString('utf8');
  }

  // Atomic write: base64-chunked write to a random temp file in the same directory
  // (base64 -d append) then mv -f atomic publish; temp cleaned up on failure.
  // Each base64 chunk is a multiple of 4 chars, so it decodes independently and
  // appending concatenates into the full file.
  async writeFileAtomic(p, data) {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    // Remote paths are always POSIX-style: hand-write dirname/basename (not node:path —
    // on a Windows host path.join would emit backslash paths and drop tmp in the wrong dir).
    const slash = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
    const dir = slash >= 0 ? p.slice(0, slash + 1) : './';
    const base = slash >= 0 ? p.slice(slash + 1) : p;
    const tmp = dir + '.dsh-tmp-' + base + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    try {
      if (buf.length === 0) {
        // No payload means no base64 chunks; create the temp file explicitly or the
        // rename below fails on a remote without SFTP.
        await this._exec(': > ' + shellQuoteSingle(tmp), 'write', tmp);
      } else {
        const b64 = buf.toString('base64'); // encode once, then slice into 4-aligned chunks
        const chunkChars = Math.max(4, Math.floor(this.writeChunkBytes / 3) * 4);
        for (let i = 0; i < b64.length; i += chunkChars) {
          const piece = b64.slice(i, i + chunkChars);
          const redir = i === 0 ? '>' : '>>';
          const cmd = "printf '%s' " + shellQuoteSingle(piece) + ' | base64 -d ' + redir + ' ' + shellQuoteSingle(tmp);
          await this._exec(cmd, 'write', tmp);
        }
      }
      await this._exec('mv -f ' + shellQuoteSingle(tmp) + ' ' + shellQuoteSingle(p), 'rename', tmp + ' -> ' + p);
    } catch (err) {
      await this.conn.exec('rm -f ' + shellQuoteSingle(tmp), { timeoutMs: this.timeoutMs }).catch(() => {});
      throw err;
    }
  }

  async rename(from, to) {
    await this._exec('mv -f ' + shellQuoteSingle(from) + ' ' + shellQuoteSingle(to), 'rename', from + ' -> ' + to);
  }

  // No-clobber publish for the no-SFTP fallback. `ln` atomically fails when the
  // target already exists (same directory, so same filesystem); only after the
  // link succeeds is the temp source removed. Never uses `mv -f`, which would
  // silently overwrite the user's existing file.
  async renameExclusive(from, to) {
    const cmd = 'ln ' + shellQuoteSingle(from) + ' ' + shellQuoteSingle(to)
      + ' && rm -f ' + shellQuoteSingle(from);
    const r = await this.conn.exec(cmd, { timeoutMs: this.timeoutMs });
    if (r.code !== 0) {
      const tail = (r.stderr || r.stdout || '').trim().split('\n').slice(-2).join('\n');
      const err = this._err('rename', from + ' -> ' + to, 'exit ' + r.code + (tail ? ': ' + tail : ''));
      // Only a genuine "already exists" is a name conflict; any other failure
      // (directory hard link, permission) must not be reported as a duplicate.
      if (/file exists|already exists/i.test(tail)) {
        err.code = 'TARGET_EXISTS';
        err.reason = 'exists';
      } else {
        err.code = 'RENAME_FAILED';
      }
      throw err;
    }
    return undefined;
  }

  async chmod(p, mode) {
    await this._exec('chmod ' + (Number(mode) || 0).toString(8) + ' ' + shellQuoteSingle(p), 'chmod', p);
  }

  // Best-effort timestamp write (upload warning path); the content already landed.
  async utimes(p, atime, mtime) {
    const stamp = (value) => {
      const date = new Date(Number(value) * 1000);
      if (Number.isNaN(date.getTime())) return null;
      const pad = (n) => (n < 10 ? '0' : '') + n;
      return '' + date.getUTCFullYear() + pad(date.getUTCMonth() + 1) + pad(date.getUTCDate())
        + pad(date.getUTCHours()) + pad(date.getUTCMinutes()) + '.' + pad(date.getUTCSeconds());
    };
    const mt = stamp(mtime);
    if (mt === null) throw this._err('utimes', p, 'invalid mtime');
    const cmd = 'TZ=UTC touch -m -t ' + shellQuoteSingle(mt) + ' ' + shellQuoteSingle(p);
    await this._exec(cmd, 'utimes', p);
  }

  async mkdir(p) {
    await this._exec('mkdir -p ' + shellQuoteSingle(p), 'mkdir', p);
  }

  // rm -f: a missing target does not throw (slightly different from sftp.unlink; every call
  // site already catches or tolerates a missing file).
  async unlink(p) {
    await this._exec('rm -f ' + shellQuoteSingle(p), 'unlink', p);
  }

  async rmdir(p) {
    await this._exec('rmdir ' + shellQuoteSingle(p), 'rmdir', p);
  }

  // List directory: find -printf machine-readable (type/mode/links/owner/group/
  // size/mtime/name separated by '\t'); ordering matches upper-layer remote.js
  // (which sorts: directories first, then name).
  async listDir(p) {
    const cmd = 'find ' + shellQuoteSingle(p)
      + " -mindepth 1 -maxdepth 1 -printf '%y\t%M\t%n\t%u\t%g\t%s\t%T@\t%f\n' 2>/dev/null";
    const r = await this._exec(cmd, 'readdir', p);
    const entries = [];
    for (const line of r.stdout.split('\n')) {
      if (!line) continue;
      const cols = line.split('\t');
      if (cols.length < 8) continue; // missing columns (extreme names) -> drop the line (documented limitation)
      const [y, permissions, links, owner, group, sizeStr, mtimeStr, ...nameParts] = cols;
      const name = nameParts.join('\t');
      const type = y === 'd' ? 'dir' : y === 'f' ? 'file' : y === 'l' ? 'link' : 'other';
      const mtime = Number(mtimeStr);
      entries.push({
        name,
        type,
        size: Number(sizeStr),
        mtime: Number.isFinite(mtime) ? Math.trunc(mtime) : undefined,
        permissions,
        links,
        owner,
        group,
      });
    }
    return entries;
  }
}
