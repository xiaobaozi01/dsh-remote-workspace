// dsh-remote-workspace — turn SFTP/exec directory-entry metadata into the
// fields `ls -l` shows (type+permissions, links, owner, group, symlink target).
// Pure: no IO, no host calls. SFTP already returns `longname` (an ls -l line)
// and `attrs.mode/uid/gid`; ExecFs supplies the fields directly.

const TYPE_CHARS = new Map([
  [0o040000, 'd'],
  [0o120000, 'l'],
  [0o100000, '-'],
  [0o140000, 's'],
  [0o060000, 'b'],
  [0o020000, 'c'],
  [0o010000, 'p'],
]);

/**
 * POSIX permission string for an SFTP mode, e.g. 0o40755 → "drwxr-xr-x".
 * @param {unknown} mode numeric mode (type bits + permission bits)
 * @returns {string} ten characters, or '' when the mode is missing
 */
export function permissionsFromMode(mode) {
  if (typeof mode !== 'number' || !Number.isInteger(mode) || mode < 0) return '';
  const type = TYPE_CHARS.get(mode & 0o170000) || '?';
  const bits = mode & 0o7777;
  const owner = (bits >> 6) & 0o7;
  const group = (bits >> 3) & 0o7;
  const other = bits & 0o7;
  const rwx = (value) => [
    value & 0o4 ? 'r' : '-',
    value & 0o2 ? 'w' : '-',
    value & 0o1 ? 'x' : '-',
  ];
  const out = [type, ...rwx(owner), ...rwx(group), ...rwx(other)];
  // setuid / setgid / sticky replace the execute slot.
  if (bits & 0o4000) out[3] = out[3] === 'x' ? 's' : 'S';
  if (bits & 0o2000) out[6] = out[6] === 'x' ? 's' : 'S';
  if (bits & 0o1000) out[9] = out[9] === 'x' ? 't' : 'T';
  return out.join('');
}

/**
 * Parse the human-readable longname OpenSSH's sftp-server returns in a
 * readdir reply. Keeps the bits ls -l adds beyond size/mtime.
 * @param {unknown} longname e.g. "-rw-r--r-- 1 user group 265 Dec 3 23:18 README.md"
 * @returns {{permissions:string, links:string, owner:string, group:string, target:string}}
 */
export function parseLongname(longname) {
  const text = String(longname == null ? '' : longname).trim();
  const empty = { permissions: '', links: '', owner: '', group: '', target: '' };
  if (text === '') return empty;
  const match = /^([bcdlps?-][rwxStTs-]{9}[+@.]?)\s+(\d+)\s+(\S+)\s+(\S+)(?:\s+|$)/.exec(text);
  if (match === null) return empty;
  const arrow = text.indexOf(' -> ');
  return {
    permissions: match[1],
    links: match[2],
    owner: match[3],
    group: match[4],
    target: arrow >= 0 ? text.slice(arrow + 4) : '',
  };
}

/**
 * Choose the display metadata for one listed entry. Explicit fields (ExecFs)
 * win; SFTP longname is next; numeric uid/gid and mode are the fallbacks.
 * @param {object} entry one listDir entry
 * @returns {{permissions:string, links:string, owner:string, group:string, target:string}}
 */
export function lsMetaOf(entry) {
  const item = entry && typeof entry === 'object' ? entry : {};
  const parsed = parseLongname(item.longname);
  const asText = (value) => (value == null || value === '' ? '' : String(value));
  return {
    permissions: asText(item.permissions) || parsed.permissions || permissionsFromMode(item.mode),
    links: asText(item.links) || parsed.links,
    owner: asText(item.owner) || parsed.owner || asText(item.uid),
    group: asText(item.group) || parsed.group || asText(item.gid),
    target: asText(item.target) || parsed.target,
  };
}

/**
 * Owner name for the file list's owner column. `lsMetaOf` already falls back
 * from the longname owner to the numeric uid; this keeps the display rule in
 * one place: name/uid when known, em dash when missing.
 */
export function ownerNameOf(entry) {
  const item = entry && typeof entry === 'object' ? entry : {};
  const owner = item.owner != null && String(item.owner).trim() !== '' ? String(item.owner).trim() : '';
  if (owner !== '') return owner;
  const uid = item.uid != null && String(item.uid).trim() !== '' ? String(item.uid).trim() : '';
  return uid !== '' ? uid : '—';
}

/**
 * Parse the nine symbolic permission positions into mode bits, including
 * setuid/setgid/sticky. Returns null when the string is too short.
 */
export function modeFromPermissions(permissions) {
  const text = String(permissions == null ? '' : permissions);
  if (text.length < 10) return null;
  const values = [0o400, 0o200, 0o100, 0o040, 0o020, 0o010, 0o004, 0o002, 0o001];
  let mode = 0;
  for (let i = 0; i < 9; i += 1) {
    const ch = text[i + 1];
    if (ch === 'r' || ch === 'w' || ch === 'x') {
      mode |= values[i];
    } else if (ch === 's' || ch === 'S') {
      mode |= i < 3 ? 0o4000 : 0o2000;
      if (ch === 's') mode |= values[i];
    } else if (ch === 't' || ch === 'T') {
      mode |= 0o1000;
      if (ch === 't') mode |= values[i];
    }
  }
  return mode;
}

/**
 * Octal display mode for the file list: 400/755/777, or 4755 for special bits.
 * Prefers the numeric SFTP mode; ExecFs entries only carry symbolic permissions.
 */
export function octalModeOf(entry) {
  const item = entry && typeof entry === 'object' ? entry : {};
  let mode = null;
  if (item.mode != null && Number.isInteger(Number(item.mode))) {
    mode = Number(item.mode) & 0o7777;
  } else {
    const permissions = String(item.permissions || parseLongname(item.longname).permissions || '');
    mode = modeFromPermissions(permissions);
  }
  if (mode == null || !Number.isInteger(mode) || mode < 0) return '—';
  const bits = mode & 0o7777;
  const text = bits.toString(8);
  return bits & 0o7000 ? text.padStart(4, '0') : text.padStart(3, '0');
}
