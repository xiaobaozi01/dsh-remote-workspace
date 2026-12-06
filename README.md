# SSH Remote Workspace

[中文](./README.zh.md) · [English](./README.md)

**Open DSH on your machine and work directly in a project directory on your server.**

Import a host from `~/.ssh/config` or add one in DSH, then choose a directory on that host when you start a session. You and the agent can inspect files, edit code, search logs, and run commands in the same remote workspace. Your model configuration and conversation history stay on your machine.

- **Work with remote files in the right sidebar.** Browse, search by name or content, edit text, and preview Markdown, images, PDFs, and CSV tables. Preview Word, Excel, and PowerPoint files when DSH's Office engine is available. Drag in files or folders to upload them and track, pause, or resume transfers.
- **Open a terminal in the directory you need.** Start an interactive SSH terminal at the workspace root or open one from a folder's context menu. The agent's file operations, searches, shell commands, and background jobs also run on the remote host.
- **Reference remote files in chat.** Type `@` to find files in the current workspace or insert a file or folder reference from its context menu. For example, preview a server log, then reference `@logs/app.log` and ask the agent to investigate.
- **Manage SSH connections in DSH.** Organize hosts into folders, test connections, and confirm the host fingerprint on first connection. Switch to a local session to return to local files. If Better Sidebar is enabled, its bottom workbench can also browse the remote workspace.

