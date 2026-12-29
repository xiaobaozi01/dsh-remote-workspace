# SSH Remote Workspace

**Open DSH on your machine and work directly in a project directory on your server.**

Import a host from `~/.ssh/config` or add it in DSH, then choose a remote directory when you start a session. You and the agent can inspect files, edit code, search logs, and run commands in the same remote workspace. Your model configuration and conversation history stay on your machine.

- **Remote file management and previews.** Browse the directory tree, search by name or content, edit text, and preview Markdown, images, PDFs, and CSV tables in the right sidebar. Preview Word, Excel, and PowerPoint when DSH's Office engine is available. Drag in files or folders to upload them, then track, pause, or resume transfers.
- **An interactive terminal in the directory you need.** Open an SSH terminal at the workspace root from the session header, or open one in a subdirectory from the file tree. The agent's file operations, shell commands, and background jobs run on the remote host.
- **Remote references in chat.** Type `@` to search the current workspace or insert a file or folder reference from its context menu. Preview a server log, then reference `@logs/app.log` and ask the agent to investigate.
- **SSH connection management.** Organize hosts into folders, test connections, and verify host fingerprints in DSH. Switch back to a local session to return to local files. If Better Sidebar is enabled, its bottom workbench can also browse the remote workspace.
- **Session environment display.** The working-folder row in the session panel's Environment section shows the remote host and remote directory for remote workspaces instead of the local placeholder; local sessions keep DSH's native row.

## Getting started

1. Open **SSH connections** in the left sidebar. Add a host or import one from `~/.ssh/config`, then test the connection and confirm the host fingerprint.
2. Start a new session, choose the host, and select a remote directory as the workspace. You can also edit the directory field: enter an absolute path or a `~/` path and press Enter. Only a directory that opens successfully can be selected, and **Home** still returns to the home directory on the server.
3. Open **Workspace files** from the right sidebar's **+** menu. With Better Sidebar enabled, the entry uses its **Files** label.

## Requirements and limits

- DSH Desktop `>=0.2.2-rc.5 <0.4.0`, with Node.js 24.9 or newer in the Host runtime. The remote working-folder row in the session panel's Environment section requires DSH 0.3.x. The terminal prefers the local OpenSSH client. A connection with a jump host (`ProxyJump`) uses the built-in `ssh2` terminal instead, so every hop is authenticated from its stored connection settings (multiple hops and a jump host's own `ProxyCommand` included). When DSH's executable lookup (`subprocess.resolveExecutable('ssh')`) cannot find `ssh`, the plugin also falls back to a built-in `ssh2` interactive channel with a remote PTY, reusing the stored host/auth settings and attaching to the same native terminal panel. The `ssh2` terminal has no interactive host-key confirmation: an unknown key is rejected with its fingerprint, so trust the jump host and target host through **Test connection** first.
- Linux or macOS on the SSH host. SFTP is recommended. SSH keys are recommended because saved passwords are stored in the local profile in plaintext.
- Disable `dsh-ssh-toolkit` before enabling this plugin. They register the same Host service and storage domain.

Based on [Deepseek-harness-SSH-toolkit v1.4.6](https://github.com/MaiwulanjiangMaiming/Deepseek-harness-SSH-toolkit), with its MIT license and attribution retained.
