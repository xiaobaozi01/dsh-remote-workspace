# SSH Remote Workspace

[中文](./README.zh.md) · [English](./README.md)

**Open a project directory on your server and work in it from DeepSeek Harness Desktop.** You and the agent can work in the same remote directory. Local sessions continue to use local files.

- **Manage SSH connections.** Add hosts or import them from `~/.ssh/config`, organize them in folders, and test connections.
- **Manage remote files.** In the right sidebar, search by name or content, edit text, preview files, change permissions, and upload or download files and folders.
- **Open a terminal in a remote directory.** Start at the workspace root or open a terminal from a folder's context menu. The agent's file operations, searches, shell commands, and background tasks also run on the remote host in these sessions.
- **Reference files in chat.** Type `@` to look up files in the current workspace, or use **Reference in chat** from a file or folder's context menu.

## Requirements

- **Local machine:** DSH Desktop `0.2.2-rc.5` or newer, below `0.4.0`. You can run DSH on macOS or Windows. Desktop supplies its own runtime.
- **Remote host:** Linux or macOS with an SSH server. SFTP is recommended for file management and transfers.

## Install from npm

If `dsh-ssh-toolkit` is enabled, disable it before enabling SSH Remote Workspace.

**In DSH Desktop**, open **Plugins → Add plugin**, enter `@xiaobaozi01/dsh-remote-workspace`, and install it. Select **Enable now** when installation finishes.

**From the command line**, open DSH Desktop once to initialize its profile, then quit it completely. Run this command with the CLI supplied by Desktop, then reopen DSH:

```sh
dsh plugin --profile desktop add @xiaobaozi01/dsh-remote-workspace
```

Check the installed version and enabled state in **Plugins**. **SSH Connections** appears in the sidebar when the plugin is active.

### Install from a local directory or archive

In **Plugins → Add plugin**, enter the absolute path to the local checkout. To install an archive, run `pnpm pack` from the repository root and choose the resulting `.tgz` in the plugin manager's local archive picker.

<details>
<summary>Installation failed with <code>ERR_PNPM_IGNORED_BUILDS</code></summary>

Edit the Desktop profile's `pnpm-workspace.yaml`. Its default location is `~/.dsh/profiles/desktop/pnpm-workspace.yaml` on macOS and `%USERPROFILE%\.dsh\profiles\desktop\pnpm-workspace.yaml` on Windows. If you set `DSH_HOME`, look under `profiles/desktop` there.

If the error lists `ssh2` or `cpu-features`, set the corresponding entries under `allowBuilds` to `false`. Add the section if it is missing. If an entry already includes a version, keep that key and change its value. For example, if the log lists both packages:

```yaml
allowBuilds:
  ssh2: false
  cpu-features: false
```

Leave the other entries in place and retry the installation. The plugin works without these optional native builds.

</details>

## Quick start

1. Open **SSH Connections**. Add or import a host and select **Test connection**. Verify the server's fingerprint before trusting it on the first connection.
2. Start a new session, choose the SSH host, and select a directory as the workspace. You can also edit the directory field directly: enter an absolute path or a `~/` path and press Enter. **Home** still returns to the home directory on the server.
3. Open **Workspace files** from the right sidebar's **+** menu, or choose **Terminal** in the session header. To share a log with the agent, type `@logs/app.log` and select the file.

If Better Sidebar is enabled, look for **Files** in the right sidebar. Its bottom workbench can also browse the remote workspace.

![Remote file tree alongside a Markdown preview in DSH](./docs/screenshots/01-remote-files-and-preview.png)

<details>
<summary>More screenshots</summary>

![Selecting a remote log file with @ in the chat composer](./docs/screenshots/02-remote-file-reference.png)

![Running pwd in a terminal opened in a remote subdirectory](./docs/screenshots/03-remote-directory-terminal.png)

</details>

## Compatibility and limits

- Preview text, Markdown, images, PDFs, and CSV/TSV tables. Word, Excel, and PowerPoint previews require DSH's Office conversion engine.
- Use **Browse archive** in the context menu to list supported archives when the required tools are available on the remote host. The ordinary preview pane offers downloads for unsupported formats.
- References in chat are limited to the current session's workspace. Absolute paths outside that workspace can be treated as local paths.
- Saved SSH passwords are stored unencrypted in the local DSH profile. Prefer SSH keys. If a server's host key changes, the connection is rejected.

See the [plugin details](./docs/DETAIL.en.md) for more usage notes and limitations.

## Development

Use Node.js 24.9 or newer to develop or test the plugin from a checkout.

```sh
pnpm install
pnpm test
pnpm selfcheck
pnpm pack
```

## License and credits

MIT. Based on [DeepSeek Harness SSH Toolkit v1.4.6](https://github.com/MaiwulanjiangMaiming/Deepseek-harness-SSH-toolkit). See the [license](./LICENSE), [credits](./CREDITS.md), and [upstream notes](./UPSTREAM.md).
