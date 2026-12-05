// dsh-remote-workspace — client-side remote permission UI/model tests.
// Loads the real client bundle (same seam as client-apply.test.js) and exercises
// the inlined mirrors the browser actually runs; the remaining assertions pin the
// panel wiring that cannot be reached without a DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const element = (type, props, ...children) => ({ type, props, children });
const reactStub = {
  createElement: element,
  useState: () => [{}, () => {}],
  useEffect: () => {},
  useRef: () => ({ current: null }),
  Component: class { constructor(props) { this.props = props; this.state = {}; } },
  Fragment: 'Fragment',
};
const primitivesStub = new Proxy({}, {
  get: (_target, key) => (typeof key === 'string' ? (props) => element(key, props) : undefined),
});
const requireStub = (id) => {
  if (id === 'react') return reactStub;
  if (id === 'zod') return { z: { any: () => ({}) } };
  if (id === '@deepseek-ai/dsh-client-ui-primitives') return primitivesStub;
  throw new Error('unexpected require: ' + id);
};
const local = new Map();
globalThis.window = {
  setTimeout, clearTimeout, setInterval, clearInterval,
  localStorage: {
    getItem: (key) => (local.has(key) ? local.get(key) : null),
    setItem: (key, value) => { local.set(key, String(value)); },
    removeItem: (key) => { local.delete(key); },
  },
  open() {},
  addEventListener() {},
  removeEventListener() {},
};
let loaded = null;
window.__ModuleLoader__ = { load: (options) => { loaded = options; } };
(0, eval)(code);
const mod = loaded.factory(requireStub);
const internals = mod.__internals;
assert.ok(internals, 'client exposes the __internals test seam');

function translate(key, params) {
  const table = {
    'remoteFiles.accountLabel': '账号',
    'remoteFiles.unknownHost': '远程服务器',
    'remoteFiles.permissionRequestTemplate': '请为{host}上的 SSH 账号 {account} 授予 {path} 的{operation}权限。服务器返回 {code}{status}。',
    'remoteFiles.permissionOperationRead': '读取',
    'remoteFiles.permissionOperationList': '列出目录',
    'remoteFiles.permissionOperationUpload': '上传',
    'remoteFiles.permissionOperationWrite': '写入',
    'remoteFiles.pathLabel': '路径',
    'remoteFiles.reasonLabel': '原因',
    'remoteFiles.copyPermissionRequest': '复制权限申请',
    'remoteFiles.retryBypassCache': '重新尝试',
    'remoteFiles.details': '技术详情',
    'remoteFiles.permissionTitle': '当前账号无法读取此文件',
    'remoteFiles.permissionDesc': '可联系管理员为 {account} 申请{operation}权限。',
  };
  let text = table[key] ?? key;
  if (params) {
    for (const name of Object.keys(params)) text = text.split('{' + name + '}').join(String(params[name]));
  }
  return text;
}

test('client classifier separates permission, generic SFTP Failure, connection and local write', () => {
  assert.equal(internals.rfRemoteFailureKind(Object.assign(new Error('/a: Permission denied'), { sftpStatus: 3 })), 'permission');
  assert.equal(internals.rfRemoteFailureKind(Object.assign(new Error('/a: Failure'), { sftpStatus: 4 })), 'sftp-failure');
  assert.equal(internals.rfRemoteFailureKind(new Error('Not connected')), 'connection');
  assert.equal(internals.rfRemoteFailureKind(Object.assign(new Error('aborted'), { name: 'NotAllowedError' })), 'local-write');
  assert.equal(internals.rfRemoteFailureKind(new Error('Permission denied (publickey)')), 'connection');
});

test('client descriptor shows account/path/reason and builds the permission request', () => {
  const entry = { permissions: 'drwxr-xr-x', mode: 0o040755, owner: 'root', group: 'wheel' };
  const descriptor = internals.rfStructuredError(
    Object.assign(new Error('/opt/app/config.yml: Permission denied'), { sftpStatus: 3, stage: 'sftp-open-file' }),
    { operation: 'read', hostName: '应用服务器', account: 'account_a', path: '/opt/app/config.yml', entry, sessionId: 's1' },
    translate,
  );
  assert.equal(descriptor.kind, 'permission');
  assert.equal(descriptor.code, 'SSH_FX_PERMISSION_DENIED');
  assert.equal(descriptor.status, 3);
  assert.equal(descriptor.details.owner, 'root');
  assert.match(descriptor.permissionRequest, /应用服务器/);
  assert.match(descriptor.permissionRequest, /account_a/);
  assert.match(descriptor.permissionRequest, /\/opt\/app\/config\.yml/);
  assert.match(descriptor.permissionRequest, /读取/);
  assert.match(descriptor.permissionRequest, /SSH_FX_PERMISSION_DENIED \(3\)/);
});

