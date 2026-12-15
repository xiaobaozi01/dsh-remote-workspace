// Source-level contracts for the phase-2 remote workbench.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

test('no bottom terminal registration remains', () => {
  assert.equal(source.includes('ctx.slots.inject("shell.bottom"'), false);
  assert.equal(source.includes('name: "shell.bottom"'), false);
});

test('file panel opens the native right Sidebar terminal', () => {
  assert.match(source, /sidebarRight\.openTab\('terminal'/);
  assert.match(source, /params: \{ terminalId: value\.terminalId \}/);
});

test('remote terminal entries reuse openRemoteTerminal and right Sidebar tabs', () => {
  assert.match(source, /openRemoteTerminal/);
  assert.match(source, /sidebarRight\.openTab\('terminal'/);
});

test('remote header publishes workspace, host, root and SSH/SFTP status', () => {
  assert.match(source, /conversation\.session\.header\.utilities/);
  assert.match(source, /remoteWorkbench\.badge/);
  assert.match(source, /remoteWorkbench\.sshConnected/);
  assert.match(source, /remoteWorkbench\.sftpConnected/);
  assert.match(source, /data-rw-remote-subrow/);
});

test('right panel keeps one remote-files view with inline transfers', () => {
  assert.equal(source.includes('remoteFiles.filesTab'), false);
  assert.equal(source.includes('remoteFiles.transfersTab'), false);
  assert.equal(source.includes('panelMode === "transfers"'), false);
  assert.match(source, /renderTransferPanel\(\)/);
  assert.match(source, /openTerminalHere\(\{ path: joinRemotePath\(value\.remotePath, currentDir\), isDir: true \}\)/);
});

test('subdirectory terminal cd happens at spawn time, not through a client write', () => {
  // The earlier client-side cd relied on a second web-terminal attachment and
  // never reached the real right Sidebar terminal. The Host bridge now hands
  // the target to the local ssh argv before mount.
  assert.equal(source.includes('cdSentRef'), false);
  assert.equal(source.includes('rwSendRightTerminalCd'), false);
  assert.equal(source.includes('rwRightTerminalCd'), false);
  assert.equal(source.includes('cdPath:'), false);
  assert.match(source, /openRemoteTerminal\(sessionId, current\.hostId, target\.path\)/);
});


test('right terminal focuses itself and forces the dark background', () => {
  assert.match(source, /rwFocusRightTerminal/);
  assert.match(source, /\[data-sidebar-terminal\] \.xterm-helper-textarea/);
  assert.match(source, /\[data-sidebar-terminal\] \.xterm-viewport/);
  assert.match(source, /background-color:#0f1115/);
});


test('native terminal tabs are marked keepMounted to avoid re-show reconnect flicker', () => {
  assert.match(source, /sidebarRightTabs/);
  assert.match(source, /registry\.get\('terminal'\)/);
  assert.match(source, /keepMounted/);
});

test('a periodic header probe keeps the last status instead of re-flashing checking', () => {
  // The 10s tick used to reset both chips to "checking" before the new answer
  // landed, so a healthy session flashed 「检测中」 every 10 seconds.
  assert.match(source, /var lastStatus = \{ sshStatus: "checking", sftpStatus: "checking" \};/);
  assert.match(source, /sshStatus: lastStatus\.sshStatus, sftpStatus: lastStatus\.sftpStatus/);
  assert.match(source, /lastStatus = \{ sshStatus: sshStatus, sftpStatus: sftpStatus \};/);
});

test('header shows SSH/SFTP status only once, in the subrow above the trace', () => {
  // The top line used to repeat two short "SSH"/"SFTP" pills next to the host
  // address; the subrow already carries the full state, so only that one stays.
  const renders = source.match(/className: "rw-remote-status " \+ statusClass\(view\.sshStatus\)/g) ?? [];
  assert.equal(renders.length, 1);
  assert.equal(source.includes('"SSH"),'), false);
  assert.equal(source.includes('"SFTP"),'), false);
  assert.match(source, /sshText\(\)/);
  assert.match(source, /sftpText\(\)/);
  assert.match(source, /data-rw-remote-subrow/);
});

test('remote sessions show the remote working folder in the Environment section', () => {
  assert.match(source, /conversation\.session\.panel\.environment\.row/);
  assert.match(source, /id: "ssh\.remote-project"/);
  assert.match(source, /data-rw-remote-environment-project/);
  assert.match(source, /:has\(\[data-rw-remote-environment-project\]\) \[data-session-panel-project\]\{display:none!important\}/);
  assert.match(source, /remoteEnvironment\.workingFolder/);
});
