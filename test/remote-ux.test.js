import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

test('file table uses one shared five-column grid for header and rows', () => {
  assert.match(source, /\.rw-list-head\{[^}]*grid-template-columns:minmax\(0,1fr\) 48px 80px 48px 64px/);
  assert.match(source, /\.rw-row\{display:grid;grid-template-columns:minmax\(0,1fr\) 48px 80px 48px 64px/);
  assert.match(source, /\.rw-col-mtime,\.rw-col-date,\.rw-col-perm,\.rw-col-owner\{width:100%;justify-content:flex-end/);
  assert.doesNotMatch(source, /\.rw-row\.detailed\{display:flex/);
  assert.doesNotMatch(source, /\.rw-row:not\(\.detailed\) \.rw-date\{[^}]*margin-left:auto/);
});

test('detailed rows use separate size and date cells', () => {
  assert.match(source, /var rowChildren = \[/);
  assert.match(source, /key: 'name-cell'/);
  assert.match(source, /key: 'size'/);
  assert.match(source, /key: 'date'/);
  assert.match(source, /key: 'owner'/);
  assert.doesNotMatch(source, /rw-row-download/);
});

test('date column is absolute and carries no native hover title', () => {
  assert.match(source, /function remoteColumnTime/);
  assert.match(source, /var relative = remoteColumnTime\(entry\.mtime\) \|\| '—'/);
  assert.doesNotMatch(source, /className: 'rw-date', title:/);
});

test('context menu declares leading icons and shortcuts', () => {
  assert.match(source, /function remoteContextItems/);
  assert.match(source, /entryIcon\(IconDownloadOutlineRegular\)/);
  assert.match(source, /sc\('⌘', 'C'\)/);
  assert.match(source, /make\('delete',[^\n]*sc\('⌫'\), true\)/);
});

test('content search surfaces files skipped for permissions', () => {
  assert.match(source, /remoteFiles\.searchSkipped/);
  assert.match(source, /remoteFiles\.searchSkippedEmpty/);
  assert.match(source, /skipped: Number\(value\.skipped\)/);
});

test('remote actions are gated by probed capabilities', () => {
  assert.match(source, /probeRemoteCapabilities/);
  assert.match(source, /function cap\(name\)/);
  assert.match(source, /cap\('checksum'\)/);
  assert.match(source, /cap\('grep'\)/);
  assert.match(source, /option\[0\] === 'zip' \? cap\('zip'\) : cap\('tar'\)/);
});

test('panel owns file drops so the shell drop overlay is not triggered', () => {
  assert.match(source, /onDragEnterCapture:/);
  assert.match(source, /onDrop: function \(event\) \{/);
  assert.match(source, /startDroppedUpload\(event\.dataTransfer, target\)/);
});

test('connection error is one line with a details action', () => {
  assert.match(source, /className: 'rw-inline-text', title: props\.message/);
  assert.match(source, /className: 'rw-inline-more'/);
  assert.match(source, /t\('remoteFiles\.errorDetail'\)/);
});

test('workspace host chip includes the connection folder after the host name', () => {
  assert.match(source, /\[data-ssh-host\]\[data-ssh-folder\]::before\{content:attr\(data-ssh-host\) " · " attr\(data-ssh-folder\)/);
});

test('connection test dialog labels every literal key in both locales', () => {
  function block(start, end) {
    const from = source.indexOf(start);
    const to = source.indexOf(end, from);
    assert.ok(from >= 0 && to > from, 'could not find source block: ' + start);
    return source.slice(from, to);
  }

  function keys(text) {
    return new Set([...text.matchAll(/^\s*"([^"]+)"\s*:/gm)].map((match) => match[1]));
  }

  const zh = keys(block('var ZH = {', 'var EN = {'));
  const en = keys(block('var EN = {', 'var SSH_ZH = {'));
  const dialog = block('function ConnectionTestDialog(props)', 'function IconActivityGlyph(props)');
  const referenced = new Set([...dialog.matchAll(/\bt\('([^']+)'\)/g)].map((match) => match[1]));

  for (const key of referenced) {
    assert.ok(zh.has(key), `Chinese settings.ssh dictionary is missing ${key}`);
    assert.ok(en.has(key), `English settings.ssh dictionary is missing ${key}`);
  }
  assert.ok(referenced.has('conn.testing'));
  assert.ok(referenced.has('testing'));
  assert.match(dialog, /var overall = testing \? t\('conn\.testing'\) :/);
});

test('owner column is last and aligned with the header owner label', () => {
  assert.match(source, /className: 'rw-col-perm'[\s\S]{0,300}className: 'rw-col-owner'/);
  assert.match(source, /React\.createElement\('span', \{ key: 'perm', className: 'rw-perm-col'/);
  assert.match(source, /React\.createElement\('span', \{ key: 'owner', className: 'rw-owner-col', title: ownerName \}, ownerName\)/);
  assert.match(source, /\.rw-perm-col\{grid-column:4;width:100%;margin:0;text-align:right/);
  assert.match(source, /\.rw-owner-col\{grid-column:5;width:100%;margin:0;text-align:right/);
  assert.doesNotMatch(source, /rw-row-download/);
  assert.doesNotMatch(source, /\.rw-row:hover \.rw-perm-col/);
});

test('permission column shows octal mode between modified and owner', () => {
  assert.match(source, /"remoteFiles\.colPermissions": "权限"/);
  assert.match(source, /"remoteFiles\.colPermissions": "Permissions"/);
  assert.match(source, /function remoteOctalMode\(entry\)/);
  assert.match(source, /var octalMode = remoteOctalMode\(entry\)/);
  assert.match(source, /key: 'perm', className: 'rw-perm-col'/);
});

test('rwx/owner metadata no longer produces a possible-read-only hint', () => {
  assert.doesNotMatch(source, /maybeReadOnly/);
  assert.doesNotMatch(source, /remoteReadOnlyHint/);
  assert.doesNotMatch(source, /rw-access-badge hint/);
  assert.doesNotMatch(source, /可能只读/);
});

test('permission column is display-only and does not touch access evidence', () => {
  const start = source.indexOf('function remoteOctalMode(entry)');
  const end = source.indexOf('function remoteExecuteBits(mode)', start);
  assert.ok(start >= 0 && end > start);
  const body = source.slice(start, end);
  assert.doesNotMatch(body, /accessFor|recordAccess|noteWrite|writeEvidence/);
  assert.match(body, /bits & 0o7000/);
});

test('operation failures preserve gateway evidence and render technical details', () => {
  assert.match(source, /function gatewayError\(response, fallback, stage\)/);
  assert.match(source, /stage: gateway\.stage \|\| stage \|\| 'sftp-readdir'/);
  assert.match(source, /function requireRemoteValue\(response, fallback, stage\)/);
  assert.match(source, /channel: remoteChannel\(\)/);
  assert.doesNotMatch(source, /channel: 'exec',\s*operation: operation/);
  assert.match(source, /function operationErrorFields\(err, context\)/);
  assert.match(source, /operationErrorFields\(err,/);
  assert.match(source, /function renderOperationError\(dialog\)/);
  assert.match(source, /className: 'rw-dialog-error rw-operation-error'/);
  assert.match(source, /className: 'rw-operation-details'/);
  assert.match(source, /t\('remoteFiles\.details'\)/);
  assert.match(source, /t\('remoteFiles\.fileAccessLabel'\)/);
  assert.match(source, /t\('remoteFiles\.errorCodeLabel'\)/);
  assert.match(source, /t\('remoteFiles\.errorStageLabel'\)/);
  assert.match(source, /dialog\.errorTitle \|\| dialog\.error/);
  // The summary is no longer a concatenation of "通道: SFTP".
  assert.doesNotMatch(source, /error: heading \+ ' · ' \+ copy\.hint/);
});

test('inline rename keeps keyboard confirm, outside-cancel and busy guard without buttons', () => {
  assert.doesNotMatch(source, /rw-inline-action/);
  assert.doesNotMatch(source, /remoteFiles\.confirm/);
  assert.match(source, /t\('remoteFiles\.renameInlineHint'\)/);
  assert.match(source, /className: 'rw-inline-edit-hint'/);
  assert.match(source, /onBlur: function \(event\) \{[\s\S]{0,240}contains\(event\.relatedTarget\)/);
  assert.match(source, /readOnly: busy/);
  assert.match(source, /inlineRenameBusyRef/);
  assert.match(source, /if \(!edit \|\| !current \|\| !ssh \|\| edit\.busy \|\| inlineRenameBusyRef\.current\) return/);
  assert.match(source, /if \(event\.key === 'Enter'\) \{ event\.preventDefault\(\); submitInlineRename\(\); \}/);
  assert.match(source, /else if \(event\.key === 'Escape'\) \{ event\.preventDefault\(\); cancelInlineRename\(\); \}/);
  assert.match(source, /setInlineEdit\(function \(previous\) \{[\s\S]{0,200}previous\.rel !== edit\.rel/);
  assert.match(source, /setInlineEdit\(null\);\s*clearSelection\(\);\s*refreshRemoteRel\(edit\.rel\)/);
});

test('unsupported preview errors use dedicated reasons instead of connection copy', () => {
  assert.match(source, /function rfPreviewFailureKind\(descriptor\)/);
  assert.match(source, /var structuredKind = rfPreviewFailureKind\(structured\)/);
  assert.match(source, /previewUnsupportedTitle/);
  assert.match(source, /previewUnsupportedDesc/);
  assert.match(source, /previewTooLargeTitle/);
  assert.match(source, /previewTooLargeDesc/);
  assert.match(source, /previewNotFileTitle/);
  assert.match(source, /previewNotFileDesc/);
  assert.doesNotMatch(source, /preview-unsupported[\s\S]{0,500}readErrorDesc/);
});

test('PDF and image previews show a skeleton and an explicit loading caption', () => {
  assert.match(source, /function RemotePreviewSkeleton\(props\)/);
  assert.match(source, /rw-skel-book-cover/);
  assert.match(source, /rw-skel-book-page ' \+ side/);
  assert.match(source, /rw-skel-book-spine/);
  assert.match(source, /kind === 'image'[\s\S]{0,800}rw-skel-media-glyph/);
  assert.match(source, /rw-skel-code-row/);
  assert.match(source, /function RemotePreviewLoading\(props\)/);
  assert.match(source, /previewLoadingPdf/);
  assert.match(source, /previewLoadingImage/);
  assert.match(source, /previewLoadingText/);
  assert.match(source, /className: 'rw-preview-loading-caption'/);
  assert.match(source, /className: 'rw-spinner'/);
  assert.match(source, /remoteFormatBytes\(size\)/);
  assert.match(source, /React\.createElement\(RemotePreviewLoading, \{ media: preview\.media, t: t, bytes: preview\.bytes, name: preview\.name \}\)/);
});

test('media preview aborts the previous download when closed or switched', () => {
  assert.match(source, /mediaAbortRef = React\.useRef\(null\)/);
  assert.match(source, /new AbortController\(\)/);
  assert.match(source, /fetch\(remoteTransferRoute\('download'\)[\s\S]{0,240}signal: controller\.signal/);
  assert.match(source, /controller\.signal\.aborted/);
  assert.match(source, /mediaAbortRef\.current\.abort\(\)/);
});

test('Space opens Quick Look without immediately closing it while loading', () => {
  assert.match(source, /quickLookOpenedAtRef/);
  assert.match(source, /if \(event\.repeat\) return;[\s\S]{0,220}event\.stopPropagation\(\)/);
  assert.match(source, /quickLookOpenedAtRef\.current = Date\.now\(\)/);
  assert.match(source, /preview\.status === 'loading' \|\| Date\.now\(\) - quickLookOpenedAtRef\.current < 300/);
  assert.match(source, /\.rw-quicklook-body \.rw-preview-loading\{width:100%;min-height:220px\}/);
  assert.match(source, /'aria-busy': 'true'/);
});

test('PDF preview blobs are typed as application/pdf instead of octet-stream', () => {
  assert.match(source, /function remoteMediaMime\(media, name\)/);
  assert.match(source, /var rawBlob = await response\.blob\(\)/);
  assert.match(source, /rawBlob\.slice\(0, rawBlob\.size, mime\)/);
  assert.match(source, /return 'application\/pdf'/);
});

test('the toolbar details toggle is not overwritten by the numeric-mode label', () => {
  assert.equal((source.match(/"remoteFiles\.detailsMode":/g) || []).length, 2);
  assert.match(source, /"remoteFiles\.detailsMode": "详细"/);
  assert.match(source, /"remoteFiles\.detailsMode": "Details"/);
  assert.match(source, /"remoteFiles\.detailsNumericMode": "八进制权限"/);
  assert.match(source, /"remoteFiles\.detailsNumericMode": "Octal mode"/);
  assert.match(source, /t\('remoteFiles\.detailsNumericMode'\), dialog\.mode === null/);
  assert.match(source, /title: t\('remoteFiles\.detailsMode'\)/);
});

test('bookmark/favorite-folder feature is fully removed', () => {
  assert.doesNotMatch(source, /bookmark|Bookmark|rw-bookmark/);
  assert.doesNotMatch(source, /收藏目录|书签/);
  assert.doesNotMatch(source, /openBookmarksDialog|addBookmark|revealBookmark/);
  assert.doesNotMatch(source, /dsh-rw-remote-bookmarks/);
});

test('command buttons use icon+text and the duplicate path-bar upload is gone', () => {
  assert.match(source, /className: 'rw-command-action'/);
  assert.match(source, /className: 'rw-command-label' \}, t\('remoteFiles\.menuNewFile'\)/);
  assert.match(source, /className: 'rw-command-label' \}, t\('remoteFiles\.upload'\)/);
  assert.match(source, /t\('remoteFiles\.uploadFolder'\)/);
  assert.match(source, /className: 'rw-selection-label'/);
  assert.doesNotMatch(source, /rw-upload-button/);
  assert.equal((source.match(/pickUploadTarget\(''\)/g) || []).length, 1);
  assert.match(source, /@container \(max-width: 360px\)\{\.rw-command-label/);
});

test('upload file and upload folder share one dropdown trigger', () => {
  assert.match(source, /function RemoteUploadMenu\(props\)/);
  assert.match(source, /className: 'rw-command-action'/);
  assert.match(source, /'aria-haspopup': 'menu'/);
  assert.match(source, /'aria-expanded': open/);
  assert.match(source, /t\('remoteFiles\.uploadFile'\)/);
  assert.match(source, /t\('remoteFiles\.uploadFolder'\)/);
  assert.match(source, /React\.createElement\(RemoteUploadMenu/);
  assert.equal((source.match(/pickUploadTarget\(''\)/g) || []).length, 1);
  assert.ok((source.match(/folderInputRef\.current\.click\(\)/g) || []).length >= 1);
  assert.doesNotMatch(source, /RemoteUploadSplit|rw-upload-split|rw-upload-arrow/);
  assert.doesNotMatch(source, /className: 'rw-command-action', title: t\('remoteFiles\.uploadFolder'\)/);
});

test('new folder uses a folder-plus icon in the command bar and context menu', () => {
  assert.match(source, /function IconFolderPlusGlyph\(props\)/);
  assert.match(source, /React\.createElement\(IconFolderPlusGlyph, \{ size: 14 \}\), t\('remoteFiles\.menuNewFolder'\)/);
  assert.equal((source.match(/entryIcon\(IconFolderPlusGlyph\)/g) || []).length, 2);
  assert.doesNotMatch(source, /React\.createElement\(IconPlusOutlineRegular, \{ size: 13 \}\), t\('remoteFiles\.menuNewFolder'\)/);
});

test('top row uses a nav pill, path field and path chevron', () => {
  assert.match(source, /className: 'rw-head'/);
  assert.match(source, /className: 'rw-nav-group'/);
  assert.match(source, /className: 'rw-path-field'/);
  assert.match(source, /className: 'rw-path-chevron'/);
  assert.match(source, /className: 'rw-crumb-slash'/);
  assert.match(source, /onClick: startPathEdit/);
  assert.doesNotMatch(source, /className: 'rw-host'/);
});

test('up button is replaced by a list-only parent row', () => {
  assert.equal((source.match(/className: 'rw-navbtn'/g) || []).length, 2);
  assert.match(source, /function renderParentRow\(rel, depth\)/);
  assert.match(source, /viewMode === 'tree' \|\| rel === ''/);
  assert.match(source, /className: 'rw-row rw-parent-row'/);
  assert.match(source, /onDoubleClick: goUp/);
  assert.match(source, /parentForEmpty/);
  assert.match(source, /return parentRow \? \[parentRow\]\.concat\(mappedRows\) : mappedRows/);
  assert.match(source, /title: t\('remoteFiles\.up'\)/);
});

test('back/forward use chevron icons instead of text arrows', () => {
  assert.match(source, /onClick: goBack\s*\}, React\.createElement\(IconChevronLeftOutlineRegular, \{ size: 15 \}\)/);
  assert.match(source, /onClick: goForward\s*\}, React\.createElement\('span', \{ className: 'rw-nav-forward-icon' \}, React\.createElement\(IconChevronLeftOutlineRegular, \{ size: 15 \}\)\)\)/);
  assert.match(source, /\.rw-nav-forward-icon\{display:inline-flex;align-items:center;justify-content:center;transform:rotate\(180deg\)\}/);
  assert.doesNotMatch(source, /onClick: goBack\s*\}, '←'\)/);
  assert.doesNotMatch(source, /onClick: goForward\s*\}, '→'\)/);
});

test('tab visibility does not reset the remote browser or reload the root', () => {
  assert.match(source, /\}, \[sessionId, cwd, tick\]\);/);
  assert.doesNotMatch(source, /\}, \[visible, sessionId, cwd, tick\]\);/);
  assert.doesNotMatch(source, /if \(!visible\) return function \(\) \{\};/);
});

test('download permission failures use remote-source wording and unified access label', () => {
  assert.match(source, /function transferFailureCopy\(kind, t, direction\)/);
  assert.match(source, /kind === 'permission' && direction === 'download'/);
  assert.match(source, /t\('remoteFiles\.transferErrPermissionDownloadHint'\)/);
  assert.match(source, /transferFailureCopy\(item\.errorKind, t, item\.direction\)/);
  assert.match(source, /t\('remoteFiles\.fileAccessLabel'\), item\.channel/);
  assert.match(source, /t\('remoteFiles\.transferStageReadSource'\)/);
});

test('technical diagnostics share one label while copy failure details stay distinct', () => {
  assert.doesNotMatch(source, /remoteFiles\.transferDetails/);
  assert.match(source, /className: 'rw-transfer-details'[\s\S]{0,220}t\('remoteFiles\.details'\)/);
  assert.match(source, /"remoteFiles\.viewDetails": "失败详情"/);
  assert.match(source, /"remoteFiles\.menuDetails": "详情"/);
  assert.match(source, /"remoteFiles\.detailsMode": "详细"/);
  assert.match(source, /可展开技术详情查看原始错误/);
});

test('transfer panel never closes itself after transfers settle', () => {
  assert.doesNotMatch(source, /setTransferOpen\(false\)/);
  assert.doesNotMatch(source, /transferActiveRef/);
  assert.doesNotMatch(source, /setTimeout\(function \(\) \{ setTransferOpen\(false\); \}, 1400\)/);
  assert.match(source, /setTransferOpen\(!transferOpen\)/);
  assert.match(source, /function addTransfer\(item\) \{[\s\S]{0,180}setTransferOpen\(true\)/);
});

test('directory context menu no longer exposes compare or local sync actions', () => {
  assert.doesNotMatch(source, /make\('compare'/);
  assert.doesNotMatch(source, /make\('sync-download'/);
  assert.doesNotMatch(source, /make\('sync-upload'/);
  assert.doesNotMatch(source, /openCompareDialog|openLocalSyncDialog|runSyncDialog|runCompareDialog/);
  assert.doesNotMatch(source, /remoteFiles\.menuCompare|remoteFiles\.menuSync/);
});

test('mutations into subfolders refresh the target and its parent list', () => {
  assert.match(source, /function remoteTargetRel\(targetRel\)/);
  assert.match(source, /function refreshRemoteDir\(rel, force\)/);
  assert.match(source, /var destRel = remoteTargetRel\(targetRel\);/);
  assert.match(source, /refreshRemoteDir\(destRel, true\)/);
  assert.match(source, /refreshRemoteDir\(dialog\.parentRel \|\| '', true\)/);
  assert.match(source, /refreshRemoteDir\(targetRel, true\)/);
  assert.match(source, /refreshRemoteDir\(item\.targetRel, true\)/);
  assert.match(source, /refreshRemoteDir\(remoteRelFromAbsolute\(retryDest\), true\)/);
  assert.match(source, /var targetRelFull = remoteTargetRel\(targetRel\)/);
  assert.match(source, /targetSegments\.concat\(dirSegments\)/);
  assert.doesNotMatch(source, /baseSegments\.concat\(targetSegments/);
});

test('empty list and tree states are visually distinct', () => {
  assert.match(source, /function RemoteInlineEmpty\(props\)/);
  assert.match(source, /props\.mode === 'tree'/);
  assert.match(source, /className: 'rw-empty-tree'/);
  assert.match(source, /className: 'rw-empty-state'/);
  assert.match(source, /IconFolderOpenGlyph/);
  assert.match(source, /mode: viewMode === 'tree' \? 'tree' : 'list'/);
  assert.match(source, /"remoteFiles\.emptyTitle": "此文件夹为空"/);
  assert.doesNotMatch(source, /rw-empty-branch/);
  assert.doesNotMatch(source, /rw-empty-desc/);
});

test('right-click can reference a file or folder in the chat composer', () => {
  // Context-menu entry exists for real file/dir rows only; symlinks are excluded.
  assert.match(source, /make\('reference', t\('remoteFiles\.referenceInChat'\), entryIcon\(IconAtGlyph\)\)/);
  assert.match(source, /var referenceTarget = !!\(target\.entry && \(target\.entry\.type === 'file' \|\| target\.entry\.type === 'dir'\)\);/);
  assert.match(source, /if \(referenceFile && referenceTarget\) \{/);
  assert.match(source, /if \(id === 'reference'\) \{/);
  assert.match(source, /referenceFile\(target\.rel, target\.isDir\)/);
  assert.doesNotMatch(source, /!target\.isDir && referenceFile/);
  // Both render surfaces (DSH page body + better-sidebar bridge) pass the panel cwd.
  const passers = source.match(/referenceFile: function \(rel, isDir\) \{/g) ?? [];
  assert.equal(passers.length, 2);
  assert.match(source, /rwReferenceFileInChat\(bridgeCtx, bridgeT, bridgeSessionId, bridgeCwd, rel, isDir\)/);
  assert.match(source, /rwReferenceFileInChat\(ctx, sshT, bodySessionId, bodyCwd, rel, isDir\)/);
  // The destination must be the SAME remote workspace as the panel (host + root).
  assert.match(source, /function sshRemoteWorkspaceOf\(cwd\)/);
  assert.match(source, /sshRemoteWorkspaceOf\(sshSessionCwd\(ctx\.sessions, sessionId\)\)/);
  assert.match(source, /remoteFiles\.referenceOtherWorkspace/);
  // Native chip insertion first, CAS fallback second, no chip flattening.
  assert.match(source, /input\.addFiles\(\[chip\], \[\]\)/);
  assert.match(source, /input\.insertReference\(chip, \{ draftRev: rev, start: at, end: at \}\)/);
  assert.match(source, /chipless draft may be replaced with plain text safely/);
  // Copy in both locales and the @ menu glyph.
  assert.match(source, /"remoteFiles\.referenceInChat": "在对话中引用"/);
  assert.match(source, /"remoteFiles\.referenceInChat": "Reference in chat"/);
  assert.match(source, /function IconAtGlyph\(props\)/);
  // The user chose the context menu: no hover-only row button.
  assert.equal(/rw-row-ref/.test(source), false);
});

test('unrepresentable names keep the reference action visible but disabled with a reason', () => {
  // The @ grammar cannot spell quotes/control chars; the menu row stays visible,
  // disabled, and states why — instead of silently doing nothing when clicked.
  assert.match(source, /if \(rwFileMention\(target\.rel, target\.isDir\) === null\) \{/);
  assert.match(source, /referenceItem\.disabled = true;/);
  assert.match(source, /referenceItem\.label = t\('remoteFiles\.referenceInChat'\) \+ ' · ' \+ t\('remoteFiles\.referenceUnrepresentable'\)/);
  assert.match(source, /"remoteFiles\.referenceUnrepresentable": "名称含双引号或换行，无法引用"/);
  assert.match(source, /"remoteFiles\.referenceUnrepresentable": "Name contains a double quote or newline; cannot reference"/);
});