test('client cache is per request identity, expires, and a manual retry can bypass it', () => {
  let now = 1000;
  internals.setCacheClock(() => now);
  const request = { sessionId: 's1', account: 'account_a', channel: 'sftp', path: '/opt/app', operation: 'list' };
  const descriptor = internals.rfStructuredError(new Error('Permission denied'), { ...request, stage: 'sftp-readdir' }, translate);
  internals.rfRememberError(request, descriptor);
  assert.equal(internals.rfCachedError(request).kind, 'permission');
  assert.equal(internals.rfCachedError({ ...request, account: 'account_b' }), null);
  assert.equal(internals.rfCachedError({ ...request, channel: 'exec' }), null);
  assert.equal(internals.rfCachedError({ ...request, operation: 'read' }), null);
  now += internals.cacheTtl;
  assert.equal(internals.rfCachedError(request), null);
  now = 1000;
  internals.rfRememberError(request, descriptor);
  internals.rfInvalidateErrors({ path: '/opt/app' });
  assert.equal(internals.rfCachedError(request), null);
  internals.rfRememberError(request, descriptor);
  internals.rfNoteRemoteSuccess(request);
  assert.equal(internals.rfCachedError(request), null);
  internals.setCacheClock(null);
});

test('client batch retry skips successful items and merges only retried failures', () => {
  const items = [
    { source: '/a/ok', target: '/b/ok', ok: true, stage: 'done' },
    { source: '/a/fail', target: '/b/fail', ok: false, stage: 'read-source', retryable: true },
    { source: '/a/no', target: '/b/no', ok: false, stage: 'create-target', retryable: false },
  ];
  assert.deepEqual(internals.rfSummarizeCopy(items), { total: 3, done: 1, failed: 2, warnings: 0 });
  const retry = internals.rfRetryableCopyItems(items);
  assert.deepEqual(retry.map((item) => item.source), ['/a/fail']);
  const merged = internals.rfMergeCopyItems(items, [{ source: '/a/fail', target: '/b/fail', ok: true, stage: 'done' }]);
  assert.equal(merged.filter((item) => item.ok).length, 2);
  assert.equal(merged.find((item) => item.source === '/a/ok').ok, true);
  assert.equal(internals.rfCopyItemStage(items[1]), 'read');
});