A derivative of [Deepseek-harness-SSH-toolkit](https://github.com/MaiwulanjiangMaiming/Deepseek-harness-SSH-toolkit)
v1.4.6 (MIT); the original license and attribution are retained. Changes against upstream
are listed in [UPSTREAM.md](./UPSTREAM.md).

## Requirements

| | |
|---|---|
| DSH | Desktop 0.2.2-rc.5 or newer (`<0.3.0`); Host runtime Node.js ≥ 24.9 |
| Remote | Linux or macOS, sshd with key or password authentication; SFTP recommended |
| Local | A system `ssh` client (used by the terminal) |

## Install

Check the version in **Settings → About**, then either:

- **Local directory**: **Settings → Plugins → Add plugin** and choose this repository.
- **`.tgz`**: run `pnpm pack`, then pick the tarball from the same entry.
- **CLI** (use the DSH-bundled CLI, not a possibly stale `dsh` on `PATH`):

  ```bash
  dsh plugin --profile desktop add /absolute/path/dsh-remote-workspace
  ```

Fully quit and restart DSH. The package name is `@xiaobaozi01/dsh-remote-workspace`.

If you already run a development build numbered `0.10.80`, explicitly select the `0.1.0` tarball. If DSH keeps the existing version, remove the installed bundle from the profile, add the tarball, and restart. Confirm that the plugin details show `0.1.0`.

Disable `dsh-ssh-toolkit` before enabling this bundle. Both register the same Host service and storage domain. SSH keys are recommended because saved host passwords are stored in the local profile in plaintext.

If the install log reports `ERR_PNPM_IGNORED_BUILDS` (`ssh2` / `cpu-features`), add to the
profile's `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  ssh2: false
  cpu-features: false
```

then retry. `ssh2` works without those optional native accelerators.

## Usage

1. Click the **SSH connections** icon in the left sidebar: add a host (address, port, user, private key) and test it.
   Hosts live in a folder tree: right-click blank space or a folder to create a folder/connection, and right-click a node to rename, move it to another folder, or delete it.
   Confirm the host fingerprint on first connect.
2. New session → pick the host → browse the remote directory → choose it as the workspace.
3. In that session `bash`, `read`, `write`, `edit`, `read_image`, `glob` and `grep` run remotely;
   the Files sidebar browses over SFTP and Terminal opens a remote shell.
4. `run_in_background` and `job_*` also run remotely.

You can also import existing hosts from `~/.ssh/config`, `config.d/*` and `Include`.

## Remote workbench (right Sidebar terminal)

Remote-workspace sessions open terminals in DSH's native right Sidebar; there is no bottom Dock:

- the header's Terminal button starts one at the workspace root;
- the file panel's toolbar button or a folder's context menu opens from that directory and reuses the `terminalId` returned by `openRemoteTerminal` (one SSH process per action);
- the terminal is a native user terminal and accepts input directly; opening from a subdirectory puts `cd -- '<dir>'` into the local `ssh` command at spawn time, not into a post-mount keystroke;
- the process is still a DSH PTY + local `ssh -tt`; xterm is supplied by DSH's right Sidebar terminal. If the machine running DSH has no `ssh` (checked through DSH's executable lookup), the plugin instead opens an interactive ssh2 connection with a remote PTY and attaches it to the same native right-Sidebar terminal.

## Remote files in the right sidebar

In a **remote workspace Session**, the right sidebar's **+ menu → file page** is TAKEN OVER by this plugin and becomes
the remote file manager — no better-sidebar or other third-party UI host is required: a lazy directory tree of the
current remote workspace. The menu row reuses the replaced page's own definition (title, description, icon, order), so
it is identical in every locale and indistinguishable from the page it replaces:

- without better-sidebar (or with it disabled) this takes over DSH's **Workspace files** page;
- with better-sidebar enabled (it also owns that page kind) its row is hidden for the duration and an identical
  **Files** row points at our remote page; switching to a local Session restores its own local Files page;
- with better-sidebar installed, its self-drawn **bottom workbench** (the Files card and + menu after expanding the
  bottom panel) and its native Files page body are bridged too: while the Session is a remote workspace those entries
  show this plugin's remote file manager instead of its local file tree;
- a separate "Remote files" entry is never added — the menu keeps exactly one file entry. The bridge is optional: it is
  inert without better-sidebar and adds no runtime dependency; local Sessions keep the original local Files page.

Rows are
compact by default (name, size, mtime); hovering shows a full `ls -l` card (permissions, owner, group, links,
size, mtime, path with copy), and a Details toggle switches to a two-line permissions/owner view that is
remembered. Symlinks show their target. A search row finds files by name across the whole remote workspace
(case-insensitive, up to 200 hits, VCS directories skipped); clicking the Name/Size/Modified headers sorts
the tree and clicking again reverses it, with the choice remembered. Drag files onto the tree or a folder
row to upload with streaming SFTP and progress/speed/pause/resume/cancel (tens of GB without buffering);
hover a file row for a download action, which streams through the File System Access API with progress and
pause/resume. Failures show an actionable reason (offline/permission/disk/timeout) and retry; the transfer
panel can clear finished records. Uploads require the page to stay open, and a failed download resumes from
the bytes already written. Right-click a file or folder for details, rename, full rwx/owner/group editing,
and compress/extract (tar.gz, tar, zip); extraction rejects ../, absolute, and other unsafe entries. A file's
context menu also offers **Reference in chat**, which appends its `@relative/path` as a native reference chip
to the Session composer while keeping the existing draft and chips; a folder becomes a folder chip spelled
`@docs/` (or `@"my docs/"` with whitespace). Reference is confined to the Session's own workspace. A literal backslash in a filename is preserved (remote POSIX does not treat it as a separator, so `alpha\beta.txt` never becomes `alpha/beta.txt`); names containing a double quote or a real newline cannot be spelled by the host `@` grammar — @ omits them and the right-click row is disabled with the reason. Cmd/Ctrl
and Shift multi-select, new folder/empty file, copy/cut/paste, duplicate, delete, drag-move, recursive folder
upload, folder download, SHA-256 checksums, and a hidden-files toggle are included. Images/PDFs preview
directly; text files edit and save with mtime/size conflict protection; tar/zip archives can be browsed; selected
items can be batch-renamed. Folders can be opened in a remote interactive terminal. Interactions follow file-manager
conventions: click selects, double-click opens, F2 renames inline, Space previews, Delete removes, Cmd/Ctrl+A
selects all, Cmd/Ctrl+F searches; a clickable breadcrumb, back/forward navigation, a `..` row for the parent, editable path
(Cmd/Ctrl+L), list/tree views, an icon command bar, a docked transfer queue, and a status bar are included. Clicking a file
previews it inside the panel: Markdown renders through DSH's own renderer, other text/code shows as a highlighted
code block, images/PDFs preview directly, and text files can be edited and saved — no third-party UI plugin involved.
File and folder rows use DSH's own `FileTypeIcon` artwork (the same color-coded type glyphs and folder drawing as
better-sidebar's file tree); older hosts without the component fall back to the plugin's line glyphs.

**Spreadsheets and Office documents preview inside the panel too**:
- `.csv/.tsv` are read as text and rendered as a bounded table (RFC4180 quoting, CRLF, BOM; row/column/cell caps with a
  truncation note), and the raw text stays editable/savable;
- `.xls/.xlsx/.doc/.docx/.ppt/.pptx` are converted to PDF by **DSH's own Office engine** (`officeKit.render`, authorized
  through `workspaceFiles` so it reads the real remote bytes) and shown with the panel's PDF viewer. Conversion shows
  progress and is cancellable; results are cached by size/mtime; missing fonts, an unavailable engine, timeouts and
  oversized files each get an actionable state with a "Retry conversion" action.
- A composition without the Office engine shows an "Office preview is unavailable" state (retryable) instead of opening a native preview tab.
Panel state (directory, preview, expansion) survives right-sidebar tab switches. Types that cannot be previewed in the browser (archives, audio/video, executables, ODF/Pages/Key) are not read at all: the panel shows a lock mark with an "unsupported preview" page and a Download action. Images/PDFs above 32 MiB and text beyond the preview limit get a neutral size message. Loading skeletons (PDF/image/table/document/slides/text) only appear when a load takes longer than about 0.3s, so fast previews never flash one. Local sessions show a hint.
When the remote server or the SSH runtime is unavailable, the tab shows an illustrated, retryable state with the
host/path context and collapsible technical details instead of a raw JS error. Loading uses skeletons and empty
folders a lightweight empty state.

A file mentioned in the conversation opens where the right side shows it:

- Text, code, Markdown/HTML, JSON/YAML and extensionless files, plus images and PDFs, open the
  right Sidebar's **Workspace files** page and land on that file, exactly as double-clicking it there would.
  Leftover editor/preview tabs for the same file are cleaned up.
- Spreadsheets (xlsx/xls/csv/tsv/fods) and Word/PowerPoint file links now open the panel too (Office → PDF,
  CSV/TSV → table), read through the `workspaceFiles`/`officeKit` bridges; no native preview tab is opened.
- Only when our page type failed to register (abnormal degradation) does the click fall back to the host registry;
  normal paths never show a native-preview entry point.

**The composer's `@` file completion also reads the remote workspace**: typing `@` in a remote Session lists its own
remote workspace root, `@src/` descends into a subdirectory, and `@mai` fuzzy-matches file names inside that
workspace; a picked `@relative/path` is resolved by the remote `read`/`edit` tools. Directory-scoped queries list the
directory live over SFTP; a bare query builds one bounded remote `find` index (directories and files scanned
separately, VCS/dependency directories pruned, cached for 30 s and invalidated on the agent's tool results). When the
remote is unreachable, completion is simply empty — no error banner. **Candidates are confined to the Session's own
workspace**: absolute paths, `..`/`.` traversal and symlinks never become candidates; Local Sessions keep DSH's stock
local listing and never see remote files.

## Known limitations

- The Files header still shows the local placeholder path; actual I/O uses the remote path.
- An absolute path outside the remote workspace root (for example remote `/tmp/x`) cannot be told apart from a local path, so it is still handled locally and does not open the remote file. "Open in Finder/default app" also still uses the local path.
- The terminal prefers the local `ssh -tt`; jump-host auth follows your system ssh config / agent. Password connections use OpenSSH `SSH_ASKPASS`: the password lives in a 0600 file inside a 0700 temporary directory, is removed when the terminal exits, and never appears in argv or logs; POSIX (macOS/Linux) only for now. When no local `ssh` can be found, the plugin falls back to a built-in `ssh2` interactive channel: it reuses the stored host/auth settings, `ProxyJump`/`ProxyCommand` and known_hosts, and supports typing, `Ctrl+C`, resizing and cleanup; authentication, host-key and network failures are shown with their concrete reason (including the fingerprint). The ssh2 fallback has no interactive host-key prompt — an unknown key is rejected with its fingerprint.
- Windows is not supported as a remote host.
- A host password (if you use one) is stored unencrypted in profile storage; prefer keys.
- Writes are atomic but there is no cross-editor conflict detection.
- **Cannot be enabled together with `dsh-ssh-toolkit`** (same Host service and storage domain).
- Update check is disabled; the settings footer only shows the installed version.

## Development

```bash
pnpm install
pnpm test          # or ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --test test/*.test.js
pnpm selfcheck     # client bundle ↔ Typert descriptor check
pnpm pack          # installable tarball
```

## License

MIT, see [LICENSE](./LICENSE). Original work Copyright (c) 2026 dsh-ssh; continuation
Copyright (c) 2026 Maiwulanjiang Maiming; this fork's changes are listed in
[UPSTREAM.md](./UPSTREAM.md).