// ── panel wiring (source assertions; the component needs a DOM to render) ────
test('preview keeps the list item, shows account/path/reason and folds tech details', () => {
  assert.match(code, /function RemoteAccessView\(props\)/);
  assert.match(code, /label: t\('remoteFiles\.accountLabel'\)/);
  assert.match(code, /label: t\('remoteFiles\.pathLabel'\)/);
  assert.match(code, /label: t\('remoteFiles\.reasonLabel'\)/);
  assert.match(code, /t\('remoteFiles\.copyPermissionRequest'\)/);
  assert.match(code, /t\('remoteFiles\.retryBypassCache'\)/);
  assert.match(code, /t\('remoteFiles\.details'\)/);
  // A denied preview only replaces the preview body; selection/tree are untouched.
  assert.match(code, /preview\.status === 'error'/);
  assert.match(code, /function previewFailureNode\(preview, options\)/);
  assert.match(code, /previewFailureNode\(preview, \{ quickLook: true \}\)/);
  assert.match(code, /(?:setPreview|settlePreview)\(\{[\s\S]{0,240}status: 'error'/);
  // The denied row remains in the list with a "read restricted" badge.
  assert.match(code, /function noteAccessDenied\(rel, descriptor\)/);
  assert.match(code, /clearAccessNote\(rel\)/);
  assert.match(code, /t\('remoteFiles\.readRestricted'\)/);
  assert.match(code, /rw-access-badge/);
});

test('manual retries bypass the cache and chmod refreshes cached denials', () => {
  assert.match(code, /rfCachedError\(request\)/);
  assert.match(code, /loadDir\(genRef\.current, rel, undefined, \{ force: true \}\)/);
  assert.match(code, /openFile\(preview\.rel, preview\.name, preview\.quickLook, preview\.line, true\)/);
  assert.match(code, /rfInvalidateErrors\(\{ path: dialog\.path \}\)/);
});

test('overwrite failure offers Save as and keeps the original note', () => {
  assert.match(code, /function savePreviewDraftAsLocal\(preview\)/);
  assert.match(code, /t\('remoteFiles\.saveAs'\)/);
  assert.match(code, /t\('remoteFiles\.saveAsHint'\)/);
});

test('no-browse state keeps an upload entry and exclusive delivery, then becomes a delivery folder', () => {
  assert.match(code, /function renderNoBrowse\(rel, node\)/);
  assert.match(code, /t\('remoteFiles\.noBrowseTitle'\)/);
  assert.match(code, /t\('remoteFiles\.uploadHere'\)/);
  assert.match(code, /t\('remoteFiles\.deliveryConfirm'\)/);
  assert.match(code, /startUploads\(files, pending\.rel, \{ exclusive: true, delivery: true, name: deliveryName\.trim\(\) \}\)/);
  // Header/toolbar/drop uploads enter the delivery path when the dir cannot list.
  assert.match(code, /function directoryAccessDenied\(targetRel\)/);
  assert.match(code, /function pickUploadTarget\(targetRel\)/);
  assert.match(code, /startUploads\(dataTransfer\.files, targetRel, directoryAccessDenied\(targetRel\) \? \{ exclusive: true, delivery: true \} : undefined\)/);
  assert.match(code, /item\.exclusive \? '&exclusive=1' : ''/);
  assert.match(code, /markDeliveryDir\(item\.hostId, item\.dir, 'upload'\)/);
  assert.match(code, /rw-delivery-badge/);
});

test('batch copy report shows stages/warnings and retries only failures after verifying unconfirmed writes', () => {
  assert.match(code, /function retryCopyReport\(destOverride\)/);
  assert.match(code, /rfRetryableCopyItems\(dialog\.items\)/);
  assert.match(code, /rfMergeCopyItems/);
  assert.match(code, /item\.verifyFirst && item\.target/);
  assert.match(code, /ssh\.statRemote\(dialog\.hostId, item\.target\)/);
  assert.match(code, /t\('remoteFiles\.copyStageRead'\)/);
  assert.match(code, /t\('remoteFiles\.copyStageCreate'\)/);
  assert.match(code, /t\('remoteFiles\.attributeWarning'\)/);
  assert.match(code, /rw-copy-report-row/);
});

test('transfer retry verifies the published body before re-sending; attribute warnings are separate', () => {
  assert.match(code, /async function verifyUploadResult\(item\)/);
  assert.match(code, /if \(result\.final\) return;/);
  assert.match(code, /warnings: warnings/);
  assert.match(code, /t\('remoteFiles\.attributeWarning'\)/);
  assert.match(code, /rw-transfer-warning/);
});

test('permission pane renders account, path, reason, request copy, retry and folded details', () => {
  const view = internals.RemoteAccessView({
    t: translate,
    variant: 'permission',
    alert: true,
    title: translate('remoteFiles.permissionTitle'),
    description: translate('remoteFiles.permissionDesc', { account: 'account_a', operation: translate('remoteFiles.permissionOperationRead') }),
    rows: [
      { label: translate('remoteFiles.accountLabel'), value: 'account_a', mono: true },
      { label: translate('remoteFiles.pathLabel'), value: '/opt/app/config.yml', mono: true },
      { label: translate('remoteFiles.reasonLabel'), value: 'SSH_FX_PERMISSION_DENIED (3)', mono: true },
    ],
    requestText: '请为应用服务器上的 SSH 账号 account_a 授予 /opt/app/config.yml 的读取权限。服务器返回 SSH_FX_PERMISSION_DENIED (3)。',
    detail: 'SFTP OPEN · SSH_FX_PERMISSION_DENIED (3)',
    actions: [{ label: translate('remoteFiles.retryBypassCache'), variant: 'primary' }],
  });
  const texts = [];
  (function walk(node) {
    if (node == null) return;
    if (typeof node === 'string' || typeof node === 'number') { texts.push(String(node)); return; }
    if (Array.isArray(node)) { node.forEach(walk); return; }
    if (node.type === 'Fragment') { (node.children || []).forEach(walk); return; }
    if (node.props && node.props.className === 'rw-access-details') texts.push('DETAILS');
    const children = node.props && node.props.children !== undefined ? node.props.children : node.children;
    if (Array.isArray(children)) children.forEach(walk); else walk(children);
  })(view);
  const all = texts.join(' | ');
  assert.match(all, /账号/);
  assert.match(all, /account_a/);
  assert.match(all, /路径/);
  assert.match(all, /\/opt\/app\/config\.yml/);
  assert.match(all, /原因/);
  assert.match(all, /SSH_FX_PERMISSION_DENIED \(3\)/);
  assert.match(all, /复制权限申请/);
  assert.match(all, /重新尝试/);
  assert.match(all, /技术详情/);
  assert.match(all, /SFTP OPEN/);
});

test('client access state mirrors directory state machine and evidence keys', () => {
  const ctx = (operation, path, extra = {}) => ({ sessionId: 's1', account: 'paas', channel: 'sftp', operation, path, ...extra });
  let state = {};
  state = internals.rfRecordAccess(state, ctx('list', '/home/paas/perm-lab'), 'success');
  state = internals.rfRecordAccess(state, ctx('write', '/home/paas/perm-lab'), 'denied', 'SSH_FX_PERMISSION_DENIED');
  assert.equal(internals.rfAccessStatus(state, ctx('list', '/home/paas/perm-lab')).status, 'success');
  assert.equal(internals.rfAccessStatus(state, ctx('write', '/home/paas/perm-lab')).status, 'denied');
  assert.equal(internals.rfDirectoryState({
    list: internals.rfAccessStatus(state, ctx('list', '/home/paas/perm-lab')).status,
    write: internals.rfAccessStatus(state, ctx('write', '/home/paas/perm-lab')).status,
  }), 'read-only');
  assert.equal(internals.rfDirectoryState({ list: 'denied' }), 'no-browse');
  assert.equal(internals.rfDirectoryState({ list: 'denied', write: 'success' }), 'no-browse');
  assert.equal(internals.rfDirectoryState({ list: 'denied', write: 'success', deliveryConfirmed: true }), 'delivery');
  assert.equal(internals.rfDirectoryState({ list: 'denied', write: 'denied' }), 'restricted');
  assert.equal(internals.rfDirectoryState({ list: 'denied', deliveryConfirmed: true }), 'delivery');
  assert.equal(internals.rfDirectoryState({ list: 'unsupported' }), 'unsupported');
  assert.equal(internals.rfDirectoryState({}), 'unconfirmed');
  assert.equal(internals.rfRemoteFailureKind(new Error('EROFS: read-only file system')), 'read-only');
  assert.equal(internals.rfAccessOutcome({ kind: 'read-only' }), 'denied');
  assert.equal(internals.rfAccessOutcome({ kind: 'permission' }), 'denied');
  assert.equal(internals.rfAccessOutcome({ kind: 'sftp-failure' }), 'other');
});

test('permission state is operation evidence, never derived from rwx', () => {
  assert.match(code, /function directoryStateFor\(absolutePath, value\)/);
  assert.doesNotMatch(code, /function directoryStateFor[\s\S]{0,400}(permissions|remoteModeOfEntry|owner|group)/);
  assert.doesNotMatch(code, /function accessFor[\s\S]{0,300}(permissions|mode)/);
});

test('folder states, read-only evidence and restricted/no-browse distinction are wired', () => {
  assert.match(code, /function directoryStateFor\(absolutePath, value\)/);
  assert.match(code, /t\('remoteFiles\.folderReadOnly'\)/);
  assert.match(code, /t\('remoteFiles\.folderRestricted'\)/);
  assert.match(code, /t\('remoteFiles\.accessRestrictedTitle'\)/);
  assert.match(code, /t\('remoteFiles\.writeEvidence'\)/);
  assert.match(code, /noteWriteAccess\(item\.dir, descriptor\)/);
  assert.match(code, /noteWriteAccess\(parentPath, null\)/);
  // Details show operation evidence next to (not instead of) rwx.
  assert.match(code, /t\('remoteFiles\.listEvidence'\)/);
  assert.match(code, /t\('remoteFiles\.writeEvidence'\)/);
  assert.match(code, /t\('remoteFiles\.readEvidence'\)/);
});

test('copy report exposes target-side retry and details', () => {
  assert.match(code, /t\('remoteFiles\.changeTarget'\)/);
  assert.match(code, /t\('remoteFiles\.applyTarget'\)/);
  assert.match(code, /t\('remoteFiles\.viewDetails'\)/);
  assert.match(code, /function copyHasTargetFailure\(items\)/);
  assert.match(code, /item\.side !== 'source'/);
  assert.match(code, /retryCopyReport\(dialog\.destDraft\)/);
});

test('transfer queue keeps stages, copies the failed list and marks unconfirmed results', () => {
  assert.match(code, /function transferStageLabel\(stage\)/);
  assert.match(code, /function copyTransferFailures\(\)/);
  assert.match(code, /t\('remoteFiles\.transferFailedList'\)/);
  assert.match(code, /item\.unconfirmed \? t\('remoteFiles\.verifyAndRetry'\)/);
  assert.match(code, /t\('remoteFiles\.resultUnconfirmed'\)/);
  assert.match(code, /attributeWarningSummary\(itemWarnings\)/);
  assert.match(code, /t\('remoteFiles\.batchPartial', \{ done: done, failed: failed \}\)/);
});

test('generic SFTP Failure is not treated as a permission denial', () => {
  const descriptor = internals.rfStructuredError(
    Object.assign(new Error('/data/x: Failure'), { sftpStatus: 4 }),
    { operation: 'read', path: '/data/x', sessionId: 's1', account: 'paas' },
    translate,
  );
  assert.equal(descriptor.kind, 'sftp-failure');
  assert.equal(descriptor.permissionRequest, undefined);
  assert.equal(internals.rfAccessOutcome(descriptor), 'other');
  assert.match(code, /t\('remoteFiles\.sftpFailureTitle'\)/);
  assert.match(code, /t\('remoteFiles\.sftpFailureDesc'\)/);
});

test('preview distinguishes not-found, unsupported channel, read-only and local write', () => {
  assert.match(code, /t\('remoteFiles\.fileNotFoundTitle'\)/);
  assert.match(code, /t\('remoteFiles\.channelUnsupportedTitle'\)/);
  assert.match(code, /t\('remoteFiles\.channelUnsupportedDesc'\)/);
  assert.match(code, /t\('remoteFiles\.readOnlyFsTitle'\)/);
  assert.match(code, /t\('remoteFiles\.transferLocalWriteTitle'\)/);
  assert.match(code, /'local-write': \['LocalWriteTitle', 'LocalWriteHint'\]/);
  assert.match(code, /'read-only': \['ReadOnlyTitle', 'ReadOnlyHint'\]/);
});

test('read failure only adds evidence; delete/rename/move/chmod entries stay independent', () => {
  // Recording access never mutates the tree, selection, context menu or row actions.
  assert.doesNotMatch(code, /noteAccessDenied[\s\S]{0,240}setSelected/);
  assert.doesNotMatch(code, /noteAccessDenied[\s\S]{0,240}setTree/);
  assert.match(code, /noteAccessDenied: function|function noteAccessDenied/);
  assert.match(code, /onContextMenu: function \(event\) \{ openRemoteContextMenu/);
  assert.match(code, /onDoubleClick: function \(\) \{/);
  // The file row still exposes the batch/delete/rename context menu.
  assert.match(code, /make\('delete',[^\n]*sc\('⌫'\), true\)/);
  assert.match(code, /make\('rename',/);
});

test('no-browse excludes connection failures and stays distinct from empty directories', () => {
  assert.match(code, /var rootOutcome = rootNode && rootNode\.structured \? rfAccessOutcome\(rootNode\.structured\) : 'other'/);
  assert.match(code, /rootOutcome === 'denied' \|\| rootOutcome === 'unsupported'/);
  assert.doesNotMatch(code, /rootOutcome === 'denied' \|\| rootOutcome === 'unsupported'[^;]*sftp-failure/);
  assert.match(code, /React\.createElement\(RemoteInlineEmpty/);
  assert.match(code, /t\('remoteFiles\.noBrowseTitle'\)/);
});

test('delivery is only marked after a real upload or an explicit confirmation', () => {
  const marks = code.match(/markDeliveryDir\(/g) || [];
  assert.equal(marks.length, 5); // definition + upload success (2 paths) + root confirm + child confirm
  assert.match(code, /if \(item\.delivery\) markDeliveryDir\(item\.hostId, item\.dir, 'upload'\)/);
  assert.match(code, /markDeliveryDir\(value\.hostId, abs, 'confirmed'\)/);
});

test('upload success with attribute warnings reads as uploaded plus the specific warning', () => {
  assert.match(code, /var doneBase = item\.direction === 'upload' \? t\('remoteFiles\.transferUploaded'\) : t\('remoteFiles\.transferDownloaded'\)/);
  assert.match(code, /doneBase \+ ' · ' \+ attributeWarningSummary\(itemWarnings\)/);
  assert.match(code, /t\('remoteFiles\.mtimeNotPreserved'\)/);
  assert.match(code, /t\('remoteFiles\.permNotPreserved'\)/);
});

test('a dropped write shows an unconfirmed save and verifies before overwriting', () => {
  assert.match(code, /async function verifyAndSaveEditingPreview\(preview\)/);
  assert.match(code, /t\('remoteFiles\.saveUnconfirmedHint'\)/);
  assert.match(code, /editUnconfirmed: descriptor\.kind === 'connection' \|\| descriptor\.kind === 'timeout'/);
  assert.match(code, /if \(preview\.editUnconfirmed\) verifyAndSaveEditingPreview\(preview\)/);
  assert.match(code, /t\('remoteFiles\.writeUnknownDifferent'\)/);
  assert.match(code, /preview\.editErrorLabel \|\| t\('remoteFiles\.editSaveFailed'\)/);
  assert.match(code, /descriptor\.phase === 'rename' \? t\('remoteFiles\.copyStageReplace'\)/);
});

test('capability probe rewrites evidence to the actual SFTP/exec channel', () => {
  const ctx = { sessionId: 's1', account: 'paas', channel: 'sftp', operation: 'read', path: '/home/paas/x' };
  let state = internals.rfRecordAccess({}, ctx, 'denied', 'SSH_FX_PERMISSION_DENIED');
  state = internals.rfRechannelAccess(state, 'sftp', 'exec');
  assert.equal(internals.rfAccessStatus(state, { ...ctx, channel: 'sftp' }).status, 'unconfirmed');
  assert.equal(internals.rfAccessStatus(state, { ...ctx, channel: 'exec' }).status, 'denied');
});

test('child directory expansion errors offer reload and delivery upload from the node', () => {
  assert.match(code, /retryLabel: t\('remoteFiles\.reload'\)/);
  assert.match(code, /label: t\('remoteFiles\.uploadHere'\)/);
  assert.match(code, /deliveryPendingRef\.current = \{ rel: rel \}/);
  assert.match(code, /t\('remoteFiles\.writeEvidence'\) \+ ': ' \+ accessEvidenceLabel\(writeEvidence\.status\)/);
  // A single list failure must not claim read-only: read-only needs write denied.
  assert.match(code, /dirStateForNode === 'restricted'/);
  assert.match(code, /dirStateForNode === 'no-browse'/);
});

test('transfer and copy surfaces share host/account/channel context and channel details', () => {
  assert.match(code, /value\.hostName \|\| value\.hostId, value\.account \|\| value\.hostUser \|\| '', remoteChannelLabel\(\), t\('remoteFiles\.connected'\)/);
  assert.match(code, /t\('remoteFiles\.fileAccessLabel'\), item\.channel === 'exec'/);
  assert.match(code, /channel: remoteChannel\(\), account: value\.account/);
  assert.match(code, /channel: remoteChannel\(\), account: host\.account/);
});

test('a confirmed delivery child switches from inline no-browse to the full delivery panel', () => {
  const ctx = (operation, path) => ({ sessionId: 's1', account: 'paas', channel: 'sftp', operation, path });
  let state = {};
  state = internals.rfRecordAccess(state, ctx('list', '/home/paas/lab-parent/deliver-child'), 'denied', 'SSH_FX_PERMISSION_DENIED');
  let list = internals.rfAccessStatus(state, ctx('list', '/home/paas/lab-parent/deliver-child')).status;
  let write = internals.rfAccessStatus(state, ctx('write', '/home/paas/lab-parent/deliver-child')).status;
  let dirState = internals.rfDirectoryState({ list, write, deliveryConfirmed: false });
  assert.equal(dirState, 'no-browse');
  assert.equal(internals.rfChildDirectoryMode(dirState), 'inline');
  // An administrator-confirmed configuration alone is enough for the full panel.
  assert.equal(internals.rfDirectoryState({ list, write, deliveryConfirmed: true }), 'delivery');
  assert.equal(internals.rfChildDirectoryMode(internals.rfDirectoryState({ list, write, deliveryConfirmed: true })), 'delivery-panel');

  // After a real delivery upload (write success) or admin confirmation the same
  // child must render the complete delivery panel.
  state = internals.rfRecordAccess(state, ctx('write', '/home/paas/lab-parent/deliver-child'), 'success');
  write = internals.rfAccessStatus(state, ctx('write', '/home/paas/lab-parent/deliver-child')).status;
  dirState = internals.rfDirectoryState({ list, write, deliveryConfirmed: true });
  assert.equal(dirState, 'delivery');
  assert.equal(internals.rfChildDirectoryMode(dirState), 'delivery-panel');

  assert.match(code, /className: 'rw-tree-delivery'/);
  assert.match(code, /renderNoBrowse\(rel, node\)/);
  assert.match(code, /label: t\('remoteFiles\.deliveryConfirm'\)/);
  // The same shared input keeps path/name/exclusive delivery semantics.
  assert.match(code, /startUploads\(files, pending\.rel, \{ exclusive: true, delivery: true, name: deliveryName\.trim\(\) \}\)/);
});

test('owner column shows owner, uid fallback, then em dash', () => {
  assert.equal(internals.remoteOwnerName({ owner: 'paas', uid: 1000 }), 'paas');
  assert.equal(internals.remoteOwnerName({ owner: '', uid: 1000 }), '1000');
  assert.equal(internals.remoteOwnerName({}), '—');
});

test('remoteOctalMode shows 400/777/4755 and em dash', () => {
  assert.equal(internals.remoteOctalMode({ mode: 0o100400 }), '400');
  assert.equal(internals.remoteOctalMode({ mode: 0o100777 }), '777');
  assert.equal(internals.remoteOctalMode({ mode: 0o104755 }), '4755');
  assert.equal(internals.remoteOctalMode({ mode: 0 }), '000');
  assert.equal(internals.remoteOctalMode({ permissions: 'drwxr-xr-x' }), '755');
  assert.equal(internals.remoteOctalMode({}), '—');
});

test('list denial formal labels exclude generic SFTP Failure and connection errors', () => {
  assert.match(code, /var rootOutcome = rootNode && rootNode\.structured \? rfAccessOutcome\(rootNode\.structured\) : 'other'/);
  assert.match(code, /rootOutcome === 'denied' \|\| rootOutcome === 'unsupported'/);
  assert.match(code, /var listOutcome = structuredForNode \? rfAccessOutcome\(structuredForNode\) : 'other'/);
  assert.match(code, /if \(listOutcome === 'denied' \|\| listOutcome === 'unsupported'\)/);
  assert.match(code, /nodeMessage = structuredForNode\.kind === 'sftp-failure'/);
  assert.match(code, /outcome === 'denied' && state !== 'restricted' && state !== 'unsupported'/);
  assert.doesNotMatch(code, /maybeReadOnly|rw-access-badge hint/);
});

test('confirmed labels do not use rwx metadata and no hint remains', () => {
  assert.doesNotMatch(code, /maybeReadOnly|remoteReadOnlyHint|rfReadOnlyHintVisible|rw-access-badge hint|可能只读/);
  assert.match(code, /className: 'rw-access-badge warn'/);
  assert.match(code, /className: 'rw-delivery-badge'/);
  assert.match(code, /t\('remoteFiles\.folderReadOnly'\)/);
  assert.match(code, /t\('remoteFiles\.folderRestricted'\)/);
  assert.match(code, /t\('remoteFiles\.folderNoBrowse'\)/);
  assert.match(code, /t\('remoteFiles\.folderChannelUnsupported'\)/);
});


test('expanding a directory no longer auto-probes or auto-labels children', () => {
  assert.doesNotMatch(code, /scheduleChildProbes|probeChildDirectory|rfChildDirsToProbe|rfRunLimited|resetChildProbes|probedRef|probeQueueRef|probeEpochRef/);
  // List success only updates the actual layer; it must not fan out to children.
  assert.match(code, /noteListAccess\(request\.path, null\);\s*updateTree\(gen, rel, \{ status: 'ready'/);
  assert.doesNotMatch(code, /noteListAccess\(request\.path, null\);[\s\S]{0,120}listRemoteDir/);
  // Expanding a cached layer only reuses it or loads that node on demand.
  assert.match(code, /if \(!tree\[rel\] \|\| tree\[rel\]\.status === 'error'\) loadDir\(genRef\.current, rel\)/);
  assert.match(code, /function rfChildDirectoryMode\(dirState\)/);
});

test('operation failure copy is operation-specific and never says transfer failed', () => {
  const t = (key) => key;
  assert.deepEqual(internals.operationFailureCopy('permission', t), {
    title: 'remoteFiles.operationErrPermissionTitle',
    hint: 'remoteFiles.operationErrPermissionHint',
  });
  assert.equal(internals.operationFailureCopy('sftp-failure', t).title, 'remoteFiles.operationErrServerTitle');
  assert.equal(internals.operationFailureCopy('unknown', t).title, 'remoteFiles.operationErrUnknownTitle');
  const permission = internals.operationFailureCopy('permission', (key) => ({
    'remoteFiles.operationErrPermissionTitle': '没有权限',
    'remoteFiles.operationErrPermissionHint': '服务器拒绝了该操作，目标未被修改。',
  }[key] || key));
  assert.equal(permission.title, '没有权限');
  assert.doesNotMatch(JSON.stringify(permission), /传输失败|无法读取此文件/);
  assert.equal(internals.operationLabel('rename', t), 'remoteFiles.operationRename');
  assert.equal(internals.operationLabel('delete', t), 'remoteFiles.operationDelete');
});

test('rename permission errors keep status, code and stage', () => {
  const t = (key) => key;
  const err = Object.assign(new Error('Permission denied'), {
    stage: 'sftp-rename', sftpStatus: 3, code: 'SSH_FX_PERMISSION_DENIED',
  });
  const descriptor = internals.rfStructuredError(err, {
    sessionId: 's1', hostId: 'h1', account: 'paas', channel: 'sftp',
    operation: 'rename', path: '/home/paas/perm-lab/01-root-root-0644.txt',
  }, t);
  assert.equal(descriptor.kind, 'permission');
  assert.equal(descriptor.stage, 'sftp-rename');
  assert.equal(descriptor.status, 3);
  assert.equal(descriptor.code, 'SSH_FX_PERMISSION_DENIED');
  assert.equal(descriptor.detail, 'Permission denied');
});

test('preview failures distinguish unsupported types, size limits and non-files', () => {
  assert.equal(internals.rfPreviewFailureKind({ kind: 'unknown', code: 'BINARY_FILE', detail: 'readRemoteText: 二进制文件' }), 'preview-unsupported');
  assert.equal(internals.rfPreviewFailureKind({ kind: 'unknown', code: 'READ_FAILED', detail: 'workspace-file/not-text: contains NUL bytes' }), 'preview-unsupported');
  assert.equal(internals.rfPreviewFailureKind({ kind: 'unknown', code: 'FILE_TOO_LARGE', detail: 'readRemoteText: 文件超过 32MB' }), 'preview-too-large');
  assert.equal(internals.rfPreviewFailureKind({ kind: 'unknown', detail: 'file is too large to preview (32 MiB limit)' }), 'preview-too-large');
  assert.equal(internals.rfPreviewFailureKind({ kind: 'unknown', code: 'NOT_A_FILE', detail: 'readRemoteText: 不是普通文件' }), 'preview-not-file');
  // Real permission/channel/connection failures keep their own copy.
  assert.equal(internals.rfPreviewFailureKind({ kind: 'permission', code: 'SSH_FX_PERMISSION_DENIED', detail: 'Permission denied' }), 'permission');
  assert.equal(internals.rfPreviewFailureKind({ kind: 'sftp-failure', detail: 'SSH_FX_FAILURE' }), 'sftp-failure');
  assert.equal(internals.rfPreviewFailureKind({ kind: 'connection', detail: 'Connection lost' }), 'connection');
  assert.equal(internals.rfPreviewFailureKind({ kind: 'unknown', detail: 'something else' }), 'unknown');
});

test('media previews use browser-friendly MIME types', () => {
  assert.equal(internals.remoteMediaMime('pdf', 'report.pdf'), 'application/pdf');
  assert.equal(internals.remoteMediaMime('image', 'a.png'), 'image/png');
  assert.equal(internals.remoteMediaMime('image', 'a.JPG'), 'image/jpeg');
  assert.equal(internals.remoteMediaMime('image', 'a.jpeg'), 'image/jpeg');
  assert.equal(internals.remoteMediaMime('image', 'a.gif'), 'image/gif');
  assert.equal(internals.remoteMediaMime('image', 'a.webp'), 'image/webp');
  assert.equal(internals.remoteMediaMime('image', 'a.bmp'), 'image/bmp');
  assert.equal(internals.remoteMediaMime('image', 'a.svg'), 'image/svg+xml');
  assert.equal(internals.remoteMediaMime('', 'a.txt'), '');
});
