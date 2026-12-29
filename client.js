// dsh-remote-workspace client entry: left-sidebar SSH host manager.
// window.__ModuleLoader__.load({id, factory(require)}) is the official client
// plugin shape: dsh.client:{platform:'web', inject:[...]} + exports['./client']
// make client.js loadable by the web app under the @xiaobaozi01/dsh-remote-workspace id;
// the factory must be SELF-CONTAINED
// SELF-CONTAINED: the factory's require() only resolves the web module map
// (react, @deepseek-ai/dsh-client-ui-primitives), never relative imports —
// so the pure model helpers below are an inlined, verbatim copy of
// packages/dsh-ssh/lib/hosts-model.js (the canonical, node-tested copy;
// keep them in sync), and the Typert client descriptors inline
// packages/dsh-ssh/lib/typert-contribution.js.
//
// Architecture (all official seams):
//   - sidebar.panellist slot (kind list, scope root): id 'ssh-hosts' with an SVG
//     icon component; the sidebar owns the button and resolves its label.
//   - main slot (kind keyed, scope root): key 'ssh-hosts' renders the same host
//     manager as a central panel; selecting the sidebar button addresses it.
//   - CRUD + test connection: ALL host-editor RPC rides the self-built
//     Typert remote — ctx.remote.$mount(CLIENT_TYPERT_REMOTE) installs
//     ctx.remote.ssh.{listHosts, saveHost, deleteHost, testConnection} over
//     the official Typert gateway; the host half lives in
//     packages/dsh-ssh/src/remote.js. api.settings is NOT used: the settings
//     wire only serves a hard-coded namespace whitelist
//     (dsh-host-apiproxy/lib/index.js:888 WEB_SETTINGS_NAMESPACES), so
//     plugin namespaces answer settings-not-exposed.
//     listHosts returns the REDACTED dict + secrets + revision; saveHost
//     merges the patch over the stored entry host-side (blank password keeps
//     the stored secret, switch to key clears it) and rejects stale
//     revisions with SETTINGS_CONFLICT.
window.__ModuleLoader__.load({
  id: "@xiaobaozi01/dsh-remote-workspace",
  factory: function (require) {
    var React = require("react");
    var zod = require("zod");
    var primitives = require("@deepseek-ai/dsh-client-ui-primitives");
    var Button = primitives.Button;
    var Input = primitives.Input;
    var IconPlusOutlineRegular = primitives.IconPlusOutlineRegular;
    var IconEditOutlineRegular = primitives.IconEditOutlineRegular;
    var IconTrashOutlineRegular = primitives.IconTrashOutlineRegular;
    var IconCheckOutlineRegular = primitives.IconCheckOutlineRegular;
    var IconWarningOutlineRegular = primitives.IconWarningOutlineRegular;
    var IconRefreshOutlineRegular = primitives.IconRefreshOutlineRegular;
    var IconCloseOutlineRegular = primitives.IconCloseOutlineRegular;
    var IconLoadingOutlineRegular = primitives.IconLoadingOutlineRegular;
    var IconFolderCloseRegular = primitives.IconFolderCloseRegular;
    var IconChevronDownOutlineRegular = primitives.IconChevronDownOutlineRegular;
    var IconChevronLeftOutlineRegular = primitives.IconChevronLeftOutlineRegular;
    var HoverCard = primitives.HoverCard;
    var Tooltip = primitives.Tooltip;
    var IconSearchOutlineRegular = primitives.IconSearchOutlineRegular;
    var IconCloseOutlineRegular = primitives.IconCloseOutlineRegular;
    var IconDownloadOutlineRegular = primitives.IconDownloadOutlineRegular;
    var IconUploadOutlineRegular = primitives.IconUploadOutlineRegular;
    var IconGlobeOutlineRegular = primitives.IconGlobeOutlineRegular;
    var Menu = primitives.Menu;
    var Modal = primitives.Modal;
    var StateDot = primitives.StateDot;
    var Pill = primitives.Pill;
    var MarkdownText = primitives.MarkdownText;
    var GuideArtworkFiles = primitives.GuideArtworkFiles;
    // DSH's own file-type artwork — the same component better-sidebar's file
    // tree draws with, so the remote rows look identical without depending on it.
    var FileTypeIcon = primitives.FileTypeIcon;

    // ---------- locale ----------
    var ZH = {
      "nav": "SSH 连接",
      "title": "SSH 连接",
      "intro": "把另一台机器的目录作为工作区。添加主机后，即可在其中创建会话，命令、文件与搜索都会在该机器上执行。口令留空表示沿用已保存的值。",
      "add": "添加主机",
      "edit": "编辑",
      "save": "保存",
      "cancel": "取消",
      "delete": "删除",
      "test": "测试连接",
      "testing": "正在测试…",
      "testOk": "已连接 · 可以开始会话",
      "testFail": "连接失败",
      "banner": "标识(可选)",
      "confirmDelete": "删除主机「{name}」?",
      "confirmDeleteHint": "仅移除本机配置，远端机器不受影响，也不会删除其上的任何文件。",
      "confirmDeleteAction": "删除",
      "field.name": "连接名称",
      "field.namePh": "例如：我的工作站",
      "field.host": "主机地址",
      "field.hostPh": "输入 IP 地址或域名",
      "field.port": "端口",
      "field.user": "用户名",
      "field.userPh": "登录用户名",
      "field.folder": "所属文件夹",
      "field.folderRoot": "根目录",
      "field.folderHint": "可稍后通过右键「移动到…」调整位置。",
      "menu.newConnection": "新建连接",
      "menu.newFolder": "新建文件夹",
      "menu.newSubfolder": "新建子文件夹",
      "menu.rename": "重命名",
      "menu.move": "移动到…",
      "menu.moveToRoot": "根目录",
      "menu.moveTo": "移动到 {path}",
      "menu.edit": "编辑",
      "menu.test": "测试连接",
      "menu.delete": "删除",
      "menu.more": "更多操作",
      "moreActions": "更多操作",
      "newConnection": "新建连接",
      "editConnection": "编辑连接",
      "subtitle": "管理服务器、认证信息与连接分组",
      "ungrouped": "未分组",
      "connectionsCount": "{count} 个连接",
      "clearSearch": "清除搜索",
      "importCandidates": "发现 {count} 个可导入的主机",
      "importAction": "导入",
      "folder.addConnection": "在「{name}」中新建连接",
      "section.connection": "连接",
      "section.auth": "认证",
      "section.network": "网络",
      "advanced": "高级",
      "create": "创建",
      "folder.empty": "空文件夹",
      "folder.newTitle": "新建文件夹",
      "folder.renameTitle": "重命名文件夹",
      "folder.name": "文件夹名",
      "folder.namePh": "例如：生产、测试（最多 40 字）",
      "folder.deleteTitle": "删除文件夹「{name}」?",
      "folder.deleteHint": "将同时删除 {folders} 个子文件夹和 {hosts} 个连接，无法撤销。已创建的工作区可能因此不可用。",
      "err.folderDuplicate": "同一目录下已有同名文件夹",
      "err.folderMissing": "目标文件夹不存在",
      "err.moveIntoItself": "不能移动到自身或子文件夹",
      "saving": "保存中…",
      "remoteFiles.title": "远程文件",
      "remoteFiles.filesType": "文件",
      "remoteFiles.workspaceTitle": "工作区文件",
      "remoteFiles.workspaceDesc": "浏览会话工作区的文件",
      "remoteFiles.mdCopy": "复制",
      "remoteFiles.mdCopied": "已复制",
      "remoteFiles.mdCode": "代码",
      "remoteFiles.mdWrap": "换行",
      "remoteFiles.mdUnwrap": "不换行",
      "remoteFiles.mdFootnotes": "脚注",
      "remoteFiles.transfersEmpty": "暂无传输任务。上传或下载文件后，任务会显示在这里。",
      "remoteFiles.openTerminalHere": "在此目录打开终端",
      "remoteFiles.referenceInChat": "在对话中引用",
      "remoteFiles.referenceBusy": "当前消息正在提交，完成后再引用",
      "remoteFiles.referenceFailed": "无法加入对话，请打开该会话后重试",
      "remoteFiles.referenceOtherWorkspace": "只能引用当前会话自己工作区的文件或文件夹",
      "remoteFiles.referenceUnrepresentable": "名称含双引号或换行，无法引用",
      "remoteFiles.openLocal": "在本地打开",
      "remoteFiles.openLocalUnavailable": "没有可用的本地会话，无法在 DSH 中本地预览此文件",
      "remoteFiles.localDirectory": "本地目录",
      "remoteFiles.localDirectoryUp": "上一级",
      "remoteFiles.localDirectoryRefresh": "刷新",
      "remoteFiles.localDirectoryLoading": "正在读取本地目录…",
      "remoteFiles.localDirectoryEmpty": "这个目录是空的",
      "remoteFiles.localDirectoryFailed": "无法读取本地目录",
      "remoteFiles.localDirectoryRetry": "重试",
      "remoteFiles.localDirectoryTruncated": "仅显示前 {count} 项",
      "remoteFiles.terminalUnavailable": "终端面板不可用，无法附着该终端。",
      "remoteWorkbench.badge": "远程工作区",
      "remoteWorkbench.sshConnected": "SSH 已连接",
      "remoteWorkbench.sshDisconnected": "SSH 未连接",
      "remoteWorkbench.sftpConnected": "SFTP 已连接",
      "remoteWorkbench.sftpUnavailable": "SFTP 不可用",
      "remoteWorkbench.sftpUnknown": "SFTP 未确认",
      "remoteWorkbench.checking": "检测中",
      "remoteEnvironment.workingFolder": "远程工作目录",
      "terminal.title": "终端",
      "terminal.new": "新建终端",
      "terminal.close": "关闭终端",
      "terminal.collapse": "收起",
      "terminal.expand": "展开",
      "terminal.maximize": "最大化",
      "terminal.restore": "还原",
      "terminal.resize": "拖动调整终端高度",
      "terminal.connecting": "正在连接终端…",
      "terminal.connected": "终端已连接",
      "terminal.disconnected": "终端已断开",
      "terminal.failed": "终端连接失败",
      "terminal.exited": "终端已退出（exit {code}）",
      "terminal.missing": "终端进程已不存在",
      "terminal.reconnect": "重新连接",
      "terminal.assetsFailed": "终端渲染组件未就绪",
      "terminal.unavailable": "宿主未提供终端能力",
      "terminal.openFailed": "无法打开远程终端",
      "terminal.noWorkspace": "当前会话没有远程工作区",
      "terminal.empty": "还没有终端，点 + 新建",
      "terminal.passwordUnavailable": "该连接没有保存密码，无法打开终端。请编辑连接并填写密码，或改用私钥 / SSH Agent。",
      "terminal.passwordUnsupported": "当前平台暂不支持密码认证终端。请改用私钥 / SSH Agent。",
      "terminal.passwordFailed": "密码认证失败。请检查连接密码，或改用私钥 / SSH Agent。",

      "remoteFiles.desc": "浏览当前远程工作区的文件（只读预览）",
      "remoteFiles.local": "当前会话不是远程工作区",
      "remoteFiles.notReady": "远程服务未就绪",
      "remoteFiles.loading": "正在加载…",
      "remoteFiles.empty": "空文件夹",
      "remoteFiles.emptyTitle": "此文件夹为空",
      "remoteFiles.error": "加载失败",
      "remoteFiles.errorDetail": "错误详情",
      "remoteFiles.retry": "重试",
      "remoteFiles.refresh": "刷新",
      "remoteFiles.back": "返回",
      "remoteFiles.backToDir": "返回目录",
      "remoteFiles.colName": "名称",
      "remoteFiles.colSize": "大小",
      "remoteFiles.colModified": "修改时间",
      "remoteFiles.detailsMode": "详细",
      "remoteFiles.typeFile": "文件",
      "remoteFiles.typeDir": "文件夹",
      "remoteFiles.typeLink": "符号链接",
      "remoteFiles.infoPermissions": "权限",
      "remoteFiles.infoOwner": "所有者",
      "remoteFiles.infoGroup": "组",
      "remoteFiles.infoLinks": "链接数",
      "remoteFiles.infoSize": "大小",
      "remoteFiles.infoModified": "修改时间",
      "remoteFiles.infoTarget": "链接目标",
      "remoteFiles.infoPath": "路径",
      "remoteFiles.copyPath": "复制",
      "remoteFiles.copied": "已复制",
      "remoteFiles.permissionTitle": "当前账号无法读取此文件",
      "remoteFiles.permissionListTitle": "当前账号无法浏览此目录",
      "remoteFiles.permissionDesc": "可联系管理员为 {account} 申请{operation}权限。",
      "remoteFiles.permissionOperationRead": "读取",
      "remoteFiles.permissionOperationList": "列出目录",
      "remoteFiles.permissionOperationUpload": "上传",
      "remoteFiles.copyPermissionRequest": "复制权限申请",
      "remoteFiles.permissionCopied": "权限申请已复制。",
      "remoteFiles.retryBypassCache": "重新尝试",
      "remoteFiles.noBrowseTitle": "无法浏览",
      "remoteFiles.noBrowseDesc": "当前账号无法列出这个目录，但仍可向其中上传文件。",
      "remoteFiles.deliveryBadge": "投递目录",
      "remoteFiles.deliveryConfirm": "标记为投递目录",
      "remoteFiles.deliveryConfirmed": "已标记为投递目录。",
      "remoteFiles.deliveryHint": "当前账号可以在此处新建文件。若文件名已存在，将提示改名。",
      "remoteFiles.deliveryName": "文件名",
      "remoteFiles.deliveryNameHint": "指定投递后的文件名；留空则使用本地文件名。",
      "remoteFiles.uploadHere": "上传到此目录",
      "remoteFiles.nameTaken": "同名文件已存在，请改名后重试。",
      "remoteFiles.attributeWarning": "内容已写入，但属性未保留",
      "remoteFiles.batchRetryFailed": "重试失败项",
      "remoteFiles.batchSummary": "{done} 项已完成，{failed} 项失败",
      "remoteFiles.batchPartial": "部分成功 · {done} 项完成 / {failed} 项失败",
      "remoteFiles.unconfirmed": "结果未确认，请先核对服务端再重试。",
      "remoteFiles.copyStageRead": "读取源失败",
      "remoteFiles.copyStageCreate": "创建目标失败",
      "remoteFiles.copyStageReplace": "替换目标失败",
      "remoteFiles.attributeWarnings": "属性警告",
      "remoteFiles.accountLabel": "账号",
      "remoteFiles.colOwner": "所有者",
      "remoteFiles.colPermissions": "权限",
      "remoteFiles.colPermissionsHint": "八进制权限（例如 755）",
      "remoteFiles.channelSftp": "SFTP",
      "remoteFiles.channel": "通道",
      "remoteFiles.connected": "已连接",
      "remoteFiles.channelExec": "Shell（exec 回退）",
      "remoteFiles.unknownHost": "远程服务器",
      "remoteFiles.pathLabel": "路径",
      "remoteFiles.reasonLabel": "原因",
      "remoteFiles.permissionReason": "服务器返回 {code}",
      "remoteFiles.permissionRequestTemplate": "请为{host}上的 SSH 账号 {account} 授予 {path} 的{operation}权限。服务器返回 {code}{status}。",
      "remoteFiles.permissionOperationWrite": "写入",
      "remoteFiles.permissionOperationCopy": "复制",
      "remoteFiles.permissionOperationMove": "移动",
      "remoteFiles.permissionOperationDelete": "删除",
      "remoteFiles.permissionOperationRename": "重命名",
      "remoteFiles.permissionOperationChmod": "修改权限",
      "remoteFiles.permissionOperationChown": "修改所有者",
      "remoteFiles.readRestricted": "读取受限",
      "remoteFiles.deliveryUploaded": "已投递",
      "remoteFiles.saveAs": "另存为",
      "remoteFiles.saveAsHint": "原文件仍保留在服务器上。可把当前内容另存为本地副本。",
      "remoteFiles.editSaveFailed": "保存失败",
      "remoteFiles.copyResultTitle": "复制结果",
      "remoteFiles.copyRetryHint": "只重新发送失败项；已成功项不会重复。",
      "remoteFiles.copyNothingRetry": "没有可重试的失败项。",
      "remoteFiles.copyVerified": "已核对服务端，文件已存在，无需重复写入。",
      "remoteFiles.copyStageList": "列出目标失败",
      "remoteFiles.transferExistsTitle": "同名文件已存在",
      "remoteFiles.transferUnsupportedTitle": "远端不支持安全投递",
      "remoteFiles.transferUnsupportedHint": "服务器无法在不覆盖现有文件的前提下发布；目标未被修改。请联系管理员。",
      "remoteFiles.transferExistsHint": "请改名后重试，或先删除目标文件。",
      "remoteFiles.transferLocalWriteTitle": "本地写入失败",
      "remoteFiles.transferLocalWriteHint": "检查本地保存位置的权限或剩余空间。",
      "remoteFiles.transferWarning": "属性未保留",
      "remoteFiles.sftpFailureTitle": "服务器拒绝了此操作",
      "remoteFiles.sftpFailureDesc": "服务器返回通用的 SFTP Failure，没有说明权限原因。可重试；若持续失败，请让管理员检查目录权限与磁盘状态。",
      "remoteFiles.connectionLostTitle": "连接已断开",
      "remoteFiles.connectionLostDesc": "重新连接后重试；若上次写入结果未知，会先核对服务端再继续。",
      "remoteFiles.attributeWarningDetail": "内容已写入，但以下属性未能设置：{items}",
      "remoteFiles.readOnlyFsTitle": "文件系统为只读",
      "remoteFiles.readOnlyFsDesc": "服务器上的文件系统不允许写入，这不是账号权限问题。",
      "remoteFiles.channelUnsupportedTitle": "当前通道不支持此操作",
      "remoteFiles.channelUnsupportedDesc": "当前 SSH 通道无法完成这个操作（例如服务器未提供 SFTP 子系统）；请让管理员确认通道配置。",
      "remoteFiles.fileNotFoundTitle": "文件不存在或不可见",
      "remoteFiles.fileNotFoundDesc": "文件可能已被移动或删除，或它所在的目录对当前账号不可见。",
      "remoteFiles.folderReadOnly": "只读",
      "remoteFiles.folderReadOnlyHint": "目录可以浏览，但服务器拒绝了写入（写入证据：{code}）。",
      "remoteFiles.folderRestricted": "访问受限",
      "remoteFiles.folderRestrictedHint": "列目录和写入都被服务器拒绝。",
      "remoteFiles.folderNoBrowse": "无法浏览",
      "remoteFiles.folderChannelUnsupported": "通道不支持",
      "remoteFiles.accessRestrictedTitle": "访问受限",
      "remoteFiles.accessRestrictedDesc": "当前账号既不能列出这个目录，也不能向其中写入。请管理员确认目录权限。",
      "remoteFiles.writeEvidence": "写入能力",
      "remoteFiles.writeEvidenceUnknown": "未确认",
      "remoteFiles.writeEvidenceSuccess": "最近成功",
      "remoteFiles.writeEvidenceDenied": "最近被拒",
      "remoteFiles.writeEvidenceUnsupported": "通道不支持",
      "remoteFiles.listEvidence": "列目录证据",
      "remoteFiles.readEvidence": "读取能力",
      "remoteFiles.changeTarget": "更换目标目录",
      "remoteFiles.targetPlaceholder": "新的目标目录（绝对路径）",
      "remoteFiles.applyTarget": "用此目录重试",
      "remoteFiles.targetInvalid": "目标目录必须是绝对路径。",
      "remoteFiles.viewDetails": "失败详情",
      "remoteFiles.copySideSource": "源侧",
      "remoteFiles.copySideTarget": "目标侧",
      "remoteFiles.copyUnconfirmed": "结果待确认",
      "remoteFiles.copyUnconfirmedHint": "写入或移动可能已执行；重试前会先核对服务端结果。",
      "remoteFiles.transferFailedList": "复制失败清单",
      "remoteFiles.transferFailedListCopied": "失败清单已复制。",
      "remoteFiles.transferUploaded": "已上传",
      "remoteFiles.transferStageWrite": "写入",
      "remoteFiles.transferStagePublish": "发布",
      "remoteFiles.transferStageAttribute": "属性",
      "remoteFiles.transferStageRead": "读取",
      "remoteFiles.transferStageReadSource": "读取源文件",
      "remoteFiles.transferStageDone": "完成",
      "remoteFiles.transferStageOther": "处理",
      "remoteFiles.transferDownloaded": "已下载",
      "remoteFiles.mtimeNotPreserved": "修改时间未保留",
      "remoteFiles.permNotPreserved": "权限未保留",
      "remoteFiles.attrsNotPreserved": "属性未保留",
      "remoteFiles.resultUnconfirmed": "结果待确认",
      "remoteFiles.resultUnconfirmedHint": "断线时写入可能已完成；重试会先核对服务端，不会重复写入。",
      "remoteFiles.verifyAndRetry": "核对并重试",
      "remoteFiles.verifyingWrite": "正在核对服务端保存结果…",
      "remoteFiles.writeAlreadySaved": "已核对：内容已经保存。",
      "remoteFiles.writeUnknownDifferent": "保存结果未确认：服务端内容与草稿不同，未自动覆盖。请重新打开文件或另存为。",
      "remoteFiles.saveUnconfirmedHint": "断线时保存可能已经完成；重新尝试会先读取服务端核对，不会直接覆盖。",
      "remoteFiles.transferErrReadOnlyTitle": "文件系统只读",
      "remoteFiles.transferErrReadOnlyHint": "服务器不允许写入；目标未被修改。",
      "remoteFiles.justNow": "刚刚",
      "remoteFiles.minutesAgo": "{n} 分钟前",
      "remoteFiles.hoursAgo": "{n} 小时前",
      "remoteFiles.yesterday": "昨天",
      "remoteFiles.daysAgo": "{n} 天前",
      "remoteFiles.searchPlaceholder": "按文件名搜索工作区…",
      "remoteFiles.searchContentPlaceholder": "搜索当前目录下的文件内容…",
      "remoteFiles.searchLoading": "正在搜索…",
      "remoteFiles.searchNames": "按文件名搜索",
      "remoteFiles.searchContents": "搜索文件内容",
      "remoteFiles.searchModeContent": "内容",
      "remoteFiles.searchModeName": "名称",
      "remoteFiles.searchEmpty": "没有找到匹配的文件",
      "remoteFiles.searchEmptyHint": "换个关键词试试",
      "remoteFiles.searchError": "搜索失败",
      "remoteFiles.searchCount": "{n} 个文件",
      "remoteFiles.lineNumber": "第 {n} 行",
      "remoteFiles.searchTruncated": "仅显示前 {n} 条",
      "remoteFiles.searchSkipped": "{n} 个文件因权限被跳过",
      "remoteFiles.searchSkippedEmpty": "没有命中；{n} 个文件因权限被跳过，结果可能不完整",
      "remoteFiles.searchRoot": "工作区根目录",
      "remoteFiles.searchClear": "清空搜索",
      "remoteFiles.searchInWorkspace": "整个工作区",
      "remoteFiles.sortByName": "按名称排序",
      "remoteFiles.sortBySize": "按大小排序",
      "remoteFiles.sortByMtime": "按修改时间排序",
      "remoteFiles.sortAsc": "升序",
      "remoteFiles.sortDesc": "降序",
      "remoteFiles.download": "下载",
      "remoteFiles.upload": "上传",
      "remoteFiles.uploadFile": "上传文件",
      "remoteFiles.uploadFolder": "上传文件夹",
      "remoteFiles.dropFiles": "松开以上传到当前目录",
      "remoteFiles.transfers": "传输",
      "remoteFiles.uploading": "上传中",
      "remoteFiles.downloading": "下载中",
      "remoteFiles.transferDone": "已完成",
      "remoteFiles.transferFailed": "失败",
      "remoteFiles.transferCanceled": "已取消",
      "remoteFiles.transferCancel": "取消传输",
      "remoteFiles.transferRetry": "重试",
      "remoteFiles.transferPause": "暂停",
      "remoteFiles.transferResume": "继续",
      "remoteFiles.transferPaused": "已暂停",
      "remoteFiles.transferInterrupted": "已中断",
      "remoteFiles.transferReselect": "重新选择文件",
      "remoteFiles.transferClear": "清空记录",
      "remoteFiles.transferClearDone": "清空已完成",
      "remoteFiles.transferRemove": "移除",
      "remoteFiles.transferPauseUnsupported": "浏览器下载不支持暂停",
      "remoteFiles.transferErrAuthTitle": "登录已失效",
      "remoteFiles.transferErrAuthHint": "刷新页面后重试。",
      "remoteFiles.transferErrNotFoundTitle": "文件不存在",
      "remoteFiles.transferErrNotFoundHint": "远端文件可能已被移动或删除。",
      "remoteFiles.transferErrTimeoutTitle": "连接超时",
      "remoteFiles.transferErrTimeoutHint": "已保留断点，可以继续。",
      "remoteFiles.transferErrDiskTitle": "空间不足",
      "remoteFiles.transferErrDiskHint": "本地或远端磁盘空间已满。",
      "remoteFiles.transferErrPermissionTitle": "没有权限",
      "remoteFiles.transferErrPermissionHint": "检查远端目录或本地保存位置的权限。",
      "remoteFiles.transferErrPermissionDownloadHint": "无法读取远端源文件；请检查该文件的读取权限。",
      "remoteFiles.transferErrLimitTitle": "超出限制",
      "remoteFiles.transferErrLimitHint": "换一个目录或压缩文件后重试。",
      "remoteFiles.transferErrOfflineTitle": "连接已断开",
      "remoteFiles.transferErrOfflineHint": "检查 SSH 连接；已传输的部分会保留，可继续。",
      "remoteFiles.transferErrServerTitle": "传输失败",
      "remoteFiles.transferErrServerHint": "远端暂时不可用，稍后重试。",
      "remoteFiles.transferErrUnknownTitle": "传输失败",
      "remoteFiles.transferErrUnknownHint": "可展开技术详情查看原始错误，然后重试。",
      "remoteFiles.menuOpen": "打开",
      "remoteFiles.menuDownload": "下载",
      "remoteFiles.menuCopyPath": "复制路径",
      "remoteFiles.menuDetails": "详情",
      "remoteFiles.menuRename": "重命名",
      "remoteFiles.menuPermissions": "权限…",
      "remoteFiles.menuCompress": "压缩…",
      "remoteFiles.menuExtract": "解压到此处",
      "remoteFiles.menuBrowseArchive": "浏览归档",
      "remoteFiles.menuNewFolder": "新建文件夹",
      "remoteFiles.menuNewFile": "新建文件",
      "remoteFiles.menuPaste": "粘贴",
      "remoteFiles.menuCopy": "复制",
      "remoteFiles.menuCut": "剪切",
      "remoteFiles.menuDelete": "删除",
      "remoteFiles.menuDuplicate": "创建副本",
      "remoteFiles.menuChecksum": "校验和",
      "remoteFiles.back": "后退",
      "remoteFiles.forward": "前进",
      "remoteFiles.up": "上一级",
      "remoteFiles.listView": "列表视图",
      "remoteFiles.pathEdit": "编辑路径",
      "remoteFiles.treeView": "树视图",
      "remoteFiles.menuTerminal": "在终端中打开",
      "remoteFiles.menuBatchRename": "批量重命名",
      "remoteFiles.batchRenameTitle": "批量重命名",
      "remoteFiles.batchFind": "查找",
      "remoteFiles.batchReplace": "替换为",
      "remoteFiles.batchPrefix": "前缀",
      "remoteFiles.batchSuffix": "后缀（扩展名前）",
      "remoteFiles.batchPreview": "预览",
      "remoteFiles.archiveTitle": "归档内容",
      "remoteFiles.menuDownloadFolder": "下载文件夹",
      "remoteFiles.showHidden": "显示隐藏文件",
      "remoteFiles.hideHidden": "隐藏隐藏文件",
      "remoteFiles.selectionCount": "{n} 项",
      "remoteFiles.statusItems": "{n} 项",
      "remoteFiles.clearSelection": "清除选择",
      "remoteFiles.newFolderTitle": "新建文件夹",
      "remoteFiles.newFileTitle": "新建文件",
      "remoteFiles.deleteTitle": "删除",
      "remoteFiles.deleteConfirm": "将永久删除 {n} 项，无法恢复：",
      "remoteFiles.deleteAction": "删除",
      "remoteFiles.checksumTitle": "SHA-256",
      "remoteFiles.checksumAlgorithm": "SHA-256",
      "remoteFiles.checksumComputing": "正在计算校验和…",
      "remoteFiles.checksumPending": "准备计算…",
      "remoteFiles.checksumAction": "计算校验和",
      "remoteFiles.checksumRecompute": "重新计算",
      "remoteFiles.checksumCopy": "复制校验和",
      "remoteFiles.pasteEmpty": "剪贴板为空",
      "remoteFiles.pasteDone": "已粘贴",
      "remoteFiles.duplicateDone": "已创建副本",
      "remoteFiles.downloadFolderBusy": "正在打包文件夹…",
      "remoteFiles.detailsTitle": "文件详情",
      "remoteFiles.detailsName": "名称",
      "remoteFiles.detailsType": "类型",
      "remoteFiles.detailsPath": "路径",
      "remoteFiles.detailsPermissions": "权限",
      "remoteFiles.detailsNumericMode": "八进制权限",
      "remoteFiles.detailsOwner": "所有者",
      "remoteFiles.detailsGroup": "组",
      "remoteFiles.detailsLinks": "硬链接数",
      "remoteFiles.detailsSize": "大小",
      "remoteFiles.detailsModified": "修改时间",
      "remoteFiles.detailsTarget": "链接目标",
      "remoteFiles.detailsClose": "关闭",
      "remoteFiles.close": "关闭",
      "remoteFiles.previous": "上一个",
      "remoteFiles.next": "下一个",
      "remoteFiles.quickLookHint": "← → 切换 · Esc 关闭",
      "remoteFiles.detailsCopy": "复制路径",
      "remoteFiles.detailsCopied": "已复制",
      "remoteFiles.renameTitle": "重命名",
      "remoteFiles.renameLabel": "新名称",
      "remoteFiles.renameHint": "只修改当前目录下的文件名。",
      "remoteFiles.renameInlineHint": "Enter 确认，Esc 取消",
      "remoteFiles.renameInvalid": "名称不能为空，且不能包含 / 或 ..",
      "remoteFiles.save": "保存",
      "remoteFiles.cancel": "取消",
      "remoteFiles.permissionsTitle": "权限与所有者",
      "remoteFiles.ownerLabel": "所有者",
      "remoteFiles.groupLabel": "组",
      "remoteFiles.executeLabel": "执行权限",
      "remoteFiles.executeOwner": "所有者",
      "remoteFiles.executeGroup": "组",
      "remoteFiles.executeOther": "其他",
      "remoteFiles.modeLabel": "当前权限",
      "remoteFiles.ownerHint": "修改所有者/组通常需要远端 root 权限。",
      "remoteFiles.compressTitle": "压缩",
      "remoteFiles.compressFormat": "格式",
      "remoteFiles.compressName": "归档名称",
      "remoteFiles.compressAction": "开始压缩",
      "remoteFiles.compressBusy": "正在压缩…",
      "remoteFiles.cancelOperation": "取消操作",
      "remoteFiles.operationElapsed": "进行中 · {n}s",
      "remoteFiles.extractTitle": "解压",
      "remoteFiles.extractDestination": "解压到",
      "remoteFiles.extractAction": "开始解压",
      "remoteFiles.extractBusy": "正在解压…",
      "remoteFiles.extractHint": "解压到新的唯一目录，避免覆盖现有文件。",
      "remoteFiles.actionFailed": "操作失败",
      "remoteFiles.operationErrPermissionTitle": "没有权限",
      "remoteFiles.operationErrPermissionHint": "服务器拒绝了该操作，目标未被修改。",
      "remoteFiles.operationErrReadOnlyTitle": "文件系统只读",
      "remoteFiles.operationErrReadOnlyHint": "服务器不允许写入；目标未被修改。",
      "remoteFiles.operationErrAuthTitle": "登录已失效",
      "remoteFiles.operationErrAuthHint": "重新连接后再试。",
      "remoteFiles.operationErrNotFoundTitle": "文件不存在",
      "remoteFiles.operationErrNotFoundHint": "文件可能已被移动或删除。",
      "remoteFiles.operationErrExistsTitle": "目标已存在",
      "remoteFiles.operationErrExistsHint": "换一个名称或目录后重试。",
      "remoteFiles.operationErrTimeoutTitle": "操作超时",
      "remoteFiles.operationErrTimeoutHint": "连接超时，可以重试。",
      "remoteFiles.operationErrDiskTitle": "空间不足",
      "remoteFiles.operationErrDiskHint": "远端磁盘空间不足。",
      "remoteFiles.operationErrUnsupportedTitle": "当前连接方式不支持此操作",
      "remoteFiles.operationErrUnsupportedHint": "检查服务器能力或切换连接方式。",
      "remoteFiles.operationErrOfflineTitle": "连接已断开",
      "remoteFiles.operationErrOfflineHint": "检查 SSH 连接后重试。",
      "remoteFiles.operationErrLocalWriteTitle": "本地写入失败",
      "remoteFiles.operationErrLocalWriteHint": "检查本地保存位置。",
      "remoteFiles.operationErrServerTitle": "服务器拒绝了操作",
      "remoteFiles.operationErrServerHint": "服务器返回 SFTP Failure；目标未被修改。",
      "remoteFiles.operationErrRuntimeTitle": "操作未完成",
      "remoteFiles.operationErrRuntimeHint": "客户端执行失败；展开技术详情。",
      "remoteFiles.operationErrUnknownTitle": "操作未完成",
      "remoteFiles.operationErrUnknownHint": "展开技术详情查看错误码和原始错误。",
      "remoteFiles.fileAccessLabel": "访问方式",
      "remoteFiles.errorCodeLabel": "错误码",
      "remoteFiles.errorStageLabel": "阶段",
      "remoteFiles.operationLabel": "操作",
      "remoteFiles.operationOther": "文件操作",
      "remoteFiles.operationRename": "重命名",
      "remoteFiles.operationDelete": "删除",
      "remoteFiles.operationCreate": "新建",
      "remoteFiles.operationPermissions": "修改权限",
      "remoteFiles.operationOwner": "修改所有者",
      "remoteFiles.operationCompress": "压缩",
      "remoteFiles.operationExtract": "解压",
      "remoteFiles.operationChecksum": "校验",
      "remoteFiles.operationCopy": "复制",
      "remoteFiles.operationMove": "移动",
      "remoteFiles.operationUpload": "上传",
      "remoteFiles.operationDownload": "下载",
      "remoteFiles.operationTerminal": "打开终端",
      "remoteFiles.operationArchive": "读取归档",
      "remoteFiles.operationTransfer": "传输",
      "remoteFiles.typeDirectory": "文件夹",
      "remoteFiles.typeFile": "文件",
      "remoteFiles.transferSaved": "已保存",
      "remoteFiles.transferShow": "在 Finder 中显示",
      "remoteFiles.streamUnsupported": "当前浏览器不支持流式上传",
      "remoteFiles.downloadStarted": "已交给浏览器下载",
      "remoteFiles.truncated": "仅显示前 2000 行",
      "remoteFiles.readonly": "只读",
      "remoteFiles.offline": "远程服务器不可用，请检查网络或 SSH 服务后重试。",
      "remoteFiles.runtime": "SSH 连接组件未就绪，请完全退出并重开 DSH 后重试。",
      "remoteFiles.tabError": "远程文件加载失败",
      "remoteFiles.tabErrorDesc": "渲染时发生异常，重新加载试试。",
      "remoteFiles.offlineTitle": "无法连接远程服务器",
      "remoteFiles.offlineDesc": "连接被中断。请检查网络或 SSH 服务后重试。",
      "remoteFiles.runtimeTitle": "SSH 连接组件未就绪",
      "remoteFiles.runtimeDesc": "请完全退出并重开 DSH 后重试。",
      "remoteFiles.localTitle": "当前会话不是远程工作区",
      "remoteFiles.localDesc": "从左侧工作区打开一个远程会话，再回到这里浏览文件。",
      "remoteFiles.connecting": "正在连接远程主机…",
      "remoteFiles.previewLoadingPdf": "正在加载 PDF…",
      "remoteFiles.previewLoadingSheet": "正在加载表格…",
      "remoteFiles.previewLoadingDocument": "正在加载文档…",
      "remoteFiles.previewLoadingSlides": "正在加载演示文稿…",
      "remoteFiles.previewLoadingImage": "正在加载图片…",
      "remoteFiles.previewLoadingText": "正在读取文件…",
      "remoteFiles.readErrorTitle": "无法读取 {name}",
      "remoteFiles.readErrorDesc": "与服务器的连接中断，或这个文件暂时不可读。",
      "remoteFiles.officeConverting": "正在加载 Office 文档…",
      "remoteFiles.officeFailedTitle": "Office 文件转换失败",
      "remoteFiles.officeFailed": "无法转换这个 Office 文件。",
      "remoteFiles.officeUnavailable": "当前环境没有可用的 Office 转换引擎（LibreOffice/WASM 未安装）。",
      "remoteFiles.officeTimeout": "Office 转换超时，请重试。",
      "remoteFiles.officeTooLarge": "文件过大，无法转换预览；请下载后在本地打开。",
      "remoteFiles.officeInvalid": "文件格式无法识别或已损坏。",
      "remoteFiles.officeBusy": "转换队列繁忙，请稍后重试。",
      "remoteFiles.officeChanged": "文件在转换期间被修改，请重试。",
      "remoteFiles.officeMissingFonts": "缺少字体：{fonts}",
      "remoteFiles.officeRetry": "重试转换",
      "remoteFiles.csvTruncated": "行数/列数过多，表格只显示了前一部分。",
      "remoteFiles.csvEmpty": "文件没有可显示的表格内容。",
      "remoteFiles.previewUnsupportedTitle": "不支持预览此文件",
      "remoteFiles.previewUnsupportedDesc": "二进制、音视频或压缩包等格式暂不支持在线预览；可下载后用本地应用打开。",
      "remoteFiles.previewTooLargeTitle": "文件过大，无法预览",
      "remoteFiles.previewTooLargeDesc": "文件超过预览大小上限；可下载后用本地应用打开。",
      "remoteFiles.previewNotFileTitle": "不是普通文件",
      "remoteFiles.previewNotFileDesc": "FIFO、设备或其他特殊文件不能作为文件预览。",
      "remoteFiles.details": "技术详情",
      "remoteFiles.reload": "重新加载",
      "remoteFiles.renderFallback": "渲染失败，已回退为纯文本",
      "remoteFiles.renderTruncated": "仅渲染前 {count} 行",
      "field.auth": "认证方式",
      "field.authKey": "SSH 密钥",
      "field.authPassword": "密码",
      "field.keyPath": "私钥路径",
      "field.keyPathPh": "如 ~/.ssh/id_ed25519",
      "field.password": "登录密码",
      "field.passwordPh": "输入登录密码",
      "passwordSet": "已保存(留空沿用)",
      "err.required": "此项必填",
      "err.noSpaces": "地址不能包含空格",
      "err.range": "端口需在 1–65535",
      "err.tooLong": "最多 40 个字符",
      "err.controlChars": "包含非法控制字符",
      "err.conflict": "主机配置已在其他位置被修改。请重新加载后重试。",
      "err.passwordRequired": "请填写登录密码",
      "err.keyRequired": "请填写私钥路径",
      "field.proxyJump": "跳板机（ProxyJump）",
      "field.proxyJumpNone": "直连（不使用跳板）",
      "field.proxyJumpHint": "选择另一台已配置的主机作为跳板；跳板机自身也可以再配跳板，形成多跳。",
      "field.proxyCommand": "ProxyCommand（可选）",
      "field.proxyCommandHint": "在本机通过 /bin/sh 执行，支持 %h/%p/%r；与 ProxyJump 同时配置时优先 ProxyJump。",
      "detectJumpMissing": "跳板机「{alias}」尚未导入，请先导入它",
      "detectJumpPending": "有 {count} 台主机的跳板机未就绪，暂未导入",
      "hostsCount": "{count} 台主机",
      "searchPh": "搜索主机名、地址或用户",
      "scan": "扫描",
      "importTitle": "从 ~/.ssh/config 导入",
      "importHint": "VS Code Remote-SSH 读取同一份配置；导入会带上用户、端口和密钥路径。",
      "importFooter": "没有 User 的条目需要手动补全",
      "importAllCount": "全部导入（{count}）",
      "noMatch": "没有匹配「{q}」的主机",
      "emptyTitle": "还没有 SSH 连接",
      "emptyAdd": "新建连接",
      "emptyImport": "导入已有主机",
      "detectImport": "导入",
      "detectScanning": "检测中…",
      "detectImporting": "导入中…",
      "detectNoUser": "未配置用户",
      "loading": "正在加载…",
      "loadError": "无法读取配置，请稍后重试。",
      "saveError": "保存失败，请重试。",
      "deleteError": "删除失败，请重试。",
      "unavailable": "无法读取配置，请检查插件是否已启用。",
      "testDone": "已测试",
      "saved": "已保存",
      "empty.first": "新建一个连接，或从 ~/.ssh/config 导入已有主机。连接可以放进文件夹里整理。",
      "mountFail": "远程服务挂载失败",
      "notReady": "远程服务未就绪",
      "remoteResolveError": "远程返回异常",
      "trust.title": "信任此主机？",
      "trust.intro": "首次连接 {host}，无法确认其真实身份。请核对下面的主机密钥指纹，确认无误后再信任：",
      "trust.host": "主机",
      "trust.keyType": "密钥类型",
      "trust.fingerprint": "密钥指纹",
      "trust.copy": "复制",
      "trust.copied": "已复制",
      "trust.trust": "信任并保存",
      "trust.trusting": "正在保存…",
      "trust.cancel": "取消",
      "trust.error": "保存失败",
      "deleting": "正在删除…",
      "field.authAgent": "SSH Agent",
      "field.passwordKeep": "已保存；留空沿用",
      "conn.statAll": "全部连接",
      "conn.statOk": "最近测试成功",
      "conn.statUntested": "尚未测试",
      "conn.statFolders": "文件夹",
      "conn.folders": "文件夹",
      "conn.allConnections": "全部连接",
      "conn.count": "{count} 个 SSH 连接",
      "conn.emptyUngrouped": "暂无未分组的 SSH 连接",
      "conn.noStatusMatch": "没有符合当前筛选条件的 SSH 连接",
      "conn.clearFilters": "清除筛选",
      "conn.searchPh": "搜索连接名称、主机地址或用户名…",
      "conn.filterAll": "全部状态",
      "conn.filterTested": "最近测试成功",
      "conn.filterUntested": "尚未测试",
      "conn.filterFailed": "最近测试失败",
      "conn.grid": "卡片视图",
      "conn.list": "列表视图",
      "conn.lastSuccess": "最近测试成功",
      "conn.lastSuccessNoSftp": "连接成功 · SFTP 不可用",
      "conn.lastFail": "最近测试失败",
      "conn.neverTested": "尚未测试",
      "conn.time.justNow": "刚刚",
      "conn.time.minutesAgo": "{n} 分钟前",
      "conn.time.hoursAgo": "{n} 小时前",
      "conn.time.yesterday": "昨天",
      "conn.time.daysAgo": "{n} 天前",
      "conn.viaJump": "跳板机",
      "conn.testTitle": "测试 SSH 连接",
      "conn.testSubtitle": "检查连通性、身份认证和 SFTP 能力。",
      "conn.testSuccess": "测试成功",
      "conn.testWarn": "连接成功 · SFTP 不可用",
      "conn.testFailed": "测试失败",
      "conn.testing": "正在测试…",
      "conn.testInProgress": "正在连接服务器，请稍候…",
      "conn.retest": "重新测试",
      "conn.totalTime": "总耗时：{ms} ms",
      "conn.authMode": "认证方式",
      "conn.folder": "所属文件夹",
      "conn.target": "测试目标",
      "conn.targetValue": "SSH 连接 + SFTP",
      "conn.timeout": "连接超时",
      "conn.successTitle": "SSH 连接测试成功",
      "conn.successBody": "服务器可以正常连接，身份认证成功，SFTP 子系统可用。",
      "conn.successNoSftp": "SSH 连接与身份认证成功，但 SFTP 子系统不可用；文件功能将回退到 exec。",
      "conn.sftpTimeout": "SFTP 探测在限定时间内无响应，已跳过；文件功能将回退到 exec，可稍后重试。",
      "conn.unknownError": "连接失败，请检查地址、端口和认证凭据。",
      "conn.errorHint": "请检查用户名、密码、私钥或服务器认证策略（如是否启用密码登录、是否限制来源 IP 等）。",
      "conn.fail.tcp": "TCP 网络连接失败",
      "conn.fail.handshake": "SSH 协议握手失败",
      "conn.fail.hostkey": "主机密钥校验失败",
      "conn.fail.auth": "身份认证失败",
      "conn.fail.exec": "远程命令执行失败",
      "conn.fail.sftp": "SFTP 子系统不可用",
      "conn.step.tcp": "TCP 网络连接",
      "conn.step.tcpDesc": "连接服务器的 SSH 端口",
      "conn.step.handshake": "SSH 协议握手",
      "conn.step.handshakeDesc": "协商 SSH 协议版本、加密算法与会话参数",
      "conn.step.hostkey": "主机密钥校验",
      "conn.step.hostkeyDesc": "验证服务器身份指纹",
      "conn.step.auth": "用户身份认证",
      "conn.step.authDesc": "验证用户名与认证凭据",
      "conn.step.exec": "远程命令执行",
      "conn.step.execDesc": "确认登录用户可以执行远程命令",
      "conn.step.sftp": "SFTP 子系统检查",
      "conn.step.sftpDesc": "确认远程文件管理子系统可用",
      "conn.step.ok": "成功",
      "conn.step.failed": "失败",
      "conn.step.warning": "不可用",
      "conn.step.running": "进行中",
      "conn.step.pending": "等待",
      "conn.step.skipped": "未执行",
      "conn.deleteTitle": "删除 SSH 连接",
      "conn.deleteSubtitle": "删除连接配置前，检查关联的远程工作区。",
      "conn.loadingWorkspaces": "正在检查关联的远程工作区…",
      "conn.loadWorkspacesFailed": "无法查询关联的远程工作区；为避免误删，已禁用删除。",
      "conn.retryWorkspaces": "重试查询",
      "conn.deleteInUse": "该连接正在被 {n} 个远程工作区使用",
      "conn.deleteInUseBody": "删除后，这些工作区将失去该 SSH 连接，无法继续使用 Agent 远程操作、SFTP 和 SSH 终端。工作区配置和远程目录信息仍会保留，您可以重新绑定其他 SSH 连接。",
      "conn.affected": "受影响",
      "conn.noAffected": "没有远程工作区使用该连接，可以安全删除。",
      "conn.deleteNote": "说明：删除 SSH 连接不会删除远程工作区，也不会删除服务器上的任何文件。",
      "conn.deleteConfirmCheck": "我已了解以上 {n} 个工作区将暂时失去该 SSH 连接。",
      "conn.deleteConfirm": "确认删除连接",
      "conn.editorSubtitle": "添加一台远程服务器，配置连接与认证信息。",
      "conn.createConnection": "创建连接",
      "conn.advancedShow": "展开",
      "conn.advancedHide": "收起",
      "conn.newTitle": "新建 SSH 连接",
      "conn.editTitle": "编辑 SSH 连接",
      "conn.editorSections": "连接配置分区",
      "conn.section.basic": "基本信息",
      "conn.section.auth": "身份认证",
      "conn.section.advanced": "高级配置",
      "conn.passwordHint": "认证信息按现有方式保存在本机 profile 中，不加密；推荐使用密钥认证。",
      "conn.keyHint": "私钥只保存路径，不复制私钥内容；使用 SSH Agent 时无需填写。",
      "conn.agentTitle": "使用 SSH Agent",
      "conn.agentHint": "不保存私钥路径，连接时使用本机 ssh-agent 或 ~/.ssh 下的默认私钥。",
      "conn.rememberAuth": "认证信息将保存在本机配置中",
      "upToDate": "已是最新版本",
      "updateAvailable": "有新版本 v{version} · 查看",
    };
    var EN = {
      "nav": "SSH Connections",
      "title": "SSH Connections",
      "intro": "Add machines to use a folder on them as a workspace. Once added, sessions run there — commands, files, and search all execute on that machine. Leave the password blank to keep the saved value.",
      "add": "Add host",
      "edit": "Edit",
      "save": "Save",
      "cancel": "Cancel",
      "delete": "Remove",
      "test": "Test connection",
      "testing": "Testing…",
      "testOk": "Connected · ready",
      "testFail": "Connection failed",
      "banner": "Label (optional)",
      "confirmDelete": "Remove “{name}”?",
      "confirmDeleteHint": "This only removes the local config. The remote machine is untouched and no files are deleted.",
      "confirmDeleteAction": "Remove",
      "field.name": "Connection name",
      "field.namePh": "e.g. My workstation",
      "field.host": "Host address",
      "field.hostPh": "Enter an IP address or hostname",
      "field.port": "Port",
      "field.user": "Username",
      "field.userPh": "SSH login user",
      "field.folder": "Folder",
      "field.folderRoot": "Root",
      "field.folderHint": "You can move it later with the right-click “Move to…” menu.",
      "menu.newConnection": "New connection",
      "menu.newFolder": "New folder",
      "menu.newSubfolder": "New subfolder",
      "menu.rename": "Rename",
      "menu.move": "Move to…",
      "menu.moveToRoot": "Root",
      "menu.moveTo": "Move to {path}",
      "menu.edit": "Edit",
      "menu.test": "Test connection",
      "menu.delete": "Delete",
      "menu.more": "More actions",
      "moreActions": "More actions",
      "newConnection": "New connection",
      "editConnection": "Edit connection",
      "subtitle": "Manage servers, authentication and connection groups",
      "ungrouped": "Ungrouped",
      "connectionsCount": "{count} connections",
      "clearSearch": "Clear search",
      "importCandidates": "{count} importable hosts found",
      "importAction": "Import",
      "folder.addConnection": "New connection in “{name}”",
      "section.connection": "Connection",
      "section.auth": "Authentication",
      "section.network": "Network",
      "advanced": "Advanced",
      "create": "Create",
      "folder.empty": "Empty folder",
      "folder.newTitle": "New folder",
      "folder.renameTitle": "Rename folder",
      "folder.name": "Folder name",
      "folder.namePh": "e.g. Production, Staging (40 chars max)",
      "folder.deleteTitle": "Delete folder “{name}”?",
      "folder.deleteHint": "This also deletes {folders} subfolder(s) and {hosts} connection(s). It cannot be undone, and existing workspaces may become unavailable.",
      "err.folderDuplicate": "A folder with this name already exists here",
      "err.folderMissing": "Target folder does not exist",
      "err.moveIntoItself": "Cannot move into itself or a subfolder",
      "saving": "Saving…",
      "remoteFiles.title": "Remote files",
      "remoteFiles.filesType": "Files",
      "remoteFiles.workspaceTitle": "Workspace files",
      "remoteFiles.workspaceDesc": "Browse the files in the session workspace",
      "remoteFiles.mdCopy": "Copy",
      "remoteFiles.mdCopied": "Copied",
      "remoteFiles.mdCode": "Code",
      "remoteFiles.mdWrap": "Wrap",
      "remoteFiles.mdUnwrap": "Unwrap",
      "remoteFiles.mdFootnotes": "Footnotes",
      "remoteFiles.transfersEmpty": "No transfers yet. Uploaded or downloaded files will appear here.",
      "remoteFiles.openTerminalHere": "Open terminal here",
      "remoteFiles.referenceInChat": "Reference in chat",
      "remoteFiles.referenceBusy": "A message is being sent; try again when it finishes",
      "remoteFiles.referenceFailed": "Couldn’t add to the conversation; open that session and retry",
      "remoteFiles.referenceOtherWorkspace": "Only files and folders in this session’s own workspace can be referenced",
      "remoteFiles.referenceUnrepresentable": "Name contains a double quote or newline; cannot reference",
      "remoteFiles.openLocal": "Open locally",
      "remoteFiles.openLocalUnavailable": "No local session is available to preview this file locally in DSH",
      "remoteFiles.localDirectory": "Local directory",
      "remoteFiles.localDirectoryUp": "Parent folder",
      "remoteFiles.localDirectoryRefresh": "Refresh",
      "remoteFiles.localDirectoryLoading": "Reading the local directory…",
      "remoteFiles.localDirectoryEmpty": "This directory is empty",
      "remoteFiles.localDirectoryFailed": "Could not read the local directory",
      "remoteFiles.localDirectoryRetry": "Retry",
      "remoteFiles.localDirectoryTruncated": "Showing only the first {count} entries",
      "remoteFiles.terminalUnavailable": "The terminal panel is unavailable; this terminal cannot be attached.",
      "remoteWorkbench.badge": "Remote workspace",
      "remoteWorkbench.sshConnected": "SSH connected",
      "remoteWorkbench.sshDisconnected": "SSH disconnected",
      "remoteWorkbench.sftpConnected": "SFTP connected",
      "remoteWorkbench.sftpUnavailable": "SFTP unavailable",
      "remoteWorkbench.sftpUnknown": "SFTP unconfirmed",
      "remoteWorkbench.checking": "Checking",
      "remoteEnvironment.workingFolder": "Remote working folder",
      "terminal.title": "Terminal",
      "terminal.new": "New terminal",
      "terminal.close": "Close terminal",
      "terminal.collapse": "Collapse",
      "terminal.expand": "Expand",
      "terminal.maximize": "Maximize",
      "terminal.restore": "Restore",
      "terminal.resize": "Drag to resize the terminal",
      "terminal.connecting": "Connecting terminal…",
      "terminal.connected": "Terminal connected",
      "terminal.disconnected": "Terminal disconnected",
      "terminal.failed": "Terminal connection failed",
      "terminal.exited": "Terminal exited (exit {code})",
      "terminal.missing": "The terminal process no longer exists",
      "terminal.reconnect": "Reconnect",
      "terminal.assetsFailed": "Terminal renderer is not ready",
      "terminal.unavailable": "The host does not provide terminals",
      "terminal.openFailed": "Could not open the remote terminal",
      "terminal.noWorkspace": "This session has no remote workspace",
      "terminal.empty": "No terminals yet. Click + to create one.",
      "terminal.passwordUnavailable": "This connection has no stored password; edit it and enter the password, or use a private key / SSH Agent.",
      "terminal.passwordUnsupported": "Password terminals are not supported on this platform yet. Use a private key / SSH Agent.",
      "terminal.passwordFailed": "Password authentication failed. Check the saved password, or use a private key / SSH Agent.",

      "remoteFiles.desc": "Browse files in the current remote workspace (read-only preview)",
      "remoteFiles.local": "This session is not a remote workspace",
      "remoteFiles.notReady": "Remote service is not ready",
      "remoteFiles.loading": "Loading…",
      "remoteFiles.empty": "Empty folder",
      "remoteFiles.emptyTitle": "This folder is empty",
      "remoteFiles.error": "Failed to load",
      "remoteFiles.retry": "Retry",
      "remoteFiles.refresh": "Refresh",
      "remoteFiles.back": "Back",
      "remoteFiles.backToDir": "Back to folder",
      "remoteFiles.colName": "Name",
      "remoteFiles.colSize": "Size",
      "remoteFiles.colModified": "Modified time",
      "remoteFiles.detailsMode": "Details",
      "remoteFiles.typeFile": "File",
      "remoteFiles.typeDir": "Folder",
      "remoteFiles.typeLink": "Symlink",
      "remoteFiles.infoPermissions": "Permissions",
      "remoteFiles.infoOwner": "Owner",
      "remoteFiles.infoGroup": "Group",
      "remoteFiles.infoLinks": "Links",
      "remoteFiles.infoSize": "Size",
      "remoteFiles.infoModified": "Modified time",
      "remoteFiles.infoTarget": "Target",
      "remoteFiles.infoPath": "Path",
      "remoteFiles.copyPath": "Copy",
      "remoteFiles.copied": "Copied",
      "remoteFiles.permissionTitle": "This account cannot read this file",
      "remoteFiles.permissionListTitle": "This account cannot browse this folder",
      "remoteFiles.permissionDesc": "Ask an administrator to grant {account} {operation} permission.",
      "remoteFiles.permissionOperationRead": "read",
      "remoteFiles.permissionOperationList": "list",
      "remoteFiles.permissionOperationUpload": "upload",
      "remoteFiles.copyPermissionRequest": "Copy permission request",
      "remoteFiles.permissionCopied": "Permission request copied.",
      "remoteFiles.retryBypassCache": "Try again",
      "remoteFiles.noBrowseTitle": "Cannot browse",
      "remoteFiles.noBrowseDesc": "This account cannot list the folder, but files can still be uploaded into it.",
      "remoteFiles.deliveryBadge": "Delivery folder",
      "remoteFiles.deliveryConfirm": "Mark as delivery folder",
      "remoteFiles.deliveryConfirmed": "Marked as a delivery folder.",
      "remoteFiles.deliveryHint": "This account can create files here. An existing name is reported instead of overwritten.",
      "remoteFiles.deliveryName": "File name",
      "remoteFiles.deliveryNameHint": "Name to deliver as; leave blank to use the local file name.",
      "remoteFiles.uploadHere": "Upload into this folder",
      "remoteFiles.nameTaken": "A file with that name already exists. Rename and retry.",
      "remoteFiles.attributeWarning": "Content was written, but attributes were not preserved",
      "remoteFiles.batchRetryFailed": "Retry failed items",
      "remoteFiles.batchSummary": "{done} done, {failed} failed",
      "remoteFiles.batchPartial": "Partial success · {done} done / {failed} failed",
      "remoteFiles.unconfirmed": "The result is unconfirmed; verify the server state before retrying.",
      "remoteFiles.copyStageRead": "Reading the source failed",
      "remoteFiles.copyStageCreate": "Creating the target failed",
      "remoteFiles.copyStageReplace": "Replacing the target failed",
      "remoteFiles.attributeWarnings": "Attribute warnings",
      "remoteFiles.accountLabel": "Account",
      "remoteFiles.colOwner": "Owner",
      "remoteFiles.colPermissions": "Permissions",
      "remoteFiles.colPermissionsHint": "Octal permissions (e.g. 755)",
      "remoteFiles.channelSftp": "SFTP",
      "remoteFiles.channel": "Channel",
      "remoteFiles.connected": "Connected",
      "remoteFiles.channelExec": "Shell (exec fallback)",
      "remoteFiles.unknownHost": "the remote server",
      "remoteFiles.pathLabel": "Path",
      "remoteFiles.reasonLabel": "Reason",
      "remoteFiles.permissionReason": "The server returned {code}",
      "remoteFiles.permissionRequestTemplate": "Please grant the SSH account {account} on {host} permission to {operation} {path}. The server returned {code}{status}.",
      "remoteFiles.permissionOperationWrite": "write",
      "remoteFiles.permissionOperationCopy": "copy",
      "remoteFiles.permissionOperationMove": "move",
      "remoteFiles.permissionOperationDelete": "delete",
      "remoteFiles.permissionOperationRename": "rename",
      "remoteFiles.permissionOperationChmod": "change permissions on",
      "remoteFiles.permissionOperationChown": "change ownership of",
      "remoteFiles.readRestricted": "Read restricted",
      "remoteFiles.deliveryUploaded": "Delivered",
      "remoteFiles.saveAs": "Save as",
      "remoteFiles.saveAsHint": "The original file is still on the server. You can save the current content locally.",
      "remoteFiles.editSaveFailed": "Save failed",
      "remoteFiles.copyResultTitle": "Copy results",
      "remoteFiles.copyRetryHint": "Only failed items are sent again; successful items are never repeated.",
      "remoteFiles.copyNothingRetry": "There is no failed item to retry.",
      "remoteFiles.copyVerified": "Checked the server: the file already exists, so nothing was re-written.",
      "remoteFiles.copyStageList": "Listing the target failed",
      "remoteFiles.transferExistsTitle": "Name already exists",
      "remoteFiles.transferUnsupportedTitle": "Safe delivery is unavailable",
      "remoteFiles.transferUnsupportedHint": "The server cannot publish without overwriting; the target was left untouched. Contact an administrator.",
      "remoteFiles.transferExistsHint": "Rename and retry, or remove the target file first.",
      "remoteFiles.transferLocalWriteTitle": "Local write failed",
      "remoteFiles.transferLocalWriteHint": "Check the permissions or free space of the local destination.",
      "remoteFiles.transferWarning": "Attributes not preserved",
      "remoteFiles.sftpFailureTitle": "The server refused this operation",
      "remoteFiles.sftpFailureDesc": "The server returned a generic SFTP Failure without a permission reason. Retry; if it persists, ask the administrator to check the directory permissions and disk state.",
      "remoteFiles.connectionLostTitle": "Connection lost",
      "remoteFiles.connectionLostDesc": "Reconnect and retry; an unconfirmed write is verified against the server first.",
      "remoteFiles.attributeWarningDetail": "Content was written, but these attributes could not be set: {items}",
      "remoteFiles.readOnlyFsTitle": "Read-only filesystem",
      "remoteFiles.readOnlyFsDesc": "The server's filesystem does not allow writes; this is not an account permission issue.",
      "remoteFiles.channelUnsupportedTitle": "This channel cannot perform the operation",
      "remoteFiles.channelUnsupportedDesc": "The current SSH channel cannot complete this operation (for example, the server has no SFTP subsystem). Ask an administrator to check the channel configuration.",
      "remoteFiles.fileNotFoundTitle": "File missing or invisible",
      "remoteFiles.fileNotFoundDesc": "It may have been moved or deleted, or its directory is not visible to this account.",
      "remoteFiles.folderReadOnly": "Read-only",
      "remoteFiles.folderReadOnlyHint": "The directory can be browsed, but the server rejected a write (evidence: {code}).",
      "remoteFiles.folderRestricted": "Access restricted",
      "remoteFiles.folderRestrictedHint": "Both listing and writing were rejected by the server.",
      "remoteFiles.folderNoBrowse": "Cannot browse",
      "remoteFiles.folderChannelUnsupported": "Channel unsupported",
      "remoteFiles.accessRestrictedTitle": "Access restricted",
      "remoteFiles.accessRestrictedDesc": "This account can neither list this directory nor write into it. Ask an administrator to review its permissions.",
      "remoteFiles.writeEvidence": "Write capability",
      "remoteFiles.writeEvidenceUnknown": "Unconfirmed",
      "remoteFiles.writeEvidenceSuccess": "Recently succeeded",
      "remoteFiles.writeEvidenceDenied": "Recently denied",
      "remoteFiles.writeEvidenceUnsupported": "Channel unsupported",
      "remoteFiles.listEvidence": "List evidence",
      "remoteFiles.readEvidence": "Read capability",
      "remoteFiles.changeTarget": "Change target folder",
      "remoteFiles.targetPlaceholder": "New target folder (absolute path)",
      "remoteFiles.applyTarget": "Retry into this folder",
      "remoteFiles.targetInvalid": "The target folder must be an absolute path.",
      "remoteFiles.viewDetails": "Failure details",
      "remoteFiles.copySideSource": "source side",
      "remoteFiles.copySideTarget": "target side",
      "remoteFiles.copyUnconfirmed": "Result unconfirmed",
      "remoteFiles.copyUnconfirmedHint": "The write or move may have completed; the server is checked before retrying.",
      "remoteFiles.transferFailedList": "Copy failed list",
      "remoteFiles.transferFailedListCopied": "Failed list copied.",
      "remoteFiles.transferUploaded": "Uploaded",
      "remoteFiles.transferStageWrite": "write",
      "remoteFiles.transferStagePublish": "publish",
      "remoteFiles.transferStageAttribute": "attributes",
      "remoteFiles.transferStageRead": "read",
      "remoteFiles.transferStageReadSource": "Read source",
      "remoteFiles.transferStageDone": "done",
      "remoteFiles.transferStageOther": "processing",
      "remoteFiles.transferDownloaded": "Downloaded",
      "remoteFiles.mtimeNotPreserved": "modified time not preserved",
      "remoteFiles.permNotPreserved": "permissions not preserved",
      "remoteFiles.attrsNotPreserved": "attributes not preserved",
      "remoteFiles.resultUnconfirmed": "Result unconfirmed",
      "remoteFiles.resultUnconfirmedHint": "A dropped connection may have completed the write; retrying verifies the server first.",
      "remoteFiles.verifyAndRetry": "Verify and retry",
      "remoteFiles.verifyingWrite": "Checking the server-side save result…",
      "remoteFiles.writeAlreadySaved": "Verified: the content is already saved.",
      "remoteFiles.writeUnknownDifferent": "Save result unconfirmed: the server content differs from the draft, so it was not overwritten. Reopen the file or save as a copy.",
      "remoteFiles.saveUnconfirmedHint": "The save may have completed before the connection dropped; retrying reads the server first instead of overwriting.",
      "remoteFiles.transferErrReadOnlyTitle": "Read-only filesystem",
      "remoteFiles.transferErrReadOnlyHint": "The server does not allow writes; the target was not modified.",
      "remoteFiles.justNow": "just now",
      "remoteFiles.minutesAgo": "{n} min ago",
      "remoteFiles.hoursAgo": "{n} hr ago",
      "remoteFiles.yesterday": "yesterday",
      "remoteFiles.daysAgo": "{n} days ago",
      "remoteFiles.searchPlaceholder": "Search files by name…",
      "remoteFiles.searchContentPlaceholder": "Search file contents in this folder…",
      "remoteFiles.searchLoading": "Searching…",
      "remoteFiles.searchNames": "Search names",
      "remoteFiles.searchContents": "Search file contents",
      "remoteFiles.searchModeContent": "Content",
      "remoteFiles.searchModeName": "Name",
      "remoteFiles.searchEmpty": "No matching files",
      "remoteFiles.searchEmptyHint": "Try a different name",
      "remoteFiles.searchError": "Search failed",
      "remoteFiles.searchCount": "{n} files",
      "remoteFiles.lineNumber": "Line {n}",
      "remoteFiles.searchTruncated": "Showing first {n}",
      "remoteFiles.searchSkipped": "{n} file(s) skipped due to permissions",
      "remoteFiles.searchSkippedEmpty": "No matches; {n} file(s) were skipped due to permissions, so results may be incomplete",
      "remoteFiles.searchRoot": "Workspace root",
      "remoteFiles.searchClear": "Clear search",
      "remoteFiles.searchInWorkspace": "Whole workspace",
      "remoteFiles.sortByName": "Sort by name",
      "remoteFiles.sortBySize": "Sort by size",
      "remoteFiles.sortByMtime": "Sort by modified time",
      "remoteFiles.sortAsc": "Ascending",
      "remoteFiles.sortDesc": "Descending",
      "remoteFiles.download": "Download",
      "remoteFiles.upload": "Upload",
      "remoteFiles.uploadFile": "Upload files",
      "remoteFiles.uploadFolder": "Upload folder",
      "remoteFiles.dropFiles": "Drop to upload here",
      "remoteFiles.transfers": "Transfers",
      "remoteFiles.uploading": "Uploading",
      "remoteFiles.downloading": "Downloading",
      "remoteFiles.transferDone": "Done",
      "remoteFiles.transferFailed": "Failed",
      "remoteFiles.transferCanceled": "Canceled",
      "remoteFiles.transferCancel": "Cancel transfer",
      "remoteFiles.transferRetry": "Retry",
      "remoteFiles.transferPause": "Pause",
      "remoteFiles.transferResume": "Resume",
      "remoteFiles.transferPaused": "Paused",
      "remoteFiles.transferInterrupted": "Interrupted",
      "remoteFiles.transferReselect": "Reselect file",
      "remoteFiles.transferClear": "Clear",
      "remoteFiles.transferClearDone": "Clear finished",
      "remoteFiles.transferRemove": "Remove",
      "remoteFiles.transferPauseUnsupported": "Browser download cannot be paused",
      "remoteFiles.transferErrAuthTitle": "Signed out",
      "remoteFiles.transferErrAuthHint": "Refresh the page and retry.",
      "remoteFiles.transferErrNotFoundTitle": "File not found",
      "remoteFiles.transferErrNotFoundHint": "It may have been moved or deleted.",
      "remoteFiles.transferErrTimeoutTitle": "Connection timed out",
      "remoteFiles.transferErrTimeoutHint": "The checkpoint is kept; you can resume.",
      "remoteFiles.transferErrDiskTitle": "No space left",
      "remoteFiles.transferErrDiskHint": "The local or remote disk is full.",
      "remoteFiles.transferErrPermissionTitle": "Permission denied",
      "remoteFiles.transferErrPermissionHint": "Check the remote directory or local save location.",
      "remoteFiles.transferErrPermissionDownloadHint": "Cannot read the remote source file; check that this account can read it.",
      "remoteFiles.transferErrLimitTitle": "Limit exceeded",
      "remoteFiles.transferErrLimitHint": "Try another directory or a smaller file.",
      "remoteFiles.transferErrOfflineTitle": "Connection lost",
      "remoteFiles.transferErrOfflineHint": "Check SSH; transferred bytes are kept and can resume.",
      "remoteFiles.transferErrServerTitle": "Transfer failed",
      "remoteFiles.transferErrServerHint": "The remote side is unavailable; retry shortly.",
      "remoteFiles.transferErrUnknownTitle": "Transfer failed",
      "remoteFiles.transferErrUnknownHint": "Open technical details for the raw error, then retry.",
      "remoteFiles.menuOpen": "Open",
      "remoteFiles.menuDownload": "Download",
      "remoteFiles.menuCopyPath": "Copy path",
      "remoteFiles.menuDetails": "Details",
      "remoteFiles.menuRename": "Rename",
      "remoteFiles.menuPermissions": "Permissions…",
      "remoteFiles.menuCompress": "Compress…",
      "remoteFiles.menuExtract": "Extract here",
      "remoteFiles.menuBrowseArchive": "Browse archive",
      "remoteFiles.menuNewFolder": "New folder",
      "remoteFiles.menuNewFile": "New file",
      "remoteFiles.menuPaste": "Paste",
      "remoteFiles.menuCopy": "Copy",
      "remoteFiles.menuCut": "Cut",
      "remoteFiles.menuDelete": "Delete",
      "remoteFiles.menuDuplicate": "Duplicate",
      "remoteFiles.menuChecksum": "Checksum",
      "remoteFiles.back": "Back",
      "remoteFiles.forward": "Forward",
      "remoteFiles.up": "Up",
      "remoteFiles.listView": "List view",
      "remoteFiles.pathEdit": "Edit path",
      "remoteFiles.treeView": "Tree view",
      "remoteFiles.menuTerminal": "Open in terminal",
      "remoteFiles.menuBatchRename": "Batch rename",
      "remoteFiles.batchRenameTitle": "Batch rename",
      "remoteFiles.batchFind": "Find",
      "remoteFiles.batchReplace": "Replace with",
      "remoteFiles.batchPrefix": "Prefix",
      "remoteFiles.batchSuffix": "Suffix (before extension)",
      "remoteFiles.batchPreview": "Preview",
      "remoteFiles.archiveTitle": "Archive contents",
      "remoteFiles.menuDownloadFolder": "Download folder",
      "remoteFiles.showHidden": "Show hidden",
      "remoteFiles.hideHidden": "Hide hidden",
      "remoteFiles.selectionCount": "{n} items",
      "remoteFiles.statusItems": "{n} items",
      "remoteFiles.clearSelection": "Clear selection",
      "remoteFiles.newFolderTitle": "New folder",
      "remoteFiles.newFileTitle": "New file",
      "remoteFiles.deleteTitle": "Delete",
      "remoteFiles.deleteConfirm": "Permanently delete {n} item(s); this cannot be undone:",
      "remoteFiles.deleteAction": "Delete",
      "remoteFiles.checksumTitle": "SHA-256",
      "remoteFiles.checksumAlgorithm": "SHA-256",
      "remoteFiles.checksumComputing": "Computing checksum…",
      "remoteFiles.checksumPending": "Preparing…",
      "remoteFiles.checksumAction": "Compute checksum",
      "remoteFiles.checksumRecompute": "Recompute",
      "remoteFiles.checksumCopy": "Copy checksum",
      "remoteFiles.pasteEmpty": "Clipboard is empty",
      "remoteFiles.pasteDone": "Pasted",
      "remoteFiles.duplicateDone": "Duplicate created",
      "remoteFiles.downloadFolderBusy": "Packing folder…",
      "remoteFiles.detailsTitle": "File details",
      "remoteFiles.detailsName": "Name",
      "remoteFiles.detailsType": "Type",
      "remoteFiles.detailsPath": "Path",
      "remoteFiles.detailsPermissions": "Permissions",
      "remoteFiles.detailsNumericMode": "Octal mode",
      "remoteFiles.detailsOwner": "Owner",
      "remoteFiles.detailsGroup": "Group",
      "remoteFiles.detailsLinks": "Hard links",
      "remoteFiles.detailsSize": "Size",
      "remoteFiles.detailsModified": "Modified",
      "remoteFiles.detailsTarget": "Target",
      "remoteFiles.detailsClose": "Close",
      "remoteFiles.close": "Close",
      "remoteFiles.previous": "Previous",
      "remoteFiles.next": "Next",
      "remoteFiles.quickLookHint": "← → switch · Esc close",
      "remoteFiles.detailsCopy": "Copy path",
      "remoteFiles.detailsCopied": "Copied",
      "remoteFiles.renameTitle": "Rename",
      "remoteFiles.renameLabel": "New name",
      "remoteFiles.renameHint": "Changes only the name in this folder.",
      "remoteFiles.renameInlineHint": "Enter to confirm, Esc to cancel",
      "remoteFiles.renameInvalid": "A name is required and cannot contain / or ..",
      "remoteFiles.save": "Save",
      "remoteFiles.cancel": "Cancel",
      "remoteFiles.permissionsTitle": "Permissions and ownership",
      "remoteFiles.ownerLabel": "Owner",
      "remoteFiles.groupLabel": "Group",
      "remoteFiles.executeLabel": "Execute",
      "remoteFiles.executeOwner": "Owner",
      "remoteFiles.executeGroup": "Group",
      "remoteFiles.executeOther": "Other",
      "remoteFiles.modeLabel": "Current mode",
      "remoteFiles.ownerHint": "Changing owner or group usually requires remote root.",
      "remoteFiles.compressTitle": "Compress",
      "remoteFiles.compressFormat": "Format",
      "remoteFiles.compressName": "Archive name",
      "remoteFiles.compressAction": "Compress",
      "remoteFiles.compressBusy": "Compressing…",
      "remoteFiles.cancelOperation": "Cancel operation",
      "remoteFiles.operationElapsed": "Running · {n}s",
      "remoteFiles.extractTitle": "Extract",
      "remoteFiles.extractDestination": "Extract to",
      "remoteFiles.extractAction": "Extract",
      "remoteFiles.extractBusy": "Extracting…",
      "remoteFiles.extractHint": "Extracts into a new unique folder to avoid overwriting.",
      "remoteFiles.actionFailed": "Action failed",
      "remoteFiles.operationErrPermissionTitle": "Permission denied",
      "remoteFiles.operationErrPermissionHint": "The server rejected this operation; the target was not modified.",
      "remoteFiles.operationErrReadOnlyTitle": "Read-only filesystem",
      "remoteFiles.operationErrReadOnlyHint": "The server does not allow writes; the target was not modified.",
      "remoteFiles.operationErrAuthTitle": "Signed out",
      "remoteFiles.operationErrAuthHint": "Reconnect and try again.",
      "remoteFiles.operationErrNotFoundTitle": "File not found",
      "remoteFiles.operationErrNotFoundHint": "It may have been moved or deleted.",
      "remoteFiles.operationErrExistsTitle": "Target already exists",
      "remoteFiles.operationErrExistsHint": "Choose another name or directory and retry.",
      "remoteFiles.operationErrTimeoutTitle": "Operation timed out",
      "remoteFiles.operationErrTimeoutHint": "The connection timed out; try again.",
      "remoteFiles.operationErrDiskTitle": "No space left",
      "remoteFiles.operationErrDiskHint": "The remote disk is full.",
      "remoteFiles.operationErrUnsupportedTitle": "This connection does not support the operation",
      "remoteFiles.operationErrUnsupportedHint": "Check server capabilities or switch the connection mode.",
      "remoteFiles.operationErrOfflineTitle": "Connection lost",
      "remoteFiles.operationErrOfflineHint": "Check SSH and try again.",
      "remoteFiles.operationErrLocalWriteTitle": "Local write failed",
      "remoteFiles.operationErrLocalWriteHint": "Check the local save location.",
      "remoteFiles.operationErrServerTitle": "The server rejected the operation",
      "remoteFiles.operationErrServerHint": "The server returned an SFTP Failure; the target was not modified.",
      "remoteFiles.operationErrRuntimeTitle": "Operation did not complete",
      "remoteFiles.operationErrRuntimeHint": "The client failed; open technical details.",
      "remoteFiles.operationErrUnknownTitle": "Operation did not complete",
      "remoteFiles.operationErrUnknownHint": "Open technical details for the error code and raw error.",
      "remoteFiles.fileAccessLabel": "Access",
      "remoteFiles.errorCodeLabel": "Error code",
      "remoteFiles.errorStageLabel": "Stage",
      "remoteFiles.operationLabel": "Operation",
      "remoteFiles.operationOther": "File operation",
      "remoteFiles.operationRename": "Rename",
      "remoteFiles.operationDelete": "Delete",
      "remoteFiles.operationCreate": "Create",
      "remoteFiles.operationPermissions": "Change permissions",
      "remoteFiles.operationOwner": "Change owner",
      "remoteFiles.operationCompress": "Compress",
      "remoteFiles.operationExtract": "Extract",
      "remoteFiles.operationChecksum": "Checksum",
      "remoteFiles.operationCopy": "Copy",
      "remoteFiles.operationMove": "Move",
      "remoteFiles.operationUpload": "Upload",
      "remoteFiles.operationDownload": "Download",
      "remoteFiles.operationTerminal": "Open terminal",
      "remoteFiles.operationArchive": "Read archive",
      "remoteFiles.operationTransfer": "Transfer",
      "remoteFiles.typeDirectory": "Folder",
      "remoteFiles.typeFile": "File",
      "remoteFiles.transferSaved": "Saved",
      "remoteFiles.transferShow": "Show in Finder",
      "remoteFiles.streamUnsupported": "This browser cannot stream uploads",
      "remoteFiles.downloadStarted": "Handed to the browser",
      "remoteFiles.truncated": "Showing the first 2000 lines",
      "remoteFiles.readonly": "Read-only",
      "remoteFiles.offline": "The remote server is unavailable. Check the network or SSH service, then retry.",
      "remoteFiles.runtime": "The SSH connection runtime is not ready. Fully quit and reopen DSH, then retry.",
      "remoteFiles.tabError": "Failed to load remote files",
      "remoteFiles.tabErrorDesc": "Something went wrong while rendering. Reload to try again.",
      "remoteFiles.offlineTitle": "Cannot reach the remote server",
      "remoteFiles.offlineDesc": "The connection was interrupted. Check the network or SSH service, then retry.",
      "remoteFiles.runtimeTitle": "SSH runtime is not ready",
      "remoteFiles.runtimeDesc": "Fully quit and reopen DSH, then retry.",
      "remoteFiles.localTitle": "This session is not a remote workspace",
      "remoteFiles.localDesc": "Open a remote session from the workspace list on the left, then come back here.",
      "remoteFiles.connecting": "Connecting to the remote host…",
      "remoteFiles.previewLoadingPdf": "Loading PDF…",
      "remoteFiles.previewLoadingSheet": "Loading spreadsheet…",
      "remoteFiles.previewLoadingDocument": "Loading document…",
      "remoteFiles.previewLoadingSlides": "Loading presentation…",
      "remoteFiles.previewLoadingImage": "Loading image…",
      "remoteFiles.previewLoadingText": "Reading file…",
      "remoteFiles.readErrorTitle": "Cannot read {name}",
      "remoteFiles.readErrorDesc": "The connection was interrupted, or the file is temporarily unreadable.",
      "remoteFiles.officeConverting": "Loading Office document…",
      "remoteFiles.officeFailedTitle": "Office conversion failed",
      "remoteFiles.officeFailed": "This Office file could not be converted.",
      "remoteFiles.officeUnavailable": "No Office conversion engine is available in this environment (LibreOffice/WASM is not installed).",
      "remoteFiles.officeTimeout": "The Office conversion timed out; try again.",
      "remoteFiles.officeTooLarge": "The file is too large to convert for preview; download it and open it locally.",
      "remoteFiles.officeInvalid": "The file format is not recognized or the document is corrupt.",
      "remoteFiles.officeBusy": "The conversion queue is busy; try again shortly.",
      "remoteFiles.officeChanged": "The file changed during conversion; try again.",
      "remoteFiles.officeMissingFonts": "Missing fonts: {fonts}",
      "remoteFiles.officeRetry": "Retry conversion",
      "remoteFiles.csvTruncated": "Too many rows/columns; only the first part is shown.",
      "remoteFiles.csvEmpty": "The file has no table content to show.",
      "remoteFiles.previewUnsupportedTitle": "This file type cannot be previewed",
      "remoteFiles.previewUnsupportedDesc": "Binary, audio/video, and archive files are not previewable here. Download the file to open it locally.",
      "remoteFiles.previewTooLargeTitle": "File too large to preview",
      "remoteFiles.previewTooLargeDesc": "The file exceeds the preview size limit. Download it to open it locally.",
      "remoteFiles.previewNotFileTitle": "Not a regular file",
      "remoteFiles.previewNotFileDesc": "FIFOs, devices, and other special files cannot be previewed.",
      "remoteFiles.details": "Technical details",
      "remoteFiles.reload": "Reload",
      "remoteFiles.renderFallback": "Rendering failed, showing plain text",
      "remoteFiles.renderTruncated": "Showing the first {count} lines",
      "field.auth": "Authentication",
      "field.authKey": "SSH key",
      "field.authPassword": "Password",
      "field.keyPath": "Private key path",
      "field.keyPathPh": "e.g. ~/.ssh/id_ed25519",
      "field.password": "Login password",
      "field.passwordPh": "Enter the login password",
      "passwordSet": "Saved (empty keeps it)",
      "err.required": "Required",
      "err.noSpaces": "No spaces allowed",
      "err.range": "Port must be 1–65535",
      "err.tooLong": "At most 40 characters",
      "err.controlChars": "Contains invalid control characters",
      "err.conflict": "This host was changed elsewhere. Reload and try again.",
      "field.proxyJump": "Jump host (ProxyJump)",
      "field.proxyJumpNone": "Direct connection",
      "field.proxyJumpHint": "Use another configured host as a jump box; that host may itself have a jump host for multi-hop chains.",
      "field.proxyCommand": "ProxyCommand (optional)",
      "field.proxyCommandHint": "Runs through /bin/sh on this machine, supports %h/%p/%r; ProxyJump wins when both are set.",
      "detectJumpMissing": "Jump host “{alias}” is not imported yet — import it first",
      "detectJumpPending": "{count} host(s) still need their jump host imported",
      "hostsCount": "{count} host(s)",
      "searchPh": "Search name, address or user",
      "scan": "Scan",
      "importTitle": "Import from ~/.ssh/config",
      "importHint": "VS Code Remote-SSH reads the same file; user, port and key path come along.",
      "importFooter": "Entries without a user need manual entry",
      "importAllCount": "Import all ({count})",
      "noMatch": "No hosts match “{q}”",
      "emptyTitle": "No SSH connections yet",
      "emptyAdd": "New connection",
      "emptyImport": "Import existing hosts",
      "detectImport": "Import",
      "detectScanning": "Scanning…",
      "detectImporting": "Importing…",
      "detectNoUser": "no user set",
      "loading": "Loading…",
      "loadError": "Couldn’t load config. Please try again.",
      "saveError": "Failed to save. Please retry.",
      "deleteError": "Failed to remove. Please retry.",
      "unavailable": "Config unavailable — check that the add-on is enabled.",
      "testDone": "Tested",
      "saved": "Saved",
      "empty.first": "Create a connection, or import existing hosts from ~/.ssh/config. Connections can live in folders.",
      "mountFail": "Remote service mount failed",
      "notReady": "Remote service not ready",
      "remoteResolveError": "the remote returned an error",
      "trust.title": "Trust this host?",
      "trust.intro": "This is the first time you connect to {host} and its identity can't be confirmed. Verify the host key fingerprint below before trusting it:",
      "trust.host": "Host",
      "trust.keyType": "Key type",
      "trust.fingerprint": "Fingerprint",
      "trust.copy": "Copy",
      "trust.copied": "Copied",
      "trust.trust": "Trust & save",
      "trust.trusting": "Saving…",
      "trust.cancel": "Cancel",
      "trust.error": "Failed to save",
      "deleting": "Deleting…",
      "field.authAgent": "SSH Agent",
      "field.passwordKeep": "Saved; leave blank to keep",
      "conn.statAll": "All connections",
      "conn.statOk": "Recently passed",
      "conn.statUntested": "Not tested",
      "conn.statFolders": "Folders",
      "conn.folders": "Folders",
      "conn.allConnections": "All connections",
      "conn.count": "{count} SSH connections",
      "conn.emptyUngrouped": "No ungrouped SSH connections yet",
      "conn.noStatusMatch": "No SSH connections match the current filters",
      "conn.clearFilters": "Clear filters",
      "conn.searchPh": "Search connection name, host address or user…",
      "conn.filterAll": "All statuses",
      "conn.filterTested": "Recently passed",
      "conn.filterUntested": "Not tested",
      "conn.filterFailed": "Recently failed",
      "conn.grid": "Card view",
      "conn.list": "List view",
      "conn.lastSuccess": "Last test passed",
      "conn.lastSuccessNoSftp": "Connected · SFTP unavailable",
      "conn.lastFail": "Last test failed",
      "conn.neverTested": "Not tested yet",
      "conn.time.justNow": "just now",
      "conn.time.minutesAgo": "{n} min ago",
      "conn.time.hoursAgo": "{n} h ago",
      "conn.time.yesterday": "yesterday",
      "conn.time.daysAgo": "{n} d ago",
      "conn.viaJump": "Jump host",
      "conn.testTitle": "Test SSH Connection",
      "conn.testSubtitle": "Check reachability, authentication and SFTP capability.",
      "conn.testSuccess": "Test passed",
      "conn.testWarn": "Connected · SFTP unavailable",
      "conn.testFailed": "Test failed",
      "conn.testing": "Testing…",
      "conn.testInProgress": "Connecting to the server…",
      "conn.retest": "Test again",
      "conn.totalTime": "Total: {ms} ms",
      "conn.authMode": "Authentication",
      "conn.folder": "Folder",
      "conn.target": "Test target",
      "conn.targetValue": "SSH connection + SFTP",
      "conn.timeout": "Connect timeout",
      "conn.successTitle": "SSH connection test passed",
      "conn.successBody": "The server is reachable, authentication succeeded, and the SFTP subsystem is available.",
      "conn.successNoSftp": "SSH and authentication succeeded, but SFTP is unavailable; file features will fall back to exec.",
      "conn.sftpTimeout": "The SFTP probe did not respond within its time limit and was skipped; file features will fall back to exec. Try again later.",
      "conn.unknownError": "Connection failed. Check the address, port and credentials.",
      "conn.errorHint": "Check the user name, password, private key or server authentication policy (password login, source-IP restrictions, etc.).",
      "conn.fail.tcp": "TCP connection failed",
      "conn.fail.handshake": "SSH handshake failed",
      "conn.fail.hostkey": "Host key verification failed",
      "conn.fail.auth": "Authentication failed",
      "conn.fail.exec": "Remote command failed",
      "conn.fail.sftp": "SFTP subsystem unavailable",
      "conn.step.tcp": "TCP network",
      "conn.step.tcpDesc": "Connect to the server's SSH port",
      "conn.step.handshake": "SSH handshake",
      "conn.step.handshakeDesc": "Negotiate protocol version, ciphers and session parameters",
      "conn.step.hostkey": "Host key verification",
      "conn.step.hostkeyDesc": "Verify the server identity fingerprint",
      "conn.step.auth": "User authentication",
      "conn.step.authDesc": "Verify the user name and credentials",
      "conn.step.exec": "Remote command",
      "conn.step.execDesc": "Confirm the account can execute a remote command",
      "conn.step.sftp": "SFTP subsystem",
      "conn.step.sftpDesc": "Confirm the remote file subsystem is available",
      "conn.step.ok": "Passed",
      "conn.step.failed": "Failed",
      "conn.step.warning": "Unavailable",
      "conn.step.running": "Running",
      "conn.step.pending": "Waiting",
      "conn.step.skipped": "Skipped",
      "conn.deleteTitle": "Delete SSH Connection",
      "conn.deleteSubtitle": "Check the linked remote workspaces before removing this connection.",
      "conn.loadingWorkspaces": "Checking linked remote workspaces…",
      "conn.loadWorkspacesFailed": "Could not check linked remote workspaces; deletion is disabled to avoid an uninformed removal.",
      "conn.retryWorkspaces": "Retry check",
      "conn.deleteInUse": "This connection is used by {n} remote workspace(s)",
      "conn.deleteInUseBody": "After deletion these workspaces lose this SSH connection and cannot use Agent remote operations, SFTP or the SSH terminal. Workspace records and remote directory information are kept, and another SSH connection can be bound later.",
      "conn.affected": "Affected",
      "conn.noAffected": "No remote workspace uses this connection; it can be removed safely.",
      "conn.deleteNote": "Deleting the SSH connection does not delete remote workspaces or any file on the server.",
      "conn.deleteConfirmCheck": "I understand that {n} workspace(s) will temporarily lose this SSH connection.",
      "conn.deleteConfirm": "Delete connection",
      "conn.editorSubtitle": "Add a remote server and configure its connection and authentication.",
      "conn.createConnection": "Create connection",
      "conn.advancedShow": "Show",
      "conn.advancedHide": "Hide",
      "conn.newTitle": "New SSH Connection",
      "conn.editTitle": "Edit SSH Connection",
      "conn.editorSections": "Connection settings sections",
      "conn.section.basic": "Basic information",
      "conn.section.auth": "Authentication",
      "conn.section.advanced": "Advanced",
      "conn.passwordHint": "Credentials are stored in the local profile as before, unencrypted; key authentication is recommended.",
      "conn.keyHint": "Only the key path is stored, never the key itself; SSH Agent needs no path.",
      "conn.agentTitle": "Use SSH Agent",
      "conn.agentHint": "No key path is stored; connections use the local ssh-agent or a default key under ~/.ssh.",
      "conn.rememberAuth": "Credentials are stored in the local profile",
      "upToDate": "Up to date",
      "updateAvailable": "Update available: v{version}",
    };
    // directoryFlow occupant locale (new namespace workspace.ssh)
    var SSH_ZH = {
      "title": "选择工作区目录",
      "intro": "选择本机或某台远程主机上的目录作为工作区。",
      "scopeA": "命令与文件在",
      "scopeRemote": "所选机器",
      "scopeB": "上执行；技能脚本与 MCP 工具在",
      "scopeLocal": "本机",
      "scopeC": "执行。",
      "tab.local": "本机",
      "tab.remote": "远程主机",
      "local.home": "主目录",
      "local.up": "上一级",
      "local.open": "打开",
      "local.newFolder": "新建文件夹",
      "local.folderName": "文件夹名",
      "local.create": "创建",
      "local.loading": "正在加载…",
      "local.empty": "此文件夹为空",
      "local.loadFailed": "无法读取此文件夹",
      "local.createFailed": "无法新建文件夹",
      "colName": "名称",
      "colModified": "修改时间",
      "colPermissions": "权限",
      "colOwner": "所有者",
      "local.nativeTitle": "选择本机文件夹",
      "local.nativeHint": "当前环境不支持在应用内浏览目录，将打开系统文件夹选择器。",
      "local.nativeAgain": "重新选择…",
      "local.nativePick": "选择本机文件夹…",
      "host": "主机",
      "hostPh": "选择主机…",
      "noHosts": "还没有可用主机。请先到左侧栏「SSH 连接」添加一台。",
      "home": "主目录",
      "pathLabel": "远端目录路径",
      "pathPh": "绝对路径或 ~/路径",
      "pathEmpty": "请输入目录路径，例如 /home/me/project",
      "pathAbsolute": "请输入以 / 开头的完整路径，或使用 ~/ 开头的路径",
      "pathInvalid": "路径中包含不可见的控制字符，请重新复制或输入",
      "pathHomeUnknown": "还没有取得这台主机的主目录，请输入以 / 开头的完整路径",
      "pickerErr.title.browse": "无法打开文件夹",
      "pickerErr.title.home": "无法确定主目录",
      "pickerErr.title.hosts": "无法读取主机列表",
      "pickerErr.title.create": "无法新建文件夹",
      "pickerErr.title.adopt": "无法将此文件夹设为工作区",
      "pickerErr.target": "目标位置：",
      "pickerErr.technical": "技术信息",
      "pickerErr.homeAbsolute": "也可以直接在上方填写以 / 开头的完整路径继续。",
      "pickerErr.kind.notFound.reason": "服务器上找不到这个文件夹。",
      "pickerErr.kind.notFound.hint": "请检查路径拼写和大小写，或点「主目录」重新选择。",
      "pickerErr.kind.notDirectory.reason": "这个路径指向文件或其他内容，不是文件夹。",
      "pickerErr.kind.notDirectory.hint": "请改填它所在的文件夹路径。",
      "pickerErr.kind.permission.reason": "当前 SSH 账号没有权限读取这个文件夹。",
      "pickerErr.kind.permission.hint": "需要该文件夹的读取权限，以及进入上级目录的权限。请换用有权限的账号，或请管理员调整权限。",
      "pickerErr.kind.auth.reason": "连接主机时 SSH 登录失败，尚未开始读取文件夹。",
      "pickerErr.kind.auth.hint": "请在左侧栏的「SSH 连接」中检查用户名、密码或密钥，然后重试。",
      "pickerErr.kind.hostKey.reason": "服务器返回的主机密钥与之前保存的不一致，已停止连接。",
      "pickerErr.kind.hostKey.hint": "请先确认服务器是否重装过系统或更换过密钥；确认安全后再更新信任记录。",
      "pickerErr.kind.timeout.reason": "主机没有及时响应。",
      "pickerErr.kind.timeout.hint": "请检查网络或稍后重试。",
      "pickerErr.kind.connection.reason": "无法连接到主机，文件夹尚未打开。",
      "pickerErr.kind.connection.hint": "请检查主机地址、端口、网络或代理设置，然后重试。",
      "pickerErr.kind.limit.reason": "这台主机的 SSH 连接数已达到上限。",
      "pickerErr.kind.limit.hint": "关闭一些远程会话或终端后重试。",
      "pickerErr.kind.unsupported.reason": "已连接主机，但服务器不支持浏览目录。",
      "pickerErr.kind.unsupported.hint": "请联系管理员确认服务器允许 SFTP 或远程命令执行。",
      "pickerErr.kind.tooLong.reason": "路径太长，服务器无法打开。",
      "pickerErr.kind.tooLong.hint": "请缩短路径，或进入上级目录后再选择。",
      "pickerErr.kind.loop.reason": "路径中的符号链接形成了循环，无法打开。",
      "pickerErr.kind.loop.hint": "请检查链接指向，或改用其他路径。",
      "pickerErr.kind.exists.reason": "这个位置已经有同名文件或文件夹。",
      "pickerErr.kind.exists.hint": "请换一个名称。",
      "pickerErr.kind.diskFull.reason": "服务器磁盘空间不足。",
      "pickerErr.kind.diskFull.hint": "请释放空间或联系管理员后重试。",
      "pickerErr.kind.readOnly.reason": "服务器上的这个位置是只读的。",
      "pickerErr.kind.readOnly.hint": "请选择可写入的位置，或请管理员调整权限。",
      "pickerErr.kind.server.reason": "服务器没有完成这次请求。",
      "pickerErr.kind.server.hint": "请稍后重试；如果仍然失败，请把技术信息发给管理员。",
      "pickerErr.kind.invalid.reason": "服务器返回的结果不完整，无法继续。",
      "pickerErr.kind.invalid.hint": "请重试；如果问题持续，请把技术信息发给管理员。",
      "pickerErr.kind.unknown.reason": "主机返回了一个无法识别的错误。",
      "pickerErr.kind.unknown.hint": "请检查路径、账号权限和 SSH 连接，或稍后重试。",
      "back": "返回",
      "retry": "重试",
      "use": "使用当前目录",
      "using": "正在准备…",
      "creating": "正在创建…",
      "cancel": "取消",
      "loading": "正在加载…",
      "emptyDir": "此文件夹为空",
      "filterPh": "筛选当前目录…",
      "filterClear": "清空筛选",
      "filterNone": "没有匹配项：{query}",
      "placeholderFailed": "无法连接到此目录",
      "select.remote.emptyCTA": "去添加主机",
      "capHint": "此工作区的命令与文件在 {host} 上执行；技能脚本与 MCP 工具在本机执行。",
      "trust.title": "信任此主机？",
      "trust.intro": "首次连接 {host}，无法确认其真实身份。请核对下面的主机密钥指纹，确认无误后再信任：",
      "trust.host": "主机",
      "trust.keyType": "密钥类型",
      "trust.fingerprint": "密钥指纹",
      "trust.copy": "复制",
      "trust.copied": "已复制",
      "trust.trust": "信任并保存",
      "trust.trusting": "正在保存…",
      "trust.cancel": "取消",
      "trust.error": "保存失败",
      "presence.online": "SSH 在线",
      "presence.offline": "SSH 离线",
    };
    var SSH_EN = {
      "title": "Select Workspace Directory",
      "intro": "Pick a folder on this machine or on a remote host as the workspace.",
      "scopeA": "Commands and files run on ",
      "scopeRemote": "the selected machine",
      "scopeB": "; skill scripts and MCP tools run on ",
      "scopeLocal": "this machine",
      "scopeC": ".",
      "tab.local": "This machine",
      "tab.remote": "Remote host",
      "local.home": "Home",
      "local.up": "Parent",
      "local.open": "Open",
      "local.newFolder": "New folder",
      "local.folderName": "Folder name",
      "local.create": "Create",
      "local.loading": "Loading…",
      "local.empty": "This folder is empty",
      "local.loadFailed": "Couldn’t read this folder",
      "local.createFailed": "Couldn’t create folder",
      "colName": "Name",
      "colModified": "Modified time",
      "colPermissions": "Permissions",
      "colOwner": "Owner",
      "local.nativeTitle": "Choose a local folder",
      "local.nativeHint": "In-app browsing isn’t available here; the system folder picker will open instead.",
      "local.nativeAgain": "Choose again…",
      "local.nativePick": "Choose a local folder…",
      "host": "Host",
      "hostPh": "Select a host…",
      "noHosts": "No hosts configured. Add one under SSH connections in the left sidebar first.",
      "home": "Home",
      "pathLabel": "Remote directory path",
      "pathPh": "An absolute path or ~/path",
      "pathEmpty": "Enter a folder path, for example /home/me/project",
      "pathAbsolute": "Enter a full path starting with /, or a path starting with ~/",
      "pathInvalid": "The path contains invisible control characters. Paste or type it again.",
      "pathHomeUnknown": "This host’s home directory isn’t known yet. Enter a full path starting with /.",
      "pickerErr.title.browse": "Couldn’t open this folder",
      "pickerErr.title.home": "Couldn’t determine the home directory",
      "pickerErr.title.hosts": "Couldn’t load hosts",
      "pickerErr.title.create": "Couldn’t create the folder",
      "pickerErr.title.adopt": "Couldn’t use this folder as a workspace",
      "pickerErr.target": "Location: ",
      "pickerErr.technical": "Technical details",
      "pickerErr.homeAbsolute": "You can also enter a full path starting with / above and continue.",
      "pickerErr.kind.notFound.reason": "The server can’t find this folder.",
      "pickerErr.kind.notFound.hint": "Check the spelling and capitalization, or use Home to choose again.",
      "pickerErr.kind.notDirectory.reason": "This path points to a file or another non-folder item.",
      "pickerErr.kind.notDirectory.hint": "Choose the folder that contains it instead.",
      "pickerErr.kind.permission.reason": "The current SSH account doesn’t have permission to read this folder.",
      "pickerErr.kind.permission.hint": "It needs read access to the folder and permission to enter its parent folders. Use an account with access, or ask an administrator to adjust the permissions.",
      "pickerErr.kind.auth.reason": "SSH sign-in failed while connecting to the host; folder access hasn’t started.",
      "pickerErr.kind.auth.hint": "Check the username, password, or key in SSH Connections in the left sidebar, then try again.",
      "pickerErr.kind.hostKey.reason": "The host key returned by the server doesn’t match the saved key, so the connection stopped.",
      "pickerErr.kind.hostKey.hint": "First confirm whether the server was reinstalled or its key changed. Update the trusted key only after you’re sure it’s safe.",
      "pickerErr.kind.timeout.reason": "The host didn’t respond in time.",
      "pickerErr.kind.timeout.hint": "Check your network or try again later.",
      "pickerErr.kind.connection.reason": "Couldn’t connect to the host; the folder hasn’t opened.",
      "pickerErr.kind.connection.hint": "Check the host address, port, network, or proxy settings, then try again.",
      "pickerErr.kind.limit.reason": "This host has reached its SSH connection limit.",
      "pickerErr.kind.limit.hint": "Close some remote sessions or terminals, then try again.",
      "pickerErr.kind.unsupported.reason": "The host is connected but doesn’t support browsing folders.",
      "pickerErr.kind.unsupported.hint": "Ask an administrator to confirm that SFTP or remote command execution is allowed.",
      "pickerErr.kind.tooLong.reason": "The path is too long for the server to open.",
      "pickerErr.kind.tooLong.hint": "Shorten the path or enter a parent folder first.",
      "pickerErr.kind.loop.reason": "Symbolic links in this path form a loop, so it can’t be opened.",
      "pickerErr.kind.loop.hint": "Check where the links point or use another path.",
      "pickerErr.kind.exists.reason": "A file or folder with that name already exists here.",
      "pickerErr.kind.exists.hint": "Choose a different name.",
      "pickerErr.kind.diskFull.reason": "The server is out of disk space.",
      "pickerErr.kind.diskFull.hint": "Free some space or ask an administrator, then try again.",
      "pickerErr.kind.readOnly.reason": "This location on the server is read-only.",
      "pickerErr.kind.readOnly.hint": "Choose a writable location or ask an administrator to adjust its permissions.",
      "pickerErr.kind.server.reason": "The server didn’t complete the request.",
      "pickerErr.kind.server.hint": "Try again later. If it keeps failing, send the technical details to an administrator.",
      "pickerErr.kind.invalid.reason": "The server returned an incomplete result, so the action couldn’t continue.",
      "pickerErr.kind.invalid.hint": "Try again; if the problem continues, send the technical details to an administrator.",
      "pickerErr.kind.unknown.reason": "The host returned an error we don’t recognize.",
      "pickerErr.kind.unknown.hint": "Check the path, account permissions, and SSH connection, or try again later.",
      "back": "Back",
      "retry": "Retry",
      "use": "Use this folder",
      "using": "Preparing…",
      "creating": "Creating…",
      "cancel": "Cancel",
      "loading": "Loading…",
      "emptyDir": "This folder is empty",
      "filterPh": "Filter this folder…",
      "filterClear": "Clear filter",
      "filterNone": "No match for \u201c{query}\u201d",
      "placeholderFailed": "Couldn’t connect to this folder",
      "select.remote.emptyCTA": "Add a host",
      "capHint": "Commands and files in this workspace run on {host}; skill scripts and MCP tools run on this machine.",
      "trust.title": "Trust this host?",
      "trust.intro": "This is the first time you connect to {host} and its identity can't be confirmed. Verify the host key fingerprint below before trusting it:",
      "trust.host": "Host",
      "trust.keyType": "Key type",
      "trust.fingerprint": "Fingerprint",
      "trust.copy": "Copy",
      "trust.copied": "Copied",
      "trust.trust": "Trust & save",
      "trust.trusting": "Saving…",
      "trust.cancel": "Cancel",
      "trust.error": "Failed to save",
      "presence.online": "SSH online",
      "presence.offline": "SSH offline",
    };

    // ---------- pure model helpers (inline copy of lib/hosts-model.js) ----------
    // Canonical copy lives in packages/dsh-ssh/lib/hosts-model.js (node-tested).
    // Host-only helpers intentionally NOT duplicated here: mergeTestConfig,
    // mergeHostPatch, validateHostConfig, redactHosts, hostsSecretsList.
    var MAX_FOLDER_NAME = 40;
    var MAX_FOLDER_ID_LENGTH = 128;
    var CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
    function normalizePort(value) {
      if (value === '' || value === null || value === undefined) return null;
      var n = Number(value);
      if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
      return n;
    }
    function validateHostForm(form, options) {
      var errors = {};
      var name = String(form && form.name != null ? form.name : '').trim();
      var host = String(form && form.host != null ? form.host : '').trim();
      var user = String(form && form.user != null ? form.user : '').trim();
      var authType = form && form.authType === 'password' ? 'password'
        : form && form.authType === 'agent' ? 'agent' : 'key';
      var privateKeyPath = String(form && form.privateKeyPath != null ? form.privateKeyPath : '').trim();
      var newPassword = String(form && form.newPassword != null ? form.newPassword : '').trim();
      var hasStoredPassword = !!(options && options.hasStoredPassword === true);
      var folderId = String(form && form.folderId != null ? form.folderId : '').trim();
      var port = normalizePort(form && form.port);
      if (!name) errors.name = 'required';
      if (!host) errors.host = 'required';
      else if (host.includes(' ')) errors.host = 'noSpaces';
      if (form && form.port !== undefined && form.port !== null && form.port !== '' && port === null) errors.port = 'range';
      if (!user) errors.user = 'required';
      if (authType === 'password' && newPassword === '' && !hasStoredPassword) errors.newPassword = 'passwordRequired';
      if (authType === 'key' && privateKeyPath === '') errors.privateKeyPath = 'keyRequired';
      if (folderId.length > MAX_FOLDER_ID_LENGTH) errors.folderId = 'tooLong';
      else if (CONTROL_CHARS.test(folderId)) errors.folderId = 'controlChars';
      if (Object.keys(errors).length > 0) return { ok: false, errors: errors };
      return { ok: true, value: { name: name, host: host, port: port, user: user, authType: authType, privateKeyPath: privateKeyPath, folderId: folderId } };
    }
    function displayHostTitle(host) {
      var name = host && host.name && String(host.name).trim() ? String(host.name).trim() : '';
      var id = host && host.id ? String(host.id) : '';
      var hostPart = host && host.host ? String(host.host) : '';
      return name || (hostPart ? hostPart + (id ? ' (' + id + ')' : '') : id || '(unnamed)');
    }
    function remoteHostPickerLabel(host, folders) {
      var title = displayHostTitle(host);
      var folder = host && host.folderId ? folderPath(folders, host.folderId) : '';
      return { title: title, folder: folder, label: title + (folder ? ' · ' + folder : '') };
    }
    function displayAuthType(host) {
      return host && host.auth && host.auth.type === 'password' ? 'password' : 'key';
    }
    function displayAuthMode(host) {
      if (host && host.auth && host.auth.type === 'password') return 'password';
      if (host && host.auth && host.auth.type === 'key'
        && String(host.auth.privateKeyPath != null ? host.auth.privateKeyPath : '').trim() !== '') return 'key';
      return 'agent';
    }
    // Display-only masking for the host list: keep the first and last dot-segment and
    // replace every middle segment with "***" (e.g. 203.***.***.113). Storage and
    // connection use the full host value; only this list rendering is redacted.
    function maskHostAddress(addr) {
      var s = String(addr == null ? '' : addr);
      var parts = s.split('.');
      if (parts.length <= 2) return s;
      var out = [parts[0]];
      for (var i = 1; i < parts.length - 1; i++) out.push('***');
      out.push(parts[parts.length - 1]);
      return out.join('.');
    }
    function buildHostConfig(form, existingId, newPassword) {
      var password = String(newPassword != null ? newPassword : '').trim();
      var auth = form && form.authType === 'password'
        ? (password ? { type: 'password', password: password } : { type: 'password' })
        : { type: 'key' };
      if (form && form.authType === 'agent') {
        // Explicit clear: the server merges a missing path from the stored host,
        // so an Agent selection must send privateKeyPath:'' rather than omit it.
        auth.privateKeyPath = '';
      } else if (form && form.authType === 'key') {
        var keyPath = String(form.privateKeyPath != null ? form.privateKeyPath : '').trim();
        if (keyPath) auth.privateKeyPath = keyPath;
      }
      var cfg = {
        id: existingId != null ? existingId : newHostId(),
        name: String(form && form.name != null ? form.name : '').trim(),
        host: String(form && form.host != null ? form.host : '').trim(),
        port: normalizePort(form && form.port) != null ? normalizePort(form && form.port) : 22,
        user: String(form && form.user != null ? form.user : '').trim(),
        auth: auth,
      };
      var folderId = String(form && form.folderId != null ? form.folderId : '').trim();
      if (folderId) cfg.folderId = folderId;
      if (form && form.knownHostsPath != null && String(form.knownHostsPath).trim()) cfg.knownHostsPath = String(form.knownHostsPath).trim();
      // proxyJump / proxyCommand are sent even when empty: mergeHostPatch reads an
      // explicit '' as "clear this field", while a missing key means "keep the stored
      // value" (partial patches). Omitting them here made clearing a jump host
      // impossible — save silently kept the old one.
      if (form) cfg.proxyJump = String(form.proxyJump != null ? form.proxyJump : '').trim();
      if (form) cfg.proxyCommand = String(form.proxyCommand != null ? form.proxyCommand : '').trim();
      if (form && form.connectTimeoutMs) cfg.connectTimeoutMs = Number(form.connectTimeoutMs);
      return cfg;
    }
    // Stable avatar tint index (mirrors src/hosts/model.js).
    function avatarIndexOf(id) {
      var text = String(id == null ? '' : id);
      var hash = 0;
      for (var i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
      return Math.abs(hash) % 5;
    }

    function newHostId() {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      return 'h-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    }
    function secretPathFor(hostId) {
      return ['hosts', String(hostId), 'auth', 'password'];
    }
    function isHostSecretSet(secrets, hostId) {
      if (!Array.isArray(secrets)) return false;
      var target = ['hosts', String(hostId), 'auth', 'password'];
      return secrets.some(function (s) {
        return s && s.set === true && Array.isArray(s.path)
          && s.path.length === target.length && s.path.every(function (p, i) { return p === target[i]; });
      });
    }
    function sortedHosts(hosts) {
      if (!hosts || typeof hosts !== 'object') return [];
      var list = [];
      for (var id in hosts) {
        if (!Object.prototype.hasOwnProperty.call(hosts, id)) continue;
        list.push(Object.assign({}, hosts[id], { id: String(hosts[id] && hosts[id].id != null ? hosts[id].id : id) }));
      }
      list.sort(function (a, b) {
        var an = displayHostTitle(a).toLowerCase();
        var bn = displayHostTitle(b).toLowerCase();
        return an < bn ? -1 : an > bn ? 1 : 0;
      });
      return list;
    }
    function folderArray(folders) {
      if (!folders) return [];
      if (Array.isArray(folders)) return folders.filter(function (f) { return f && typeof f === 'object'; });
      var out = [];
      for (var id in folders) {
        if (!Object.prototype.hasOwnProperty.call(folders, id)) continue;
        var f = folders[id];
        out.push(Object.assign({}, f && typeof f === 'object' ? f : {}, { id: String(f && f.id != null ? f.id : id) }));
      }
      return out;
    }
    function folderMapOf(folders) {
      var map = {};
      var list = folderArray(folders);
      for (var i = 0; i < list.length; i++) if (list[i] && list[i].id) map[String(list[i].id)] = list[i];
      return map;
    }
    function effectiveFolderParent(map, id) {
      var folder = map[id];
      if (!folder) return '';
      var parent = String(folder.parentId != null ? folder.parentId : '').trim();
      if (!parent) return '';
      if (!map[parent] || parent === id) return '';
      var cursor = parent;
      var guard = 0;
      var size = Object.keys(map).length;
      while (cursor && guard <= size) {
        if (cursor === id) return '';
        var current = map[cursor];
        if (!current) return '';
        cursor = String(current.parentId != null ? current.parentId : '').trim();
        guard += 1;
      }
      return parent;
    }
    function folderPath(folders, id) {
      var map = folderMapOf(folders);
      var names = [];
      var cursor = String(id != null ? id : '').trim();
      var guard = 0;
      var size = Object.keys(map).length;
      while (cursor && map[cursor] && guard <= size) {
        var name = String(map[cursor].name != null ? map[cursor].name : '').trim() || cursor;
        names.unshift(name);
        cursor = effectiveFolderParent(map, cursor);
        guard += 1;
      }
      return names.join(' / ');
    }
    function folderNameOf(folders, id) {
      var key = String(id != null ? id : '').trim();
      if (!key) return '';
      var folder = folders && folders[key];
      if (!folder) return '';
      return String(folder.name != null ? folder.name : '').trim() || key;
    }
    function folderAncestors(folders, id) {
      var map = folderMapOf(folders);
      var out = [];
      var cursor = String(id != null ? id : '').trim();
      var guard = 0;
      var size = Object.keys(map).length;
      while (cursor && map[cursor] && guard <= size) {
        out.push(cursor);
        cursor = effectiveFolderParent(map, cursor);
        guard += 1;
      }
      return out;
    }
    function isFolderSelfOrDescendant(folders, folderId, candidateId) {
      var id = String(folderId != null ? folderId : '').trim();
      var cursor = String(candidateId != null ? candidateId : '').trim();
      if (!id || !cursor) return false;
      var map = folderMapOf(folders);
      var guard = 0;
      var size = Object.keys(map).length;
      while (cursor && guard <= size) {
        if (cursor === id) return true;
        if (!map[cursor]) return false;
        cursor = effectiveFolderParent(map, cursor);
        guard += 1;
      }
      return false;
    }
    function canMoveFolder(folders, folderId, parentId) {
      var id = String(folderId != null ? folderId : '').trim();
      var parent = String(parentId != null ? parentId : '').trim();
      if (!id) return false;
      if (!parent) return true;
      var map = folderMapOf(folders);
      if (!map[parent]) return false;
      return !isFolderSelfOrDescendant(folders, id, parent);
    }
    function folderNameTaken(folders, parentId, name, exceptId) {
      var parent = String(parentId != null ? parentId : '').trim();
      var wanted = String(name != null ? name : '').trim().toLowerCase();
      if (!wanted) return false;
      var map = folderMapOf(folders);
      for (var id in map) {
        if (!Object.prototype.hasOwnProperty.call(map, id)) continue;
        if (exceptId && String(id) === String(exceptId)) continue;
        if (effectiveFolderParent(map, String(id)) !== parent) continue;
        if (String(map[id].name != null ? map[id].name : '').trim().toLowerCase() === wanted) return true;
      }
      return false;
    }
    function folderSubtreeIds(folders, id) {
      var rootId = String(id != null ? id : '').trim();
      var out = {};
      if (!rootId) return out;
      var map = folderMapOf(folders);
      if (!map[rootId]) return out;
      var queue = [rootId];
      while (queue.length > 0) {
        var current = queue.shift();
        if (out[current]) continue;
        out[current] = true;
        for (var fid in map) {
          if (!Object.prototype.hasOwnProperty.call(map, fid)) continue;
          if (effectiveFolderParent(map, String(fid)) === current) queue.push(String(fid));
        }
      }
      return out;
    }
    function folderDeleteSummary(folders, hosts, id) {
      var rootId = String(id != null ? id : '').trim();
      var ids = folderSubtreeIds(folders, rootId);
      var folderCount = 0;
      for (var fid in ids) if (Object.prototype.hasOwnProperty.call(ids, fid) && fid !== rootId) folderCount += 1;
      var list = Array.isArray(hosts) ? hosts : sortedHosts(hosts);
      var hostCount = 0;
      for (var i = 0; i < list.length; i++) {
        var folderId = String(list[i] && list[i].folderId != null ? list[i].folderId : '').trim();
        if (ids[folderId]) hostCount += 1;
      }
      return { folders: folderCount, hosts: hostCount };
    }
    function validateFolderForm(form) {
      var errors = {};
      var name = String(form && form.name != null ? form.name : '').trim();
      var parentId = String(form && form.parentId != null ? form.parentId : '').trim();
      if (!name) errors.name = 'required';
      else if (name.length > MAX_FOLDER_NAME) errors.name = 'tooLong';
      else if (CONTROL_CHARS.test(name)) errors.name = 'controlChars';
      if (parentId.length > MAX_FOLDER_ID_LENGTH) errors.parentId = 'tooLong';
      else if (CONTROL_CHARS.test(parentId)) errors.parentId = 'controlChars';
      if (Object.keys(errors).length > 0) return { ok: false, errors: errors };
      return { ok: true, value: { name: name, parentId: parentId } };
    }
    function newFolderId() {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      return 'f-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    }
    function buildHostTree(hosts, folders) {
      var map = folderMapOf(folders);
      var list = Array.isArray(hosts) ? hosts.filter(Boolean) : sortedHosts(hosts);
      var childFolders = {};
      var id;
      for (id in map) {
        if (!Object.prototype.hasOwnProperty.call(map, id)) continue;
        var parent = effectiveFolderParent(map, id);
        if (!childFolders[parent]) childFolders[parent] = [];
        childFolders[parent].push(map[id]);
      }
      var hostsByFolder = {};
      for (var i = 0; i < list.length; i++) {
        var host = list[i];
        var folderId = String(host && host.folderId != null ? host.folderId : '').trim();
        var target = folderId && map[folderId] ? folderId : '';
        if (!hostsByFolder[target]) hostsByFolder[target] = [];
        hostsByFolder[target].push(host);
      }
      var byName = function (a, b) {
        var an = String(a.name != null ? a.name : '').toLowerCase();
        var bn = String(b.name != null ? b.name : '').toLowerCase();
        return an < bn ? -1 : an > bn ? 1 : 0;
      };
      var byTitle = function (a, b) {
        var an = displayHostTitle(a).toLowerCase();
        var bn = displayHostTitle(b).toLowerCase();
        return an < bn ? -1 : an > bn ? 1 : 0;
      };
      var build = function (folder, depth) {
        var fid = String(folder.id);
        var children = [];
        var subs = (childFolders[fid] || []).slice().sort(byName);
        for (var j = 0; j < subs.length; j++) children.push(build(subs[j], depth + 1));
        var own = (hostsByFolder[fid] || []).slice().sort(byTitle);
        for (var k = 0; k < own.length; k++) children.push({ type: 'host', host: own[k], depth: depth + 1 });
        return { type: 'folder', id: fid, name: String(folder.name != null ? folder.name : '').trim() || fid, depth: depth, children: children };
      };
      var nodes = [];
      var roots = (childFolders[''] || []).slice().sort(byName);
      for (var r = 0; r < roots.length; r++) nodes.push(build(roots[r], 0));
      var rootHosts = (hostsByFolder[''] || []).slice().sort(byTitle);
      for (var h = 0; h < rootHosts.length; h++) nodes.push({ type: 'host', host: rootHosts[h], depth: 0 });
      return nodes;
    }
    function messageOf(error) {
      if (error && typeof error === 'object') {
        if (error.message) return String(error.message);
        if (error.code) return String(error.code);
      }
      return String(error);
    }

    // ---------- Typert client remote (inline copy of lib/typert-contribution.js) ----------
    // Client-side $mount REQUIRES strict codecs, and DSH 0.2 additionally requires
    // each strict codec to expose a real Zod create() factory (the client runtime
    // composes parameter objects with z.strictObject). Values are already validated
    // host-side (hosts-model.validateHostConfig + the domain schema + ssh-core) and
    // the gateway re-asserts JSON-safety on the wire, so z.any() is the passthrough.
    function strictCodec(typeSymbol) {
      return {
        mode: 'strict',
        typeSymbol: typeSymbol,
        jsonSchema: {},
        create: function () { return zod.z.any(); },
      };
    }
    function remoteDescriptor(method, params, resultType) {
      return {
        id: 'dsh-remote-workspace#ssh/' + method,
        service: 'ssh',
        namespace: 'ssh',
        method: method,
        invocation: { kind: 'direct' },
        parameters: params.map(function (name) {
          return { name: name, wire: name, source: 'json', codec: strictCodec('dsh-remote-workspace#' + name) };
        }),
        result: strictCodec('dsh-remote-workspace#' + resultType),
      };
    }
    var CLIENT_TYPERT_REMOTE = {
      package: 'dsh-remote-workspace',
      descriptors: [
        remoteDescriptor('testConnection', ['cfg'], 'TestConnectionResult'),
        remoteDescriptor('listHosts', [], 'ListHostsResult'),
        remoteDescriptor('saveHost', ['id', 'patch', 'revision'], 'SaveHostResult'),
        remoteDescriptor('deleteHost', ['id', 'revision'], 'DeleteHostResult'),
        remoteDescriptor('saveFolder', ['id', 'patch', 'revision'], 'SaveFolderResult'),
        remoteDescriptor('deleteFolder', ['id', 'revision'], 'DeleteFolderResult'),
        remoteDescriptor('moveNode', ['kind', 'id', 'parentId', 'revision'], 'MoveNodeResult'),
        remoteDescriptor('workspaceInfo', ['workspacePath'], 'WorkspaceInfoResult'),
        remoteDescriptor('readRemoteText', ['hostId', 'remotePath', 'offset', 'limit'], 'ReadRemoteTextResult'),
        remoteDescriptor('listRemoteDir', ['hostId', 'path'], 'ListRemoteDirResult'),
        remoteDescriptor('searchRemoteFiles', ['hostId', 'path', 'query'], 'SearchRemoteFilesResult'),
        remoteDescriptor('statRemote', ['hostId', 'path'], 'StatRemoteResult'),
        remoteDescriptor('mkdirRemotePath', ['hostId', 'parent', 'name'], 'MkdirRemotePathResult'),
        remoteDescriptor('createRemoteFile', ['hostId', 'parent', 'name'], 'CreateRemoteFileResult'),
        remoteDescriptor('deleteRemotePaths', ['hostId', 'paths'], 'DeleteRemotePathsResult'),
        remoteDescriptor('copyRemotePaths', ['hostId', 'paths', 'destDir', 'move'], 'CopyRemotePathsResult'),
        remoteDescriptor('duplicateRemotePath', ['hostId', 'path'], 'DuplicateRemotePathResult'),
        remoteDescriptor('checksumRemotePath', ['hostId', 'path'], 'ChecksumRemotePathResult'),
        remoteDescriptor('writeRemoteText', ['hostId', 'path', 'content', 'expectedMtime', 'expectedSize'], 'WriteRemoteTextResult'),
        remoteDescriptor('listRemoteArchive', ['hostId', 'path'], 'ListRemoteArchiveResult'),
        remoteDescriptor('compareRemoteDirs', ['hostId', 'left', 'right'], 'CompareRemoteDirsResult'),
        remoteDescriptor('syncRemoteDirs', ['hostId', 'source', 'target', 'deleteExtra'], 'SyncRemoteDirsResult'),
        remoteDescriptor('openRemoteTerminal', ['sessionId', 'hostId', 'remotePath'], 'OpenRemoteTerminalResult'),
        remoteDescriptor('searchRemoteContent', ['hostId', 'basePath', 'query', 'maxResults'], 'SearchRemoteContentResult'),
        remoteDescriptor('syncLocalRemote', ['hostId', 'remotePath', 'localPath', 'direction'], 'SyncLocalRemoteResult'),
        remoteDescriptor('renameRemotePath', ['hostId', 'path', 'newName'], 'RenameRemotePathResult'),
        remoteDescriptor('chmodRemotePath', ['hostId', 'path', 'mode'], 'ChmodRemotePathResult'),
        remoteDescriptor('chownRemotePath', ['hostId', 'path', 'owner', 'group'], 'ChownRemotePathResult'),
        remoteDescriptor('compressRemotePath', ['hostId', 'path', 'format', 'operationId'], 'CompressRemotePathResult'),
        remoteDescriptor('extractRemoteArchive', ['hostId', 'path', 'operationId'], 'ExtractRemoteArchiveResult'),
        remoteDescriptor('cancelRemoteOperation', ['operationId'], 'CancelRemoteOperationResult'),
        remoteDescriptor('probeRemoteCapabilities', ['hostId', 'refresh'], 'RemoteCapabilitiesResult'),
        remoteDescriptor('resolveRemoteHome', ['hostId'], 'ResolveRemoteHomeResult'),
        remoteDescriptor('createPlaceholder', ['hostId', 'remotePath'], 'CreatePlaceholderResult'),
        remoteDescriptor('trustHostKey', ['hostId', 'rawKeyBase64', 'fingerprint', 'trustPrompt'], 'TrustHostKeyResult'),
        remoteDescriptor('scanSshConfig', [], 'ScanSshConfigResult'),
        remoteDescriptor('workspacePresence', [], 'WorkspacePresenceResult'),
        remoteDescriptor('workspaceHosts', [], 'WorkspaceHostsResult'),
        remoteDescriptor('hostWorkspaces', ['hostId'], 'HostWorkspacesResult'),
        remoteDescriptor('checkUpdate', [], 'CheckUpdateResult'),
        remoteDescriptor('inspectLocalPath', ['path'], 'InspectLocalPathResult'),
        remoteDescriptor('listLocalDirectory', ['path'], 'ListLocalDirectoryResult'),
      ],
    };

    // Gateway uniformly wraps host method results as { ok: true, value } (success)
    // / { ok: false, error } (business failure) (dsh-api-gateway/lib/index.js:123-131
    // invokeRpc; lib/client.js:258-265 client invoke). Every ctx.remote.ssh.* promise
    // resolves to this shape, so a bare value never reaches the UI. Keep in sync with
    // the canonical copy in lib/typert-contribution.js.
    function unwrapRemoteResponse(response) {
      return response && typeof response === 'object' && response.ok === true ? response.value : null;
    }
    function remoteResponseError(response, fallback) {
      var err = response && typeof response === 'object' ? response : null;
      var msg = err && err.error && typeof err.error === 'object' && typeof err.error.message === 'string'
        ? err.error.message : '';
      return msg || fallback;
    }
    // Detect missing browse capability: when the host composed picker only serves
    // "native", listDirectory/createDirectory return directory-picker-unavailable which
    // the client wraps as DirectoryBrowseError (the rpcError carries the business code;
    // dsh-host-apiproxy/lib/index.js:3174-3204). On hit the local tab falls back to the
    // official native system dialog (ctx.uiWorkspace.pickDirectory). Keep in sync with the
    // canonical copy in lib/typert-contribution.js.
    function isBrowseCapabilityError(err) {
      if (!err || typeof err !== 'object') return false;
      var rpc = err.rpcError && typeof err.rpcError === 'object' ? err.rpcError : null;
      if (rpc && rpc.code === 'directory-picker-unavailable') return true;
      var rpcMsg = rpc && typeof rpc.message === 'string' ? rpc.message : '';
      var errMsg = typeof err.message === 'string' ? err.message : '';
      return rpcMsg.indexOf('needs the browse capability') !== -1
        || errMsg.indexOf('needs the browse capability') !== -1;
    }

    // ---------- store ----------
    function createStore(initial) {
      var snapshot = initial;
      var listeners = new Set();
      return {
        getSnapshot: function () { return snapshot; },
        subscribe: function (fn) {
          listeners.add(fn);
          return function () { listeners.delete(fn); };
        },
        set: function (patch) {
          snapshot = Object.assign({}, snapshot, patch);
          listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
        },
      };
    }

    var HOSTS_NS = 'dsh-ssh-hosts';
    // TOFU: this stage matches ssh-core's HOST_KEY_UNKNOWN_STAGE; a result carrying
    // this stage triggers the trust dialog.
    var HOST_KEY_UNKNOWN_STAGE = 'host-key-unknown';
    var TEST_STATUS_STORE_KEY = 'dsh-rw-host-test-status';

    /** Identity of the connection a stored test result belongs to (edits invalidate it). */
    function hostFingerprint(host) {
      var auth = host && host.auth && typeof host.auth === 'object' ? host.auth : {};
      return [
        host && host.host ? String(host.host) : '',
        host && host.port ? String(host.port) : '22',
        host && host.user ? String(host.user) : '',
        auth.type ? String(auth.type) : '',
        auth.privateKeyPath ? String(auth.privateKeyPath) : '',
      ].join('\u0000');
    }

    function readTestStatusMap() {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return {};
        var raw = window.localStorage.getItem(TEST_STATUS_STORE_KEY);
        if (!raw) return {};
        var parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
      } catch (e) { return {}; }
    }

    function writeTestStatusMap(map) {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(TEST_STATUS_STORE_KEY, JSON.stringify(map || {}));
      } catch (e) { /* private mode / quota: the in-memory copy still renders */ }
    }

    /** The last result for this exact host identity, or null when absent/stale. */
    function testStatusOf(host, map) {
      if (!host || !map) return null;
      var entry = map[host.id];
      if (!entry || typeof entry !== 'object') return null;
      if (entry.fingerprint !== hostFingerprint(host)) return null;
      return entry;
    }

    function testAgeLabel(entry, t) {
      if (!entry || !entry.at) return '';
      var diff = Date.now() / 1000 - entry.at / 1000;
      if (diff < 60) return t('conn.time.justNow');
      if (diff < 3600) return t('conn.time.minutesAgo', { n: Math.max(1, Math.floor(diff / 60)) });
      if (diff < 86400) return t('conn.time.hoursAgo', { n: Math.floor(diff / 3600) });
      if (diff < 172800) return t('conn.time.yesterday');
      if (diff < 604800) return t('conn.time.daysAgo', { n: Math.floor(diff / 86400) });
      var date = new Date(entry.at);
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      var mmdd = pad(date.getMonth() + 1) + '-' + pad(date.getDate());
      return date.getFullYear() === new Date().getFullYear() ? mmdd : date.getFullYear() + '-' + mmdd;
    }

    var INITIAL = {
      status: 'idle',
      error: null,
      writable: false,
      hosts: {},
      folders: {},
      secrets: [],
      revision: 0,
      form: null,
      formData: {},
      formErrors: {},
      saving: false,
      pendingDelete: null,
      deleting: false,
      deleteConfirmed: false,
      deleteWorkspaces: null,
      deleteWorkspacesError: null,
      folderDialog: null,
      folderDialogError: null,
      folderDialogSaving: false,
      pendingFolderDelete: null,
      folderDeleting: false,
      testing: null,
      testResult: null,
      testDialog: null,
      testStatus: readTestStatusMap(),
      notice: null,
      formTesting: false,
      formTestResult: null,
      trustHostKey: null,
      detected: [],
      detectSources: [],
      detectError: null,
      scanning: false,
      importing: null,
    };

    // ---------- controller ----------
    function createController(remote, getSsh, remoteError) {
      var store = createStore(INITIAL);
      var testingSeq = 0;
      var deleteSeq = 0;
      function set(patch) { store.set(patch); }

      /** Persist one successful/failed test for the card status line. */
      function rememberTestStatus(host, result) {
        if (!host || !host.id) return;
        var map = Object.assign({}, store.getSnapshot().testStatus || {});
        map[host.id] = {
          fingerprint: hostFingerprint(host),
          ok: !!result.ok,
          sftpOk: result.sftpOk !== false,
          at: Date.now(),
        };
        set({ testStatus: map });
        writeTestStatusMap(map);
      }

      function forgetTestStatus(hostId) {
        var map = Object.assign({}, store.getSnapshot().testStatus || {});
        if (!map[hostId]) return;
        delete map[hostId];
        set({ testStatus: map });
        writeTestStatusMap(map);
      }

      function isConflict(error) {
        var text = messageOf(error);
        return text.indexOf('SETTINGS_CONFLICT') !== -1;
      }

      var mountFailureSource = null;
      function setMountFailureSource(fn) { mountFailureSource = fn; }

      function setLoadError(message) {
        set({ status: 'error', error: String(message) });
      }

      async function load() {
        try {
          var ssh = getSsh();
          if (!ssh) { set({ status: 'error', error: remoteError() }); return; }
          var response = await ssh.listHosts();
          if (!response || !response.ok) {
            var loadErr = response && response.error && response.error.message ? String(response.error.message) : 'ssh.listHosts failed';
            set({ status: 'error', error: loadErr });
            return;
          }
          var value = response.value || {};
          set({
            status: 'ready',
            writable: !!value.writable,
            hosts: value.hosts && typeof value.hosts === 'object' ? value.hosts : {},
            folders: value.folders && typeof value.folders === 'object' ? value.folders : {},
            secrets: Array.isArray(value.secrets) ? value.secrets : [],
            revision: typeof value.revision === 'number' ? value.revision : 0,
            error: null,
          });
        } catch (e) {
          var root = mountFailureSource ? mountFailureSource() : null;
          if (root) { set({ status: 'error', error: sshT('mountFail') + ': ' + root }); return; }
          set({ status: 'error', error: messageOf(e) });
        }
      }

      // Discover hosts already present in the local OpenSSH config
      // (~/.ssh/config, which VS Code Remote-SSH also reads). Read-only; a
      // missing file yields an empty list and the manual form stays primary.
      async function scan() {
        var ssh = getSsh();
        if (!ssh || typeof ssh.scanSshConfig !== 'function') return;
        set({ scanning: true, detectError: null });
        try {
          var response = await ssh.scanSshConfig();
          if (!response || !response.ok) {
            set({ scanning: false, detectError: remoteResponseError(response, 'ssh.scanSshConfig failed') });
            return;
          }
          var value = response.value || {};
          var known = {};
          var hosts = store.getSnapshot().hosts || {};
          Object.keys(hosts).forEach(function (id) { known[hosts[id].name || ''] = true; });
          var detected = (Array.isArray(value.hosts) ? value.hosts : []).filter(function (h) {
            return h && h.alias && h.host && !known[h.alias];
          }).map(function (h) {
            return {
              alias: h.alias,
              host: h.host,
              port: h.port || 22,
              user: h.user || '',
              identityFile: h.identityFile || '',
              proxyJump: h.proxyJump || '',
              proxyCommand: h.proxyCommand || '',
            };
          });
          set({ scanning: false, detected: detected, detectSources: Array.isArray(value.sources) ? value.sources : [] });
        } catch (e) {
          set({ scanning: false, detectError: messageOf(e) });
        }
      }

      function resolveJumpHostId(alias) {
        var all = store.getSnapshot().hosts || {};
        var found = null;
        Object.keys(all).forEach(function (hostId) {
          if (!found && String(all[hostId].name || '') === String(alias)) found = hostId;
        });
        return found;
      }

      // Import one discovered entry as a key-auth host. Entries without a User
      // cannot satisfy validateHostConfig, so the UI disables those rows.
      async function importDetected(entry) {
        var ssh = getSsh();
        if (!ssh || !entry) return;
        var jumpId = entry.proxyJump ? resolveJumpHostId(entry.proxyJump) : null;
        if (entry.proxyJump && !jumpId) { set({ detectError: sshT('detectJumpMissing', { alias: entry.proxyJump }) }); return; }
        var id = newHostId();
        var cfg = {
          id: id,
          name: entry.alias,
          host: entry.host,
          port: entry.port || 22,
          user: entry.user || '',
          auth: entry.identityFile ? { type: 'key', privateKeyPath: entry.identityFile } : { type: 'key' },
        };
        if (jumpId) cfg.proxyJump = jumpId;
        set({ importing: entry.alias, detectError: null });
        try {
          var response = await ssh.saveHost(id, cfg, store.getSnapshot().revision);
          if (!response || !response.ok) {
            set({ importing: null, detectError: remoteResponseError(response, 'ssh.saveHost failed') });
            return;
          }
          var detected = (store.getSnapshot().detected || []).filter(function (d) { return d.alias !== entry.alias; });
          set({ importing: null, detected: detected, notice: 'saved' });
          await load();
        } catch (e) {
          set({ importing: null, detectError: messageOf(e) });
        }
      }

      // Import every discovered entry that carries a user, jump hosts first so a
      // target's ProxyJump alias can resolve to the id imported just before it.
      async function importAllDetected() {
        var pending = (store.getSnapshot().detected || []).filter(function (d) { return d.user; });
        var guard = 0;
        while (pending.length > 0 && guard++ < 50) {
          var rest = [];
          var progressed = false;
          for (var i = 0; i < pending.length; i++) {
            var entry = pending[i];
            if (entry.proxyJump && !resolveJumpHostId(entry.proxyJump)) { rest.push(entry); continue; }
            await importDetected(entry);
            progressed = true;
          }
          if (!progressed) break;
          pending = rest;
        }
        if (pending.length > 0) set({ detectError: sshT('detectJumpPending', { count: pending.length }) });
      }

      function beginAdd(folderId) {
        testingSeq += 1;
        var targetFolder = typeof folderId === 'string' ? folderId : '';
        if (targetFolder && !(store.getSnapshot().folders || {})[targetFolder]) targetFolder = '';
        set({ form: { mode: 'add' }, formData: { name: '', host: '', port: '22', user: '', folderId: targetFolder, authType: 'password', privateKeyPath: '', newPassword: '', rememberPassword: true, proxyJump: '', proxyCommand: '' }, formErrors: {}, testResult: null, testDialog: null, error: null });
      }
      function beginEdit(id) {
        testingSeq += 1;
        var hosts = store.getSnapshot().hosts || {};
        var host = hosts[id];
        if (!host) return;
        set({
          form: { mode: 'edit', id: id },
          formData: {
            name: host.name || '',
            host: host.host || '',
            port: host.port ? String(host.port) : '22',
            user: host.user || '',
            folderId: host.folderId || '',
            authType: displayAuthMode(host),
            privateKeyPath: (host.auth && host.auth.type === 'key' && host.auth.privateKeyPath) || '',
            newPassword: '',
            rememberPassword: true,
            proxyJump: host.proxyJump || '',
            proxyCommand: host.proxyCommand || '',
          },
          formErrors: {},
          testResult: null,
          error: null,
        });
      }
      function cancelForm() { testingSeq += 1; set({ form: null, formData: {}, formErrors: {}, saving: false, formTesting: false, testDialog: null }); }
      function patchForm(patch) {
        set({ formData: Object.assign({}, store.getSnapshot().formData, patch), formErrors: {}, formTestResult: null });
      }
      async function saveForm() {
        var snap = store.getSnapshot();
        if (!snap.form) return;
        var id = snap.form.mode === 'edit' ? snap.form.id : null;
        var hasStoredPassword = id ? isHostSecretSet(snap.secrets, id) : false;
        var validated = validateHostForm(snap.formData, { hasStoredPassword: hasStoredPassword });
        if (!validated.ok) { set({ formErrors: validated.errors }); return; }
        var host = buildHostConfig(snap.formData, id, snap.formData.newPassword || '');
        var previousHost = id && snap.hosts ? snap.hosts[id] : null;
        set({ saving: true, formErrors: {}, error: null });
        try {
          // The wire carries the form HostConfig (auth.password only when the
          // user typed one); the host merges it over the stored entry with the
          // write-only semantics (blank = keep, switch to key = clear) and
          // guards the write with the revision from the last listHosts.
          var ssh = getSsh();
          if (!ssh) { set({ saving: false, error: remoteError() }); return; }
          var response = await ssh.saveHost(host.id, host, snap.revision);
          if (!response || !response.ok) {
            var saveErr = response && response.error && response.error.message ? String(response.error.message) : 'ssh.saveHost failed';
            set({ saving: false, error: isConflict(response && response.error) ? 'conflict' : saveErr });
            return;
          }
          // A name/folder-only edit keeps the same endpoint and should keep the
          // last test result; an endpoint/auth change invalidates it.
          if (id && (!previousHost || hostFingerprint(previousHost) !== hostFingerprint(host))) forgetTestStatus(id);
          set({ saving: false, form: null, formData: {}, formErrors: {}, testDialog: null, notice: 'saved' });
          await load();
        } catch (e) {
          set({ saving: false, error: messageOf(e) });
        }
      }
      function requestDelete(id) {
        var seq = ++deleteSeq;
        set({
          pendingDelete: id,
          deleting: false,
          deleteConfirmed: false,
          deleteWorkspaces: null,
          deleteWorkspacesError: null,
        });
        var ssh = getSsh();
        if (!ssh || typeof ssh.hostWorkspaces !== 'function') {
          // A missing read is a failed read, never 「无关联」.
          set({ deleteWorkspaces: null, deleteWorkspacesError: remoteError() });
          return;
        }
        Promise.resolve().then(function () { return ssh.hostWorkspaces(id); }).then(function (response) {
          if (seq !== deleteSeq) return;
          var value = unwrapRemoteResponse(response);
          if (!value || !Array.isArray(value.workspaces)) {
            set({ deleteWorkspaces: null, deleteWorkspacesError: remoteResponseError(response, 'ssh.hostWorkspaces failed') });
            return;
          }
          set({ deleteWorkspaces: value.workspaces, deleteWorkspacesError: null });
        }, function (err) {
          if (seq !== deleteSeq) return;
          set({ deleteWorkspaces: null, deleteWorkspacesError: messageOf(err) });
        });
      }
      function cancelDelete() {
        deleteSeq += 1;
        set({ pendingDelete: null, deleting: false, deleteConfirmed: false, deleteWorkspaces: null, deleteWorkspacesError: null });
      }
      function setDeleteConfirmed(value) { set({ deleteConfirmed: !!value }); }
      async function confirmDelete() {
        var snap = store.getSnapshot();
        var id = snap.pendingDelete;
        if (!id) return;
        // The dialog must finish its association read first; deleting while the
        // list is still loading or after a failed read could hide a bound
        // workspace from the user.
        if (snap.deleteWorkspaces === null) return;
        if (snap.deleteWorkspacesError) return;
        if (Array.isArray(snap.deleteWorkspaces) && snap.deleteWorkspaces.length > 0 && !snap.deleteConfirmed) return;
        set({ deleting: true, error: null });
        try {
          var ssh = getSsh();
          if (!ssh) { set({ deleting: false, error: remoteError() }); return; }
          var response = await ssh.deleteHost(id, snap.revision);
          if (!response || !response.ok) {
            var delErr = response && response.error && response.error.message ? String(response.error.message) : 'ssh.deleteHost failed';
            set({ deleting: false, error: isConflict(response && response.error) ? 'conflict' : delErr });
            return;
          }
          forgetTestStatus(id);
          set({ deleting: false, pendingDelete: null, deleteConfirmed: false, deleteWorkspaces: null, notice: 'saved' });
          await load();
        } catch (e) {
          set({ deleting: false, error: messageOf(e) });
        }
      }
      function openFolderDialog(input) {
        var value = input && typeof input === 'object' ? input : {};
        set({
          folderDialog: {
            mode: value.mode === 'rename' ? 'rename' : 'add',
            id: value.id ? String(value.id) : null,
            parentId: value.parentId ? String(value.parentId) : '',
            name: value.name ? String(value.name) : '',
          },
          folderDialogError: null,
          folderDialogSaving: false,
        });
      }
      function patchFolderDialog(patch) {
        var current = store.getSnapshot().folderDialog;
        if (!current) return;
        // The dialog's onChange is a value; normalize it here as well so a
        // string can never be spread into numeric keys and silently drop the name.
        var next = typeof patch === 'string' ? { name: patch } : patch;
        set({ folderDialog: Object.assign({}, current, next), folderDialogError: null });
      }
      function cancelFolderDialog() { set({ folderDialog: null, folderDialogError: null, folderDialogSaving: false }); }
      async function saveFolderDialog() {
        var snap = store.getSnapshot();
        var dialog = snap.folderDialog;
        if (!dialog) return;
        var validated = validateFolderForm({ name: dialog.name, parentId: dialog.parentId });
        if (!validated.ok) { set({ folderDialogError: validated.errors.name || validated.errors.parentId || 'invalid' }); return; }
        var folders = snap.folders || {};
        if (folderNameTaken(folders, validated.value.parentId, validated.value.name, dialog.id)) {
          set({ folderDialogError: 'duplicate' });
          return;
        }
        var ssh = getSsh();
        if (!ssh) { set({ folderDialogError: remoteError() }); return; }
        set({ folderDialogSaving: true, folderDialogError: null });
        try {
          var folderId = dialog.id || newFolderId();
          var response = await ssh.saveFolder(folderId, { name: validated.value.name, parentId: validated.value.parentId }, snap.revision);
          if (!response || !response.ok) {
            set({ folderDialogSaving: false, folderDialogError: remoteResponseError(response, 'ssh.saveFolder failed') });
            return;
          }
          set({ folderDialog: null, folderDialogSaving: false, folderDialogError: null, notice: 'saved' });
          await load();
        } catch (e) {
          set({ folderDialogSaving: false, folderDialogError: messageOf(e) });
        }
      }
      function requestDeleteFolder(id) { set({ pendingFolderDelete: id, folderDeleting: false }); }
      function cancelDeleteFolder() { set({ pendingFolderDelete: null, folderDeleting: false }); }
      async function confirmDeleteFolder() {
        var snap = store.getSnapshot();
        var id = snap.pendingFolderDelete;
        if (!id) return;
        var ssh = getSsh();
        if (!ssh) { set({ folderDeleting: false, error: remoteError() }); return; }
        set({ folderDeleting: true, error: null });
        try {
          var response = await ssh.deleteFolder(id, snap.revision);
          if (!response || !response.ok) {
            set({ folderDeleting: false, error: remoteResponseError(response, 'ssh.deleteFolder failed') });
            return;
          }
          var removed = folderSubtreeIds(snap.folders || {}, id);
          var formFolder = snap.formData && snap.formData.folderId ? String(snap.formData.folderId) : '';
          var patch = { folderDeleting: false, pendingFolderDelete: null, notice: 'saved' };
          if (formFolder && removed[formFolder]) { patch.form = null; patch.formData = {}; }
          set(patch);
          await load();
        } catch (e) {
          set({ folderDeleting: false, error: messageOf(e) });
        }
      }
      async function moveNode(kind, id, parentId) {
        var ssh = getSsh();
        if (!ssh) { set({ error: remoteError() }); return; }
        try {
          var response = await ssh.moveNode(kind, id, parentId || '', store.getSnapshot().revision);
          if (!response || !response.ok) {
            set({ error: remoteResponseError(response, 'ssh.moveNode failed') });
            return;
          }
          set({ error: null, notice: 'saved' });
          await load();
        } catch (e) {
          set({ error: messageOf(e) });
        }
      }

      async function testConnection(id) {
        var hosts = store.getSnapshot().hosts || {};
        var host = hosts[id];
        if (!host) return;
        var seq = ++testingSeq;
        var dialog = {
          mode: 'stored',
          hostId: id,
          host: host,
          folderName: folderNameOf(store.getSnapshot().folders || {}, host.folderId),
          startedAt: Date.now(),
          testing: true,
          result: null,
        };
        set({ testing: { id: id }, testResult: null, testDialog: dialog });
        try {
          var ssh = getSsh();
          if (!ssh) {
            var missing = { ok: false, error: remoteError(), steps: [], totalMs: 0, sftpOk: false };
            set({ testing: null, testResult: { id: id, ok: false, text: missing.error }, testDialog: Object.assign({}, dialog, { testing: false, result: missing }) });
            return;
          }
          var response = await ssh.testConnection({ cfg: host });
          if (seq !== testingSeq) return;
          var result = response && response.ok ? response.value : null;
          if (result && result.stage === HOST_KEY_UNKNOWN_STAGE && result.trustPrompt) {
            // TOFU: first connection reports an unknown host key; show the trust
            // dialog, then automatically retry the original "test connection".
            set({ testing: null, testDialog: null });
            openHostKeyTrust({
              hostId: result.hostId,
              host: result.host,
              port: result.port,
              keyType: result.keyType,
              fingerprint: result.fingerprint,
              rawKeyBase64: result.rawKeyBase64,
              trustPrompt: result.trustPrompt,
              retry: function () { testConnection(id); }
            });
            return;
          }
          if (!result) {
            result = {
              ok: false,
              error: (response && response.error && response.error.message) || 'test connection failed',
              steps: [],
              totalMs: 0,
              sftpOk: false,
            };
          }
          set({
            testing: null,
            testResult: { id: id, ok: !!result.ok, text: result.ok ? (result.banner ? String(result.banner) : '') : String(result.error || '') },
            testDialog: Object.assign({}, dialog, { testing: false, result: result }),
          });
          rememberTestStatus(host, result);
        } catch (e) {
          if (seq !== testingSeq) return;
          var failed = { ok: false, error: messageOf(e), steps: [], totalMs: 0, sftpOk: false };
          set({
            testing: null,
            testResult: { id: id, ok: false, text: failed.error },
            testDialog: Object.assign({}, dialog, { testing: false, result: failed }),
          });
          rememberTestStatus(host, failed);
        }
      }
      function retestTestDialog() {
        var dialog = store.getSnapshot().testDialog;
        if (!dialog) return;
        if (dialog.mode === 'form') testConnectionForm();
        else testConnection(dialog.hostId);
      }
      function dismissTest() {
        testingSeq += 1;
        set({ testing: null, testResult: null, testDialog: null, formTesting: false });
      }
      function dismissFormTest() { dismissTest(); }
      function dismissNotice() { set({ notice: null }); }

      // ---------- TOFU trust flow ----------
      // Extract host-key-unknown structured info from a method's return value:
      // testConnection's host returns {ok:false,error,stage,...}; the browsing methods
      // (resolveRemoteHome/listRemoteDir) also return the unified shape and the gateway
      // wraps it as {ok:true, value:{ok:false,stage,...}}. Unify on value.
      function hostKeyUnknownOf(response) {
        if (response && typeof response === 'object') {
          var value = response.ok === true ? response.value : response;
          if (value && typeof value === 'object' && value.stage === HOST_KEY_UNKNOWN_STAGE) return value;
          if (response.error && typeof response.error === 'object' && response.error.stage === HOST_KEY_UNKNOWN_STAGE) return response.error;
        }
        return null;
      }
      function openHostKeyTrust(info) {
        set({ trustHostKey: {
          hostId: info.hostId,
          host: info.host,
          port: info.port,
          keyType: info.keyType,
          fingerprint: info.fingerprint,
          rawKeyBase64: info.rawKeyBase64,
          trustPrompt: info.trustPrompt,
          retry: info.retry,
          trusting: false,
          error: null,
        } });
      }
      function cancelHostKeyTrust() { set({ trustHostKey: null }); }
      async function trustAndRetry() {
        var info = store.getSnapshot().trustHostKey;
        if (!info) return;
        set({ trustHostKey: Object.assign({}, info, { trusting: true, error: null }) });
        try {
          var ssh = getSsh();
          if (!ssh) { set({ trustHostKey: Object.assign({}, info, { trusting: false, error: remoteError() }) }); return; }
          var response = await ssh.trustHostKey(info.hostId, info.rawKeyBase64, info.fingerprint, info.trustPrompt || null);
          if (!response || !response.ok) {
            var errMsg = response && response.error && response.error.message ? String(response.error.message) : 'trustHostKey failed';
            set({ trustHostKey: Object.assign({}, info, { trusting: false, error: errMsg }) });
            return;
          }
          // Close the dialog and clear any in-flight test state, then automatically
          // retry the original operation (test connection or directory browse).
          set({ trustHostKey: null, testing: null, formTesting: false });
          if (typeof info.retry === 'function') { try { info.retry(); } catch (e) {} }
        } catch (e) {
          set({ trustHostKey: Object.assign({}, info, { trusting: false, error: messageOf(e) }) });
        }
      }

      // Pre-save connection test: build the config straight from the current form
      // values instead of reusing a stored host.
      async function testConnectionForm() {
        var snap = store.getSnapshot();
        var id = snap.form && snap.form.mode === 'edit' ? snap.form.id : null;
        var hasStoredPassword = id ? isHostSecretSet(snap.secrets, id) : false;
        var validated = validateHostForm(snap.formData, { hasStoredPassword: hasStoredPassword });
        if (!validated.ok) { set({ formErrors: validated.errors }); return; }
        var cfg = buildHostConfig(snap.formData, id, snap.formData.newPassword || '');
        var seq = ++testingSeq;
        var dialog = {
          mode: 'form',
          hostId: id == null ? '' : String(id),
          host: cfg,
          folderName: folderNameOf(snap.folders || {}, cfg.folderId),
          startedAt: Date.now(),
          testing: true,
          result: null,
        };
        set({ formTesting: true, formTestResult: null, formErrors: {}, testDialog: dialog });
        try {
          var ssh = getSsh();
          if (!ssh) {
            var missing = { ok: false, error: remoteError(), steps: [], totalMs: 0, sftpOk: false };
            set({ formTesting: false, formTestResult: { ok: false, text: missing.error }, testDialog: Object.assign({}, dialog, { testing: false, result: missing }) });
            return;
          }
          var response = await ssh.testConnection({ cfg: cfg });
          if (seq !== testingSeq) return;
          var result = response && response.ok ? response.value : null;
          if (result && result.stage === HOST_KEY_UNKNOWN_STAGE && result.trustPrompt) {
            // TOFU: first pre-save test hits unknown; show the trust dialog and
            // retry (testConnectionForm re-reads the form values on retry).
            set({ formTesting: false, testDialog: null });
            openHostKeyTrust({
              hostId: result.hostId,
              host: result.host,
              port: result.port,
              keyType: result.keyType,
              fingerprint: result.fingerprint,
              rawKeyBase64: result.rawKeyBase64,
              trustPrompt: result.trustPrompt,
              retry: function () { testConnectionForm(); }
            });
            return;
          }
          if (!result) {
            result = {
              ok: false,
              error: (response && response.error && response.error.message) || 'test connection failed',
              steps: [],
              totalMs: 0,
              sftpOk: false,
            };
          }
          set({
            formTesting: false,
            formTestResult: { ok: !!result.ok, text: result.ok ? (result.banner ? String(result.banner) : '') : String(result.error || '') },
            testDialog: Object.assign({}, dialog, { testing: false, result: result }),
          });
        } catch (e) {
          if (seq !== testingSeq) return;
          var failed = { ok: false, error: messageOf(e), steps: [], totalMs: 0, sftpOk: false };
          set({
            formTesting: false,
            formTestResult: { ok: false, text: failed.error },
            testDialog: Object.assign({}, dialog, { testing: false, result: failed }),
          });
        }
      }

      return {
        store: store,
        load: load,
        setLoadError: setLoadError,
        setMountFailureSource: setMountFailureSource,
        beginAdd: beginAdd,
        beginEdit: beginEdit,
        cancelForm: cancelForm,
        patchForm: patchForm,
        saveForm: saveForm,
        requestDelete: requestDelete,
        cancelDelete: cancelDelete,
        confirmDelete: confirmDelete,
        setDeleteConfirmed: setDeleteConfirmed,
        testConnection: testConnection,
        retestTestDialog: retestTestDialog,
        dismissTest: dismissTest,
        dismissNotice: dismissNotice,
        testConnectionForm: testConnectionForm,
        dismissFormTest: dismissFormTest,
        hostKeyUnknownOf: hostKeyUnknownOf,
        openHostKeyTrust: openHostKeyTrust,
        cancelHostKeyTrust: cancelHostKeyTrust,
        trustAndRetry: trustAndRetry,
        scan: scan,
        importDetected: importDetected,
        importAllDetected: importAllDetected,
        openFolderDialog: openFolderDialog,
        patchFolderDialog: patchFolderDialog,
        cancelFolderDialog: cancelFolderDialog,
        saveFolderDialog: saveFolderDialog,
        requestDeleteFolder: requestDeleteFolder,
        cancelDeleteFolder: cancelDeleteFolder,
        confirmDeleteFolder: confirmDeleteFolder,
        moveNode: moveNode,
        store: store,
      };
    }

    // ---------- design system for the SSH settings page ----------
    // Scoped under `tk-` so the page can evolve without touching the shared
    // directory-flow styles below. Colors ride the DSH theme tokens, so light and
    // dark follow the app automatically.
    var CSS = [
      // page + header
      // A main-panel page: centered column, generous padding, its own scroll.
      ".tk-panel-host{width:100%;min-width:0;height:100%;min-height:0;overflow:auto;box-sizing:border-box;background:var(--dsw-alias-bg-base,#101114)}",
      ".tk-page{display:flex;flex-direction:column;gap:22px;width:100%;max-width:920px;min-height:100%;margin:0 auto;padding:40px 36px 64px;box-sizing:border-box;font-size:13px;line-height:20px;color:var(--dsw-alias-label-primary,#e6e6e6)}",
      ".tk-head{display:flex;align-items:flex-start;justify-content:space-between;gap:20px;flex-wrap:wrap;padding-bottom:20px;border-bottom:1px solid var(--dsw-alias-border-l1,#2c2d31)}",
      ".tk-title{margin:0;font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.02em}",
      ".tk-sub{margin:6px 0 0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary,#b8b8b8);max-width:62ch}",
      ".tk-head-actions{display:flex;align-items:center;gap:8px;flex:none;margin-left:auto;padding-top:4px}",
      // toolbar: search + count
      ".tk-toolbar{display:flex;align-items:center;gap:10px}",
      ".tk-search{position:relative;display:flex;align-items:center;flex:1 1 auto;min-width:0}",
      ".tk-search>*{width:100%;min-width:0}",
      // The primitives Input already draws its wrapper (border/background/radius);
      // styling the inner <input> as well produced a double border.
      ".tk-search > span:not(.tk-search-icon){flex:1;min-width:0;display:flex;align-items:center}",
      ".tk-search:focus-within > span:not(.tk-search-icon){border-color:var(--dsw-alias-brand-primary,#4c8dff);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 22%,transparent)}",
      ".tk-search input{width:100%;height:100%;padding:0 4px 0 22px;border:none;border-radius:0;background:transparent;box-shadow:none;color:inherit;font:inherit;font-size:12px;box-sizing:border-box;outline:none}",
      
      ".tk-search-icon{position:absolute;left:9px;display:flex;width:auto;color:var(--dsw-alias-label-tertiary,#9a9a9a);pointer-events:none}",
      ".tk-count{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-variant-numeric:tabular-nums}",
      // host cards
      ".tk-list{display:flex;flex-direction:column;gap:10px}",
      // folder tree
      ".tk-tree{display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-height:120px}",
      ".tk-tree-item,.tk-tree-branch{display:flex;flex-direction:column;gap:2px}",
      ".tk-tree-row{display:flex;align-items:center;gap:8px;min-height:30px;padding:2px 10px 2px 0;border-radius:8px;color:var(--dsw-alias-label-primary,#e6e6e6);font-size:13px;line-height:18px;cursor:default}",
      ".tk-tree-row:hover{background:var(--dsw-alias-bg-layer-2,#232529)}",
      ".tk-tree-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c8dff);outline-offset:-2px}",
      ".tk-tree-folder{cursor:pointer;font-weight:500}",
      ".tk-tree-chevron{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;color:var(--dsw-alias-label-tertiary,#9a9a9a);transition:transform .12s ease}",
      ".tk-tree-chevron.collapsed{transform:rotate(-90deg)}",
      ".tk-tree-icon{display:inline-flex;align-items:center;color:var(--dsw-alias-label-tertiary,#9a9a9a);flex:none}",
      ".tk-tree-name{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tk-tree-count{flex:none;margin-left:2px;font-size:11px;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-variant-numeric:tabular-nums}",
      ".tk-tree-meta{flex:1 1 auto;min-width:0;margin-left:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-size:11.5px}",
      ".tk-tree-actions{display:flex;align-items:center;gap:0;flex:none;opacity:0;transition:opacity .1s ease}",
      ".tk-tree-row:hover .tk-tree-actions,.tk-tree-row:focus-within .tk-tree-actions{opacity:1}",
      ".tk-tree-children{display:flex;flex-direction:column;gap:2px}",
      ".tk-tree-empty-folder{padding-bottom:2px;font-size:11.5px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".tk-tree-result{padding:2px 0 4px}",
      ".tk-tree-filler{flex:1 1 auto;min-height:90px}",
      // right-sidebar remote file tab
      ".rw-root{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;font-size:12.5px;line-height:18px;color:var(--dsw-alias-label-primary,#e6e6e6)}",
      // Read-only local directory page. These rows deliberately do not reuse
      // `.rw-row`: the remote file list gives that class a five-column grid.
      ".rw-local-dir{display:flex;flex-direction:column;height:100%;min-height:0;font-size:12.5px;line-height:18px;color:var(--dsw-alias-label-primary,#e6e6e6)}",
      ".rw-local-dir-head{display:flex;align-items:center;gap:8px;min-width:0;padding:10px 10px 8px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);flex:none}",
      ".rw-local-dir-title{display:inline-flex;align-items:center;gap:5px;flex:none;color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".rw-local-dir-title svg{color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-local-dir-path{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px}",
      ".rw-local-dir-actions{display:flex;align-items:center;gap:4px;flex:none}",
      ".rw-local-dir-list{flex:1 1 auto;min-height:0;overflow:auto;padding:6px}",
      ".rw-local-dir-row{display:flex;align-items:center;gap:8px;width:100%;min-height:30px;padding:3px 8px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;box-sizing:border-box}",
      ".rw-local-dir-row:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 9%,var(--dsw-alias-bg-layer-2,#ececef))}",
      ".rw-local-dir-row:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary,#3f7cff));outline-offset:-1px}",
      ".rw-local-dir-row[disabled]{cursor:default;opacity:.45}",
      ".rw-local-dir-row[disabled]:hover{background:transparent}",
      ".rw-local-dir-icon{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-local-dir-icon.folder{color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-local-dir-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".rw-local-dir-note{padding:6px 8px;color:var(--dsw-alias-label-tertiary,#8b919b);font-size:11.5px;line-height:17px}",
      ".rw-head{display:flex;align-items:center;gap:8px;padding:9px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#2c2d31);flex:none;min-width:0}",
      ".rw-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}",
      ".rw-tree{flex:1 1 auto;min-height:0;overflow:auto;padding:4px 6px}",
      ".rw-row{display:flex;align-items:center;gap:6px;min-height:24px;padding:1px 6px;border-radius:6px;cursor:pointer;white-space:nowrap}",
      ".rw-row:hover{background:var(--dsw-alias-bg-layer-2,#232529)}",
      ".rw-chevron{display:inline-flex;align-items:center;justify-content:center;width:12px;flex:none;color:var(--dsw-alias-label-tertiary,#9a9a9a);transition:transform .12s ease}",
      ".rw-chevron:not(.open){transform:rotate(-90deg)}",
      ".rw-chevron:empty{width:12px}",
      ".rw-icon{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;flex:none;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".rw-icon.folder{color:var(--dsw-alias-brand-primary,#4c8dff)}",
      ".rw-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}",
      ".rw-meta{flex:none;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".rw-status{padding:10px 12px;color:var(--dsw-alias-label-tertiary,#9a9a9a);display:flex;align-items:center;gap:8px}",
      ".rw-status.error{color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".rw-retry{border:none;background:transparent;color:var(--dsw-alias-brand-primary,#4c8dff);cursor:pointer;font:inherit;padding:0;flex:none;margin-top:1px}",
      ".rw-back{width:24px;height:24px;flex:none;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);cursor:pointer;padding:0;transition:background-color .12s ease,color .12s ease}",
      ".rw-back:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-preview-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-state-btn-icon{display:inline-flex;align-items:center;flex:none;margin-right:2px}",
      ".rw-note{flex:none;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".rw-preview-wrap{display:flex;flex-direction:column;height:100%;min-height:0}",
      ".rw-root>.rw-preview-wrap{flex:1 1 auto;height:auto;min-height:0}",
      ".rw-media{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:auto;padding:12px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".rw-media img{max-width:100%;max-height:100%;object-fit:contain;border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.12)}",
      ".rw-media-pdf{flex:1;min-height:0;width:100%;border:0;background:#fff}",
      ".rw-editbar{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);flex:none;flex-wrap:wrap}",
      ".rw-editor{width:100%;min-height:220px;flex:1;margin:0;padding:8px 10px;border:0;outline:0;resize:none;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font:11.5px/17px ui-monospace,SFMono-Regular,Menlo,monospace;tab-size:4}",
      ".rw-edit-actions{display:flex;gap:6px;justify-content:flex-end;width:100%}",
      ".rw-preview{flex:1 1 auto;min-height:0;overflow:auto;margin:0;padding:8px 10px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;line-height:17px;white-space:pre;tab-size:4}",
      ".rw-better{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}",
      ".rw-better>*{flex:1 1 auto;min-height:0}",
      ".rw-badge{flex:none;display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-tertiary,#8b919b);font-size:10px;line-height:1}",
      ".rw-fallback-note{padding:8px 10px 0;font-size:11px;line-height:16px;color:var(--dsw-alias-state-warn-primary,#d9a03d)}",
      ".rw-error-card{margin:12px;padding:14px 16px;display:flex;flex-direction:column;align-items:flex-start;gap:9px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".rw-error-title{font-size:12.5px;line-height:18px;color:var(--dsw-alias-state-error-primary,#ef4444);word-break:break-word}",
      ".rw-error-actions{display:flex;align-items:center;gap:8px}",
      ".rw-retry-btn{height:26px;padding:0 10px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2,#d9d9de);background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:11.5px;cursor:pointer;transition:background-color .12s ease,border-color .12s ease}",
      ".rw-retry-btn:hover{background:var(--dsw-alias-bg-layer-2,#ececef);border-color:var(--dsw-alias-border-l1,#e7e7ea)}",
      "@keyframes rw-rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}",
      "@keyframes rw-pop{from{opacity:0;transform:translateY(4px) scale(.98)}to{opacity:1;transform:none}}",
      "@keyframes rw-shimmer{from{background-position:100% 0}to{background-position:0% 0}}",
      "@keyframes rw-skel-appear{from{opacity:0}to{opacity:1}}",
      "@keyframes rw-spin{to{transform:rotate(360deg)}}",
      "@keyframes rw-skel-sweep{to{transform:translateX(100%)}}",
      ".rw-state{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:28px 22px 24px;text-align:center;animation:rw-rise .2s ease both;--rw-tint:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-state.compact{justify-content:flex-start;padding-top:30px}",
      ".rw-state-offline{--rw-tint:var(--dsw-alias-state-warn-primary,#d9a03d)}",
      ".rw-state-runtime{--rw-tint:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".rw-state-local{--rw-tint:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-state-empty,.rw-state-binary{--rw-tint:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-state-art{position:relative;width:76px;height:76px;border-radius:20px;display:grid;place-items:center;flex:none;color:var(--rw-tint);background:color-mix(in srgb,var(--rw-tint) 9%,var(--dsw-alias-bg-layer-1,#f6f6f7));border:1px solid var(--dsw-alias-border-l1,#e7e7ea);animation:rw-pop .22s cubic-bezier(.2,.8,.2,1) both}",
      ".rw-state-art::before{content:'';position:absolute;inset:-22px;border-radius:36px;background:radial-gradient(circle,color-mix(in srgb,var(--rw-tint) 12%,transparent),transparent 68%);z-index:-1}",
      ".rw-state-art svg{width:46px;height:46px;overflow:visible}",
      ".rw-state-title{margin:18px 0 0;font-size:14.5px;line-height:21px;font-weight:650;letter-spacing:-.01em;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-state-desc{margin:6px 0 0;max-width:300px;font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-state-chip{margin-top:12px;max-width:320px;height:24px;display:inline-flex;align-items:center;gap:6px;padding:0 8px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-label-secondary,#59606a);font-size:10.5px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".rw-state-host{color:var(--dsw-alias-label-primary,#1f2329);font-weight:600;font-family:-apple-system,'PingFang SC',sans-serif;flex:none;max-width:120px;overflow:hidden;text-overflow:ellipsis}",
      ".rw-state-sep{flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-state-path{min-width:0;overflow:hidden;text-overflow:ellipsis}",
      ".rw-state-actions{display:flex;align-items:center;gap:8px;margin-top:18px}",
      ".rw-state-btn{height:28px;padding:0 12px;border-radius:7px;border:1px solid transparent;font:inherit;font-size:11.5px;font-weight:500;display:inline-flex;align-items:center;gap:6px;cursor:pointer;transition:background-color .12s ease,border-color .12s ease,filter .12s ease}",
      ".rw-state-btn.primary{background:var(--dsw-alias-label-primary,#1f2329);color:var(--dsw-alias-bg-base,#fff);font-weight:600}",
      ".rw-state-btn.primary:hover{filter:brightness(1.1)}",
      ".rw-state-btn.outline{border-color:var(--dsw-alias-border-l2,#d9d9de);background:transparent;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-state-btn.outline:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-state-btn:disabled{opacity:.55;cursor:default}",
      ".rw-access{flex:1;min-height:0;overflow:auto;padding:18px 16px 22px;display:flex;flex-direction:column;align-items:flex-start;text-align:left;animation:rw-rise .2s ease both;--rw-access-tint:var(--dsw-alias-state-warn-primary,#d9a03d)}",
      ".rw-access.permission{--rw-access-tint:var(--dsw-alias-state-warn-primary,#d9a03d)}",
      ".rw-access.delivery{--rw-access-tint:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-access.local{--rw-access-tint:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".rw-access-mark{width:34px;height:34px;border-radius:9px;display:grid;place-items:center;flex:none;color:var(--rw-access-tint);background:color-mix(in srgb,var(--rw-access-tint) 11%,var(--dsw-alias-bg-layer-1,#f6f6f7));border:1px solid color-mix(in srgb,var(--rw-access-tint) 26%,transparent);margin-bottom:9px}",
      ".rw-access-title{margin:0;font-size:14.5px;line-height:20px;font-weight:650;letter-spacing:-.01em;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-access-desc{margin:5px 0 0;max-width:360px;font-size:11.5px;line-height:17px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-access-rows{display:flex;flex-direction:column;gap:5px;margin-top:12px;width:100%;max-width:420px}",
      ".rw-access-row{display:flex;align-items:flex-start;gap:8px;font-size:11px;line-height:16px;min-width:0}",
      ".rw-access-k{flex:none;width:48px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-access-v{min-width:0;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-access-v.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px}",
      ".rw-access-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:13px}",
      ".rw-access-btn{height:27px;padding:0 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2,#d9d9de);background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:11px;font-weight:550;display:inline-flex;align-items:center;gap:5px;cursor:pointer}",
      ".rw-access-btn:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-access-btn.primary{background:var(--dsw-alias-label-primary,#1f2329);border-color:var(--dsw-alias-label-primary,#1f2329);color:var(--dsw-alias-bg-base,#fff)}",
      ".rw-access-btn.primary:hover{filter:brightness(1.12)}",
      ".rw-access-btn:disabled{opacity:.5;cursor:default}",
      ".rw-access-feedback{margin-top:8px;min-height:14px;font-size:10.5px;line-height:14px;color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-access-details{margin-top:12px;width:100%;max-width:420px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea);padding-top:8px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-access-details summary{cursor:pointer;list-style:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-access-details summary::-webkit-details-marker{display:none}",
      ".rw-access-details summary::before{content:'›';display:inline-block;margin-right:4px;transition:transform .12s ease}",
      ".rw-access-details[open] summary::before{transform:rotate(90deg)}",
      ".rw-access-details pre{margin:6px 0 0;padding:6px 7px;border-radius:5px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);font:10px/15px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-access-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-delivery-name{display:flex;align-items:center;gap:6px;margin-top:11px;width:100%;max-width:360px}",
      ".rw-delivery-input{flex:1;min-width:0;height:27px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,#d9d9de);border-radius:6px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:11px;outline:0}",
      ".rw-delivery-input:focus{border-color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-delivery-badge{flex:none;display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:4px;font-size:9px;font-weight:600;color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 11%,transparent);white-space:nowrap}",
      ".rw-access-badge{flex:none;display:inline-flex;align-items:center;height:16px;padding:0 5px;border-radius:4px;font-size:9px;font-weight:600;color:var(--dsw-alias-label-secondary,#59606a);background:var(--dsw-alias-bg-layer-2,#ececef);white-space:nowrap}",
      ".rw-access-badge.warn{color:var(--dsw-alias-state-warn-primary,#d9a03d);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 13%,transparent)}",
      ".rw-copy-report{display:flex;flex-direction:column;gap:0;max-height:320px;overflow:auto;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:7px;margin-top:8px}",
      ".rw-copy-report-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);font-size:10.5px;color:var(--dsw-alias-label-secondary,#59606a);position:sticky;top:0}",
      ".rw-copy-report-row{display:flex;align-items:flex-start;gap:7px;padding:7px 9px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);font-size:10.5px;line-height:15px}",
      ".rw-copy-report-row:last-child{border-bottom:0}",
      ".rw-copy-report-mark{flex:none;width:14px;text-align:center;font-weight:700}",
      ".rw-copy-report-row.ok .rw-copy-report-mark{color:var(--dsw-alias-state-success-primary,#1f9d55)}",
      ".rw-copy-report-row.fail .rw-copy-report-mark{color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".rw-copy-report-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".rw-copy-report-name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow-wrap:anywhere;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-copy-report-meta{font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b919b);overflow-wrap:anywhere}",
      ".rw-copy-report-warn{font-size:9.5px;color:var(--dsw-alias-state-warn-primary,#d9a03d);overflow-wrap:anywhere}",
      ".rw-copy-report-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px}",
      ".rw-copy-report-details{font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-copy-report-details summary{cursor:pointer;list-style:none}",
      ".rw-copy-report-details summary::-webkit-details-marker{display:none}",
      ".rw-copy-report-details summary::before{content:'›';display:inline-block;margin-right:4px;transition:transform .12s ease}",
      ".rw-copy-report-details[open] summary::before{transform:rotate(90deg)}",
      ".rw-copy-report-details pre{margin:5px 0 0;max-height:120px;overflow:auto;padding:6px 7px;border-radius:5px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);font:9.5px/14px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere}",
      ".rw-transfer-warning{font-size:9.5px;line-height:13px;color:var(--dsw-alias-state-warn-primary,#d9a03d);overflow-wrap:anywhere}",
      ".rw-tree-body{flex:1;min-height:0;display:flex;flex-direction:column;container-type:inline-size}",
      ".rw-tree-delivery{padding:2px 6px 8px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".rw-tree-delivery .rw-access{padding:10px 12px 12px}",
      ".rw-list-head{position:sticky;top:0;z-index:2;height:22px;flex:none;display:grid;grid-template-columns:minmax(0,1fr) 48px 80px 48px 64px;column-gap:8px;align-items:center;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-tertiary,#8b919b);font-size:9.5px;letter-spacing:.02em;box-sizing:border-box}",
      ".rw-col-btn{height:22px;padding:0;border:0;background:transparent;color:inherit;font:inherit;display:inline-flex;align-items:center;gap:3px;cursor:pointer;white-space:nowrap}",
      ".rw-list-head .rw-col-name{justify-self:stretch;padding-left:39px;box-sizing:border-box}",
      ".rw-col-btn:hover{color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-col-btn.active{color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".rw-col-name{width:100%;min-width:0;justify-content:flex-start;justify-self:start}",
      ".rw-col-size{width:100%;justify-content:flex-end;justify-self:end}",
      ".rw-col-mtime,.rw-col-date,.rw-col-perm,.rw-col-owner{width:100%;justify-content:flex-end;justify-self:end;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".rw-sort-arrow{font-size:9px;line-height:1;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-search{height:32px;flex:none;display:flex;align-items:center;gap:6px;padding:0 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".rw-search-icon{display:inline-flex;flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-search-input{flex:1;min-width:0;height:26px;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:11.5px;padding:0}",
      ".rw-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-search-clear{width:20px;height:20px;flex:none;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);cursor:pointer;padding:0}",
      ".rw-search-mode{height:20px;padding:0 5px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:4px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);font:inherit;font-size:9px;cursor:pointer;flex:none}",
      ".rw-search-mode.on{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".rw-search-clear:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-search-loading{display:flex;align-items:center;gap:8px;padding:12px 10px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-search-summary{flex:none;padding:6px 10px 4px;font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-search-results{flex:1;min-height:0;overflow:auto;padding:0 6px 10px}",
      ".rw-result{width:100%;display:flex;align-items:center;gap:7px;padding:5px 6px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;white-space:nowrap}",
      ".rw-result:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-result-icon{display:inline-flex;align-items:center;flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-result-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".rw-result-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;line-height:16px}",
      ".rw-result-meta{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:9.5px;line-height:13px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".rw-result-size{flex:none;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b);font-variant-numeric:tabular-nums}",
      ".rw-mark{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 20%,transparent);color:inherit;border-radius:2px;padding:0 1px}",
      ".rw-search-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:24px 12px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-search-empty-title{font-size:11.5px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-search-empty-hint{font-size:10px}",
      ".rw-details-toggle{height:22px;flex:none;padding:0 7px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);font:inherit;font-size:10.5px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;transition:background-color .12s ease,border-color .12s ease,color .12s ease}",
      ".rw-details-toggle:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-details-toggle.on{background:var(--dsw-alias-bg-layer-2,#ececef);border-color:var(--dsw-alias-border-l2,#d6d6dc);color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".rw-hover{display:block;min-width:0}",
      ".rw-hover>span{display:block;min-width:0}",
      ".rw-tree-body{position:relative}",
      ".rw-row{display:grid;grid-template-columns:minmax(0,1fr) 48px 80px 48px 64px;column-gap:8px;min-height:30px;padding:2px 8px;align-items:center;position:relative;pointer-events:auto;box-sizing:border-box}",
      ".rw-row:not(.detailed){align-items:center}",
      ".rw-name-cell{grid-column:1;display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden}",
      ".rw-size{grid-column:2;width:100%;margin:0;text-align:right;justify-self:stretch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".rw-date{grid-column:3;width:100%;margin:0;text-align:right;justify-self:stretch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".rw-perm-col{grid-column:4;width:100%;margin:0;text-align:right;justify-self:stretch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums}",
      ".rw-owner-col{grid-column:5;width:100%;margin:0;text-align:right;justify-self:stretch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b);font-variant-numeric:tabular-nums}",
      ".rw-row.drop-target{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 10%,transparent);outline:1px dashed var(--dsw-alias-brand-primary,#3f7cff);outline-offset:-1px}",
      ".rw-drop-overlay{position:absolute;top:76px;right:6px;bottom:8px;left:6px;z-index:4;display:flex;align-items:center;justify-content:center;pointer-events:none;background:color-mix(in srgb,var(--dsw-alias-bg-base,#fff) 82%,transparent);backdrop-filter:blur(2px);border:1px dashed var(--dsw-alias-brand-primary,#3f7cff);border-radius:8px}",
      ".rw-drop-card{display:flex;align-items:center;gap:8px;padding:10px 14px;border-radius:9px;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l2,#d6d6dc);color:var(--dsw-alias-label-primary,#1f2329);font-size:11.5px;box-shadow:0 8px 22px rgba(20,22,28,.12)}",
      ".rw-drop-icon{display:inline-flex;color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-transfers{position:relative;right:auto;bottom:auto;z-index:5;flex:none;display:flex;flex-direction:column;align-items:stretch;gap:0;width:100%;max-width:none;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-base,#fff)}",
      ".rw-transfer-toggle{width:100%;height:28px;padding:0 10px;border:0;border-radius:0;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:10px;display:flex;align-items:center;gap:5px;cursor:pointer;box-shadow:none;text-align:left}",
      ".rw-transfer-toggle:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-transfer-toggle.open{background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-transfer-count{min-width:15px;height:15px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-brand-primary,#3f7cff);color:#fff;font-size:9px;display:inline-flex;align-items:center;justify-content:center}",
      ".rw-transfer-summary{font:9.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap}",
      ".rw-transfer-spacer{flex:1}",
      ".rw-transfer-muted{color:var(--dsw-alias-label-tertiary,#8b919b);font-size:9px}",
      ".rw-transfer-panel{width:100%;max-height:220px;overflow:auto;border:0;border-radius:0;background:var(--dsw-alias-bg-base,#fff);box-shadow:none}",
      ".rw-inspector{position:absolute;left:0;right:0;bottom:0;z-index:9;max-height:58%;display:flex;flex-direction:column;border-top:1px solid var(--dsw-alias-border-l2,#d6d6dc);background:var(--dsw-alias-bg-base,#fff);box-shadow:0 -10px 30px rgba(20,22,28,.14);animation:rw-rise .16s ease}",
      ".rw-quicklook{max-width:calc(100vw - 48px);max-height:calc(100vh - 80px);width:min(720px,calc(100vw - 48px))}",
      ".rw-quicklook-shell{display:flex;flex-direction:column;min-height:0;outline:none}",
      ".rw-quicklook-nav{display:flex;align-items:center;gap:4px;padding:0 0 6px;flex:none}",
      ".rw-quicklook-hint{margin-left:auto;font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-quicklook-body{min-height:220px;max-height:calc(100vh - 180px);overflow:auto;display:flex;flex-direction:column}",
      ".rw-quicklook-body .rw-preview-loading{width:100%;min-height:220px}",
      ".rw-quicklook-body .rw-preview-wrap{min-height:220px;max-height:calc(100vh - 180px)}",
      ".rw-quicklook-error{padding:18px;color:var(--dsw-alias-state-error-primary,#ef4444);font-size:11px;line-height:17px;white-space:pre-wrap}",
      ".rw-inspector-head{display:flex;align-items:center;gap:7px;padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);flex:none;min-width:0}",
      ".rw-inspector-title{font-size:11.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%}",
      ".rw-inspector-sub{font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b919b);flex:none}",
      ".rw-inspector-spacer{flex:1}",
      ".rw-inspector-body{padding:7px 10px 10px;overflow:auto;display:flex;flex-direction:column;gap:4px}",
      ".rw-inspector-row{display:flex;gap:10px;font-size:10px;line-height:15px;min-width:0}",
      ".rw-inspector-k{width:46px;flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-inspector-v{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,#59606a);font-family:ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".rw-transfer-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);font-size:10px;color:var(--dsw-alias-label-secondary,#59606a);position:sticky;top:0;background:var(--dsw-alias-bg-layer-1,#f6f6f7);z-index:1}",
      ".rw-transfer-clear{height:20px;padding:0 6px;border:1px solid var(--dsw-alias-border-l2,#d6d6dc);border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:9.5px;cursor:pointer}",
      ".rw-transfer-clear:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-transfer-row{padding:8px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);display:flex;flex-direction:column;gap:4px}",
      ".rw-transfer-row:last-child{border-bottom:0}",
      ".rw-transfer-head{display:flex;align-items:center;gap:6px;min-width:0;font-size:10.5px}",
      ".rw-transfer-dir{color:var(--dsw-alias-brand-primary,#3f7cff);flex:none}",
      ".rw-transfer-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-transfer-state{flex:none;color:var(--dsw-alias-label-tertiary,#8b919b);font-size:9.5px}",
      ".rw-transfer-bar{height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2,#ececef);overflow:hidden}",
      ".rw-transfer-fill{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-brand-primary,#3f7cff);transition:width .2s linear}",
      ".rw-transfer-fill.failed{background:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".rw-transfer-fill.paused{background:var(--dsw-alias-state-warn-primary,#d9a03d)}",
      ".rw-transfer-meta{display:flex;justify-content:space-between;gap:8px;font:9.5px/13px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-transfer-error{display:flex;flex-direction:column;gap:1px;font-size:10px;color:var(--dsw-alias-state-error-primary,#ef4444);white-space:normal;overflow:visible}",
      ".rw-transfer-error-title{font-weight:600}",
      ".rw-transfer-error-hint{font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b919b);line-height:13px}",
      ".rw-transfer-details{font-size:9px;color:var(--dsw-alias-label-tertiary,#8b919b);margin-top:2px}",
      ".rw-transfer-details summary{cursor:pointer;list-style:none}",
      ".rw-transfer-details summary::-webkit-details-marker{display:none}",
      ".rw-transfer-details summary::before{content:'›';margin-right:3px;display:inline-block;transition:transform .12s ease}",
      ".rw-transfer-details[open] summary::before{transform:rotate(90deg)}",
      ".rw-transfer-details pre{margin:4px 0 0;max-height:72px;overflow:auto;padding:5px 6px;border-radius:5px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);font:9px/13px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word}",
      ".rw-transfer-actions{display:flex;align-items:center;gap:4px;flex-wrap:wrap}",
      ".rw-transfer-action{height:20px;padding:0 6px;border:1px solid var(--dsw-alias-border-l2,#d6d6dc);border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:9.5px;cursor:pointer}",
      ".rw-transfer-action:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-dialog-form{display:flex;flex-direction:column;gap:6px;font-size:11.5px;min-width:280px}",
      ".rw-dialog-label{font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b);margin-top:2px}",
      ".rw-dialog-hint{font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-dialog-value{min-width:300px;display:flex;flex-direction:column;gap:8px}",
      ".rw-dialog-grid{display:flex;flex-direction:column;gap:5px;font-size:11px}",
      ".rw-dialog-row{display:flex;align-items:baseline;gap:10px;min-width:0}",
      ".rw-dialog-row .rw-dialog-label{width:78px;flex:none}",
      ".rw-dialog-val{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,#59606a);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10.5px}",
      ".rw-dialog-copy{align-self:flex-start;height:22px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,#d6d6dc);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:10px;cursor:pointer}",
      ".rw-dialog-copy:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-dialog-checks{display:flex;gap:14px;align-items:center;padding:2px 0}",
      ".rw-perm-grid{display:flex;flex-direction:column;gap:4px;padding:2px 0}",
      ".rw-perm-row{display:flex;align-items:center;gap:10px;font-size:11px}",
      ".rw-perm-who{width:42px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-dialog-check{display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-dialog-select{height:28px;border:1px solid var(--dsw-alias-border-l2,#d6d6dc);border-radius:6px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:11px;padding:0 6px}",
      ".rw-dialog-error{margin-top:10px;padding:7px 8px;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 8%,transparent);color:var(--dsw-alias-state-error-primary,#ef4444);font-size:10px;line-height:15px;white-space:pre-wrap}",
      ".rw-operation-error{display:flex;flex-direction:column;gap:4px;white-space:normal}",
      ".rw-operation-error-title{font-size:11px;font-weight:600;line-height:16px}",
      ".rw-operation-error-hint{font-size:10px;line-height:15px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-operation-details{margin-top:2px;font-size:9.5px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-operation-details summary{cursor:pointer;list-style:none;display:inline-flex;align-items:center}",
      ".rw-operation-details summary::-webkit-details-marker{display:none}",
      ".rw-operation-details summary::before{content:'›';margin-right:3px;display:inline-block;transition:transform .12s ease}",
      ".rw-operation-details[open] summary::before{transform:rotate(90deg)}",
      ".rw-operation-detail-list{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px;margin:4px 0 0;font-size:9.5px}",
      ".rw-operation-detail-list dt{color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap}",
      ".rw-operation-detail-list dd{margin:0;color:var(--dsw-alias-label-primary,#1f2329);overflow-wrap:anywhere}",
      ".rw-operation-detail-pre{margin:4px 0 0;max-height:96px;overflow:auto;padding:5px 6px;border-radius:5px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);font:9px/13px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-dialog-list{max-height:160px;overflow:auto;display:flex;flex-direction:column;gap:2px;padding:4px 0}",
      ".rw-dialog-code{font:10.5px/16px ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all;white-space:normal;padding:8px;border-radius:6px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);border:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".rw-toolbar{display:flex;align-items:center;gap:6px;padding:5px 8px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);flex:none;min-width:0;overflow:hidden}",
      ".rw-commandbar{gap:3px}",
      ".rw-command-primary{height:24px;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,#d6d6dc);border-radius:6px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:10px;font-weight:600;display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap}",
      ".rw-command-primary:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-command-action{height:24px;padding:0 6px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:6px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:9.5px;display:inline-flex;align-items:center;gap:3px;cursor:pointer;white-space:nowrap;flex:none}",
      ".rw-command-action:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-command-label{white-space:nowrap}",
      ".rw-selection-label{white-space:nowrap}",
      ".rw-iconbtn{width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}",
      ".rw-iconbtn:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-iconbtn.on{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-iconbtn.danger:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 10%,transparent);color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".rw-toolbar-spacer{flex:1;min-width:4px}",
      ".rw-nav-group{display:inline-flex;align-items:center;gap:0;height:32px;padding:0 3px;flex:none;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".rw-navbtn{width:24px;height:26px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:12px/1 -apple-system,sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}",
      ".rw-navbtn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-navbtn:disabled{opacity:.28;cursor:default}",
      ".rw-nav-forward-icon{display:inline-flex;align-items:center;justify-content:center;transform:rotate(180deg)}",
      ".rw-path-field{flex:1;min-width:0;height:32px;display:flex;align-items:center;gap:2px;padding:0 4px 0 10px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);box-sizing:border-box}",
      ".rw-path-chevron{width:24px;height:24px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;flex:none}",
      ".rw-path-chevron:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-crumb-slash{flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-breadcrumb{flex:1;min-width:0;display:flex;align-items:center;gap:1px;overflow:hidden;font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap}",
      ".rw-path-input{flex:1;min-width:0;height:24px;padding:0 2px;border:0;border-radius:5px;outline:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);font:11.5px ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".rw-crumb{overflow:hidden;text-overflow:ellipsis;max-width:34%;padding:2px 3px;border-radius:4px;border:0;background:transparent;font:inherit;color:inherit;cursor:pointer}",
      ".rw-crumb:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-crumb.current{color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".rw-crumb-sep{flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-crumb-root{flex:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);font:inherit;cursor:pointer;padding:2px 3px;border-radius:4px}",
      ".rw-crumb-root:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-status{height:24px;flex:none;display:flex;align-items:center;gap:10px;padding:0 10px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea);color:var(--dsw-alias-label-tertiary,#8b919b);font-size:9.5px;background:var(--dsw-alias-bg-base,#fff);overflow:hidden;white-space:nowrap}",
      ".rw-status-sel{color:var(--dsw-alias-brand-primary,#3f7cff);font-weight:600}",
      ".rw-status-muted{color:var(--dsw-alias-label-tertiary,#8b919b);overflow:hidden;text-overflow:ellipsis}",
      ".rw-status-spacer{flex:1}",
      ".rw-inline-wrap{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}",
      ".rw-inline-input{flex:1;min-width:0;height:20px;padding:0 4px;border:1px solid var(--dsw-alias-brand-primary,#3f7cff);border-radius:4px;outline:0;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:11px}",
      ".rw-inline-edit-error{flex:1;min-width:0;color:var(--dsw-alias-state-error-primary,#ef4444);font-size:9px;line-height:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".rw-inline-edit-hint{color:var(--dsw-alias-label-tertiary,#8b919b);font-size:9px;line-height:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".rw-toolbar-btn{height:22px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:10px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap}",
      ".rw-toolbar-btn:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-toolbar-btn.on{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".rw-selection-bar{display:flex;align-items:center;gap:6px;padding:5px 8px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 6%,transparent);flex:none;font-size:10px;color:var(--dsw-alias-label-secondary,#59606a);overflow:hidden}",
      ".rw-selection-count{flex:none;font-weight:600;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-parent-row{cursor:pointer}",
      ".rw-parent-row .rw-name{font-weight:600}",
      ".rw-row.selected,.rw-row.selected.hovered{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 14%,transparent)}",
      ".rw-row.drop-target,.rw-row.drop-target.hovered{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 18%,transparent);outline:1px dashed var(--dsw-alias-brand-primary,#3f7cff);outline-offset:-1px}",
      "@container (max-width: 360px){.rw-command-label,.rw-selection-label{display:none}.rw-command-action{padding:0 5px}}",
      "@container (max-width: 340px){.rw-list-head,.rw-row{grid-template-columns:minmax(0,1fr) 44px 68px 46px 58px;column-gap:6px}.rw-list-head{padding:0 6px}.rw-row{padding:2px 6px}.rw-row.detailed{padding:3px 6px}.rw-list-head .rw-col-name{padding-left:39px}}",
      ".rw-row.detailed{min-height:38px;padding:3px 8px}",
      ".rw-row:hover,.rw-row.hovered{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 9%,var(--dsw-alias-bg-layer-1,#f6f6f7));transition:background-color .08s ease}",
      ".rw-row:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary,#3f7cff));outline-offset:-1px}",
      ".rw-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".rw-name-line{flex:1;min-width:0;display:flex;align-items:baseline;gap:5px;overflow:hidden}",
      ".rw-line1{display:flex;align-items:baseline;gap:6px;min-width:0}",
      ".rw-row.detailed .rw-line1{padding-right:0}",
      ".rw-name{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;line-height:16px}",
      ".rw-target{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8b919b);font-size:10.5px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".rw-meta-line{display:flex;align-items:center;gap:8px;min-width:0;font-size:9.5px;line-height:13px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap}",
      ".rw-perm{flex:none;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-owner{min-width:0;overflow:hidden;text-overflow:ellipsis}",
      ".rw-date{text-align:right;font-variant-numeric:tabular-nums;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-size{text-align:right;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b);font-variant-numeric:tabular-nums}",
      ".rw-line1 .rw-size{width:auto}",
      ".rw-meta-line .rw-date{width:auto;flex:none}",
      ".rw-info{margin:-12px -16px;width:calc(100% + 32px);font-size:10.5px}",
      ".rw-info-head{display:flex;align-items:center;gap:9px;padding:12px 14px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".rw-info-icon{width:28px;height:28px;flex:none;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-info-title{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".rw-info-name{font-size:11.5px;font-weight:600;line-height:16px;color:var(--dsw-alias-hovercard-label-primary,var(--dsw-alias-label-primary,#1f2329));overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".rw-info-type{font-size:9.5px;line-height:13px;color:var(--dsw-alias-hovercard-label-secondary,var(--dsw-alias-label-tertiary,#8b919b))}",
      ".rw-info-kv{display:flex;flex-direction:column;gap:4px;padding:8px 14px 4px}",
      ".rw-info-row{display:flex;align-items:baseline;gap:10px;font-size:10px;line-height:15px;min-width:0}",
      ".rw-info-key{width:46px;flex:none;color:var(--dsw-alias-hovercard-label-secondary,var(--dsw-alias-label-tertiary,#8b919b))}",
      ".rw-info-value{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-hovercard-label-primary,var(--dsw-alias-label-secondary,#59606a));font-family:ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".rw-info-foot{display:flex;align-items:center;gap:6px;padding:8px 14px 10px;margin-top:4px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".rw-info-path{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:9.5px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-info-copy{height:21px;flex:none;padding:0 7px;border:1px solid var(--dsw-alias-border-l2,#d6d6dc);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:9.5px;cursor:pointer}",
      ".rw-info-copy:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".rw-state-details{width:min(320px,100%);margin-top:20px;padding-top:10px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea);text-align:left}",
      ".rw-state-details summary{list-style:none;display:flex;align-items:center;gap:5px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b919b);cursor:pointer}",
      ".rw-state-details summary::-webkit-details-marker{display:none}",
      ".rw-state-details summary::before{content:'›';font-size:13px;line-height:1;transform:translateY(-1px)}",
      ".rw-state-details[open] summary::before{transform:rotate(90deg) translateX(-1px)}",
      ".rw-state-details pre{margin:8px 0 0;padding:8px 10px;border-radius:7px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-label-secondary,#59606a);font:10.5px/15px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;max-height:92px;overflow:auto}",
      ".rw-inline-error{display:flex;align-items:center;gap:6px;padding:6px 8px;margin:2px 4px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 8%,transparent);color:var(--dsw-alias-label-secondary,#59606a);font-size:11px;line-height:16px;min-width:0}",
      ".rw-inline-icon{display:inline-flex;color:var(--dsw-alias-state-warn-primary,#d9a03d);flex:none;margin-top:2px}",
      ".rw-inline-copy{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}",
      ".rw-inline-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-inline-note{flex:none;font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap}",
      ".rw-inline-more{border:0;background:transparent;color:var(--dsw-alias-brand-primary,#3f7cff);font:inherit;font-size:10px;cursor:pointer;flex:none;padding:0 2px}",
      ".rw-error-pre{margin:0;padding:10px 12px;border-radius:7px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);border:1px solid var(--dsw-alias-border-l1,#e7e7ea);font:10px/15px ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:50vh;overflow:auto;user-select:text}",
      ".rw-operation-progress{display:flex;align-items:center;gap:7px;margin-top:8px;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-inline-loading{display:flex;align-items:center;gap:7px;padding:6px 8px;margin:2px 4px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-spinner{width:11px;height:11px;border-radius:50%;border:1.5px solid var(--dsw-alias-border-l2,#d9d9de);border-top-color:var(--dsw-alias-brand-primary,#3f7cff);animation:rw-spin .8s linear infinite;flex:none}",
      ".rw-empty-state{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;margin:10px 8px;padding:28px 16px;text-align:center}",
      ".rw-empty-art{width:56px;height:56px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#8b919b);opacity:.75;margin-bottom:2px}",
      ".rw-empty-title{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-empty-tree{display:flex;align-items:center;gap:5px;padding:5px 8px;margin:1px 4px;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b);font-style:italic}",
      ".rw-loading-wrap{display:flex;flex-direction:column;flex:1;min-height:0}",
      ".rw-connecting{display:flex;align-items:center;gap:7px;padding:10px 12px 0;color:var(--dsw-alias-label-tertiary,#8b919b);font-size:10.5px}",
      ".rw-skel-list{flex:1;min-height:0;padding:14px 12px;display:flex;flex-direction:column;gap:12px;overflow:hidden}",
      ".rw-skel-group{border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);border-radius:14px;padding:10px}",
      ".rw-skel-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}",
      ".rw-skel-row{display:flex;align-items:center;gap:10px;padding:8px 6px}",
      // Skeleton bars must not ride the theme's surface layers: the DSH light
      // theme maps bg-layer-1/2/3 to the same white, which painted white bars on
      // white. A muted label-tertiary tint adapts to both themes, and the solid
      // fallback keeps them visible when color-mix is unavailable.
      ".rw-skel{background-color:#d8dade;background-color:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b919b) 30%,transparent);background-image:linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b919b) 16%,transparent) 25%,color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b919b) 40%,transparent) 37%,color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b919b) 16%,transparent) 63%);background-size:200% 100%;border-radius:6px;animation:rw-shimmer 1.2s linear infinite}",
      ".rw-skel-ico{width:16px;height:16px;border-radius:5px;flex:none}",
      ".rw-skel-title{width:38%;height:10px}",
      ".rw-skel-count{width:28px;height:10px;margin-left:auto}",
      ".rw-skel-avatar{width:26px;height:26px;border-radius:8px;flex:none}",
      ".rw-skel-lines{flex:1;display:flex;flex-direction:column;gap:6px}",
      ".rw-skel-line{height:9px}",
      ".rw-skel-line.short{height:8px;opacity:.7}",
      ".rw-skel-preview{flex:1;min-height:160px;padding:16px 14px;display:flex;flex-direction:column;gap:10px;overflow:hidden}",
      ".rw-preview-loading{flex:1 1 auto;min-height:200px;display:flex;flex-direction:column;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#f6f6f7);animation:rw-skel-appear .12s linear 300ms both}",
      ".rw-csv-wrap{flex:1;min-height:0;overflow:auto;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".rw-csv-table{border-collapse:collapse;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;min-width:100%;table-layout:auto}",
      ".rw-csv-table th,.rw-csv-table td{border-right:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);padding:3px 8px;text-align:left;vertical-align:top;max-width:360px;white-space:pre;overflow:hidden;text-overflow:ellipsis}",
      ".rw-csv-table thead th{position:sticky;top:0;background:var(--dsw-alias-bg-layer-1,#f6f6f7);font-weight:600;z-index:1}",
      ".rw-csv-table tbody tr:nth-child(even){background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".rw-preview-loading-caption{flex:none;display:flex;align-items:center;justify-content:center;gap:5px;padding:9px 12px;font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".rw-preview-loading-caption .rw-spinner{width:13px;height:13px;border-width:2px}",
      ".rw-preview-loading-size{color:var(--dsw-alias-label-tertiary,#8b919b);font-variant-numeric:tabular-nums}",
      ".rw-skel-doc{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:18px 12px;overflow:hidden;perspective:900px}",
      ".rw-skel-book{width:min(90%,400px);height:min(62%,300px);min-height:200px;position:relative;filter:drop-shadow(0 1px 0 rgba(255,255,255,.5))}",
      ".rw-skel-book-cover{position:absolute;inset:0;z-index:1;display:flex;align-items:stretch;padding:8px;border-radius:10px;background:linear-gradient(145deg,#e2e3e8,#c9cbd4);box-shadow:0 10px 26px rgba(20,22,28,.16),inset 0 0 0 1px rgba(255,255,255,.35)}",
      ".rw-skel-book::after{content:'';position:absolute;left:11px;right:11px;bottom:-4px;height:7px;border-radius:0 0 8px 8px;background:linear-gradient(180deg,#d4d5dc,#bfc1ca);z-index:0}",
      ".rw-skel-book-page{flex:1;min-width:0;display:flex;flex-direction:column;gap:8px;padding:15px 13px;background:#fff;border:1px solid #e4e4ea;overflow:hidden}",
      ".rw-skel-book-page.left{border-radius:7px 2px 2px 7px;transform:rotateY(3deg);transform-origin:right center;box-shadow:inset -14px 0 18px -18px rgba(20,22,28,.45)}",
      ".rw-skel-book-page.right{border-radius:2px 7px 7px 2px;transform:rotateY(-3deg);transform-origin:left center;box-shadow:inset 14px 0 18px -18px rgba(20,22,28,.45)}",
      ".rw-skel-book-spine{width:2px;flex:none;margin:5px 0;background:linear-gradient(180deg,#c7c9d2,#9fa2ae,#c7c9d2);border-radius:2px;box-shadow:0 0 5px rgba(20,22,28,.18)}",
      ".rw-skel-page-title{width:48%;height:10px;margin-bottom:2px}",
      ".rw-skel-page-line{height:6px}",
      ".rw-skel-page-footer{width:28%;height:6px;margin-top:auto;align-self:flex-end}",
      ".rw-skel-book-page .rw-skel{background:linear-gradient(90deg,#ececf0 25%,#dedee5 37%,#ececf0 63%);background-size:200% 100%}",
      ".rw-skel-media{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:18px 12px;overflow:hidden}",
      ".rw-skel-video{flex:1;min-height:180px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:18px 12px;overflow:hidden}",
      ".rw-skel-video-frame{width:min(100%,320px);aspect-ratio:16/9;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);display:flex;align-items:center;justify-content:center;overflow:hidden}",
      ".rw-skel-slide-lines{width:72%;display:flex;flex-direction:column;gap:9px}",
      ".rw-skel-video-timeline{width:min(100%,320px);display:flex;align-items:center}",
      ".rw-skel-sheet-wrap{flex:1;min-height:180px;display:flex;align-items:center;justify-content:center;padding:18px 12px;overflow:hidden}",
      ".rw-skel-sheet-grid{width:min(100%,360px);display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}",
      ".rw-skel-sheet-cell{height:12px;border-radius:3px}",
      ".rw-skel-sheet-head{height:15px}",
      ".rw-skel-doc-wrap{flex:1;min-height:200px;display:flex;align-items:center;justify-content:center;padding:18px 12px;overflow:hidden}",
      ".rw-skel-doc-page{width:min(76%,300px);min-height:180px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-base,#fff);display:flex;flex-direction:column;gap:8px;padding:18px 16px;box-sizing:border-box}",
      ".rw-skel-media-frame{position:relative;width:min(76%,300px);height:clamp(140px,42vh,200px);display:flex;align-items:center;justify-content:center;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:10px;background:linear-gradient(145deg,#ececf1,#e2e3e9);box-shadow:0 7px 20px rgba(20,22,28,.11);overflow:visible}",
      ".rw-skel-media-glyph{width:100%;height:100%;padding:18px;box-sizing:border-box;color:#b4b7c1;opacity:.55;position:relative;z-index:0}",
      ".rw-skel-media-frame::before{content:'';position:absolute;inset:8px -8px -8px 8px;border-radius:10px;border:1px solid #dfe0e6;background:#e4e5ea;z-index:-1;transform:rotate(1.5deg)}",
      ".rw-skel-media-frame::after{content:'';position:absolute;inset:0;z-index:1;background:linear-gradient(105deg,transparent 28%,rgba(255,255,255,.5) 48%,transparent 68%);transform:translateX(-100%);animation:rw-skel-sweep 1.7s ease-in-out infinite}",
      ".rw-skel-code-row{display:flex;align-items:center;gap:8px;min-width:0}",
      ".rw-skel-code-track{flex:1;min-width:0;display:flex}",
      ".rw-skel-line-no{width:13px;height:6px;flex:none;opacity:.55}",
      ".rw-skel-code{height:9px;flex:none}",
      ".rw-viewer-fallback{flex:1;min-height:0;display:flex;flex-direction:column;overflow:auto}",
      "@media (prefers-reduced-motion:reduce){.rw-state,.rw-state-art,.rw-skel,.rw-spinner,.rw-skel-media-frame::after{animation:none!important}}",
      ".tk-card{display:flex;align-items:flex-start;gap:14px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#1c1d21);transition:border-color .12s ease,background .12s ease}",
      ".tk-card:hover{border-color:var(--dsw-alias-border-l1,#2c2d31);background:var(--dsw-alias-bg-layer-2,#232529)}",
      ".tk-card-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:5px}",
      ".tk-card-title{display:flex;align-items:center;gap:8px;min-width:0}",
      ".tk-card-name{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tk-card-meta{display:flex;align-items:center;gap:6px;font-size:11.5px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9a9a);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tk-mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px}",
      ".tk-pill{display:inline-flex;align-items:center;height:18px;padding:0 7px;border-radius:999px;font-size:10px;line-height:1;color:var(--dsw-alias-label-secondary,#b8b8b8);background:var(--dsw-alias-bg-layer-2,#232529);border:1px solid var(--dsw-alias-border-l1,#2c2d31);white-space:nowrap;flex:none}",
      ".tk-card-actions{display:flex;align-items:center;gap:2px;flex:none}",
      ".tk-icon-btn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);cursor:pointer}",
      ".tk-icon-btn:hover{background:var(--dsw-alias-bg-layer-3,#2a2c31);color:var(--dsw-alias-label-primary,#e6e6e6)}",
      ".tk-icon-btn.danger:hover{color:var(--dsw-alias-state-error-primary,#ef4444)}",
      // empty states
      ".tk-empty{display:flex;flex:1 1 auto;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:48px 24px;text-align:center}",
      ".tk-empty-icon{display:flex;align-items:center;justify-content:center;width:56px;height:56px;margin-bottom:10px;border-radius:50%;color:var(--dsw-alias-brand-primary,#4c8dff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 12%,transparent)}",
      ".tk-empty-title{margin:0;font-size:16px;line-height:24px;font-weight:600}",
      ".tk-empty-body{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-tertiary,#9a9a9a);max-width:48ch}",
      ".tk-empty-actions{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;justify-content:center}",
      // import panel
      ".tk-import{border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#1c1d21);overflow:hidden}",
      ".tk-import-toggle{display:flex;align-items:center;gap:8px;width:100%;padding:11px 14px;border:none;background:transparent;color:inherit;font:inherit;cursor:pointer;text-align:left}",
      ".tk-import-toggle:hover{background:var(--dsw-alias-bg-layer-2,#232529)}",
      ".tk-import-title{font-size:12.5px;font-weight:600}",
      ".tk-import-title code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;font-weight:500;color:var(--dsw-alias-label-secondary,#b8b8b8)}",
      ".tk-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;font-size:10px;font-weight:600;color:var(--dsw-alias-brand-primary,#4c8dff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 14%,transparent)}",
      ".tk-import-chevron{margin-left:auto;color:var(--dsw-alias-label-tertiary,#9a9a9a);transition:transform .15s ease}",
      ".tk-import.open .tk-import-chevron{transform:rotate(180deg)}",
      ".tk-import-body{display:flex;flex-direction:column;gap:10px;padding:0 14px 14px}",
      ".tk-import-list{display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto;padding-right:2px}",
      ".tk-detected{display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1,#2c2d31);border-radius:9px}",
      ".tk-detected-main{flex:1;min-width:0}",
      ".tk-detected-name{font-size:12.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tk-detected-meta{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9a9a9a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tk-import-footer{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}",
      // form
      ".tk-form{display:flex;flex-direction:column;gap:14px;padding:16px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#1c1d21)}",
      ".tk-form-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px 12px}",
      ".tk-col-2{grid-column:span 2}.tk-col-3{grid-column:span 3}.tk-col-4{grid-column:span 4}.tk-col-6{grid-column:span 6}",
      ".tk-form-section{display:flex;flex-direction:column;gap:8px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l1,#2c2d31)}",
      ".tk-form-section-title{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".tk-seg{display:inline-flex;padding:2px;gap:2px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#232529);border:1px solid var(--dsw-alias-border-l1,#2c2d31);align-self:flex-start}",
      ".tk-seg button{height:26px;padding:0 12px;border:none;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#b8b8b8);font:inherit;font-size:12px;cursor:pointer}",
      ".tk-seg button.active{background:var(--dsw-alias-bg-layer-3,#2a2c31);color:var(--dsw-alias-label-primary,#e6e6e6)}",
      ".tk-form-footer{display:flex;align-items:center;justify-content:flex-end;gap:8px}",
      ".tk-form-footer .tk-spacer{flex:1}",
      // fields, select, status, trust, flow (shared with the directory picker)
      ".dsh-field{display:flex;flex-direction:column;gap:4px;min-width:0}",
      ".dsh-field-label{font-size:11px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-field-err{font-size:11px;line-height:14px;color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".dsh-hint{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-select{display:flex;align-items:center;gap:6px;flex:1 1 0%;min-width:0;height:32px;padding:0 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#36373b);background:var(--dsw-alias-bg-layer-2,#232529);color:var(--dsw-alias-label-primary,#e6e6e6);font-size:12px;line-height:16px;cursor:pointer;box-sizing:border-box}",
      ".dsh-select:hover:not(:disabled){border-color:var(--dsw-alias-border-l1,#2c2d31);background:var(--dsw-alias-bg-layer-1,#1c1d21)}",
      ".dsh-select:focus-visible,.dsh-select.open{border-color:var(--dsw-alias-brand-primary,#4c8dff);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 25%,transparent)}",
      ".dsh-select:disabled{opacity:.5;cursor:default}",
      ".dsh-select-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left}",
      ".dsh-select-chevron{flex:none;color:var(--dsw-alias-label-tertiary,#9a9a9a);transition:transform .12s ease}",
      ".dsh-select.open .dsh-select-chevron{transform:rotate(180deg)}",
      ".dsh-select-wrap{display:flex;min-width:0}",
      ".dsh-statusnote{display:flex;align-items:flex-start;gap:6px;padding:6px 10px;border-radius:10px;font-size:12px;line-height:16px;word-break:break-word}",
      ".dsh-statusnote.done{color:var(--dsw-alias-state-success-primary,#22c55e);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 10%,transparent)}",
      ".dsh-statusnote.error{color:var(--dsw-alias-state-error-primary,#ef4444);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 12%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 30%,transparent)}",
      ".dsh-statusnote.warning{color:var(--dsw-alias-state-warn-primary,#d9a03d);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 12%,transparent)}",
      ".dsh-statusnote.ongoing{color:var(--dsw-alias-state-business-primary,#4c8dff);background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4c8dff) 12%,transparent)}",
      ".dsh-statusnote-text{flex:1;min-width:0}",
      ".tk-saved{color:var(--dsw-alias-state-success-primary,#22c55e);margin:0;font-size:12px;line-height:18px}",
      ".dsh-delete-modal{width:min(440px,100%)}",
      ".dsh-trust-dialog{width:min(480px,100%)}",
      ".dsh-trust-dialog.dsh-trust-dialog{width:min(480px,100%)}",
      ".dsh-trust{display:flex;flex-direction:column;gap:10px}",
      ".dsh-trust-intro{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9a9a9a);word-break:break-word}",
      ".dsh-trust-row{display:flex;align-items:flex-start;gap:8px;font-size:12px;line-height:20px}",
      ".dsh-trust-label{flex:none;width:76px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-trust-value{flex:1;min-width:0;color:var(--dsw-alias-label-primary,#e6e6e6);word-break:break-all}",
      ".dsh-trust-fp{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:20px;color:var(--dsw-alias-label-primary,#e6e6e6);word-break:break-all}",
      ".dsh-trust-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
      ".tk-version{display:flex;align-items:center;gap:8px;margin-top:auto;padding-top:16px;border-top:1px solid var(--dsw-alias-border-l2,#36373b);font-size:11px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".tk-version-link{padding:0;border:0;background:none;color:var(--dsw-alias-link,#4e9bff);font:inherit;cursor:pointer;text-decoration:underline}",
      ".tk-version-link:hover{color:var(--dsw-alias-link-hover,#6cb0ff)}",
      ".tk-version-ok{color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-dialog{width:min(520px,100%);box-sizing:border-box;overflow-x:hidden}",
      ".dsh-remote-dialog.dsh-remote-dialog{width:min(520px,100%);box-sizing:border-box;overflow-x:hidden}",
      ".dsh-remote-pick,.dsh-remote-browse{display:flex;flex-direction:column;gap:10px;min-height:220px}",
      ".dsh-remote-label{font-size:11px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-header{display:flex;flex-direction:column;gap:8px;min-width:0;padding:10px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:12px;background:var(--dsw-alias-bg-layer-2,#232529);box-sizing:border-box}",
      ".dsh-remote-hostbar{display:flex;align-items:center;gap:8px;min-width:0}",
      ".dsh-remote-hosticon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:28px;height:28px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 12%,transparent);color:var(--dsw-alias-brand-primary,#4c8dff)}",
      ".dsh-remote-hostcontrol{display:flex;flex:1;min-width:0}",
      ".dsh-remote-hostcontrol .dsh-select{flex:1;min-width:0;width:100%}",
      ".dsh-remote-hostcontrol .dsh-remote-hostswitch{flex:1;min-width:0;max-width:none}",
      ".dsh-remote-hostcontrol .dsh-remote-hostpill{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dsh-remote-navbar{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}",
      ".dsh-remote-back{display:inline-flex;align-items:center;gap:2px;flex:none;height:26px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#b8b8b8);font:inherit;font-size:12px;line-height:16px;cursor:pointer}",
      ".dsh-remote-back:hover:not(:disabled){color:var(--dsw-alias-label-primary,#e6e6e6)}",
      ".dsh-remote-back:disabled{opacity:.45;cursor:default}",
      ".dsh-remote-back > svg{display:block;flex:none}",
      ".dsh-remote-footer{display:flex;justify-content:space-between;align-items:center;gap:8px}",
      ".dsh-remote-footer .dsh-remote-actions{margin-left:auto}",
      ".dsh-remote-empty{display:flex;align-items:center;justify-content:center;min-height:140px;padding:12px;border:1px dashed var(--dsw-alias-border-l2,#36373b);border-radius:12px;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-size:13px;text-align:center}",
      ".dsh-remote-hint{font-size:11px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-pathbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
      ".dsh-remote-hostswitch{flex:none;min-width:180px;max-width:220px}",
      ".dsh-remote-host-option{display:flex;align-items:center;gap:6px;min-width:0;width:100%}",
      ".dsh-remote-host-option-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dsh-remote-host-option-folder{flex:none;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:1px 5px;border-radius:4px;background:color-mix(in srgb,var(--dsw-alias-label-tertiary,#8b919b) 12%,transparent);color:var(--dsw-alias-label-tertiary,#8b919b);font-size:10px;line-height:14px;box-sizing:border-box}",
      ".dsh-remote-path{flex:1;min-width:0;font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary,#b8b8b8);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".dsh-remote-path-input{flex:1 1 180px;min-width:120px;height:26px;box-sizing:border-box;padding:0 7px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:6px;background:var(--dsw-alias-bg-layer-1,#1c1d21);color:var(--dsw-alias-label-primary,#e6e6e6);font:12px/16px ui-monospace,SFMono-Regular,Menlo,monospace;outline:none}",
      ".dsh-remote-path-input::placeholder{color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-path-input:focus{border-color:var(--dsw-alias-state-business-primary,#3b82f6);box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-state-business-primary,#3b82f6) 18%,transparent)}",
      ".dsh-remote-path-input:disabled{opacity:.6}",
      ".dsh-remote-path-error{padding:0 2px;font-size:11px;line-height:15px;color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".dsh-remote-issue{display:flex;flex-direction:column;gap:4px;padding:10px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 30%,transparent);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 10%,transparent);color:var(--dsw-alias-label-secondary,#b8b8b8);font-size:12px;line-height:18px}",
      ".dsh-remote-issue-title{color:var(--dsw-alias-state-error-primary,#ef4444);font-size:13px;line-height:18px;font-weight:600}",
      ".dsh-remote-issue-target{min-width:0;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9a9a);overflow-wrap:anywhere}",
      ".dsh-remote-issue-target code{color:var(--dsw-alias-label-secondary,#b8b8b8);font-family:ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".dsh-remote-issue-copy,.dsh-remote-issue-hint{margin:0}",
      ".dsh-remote-issue-hint{color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-issue-details{min-width:0}",
      ".dsh-remote-issue-details summary{width:max-content;max-width:100%;cursor:pointer;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-issue-detail{margin-top:4px;white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-issue-actions{display:flex;justify-content:flex-end;margin-top:2px}",
      ".dsh-remote-list{display:flex;flex-direction:column;gap:2px;width:100%;height:240px;box-sizing:border-box;overflow-y:auto;overflow-x:hidden}",
      ".dsh-remote-row{display:flex;align-items:center;gap:8px;width:100%;min-width:0;box-sizing:border-box;padding:6px 8px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary,#e6e6e6);font-size:13px;line-height:18px;text-align:left;cursor:pointer}",
      ".dsh-remote-row-withmeta{display:grid;grid-template-columns:minmax(0,1fr) 78px 78px 66px;align-items:center;gap:8px}",
      ".dsh-remote-row:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#232529)}",
      ".dsh-remote-row:disabled{opacity:.5;cursor:default}",
      ".dsh-remote-row-file{cursor:default;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-row-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dsh-remote-row-withmeta .dsh-remote-row-name{display:flex;align-items:center;gap:8px;flex:none;min-width:0;overflow:hidden;text-overflow:clip;white-space:normal}",
      ".dsh-remote-row-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dsh-remote-row-file .dsh-remote-row-name{padding-left:22px}",
      ".dsh-remote-row-file.dsh-remote-row-withmeta .dsh-remote-row-name{padding-left:22px}",
      ".dsh-remote-row-meta{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9a9a);font-variant-numeric:tabular-nums}",
      ".dsh-remote-list-head{position:sticky;top:0;z-index:2;display:grid;grid-template-columns:minmax(0,1fr) 78px 78px 66px;align-items:center;gap:8px;width:100%;height:22px;box-sizing:border-box;padding:0 8px;font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9a9a);background:var(--dsw-alias-bg-layer-2,#232529);flex:none}",
      ".dsh-remote-list-head > span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".dsh-remote-list-head > span:first-child{padding-left:22px}",
      ".dsh-remote-newfolder-entry{display:flex;flex-direction:column;gap:4px;padding:2px 0}",
      ".dsh-remote-newfolder-row{display:flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid var(--dsw-alias-brand-primary,#4c8dff);border-radius:8px;background:var(--dsw-alias-bg-layer-2,#232529)}",
      ".dsh-remote-newfolder-row > svg{flex:none;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-newfolder-input{flex:1;min-width:0;height:26px;box-sizing:border-box;padding:0 4px;border:0;background:transparent;color:var(--dsw-alias-label-primary,#e6e6e6);font-size:12px;line-height:16px;outline:none}",
      ".dsh-remote-newfolder-action{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);cursor:pointer}",
      ".dsh-remote-newfolder-action:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1,#1c1d21);color:var(--dsw-alias-label-primary,#e6e6e6)}",
      ".dsh-remote-newfolder-action.is-primary{color:var(--dsw-alias-brand-primary,#4c8dff)}",
      ".dsh-remote-newfolder-action:disabled{opacity:.45;cursor:default}",
      ".dsh-remote-newfolder-error{padding:0 8px;font-size:11px;line-height:15px;color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".dsh-remote-filter{display:flex;align-items:center;gap:6px;flex:none;width:100%;height:30px;box-sizing:border-box;padding:0 8px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#1c1d21)}",
      ".dsh-remote-filter:focus-within{border-color:var(--dsw-alias-state-business-primary,#3b82f6)}",
      ".dsh-remote-filter-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-filter-input{flex:1;min-width:0;height:100%;box-sizing:border-box;padding:0;border:0;border-radius:0;background:transparent;color:var(--dsw-alias-label-primary,#e6e6e6);font-size:13px;line-height:18px;outline:none}",
      ".dsh-remote-filter-input::placeholder{color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-filter-input:focus{border-color:transparent}",
      ".dsh-remote-filter-input:disabled{opacity:.6}",
      ".dsh-remote-filter-clear{display:inline-flex;align-items:center;justify-content:center;flex:none;width:20px;height:20px;padding:0;border:0;border-radius:50%;background:transparent;color:var(--dsw-alias-label-tertiary,#9a9a9a);cursor:pointer}",
      ".dsh-remote-filter-clear:hover{background:var(--dsw-alias-bg-layer-2,#232529);color:var(--dsw-alias-label-primary,#e6e6e6)}",
".dsh-remote-error{display:flex;align-items:flex-start;gap:6px;padding:8px 10px;border-radius:10px;color:var(--dsw-alias-state-error-primary,#ef4444);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 12%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 30%,transparent);font-size:12px;line-height:16px;word-break:break-word}",
      ".dsh-remote-actions{display:flex;justify-content:flex-end;gap:8px}",
      ".dsh-flow{display:flex;flex-direction:column;gap:10px;min-height:0}",
      ".dsh-remote-scope{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 4px;margin-top:-10px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 22%,transparent);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 8%,transparent);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#b8b8b8)}",
      ".dsh-remote-scope strong{font-weight:600;color:var(--dsw-alias-brand-primary,#4c8dff)}",
      ".dsh-tabs{display:flex;gap:4px;flex:none}",
      ".dsh-tab{display:inline-flex;align-items:center;height:28px;padding:0 12px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,#b8b8b8);font-size:12px;line-height:16px;cursor:pointer}",
      ".dsh-tab:hover:not(.active){background:var(--dsw-alias-bg-layer-2,#232529)}",
      ".dsh-tab.active{color:var(--dsw-alias-label-primary,#e6e6e6);background:var(--dsw-alias-bg-layer-2,#232529);border-color:var(--dsw-alias-border-l1,#2c2d31)}",
      ".dsh-local-actions{display:flex;justify-content:flex-end;gap:8px}",
      ".dsh-remote-browse.is-native{min-height:0}",
      ".dsh-remote-native{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;min-height:0;padding:24px 16px;border:1px dashed var(--dsw-alias-border-l2,#36373b);border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#232529) 65%,transparent);text-align:center}",
      ".dsh-remote-native-icon{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 12%,transparent);color:var(--dsw-alias-brand-primary,#4c8dff)}",
      ".dsh-remote-native-title{font-size:14px;line-height:20px;font-weight:600;color:var(--dsw-alias-label-primary,#e6e6e6)}",
      ".dsh-remote-native-desc{margin:0;max-width:300px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9a9a9a)}",
      ".dsh-remote-native .dsh-local-actions{justify-content:center;margin-top:2px}",
      ".dsh-newfolder{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--dsw-alias-border-l2,#36373b);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#1c1d21)}",
      ".dsh-newfolder-input{height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2,#36373b);background:var(--dsw-alias-bg-layer-2,#232529);color:var(--dsw-alias-label-primary,#e6e6e6);font-size:13px;width:100%;box-sizing:border-box}",
      // Sidebar presence dot on remote workspace rows. DSH 0.2.1 exposes no slot
      // for decorating a workspace row, so the row's own stable data-row-key
      // ("workspace:<id>") carries our data-ssh-presence attribute and the dot is
      // drawn by ::after — no extra DOM node for React to reconcile. Hidden on
      // hover so the stock row actions keep their place.
      '[data-row-key^="workspace:"][data-ssh-presence]::after{content:"";flex:none;width:6px;height:6px;border-radius:999px;margin-inline-start:8px;background:var(--dsw-alias-label-tertiary,#8b949e)}',
      '[data-row-key^="workspace:"][data-ssh-presence="online"]::after{background:#22c55e;box-shadow:0 0 0 3px rgba(34,197,94,.16)}',
      '[data-row-key^="workspace:"][data-ssh-presence="offline"]::after{background:#ef4444;box-shadow:0 0 0 3px rgba(239,68,68,.16)}',
      '[data-row-key^="workspace:"]:hover::after{display:none}',
      // A remote workspace swaps the stock folder glyph for a small server mark
      // (same slot position, theme colour) and shows the host (plus its connection
      // folder path when grouped) as a chip before the project name.
      '[data-ssh-remote] > span:first-child{display:none}',
      '[data-ssh-remote]::before{content:"";flex:none;width:16px;height:16px;background:currentColor;color:var(--dsw-alias-label-tertiary,#9a9a9a);-webkit-mask:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2016%2016%22%3E%3Crect%20x%3D%222%22%20y%3D%222.6%22%20width%3D%2212%22%20height%3D%224.6%22%20rx%3D%221.2%22%2F%3E%3Crect%20x%3D%222%22%20y%3D%228.8%22%20width%3D%2212%22%20height%3D%224.6%22%20rx%3D%221.2%22%2F%3E%3Ccircle%20cx%3D%224.4%22%20cy%3D%224.9%22%20r%3D%22.8%22%2F%3E%3Ccircle%20cx%3D%224.4%22%20cy%3D%2211.1%22%20r%3D%22.8%22%2F%3E%3C%2Fsvg%3E") no-repeat center/contain;mask:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2016%2016%22%3E%3Crect%20x%3D%222%22%20y%3D%222.6%22%20width%3D%2212%22%20height%3D%224.6%22%20rx%3D%221.2%22%2F%3E%3Crect%20x%3D%222%22%20y%3D%228.8%22%20width%3D%2212%22%20height%3D%224.6%22%20rx%3D%221.2%22%2F%3E%3Ccircle%20cx%3D%224.4%22%20cy%3D%224.9%22%20r%3D%22.8%22%2F%3E%3Ccircle%20cx%3D%224.4%22%20cy%3D%2211.1%22%20r%3D%22.8%22%2F%3E%3C%2Fsvg%3E") no-repeat center/contain}',
      '[data-ssh-remote]:hover::before{display:none}',
      '[data-ssh-host]::before{content:attr(data-ssh-host);display:inline-block;margin-inline-end:6px;padding:0 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-2,#2a2b30);color:var(--dsw-alias-label-secondary,#b8b8b8);font-size:10px;line-height:16px;vertical-align:middle;max-width:88px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '[data-ssh-host][data-ssh-folder]::before{content:attr(data-ssh-host) " · " attr(data-ssh-folder);max-width:180px}',
      "@media (max-width:560px){.tk-form-grid{grid-template-columns:1fr}.tk-col-2,.tk-col-3,.tk-col-4,.tk-col-6{grid-column:1/-1}.tk-card{flex-direction:column}.tk-card-actions{width:100%;justify-content:flex-end}}",
      // ---------- v0.4 redesign: connection manager ----------
      "@keyframes tk-rise{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:translateY(0)}}",
      "@keyframes tk-pop{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:none}}",
      "@keyframes tk-out{from{opacity:1;transform:none}to{opacity:0;transform:translateY(6px) scale(.992)}}",
      "@keyframes tk-shimmer{from{background-position:200% 0}to{background-position:-200% 0}}",
      "@keyframes tk-fade{from{opacity:0}to{opacity:1}}",
      "@keyframes tk-spin{to{transform:rotate(360deg)}}",
      ".tk-page{max-width:760px;gap:0;padding:24px 26px 16px;animation:tk-fade .2s ease both}",
      ".tk-head{padding:0 0 0;border-bottom:0;margin-bottom:18px;align-items:flex-start}",
      ".tk-title{font-size:20px;line-height:28px;font-weight:650;letter-spacing:-.015em}",
      ".tk-sub{margin:3px 0 0;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary,#8b919b);max-width:52ch}",
      ".tk-split{display:flex;height:32px;border-radius:9px;overflow:hidden;background:var(--dsw-alias-label-primary,#1f2329);color:var(--dsw-alias-bg-base,#fff);box-shadow:0 1px 2px rgba(0,0,0,.12);flex:none;margin-left:auto}",
      ".tk-split button{border:0;background:transparent;color:inherit;height:32px;font:inherit;font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;gap:6px;padding:0 12px;cursor:pointer;transition:filter .12s ease,background-color .12s ease}",
      ".tk-split button:hover{filter:brightness(1.12)}",
      ".tk-split .tk-split-chev{width:28px;padding:0;justify-content:center;border-left:1px solid rgba(255,255,255,.18)}",
      ".tk-split-chev:hover{background:rgba(255,255,255,.08)}",
      ".tk-searchbar{display:flex;align-items:center;gap:8px;height:36px;margin:0 0 14px;padding:0 10px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:10px;transition:border-color .14s ease,box-shadow .14s ease}",
      ".tk-searchbar:focus-within{border-color:var(--dsw-alias-brand-primary,#3f7cff);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 16%,transparent)}",
      ".tk-searchbar svg{flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tk-searchbar input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:12.5px}",
      ".tk-searchbar input::placeholder{color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tk-search-clear{flex:none;width:20px;height:20px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background-color .12s ease,color .12s ease}",
      ".tk-search-clear:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tk-search-count{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b919b);font-variant-numeric:tabular-nums;transition:color .12s ease}",
      ".tk-list{padding-bottom:4px}",
      ".tk-group{background:var(--dsw-alias-bg-layer-1,#f6f6f7);border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:14px;padding:6px 8px 8px;margin-bottom:12px;animation:tk-rise .2s ease both}",
      ".tk-group-nested{background:transparent;border:0;border-left:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:0;padding:0 0 0 10px;margin:2px 0 2px 14px;animation:none}",
      ".tk-group-head{display:flex;align-items:center;gap:7px;height:32px;padding:0 6px;border-radius:8px;cursor:pointer;transition:background-color .12s ease}",
      ".tk-group-head:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".tk-group-head:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#3f7cff);outline-offset:-2px}",
      ".tk-chevron{display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;flex:none;color:var(--dsw-alias-label-tertiary,#8b919b);transition:transform .18s cubic-bezier(.2,.8,.2,1)}",
      ".tk-chevron.collapsed{transform:rotate(-90deg)}",
      ".tk-folder-ico{display:inline-flex;align-items:center;flex:none;color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tk-group-title{font-size:12.5px;line-height:18px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".tk-count-pill{flex:none;font-size:10.5px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8b919b);background:var(--dsw-alias-bg-layer-2,#ececef);border-radius:999px;padding:0 6px;font-variant-numeric:tabular-nums}",
      ".tk-group-add{margin-left:auto;flex:none;width:24px;height:24px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);cursor:pointer;opacity:0;display:inline-flex;align-items:center;justify-content:center;transition:opacity .12s ease,background-color .12s ease,color .12s ease}",
      ".tk-group-head:hover .tk-group-add,.tk-group-head:focus-within .tk-group-add{opacity:1}",
      ".tk-group-add:hover{background:var(--dsw-alias-bg-layer-3,#e3e3e7);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tk-group-body{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .2s cubic-bezier(.2,.8,.2,1),opacity .16s ease}",
      ".tk-group-body.is-collapsed{grid-template-rows:0fr;opacity:0}",
      ".tk-group-inner{overflow:hidden;display:flex;flex-direction:column;gap:2px;min-height:0}",
      ".tk-empty-folder{height:28px;display:flex;align-items:center;padding:0 8px 0 28px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tk-host-row{display:flex;align-items:center;gap:10px;min-height:44px;padding:6px 6px 6px 8px;border-radius:10px;cursor:pointer;transition:background-color .14s ease,box-shadow .14s ease}",
      ".tk-host-row:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".tk-host-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#3f7cff);outline-offset:-2px}",
      ".tk-host-row.active{background:var(--dsw-alias-bg-layer-2,#ececef);box-shadow:inset 0 0 0 1.5px var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tk-avatar{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;flex:none;font-size:12px;line-height:1;font-weight:650;user-select:none;transition:transform .16s cubic-bezier(.2,.8,.2,1)}",
      ".tk-host-row:hover .tk-avatar{transform:scale(1.045)}",
      ".tk-avatar.lg{width:40px;height:40px;border-radius:11px;font-size:15px}",
      ".tk-host-main{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}",
      ".tk-host-name{font-size:13px;line-height:18px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".tk-host-meta{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".tk-auth-chip{display:inline-flex;align-items:center;gap:4px;flex:none;height:20px;padding:0 7px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-2,#ececef);font-size:10.5px;color:var(--dsw-alias-label-secondary,#59606a);transition:opacity .12s ease}",
      ".tk-auth-chip svg{color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tk-kebab-wrap{flex:none;display:inline-flex}",
      ".tk-kebab{width:26px;height:26px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);cursor:pointer;opacity:0;display:inline-flex;align-items:center;justify-content:center;transition:opacity .12s ease,background-color .12s ease,color .12s ease}",
      ".tk-host-row:hover .tk-kebab,.tk-host-row:focus-within .tk-kebab,.tk-host-row.active .tk-kebab,.tk-kebab.open{opacity:1}",
      ".tk-kebab:hover{background:var(--dsw-alias-bg-layer-3,#e3e3e7);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tk-mark{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 20%,transparent);color:inherit;border-radius:3px;padding:0 1px}",
      ".tk-result{animation:tk-rise .16s ease both}",
      ".tk-skeleton{display:flex;flex-direction:column;gap:12px}",
      ".tk-skel-card{display:flex;align-items:center;gap:12px;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:14px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tk-skel{background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2,#ececef) 25%,var(--dsw-alias-bg-layer-3,#e3e3e7) 37%,var(--dsw-alias-bg-layer-2,#ececef) 63%);background-size:200% 100%;animation:tk-shimmer 1.2s linear infinite;border-radius:7px}",
      ".tk-skel-avatar{width:30px;height:30px;border-radius:9px;flex:none}",
      ".tk-skel-lines{flex:1;display:flex;flex-direction:column;gap:6px}",
      ".tk-skel-line{height:10px;border-radius:5px}",
      ".tk-empty{padding:40px 20px 32px;animation:tk-fade .2s ease both}",
      ".tk-empty-art{width:92px;height:92px;border-radius:24px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);border:1px solid var(--dsw-alias-border-l1,#e7e7ea);display:grid;place-items:center;color:var(--dsw-alias-brand-primary,#3f7cff);position:relative}",
      ".tk-empty-art::after{content:'';position:absolute;inset:-10px;border-radius:32px;border:1px dashed var(--dsw-alias-border-l1,#e7e7ea)}",
      ".tk-empty-title{margin:22px 0 0;font-size:15px;line-height:22px;font-weight:650;letter-spacing:-.01em}",
      ".tk-empty-body{margin:6px 0 0;max-width:340px;text-align:center;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tk-empty-actions{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;justify-content:center}",
      ".tk-candidates{width:min(420px,100%);margin-top:24px;padding:8px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);border-radius:12px}",
      ".tk-candidates-head{padding:2px 8px 6px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tk-candidate{display:flex;align-items:center;gap:10px;padding:8px;border-radius:8px;transition:background-color .12s ease}",
      ".tk-candidate:hover{background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".tk-candidate .tk-avatar{width:28px;height:28px;border-radius:8px;font-size:11px}",
      ".tk-import{border:1px dashed var(--dsw-alias-border-l2,#d9d9de);border-radius:10px;background:transparent;overflow:hidden;margin-top:6px}",
      ".tk-import.open{background:var(--dsw-alias-bg-layer-1,#f6f6f7);border-style:solid}",
      ".tk-import-toggle{display:flex;align-items:center;gap:8px;width:100%;height:36px;padding:0 11px;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:12px;cursor:pointer;text-align:left;transition:background-color .12s ease}",
      ".tk-import-toggle:hover{background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tk-import-title{font-size:12px;font-weight:500}",
      ".tk-import-title code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tk-import-chevron{margin-left:auto;color:var(--dsw-alias-label-tertiary,#8b919b);transition:transform .18s cubic-bezier(.2,.8,.2,1)}",
      ".tk-import.open .tk-import-chevron{transform:rotate(180deg)}",
      ".tk-import-body{display:grid;grid-template-rows:1fr;opacity:1;transition:grid-template-rows .2s cubic-bezier(.2,.8,.2,1),opacity .16s ease}",
      ".tk-import-body.is-closed{grid-template-rows:0fr;opacity:0}",
      ".tk-import-inner{overflow:hidden;display:flex;flex-direction:column;gap:10px;padding:0 14px 14px}",
      ".tk-version{display:flex;align-items:center;justify-content:flex-end;gap:8px;margin-top:auto;padding-top:14px;border-top:0;font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tk-editor-dialog{width:min(540px,100%);gap:0;padding:0;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l2,#d9d9de);border-radius:16px}",
      ".tk-editor{display:flex;flex-direction:column;min-height:0;max-height:min(86vh,840px);animation:tk-pop .2s cubic-bezier(.2,.8,.2,1) both}",
      ".tk-editor.is-closing{animation:tk-out .15s ease forwards}",
      ".tk-editor-head{display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);flex:none}",
      ".tk-editor-title{margin:0;font-size:15px;line-height:21px;font-weight:650;letter-spacing:-.01em}",
      ".tk-editor-sub{margin:1px 0 0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".tk-editor-close{margin-left:auto;flex:none;width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background-color .12s ease,color .12s ease}",
      ".tk-editor-close:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tk-editor-body{padding:16px 18px;display:flex;flex-direction:column;gap:12px;overflow:auto;min-height:0}",
      ".tk-form-card{background:var(--dsw-alias-bg-layer-1,#f6f6f7);border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:12px;padding:12px 14px 14px}",
      ".tk-form-card-title{margin:0 0 10px;font-size:11.5px;line-height:16px;font-weight:600;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tk-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}",
      ".tk-col-2,.tk-col-3{grid-column:span 1}.tk-col-4,.tk-col-6{grid-column:1/-1}",
      ".tk-editor .dsh-field-label{font-size:10.5px;line-height:14px}",
      ".tk-editor .dsh-field input,.tk-editor .dsh-field .dsh-input{height:32px;border-radius:8px;font-size:12px}",
      ".tk-editor-foot{display:flex;align-items:center;gap:8px;padding:12px 18px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);flex:none}",
      ".tk-editor-foot .tk-spacer{flex:1}",
      ".tk-seg{display:inline-flex;padding:2px;gap:2px;border-radius:8px;background:var(--dsw-alias-bg-base,#fff);border:1px solid var(--dsw-alias-border-l2,#d9d9de)}",
      ".tk-seg button{height:26px;padding:0 11px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:11.5px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:background-color .12s ease,color .12s ease,box-shadow .12s ease}",
      ".tk-seg button.active{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}",
      ".tk-danger-btn{background:var(--dsw-alias-state-error-primary,#ef4444)!important;color:#fff!important;border-color:transparent!important}",
      ".tk-danger-btn:hover{filter:brightness(1.06)}",
      ".tk-folder-dialog{width:min(420px,100%)}",
      ".tk-host-wrap{display:flex;flex-direction:column;gap:2px}",
      ".tk-advanced-toggle{display:inline-flex;align-items:center;gap:5px;margin:10px 0 0;padding:0;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);font:inherit;font-size:11px;cursor:pointer;transition:color .12s ease}",
      ".tk-advanced-toggle:hover{color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tk-advanced-chev{transition:transform .18s cubic-bezier(.2,.8,.2,1)}",
      ".tk-advanced-chev.open{transform:rotate(180deg)}",
      ".tk-advanced{display:flex;flex-direction:column;gap:6px;margin-top:8px;animation:tk-rise .16s ease both}",
      ".tk-alert{display:flex;align-items:center;gap:8px;margin-bottom:12px}",
      ".tk-alert .dsh-statusnote{flex:1;margin:0}",
      "@media (max-width:560px){.tk-form-grid{grid-template-columns:1fr}.tk-col-2,.tk-col-3,.tk-col-4,.tk-col-6{grid-column:1/-1}.tk-auth-chip{display:none}}",
      "@media (prefers-reduced-motion:reduce){.tk-page,.tk-group,.tk-empty,.tk-editor,.tk-editor.is-closing,.tk-result,.tk-skel,.tk-advanced{animation:none!important}.tk-group-body,.tk-import-body,.tk-chevron,.tk-avatar,.tk-host-row,.tk-kebab,.tk-group-add,.tk-advanced-chev{transition:none!important}}",
      // ---------- v0.9 connection manager layout ----------
      ".tkx-page{max-width:1180px;padding:22px 28px 16px;display:flex;flex-direction:column;gap:16px}",
      ".tkx-head{display:flex;align-items:flex-start;gap:16px;margin:0}",
      ".tkx-head-actions{display:flex;align-items:center;gap:8px;margin-left:auto;flex:none}",
      ".tkx-title{margin:0;font-size:22px;line-height:30px;font-weight:650;letter-spacing:-.02em}",
      ".tkx-sub{margin:3px 0 0;font-size:12px;line-height:17px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}",
      ".tkx-stat{display:flex;align-items:center;gap:11px;min-width:0;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tkx-stat-icon{width:34px;height:34px;flex:none;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tkx-stat-brand .tkx-stat-icon{color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 12%,transparent)}",
      ".tkx-stat-ok .tkx-stat-icon{color:var(--dsw-alias-state-success-primary,#22c55e);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 12%,transparent)}",
      ".tkx-stat-warn .tkx-stat-icon{color:var(--dsw-alias-state-warn-primary,#d9a03d);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 12%,transparent)}",
      ".tkx-stat-main{display:flex;flex-direction:column;gap:1px;min-width:0}",
      ".tkx-stat-label{font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap}",
      ".tkx-stat-value{font-size:20px;line-height:25px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2329);font-variant-numeric:tabular-nums}",
      ".tkx-body{display:grid;grid-template-columns:208px minmax(0,1fr);gap:14px;align-items:start;min-height:440px}",
      ".tkx-rail{border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);padding:8px;display:flex;flex-direction:column;gap:4px;min-height:0}",
      ".tkx-rail-head{display:flex;align-items:center;gap:8px;padding:4px 6px 7px}",
      ".tkx-rail-head h3{margin:0;font-size:11.5px;line-height:16px;font-weight:650;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tkx-rail-add{margin-left:auto;width:24px;height:24px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
      ".tkx-rail-add:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-rail-list{display:flex;flex-direction:column;gap:1px;min-height:0}",
      ".tkx-folder-row{display:flex;align-items:center;gap:7px;min-height:30px;padding:0 8px;border-radius:7px;color:var(--dsw-alias-label-secondary,#59606a);font-size:11.5px;cursor:pointer;transition:background-color .12s ease,color .12s ease}",
      ".tkx-folder-row:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-folder-row.is-active{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".tkx-folder-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#3f7cff);outline-offset:-2px}",
      ".tkx-folder-icon{display:inline-flex;flex:none;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-folder-row.is-active .tkx-folder-icon{color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tkx-folder-name{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-folder-count{flex:none;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b);font-variant-numeric:tabular-nums}",
      ".tkx-folder-add{width:20px;height:20px;flex:none;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);display:none;align-items:center;justify-content:center;cursor:pointer}",
      ".tkx-folder-row:hover .tkx-folder-add,.tkx-folder-row:focus-within .tkx-folder-add{display:inline-flex}",
      ".tkx-folder-add:hover{background:var(--dsw-alias-bg-layer-3,#e3e3e7);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-rail-foot{margin-top:auto;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".tkx-rail-link{width:100%;display:inline-flex;align-items:center;gap:5px;padding:5px 6px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);font:inherit;font-size:10.5px;cursor:pointer;text-align:left}",
      ".tkx-rail-link:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-main{min-width:0;display:flex;flex-direction:column;gap:10px}",
      ".tkx-main-head{display:flex;align-items:flex-end;gap:12px;min-height:34px;flex-wrap:wrap}",
      ".tkx-main-title{display:flex;align-items:baseline;gap:8px;min-width:0}",
      ".tkx-main-title h3{margin:0;font-size:15px;line-height:21px;font-weight:650;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".tkx-main-title span{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap}",
      ".tkx-main-tools{display:flex;align-items:center;gap:7px;margin-left:auto;min-width:0;flex:1 1 420px;justify-content:flex-end}",
      ".tkx-search{display:flex;align-items:center;gap:6px;height:30px;min-width:180px;max-width:310px;flex:1 1 230px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-search:focus-within{border-color:var(--dsw-alias-brand-primary,#3f7cff);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 12%,transparent)}",
      ".tkx-search svg{flex:none}",
      ".tkx-search input{flex:1;min-width:0;border:0;outline:0;background:transparent;color:var(--dsw-alias-label-primary,#1f2329);font:inherit;font-size:11.5px}",
      ".tkx-search input::placeholder{color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-search-clear{width:18px;height:18px;flex:none;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
      ".tkx-search-clear:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-filter{flex:none}",
      ".tkx-filter .dsh-select{height:30px;min-width:104px;border-radius:8px;font-size:11px}",
      ".tkx-view-toggle{display:inline-flex;padding:2px;gap:1px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);flex:none}",
      ".tkx-view-toggle button{width:27px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
      ".tkx-view-toggle button:hover{color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-view-toggle button.is-active{background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);box-shadow:0 1px 2px rgba(0,0,0,.08)}",
      ".tkx-conn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:10px}",
      ".tkx-conn-list{display:flex;flex-direction:column;gap:7px}",
      ".tkx-conn-card{display:flex;flex-direction:column;gap:9px;min-width:0;padding:12px 13px 11px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);cursor:pointer;transition:border-color .12s ease,box-shadow .12s ease,transform .12s ease;animation:tk-rise .18s ease both}",
      ".tkx-conn-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 36%,var(--dsw-alias-border-l1,#e7e7ea));box-shadow:0 4px 16px rgba(20,22,28,.07);transform:translateY(-1px)}",
      ".tkx-conn-card:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#3f7cff);outline-offset:-2px}",
      ".tkx-conn-card.is-active{border-color:var(--dsw-alias-brand-primary,#3f7cff);box-shadow:inset 0 0 0 1px var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tkx-conn-top{display:flex;align-items:flex-start;gap:9px;min-width:0}",
      ".tkx-conn-icon{width:34px;height:34px;flex:none;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 11%,transparent)}",
      ".tkx-conn-title{flex:1;min-width:0;display:flex;align-items:center;gap:6px;padding-top:2px}",
      ".tkx-conn-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-conn-status-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-conn-status-dot.ok{background:var(--dsw-alias-state-success-primary,#22c55e);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 15%,transparent)}",
      ".tkx-conn-status-dot.fail{background:var(--dsw-alias-state-error-primary,#ef4444);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 14%,transparent)}",
      ".tkx-conn-status-dot.warn{background:var(--dsw-alias-state-warn-primary,#d9a03d);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 14%,transparent)}",
      ".tkx-conn-kebab{flex:none;margin:-4px -4px 0 0;display:inline-flex}",
      // HostKebab is shared with the old host-row CSS, which hides it until
      // .tk-host-row:hover. The new card is not a host row, so opt back in.
      ".tkx-conn-card .tk-kebab{opacity:.7}",
      ".tkx-conn-card:hover .tk-kebab,.tkx-conn-card:focus-within .tk-kebab,.tkx-conn-card .tk-kebab.open{opacity:1}",
      ".tkx-conn-addr{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-left:43px;font:10.5px/15px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-conn-chips{display:flex;align-items:center;gap:5px;flex-wrap:wrap;padding-left:43px;min-height:20px}",
      ".tkx-chip{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 7px;border-radius:6px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-2,#ececef);font-size:10px;line-height:18px;color:var(--dsw-alias-label-secondary,#59606a);white-space:nowrap}",
      ".tkx-chip svg{color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-chip-muted{background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-conn-foot{display:flex;align-items:center;gap:4px;padding-top:9px;margin-top:1px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea);min-width:0}",
      ".tkx-conn-status{flex:1;min-width:0;display:inline-flex;align-items:center;gap:4px;font-size:9.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".tkx-conn-status.ok{color:var(--dsw-alias-state-success-primary,#22c55e)}",
      ".tkx-conn-status.fail{color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".tkx-conn-status.warn{color:var(--dsw-alias-state-warn-primary,#d9a03d)}",
      ".tkx-conn-age{color:var(--dsw-alias-label-tertiary,#8b919b);font-weight:400}",
      ".tkx-conn-actions{display:flex;align-items:center;gap:4px;flex:none}",
      ".tkx-conn-action{height:24px;padding:0 6px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:6px;background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:10px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap}",
      ".tkx-conn-action:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-conn-action:disabled{opacity:.6;cursor:default}",
      ".tkx-conn-delete{color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-conn-delete:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 30%,var(--dsw-alias-border-l1,#e7e7ea));background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 7%,transparent);color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".tkx-conn-list .tkx-conn-card{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) auto;align-items:center;gap:12px;padding:10px 12px}",
      ".tkx-conn-list .tkx-conn-top{grid-column:1;min-width:0}",
      ".tkx-conn-list .tkx-conn-addr{grid-column:2;padding-left:0;align-self:center}",
      ".tkx-conn-list .tkx-conn-chips{grid-column:2;padding-left:0;align-self:end}",
      ".tkx-conn-list .tkx-conn-foot{grid-column:3;border-top:0;padding-top:0;margin:0;flex:none}",
      ".tkx-conn-list .tkx-conn-status{display:none}",
      ".tkx-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0;padding:54px 24px;text-align:center;border:1px dashed var(--dsw-alias-border-l2,#d9d9de);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tkx-empty-art{width:68px;height:68px;border-radius:20px;display:grid;place-items:center;color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 10%,transparent);border:1px solid var(--dsw-alias-border-l1,#e7e7ea);margin-bottom:14px}",
      ".tkx-empty-title{margin:0;font-size:15px;line-height:22px;font-weight:650}",
      ".tkx-empty-body{margin:6px 0 0;max-width:380px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-empty-actions{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap;justify-content:center}",
      ".tkx-skel-card{display:flex;align-items:center;gap:10px;padding:14px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:12px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tkx-skel{background:linear-gradient(90deg,var(--dsw-alias-bg-layer-2,#ececef) 25%,var(--dsw-alias-bg-layer-3,#e3e3e7) 37%,var(--dsw-alias-bg-layer-2,#ececef) 63%);background-size:200% 100%;animation:tk-shimmer 1.2s linear infinite;border-radius:6px}",
      ".tkx-skel-icon{width:34px;height:34px;flex:none;border-radius:9px}",
      ".tkx-skel-lines{flex:1;display:flex;flex-direction:column;gap:7px}",
      ".tkx-skel-line{height:9px}",
      ".tkx-notice{margin:0;font-size:11px;line-height:15px;color:var(--dsw-alias-state-success-primary,#22c55e)}",
      ".tkx-alert{display:flex;align-items:center;gap:8px}",
      ".tkx-alert .dsh-statusnote{flex:1;margin:0}",
      ".tkx-version{display:flex;align-items:center;justify-content:flex-end;gap:8px;font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-version-link{padding:0;border:0;background:none;color:var(--dsw-alias-link,#3f7cff);font:inherit;cursor:pointer;text-decoration:underline}",
      ".tkx-import{border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);overflow:hidden}",
      ".tkx-import-head{width:100%;display:flex;align-items:center;gap:8px;min-height:36px;padding:0 11px;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:11.5px;cursor:pointer;text-align:left}",
      ".tkx-import-title{font-weight:600}",
      ".tkx-count-pill{min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-tertiary,#8b919b);font-size:9.5px;display:inline-flex;align-items:center;justify-content:center}",
      ".tkx-import-chev{margin-left:auto;color:var(--dsw-alias-label-tertiary,#8b919b);transition:transform .16s ease}",
      ".tkx-import-chev.is-open{transform:rotate(180deg)}",
      ".tkx-import-body{display:flex;flex-direction:column;gap:7px;padding:0 11px 11px}",
      ".tkx-import-hint{margin:0;font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-detected{display:flex;align-items:center;gap:10px;padding:7px 8px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-base,#fff)}",
      ".tkx-detected-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".tkx-detected-main strong{font-size:11.5px;line-height:16px}",
      ".tkx-detected-main span{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-import-foot{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:2px}",
      ".tkx-dialog{width:min(560px,100%);max-height:min(88vh,900px);padding:0;border:1px solid var(--dsw-alias-border-l2,#d9d9de);border-radius:16px;background:var(--dsw-alias-bg-base,#fff);box-shadow:0 24px 70px rgba(16,18,24,.22);overflow:hidden}",
      ".tkx-editor-dialog{width:min(660px,100%)}",
      // DSH 0.3's Modal.module.css sets its .dialog width to min(380px, 100%).
      // Keep the plugin's own width and surface styling with a higher-specificity
      // selector, since the two class rules otherwise tie on stylesheet order.
      ".tkx-dialog.tkx-dialog{width:min(560px,100%);max-height:min(88vh,900px);padding:0;border:1px solid var(--dsw-alias-border-l2,#d9d9de);border-radius:16px;background:var(--dsw-alias-bg-base,#fff);box-shadow:0 24px 70px rgba(16,18,24,.22);overflow:hidden}",
      ".tkx-dialog.tkx-dialog.tkx-editor-dialog{width:min(660px,100%)}",
      ".tkx-dialog-shell{display:flex;flex-direction:column;min-height:0;max-height:min(88vh,900px);background:var(--dsw-alias-bg-base,#fff)}",
      ".tkx-dialog-head,.tkx-editor-head{display:flex;align-items:center;gap:11px;padding:16px 18px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);flex:none;min-width:0}",
      ".tkx-dialog-icon{width:38px;height:38px;flex:none;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 11%,transparent);color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tkx-dialog-icon-test{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 10%,transparent)}",
      ".tkx-dialog-icon-danger{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 11%,transparent);color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".tkx-dialog-heading{flex:1;min-width:0}",
      ".tkx-dialog-title{margin:0;font-size:16px;line-height:22px;font-weight:650;letter-spacing:-.01em}",
      ".tkx-dialog-sub{margin:2px 0 0;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".tkx-dialog-close{width:28px;height:28px;flex:none;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);display:inline-flex;align-items:center;justify-content:center;cursor:pointer}",
      ".tkx-dialog-close:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-dialog-body{padding:16px 18px;display:flex;flex-direction:column;gap:12px;overflow:auto;min-height:0}",
      ".tkx-dialog-foot{display:flex;align-items:center;gap:8px;padding:12px 18px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7);flex:none}",
      ".tkx-dialog-spacer{flex:1}",
      ".tkx-dialog-foot-note{font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b919b);font-variant-numeric:tabular-nums}",
      ".tkx-status-pill{flex:none;height:22px;padding:0 8px;border-radius:11px;display:inline-flex;align-items:center;font-size:10.5px;font-weight:600;white-space:nowrap}",
      ".tkx-status-pill.ok{color:var(--dsw-alias-state-success-primary,#22c55e);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 12%,transparent)}",
      ".tkx-status-pill.fail{color:var(--dsw-alias-state-error-primary,#ef4444);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 11%,transparent)}",
      ".tkx-status-pill.warn{color:var(--dsw-alias-state-warn-primary,#d9a03d);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 12%,transparent)}",
      ".tkx-status-pill.running{color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 11%,transparent)}",
      ".tkx-test-host,.tkx-delete-host{display:flex;align-items:center;gap:9px;min-width:0;padding:10px 11px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:10px;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tkx-test-host-icon{width:32px;height:32px;flex:none;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 11%,transparent)}",
      ".tkx-test-host-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".tkx-test-host-main strong{font-size:12px;line-height:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-test-host-main span{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-test-meta{display:grid;grid-template-columns:1fr 1fr;gap:7px 14px;padding:0 2px}",
      ".tkx-test-meta span{display:flex;align-items:baseline;gap:7px;font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-secondary,#59606a);min-width:0}",
      ".tkx-test-meta b{flex:none;font-weight:500;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-test-steps{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:10px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tkx-step{display:grid;grid-template-columns:20px minmax(0,1fr) auto 52px;align-items:center;gap:8px;min-height:43px;padding:6px 10px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-base,#fff)}",
      ".tkx-step:last-child{border-bottom:0}",
      ".tkx-step-mark{width:18px;height:18px;flex:none;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#8b919b);background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".tkx-step.is-ok .tkx-step-mark{color:#fff;background:var(--dsw-alias-state-success-primary,#22c55e)}",
      ".tkx-step.is-failed .tkx-step-mark{color:#fff;background:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".tkx-step.is-warning .tkx-step-mark{color:#fff;background:var(--dsw-alias-state-warn-primary,#d9a03d)}",
      ".tkx-step.is-running .tkx-step-mark{color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 12%,transparent)}",
      ".tkx-step-bang{font-size:11px;font-weight:700;line-height:1}",
      ".tkx-step-empty{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#8b919b);opacity:.45}",
      ".tkx-step-text{display:flex;flex-direction:column;gap:1px;min-width:0}",
      ".tkx-step-title{font-size:11.5px;line-height:16px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-step-desc{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-step-pill{height:19px;padding:0 6px;border-radius:5px;display:inline-flex;align-items:center;font-size:9.5px;font-weight:600;white-space:nowrap;color:var(--dsw-alias-label-tertiary,#8b919b);background:var(--dsw-alias-bg-layer-2,#ececef)}",
      ".tkx-step-pill.ok{color:var(--dsw-alias-state-success-primary,#22c55e);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 11%,transparent)}",
      ".tkx-step-pill.failed{color:var(--dsw-alias-state-error-primary,#ef4444);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 10%,transparent)}",
      ".tkx-step-pill.warning{color:var(--dsw-alias-state-warn-primary,#d9a03d);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 12%,transparent)}",
      ".tkx-step-pill.running{color:var(--dsw-alias-brand-primary,#3f7cff);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 10%,transparent)}",
      ".tkx-step-ms{font-size:9.5px;color:var(--dsw-alias-label-tertiary,#8b919b);text-align:right;font-variant-numeric:tabular-nums}",
      ".tkx-test-running{display:flex;align-items:center;gap:7px;font-size:10.5px;color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tkx-test-success,.tkx-test-error{display:flex;align-items:flex-start;gap:9px;padding:10px 11px;border-radius:9px;font-size:10.5px;line-height:15px}",
      ".tkx-test-success{color:var(--dsw-alias-state-success-primary,#22c55e);background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 9%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 24%,transparent)}",
      ".tkx-test-error{color:var(--dsw-alias-state-error-primary,#ef4444);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 8%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 22%,transparent)}",
      ".tkx-test-success-icon,.tkx-test-error-icon{width:20px;height:20px;flex:none;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;color:#fff}",
      ".tkx-test-success-icon{background:var(--dsw-alias-state-success-primary,#22c55e)}",
      ".tkx-test-error-icon{background:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".tkx-test-success div,.tkx-test-error div{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".tkx-test-success strong,.tkx-test-error strong{font-size:11.5px;line-height:16px}",
      ".tkx-test-success span,.tkx-test-error span{color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tkx-test-error small,.tkx-test-sftp-reason{color:var(--dsw-alias-label-tertiary,#8b919b);font-size:9.5px;line-height:14px;margin-top:2px}",
      ".tkx-delete-warning{padding:11px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 22%,transparent);border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 6%,transparent)}",
      ".tkx-delete-warning-head{display:flex;align-items:center;gap:6px;color:var(--dsw-alias-state-error-primary,#ef4444);font-size:11.5px;line-height:16px}",
      ".tkx-delete-warning p{margin:5px 0 9px;font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tkx-delete-list{display:flex;flex-direction:column;gap:5px}",
      ".tkx-delete-row{display:flex;align-items:center;gap:8px;padding:7px 8px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-base,#fff);min-width:0}",
      ".tkx-delete-row-icon{color:var(--dsw-alias-brand-primary,#3f7cff);display:inline-flex;flex:none}",
      ".tkx-delete-row-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}",
      ".tkx-delete-row-main strong{font-size:11px;line-height:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-delete-row-main span{font-size:9.5px;line-height:13px;color:var(--dsw-alias-label-tertiary,#8b919b);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-badge-warn{flex:none;height:19px;padding:0 6px;border-radius:5px;display:inline-flex;align-items:center;font-size:9.5px;color:var(--dsw-alias-state-warn-primary,#d9a03d);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#d9a03d) 12%,transparent)}",
      ".tkx-delete-loading{display:flex;align-items:center;gap:7px;font-size:10.5px;color:var(--dsw-alias-label-tertiary,#8b919b);padding:4px 2px}",
      ".tkx-delete-clear{display:flex;align-items:center;gap:7px;padding:9px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 8%,transparent);color:var(--dsw-alias-state-success-primary,#22c55e);font-size:10.5px;line-height:15px}",
      ".tkx-delete-error{display:flex;flex-direction:column;gap:7px;font-size:10.5px;line-height:15px;color:var(--dsw-alias-state-error-primary,#ef4444)}",
      ".tkx-delete-error-text{display:flex;flex-direction:column;gap:2px}",
      ".tkx-delete-error strong{font-size:11px;line-height:15px}",
      ".tkx-delete-error span{color:var(--dsw-alias-label-secondary,#59606a)}",
      ".tkx-delete-note{margin:0;font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-check{display:flex;align-items:flex-start;gap:7px;font-size:10.5px;line-height:15px;color:var(--dsw-alias-label-secondary,#59606a);cursor:pointer}",
      ".tkx-check input{width:14px;height:14px;margin:0;flex:none;accent-color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tkx-editor{max-height:min(88vh,900px)}",
      ".tkx-editor-body{display:flex;flex-direction:column;gap:14px;padding:16px 18px;overflow:auto;min-height:0}",
      ".tkx-editor-body .tkx-editor-section{display:flex;flex-direction:column;gap:9px;padding:0}",
      ".tkx-editor-body .tkx-editor-section + .tkx-editor-section{padding-top:14px;border-top:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".tkx-advanced-toggle{display:flex;align-items:center;gap:7px;width:100%;min-height:34px;padding:0 9px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:11.5px;cursor:pointer;text-align:left}",
      ".tkx-advanced-toggle:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-advanced-chev{display:inline-flex;transition:transform .16s ease;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-advanced-chev.is-open{transform:rotate(180deg)}",
      ".tkx-advanced-hint{margin-left:auto;font-size:10px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-advanced-body{padding-top:2px}",
      ".tkx-editor-layout{display:grid;grid-template-columns:168px minmax(0,1fr);min-height:0;flex:1;overflow:hidden}",
      ".tkx-editor-nav{display:flex;flex-direction:column;gap:3px;padding:14px 10px;border-right:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-layer-1,#f6f6f7)}",
      ".tkx-editor-nav-item{display:flex;align-items:center;gap:8px;min-height:32px;padding:0 9px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:11.5px;cursor:pointer;text-align:left}",
      ".tkx-editor-nav-item:hover{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-editor-nav-item.is-active{background:var(--dsw-alias-bg-layer-2,#ececef);color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".tkx-editor-main{padding:15px 16px;overflow:auto;min-height:0}",
      ".tkx-editor-section{display:flex;flex-direction:column;gap:11px}",
      ".tkx-section-title{margin:0;font-size:12px;line-height:17px;font-weight:650;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}",
      ".tkx-form-grid .tk-col-3{grid-column:span 1}",
      ".tkx-form-grid .tk-col-6{grid-column:1/-1}",
      ".tkx-editor-preview{display:flex;align-items:center;gap:6px;padding:7px 8px;border-radius:7px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-label-tertiary,#8b919b);font:10.5px/15px ui-monospace,SFMono-Regular,Menlo,monospace;min-width:0}",
      ".tkx-editor-preview span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".tkx-auth-choices{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:3px;border-radius:9px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);border:1px solid var(--dsw-alias-border-l1,#e7e7ea)}",
      ".tkx-auth-choice{display:flex;align-items:center;justify-content:center;gap:6px;min-height:30px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:11px;cursor:pointer}",
      ".tkx-auth-choice:hover{color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-auth-choice.is-active{background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-label-primary,#1f2329);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.08)}",
      ".tkx-auth-body{display:flex;flex-direction:column;gap:8px}",
      ".tkx-auth-note{display:flex;align-items:flex-start;gap:9px;padding:10px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:8px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);color:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".tkx-auth-note div{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".tkx-auth-note strong{font-size:11px;line-height:15px;color:var(--dsw-alias-label-primary,#1f2329)}",
      ".tkx-auth-note span{font-size:10px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8b919b)}",
      ".tkx-editor-foot{padding:12px 18px}",
      "@media (max-width:1000px){.tkx-body{grid-template-columns:184px minmax(0,1fr)}.tkx-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}",
      "@media (max-width:760px){.tkx-page{padding:16px 14px 12px}.tkx-head{flex-wrap:wrap}.tkx-head-actions{margin-left:0;width:100%}.tkx-body{grid-template-columns:1fr}.tkx-rail{flex-direction:row;overflow:auto;align-items:center}.tkx-rail-head,.tkx-rail-foot{display:none}.tkx-rail-list{flex-direction:row}.tkx-folder-row{white-space:nowrap}.tkx-main-tools{flex:1 1 100%;justify-content:flex-start}.tkx-conn-list .tkx-conn-card{display:flex;flex-direction:column;align-items:stretch}.tkx-conn-list .tkx-conn-foot{display:flex}.tkx-editor-layout{grid-template-columns:1fr}.tkx-editor-nav{flex-direction:row;border-right:0;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);overflow:auto}.tkx-test-meta{grid-template-columns:1fr}.tkx-step{grid-template-columns:18px minmax(0,1fr) auto}.tkx-step-ms{display:none}}",
      "@media (prefers-reduced-motion:reduce){.tkx-conn-card,.tkx-skel,.tkx-import-chev{animation:none!important;transition:none!important}}",

      // Remote workbench header: inline capsule in the Session utilities plus a
      // second line anchored to the conversation header's bottom edge.
      "header:has([data-rw-remote-subrow]){position:relative;padding-bottom:24px}",
      ".rw-remote-context{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;font-size:10.5px;color:var(--dsw-alias-label-secondary,#59606a);white-space:nowrap}",
      ".rw-remote-badge{flex:none;display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:5px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3f7cff) 12%,transparent);color:var(--dsw-alias-brand-primary,#3f7cff);font-size:9.5px;font-weight:600;letter-spacing:.02em}",
      ".rw-remote-host{min-width:0;overflow:hidden;text-overflow:ellipsis;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-remote-status{display:inline-flex;align-items:center;gap:4px;flex:none;height:18px;padding:0 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-1,#f6f6f7);font-size:9.5px;color:var(--dsw-alias-label-secondary,#59606a)}",
      ".rw-remote-dot{width:6px;height:6px;border-radius:999px;background:var(--dsw-alias-label-tertiary,#8b919b);flex:none}",
      ".rw-remote-status.ok{color:#16803c;background:rgba(34,197,94,.10)}",
      ".rw-remote-status.ok .rw-remote-dot{background:#22c55e}",
      ".rw-remote-status.bad{color:#b91c1c;background:rgba(239,68,68,.10)}",
      ".rw-remote-status.bad .rw-remote-dot{background:#ef4444}",
      ".rw-remote-status.warn{color:#a16207;background:rgba(234,179,8,.12)}",
      ".rw-remote-status.warn .rw-remote-dot{background:#eab308}",
      ".rw-remote-status.wait .rw-remote-dot{background:var(--dsw-alias-label-tertiary,#8b919b);animation:rw-term-pulse 1.2s ease-in-out infinite}",
      ".rw-remote-subrow{position:absolute;left:20px;right:28px;bottom:4px;display:flex;align-items:center;gap:7px;min-width:0;font-size:10px;line-height:15px;color:var(--dsw-alias-label-tertiary,#8b919b);white-space:nowrap;overflow:hidden}",
      ".rw-remote-name{flex:none;font-weight:600;color:var(--dsw-alias-label-primary,#1f2329);max-width:180px;overflow:hidden;text-overflow:ellipsis}",
      ".rw-remote-path{min-width:0;overflow:hidden;text-overflow:ellipsis;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}",
      ".rw-remote-sep{flex:none;color:var(--dsw-alias-label-dimmed,#b6b6bd)}",
      ".rw-remote-action{flex:none;height:18px;display:inline-flex;align-items:center;gap:3px;padding:0 6px;border:1px solid var(--dsw-alias-border-l1,#e7e7ea);border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary,#59606a);font:inherit;font-size:9.5px;cursor:pointer}",
      ".rw-remote-action:hover{background:var(--dsw-alias-interactive-bg-hover,#e6e6e9);color:var(--dsw-alias-label-primary,#1f2329)}",
      "[data-sidebar-terminal] > div[class*=\"screen\"]{background-color:#0f1115!important;color:#e6e6e6!important}",
      "[data-sidebar-terminal] .xterm-viewport{background-color:#0f1115!important}",
      "[data-sidebar-terminal] .xterm-screen{background-color:#0f1115!important}",
      "@keyframes rw-term-pulse{0%,100%{opacity:.45}50%{opacity:1}}",
      // DSH AppFrame's shell.bottom is full-width; the workbench owns only the
      // two content columns while the left navigation spans both grid rows.
      // Right panel: the required file/transfer tabs live inside the one
      // RemoteFilesView instance so the transfer queue keeps a single state.
      ".rw-panel-tabs{flex:none;display:flex;align-items:stretch;gap:2px;padding:0 8px;border-bottom:1px solid var(--dsw-alias-border-l1,#e7e7ea);background:var(--dsw-alias-bg-base,#fff);min-height:30px}",
      ".rw-panel-tab{position:relative;display:inline-flex;align-items:center;gap:5px;padding:0 9px;border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#8b919b);font:inherit;font-size:10.5px;cursor:pointer}",
      ".rw-panel-tab:hover{color:var(--dsw-alias-label-primary,#1f2329)}",
      ".rw-panel-tab.active{color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}",
      ".rw-panel-tab.active::after{content:\"\";position:absolute;left:7px;right:7px;bottom:-1px;height:2px;border-radius:2px;background:var(--dsw-alias-brand-primary,#3f7cff)}",
      ".rw-panel-tab-count{min-width:15px;height:15px;padding:0 4px;border-radius:8px;background:var(--dsw-alias-brand-primary,#3f7cff);color:#fff;font-size:9px;display:inline-flex;align-items:center;justify-content:center}",
      ".rw-panel-body{flex:1;min-height:0;display:flex;flex-direction:column}",
      ".rw-transfers.standalone{flex:1;min-height:0;border-top:0;background:var(--dsw-alias-bg-base,#fff)}",
      ".rw-transfers.standalone .rw-transfer-panel{max-height:none;flex:1;min-height:0;overflow:auto}",
      ".rw-transfers-empty{flex:1;display:flex;align-items:center;justify-content:center;padding:24px;color:var(--dsw-alias-label-tertiary,#8b919b);font-size:11px;text-align:center}",
      // Remote Environment working-folder row (DSH 0.3 session panel). The row
      // is additive: hide the stock local project row only while our remote row
      // (marker attribute) is actually rendered in that Environment outlet.
      '[data-slot="conversation.session.panel.environment.row"]:has([data-rw-remote-environment-project]) [data-session-panel-project]{display:none!important}',
      ".rw-env-folder{display:flex;flex-wrap:wrap;align-items:baseline;min-width:0;height:1lh;overflow:hidden;white-space:nowrap}",
      ".rw-env-folder:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#3b82f6));outline-offset:1px}",
      ".rw-env-name{flex:0 1 auto;min-width:0;max-width:100%;overflow:hidden;text-overflow:ellipsis}",
      ".rw-env-parent{flex:1 1 0;min-width:5em;overflow:hidden;color:var(--dsw-alias-label-tertiary,#9a9a9a);text-overflow:ellipsis}",
      ".rw-env-parent::before{padding:0 4px;content:'·'}",
      ".rw-env-host{max-width:88px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",

    ].join("");
    if (typeof document !== "undefined") {
      var cssId = "dsh-remote-workspace/client.css";
      var existingStyle = document.querySelector("style[data-plugin-css='" + cssId + "']");
      if (existingStyle) {
        // Hot reload / reinstall keeps the old <style> node in the page. Replace
        // its text so the new component tree never renders against stale rules.
        existingStyle.textContent = CSS;
      } else {
        var styleTag = document.createElement("style");
        styleTag.dataset.plugin = "dsh-remote-workspace";
        styleTag.dataset.pluginCss = cssId;
        styleTag.textContent = CSS;
        document.head.appendChild(styleTag);
      }
    }

    // One status row for inline successes/failures (test connection, load errors).
    function StatusNote(props) {
      var state = props.state || 'warning';
      var dismissLabel = props.dismissLabel || 'close';
      return React.createElement("div", {
        className: "dsh-statusnote " + state,
        role: state === 'error' ? 'alert' : 'status'
      },
        React.createElement(StateDot, { state: state }),
        React.createElement("span", { className: "dsh-statusnote-text" }, props.text),
        props.onRetry ? React.createElement(Button, {
          variant: "ghost", size: "sm", onClick: props.onRetry
        }, props.retryLabel || "Retry") : null,
        props.onDismiss ? React.createElement("button", {
          type: "button",
          "aria-label": dismissLabel,
          onClick: props.onDismiss,
          style: { border: "none", background: "transparent", color: "inherit", cursor: "pointer", padding: 0, flex: "none" }
        }, React.createElement(IconCloseOutlineRegular, { size: 14 })) : null
      );
    }

    // First-connection trust dialog (TOFU): host, key type and SHA256 fingerprint,
    // with one-click copy; confirming writes known_hosts and retries the call.
    function TrustHostKeyModal(props) {
      var info = props.info;
      if (!info) return null;
      var t = props.t;
      var copiedState = React.useState(false);
      var copied = copiedState[0];
      var setCopied = copiedState[1];
      function copyFingerprint() {
        var fp = String(info.fingerprint || '');
        if (!fp) return;
        var done = function () { setCopied(true); setTimeout(function () { setCopied(false); }, 2000); };
        if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(fp).then(done, function () {});
        } else if (document) {
          var ta = document.createElement('textarea');
          ta.value = fp; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); } catch (e) {}
          document.body.removeChild(ta);
          done();
        }
      }
      var host = String(info.host || '') + (info.port ? ':' + info.port : '');
      return React.createElement(Modal, {
        open: true,
        onClose: props.onCancel,
        title: t('trust.title'),
        closeLabel: t('trust.cancel'),
        className: 'dsh-trust-dialog',
        children: React.createElement('div', { className: 'dsh-trust' },
          React.createElement('div', { className: 'dsh-trust-intro' }, t('trust.intro', { host: host })),
          React.createElement('div', { className: 'dsh-trust-row' },
            React.createElement('span', { className: 'dsh-trust-label' }, t('trust.host')),
            React.createElement('span', { className: 'dsh-trust-value' }, host)
          ),
          React.createElement('div', { className: 'dsh-trust-row' },
            React.createElement('span', { className: 'dsh-trust-label' }, t('trust.keyType')),
            React.createElement('span', { className: 'dsh-trust-value' }, info.keyType || 'ssh-host-key')
          ),
          React.createElement('div', { className: 'dsh-trust-row' },
            React.createElement('span', { className: 'dsh-trust-label' }, t('trust.fingerprint')),
            React.createElement('span', { className: 'dsh-trust-fp', title: info.fingerprint }, info.fingerprint || ''),
            React.createElement(Button, {
              variant: 'ghost', size: 'sm', onClick: copyFingerprint,
              icon: copied ? React.createElement(IconCheckOutlineRegular, { size: 14 }) : null
            }, copied ? t('trust.copied') : t('trust.copy'))
          ),
          info.error ? React.createElement(StatusNote, { state: 'error', text: t('trust.error') + ': ' + info.error }) : null,
          React.createElement('div', { className: 'dsh-trust-actions' },
            React.createElement(Button, { variant: 'outline', size: 'sm', disabled: info.trusting, onClick: props.onCancel }, t('trust.cancel')),
            React.createElement(Button, {
              variant: 'primary', size: 'sm', disabled: info.trusting,
              icon: info.trusting ? React.createElement(IconLoadingOutlineRegular, { size: 14 }) : null,
              onClick: props.onTrust
            }, info.trusting ? t('trust.trusting') : t('trust.trust'))
          )
        )
      });
    }

    function FolderGlyph(props) {
      var size = props && props.size ? props.size : 15;
      return React.createElement("svg", {
        width: size, height: size, viewBox: "0 0 16 16", "aria-hidden": true, focusable: false,
        fill: "none", stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round"
      },
        React.createElement("path", { d: "M1.8 4.2c0-.7.6-1.2 1.2-1.2h3l1.4 1.5h5.6c.7 0 1.2.6 1.2 1.2v6.1c0 .7-.6 1.2-1.2 1.2H3c-.7 0-1.2-.6-1.2-1.2z" })
      );
    }

    function ServerGlyph(props) {
      var size = props && props.size ? props.size : 15;
      return React.createElement("svg", {
        width: size, height: size, viewBox: "0 0 16 16", "aria-hidden": true, focusable: false,
        fill: "none", stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round"
      },
        React.createElement("rect", { x: 2, y: 2.5, width: 12, height: 4.5, rx: 1.2 }),
        React.createElement("rect", { x: 2, y: 9, width: 12, height: 4.5, rx: 1.2 }),
        React.createElement("path", { d: "M4.6 4.75h.01M4.6 11.25h.01" })
      );
    }

    function AuthChip(props) {
      var mode = displayAuthMode(props.host);
      var icon = mode === 'password'
        ? React.createElement("svg", { width: 10, height: 10, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" },
            React.createElement("rect", { x: 3, y: 7, width: 10, height: 6, rx: 1.4 }),
            React.createElement("path", { d: "M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" }))
        : mode === 'agent'
          ? React.createElement("svg", { width: 10, height: 10, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" },
              React.createElement("circle", { cx: 8, cy: 5.2, r: 2.2 }),
              React.createElement("path", { d: "M3.8 13c.5-2.3 2.1-3.5 4.2-3.5s3.7 1.2 4.2 3.5" }))
          : React.createElement("svg", { width: 10, height: 10, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round" },
              React.createElement("circle", { cx: 5, cy: 5.4, r: 2.4 }),
              React.createElement("path", { d: "m6.8 7.2 6 6M10.6 11l1.6-1.6" }));
      var label = mode === 'password' ? props.t("field.authPassword")
        : mode === 'agent' ? props.t("field.authAgent") : props.t("field.authKey");
      return React.createElement("span", { className: "tk-auth-chip" }, icon, label);
    }

    function HighlightText(props) {
      var text = String(props.text == null ? '' : props.text);
      var query = String(props.query == null ? '' : props.query).trim();
      if (!query) return React.createElement(React.Fragment, null, text);
      var lower = text.toLowerCase();
      var needle = query.toLowerCase();
      var parts = [];
      var cursor = 0;
      var key = 0;
      while (cursor <= text.length) {
        var at = lower.indexOf(needle, cursor);
        if (at < 0) {
          if (cursor < text.length) parts.push(text.slice(cursor));
          break;
        }
        if (at > cursor) parts.push(text.slice(cursor, at));
        parts.push(React.createElement("mark", { className: "tk-mark", key: "m" + key }, text.slice(at, at + needle.length)));
        key += 1;
        cursor = at + needle.length;
      }
      return React.createElement(React.Fragment, null, parts);
    }

    function KebabGlyph() {
      return React.createElement("svg", { width: 14, height: 14, viewBox: "0 0 16 16", "aria-hidden": true, fill: "currentColor" },
        React.createElement("circle", { cx: 3.2, cy: 8, r: 1.1 }),
        React.createElement("circle", { cx: 8, cy: 8, r: 1.1 }),
        React.createElement("circle", { cx: 12.8, cy: 8, r: 1.1 }));
    }

    // Hover "⋯" menu: the same actions as the right-click menu, discoverable
    // without a modifier. Moving stays in the contextual menu.
    function HostKebab(props) {
      var openState = React.useState(false);
      var open = openState[0];
      var setOpen = openState[1];
      var t = props.t;
      var anchor = React.createElement("button", {
        type: "button",
        className: "tk-kebab" + (open ? " open" : ""),
        "aria-label": t("menu.more"),
        "aria-haspopup": "menu",
        "aria-expanded": open,
        onClick: function (e) { e.stopPropagation(); setOpen(!open); }
      }, React.createElement(KebabGlyph));
      return React.createElement(Menu, {
        open: open,
        anchor: anchor,
        align: "end",
        portal: true,
        items: [
          { id: "test", label: t("menu.test"), icon: React.createElement(IconRefreshOutlineRegular, { size: 14 }) },
          { id: "edit", label: t("menu.edit"), icon: React.createElement(IconEditOutlineRegular, { size: 14 }) },
          { type: "separator", id: "sep" },
          { id: "delete", label: t("menu.delete"), danger: true, icon: React.createElement(IconTrashOutlineRegular, { size: 14 }) }
        ],
        onSelect: function (id) {
          setOpen(false);
          if (id === "test") props.onTest();
          else if (id === "edit") props.onEdit();
          else if (id === "delete") props.onDelete();
        },
        onClose: function () { setOpen(false); }
      });
    }

    function FolderDialog(props) {
      var dialog = props.dialog;
      if (!dialog) return null;
      var t = props.t;
      var error = props.error;
      var errorText = null;
      if (error) {
        if (error === 'duplicate') errorText = t("err.folderDuplicate");
        else if (error === 'required') errorText = t("err.required");
        else if (error === 'tooLong') errorText = t("err.tooLong");
        else if (error === 'controlChars') errorText = t("err.controlChars");
        else errorText = String(error);
      }
      var submit = function () { if (!props.saving) props.onSubmit(); };
      return React.createElement(Modal, {
        open: true,
        onClose: props.onCancel,
        title: dialog.mode === 'rename' ? t("folder.renameTitle") : t("folder.newTitle"),
        closeLabel: t("cancel"),
        className: "dsh-folder-dialog",
        footer: React.createElement(React.Fragment, null,
          React.createElement(Button, { variant: "outline", size: "sm", disabled: props.saving, onClick: props.onCancel }, t("cancel")),
          React.createElement(Button, { variant: "primary", size: "sm", disabled: props.saving, onClick: submit }, props.saving ? t("saving") : t("save"))
        )
      },
        React.createElement("div", {
          className: "dsh-field",
          onKeyDown: function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } }
        },
          React.createElement("div", { className: "dsh-field-label" }, t("folder.name")),
          React.createElement(Input, {
            value: dialog.name || "",
            placeholder: t("folder.namePh"),
            autoFocus: true,
            onChange: function (e) { props.onChange({ name: e.target.value }); }
          }),
          errorText ? React.createElement("div", { className: "dsh-field-err" }, errorText) : null
        )
      );
    }

    // Official primitives.Menu as a themed dropdown (keeps keyboard/overlay behavior).
    function SelectMenu(props) {
      var openState = React.useState(false);
      var open = openState[0];
      var setOpen = openState[1];
      var options = props.options || [];
      var value = props.value;
      var selected = null;
      for (var i = 0; i < options.length; i++) {
        if (String(options[i].value) === String(value)) { selected = options[i]; break; }
      }
      var anchor = React.createElement("button", {
        type: "button",
        className: "dsh-select" + (open ? " open" : ""),
        disabled: props.disabled,
        "aria-haspopup": "listbox",
        "aria-expanded": open,
        onClick: function (e) { e.stopPropagation(); setOpen(!open); }
      },
        React.createElement("span", {
          className: "dsh-select-value",
          title: selected && typeof selected.triggerLabel === "string" ? selected.triggerLabel : undefined
        }, selected ? (selected.triggerLabel !== undefined ? selected.triggerLabel : selected.label) : (props.placeholder || "")),
        React.createElement(IconChevronDownOutlineRegular, { size: 14, className: "dsh-select-chevron" })
      );
      return React.createElement(Menu, {
        open: open,
        anchor: anchor,
        items: options.map(function (o) { return { id: String(o.value), label: o.label }; }),
        selectedId: selected ? String(selected.value) : undefined,
        align: "start",
        portal: true,
        className: "dsh-select-wrap",
        onSelect: function (id) { setOpen(false); props.onChange(id); },
        onClose: function () { setOpen(false); }
      });
    }

    function Field(props) {
      var inputNode = props.kind === "select"
        ? React.createElement(SelectMenu, {
            value: props.value,
            disabled: props.disabled,
            options: props.options,
            onChange: props.onChange
          })
        : React.createElement(Input, {
            type: props.type || "text",
            value: props.value,
            placeholder: props.placeholder,
            disabled: props.disabled,
            autoComplete: props.autoComplete,
            onChange: function (e) { props.onChange(e.currentTarget.value); }
          });
      var wrapperProps = { className: "dsh-field" + (props.span ? " tk-col-" + props.span : "") };
      if (props.field) wrapperProps['data-field'] = props.field;
      return React.createElement("div", wrapperProps,
        React.createElement("div", { className: "dsh-field-label" }, props.label),
        inputNode,
        props.error ? React.createElement("div", { className: "dsh-field-err" }, props.error) : null
      );
    }

    // ---------- right-sidebar remote files (native DSH tab) ----------

    function RemoteFilesGlyph(props) {
      var size = props && props.size ? props.size : 16;
      return React.createElement("svg", {
        width: size, height: size, viewBox: "0 0 16 16", "aria-hidden": true, focusable: false,
        fill: "none", stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round"
      },
        React.createElement("path", { d: "M1.8 4.2c0-.7.6-1.2 1.2-1.2h3l1.4 1.5h5.6c.7 0 1.2.6 1.2 1.2v6.1c0 .7-.6 1.2-1.2 1.2H3c-.7 0-1.2-.6-1.2-1.2z" }),
        React.createElement("circle", { cx: 9.6, cy: 8.2, r: 2.1 }),
        React.createElement("path", { d: "M7.5 8.2h4.2M9.6 6.1c1.2 1.4 1.2 2.8 0 4.2M9.6 6.1c-1.2 1.4-1.2 2.8 0 4.2" })
      );
    }

    function FileGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement("svg", {
        width: size, height: size, viewBox: "0 0 16 16", "aria-hidden": true, focusable: false,
        fill: "none", stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round"
      },
        React.createElement("path", { d: "M4 1.8h5l3 3v9.4H4z" }),
        React.createElement("path", { d: "M9 1.8v3h3" }),
        React.createElement("path", { d: "M6 8h4M6 10.4h4" })
      );
    }

    function joinRemotePath(base, rel) {
      var root = String(base == null ? '' : base).replace(/\/+$/, '');
      if (!rel) return root || '/';
      if (root === '') return '/' + String(rel).replace(/^\/+/, '');
      return root + '/' + String(rel).replace(/^\/+/, '');
    }

    function remoteLineCount(entry) {
      if (entry && entry.size != null && entry.size >= 0) {
        if (entry.size < 1024) return entry.size + ' B';
        if (entry.size < 1024 * 1024) return (entry.size / 1024).toFixed(1) + ' KB';
        return (entry.size / 1024 / 1024).toFixed(1) + ' MB';
      }
      return '';
    }

    function remoteFormatBytes(value) {
      var n = Number(value);
      if (!Number.isFinite(n) || n < 0) return '';
      if (n < 1024) return n + ' B';
      if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
      if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
      return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
    }

    function remoteTransferRate(bytesPerSecond) {
      if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '';
      return remoteFormatBytes(bytesPerSecond) + '/s';
    }

    function remoteTransferEta(seconds) {
      if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 86400 * 30) return '';
      var total = Math.round(seconds);
      var h = Math.floor(total / 3600);
      var m = Math.floor((total % 3600) / 60);
      var sec = total % 60;
      return h > 0 ? h + 'h ' + m + 'm' : m > 0 ? m + 'm ' + sec + 's' : sec + 's';
    }

    function remoteTransferRoute(path) {
      return 'api/remote-workspace/transfer/' + path;
    }

    function remoteParsePermissions(permissions) {
      var text = String(permissions == null ? '' : permissions);
      if (text.length < 10) return null;
      var positions = [1, 2, 3, 4, 5, 6, 7, 8, 9];
      var values = [0o400, 0o200, 0o100, 0o040, 0o020, 0o010, 0o004, 0o002, 0o001];
      var mode = 0;
      for (var i = 0; i < positions.length; i += 1) {
        var ch = text[positions[i]];
        if (ch === 's' || ch === 't') mode |= values[i] | (i < 3 ? 0o4000 : i < 6 ? 0o2000 : 0o1000);
        else if (ch === 'S' || ch === 'T') mode |= i < 3 ? 0o4000 : i < 6 ? 0o2000 : 0o1000;
        else if (ch === 'r' || ch === 'w' || ch === 'x') mode |= values[i];
      }
      return mode;
    }
    function remoteModeOfEntry(entry) {
      if (entry && typeof entry.mode === 'number') return entry.mode & 0o7777;
      return remoteParsePermissions(entry && entry.permissions);
    }
    function remoteOctalMode(entry) {
      var mode = remoteModeOfEntry(entry);
      if (mode == null || !Number.isInteger(mode) || mode < 0) return '—';
      var bits = mode & 0o7777;
      var text = bits.toString(8);
      return bits & 0o7000 ? text.padStart(4, '0') : text.padStart(3, '0');
    }
    function remoteExecuteBits(mode) {
      var base = Number(mode) || 0;
      return { owner: !!(base & 0o100), group: !!(base & 0o010), other: !!(base & 0o001) };
    }
    function remoteWithExecute(mode, who, enabled) {
      var base = (Number(mode) || 0) & 0o7777;
      var bit = who === 'owner' ? 0o100 : who === 'group' ? 0o010 : 0o001;
      return enabled ? (base | bit) : (base & ~bit);
    }
    function remoteWithPermission(mode, who, permission, enabled) {
      var base = (Number(mode) || 0) & 0o7777;
      var groupShift = who === 'owner' ? 6 : who === 'group' ? 3 : 0;
      var bit = (permission === 'read' ? 0o4 : permission === 'write' ? 0o2 : 0o1) << groupShift;
      return enabled ? (base | bit) : (base & ~bit);
    }
    function remotePermissionMatrix(mode) {
      var bits = Number(mode) || 0;
      var result = {};
      ['owner', 'group', 'other'].forEach(function (who) {
        var shift = who === 'owner' ? 6 : who === 'group' ? 3 : 0;
        result[who] = {
          read: !!((bits >> shift) & 0o4),
          write: !!((bits >> shift) & 0o2),
          execute: !!((bits >> shift) & 0o1)
        };
      });
      return result;
    }
    function remoteMediaKind(name) {
      var ext = String(name == null ? '' : name).toLowerCase().split('.').pop();
      if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'].indexOf(ext) >= 0) return 'image';
      if (ext === 'pdf') return 'pdf';
      return null;
    }

    function remoteMediaMime(media, name) {
      if (media === 'pdf') return 'application/pdf';
      if (media !== 'image') return '';
      var ext = String(name == null ? '' : name).toLowerCase().split('.').pop();
      if (ext === 'png') return 'image/png';
      if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
      if (ext === 'gif') return 'image/gif';
      if (ext === 'webp') return 'image/webp';
      if (ext === 'bmp') return 'image/bmp';
      if (ext === 'svg') return 'image/svg+xml';
      if (ext === 'avif') return 'image/avif';
      return '';
    }

    function remoteDetectArchive(name) {
      var lower = String(name == null ? '' : name).toLowerCase();
      if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) return 'tar.gz';
      if (lower.endsWith('.tar')) return 'tar';
      if (lower.endsWith('.zip')) return 'zip';
      return null;
    }
    function remoteArchiveName(name, format) {
      return String(name) + (format === 'zip' ? '.zip' : format === 'tar' ? '.tar' : '.tar.gz');
    }
    function remoteExtractDirName(name) {
      var text = String(name == null ? '' : name);
      var lower = text.toLowerCase();
      var cut = lower.endsWith('.tar.gz') ? 7 : (lower.endsWith('.tgz') || lower.endsWith('.tar') || lower.endsWith('.zip')) ? 4 : 0;
      return cut > 0 ? text.slice(0, -cut) : text;
    }
    function remoteValidName(name) {
      var text = String(name == null ? '' : name).trim();
      if (text === '' || text === '.' || text === '..') return false;
      if (/[\\/\u0000-\u001f\u007f]/.test(text)) return false;
      return true;
    }
    function remoteParentRel(rel) {
      var text = String(rel == null ? '' : rel);
      var slash = text.lastIndexOf('/');
      return slash >= 0 ? text.slice(0, slash) : '';
    }

    function remoteTransferId() {
      try {
        if (crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
      } catch (e) { /* fall through */ }
      var bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      var hex = Array.prototype.map.call(bytes, function (b) { return (b + 256).toString(16).slice(1); }).join('');
      return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    }

    const RW_TRANSFER_DB = 'dsh-remote-workspace-transfers';
    const RW_TRANSFER_STORE = 'download-handles';
    function remoteTransferDb() {
      return new Promise(function (resolve, reject) {
        if (typeof indexedDB === 'undefined') { resolve(null); return; }
        var request = indexedDB.open(RW_TRANSFER_DB, 1);
        request.onupgradeneeded = function () {
          if (!request.result.objectStoreNames.contains(RW_TRANSFER_STORE)) request.result.createObjectStore(RW_TRANSFER_STORE);
        };
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
      });
    }
    function readTransferStore(db, mode, action) {
      return new Promise(function (resolve, reject) {
        if (!db) { resolve(undefined); return; }
        try {
          var tx = db.transaction(RW_TRANSFER_STORE, mode);
          var store = tx.objectStore(RW_TRANSFER_STORE);
          var request = action(store);
          request.onsuccess = function () { resolve(request.result); };
          request.onerror = function () { reject(request.error); };
          tx.onerror = function () { reject(tx.error); };
        } catch (err) { reject(err); }
      });
    }
    async function saveDownloadHandle(id, handle) {
      try { var db = await remoteTransferDb(); await readTransferStore(db, 'readwrite', function (store) { return store.put(handle, id); }); } catch (e) { /* noop */ }
    }
    async function loadDownloadHandle(id) {
      try { var db = await remoteTransferDb(); return await readTransferStore(db, 'readonly', function (store) { return store.get(id); }); } catch (e) { return undefined; }
    }
    async function deleteDownloadHandle(id) {
      try { var db = await remoteTransferDb(); await readTransferStore(db, 'readwrite', function (store) { return store.delete(id); }); } catch (e) { /* noop */ }
    }

    // SFTP/exec mtime is epoch seconds; be tolerant of a millisecond value too.
    function remoteMtimeText(value) {
      var num = Number(value);
      if (!Number.isFinite(num) || num <= 0) return '';
      var date = new Date(num > 1e12 ? num : num * 1000);
      if (Number.isNaN(date.getTime())) return '';
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
        + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    }

    function remoteColumnTime(value) {
      var num = Number(value);
      if (!Number.isFinite(num) || num <= 0) return '';
      var date = new Date(num > 1e12 ? num : num * 1000);
      if (Number.isNaN(date.getTime())) return '';
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      var md = pad(date.getMonth() + 1) + '-' + pad(date.getDate());
      if (date.getFullYear() !== new Date().getFullYear()) return String(date.getFullYear()) + '-' + md;
      return md + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    }

    function remoteOwnerText(entry) {
      var owner = entry && entry.owner != null ? String(entry.owner) : '';
      var group = entry && entry.group != null ? String(entry.group) : '';
      if (owner !== '' && group !== '') return owner + ':' + group;
      return owner !== '' ? owner : group;
    }

    function remoteOwnerName(entry) {
      var owner = entry && entry.owner != null ? String(entry.owner).trim() : '';
      if (owner !== '') return owner;
      var uid = entry && entry.uid != null ? String(entry.uid).trim() : '';
      return uid !== '' ? uid : '—';
    }

    function remoteMetaTitle(entry, fullPath) {
      var lines = [];
      if (entry && entry.size != null) lines.push(String(entry.size) + ' bytes');
      if (entry && entry.target) lines.push('→ ' + entry.target);
      if (fullPath) lines.push(fullPath);
      return lines.join('\n');
    }

    function remoteHighlightName(name, needle) {
      var text = String(name == null ? '' : name);
      var query = String(needle == null ? '' : needle).trim();
      if (query === '') return text;
      var index = text.toLowerCase().indexOf(query.toLowerCase());
      if (index < 0) return text;
      return [
        text.slice(0, index),
        React.createElement('mark', { key: 'match', className: 'rw-mark' }, text.slice(index, index + query.length)),
        text.slice(index + query.length)
      ];
    }

    function remotePermissionsFromMode(mode) {
      if (typeof mode !== 'number' || !Number.isInteger(mode) || mode < 0) return '';
      var kind = mode & 0o170000;
      var type = kind === 0o040000 ? 'd' : kind === 0o100000 ? '-' : kind === 0o120000 ? 'l'
        : kind === 0o060000 ? 'b' : kind === 0o020000 ? 'c' : kind === 0o010000 ? 'p'
          : kind === 0o140000 ? 's' : '?';
      var bits = mode & 0o7777;
      var rwx = function (value) {
        return [value & 0o4 ? 'r' : '-', value & 0o2 ? 'w' : '-', value & 0o1 ? 'x' : '-'];
      };
      var out = [type].concat(rwx((bits >> 6) & 0o7), rwx((bits >> 3) & 0o7), rwx(bits & 0o7));
      if (bits & 0o4000) out[3] = out[3] === 'x' ? 's' : 'S';
      if (bits & 0o2000) out[6] = out[6] === 'x' ? 's' : 'S';
      if (bits & 0o1000) out[9] = out[9] === 'x' ? 't' : 'T';
      return out.join('');
    }
    function remoteNumericPermissions(entry) {
      var mode = entry && entry.mode;
      if (typeof mode === 'number' && Number.isFinite(mode)) {
        return (Math.trunc(mode) & 0o7777).toString(8).padStart(3, '0');
      }
      var text = String(entry && entry.permissions || '');
      if (text.length > 9) text = text.slice(-9);
      if (text.length < 9) return '';
      var bits = 0;
      var triples = [
        [0, 0o400, 0o200, 0o100, 0o4000],
        [3, 0o040, 0o020, 0o010, 0o2000],
        [6, 0o004, 0o002, 0o001, 0o1000],
      ];
      for (var i = 0; i < triples.length; i++) {
        var t = triples[i];
        var r = text.charAt(t[0]);
        var w = text.charAt(t[0] + 1);
        var x = text.charAt(t[0] + 2);
        if (r === 'r') bits |= t[1];
        if (w === 'w') bits |= t[2];
        if (x === 'x' || x === 's' || x === 't') bits |= t[3];
        if (x === 's' || x === 'S' || x === 't' || x === 'T') bits |= t[4];
      }
      return bits.toString(8).padStart(3, '0');
    }
    function remoteAbsoluteTime(value) {
      var num = Number(value);
      if (!Number.isFinite(num) || num <= 0) return '';
      var date = new Date((num > 1e12 ? num : num * 1000));
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
    }

    function remoteRelativeTime(value, t) {
      var num = Number(value);
      if (!Number.isFinite(num) || num <= 0) return '';
      var seconds = num > 1e12 ? num / 1000 : num;
      var diff = Date.now() / 1000 - seconds;
      if (diff < 60) return t('remoteFiles.justNow');
      if (diff < 3600) return t('remoteFiles.minutesAgo', { n: Math.max(1, Math.floor(diff / 60)) });
      if (diff < 86400) return t('remoteFiles.hoursAgo', { n: Math.floor(diff / 3600) });
      if (diff < 172800) return t('remoteFiles.yesterday');
      if (diff < 604800) return t('remoteFiles.daysAgo', { n: Math.floor(diff / 86400) });
      var date = new Date(seconds * 1000);
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      var mmdd = pad(date.getMonth() + 1) + '-' + pad(date.getDate());
      return date.getFullYear() === new Date().getFullYear() ? mmdd : date.getFullYear() + '-' + mmdd;
    }

    // Mirrors src/files/preview.js (the bundle is self-contained).
    function rfExtensionOf(path) {
      var base = String(path == null ? '' : path).replace(/\\/g, '/').split('/').pop() || '';
      var dot = base.lastIndexOf('.');
      if (dot <= 0 || dot === base.length - 1) return '';
      return base.slice(dot + 1).toLowerCase();
    }

    function rfBaseNameOf(path) {
      return String(path == null ? '' : path).replace(/\\/g, '/').split('/').pop() || '';
    }

    function rfIsMarkdown(path) {
      var ext = rfExtensionOf(path);
      return ext === 'md' || ext === 'markdown';
    }

    function rfIsHtml(path) {
      var ext = rfExtensionOf(path);
      return ext === 'html' || ext === 'htm';
    }

    function rfIsJsonl(path) {
      var ext = rfExtensionOf(path);
      return ext === 'jsonl' || ext === 'ndjson';
    }

    function rfLanguageForPath(path) {
      var ext = rfExtensionOf(path);
      var base = rfBaseNameOf(path).toLowerCase();
      if (base === 'dockerfile' || base.endsWith('.dockerfile')) return 'dockerfile';
      if (base === 'makefile' || base === 'gnumakefile') return 'makefile';
      if (base === 'cmakelists.txt') return 'cmake';
      var map = {
        md: 'markdown', markdown: 'markdown',
        js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'jsx',
        ts: 'typescript', mts: 'typescript', cts: 'typescript', tsx: 'tsx',
        json: 'json', jsonc: 'json', json5: 'json', jsonl: 'json', ndjson: 'json',
        py: 'python', pyw: 'python', rb: 'ruby', go: 'go', rs: 'rust',
        java: 'java', kt: 'kotlin', kts: 'kotlin', scala: 'scala', groovy: 'groovy',
        c: 'c', h: 'c', cc: 'cpp', cpp: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp',
        cs: 'csharp', fs: 'fsharp', php: 'php', swift: 'swift', m: 'objectivec',
        sh: 'bash', bash: 'bash', zsh: 'bash', fish: 'bash', ksh: 'bash',
        ps1: 'powershell', bat: 'batch', cmd: 'batch',
        yaml: 'yaml', yml: 'yaml', toml: 'toml', ini: 'ini', conf: 'ini', cfg: 'ini',
        sql: 'sql', css: 'css', scss: 'scss', sass: 'sass', less: 'less',
        xml: 'xml', svg: 'xml', xsl: 'xml',
        lua: 'lua', pl: 'perl', pm: 'perl', r: 'r', dart: 'dart',
        vue: 'vue', svelte: 'svelte', proto: 'protobuf', graphql: 'graphql', gql: 'graphql',
        ex: 'elixir', exs: 'elixir', erl: 'erlang', hs: 'haskell', clj: 'clojure',
        tex: 'latex', diff: 'diff', patch: 'diff', env: 'bash', gitignore: 'gitignore',
        tf: 'hcl', hcl: 'hcl', nix: 'nix', zig: 'zig', v: 'verilog', vhd: 'vhdl'
      };
      return map[ext] || '';
    }

    function rfCodeFenceFor(path, text) {
      var body = String(text == null ? '' : text);
      var longest = 0;
      var lines = body.split('\n');
      for (var i = 0; i < lines.length; i++) {
        var match = /^(`{3,})/.exec(lines[i]);
        if (match && match[1].length > longest) longest = match[1].length;
      }
      var fence = '`'.repeat(Math.max(3, longest + 1));
      var language = rfLanguageForPath(path);
      var trailing = body.endsWith('\n') || body.length === 0 ? '' : '\n';
      return fence + language + '\n' + body + trailing + fence;
    }

    // Mirrors src/files/errors.js: classify the host's raw failure so the UI can
    // show an actionable sentence (and keep the raw text only as a tooltip).
    var RF_RUNTIME_ERROR = /Client is not a constructor|ssh2 Client|SSH runtime unavailable|ssh runtime/i;
    var RF_OFFLINE_ERROR = /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timed out|timeout|connect .* failed|network is unreachable|no route to host|connection refused|connection reset|socket hang up/i;

    function remoteErrorDetail(err) {
      if (err && typeof err === 'object' && typeof err.message === 'string') return err.message;
      return String(err == null ? '' : err);
    }

    function remoteErrorText(err, t) {
      var raw = remoteErrorDetail(err);
      if (RF_RUNTIME_ERROR.test(raw)) return t('remoteFiles.runtime');
      if (RF_OFFLINE_ERROR.test(raw)) return t('remoteFiles.offline');
      return raw || t('remoteFiles.error');
    }

    function remoteErrorKindOf(err) {
      var raw = remoteErrorDetail(err);
      if (RF_RUNTIME_ERROR.test(raw)) return 'runtime';
      if (RF_OFFLINE_ERROR.test(raw)) return 'offline';
      return 'other';
    }

    // Preview-only classification for errors that are not permission/channel
    // failures: binary/Office/archive/media reads and preview size limits.
    function rfPreviewFailureKind(descriptor) {
      var kind = descriptor && descriptor.kind;
      if (kind && kind !== 'unknown' && kind !== 'runtime') return kind;
      var text = [
        descriptor && descriptor.code,
        descriptor && descriptor.detail,
        descriptor && descriptor.message,
      ].filter(Boolean).join(' ');
      if (/BINARY_FILE|二进制|not-text|contains NUL|NUL bytes/i.test(text)) return 'preview-unsupported';
      if (/FILE_TOO_LARGE|too.?large|too-large|32\s*MiB|page exceeds|byte cap/i.test(text)) return 'preview-too-large';
      if (/NOT_A_FILE|不是普通文件|not a regular file/i.test(text)) return 'preview-not-file';
      return kind || 'unknown';
    }

    // ---------- structured remote errors (mirror of src/files/errors.js) ----------
    // The Typert gateway forwards only an error's message, so the client rebuilds
    // the descriptor from the ACTUAL request (operation/path/account/session) plus
    // the message. The host module is canonical; keep these rules in sync.
    var RF_PERMISSION_ERROR = /SSH_FX_PERMISSION_DENIED|permission denied|not permitted|operation not permitted|access denied|\bEACCES\b|\bEPERM\b/i;
    var RF_SFTP_FAILURE = /\bSSH_FX_FAILURE\b|(?:^|[: ])Failure(?:$|[ (])/;
    var RF_NOT_FOUND = /SSH_FX_NO_SUCH_FILE|no such file|\bENOENT\b|not found/i;
    var RF_ALREADY_EXISTS = /already exists|file exists|SSH_FX_FILE_ALREADY_EXISTS|\bEEXIST\b|target-exists/i;
    var RF_TIMEOUT = /timed?\s*out|timeout|ETIMEDOUT/i;
    var RF_DISK_FULL = /ENOSPC|no space|disk full|quota exceeded/i;
    var RF_UNSUPPORTED = /ENOTSUP|EOPNOTSUPP|not supported|unsupported|SFTP subsystem|sftp-open/i;
    var RF_CONNECTION = /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|timed out|timeout|connect .* failed|network is unreachable|no route to host|connection refused|connection reset|socket hang up|Not connected|ECONNRESET|EPIPE|ssh.*closed|connection.*lost/i;
    var RF_LOCAL_WRITE = /NotAllowedError|SecurityError|AbortError:.*write|local.*write|写入本地|本地文件写入权限|createWritable|NoModificationAllowedError/i;
    var RF_READ_ONLY = /EROFS|read-only file system|read-only filesystem/i;
    var RF_SFTP_STATUS_NAMES = ['SSH_FX_OK', 'SSH_FX_EOF', 'SSH_FX_NO_SUCH_FILE', 'SSH_FX_PERMISSION_DENIED', 'SSH_FX_FAILURE', 'SSH_FX_BAD_MESSAGE', 'SSH_FX_NO_CONNECTION', 'SSH_FX_CONNECTION_LOST', 'SSH_FX_OP_UNSUPPORTED'];
    var RF_ERROR_CACHE_TTL_MS = 5000;
    var rfErrorCache = {};
    var rfCacheClock = function () { return Date.now(); };

    function rfSftpStatus(err) {
      var value = err && typeof err === 'object' ? (err.sftpStatus != null ? err.sftpStatus : err.code) : undefined;
      var n = Number(value);
      if (Number.isInteger(n) && n >= 0 && n <= 8) return n;
      var text = remoteErrorDetail(err);
      if (RF_PERMISSION_ERROR.test(text)) return 3;
      if (RF_SFTP_FAILURE.test(text)) return 4;
      if (RF_NOT_FOUND.test(text)) return 2;
      return null;
    }

    function rfRemoteFailureKind(err) {
      var text = remoteErrorDetail(err);
      var rawCode = String(err && err.code || '').toLowerCase();
      if (/channel-unsupported|exclusive-unsupported/.test(rawCode)) return 'unsupported';
      var status = rfSftpStatus(err);
      var local = !!(err && typeof err === 'object' && (err.localWrite === true || err.stage === 'local-write' || err.stage === 'local-open'));
      if (local || RF_LOCAL_WRITE.test(String(err && err.name || '')) || RF_LOCAL_WRITE.test(text)) return 'local-write';
      if (RF_READ_ONLY.test(text)) return 'read-only';
      if (status === 3 || RF_PERMISSION_ERROR.test(text)) {
        if (/publickey|password|authentication|no auth|too many authentication/i.test(text)) return 'connection';
        return 'permission';
      }
      if (status === 6 || status === 7) return 'connection';
      if (status === 2 || RF_NOT_FOUND.test(text)) return 'not-found';
      if (RF_ALREADY_EXISTS.test(text)) return 'exists';
      if (status === 4 || RF_SFTP_FAILURE.test(text)) return 'sftp-failure';
      if (RF_CONNECTION.test(text)) return 'connection';
      if (RF_TIMEOUT.test(text)) return 'timeout';
      if (RF_DISK_FULL.test(text)) return 'disk';
      if (RF_RUNTIME_ERROR.test(text)) return 'runtime';
      if (status === 8 || RF_UNSUPPORTED.test(text)) return 'unsupported';
      return 'unknown';
    }

    function rfSymbolicCode(err, status, kind) {
      if (status !== null) return RF_SFTP_STATUS_NAMES[status] || ('SSH_FX_' + status);
      var raw = err && typeof err === 'object' ? err.code : '';
      if (typeof raw === 'string' && /^[A-Za-z][A-Za-z0-9_-]+$/.test(raw) && !/ERR_/.test(raw)) return raw;
      if (kind === 'permission') return 'SSH_FX_PERMISSION_DENIED';
      if (kind === 'sftp-failure') return 'SSH_FX_FAILURE';
      if (kind === 'not-found') return 'SSH_FX_NO_SUCH_FILE';
      if (kind === 'exists') return 'TARGET_EXISTS';
      if (kind === 'connection') return 'CONNECTION_LOST';
      if (kind === 'timeout') return 'TIMEOUT';
      if (kind === 'local-write') return 'LOCAL_WRITE_FAILED';
      if (kind === 'read-only') return 'EROFS';
      if (kind === 'unsupported') return 'UNSUPPORTED';
      return 'REMOTE_ERROR';
    }

    function rfFailurePhase(stage) {
      var map = {
        'sftp-readdir': 'list', opendir: 'list', 'list-remote-dir': 'list',
        'sftp-open-file': 'open', 'sftp-read': 'read', 'read-text': 'read',
        'sftp-write': 'write', 'write-text': 'write', 'upload-write': 'write',
        'sftp-rename': 'rename', rename: 'rename', 'sftp-unlink': 'delete', delete: 'delete',
        'sftp-stat': 'stat', 'sftp-mkdir': 'create', 'sftp-rmdir': 'delete',
        'sftp-chmod': 'attribute', 'sftp-chown': 'attribute', 'sftp-utimes': 'attribute',
        chmod: 'attribute', chown: 'attribute',
        'local-write': 'local-write', 'local-open': 'local-write',
        connect: 'connect', auth: 'connect', 'resolve-host': 'connect', 'host-key-unknown': 'connect',
        'read-source': 'read', 'create-target': 'create', 'replace-target': 'rename',
        attribute: 'attribute', publish: 'rename', verify: 'verify',
      };
      if (map[stage]) return map[stage];
      if (/readdir|opendir|list/i.test(stage)) return 'list';
      if (/connect|auth|host-key|resolve-host/i.test(stage)) return 'connect';
      if (/write/i.test(stage)) return 'write';
      if (/rename|publish/i.test(stage)) return 'rename';
      if (/unlink|delete|rmdir/i.test(stage)) return 'delete';
      if (/stat/i.test(stage)) return 'stat';
      if (/open/i.test(stage)) return 'open';
      if (/mkdir|create/i.test(stage)) return 'create';
      if (/read/i.test(stage)) return 'read';
      return stage || 'unknown';
    }

    function rfOperationFromStage(stage) {
      var map = {
        'sftp-readdir': 'list', 'read-text': 'read', 'sftp-open-file': 'read',
        'sftp-write': 'replace', 'write-text': 'replace', 'sftp-mkdir': 'create',
        'sftp-rename': 'rename', 'sftp-unlink': 'delete', 'sftp-stat': 'stat',
        'sftp-chmod': 'chmod', 'sftp-chown': 'chown', 'upload-write': 'upload',
        'read-source': 'copy', 'create-target': 'copy', 'replace-target': 'copy',
      };
      return map[stage] || '';
    }

    function rfRedactDetail(err) {
      var text = remoteErrorDetail(err);
      text = text.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, '[redacted private key]');
      text = text.replace(/(password|passwd|passphrase|token|secret|authorization)\s*[:=]\s*\S+/gi, '$1=[redacted]');
      text = text.replace(/(Authorization:\s*)\S+/gi, '$1[redacted]');
      text = text.replace(/[A-Za-z0-9+/]{120,}={0,2}/g, '[redacted]');
      text = text.replace(/\u0000/g, '');
      return text.length > 800 ? text.slice(0, 800) + '…' : text;
    }

    function rfDetailCodeLine(descriptor) {
      if (!descriptor) return '';
      var phase = String(descriptor.phase || '').toUpperCase();
      var prefix = (descriptor.channel === 'sftp' ? 'SFTP ' : '') + phase;
      var code = String(descriptor.code || '');
      if (descriptor.status !== null && descriptor.status !== undefined) code += ' (' + descriptor.status + ')';
      return [prefix.trim(), code].filter(Boolean).join(' · ');
    }

    function rfPermissionOperation(t, operation) {
      var cap = String(operation || 'read').charAt(0).toUpperCase() + String(operation || 'read').slice(1);
      var keys = {
        read: 'permissionOperationRead', list: 'permissionOperationList', upload: 'permissionOperationUpload',
        replace: 'permissionOperationWrite', write: 'permissionOperationWrite',
        copy: 'permissionOperationCopy', move: 'permissionOperationMove', delete: 'permissionOperationDelete',
        rename: 'permissionOperationRename', chmod: 'permissionOperationChmod', chown: 'permissionOperationChown',
      };
      var key = keys[operation] || 'permissionOperationRead';
      var label = t('remoteFiles.' + key);
      return label && label.indexOf('remoteFiles.') !== 0 ? label : (cap || 'read');
    }

    function rfPermissionRequest(t, context) {
      var operation = String(context.operation || 'read');
      var status = context.status === undefined || context.status === null ? '' : ' (' + context.status + ')';
      return t('remoteFiles.permissionRequestTemplate', {
        host: String(context.hostName || context.host || '').trim() || t('remoteFiles.unknownHost'),
        account: String(context.account || '').trim() || t('remoteFiles.accountLabel'),
        path: String(context.path || ''),
        operation: rfPermissionOperation(t, operation),
        code: String(context.code || 'SSH_FX_PERMISSION_DENIED'),
        status: status,
      });
    }

    function rfRetryPolicy(kind, operation) {
      if (kind === 'permission') return { manual: true, bypassCache: true, auto: false, needsPermission: true };
      if (kind === 'local-write') return { manual: true, bypassCache: false, auto: false, local: true };
      if (kind === 'read-only') return { manual: true, bypassCache: true, auto: false, readOnly: true };
      if (kind === 'connection' || kind === 'timeout' || kind === 'disk') return { manual: true, bypassCache: true, auto: true, verifyFirst: kind === 'connection' };
      if (kind === 'sftp-failure') return { manual: true, bypassCache: true, auto: false };
      if (kind === 'exists') return { manual: true, bypassCache: true, auto: false, renameFirst: operation === 'create' || operation === 'upload' };
      return { manual: true, bypassCache: false, auto: false };
    }

    function rfStructuredError(err, context, t) {
      context = context || {};
      var stage = String(context.stage || (err && err.stage) || 'unknown');
      var operation = String(context.operation || (err && err.operation) || rfOperationFromStage(stage) || 'read');
      var kind = rfRemoteFailureKind(err);
      var status = rfSftpStatus(err);
      // An HTTP transfer failure keeps its HTTP code in `httpStatus`; only a real
      // SFTP status is exposed as `status` (what the permission request quotes).
      var httpStatus = Number(context.httpStatus != null ? context.httpStatus : (err && err.status));
      var path = String(context.path || (err && err.path) || '');
      var detail = rfRedactDetail(err);
      var entry = context.entry && typeof context.entry === 'object' ? context.entry : null;
      var details = entry ? {
        permissions: String(entry.permissions || ''),
        mode: entry.mode != null && Number.isInteger(Number(entry.mode)) ? (Number(entry.mode) & 0o7777).toString(8).padStart(3, '0') : '',
        links: entry.links == null ? '' : String(entry.links),
        owner: String(entry.owner || ''),
        group: String(entry.group || ''),
        target: String(entry.target || ''),
      } : null;
      if (details && !Object.keys(details).some(function (key) { return details[key] !== ''; })) details = null;
      var descriptor = {
        ok: false,
        operation: operation,
        stage: stage,
        phase: rfFailurePhase(stage),
        kind: kind,
        status: status,
        httpStatus: Number.isFinite(httpStatus) && httpStatus > 0 ? httpStatus : null,
        code: rfSymbolicCode(err, status, kind),
        source: String(context.source || ''),
        target: String(context.target || ''),
        path: path,
        hostId: String(context.hostId || ''),
        hostName: String(context.hostName || ''),
        account: String(context.account || ''),
        sessionId: String(context.sessionId || ''),
        channel: String(context.channel || 'sftp'),
        detail: detail,
        message: detail || 'remote operation failed',
        details: details,
        retry: rfRetryPolicy(kind, operation),
        retryable: true,
      };
      if (kind === 'permission') descriptor.permissionRequest = rfPermissionRequest(t, descriptor);
      return descriptor;
    }

    // Short-lived cache keyed by connection session + account + channel + path +
    // operation. Manual retries bypass it; reconnect/account switch/permission
    // change invalidate it.
    function rfErrorKey(context) {
      return [
        String(context.sessionId || context.hostId || '*'),
        String(context.account || ''),
        String(context.channel || 'sftp'),
        String(context.path || context.target || context.source || ''),
        String(context.operation || 'read'),
      ].join('\u0000');
    }
    function rfCachedError(context) {
      var key = rfErrorKey(context);
      var entry = rfErrorCache[key];
      if (!entry) return null;
      if (rfCacheClock() - entry.at >= RF_ERROR_CACHE_TTL_MS) { delete rfErrorCache[key]; return null; }
      return Object.assign({}, entry.value, { cached: true });
    }
    function rfRememberError(context, descriptor) {
      if (!descriptor || descriptor.ok === true) return descriptor;
      rfErrorCache[rfErrorKey(context)] = { at: rfCacheClock(), value: descriptor };
      return descriptor;
    }
    function rfNoteRemoteSuccess(context) {
      delete rfErrorCache[rfErrorKey(context)];
    }
    function rfInvalidateErrors(filter) {
      if (!filter || typeof filter !== 'object') { rfErrorCache = {}; return; }
      Object.keys(rfErrorCache).forEach(function (key) {
        var parts = key.split('\u0000');
        if (filter.sessionId || filter.hostId) {
          var wanted = String(filter.sessionId || filter.hostId);
          if (parts[0] !== wanted && parts[0] !== '*') return;
        }
        if (filter.account !== undefined && parts[1] !== String(filter.account)) return;
        if (filter.channel && parts[2] !== String(filter.channel)) return;
        if (filter.path !== undefined && parts[3] !== String(filter.path)) return;
        if (filter.operation && parts[4] !== String(filter.operation)) return;
        delete rfErrorCache[key];
      });
    }

    // Copy batch report mirror (src/remote/copy-report.js): successful items are
    // never re-sent, failed ones are merged back by source.
    function rfCopyItemStage(item) {
      var stage = String(item && item.stage || '');
      if (stage === 'read-source') return 'read';
      if (stage === 'replace-target' || stage === 'attribute') return 'replace';
      if (stage === 'create-target') return 'create';
      return stage || 'unknown';
    }
    function rfSummarizeCopy(items) {
      var list = Array.isArray(items) ? items : [];
      var done = list.filter(function (item) { return item && item.ok === true; }).length;
      var warnings = list.reduce(function (sum, item) { return sum + (item && Array.isArray(item.warnings) ? item.warnings.length : 0); }, 0);
      return { total: list.length, done: done, failed: list.length - done, warnings: warnings };
    }
    function rfRetryableCopyItems(items) {
      return (Array.isArray(items) ? items : []).filter(function (item) {
        return item && item.ok !== true && item.retryable !== false;
      });
    }
    function rfMergeCopyItems(previous, retried) {
      var merged = [];
      var index = {};
      (Array.isArray(previous) ? previous : []).forEach(function (item) {
        if (!item) return;
        var key = String(item.source || '');
        if (key === '' || index[key] !== undefined) { merged.push(item); return; }
        index[key] = merged.length;
        merged.push(item);
      });
      (Array.isArray(retried) ? retried : []).forEach(function (item) {
        if (!item) return;
        var key = String(item.source || '');
        if (key !== '' && index[key] !== undefined) merged[index[key]] = item;
        else { if (key !== '') index[key] = merged.length; merged.push(item); }
      });
      return merged;
    }
    function rfCopyItemName(item) {
      var text = String(item && (item.target || item.source) || '').replace(/\/+$/, '');
      var slash = text.lastIndexOf('/');
      return slash >= 0 ? text.slice(slash + 1) : text;
    }

    // ---------- permission evidence state (mirror of src/files/access-state.js) ----------
    // Per session + account + channel + path + operation. rwx is never consulted;
    // only actual operation results move a slot between unconfirmed/success/denied/
    // unsupported. Indeterminate errors leave the last confirmed evidence alone.
    function rfAccessKey(context) {
      return [
        String(context.sessionId || context.hostId || '*'),
        String(context.account || context.hostUser || ''),
        String(context.channel || 'sftp'),
        String(context.path || context.target || ''),
        String(context.operation || 'read').toLowerCase(),
      ].join('\u0000');
    }
    function rfAccessStatus(state, context) {
      var entry = state && state[rfAccessKey(context)];
      return entry ? Object.assign({}, entry) : { status: 'unconfirmed', code: '', at: 0 };
    }
    function rfRecordAccess(state, context, outcome, code) {
      if (outcome !== 'success' && outcome !== 'denied' && outcome !== 'unsupported') return state;
      var next = Object.assign({}, state || {});
      next[rfAccessKey(context)] = {
        status: outcome,
        code: String(code || ''),
        operation: String(context.operation || 'read').toLowerCase(),
        path: String(context.path || context.target || ''),
        channel: String(context.channel || 'sftp'),
        at: Date.now(),
      };
      return next;
    }
    function rfInvalidateAccess(state, filter) {
      if (!filter || typeof filter !== 'object' || Object.keys(filter).length === 0) return {};
      var wanted = {
        sessionId: filter.sessionId || filter.hostId,
        account: filter.account,
        channel: filter.channel,
        path: filter.path,
        operation: filter.operation,
      };
      var next = {};
      Object.keys(state || {}).forEach(function (key) {
        var parts = key.split('\u0000');
        var matches = true;
        if (wanted.sessionId !== undefined && parts[0] !== String(wanted.sessionId)) matches = false;
        if (wanted.account !== undefined && parts[1] !== String(wanted.account)) matches = false;
        if (wanted.channel !== undefined && parts[2] !== String(wanted.channel)) matches = false;
        if (wanted.path !== undefined && parts[3] !== String(wanted.path)) matches = false;
        if (wanted.operation !== undefined && parts[4] !== String(wanted.operation).toLowerCase()) matches = false;
        if (!matches) next[key] = state[key];
      });
      return next;
    }
    // Rewrite evidence keys when the capability probe discovers the actual
    // channel (SFTP vs exec fallback). The first list/preview can race the
    // probe; this keeps the evidence under the real channel.
    function rfRechannelAccess(state, from, to) {
      if (!state || from === to) return state;
      var next = {};
      Object.keys(state).forEach(function (key) {
        var parts = key.split('\u0000');
        if (parts[2] === from) parts[2] = to;
        next[parts.join('\u0000')] = state[key];
      });
      return next;
    }
    // Presentation switch for a failed child directory: the full delivery panel
    // only appears once the folder is a confirmed delivery target; a plain
    // list-denied child keeps the compact inline error + upload entry.
    function rfChildDirectoryMode(dirState) {
      return dirState === 'delivery' ? 'delivery-panel' : 'inline';
    }
    function rfDirectoryState(evidence) {
      evidence = evidence || {};
      var list = evidence.list || 'unconfirmed';
      var write = evidence.write || 'unconfirmed';
      if (list === 'unsupported' || write === 'unsupported') return 'unsupported';
      if (list === 'denied') {
        if (write === 'denied') return 'restricted';
        if (evidence.deliveryConfirmed) return 'delivery';
        return 'no-browse';
      }
      if (list === 'success') {
        if (write === 'denied') return 'read-only';
        return 'normal';
      }
      return 'unconfirmed';
    }
    function rfAccessOutcome(descriptor) {
      var kind = descriptor && descriptor.kind;
      if (kind === 'unsupported') return 'unsupported';
      if (kind === 'permission' || kind === 'read-only') return 'denied';
      return 'other';
    }

      function operationFailureCopy(kind, t) {
        var suffix = {
          permission: 'Permission', 'read-only': 'ReadOnly', auth: 'Auth',
          'not-found': 'NotFound', exists: 'Exists', timeout: 'Timeout',
          disk: 'Disk', unsupported: 'Unsupported', offline: 'Offline',
          connection: 'Offline', 'local-write': 'LocalWrite',
          'sftp-failure': 'Server', runtime: 'Runtime', unknown: 'Unknown',
        }[kind] || 'Unknown';
        return {
          title: t('remoteFiles.operationErr' + suffix + 'Title'),
          hint: t('remoteFiles.operationErr' + suffix + 'Hint'),
        };
      }
      function operationLabel(operation, t) {
        var key = {
          rename: 'Rename', delete: 'Delete', create: 'Create',
          chmod: 'Permissions', chown: 'Owner', compress: 'Compress',
          extract: 'Extract', checksum: 'Checksum', copy: 'Copy',
          move: 'Move', upload: 'Upload', download: 'Download',
          terminal: 'Terminal', archive: 'Archive', transfer: 'Transfer',
        }[operation];
        return key ? t('remoteFiles.operation' + key) : t('remoteFiles.operationOther');
      }

    // A deliberately restrained line-art set: error art must read as "something
    // is wrong", not be playful (GitHub Primer's empty-state guidance).
    function RemoteStateArt(props) {
      var kind = props.kind || 'offline';
      var common = {
        viewBox: '0 0 48 48', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7,
        strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true
      };
      var content;
      if (kind === 'offline') {
        content = [
          React.createElement('rect', { key: 'a', x: 4, y: 9, width: 24, height: 12, rx: 3 }),
          React.createElement('rect', { key: 'b', x: 4, y: 25, width: 24, height: 12, rx: 3 }),
          React.createElement('path', { key: 'c', d: 'M8.5 15h.01M8.5 31h.01', strokeWidth: 2.6 }),
          React.createElement('path', { key: 'd', d: 'M13 15h9M13 31h9', opacity: 0.4 }),
          React.createElement('path', { key: 'e', d: 'M28 15h4', strokeDasharray: '2 3' }),
          React.createElement('path', { key: 'f', d: 'M35 10v3M41 10v3M35 13h6v4a3 3 0 0 1-6 0z' }),
          React.createElement('path', { key: 'g', d: 'M32 21l3 3M35 21l-3 3', opacity: 0.55 }),
          React.createElement('circle', { key: 'h', cx: 38, cy: 34, r: 6.5 }),
          React.createElement('path', { key: 'i', d: 'M38 30.5v4.2M38 37.4v.2' })
        ];
      } else if (kind === 'runtime') {
        content = [
          React.createElement('rect', { key: 'a', x: 4, y: 9, width: 24, height: 12, rx: 3 }),
          React.createElement('rect', { key: 'b', x: 4, y: 25, width: 24, height: 12, rx: 3 }),
          React.createElement('path', { key: 'c', d: 'M8.5 15h.01M8.5 31h.01', strokeWidth: 2.6 }),
          React.createElement('path', { key: 'd', d: 'M13 15h9M13 31h9', opacity: 0.4 }),
          React.createElement('circle', { key: 'e', cx: 37, cy: 33, r: 7 }),
          React.createElement('path', { key: 'f', d: 'M37 29.8v4.4M37 37.6v.2' }),
          React.createElement('path', { key: 'g', d: 'M29 20h7', opacity: 0.5 })
        ];
      } else if (kind === 'local') {
        content = [
          React.createElement('rect', { key: 'a', x: 3, y: 15, width: 23, height: 15, rx: 2.5 }),
          React.createElement('path', { key: 'b', d: 'M1 34h27M11 34v2h9v-2' }),
          React.createElement('path', { key: 'c', d: 'M9 20h10M9 24.5h6', opacity: 0.45 }),
          React.createElement('rect', { key: 'd', x: 33, y: 14, width: 10, height: 6, rx: 1.5 }),
          React.createElement('rect', { key: 'e', x: 33, y: 24, width: 10, height: 6, rx: 1.5 }),
          React.createElement('path', { key: 'f', d: 'M27 22h5', strokeDasharray: '2 2.5' }),
          React.createElement('path', { key: 'g', d: 'M30.5 19.5 33 22l-2.5 2.5' })
        ];
      } else if (kind === 'empty') {
        content = [
          React.createElement('path', { key: 'a', d: 'M5 13h12l4 4h21v20a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z' }),
          React.createElement('path', { key: 'b', d: 'M5 20h37' }),
          React.createElement('path', { key: 'c', d: 'M16 29h16', strokeDasharray: '2 3', opacity: 0.45 })
        ];
      } else {
        content = [
          React.createElement('path', { key: 'a', d: 'M11 7h17l8 8v27H11z' }),
          React.createElement('path', { key: 'b', d: 'M28 7v8h8' }),
          React.createElement('path', { key: 'c', d: 'M17 24h11M17 29h6', opacity: 0.4 }),
          React.createElement('circle', { key: 'd', cx: 34, cy: 34, r: 7.5 }),
          React.createElement('path', { key: 'e', d: 'M29.5 29.5l9 9' })
        ];
      }
      return React.createElement('div', { className: 'rw-state-art rw-state-' + kind },
        React.createElement('svg', common, content));
    }

    function RemoteStateView(props) {
      var t = props.t;
      var kind = props.kind || 'offline';
      var actions = props.actions || [];
      var context = props.context || null;
      var hasDetail = !!props.detail && props.detail !== props.description;
      var hasContext = !!context && !!(context.host || context.path);
      return React.createElement('div', {
        className: 'rw-state rw-state-' + kind + (props.compact ? ' compact' : ''),
        role: props.alert ? 'alert' : 'status',
        'aria-live': props.alert ? 'assertive' : 'polite'
      },
        React.createElement(RemoteStateArt, { kind: kind }),
        React.createElement('h3', { className: 'rw-state-title' }, props.title),
        props.description ? React.createElement('p', { className: 'rw-state-desc' }, props.description) : null,
        hasContext ? React.createElement('span', {
          className: 'rw-state-chip',
          title: [context.host, context.path].filter(Boolean).join(' · ')
        },
          context.host ? React.createElement('span', { className: 'rw-state-host' }, context.host) : null,
          context.host && context.path ? React.createElement('span', { className: 'rw-state-sep' }, '·') : null,
          context.path ? React.createElement('span', { className: 'rw-state-path' }, context.path) : null
        ) : null,
        actions.length > 0 ? React.createElement('div', { className: 'rw-state-actions' },
          actions.map(function (action, index) {
            return React.createElement('button', {
              key: action.key || index,
              type: 'button',
              className: 'rw-state-btn ' + (action.variant || 'outline'),
              disabled: !!action.disabled,
              onClick: action.onClick
            }, action.icon ? React.createElement('span', { className: 'rw-state-btn-icon' }, action.icon) : null, action.label);
          })) : null,
        hasDetail ? React.createElement('details', { className: 'rw-state-details' },
          React.createElement('summary', null, t('remoteFiles.details')),
          React.createElement('pre', null, String(props.detail))) : null
      );
    }

    // Permission / no-browse / delivery panel shared by the preview pane and the
    // file list. It always shows who is acting (SSH account), the path and the
    // reason, offers the copyable permission request and a manual retry that
    // bypasses the short-lived failure cache, and folds the raw detail.
    function RemoteAccessView(props) {
      var t = props.t;
      var feedbackState = React.useState('');
      var feedback = feedbackState[0];
      var setFeedback = feedbackState[1];
      var variant = props.variant || 'permission';
      var rows = props.rows || [];
      var actions = props.actions || [];
      var detail = props.detail && props.detail !== props.description ? props.detail : '';
      var requestText = props.requestText || '';
      function copyRequest() {
        remoteCopyText(requestText).then(function () {
          setFeedback(t('remoteFiles.permissionCopied'));
        }, function () {
          setFeedback(requestText);
        });
      }
      var art = variant === 'delivery'
        ? React.createElement('svg', { width: 19, height: 19, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          React.createElement('path', { d: 'M2.5 6.2c0-.8.6-1.4 1.4-1.4h3.4l1.7 1.9h6.1c.8 0 1.4.6 1.4 1.4v5.6c0 .8-.6 1.4-1.4 1.4H3.9c-.8 0-1.4-.6-1.4-1.4z' }),
          React.createElement('path', { d: 'M10 9.6v4.1M8.2 11.8 10 9.6l1.8 2.2' }))
        : React.createElement('svg', { width: 19, height: 19, viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
          React.createElement('rect', { x: 4, y: 8.6, width: 12, height: 8, rx: 1.6 }),
          React.createElement('path', { d: 'M6.8 8.6V6.4a3.2 3.2 0 0 1 6.4 0v2.2' }),
          React.createElement('path', { d: 'M10 11.6v2.2' }));
      return React.createElement('div', {
        className: 'rw-access ' + variant + (props.compact ? ' compact' : ''),
        role: props.alert ? 'alert' : 'status',
        'aria-live': props.alert ? 'assertive' : 'polite'
      },
        React.createElement('span', { className: 'rw-access-mark', 'aria-hidden': true }, art),
        React.createElement('h3', { className: 'rw-access-title' }, props.title),
        props.description ? React.createElement('p', { className: 'rw-access-desc' }, props.description) : null,
        rows.length > 0 ? React.createElement('div', { className: 'rw-access-rows' }, rows.map(function (row, index) {
          return React.createElement('div', { className: 'rw-access-row', key: row.key || index },
            React.createElement('span', { className: 'rw-access-k' }, row.label),
            React.createElement('span', { className: 'rw-access-v' + (row.mono ? ' mono' : ''), title: String(row.value) }, row.value));
        })) : null,
        props.extra || null,
        (requestText !== '' || actions.length > 0) ? React.createElement('div', { className: 'rw-access-actions' },
          requestText !== '' ? React.createElement('button', {
            type: 'button', className: 'rw-access-btn' + (variant === 'permission' ? ' primary' : ''), onClick: copyRequest
          }, t('remoteFiles.copyPermissionRequest')) : null,
          actions.map(function (action, index) {
            return React.createElement('button', {
              key: action.key || index,
              type: 'button',
              className: 'rw-access-btn ' + (action.variant === 'primary' ? 'primary' : ''),
              disabled: !!action.disabled,
              onClick: action.onClick
            }, action.label);
          })) : null,
        React.createElement('div', { className: 'rw-access-feedback', role: 'status' }, feedback),
        detail ? React.createElement('details', { className: 'rw-access-details' },
          React.createElement('summary', null, t('remoteFiles.details')),
          React.createElement('pre', null, String(detail))) : null
      );
    }

    function RemoteInlineError(props) {
      var detailState = React.useState(false);
      var showDetail = detailState[0];
      var setShowDetail = detailState[1];
      var detail = props.detail && props.detail !== props.message ? props.detail : '';
      return React.createElement('div', {
        className: 'rw-inline-error',
        role: 'alert',
        style: props.style
      },
        React.createElement('span', { className: 'rw-inline-icon', 'aria-hidden': true },
          React.createElement('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' },
            React.createElement('path', { d: 'M8 2.2 14 13H2z' }),
            React.createElement('path', { d: 'M8 6.2v3.4M8 11.6v.2' }))),
        React.createElement('span', { className: 'rw-inline-text', title: props.message }, props.message),
        props.note ? React.createElement('span', { className: 'rw-inline-note' }, props.note) : null,
        detail ? React.createElement('button', {
          type: 'button', className: 'rw-inline-more', onClick: function () { setShowDetail(true); }
        }, props.t('remoteFiles.details')) : null,
        props.onRetry ? React.createElement('button', {
          type: 'button', className: 'rw-retry', onClick: props.onRetry
        }, props.retryLabel || props.t('remoteFiles.retry')) : null,
        (props.extraActions || []).map(function (action, index) {
          return React.createElement('button', {
            key: 'inline-action-' + index, type: 'button', className: 'rw-retry', onClick: action.onClick
          }, action.label);
        }),
        showDetail ? React.createElement(Modal, {
          open: true,
          onClose: function () { setShowDetail(false); },
          title: props.t('remoteFiles.errorDetail'),
          closeLabel: props.t('remoteFiles.close'),
          footer: React.createElement(Button, {
            variant: 'outline', size: 'sm',
            onClick: function () { remoteCopyText(detail || props.message); setShowDetail(false); }
          }, props.t('remoteFiles.copyPath'))
        }, React.createElement('pre', { className: 'rw-error-pre' }, detail || props.message)) : null
      );
    }

    function RemoteInlineLoading(props) {
      return React.createElement('div', { className: 'rw-inline-loading', style: props.style },
        React.createElement('span', { className: 'rw-spinner', 'aria-hidden': true }),
        React.createElement('span', null, props.t('remoteFiles.loading')));
    }

    function RemoteInlineEmpty(props) {
      if (props.mode === 'tree') {
        return React.createElement('div', { className: 'rw-empty-tree', style: props.style },
          React.createElement('span', null, props.t('remoteFiles.empty')));
      }
      return React.createElement('div', { className: 'rw-empty-state' },
        React.createElement('span', { className: 'rw-empty-art', 'aria-hidden': true },
          React.createElement(IconFolderOpenGlyph, { size: 44 })),
        React.createElement('span', { className: 'rw-empty-title' }, props.t('remoteFiles.emptyTitle')));
    }

    function remoteHostFromCwd(cwd) {
      var text = String(cwd == null ? '' : cwd);
      var parts = text.split('/');
      var index = parts.lastIndexOf('remote');
      if (index >= 0 && parts[index + 1]) return parts[index + 1];
      return '';
    }

    function RemoteSkeletonTree() {
      var groups = [0, 1, 2].map(function (index) {
        return React.createElement('div', { className: 'rw-skel-group', key: index },
          React.createElement('div', { className: 'rw-skel-head' },
            React.createElement('span', { className: 'rw-skel rw-skel-ico' }),
            React.createElement('span', { className: 'rw-skel rw-skel-title' }),
            React.createElement('span', { className: 'rw-skel rw-skel-count' })),
          [0, 1].map(function (row) {
            return React.createElement('div', { className: 'rw-skel-row', key: row },
              React.createElement('span', { className: 'rw-skel rw-skel-avatar' }),
              React.createElement('div', { className: 'rw-skel-lines' },
                React.createElement('span', { className: 'rw-skel rw-skel-line', style: { width: (54 - row * 14) + '%' } }),
                React.createElement('span', { className: 'rw-skel rw-skel-line short', style: { width: (36 + row * 9) + '%' } })));
          }));
      });
      return React.createElement('div', { className: 'rw-skel-list' }, groups);
    }

    function RemotePreviewSkeleton(props) {
      var media = props.media;
      var kind = props.kind || (media === 'pdf' ? 'pdf' : media === 'image' ? 'image' : 'text');
      if (kind === 'pdf') {
        var leftLines = [92, 78, 86, 64, 88, 72];
        var rightLines = [88, 94, 70, 84, 60, 76];
        function page(side, widths) {
          return React.createElement('div', { className: 'rw-skel-book-page ' + side },
            React.createElement('span', { className: 'rw-skel rw-skel-page-title' }),
            widths.map(function (width, index) {
              return React.createElement('span', {
                className: 'rw-skel rw-skel-page-line', key: side + index, style: { width: width + '%' }
              });
            }),
            React.createElement('span', { className: 'rw-skel rw-skel-page-footer' }));
        }
        return React.createElement('div', { className: 'rw-skel-doc', 'aria-hidden': true },
          React.createElement('div', { className: 'rw-skel-book' },
            React.createElement('div', { className: 'rw-skel-book-cover' },
              page('left', leftLines),
              React.createElement('span', { className: 'rw-skel-book-spine' }),
              page('right', rightLines))));
      }
      if (kind === 'image') {
        return React.createElement('div', { className: 'rw-skel-media', 'aria-hidden': true },
          React.createElement('div', { className: 'rw-skel-media-frame' },
            React.createElement('svg', {
              className: 'rw-skel-media-glyph', viewBox: '0 0 64 48',
              fill: 'none', stroke: 'currentColor', strokeWidth: 1.6,
              strokeLinecap: 'round', strokeLinejoin: 'round'
            },
              React.createElement('rect', { x: 5, y: 6, width: 54, height: 36, rx: 5 }),
              React.createElement('circle', { cx: 20, cy: 18, r: 4 }),
              React.createElement('path', { d: 'M9 38l14-13 10 9 6-5 16 13' }))));
      }
      if (kind === 'slides') {
        var slideLines = [70, 88, 62];
        return React.createElement('div', { className: 'rw-skel-video', 'aria-hidden': true },
          React.createElement('div', { className: 'rw-skel-video-frame' },
            React.createElement('div', { className: 'rw-skel-slide-lines' },
              React.createElement('span', { className: 'rw-skel', style: { width: '52%', height: '12px' } }),
              slideLines.map(function (width, index) {
                return React.createElement('span', { className: 'rw-skel', key: index, style: { width: width + '%', height: '9px' } });
              }))),
          React.createElement('div', { className: 'rw-skel-video-timeline' },
            React.createElement('span', { className: 'rw-skel', style: { width: '58%', height: '6px' } })));
      }
      if (kind === 'sheet') {
        var sheetCells = [];
        var sheetColumn;
        for (sheetColumn = 0; sheetColumn < 4; sheetColumn += 1) {
          sheetCells.push(React.createElement('span', { className: 'rw-skel rw-skel-sheet-cell rw-skel-sheet-head', key: 'h' + sheetColumn }));
        }
        for (var sheetRow = 0; sheetRow < 6; sheetRow += 1) {
          for (sheetColumn = 0; sheetColumn < 4; sheetColumn += 1) {
            sheetCells.push(React.createElement('span', { className: 'rw-skel rw-skel-sheet-cell', key: 'c' + sheetRow + '-' + sheetColumn }));
          }
        }
        return React.createElement('div', { className: 'rw-skel-sheet-wrap', 'aria-hidden': true },
          React.createElement('div', { className: 'rw-skel-sheet-grid' }, sheetCells));
      }
      if (kind === 'document') {
        var documentLines = [92, 84, 96, 70, 88, 60, 78, 52];
        return React.createElement('div', { className: 'rw-skel-doc-wrap', 'aria-hidden': true },
          React.createElement('div', { className: 'rw-skel-doc-page' },
            React.createElement('span', { className: 'rw-skel', style: { width: '52%', height: '12px' } }),
            documentLines.map(function (width, index) {
              return React.createElement('span', { className: 'rw-skel', key: index, style: { width: width + '%', height: '8px' } });
            })));
      }
      var widths = [62, 88, 74, 46, 81, 58, 70, 38];
      return React.createElement('div', { className: 'rw-skel-preview', 'aria-hidden': true },
        widths.map(function (width, index) {
          return React.createElement('span', { className: 'rw-skel-code-row', key: index },
            React.createElement('span', { className: 'rw-skel rw-skel-line-no' }),
            React.createElement('span', { className: 'rw-skel-code-track' },
              React.createElement('span', {
                className: 'rw-skel rw-skel-code', style: { width: width + '%' }
              })));
        }));
    }
    function RemotePreviewLoading(props) {
      var media = props.media;
      var kind = props.kind || rwSkeletonKind(props.name, media);
      var title = typeof props.label === 'string' && props.label !== ''
        ? props.label
        : kind === 'pdf'
          ? props.t('remoteFiles.previewLoadingPdf')
          : kind === 'image'
            ? props.t('remoteFiles.previewLoadingImage')
            : kind === 'sheet'
            ? props.t('remoteFiles.previewLoadingSheet')
            : kind === 'document'
              ? props.t('remoteFiles.previewLoadingDocument')
              : kind === 'slides'
                ? props.t('remoteFiles.previewLoadingSlides')
                : props.t('remoteFiles.previewLoadingText');
      var size = Number(props.bytes);
      return React.createElement('div', { className: 'rw-preview-loading', 'aria-busy': 'true' },
        React.createElement(RemotePreviewSkeleton, { media: media, kind: kind }),
        React.createElement('div', {
          className: 'rw-preview-loading-caption',
          role: 'status',
          'aria-live': 'polite'
        },
          React.createElement('span', { className: 'rw-spinner', 'aria-hidden': true }),
          React.createElement('span', null, title),
          Number.isFinite(size) && size > 0
            ? React.createElement('span', { className: 'rw-preview-loading-size' }, '· ' + remoteFormatBytes(size))
            : null));
    }

    function RemoteUploadMenu(props) {
      var state = React.useState(false);
      var open = state[0];
      var setOpen = state[1];
      var t = props.t;
      var items = [{
        id: 'file',
        label: t('remoteFiles.uploadFile'),
        icon: React.createElement(IconFileGlyph, { size: 14 }),
      }];
      if (props.canUploadFolder) {
        items.push({
          id: 'folder',
          label: t('remoteFiles.uploadFolder'),
          icon: React.createElement(IconFolderCloseRegular, { size: 14 }),
        });
      }
      var anchor = React.createElement('button', {
        type: 'button',
        className: 'rw-command-action',
        title: t('remoteFiles.upload'),
        'aria-label': t('remoteFiles.upload'),
        'aria-haspopup': 'menu',
        'aria-expanded': open ? 'true' : 'false',
        onClick: function (event) { event.stopPropagation(); setOpen(!open); },
      },
        React.createElement(IconUploadOutlineRegular, { size: 14 }),
        React.createElement('span', { className: 'rw-command-label' }, t('remoteFiles.upload')),
        React.createElement(IconChevronDownOutlineRegular, { size: 10 }));
      return React.createElement(Menu, {
        open: open,
        anchor: anchor,
        align: 'start',
        portal: true,
        className: 'rw-upload-menu',
        items: items,
        onSelect: function (id) {
          setOpen(false);
          if (id === 'file') props.onUploadFiles();
          else if (id === 'folder') props.onUploadFolder();
        },
        onClose: function () { setOpen(false); },
      });
    }
    function remoteEntryIcon(path, isDir) {
      // The platform's per-type artwork (the host's own classifier: color-coded
      // code/configuration categories, sheet glyphs, generic fallback, one
      // folder drawing). Older hosts without the export keep the plain glyphs.
      if (typeof FileTypeIcon === 'function') {
        return React.createElement(FileTypeIcon, isDir ? { kind: 'folder', size: 14 } : { path: path, size: 14 });
      }
      return isDir ? React.createElement(FolderGlyph, { size: 14 }) : React.createElement(FileGlyph, { size: 14 });
    }

    // A viewer that throws (or fails to load its chunk) must not white-screen
    // the whole tab: fall back to the plain numbered text.
    class RemoteViewerBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false };
      }
      static getDerivedStateFromError() { return { failed: true }; }
      componentDidCatch(error) {
        try { console.error('[dsh-remote-workspace] remote viewer failed', error); } catch (e) {}
      }
      render() {
        return this.state.failed ? this.props.fallback : this.props.children;
      }
    }

    // Our own tab boundary: a render crash inside the remote browser (or its
    // Markdown renderer) must not take the whole right Sidebar down.
    class RemoteTabBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { failed: false, attempt: 0 };
        this.retry = this.retry.bind(this);
      }
      static getDerivedStateFromError() { return { failed: true }; }
      componentDidCatch(error) {
        try { console.error('[dsh-remote-workspace] remote files tab failed', error); } catch (e) {}
      }
      retry() {
        this.setState(function (state) { return { failed: false, attempt: state.attempt + 1 }; });
      }
      render() {
        if (this.state.failed) {
          return React.createElement('div', { className: 'rw-root' },
            React.createElement(RemoteStateView, {
              kind: 'runtime',
              t: this.props.t,
              title: this.props.t('remoteFiles.tabError'),
              description: this.props.t('remoteFiles.tabErrorDesc'),
              alert: true,
              actions: [{ label: this.props.t('remoteFiles.reload'), variant: 'primary', onClick: this.retry }]
            }));
        }
        return React.createElement(React.Fragment, { key: this.state.attempt }, this.props.children);
      }
    }

    var remoteNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
    var REMOTE_SORT_KEYS = ['name', 'size', 'mtime'];
    function normalizeRemoteSort(value) {
      var input = value && typeof value === 'object' ? value : {};
      var key = REMOTE_SORT_KEYS.indexOf(input.key) >= 0 ? input.key : 'name';
      var dir = input.dir === 'desc' ? 'desc' : 'asc';
      return { key: key, dir: dir };
    }
    function sortRemoteEntries(entries, sort) {
      var settings = normalizeRemoteSort(sort);
      var sign = settings.dir === 'desc' ? -1 : 1;
      return entries.slice().sort(function (a, b) {
        var ad = a.type === 'dir' ? 0 : 1;
        var bd = b.type === 'dir' ? 0 : 1;
        if (ad !== bd) return ad - bd;
        var byKey;
        if (settings.key === 'name') {
          byKey = remoteNameCollator.compare(String(a.name || ''), String(b.name || ''));
        } else {
          var av = a[settings.key];
          var bv = b[settings.key];
          var aMissing = typeof av !== 'number' || !Number.isFinite(av);
          var bMissing = typeof bv !== 'number' || !Number.isFinite(bv);
          if (aMissing && bMissing) byKey = 0;
          else if (aMissing) byKey = 1;
          else if (bMissing) byKey = -1;
          else byKey = av - bv;
          if (byKey !== 0) {
            if (aMissing || bMissing) return byKey;
            return byKey * sign;
          }
        }
        if (byKey !== 0) return byKey * (settings.key === 'name' ? sign : 1);
        return remoteNameCollator.compare(String(a.name || ''), String(b.name || ''));
      });
    }

    function remoteCopyText(text) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          return navigator.clipboard.writeText(text);
        }
      } catch (e) { /* fall through */ }
      try {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      } catch (e) { /* clipboard is best effort */ }
      return Promise.resolve();
    }

    function IconInfoGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        React.createElement('circle', { cx: 8, cy: 8, r: 6 }), React.createElement('path', { d: 'M8 7.2v3.6M8 5.2v.2' }));
    }
    function IconLockGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('rect', { x: 3.5, y: 7, width: 9, height: 7, rx: 1.5 }), React.createElement('path', { d: 'M5.5 7V5a2.5 2.5 0 0 1 5 0v2' }));
    }
    function IconHashGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M6.2 2.5 4.8 13.5M11.2 2.5l-1.4 11M3 6h10M2.6 10h10' }));
    }
    function IconArchiveGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('rect', { x: 2.5, y: 3, width: 11, height: 3, rx: 1 }), React.createElement('path', { d: 'M3.5 6v6.5c0 .6.5 1 1 1h7c.5 0 1-.4 1-1V6M6.5 8.5h3' }));
    }
    function IconTerminalGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('rect', { x: 2, y: 3, width: 12, height: 10, rx: 1.5 }), React.createElement('path', { d: 'm5 6 2 2-2 2M8.5 10h3' }));
    }
    function IconListGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01' }));
    }
    function IconTreeGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M3 3h4M3 8h4M3 13h4M9 3h4M9 8h4M5 3v10M9 8H7' }));
    }
    function IconAtGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': true },
        React.createElement('text', {
          x: 8, y: 11.6, textAnchor: 'middle', fontSize: 11, fontWeight: 700,
          fill: 'currentColor', stroke: 'none', fontFamily: 'inherit'
        }, '@'));
    }
    function IconFileGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M4 1.8h5l3 3v9.4H4z' }), React.createElement('path', { d: 'M9 1.8v3h3' }));
    }
    function IconCopyGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('rect', { x: 5.5, y: 5.5, width: 8, height: 8.5, rx: 1.2 }),
        React.createElement('path', { d: 'M10.5 5.5V3.7c0-.7-.5-1.2-1.2-1.2H3.7c-.7 0-1.2.5-1.2 1.2v6.6c0 .7.5 1.2 1.2 1.2h1.8' }));
    }
    function IconScissorsGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        React.createElement('circle', { cx: 4, cy: 4, r: 1.8 }), React.createElement('circle', { cx: 4, cy: 12, r: 1.8 }),
        React.createElement('path', { d: 'M5.5 5.2 13 12M5.5 10.8 13 4' }));
    }
    function IconFolderPlusGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true
      },
        React.createElement('path', { d: 'M2 4.2c0-.6.5-1.1 1.1-1.1h3l1.4 1.5h5.4c.6 0 1.1.5 1.1 1.1v6.2c0 .6-.5 1.1-1.1 1.1H3.1c-.6 0-1.1-.5-1.1-1.1z' }),
        React.createElement('path', { d: 'M8 6.8v4M6 8.8h4' }));
    }
    function IconFolderOpenGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': true
      },
        React.createElement('path', { d: 'M2 4.1c0-.6.5-1.1 1.1-1.1h2.8l1.4 1.5h4.6c.6 0 1.1.5 1.1 1.1v1.1' }),
        React.createElement('path', { d: 'M2 5.6h11.8l-1.3 5.7c-.1.5-.6.9-1.1.9H3.1c-.6 0-1.1-.5-1.1-1.1z' }));
    }
    function IconEyeGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M1.5 8s2.2-4 6.5-4 6.5 4 6.5 4-2.2 4-6.5 4S1.5 8 1.5 8z' }), React.createElement('circle', { cx: 8, cy: 8, r: 1.8 }));
    }
    function IconEyeOffGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M2 2l12 12M6.4 4.3A7.4 7.4 0 0 1 8 4c4.3 0 6.5 4 6.5 4a12 12 0 0 1-2.1 2.5M4.1 5.7C2.5 6.9 1.5 8 1.5 8s2.2 4 6.5 4c1 0 1.9-.2 2.7-.6M6.6 6.6a1.9 1.9 0 0 0 2.7 2.7' }));
    }
    function IconPasteGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return React.createElement('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round', 'aria-hidden': true },
        React.createElement('path', { d: 'M5.2 3.2H3.5c-.7 0-1.2.5-1.2 1.2v8.1c0 .7.5 1.2 1.2 1.2h7.1c.7 0 1.2-.5 1.2-1.2V9.8' }),
        React.createElement('rect', { x: 5.2, y: 1.8, width: 5.6, height: 3.2, rx: 1 }),
        React.createElement('path', { d: 'M9.2 9.2h4.6M11.5 6.9v4.6' }));
    }

    function RemoteInfoCard(props) {
      var t = props.t;
      var entry = props.entry || {};
      var path = props.remotePath || '';
      var copiedState = React.useState(false);
      var copied = copiedState[0];
      var setCopied = copiedState[1];
      function copy() {
        remoteCopyText(path).then(function () {
          setCopied(true);
          setTimeout(function () { setCopied(false); }, 1200);
        }, function () {});
      }
      var typeLabel = entry.type === 'dir'
        ? t('remoteFiles.typeDir')
        : entry.type === 'link' ? t('remoteFiles.typeLink') : t('remoteFiles.typeFile');
      var rows = [
        ['remoteFiles.infoPermissions', entry.permissions, true],
        ['remoteFiles.infoOwner', entry.owner, true],
        ['remoteFiles.infoGroup', entry.group, true],
        ['remoteFiles.infoLinks', entry.links, true],
        ['remoteFiles.infoSize', entry.size != null ? remoteLineCount(entry) + ' · ' + entry.size + ' bytes' : '', true],
        ['remoteFiles.infoModified', remoteMtimeText(entry.mtime), true],
        ['remoteFiles.infoTarget', entry.target, true]
      ].filter(function (row) { return row[1] !== undefined && row[1] !== null && String(row[1]) !== ''; });
      return React.createElement('div', { className: 'rw-info' },
        React.createElement('div', { className: 'rw-info-head' },
          React.createElement('span', { className: 'rw-info-icon' }, props.icon || null),
          React.createElement('span', { className: 'rw-info-title' },
            React.createElement('span', { className: 'rw-info-name', title: entry.name || '' }, entry.name || ''),
            React.createElement('span', { className: 'rw-info-type' }, typeLabel + ' · ' + t('remoteFiles.readonly'))
          )
        ),
        React.createElement('div', { className: 'rw-info-kv' },
          rows.map(function (row, index) {
            return React.createElement('div', { className: 'rw-info-row', key: row[0] + index },
              React.createElement('span', { className: 'rw-info-key' }, t(row[0])),
              React.createElement('span', { className: 'rw-info-value', title: String(row[1]) }, String(row[1]))
            );
          })
        ),
        React.createElement('div', { className: 'rw-info-foot' },
          React.createElement('span', { className: 'rw-info-path', title: path }, path),
          React.createElement('button', {
            type: 'button', className: 'rw-info-copy', onClick: copy
          }, copied ? t('remoteFiles.copied') : t('remoteFiles.copyPath'))
        )
      );
    }

    function remoteNumberedText(preview) {
      var text = String(preview && preview.text ? preview.text : '');
      var lineTotal = String((preview && preview.lines) || 0).length;
      return text.split('\n').map(function (line, idx) {
        return String(idx + 1).padStart(lineTotal, ' ') + '  ' + line;
      }).join('\n');
    }

    function RemoteFilesView(props) {
      var t = props && typeof props.t === 'function' ? props.t : function (key) { return key; };
      var scope = props && props.scope ? props.scope : {};
      var visible = props ? props.visible !== false : true;
      var getSsh = props && typeof props.getSsh === 'function' ? props.getSsh : function () { return null; };
      var getOfficeKit = props && typeof props.getOfficeKit === 'function'
        ? props.getOfficeKit : function () { return null; };
      var openTerminal = props && typeof props.openTerminal === 'function' ? props.openTerminal : null;
      // Right-click "Reference in chat": appends an @path file chip to this
      // Session's composer (the host owns quoting and chip semantics).
      var referenceFile = props && typeof props.referenceFile === 'function' ? props.referenceFile : null;
      var sessionId = scope.sessionId != null ? String(scope.sessionId) : '';
      var cwd = scope.cwd != null ? String(scope.cwd) : '';
      // Markdown/delegate vocabulary for primitives' MarkdownText. Stable for
      // one locale so its parsed tree is not rebuilt on every panel render.
      var mdLabels = React.useMemo(function () {
        return {
          code: {
            copyLabel: t('remoteFiles.mdCopy'),
            copiedLabel: t('remoteFiles.mdCopied'),
            toolbarLabels: {
              codeLabel: t('remoteFiles.mdCode'),
              wrapLabel: t('remoteFiles.mdWrap'),
              unwrapLabel: t('remoteFiles.mdUnwrap')
            }
          },
          footnotes: t('remoteFiles.mdFootnotes')
        };
      }, [t]);

      var infoState = React.useState(null);
      var info = infoState[0];
      var setInfo = infoState[1];
      function cap(name) { return !caps || caps[name] !== false; }
      function remoteChannel() { return caps && caps.channel === 'exec' ? 'exec' : 'sftp'; }
      function remoteChannelLabel() { return t(remoteChannel() === 'exec' ? 'remoteFiles.channelExec' : 'remoteFiles.channelSftp'); }
      var capsState = React.useState(null);
      var caps = capsState[0];
      var setCaps = capsState[1];
      var treeState = React.useState({});
      var tree = treeState[0];
      var setTree = treeState[1];
      var expandedState = React.useState({});
      var expanded = expandedState[0];
      var setExpanded = expandedState[1];
      var previewState = React.useState(null);
      var preview = previewState[0];
      var setPreview = previewState[1];
      var tickState = React.useState(0);
      var tick = tickState[0];
      var setTick = tickState[1];
      var viewerAttemptState = React.useState(0);
      var viewerAttempt = viewerAttemptState[0];
      var setViewerAttempt = viewerAttemptState[1];
      var detailedState = React.useState(function () {
        try { return window.localStorage.getItem('dsh-rw-remote-details') === '1'; } catch (e) { return false; }
      });
      var detailed = detailedState[0];
      var setDetailed = detailedState[1];
      var sortState = React.useState(function () {
        try { return normalizeRemoteSort(JSON.parse(window.localStorage.getItem('dsh-rw-remote-sort') || 'null')); } catch (e) { return { key: 'name', dir: 'asc' }; }
      });
      var sort = sortState[0];
      var setSort = sortState[1];
      function changeSort(key) {
        setSort(function (previous) {
          var next = previous.key === key
            ? { key: key, dir: previous.dir === 'asc' ? 'desc' : 'asc' }
            : { key: key, dir: key === 'name' ? 'asc' : 'desc' };
          try { window.localStorage.setItem('dsh-rw-remote-sort', JSON.stringify(next)); } catch (e) {}
          return next;
        });
      }
      var queryState = React.useState('');
      var query = queryState[0];
      var setQuery = queryState[1];
      var searchState = React.useState(null);
      var searchRes = searchState[0];
      var setSearchRes = searchState[1];
      var contentModeState = React.useState(false);
      var contentMode = contentModeState[0];
      var setContentMode = contentModeState[1];
      var contentState = React.useState(null);
      var contentRes = contentState[0];
      var setContentRes = contentState[1];
      var searchSeqRef = React.useRef(0);
      var searchNonceState = React.useState(0);
      var searchNonce = searchNonceState[0];
      var setSearchNonce = searchNonceState[1];
      var transfersState = React.useState(function () {
        try {
          var raw = window.localStorage.getItem('dsh-rw-transfer-queue-v1');
          if (!raw) return [];
          var parsed = JSON.parse(raw);
          if (!Array.isArray(parsed)) return [];
          return parsed.slice(-30).map(function (item) {
            var status = item.status;
            if (status === 'uploading' || status === 'downloading' || status === 'paused') status = 'interrupted';
            return Object.assign({}, item, {
              status: status,
              speed: 0,
              eta: 0,
              error: status === 'interrupted' ? (item.error || 'DSH 重启后任务已中断') : item.error,
              entry: undefined,
              file: undefined
            });
          });
        } catch (e) { return []; }
      });
      var transfers = transfersState[0];
      var setTransfers = transfersState[1];
      var transferPersistRef = React.useRef(null);
      var transferOpenState = React.useState(false);
      var transferOpen = transferOpenState[0];
      var setTransferOpen = transferOpenState[1];
      var transferNoticeState = React.useState('');
      var transferNotice = transferNoticeState[0];
      var setTransferNotice = transferNoticeState[1];
      var dropDepthState = React.useState(0);
      var dropDepth = dropDepthState[0];
      var setDropDepth = dropDepthState[1];
      var dropTargetState = React.useState('');
      var dropTarget = dropTargetState[0];
      var setDropTarget = dropTargetState[1];
      var transferRuntimeRef = React.useRef({});
      var transferFileInputRef = React.useRef(null);
      var resumeFileInputRef = React.useRef(null);
      var resumePendingRef = React.useRef(null);
      var contextMenuState = React.useState(null);
      var contextMenu = contextMenuState[0];
      var setContextMenu = contextMenuState[1];
      var selectedState = React.useState({});
      var selected = selectedState[0];
      var setSelected = selectedState[1];
      var lastSelectedRef = React.useRef('');
      var focusedRelState = React.useState('');
      var focusedRel = focusedRelState[0];
      var setFocusedRel = focusedRelState[1];
      var hoveredRelState = React.useState('');
      var hoveredRel = hoveredRelState[0];
      var setHoveredRel = hoveredRelState[1];
      var inlineEditState = React.useState(null);
      var inlineEdit = inlineEditState[0];
      var setInlineEdit = inlineEditState[1];
      var inlineRenameBusyRef = React.useRef(false);
      var searchInputRef = React.useRef(null);
      var clipboardState = React.useState(null);
      var clipboard = clipboardState[0];
      var setClipboard = clipboardState[1];
      var hiddenState = React.useState(function () {
        try { return window.localStorage.getItem('dsh-rw-show-hidden') === '1'; } catch (e) { return false; }
      });
      var showHidden = hiddenState[0];
      var setShowHidden = hiddenState[1];
      var viewModeState = React.useState(function () {
        try { return window.localStorage.getItem('dsh-rw-view-mode') === 'tree' ? 'tree' : 'list'; } catch (e) { return 'list'; }
      });
      var viewMode = viewModeState[0];
      var setViewMode = viewModeState[1];
      var currentDirState = React.useState('');
      var currentDir = currentDirState[0];
      var setCurrentDir = currentDirState[1];
      var historyState = React.useState(['']);
      var history = historyState[0];
      var setHistory = historyState[1];
      var historyIndexState = React.useState(0);
      var historyIndex = historyIndexState[0];
      var setHistoryIndex = historyIndexState[1];
      var pathEditingState = React.useState(false);
      var pathEditing = pathEditingState[0];
      var setPathEditing = pathEditingState[1];
      var pathDraftState = React.useState('');
      var pathDraft = pathDraftState[0];
      var setPathDraft = pathDraftState[1];
      var pathInputRef = React.useRef(null);
      var folderInputRef = React.useRef(null);
      var mediaUrlRef = React.useRef(null);
      var mediaAbortRef = React.useRef(null);
      var officeAbortRef = React.useRef(null);
      var officeCacheRef = React.useRef(new Map());
      var quickLookFocusRef = React.useRef(null);
      var quickLookOpenedAtRef = React.useRef(0);
      var previewLineRef = React.useRef(null);
      // Delivery folders are remembered per host + absolute path. A folder becomes
      // one after an actual upload succeeded into a directory we cannot list, or
      // after the user explicitly confirms the configuration.
      var deliveryState = React.useState(function () {
        try {
          var raw = window.localStorage.getItem('dsh-rw-delivery-dirs-v1');
          var parsed = raw ? JSON.parse(raw) : {};
          return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (e) { return {}; }
      });
      var deliveryDirs = deliveryState[0];
      var setDeliveryDirs = deliveryState[1];
      function deliveryKey(hostId, remotePath) { return String(hostId || '') + '\u0000' + String(remotePath || ''); }
      function isDeliveryDir(hostId, remotePath) { return !!deliveryDirs[deliveryKey(hostId, remotePath)]; }
      function markDeliveryDir(hostId, remotePath, source) {
        if (!hostId || !remotePath) return;
        setDeliveryDirs(function (previous) {
          var key = deliveryKey(hostId, remotePath);
          if (previous[key]) return previous;
          var next = Object.assign({}, previous);
          next[key] = { at: Date.now(), source: source || 'upload' };
          try { window.localStorage.setItem('dsh-rw-delivery-dirs-v1', JSON.stringify(next)); } catch (e) { /* noop */ }
          return next;
        });
      }
      // Permission evidence, per session + account + channel + path + operation.
      // rwx/owner/group are display-only; only actual operation results move a
      // slot between unconfirmed / success / denied / unsupported.
      var accessState = React.useState({});
      var access = accessState[0];
      var setAccess = accessState[1];
      function accessContext(operation, path, extra) {
        var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value) || {};
        return Object.assign({
          sessionId: sessionId,
          hostId: value.hostId || '',
          account: value.account || value.hostUser || '',
          channel: remoteChannel(),
          path: path,
          operation: operation,
        }, extra || {});
      }
      function accessFor(operation, path, extra) {
        return rfAccessStatus(access, accessContext(operation, path, extra));
      }
      function recordAccessFor(operation, path, outcome, code, extra) {
        if (!path) return;
        var context = accessContext(operation, path, extra);
        setAccess(function (previous) { return rfRecordAccess(previous, context, outcome, code); });
      }
      function noteAccessDenied(rel, descriptor) {
        if (!rel || !descriptor) return;
        var outcome = rfAccessOutcome(descriptor);
        if (outcome === 'other') return;
        recordAccessFor('read', remotePathFor(rel), outcome, descriptor.code);
      }
      function clearAccessNote(rel) {
        recordAccessFor('read', remotePathFor(rel), 'success');
      }
      function clearAccessNotesForPath(absolutePath) {
        // A permission change on a directory also affects its descendants.
        setAccess(function (previous) {
          var next = {};
          Object.keys(previous || {}).forEach(function (key) {
            var path = key.split('\u0000')[3];
            if (path === absolutePath || path.indexOf(absolutePath + '/') === 0) return;
            next[key] = previous[key];
          });
          return next;
        });
      }
      function noteListAccess(absolutePath, descriptor) {
        if (!absolutePath) return;
        if (!descriptor) {
          recordAccessFor('list', absolutePath, 'success');
          return;
        }
        var outcome = rfAccessOutcome(descriptor);
        if (outcome !== 'other') recordAccessFor('list', absolutePath, outcome, descriptor.code);
      }
      function noteWriteAccess(directoryPath, descriptor) {
        if (!directoryPath) return;
        if (!descriptor) {
          recordAccessFor('write', directoryPath, 'success');
          return;
        }
        var outcome = rfAccessOutcome(descriptor);
        if (outcome !== 'other') recordAccessFor('write', directoryPath, outcome, descriptor.code);
      }
      function directoryStateFor(absolutePath, value) {
        var host = value || (info && info.value) || (infoRef.current && infoRef.current.value) || {};
        return rfDirectoryState({
          list: accessFor('list', absolutePath).status,
          write: accessFor('write', absolutePath).status,
          deliveryConfirmed: isDeliveryDir(host.hostId, absolutePath),
        });
      }
      function accessEvidenceLabel(status) {
        if (status === 'success') return t('remoteFiles.writeEvidenceSuccess');
        if (status === 'denied') return t('remoteFiles.writeEvidenceDenied');
        if (status === 'unsupported') return t('remoteFiles.writeEvidenceUnsupported');
        return t('remoteFiles.writeEvidenceUnknown');
      }
      var deliveryFileInputRef = React.useRef(null);
      var deliveryPendingRef = React.useRef(null);
      var deliveryNameState = React.useState('');
      var deliveryName = deliveryNameState[0];
      var setDeliveryName = deliveryNameState[1];
      var fileDialogState = React.useState(null);
      var fileDialog = fileDialogState[0];
      var setFileDialog = fileDialogState[1];
      var fileDialogElapsedState = React.useState(0);
      var fileDialogElapsed = fileDialogElapsedState[0];
      var setFileDialogElapsed = fileDialogElapsedState[1];
      var inspectorState = React.useState(null);
      var inspector = inspectorState[0];
      var setInspector = inspectorState[1];
      function patchFileDialog(patch) {
        setFileDialog(function (previous) { return previous === null ? previous : Object.assign({}, previous, patch); });
      }
      function patchTransfer(id, patch) {
        setTransfers(function (previous) {
          return previous.map(function (item) {
            return item.id === id ? Object.assign({}, item, patch) : item;
          });
        });
      }
      function addTransfer(item) {
        setTransfers(function (previous) { return previous.concat([item]).slice(-30); });
        setTransferOpen(true);
      }

      React.useEffect(function () {
        if (transferPersistRef.current) clearTimeout(transferPersistRef.current);
        transferPersistRef.current = setTimeout(function () {
          try {
            var serializable = transfers.map(function (item) {
              return {
                id: item.id, direction: item.direction, name: item.name, dir: item.dir,
                total: item.total, loaded: item.loaded, status: item.status,
                error: item.error || '', errorKind: item.errorKind || '',
                errorCode: item.errorCode || '', errorStage: item.errorStage || '',
                errorDetail: item.errorDetail || '', errorRequest: item.errorRequest || '',
                stage: item.stage || '', unconfirmed: !!item.unconfirmed,
                channel: item.channel || '', account: item.account || '',
                hostId: item.hostId, targetRel: item.targetRel || '', rel: item.rel || '',
                remotePath: item.remotePath || '', startedAt: item.startedAt,
                pauseable: !!item.pauseable, exclusive: !!item.exclusive, delivery: !!item.delivery,
                warnings: Array.isArray(item.warnings) ? item.warnings : []
              };
            });
            window.localStorage.setItem('dsh-rw-transfer-queue-v1', JSON.stringify(serializable.slice(-30)));
          } catch (e) { /* noop */ }
        }, 400);
        return function () { if (transferPersistRef.current) clearTimeout(transferPersistRef.current); };
      }, [transfers]);

      function transferRuntime(id) {
        return transferRuntimeRef.current[id];
      }
      function transferFailureKind(status, code, message) {
        var text = (String(code || '') + ' ' + String(message || '')).toLowerCase();
        if (/permission-denied|ssh_fx_permission_denied/.test(text) || /eacces|eperm|permission denied|not permitted|access denied/.test(text)) return 'permission';
        if (/notallowederror|securityerror|local write|本地文件写入/.test(text)) return 'local-write';
        if (/erofs|read-only file system|read-only filesystem/.test(text)) return 'read-only';
        if (/exclusive-unsupported|channel-unsupported/.test(text)) return 'unsupported';
        if (status === 409 || /target-exists|already exists|file exists|eexist/.test(text)) return 'exists';
        if (status === 401) return 'auth';
        if (status === 403) return 'auth';
        if (status === 404 || /ssh_fx_no_such_file|no such file/.test(text)) return 'notfound';
        if (status === 408 || status === 504 || /timed?\s*out|timeout|etimedout/.test(text)) return 'timeout';
        if (/enospc|no space|disk full|quota exceeded/.test(text)) return 'disk';
        if (/too large|exceeds? .*limit|payload too large/.test(text)) return 'limit';
        if (/unconfirmed|ambiguous|result unknown|未确认/.test(text)) return 'unconfirmed';
        if (/failed to fetch|networkerror|network error|econnreset|econnrefused|enotfound|socket hang up|offline|ssh.*closed|connection.*lost|not connected/.test(text)) return 'offline';
        if (/ssh_fx_failure/.test(text)) return 'server';
        if (status >= 500) return 'server';
        return 'unknown';
      }
      function transferFailureCopy(kind, t, direction) {
        if (kind === 'permission' && direction === 'download') {
          return {
            title: t('remoteFiles.transferErrPermissionTitle'),
            hint: t('remoteFiles.transferErrPermissionDownloadHint'),
          };
        }
        var pairs = {
          auth: ['AuthTitle', 'AuthHint'],
          notfound: ['NotFoundTitle', 'NotFoundHint'],
          timeout: ['TimeoutTitle', 'TimeoutHint'],
          disk: ['DiskTitle', 'DiskHint'],
          permission: ['PermissionTitle', 'PermissionHint'],
          exists: ['ExistsTitle', 'ExistsHint'],
          unsupported: ['UnsupportedTitle', 'UnsupportedHint'],
          'local-write': ['LocalWriteTitle', 'LocalWriteHint'],
          'read-only': ['ReadOnlyTitle', 'ReadOnlyHint'],
          unconfirmed: ['OfflineTitle', 'OfflineHint'],
          limit: ['LimitTitle', 'LimitHint'],
          offline: ['OfflineTitle', 'OfflineHint'],
          server: ['ServerTitle', 'ServerHint'],
          unknown: ['UnknownTitle', 'UnknownHint']
        };
        var pair = pairs[kind] || pairs.unknown;
        return { title: t('remoteFiles.transferErr' + pair[0]), hint: t('remoteFiles.transferErr' + pair[1]) };
      }
      function transferStageLabel(stage) {
        var key = String(stage || '');
        if (key === 'done') return t('remoteFiles.transferStageDone');
        if (key === 'write' || key === 'upload' || key === 'upload-write' || key === 'create-target') return t('remoteFiles.transferStageWrite');
        if (key === 'publish' || key === 'rename' || key === 'replace-target') return t('remoteFiles.transferStagePublish');
        if (key === 'attribute' || key === 'chmod' || key === 'utimes') return t('remoteFiles.transferStageAttribute');
        if (key === 'read' || key === 'download' || key === 'read-source') return t('remoteFiles.transferStageReadSource');
        return key ? t('remoteFiles.transferStageOther') : '';
      }
      function transferWarningSummary(warnings) { return attributeWarningSummary(warnings); }
      async function readTransferFailure(response, fallback) {
        var status = response.status;
        var code = 'http-' + status;
        var message = fallback;
        var structured = null;
        try {
          var text = await response.text();
          try {
            var value = JSON.parse(text);
            structured = value && typeof value === 'object' ? value : null;
            if (value && value.error) {
              message = value.error.message || message;
              code = value.error.code || code;
            } else if (text) {
              message = text.slice(0, 240);
            }
          } catch (e) {
            if (text) message = text.slice(0, 240);
          }
        } catch (e) { /* keep fallback */ }
        var error = new Error(message);
        error.status = status;
        error.code = code;
        // Carry the server's failing phase/paths/retry policy into the descriptor
        // instead of re-guessing them from the message alone.
        if (structured) {
          if (structured.stage) error.stage = structured.stage;
          if (structured.operation) error.operation = structured.operation;
          if (structured.detail) error.detail = structured.detail;
          if (structured.retry) error.retry = structured.retry;
          if (structured.path) error.path = structured.path;
          if (structured.uploaded != null) error.uploaded = structured.uploaded;
        }
        return error;
      }
      function uploadUrl(item, offset, suffix) {
        return remoteTransferRoute('upload' + (suffix || '')) + '?hostId=' + encodeURIComponent(item.hostId || '')
          + '&dir=' + encodeURIComponent(item.dir)
          + '&name=' + encodeURIComponent(item.name)
          + '&uploadId=' + encodeURIComponent(item.id)
          + '&offset=' + encodeURIComponent(String(offset));
      }
      // Ask the server how much of a paused/interrupted upload actually landed.
      // Besides the temp size, the route checks whether the body was already
      // published (a dropped connection can lose the response). When it was, the
      // transfer is marked done instead of being written twice.
      async function verifyUploadResult(item) {
        var fallback = Number(item.resumeOffset || item.loaded) || 0;
        try {
          var url = remoteTransferRoute('upload-status') + '?hostId=' + encodeURIComponent(item.hostId || '')
            + '&dir=' + encodeURIComponent(item.dir) + '&uploadId=' + encodeURIComponent(item.id)
            + '&name=' + encodeURIComponent(item.name || '')
            + '&total=' + encodeURIComponent(item.total == null ? '' : String(item.total))
            + '&since=' + encodeURIComponent(String(item.startedAt || 0))
            + '&mtime=' + encodeURIComponent(String((item.file && item.file.lastModified) || ''))
            + (item.exclusive ? '&exclusive=1' : '');
          var response = await fetch(url);
          if (!response.ok) return { uploaded: fallback, final: false };
          var value = await response.json();
          if (value && value.final) {
            patchTransfer(item.id, {
              status: 'done', stage: 'done', loaded: item.total || Number(value.uploaded) || fallback,
              path: value.path, name: value.name || item.name, speed: 0, eta: 0,
              error: '', errorKind: '', unconfirmed: false,
            });
            noteWriteAccess(item.dir, null);
            if (item.delivery) markDeliveryDir(item.hostId, item.dir, 'upload');
            delete transferRuntimeRef.current[item.id];
            return { uploaded: Number(value.uploaded) || 0, final: true, path: value.path };
          }
          return { uploaded: Number(value && value.uploaded) || 0, final: false };
        } catch (e) {
          return { uploaded: fallback, final: false };
        }
      }
      async function cancelUploadTemp(item) {
        try {
          await fetch(remoteTransferRoute('upload-cancel') + '?hostId=' + encodeURIComponent(item.hostId || '')
            + '&dir=' + encodeURIComponent(item.dir) + '&uploadId=' + encodeURIComponent(item.id), { method: 'POST' });
        } catch (e) { /* best effort */ }
      }
      async function uploadOne(file, dir, targetRel, options) {
        var host = infoRef.current && infoRef.current.value;
        if (!host) throw new Error('remote workspace unavailable');
        var opts = options || {};
        var item = {
          id: remoteTransferId(), direction: 'upload', name: opts.name || file.name, dir: dir, total: file.size,
          loaded: 0, status: 'uploading', startedAt: Date.now(), file: file, targetRel: targetRel,
          channel: remoteChannel(), account: host.account || host.hostUser || '',
          error: '', errorKind: '', resumeOffset: 0, pauseable: true, hostId: host.hostId,
          // Exclusive delivery: skip the target listing, publish under exactly
          // this name and let the server refuse a duplicate atomically.
          exclusive: !!opts.exclusive, delivery: !!opts.delivery, warnings: []
        };
        addTransfer(item);
        return runUploadItem(item, 0);
      }
      async function runUploadItem(item, startOffset) {
        var runtime = transferRuntime(item.id);
        if (!runtime) {
          runtime = { paused: false, canceled: false, controller: null, offset: startOffset };
          transferRuntimeRef.current[item.id] = runtime;
        }
        runtime.paused = false;
        runtime.canceled = false;
        var offset = startOffset;
        patchTransfer(item.id, {
          status: 'uploading', loaded: offset, resumeOffset: offset,
          error: '', errorKind: '', speed: 0, eta: 0
        });
        var started = Date.now();
        for (var attempt = 0; attempt < 2; attempt += 1) {
          if (runtime.canceled) return 'canceled';
          if (runtime.paused) return 'paused';
          var controller = new AbortController();
          runtime.controller = controller;
          var loaded = offset;
          var lastUpdate = 0;
          var counter = new TransformStream({
            transform: async function (chunk, control) {
              loaded += chunk.byteLength;
              runtime.offset = loaded;
              var now = Date.now();
              if (now - lastUpdate >= 150 || loaded >= item.total) {
                lastUpdate = now;
                var elapsed = Math.max(0.2, (now - started) / 1000);
                var speed = (loaded - startOffset) / elapsed;
                patchTransfer(item.id, { loaded: loaded, speed: speed, eta: speed > 0 ? (item.total - loaded) / speed : 0 });
              }
              control.enqueue(chunk);
            }
          });
          var body = item.file.slice(offset).stream().pipeThrough(counter);
          try {
            var response = await fetch(remoteTransferRoute('upload') + '?hostId=' + encodeURIComponent(item.hostId)
              + '&dir=' + encodeURIComponent(item.dir)
              + '&name=' + encodeURIComponent(item.name)
              + '&uploadId=' + encodeURIComponent(item.id)
              + '&offset=' + encodeURIComponent(String(offset))
              + '&keep=1'
              + '&mtime=' + encodeURIComponent(String((item.file && item.file.lastModified) || ''))
              + (item.exclusive ? '&exclusive=1' : ''), {
              method: 'POST', body: body, duplex: 'half', signal: controller.signal,
              headers: { 'content-type': 'application/octet-stream' }
            });
            if (response.status === 409 && attempt === 0) {
              var conflict = await readTransferFailure(response, 'upload failed');
              // A resume offset mismatch carries the real size; a duplicate
              // delivery target is a business conflict and must not loop.
              if (conflict.code === 'offset-mismatch' && conflict.uploaded != null) {
                // Before restarting from zero, confirm whether a dropped earlier
                // attempt already published the body.
                var verified = await verifyUploadResult(item);
                if (verified.final) return 'done';
                offset = Number(verified.uploaded != null ? verified.uploaded : conflict.uploaded) || 0;
                runtime.offset = offset;
                patchTransfer(item.id, { loaded: offset, resumeOffset: offset });
                continue;
              }
              throw conflict;
            }
            if (!response.ok) throw await readTransferFailure(response, 'upload failed');
            if (runtime.controller !== controller) return runtime.canceled ? 'canceled' : 'paused';
            var value = await response.json();
            var warnings = Array.isArray(value.warnings) ? value.warnings : [];
            patchTransfer(item.id, {
              status: 'done', stage: 'done', loaded: item.total, path: value.path, name: value.name || item.name,
              speed: 0, eta: 0, warnings: warnings,
              attributeWarning: warnings.length > 0 ? warnings[0] : null,
            });
            noteWriteAccess(item.dir, null);
            if (item.delivery) markDeliveryDir(item.hostId, item.dir, 'upload');
            refreshRemoteDir(item.targetRel, true);
            delete transferRuntimeRef.current[item.id];
            return 'done';
          } catch (err) {
            if (runtime.controller !== controller) return runtime.canceled ? 'canceled' : 'paused';
            if (runtime.canceled) { delete transferRuntimeRef.current[item.id]; return 'canceled'; }
            if (runtime.paused) return 'paused';
            var descriptor = rfStructuredError(err, {
              sessionId: sessionId, hostId: item.hostId, account: (infoRef.current && infoRef.current.value ? infoRef.current.value.account : ''),
              operation: 'upload', channel: item.channel || remoteChannel(), stage: (err && err.stage) || 'upload',
              path: joinRemotePath(item.dir, item.name), source: item.file ? item.name : '', target: joinRemotePath(item.dir, item.name),
              httpStatus: err && err.status,
            }, t);
            var kind = transferFailureKind(err && err.status, err && err.code, messageOf(err));
            noteWriteAccess(item.dir, descriptor);
            patchTransfer(item.id, {
              status: 'failed', error: messageOf(err), errorKind: (descriptor.kind === 'permission' || descriptor.kind === 'local-write' || descriptor.kind === 'read-only') ? descriptor.kind : kind,
              errorCode: descriptor.code, errorStage: descriptor.stage, errorDetail: descriptor.detail,
              errorRequest: descriptor.permissionRequest || '', speed: 0, eta: 0,
              unconfirmed: descriptor.kind === 'connection' || descriptor.kind === 'timeout',
            });
            delete transferRuntimeRef.current[item.id];
            return 'failed';
          }
        }
        patchTransfer(item.id, { status: 'failed', error: 'upload failed', errorKind: 'unknown', speed: 0, eta: 0 });
        delete transferRuntimeRef.current[item.id];
        return 'failed';
      }
      function startUploads(fileList, targetRel, options) {
        var current = infoRef.current && infoRef.current.value;
        var files = Array.prototype.slice.call(fileList || []).filter(function (file) { return file && file.size >= 0; });
        if (!current || files.length === 0) return;
        var opts = options || {};
        var destRel = remoteTargetRel(targetRel);
        var dir = joinRemotePath(current.remotePath, destRel);
        (async function () {
          for (var i = 0; i < files.length; i += 1) {
            var perFile = Object.assign({}, opts);
            // An explicit name only applies to a single file; a batch uses each
            // local name and is still refused per target by the server.
            if (files.length !== 1) delete perFile.name;
            var result = await uploadOne(files[i], dir, destRel, perFile);
            if (result === 'paused') break;
          }
        })();
      }
      async function pauseTransfer(item) {
        var runtime = transferRuntime(item.id);
        if (!runtime || !runtime.controller) return;
        runtime.paused = true;
        runtime.controller.abort();
        patchTransfer(item.id, { status: 'paused', speed: 0, eta: 0 });
        if (item.direction === 'upload') {
          setTimeout(function () {
            if (!runtime.paused) return;
            verifyUploadResult(item).then(function (result) {
              if (!runtime.paused || result.final) return;
              var value = Number(result.uploaded) || 0;
              runtime.offset = value;
              patchTransfer(item.id, { loaded: value, resumeOffset: value });
            }, function () {});
          }, 250);
        }
      }
      async function resumeInterruptedDownload(item) {
        var handle = await loadDownloadHandle(item.id);
        if (!handle || typeof handle.createWritable !== 'function') {
          patchTransfer(item.id, { status: 'failed', error: '无法恢复下载：本地文件句柄已丢失，请重新下载。', errorKind: 'unknown' });
          return;
        }
        try {
          if (typeof handle.queryPermission === 'function') {
            var permission = await handle.queryPermission({ mode: 'readwrite' });
            if (permission !== 'granted' && typeof handle.requestPermission === 'function') {
              permission = await handle.requestPermission({ mode: 'readwrite' });
            }
            if (permission !== 'granted') throw new Error('本地文件写入权限未授权');
          }
          var writable = await handle.createWritable();
          var runtime = { paused: false, canceled: false, controller: null, writer: writable, handle: handle, offset: item.loaded || 0 };
          transferRuntimeRef.current[item.id] = runtime;
          await runDownloadItem(item, writable, item.loaded || 0);
        } catch (err) {
          patchTransfer(item.id, { status: 'failed', error: messageOf(err), errorKind: transferFailureKind(err && err.status, err && err.code, messageOf(err)) });
        }
      }
      async function resumeInterruptedUpload(item, file) {
        if (file) {
          item.file = file;
          if (!item.total) item.total = file.size;
        }
        var runtime = transferRuntime(item.id);
        if (!runtime) {
          var result = await verifyUploadResult(item);
          if (result.final) return;
          var offset = Number(result.uploaded) || 0;
          runtime = { paused: false, canceled: false, controller: null, offset: offset };
          transferRuntimeRef.current[item.id] = runtime;
        }
        await runUploadItem(item, runtime.offset || 0);
      }
      async function resumeTransfer(item) {
        if (item.status === 'interrupted') {
          if (item.direction === 'download') { await resumeInterruptedDownload(item); return; }
          resumePendingRef.current = item;
          if (resumeFileInputRef.current) resumeFileInputRef.current.click();
          return;
        }
        var runtime = transferRuntime(item.id);
        if (item.direction === 'upload') {
          var result = await verifyUploadResult(item);
          if (result.final) return;
          var offset = Number(result.uploaded) || 0;
          if (!runtime) runtime = { paused: false, canceled: false, controller: null, offset: offset };
          runtime.paused = false;
          runtime.offset = offset;
          transferRuntimeRef.current[item.id] = runtime;
          await runUploadItem(item, offset);
          return;
        }
        if (!runtime || !runtime.writer) return;
        runtime.paused = false;
        patchTransfer(item.id, { status: 'downloading', error: '', errorKind: '', speed: 0, eta: 0 });
        await runDownloadItem(item, runtime.writer, runtime.offset);
      }
      async function retryTransfer(item) {
        if (item.direction === 'upload') {
          // A dropped connection may have published the body already: check the
          // server result before re-sending (never write it twice).
          var result = await verifyUploadResult(item);
          if (result.final) return;
          await runUploadItem(item, Number(result.uploaded) || 0);
        } else {
          var runtime = transferRuntime(item.id);
          if (!runtime || !runtime.writer) { downloadEntry(item.entry, item.rel); return; }
          runtime.paused = false;
          patchTransfer(item.id, { status: 'downloading', error: '', errorKind: '', speed: 0, eta: 0 });
          await runDownloadItem(item, runtime.writer, runtime.offset);
        }
      }
      async function cancelTransfer(item) {
        var runtime = transferRuntime(item.id);
        if (runtime) {
          runtime.canceled = true;
          runtime.paused = false;
          if (runtime.controller) runtime.controller.abort();
          if (runtime.writer) { try { await runtime.writer.abort(); } catch (e) { /* noop */ } }
          delete transferRuntimeRef.current[item.id];
        }
        if (item.direction === 'download') await deleteDownloadHandle(item.id);
        if (item.direction === 'upload') await cancelUploadTemp(item);
        patchTransfer(item.id, { status: 'canceled', speed: 0, eta: 0 });
      }
      async function removeTransfer(item) {
        if (item.status !== 'done' && item.status !== 'canceled' && item.status !== 'failed' && item.status !== 'interrupted') return;
        if (item.direction === 'download') await deleteDownloadHandle(item.id);
        if (item.direction === 'upload' && (item.status === 'failed' || item.status === 'interrupted')) await cancelUploadTemp(item);
        var runtime = transferRuntime(item.id);
        if (runtime && runtime.writer) { try { await runtime.writer.abort(); } catch (e) { /* noop */ } }
        delete transferRuntimeRef.current[item.id];
        setTransfers(function (previous) { return previous.filter(function (entry) { return entry.id !== item.id; }); });
      }
      function copyTransferFailures() {
        var failed = transfers.filter(function (item) { return item.status === 'failed'; });
        if (failed.length === 0) return;
        var lines = failed.map(function (item) {
          return (item.direction === 'upload' ? '↑ ' : '↓ ') + item.name
            + '\n  ' + [transferStageLabel(item.errorStage), item.errorCode, item.errorKind].filter(Boolean).join(' · ')
            + (item.errorDetail || item.error ? '\n  ' + (item.errorDetail || item.error) : '')
            + (Array.isArray(item.warnings) && item.warnings.length > 0 ? '\n  ' + t('remoteFiles.attributeWarning') + ': ' + attributeWarningSummary(item.warnings) : '');
        });
        remoteCopyText(lines.join('\n')).then(function () {
          setTransferNotice(t('remoteFiles.transferFailedListCopied'));
          setTimeout(function () { setTransferNotice(''); }, 2500);
        }, function () { /* clipboard best effort */ });
      }
      async function retryFailedTransfers() {
        // Batch retry keeps the successful/finished entries untouched and only
        // re-sends the failed ones.
        var failed = transfers.filter(function (item) { return item.status === 'failed'; });
        for (var i = 0; i < failed.length; i += 1) {
          await retryTransfer(failed[i]);
        }
      }
      async function clearFinishedTransfers() {
        var finished = transfers.filter(function (item) { return item.status === 'done' || item.status === 'canceled' || item.status === 'failed'; });
        for (var i = 0; i < finished.length; i += 1) {
          if (finished[i].direction === 'upload' && finished[i].status === 'failed') await cancelUploadTemp(finished[i]);
          var runtime = transferRuntime(finished[i].id);
          if (runtime && runtime.writer) { try { await runtime.writer.abort(); } catch (e) { /* noop */ } }
          if (finished[i].direction === 'download') await deleteDownloadHandle(finished[i].id);
          delete transferRuntimeRef.current[finished[i].id];
        }
        setTransfers(function (previous) {
          return previous.filter(function (item) { return item.status !== 'done' && item.status !== 'canceled' && item.status !== 'failed'; });
        });
      }
      async function downloadEntry(entry, rel) {
        var current = infoRef.current && infoRef.current.value;
        if (!current || !entry) return;
        var id = remoteTransferId();
        var remotePath = joinRemotePath(current.remotePath, rel);
        var item = {
          id: id, direction: 'download', name: entry.name, dir: current.remotePath,
          total: entry.size, loaded: 0, status: 'downloading', startedAt: Date.now(),
          entry: entry, rel: rel, remotePath: remotePath, channel: remoteChannel(), account: current.account || current.hostUser || '', error: '', errorKind: '', pauseable: false, hostId: current.hostId
        };
        addTransfer(item);
        try {
          var url = remoteTransferRoute('download') + '?hostId=' + encodeURIComponent(current.hostId) + '&remotePath=' + encodeURIComponent(remotePath);
          if (typeof window.showSaveFilePicker === 'function') {
            var handle;
            try {
              handle = await window.showSaveFilePicker({ suggestedName: entry.name });
            } catch (pickerError) {
              patchTransfer(id, { status: pickerError && pickerError.name === 'AbortError' ? 'canceled' : 'failed', error: messageOf(pickerError), errorKind: 'unknown' });
              return;
            }
            var writable = await handle.createWritable();
            await saveDownloadHandle(id, handle);
            var runtime = { paused: false, canceled: false, controller: null, writer: writable, handle: handle, offset: 0 };
            transferRuntimeRef.current[id] = runtime;
            patchTransfer(id, { pauseable: true });
            return await runDownloadItem(item, writable, 0);
          }
          var anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = entry.name;
          anchor.style.display = 'none';
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          patchTransfer(id, { status: 'done', stage: 'done', loaded: entry.size || 0, note: t('remoteFiles.downloadStarted'), pauseable: false });
          return 'started';
        } catch (err) {
          if (err && err.name === 'AbortError') { patchTransfer(id, { status: 'canceled' }); return 'canceled'; }
          var descriptor = rfStructuredError(err, {
            sessionId: sessionId, hostId: current.hostId, account: current.account || current.hostUser,
            operation: 'download', channel: item.channel || remoteChannel(), stage: (err && err.stage) || 'read',
            path: remotePath, target: remotePath, httpStatus: err && err.status,
          }, t);
          var downloadOutcome = rfAccessOutcome(descriptor);
          // A denied actual read is shared with preview; a streaming-channel
          // limitation is recorded separately and never masquerades as a denial.
          if (downloadOutcome === 'denied') recordAccessFor('read', remotePath, 'denied', descriptor.code);
          else if (downloadOutcome === 'unsupported') recordAccessFor('download', remotePath, 'unsupported', descriptor.code);
          patchTransfer(id, {
            status: 'failed', error: messageOf(err), errorKind: transferFailureKind(err && err.status, err && err.code, messageOf(err)),
            errorCode: descriptor.code, errorStage: descriptor.stage, errorDetail: descriptor.detail,
            errorRequest: descriptor.permissionRequest || '',
          });
          return 'failed';
        }
      }
      async function runDownloadItem(item, writable, startOffset) {
        var runtime = transferRuntime(item.id);
        if (!runtime) {
          runtime = { paused: false, canceled: false, controller: null, writer: writable, handle: null, offset: startOffset };
          transferRuntimeRef.current[item.id] = runtime;
        }
        runtime.paused = false;
        runtime.canceled = false;
        runtime.writer = writable;
        var offset = startOffset;
        runtime.offset = offset;
        var started = Date.now();
        var controller = new AbortController();
        runtime.controller = controller;
        patchTransfer(item.id, { status: 'downloading', loaded: offset, error: '', errorKind: '', speed: 0, eta: 0 });
        try {
          try { await writable.write({ type: 'seek', position: offset }); } catch (e) { /* writer may already be at offset */ }
          var url = remoteTransferRoute('download') + '?hostId=' + encodeURIComponent(item.hostId) + '&remotePath=' + encodeURIComponent(joinRemotePath(item.dir, item.rel));
          var response = await fetch(url, { signal: controller.signal, headers: offset > 0 ? { range: 'bytes=' + offset + '-' } : {} });
          if (!response.ok) throw await readTransferFailure(response, 'download failed');
          if (offset > 0 && response.status !== 206) throw new Error('server did not resume the range');
          var reader = response.body.getReader();
          var lastUpdate = 0;
          while (true) {
            var chunk = await reader.read();
            if (chunk.done) break;
            await writable.write(chunk.value);
            offset += chunk.value.byteLength;
            runtime.offset = offset;
            var now = Date.now();
            if (now - lastUpdate >= 150) {
              lastUpdate = now;
              var elapsed = Math.max(0.2, (now - started) / 1000);
              var speed = (offset - startOffset) / elapsed;
              patchTransfer(item.id, { loaded: offset, total: item.total || offset, speed: speed, eta: speed > 0 && item.total ? (item.total - offset) / speed : 0 });
            }
          }
          if (runtime.controller !== controller) return;
          await writable.close();
          await deleteDownloadHandle(item.id);
          recordAccessFor('read', joinRemotePath(item.dir, item.rel), 'success');
          patchTransfer(item.id, { status: 'done', stage: 'done', loaded: offset, total: item.total || offset, pauseable: false, speed: 0, eta: 0 });
          delete transferRuntimeRef.current[item.id];
          return 'done';
        } catch (err) {
          if (runtime.controller !== controller) return runtime.canceled ? 'canceled' : 'paused';
          if (runtime.canceled) { delete transferRuntimeRef.current[item.id]; return 'canceled'; }
          if (runtime.paused) return 'paused';
          var targetPath = joinRemotePath(item.dir, item.rel || item.name || '');
          var descriptor = rfStructuredError(err, {
            sessionId: sessionId, hostId: item.hostId, account: (infoRef.current && infoRef.current.value ? infoRef.current.value.account : ''),
            operation: 'download', channel: item.channel || remoteChannel(), stage: (err && err.stage) || 'read',
            path: targetPath, target: targetPath, httpStatus: err && err.status,
          }, t);
          var kind = transferFailureKind(err && err.status, err && err.code, messageOf(err));
          var downloadOutcome = rfAccessOutcome(descriptor);
          if (downloadOutcome === 'denied') recordAccessFor('read', targetPath, 'denied', descriptor.code);
          else if (downloadOutcome === 'unsupported') recordAccessFor('download', targetPath, 'unsupported', descriptor.code);
          patchTransfer(item.id, {
            status: 'failed', error: messageOf(err), errorKind: (descriptor.kind === 'permission' || descriptor.kind === 'local-write' || descriptor.kind === 'read-only') ? descriptor.kind : kind,
            errorCode: descriptor.code, errorStage: descriptor.stage, errorDetail: descriptor.detail,
            errorRequest: descriptor.permissionRequest || '', speed: 0, eta: 0,
          });
          return 'failed';
        }
      }
      function hasTransferFiles(event) {
        var types = event && event.dataTransfer ? event.dataTransfer.types : null;
        return !!types && Array.prototype.indexOf.call(types, 'Files') >= 0;
      }
      function quickLookMove(delta) {
        if (!preview || !preview.rel) return;
        var parent = remoteParentRel(preview.rel);
        var node = tree[parent];
        if (!node || !Array.isArray(node.entries)) return;
        var files = node.entries.filter(function (entry) { return entry.type !== 'dir'; });
        var name = preview.rel.indexOf('/') >= 0 ? preview.rel.slice(preview.rel.lastIndexOf('/') + 1) : preview.rel;
        var index = files.findIndex(function (entry) { return entry.name === name; });
        if (index < 0) return;
        var next = files[index + delta];
        if (!next) return;
        openFile(parent ? parent + '/' + next.name : next.name, next.name, true);
      }

      // Shared error pane for both the inline preview and the Space Quick Look.
      // Without this, Quick Look kept showing the old one-line raw error and hid
      // the account/path/reason, permission request and technical details.
      function previewFailureNode(preview, options) {
        if (!preview || !preview.structured) return null;
        var opts = options || {};
        var structured = preview.structured;
        var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value) || {};
        var previewHost = value.hostName || value.hostId || remoteHostFromCwd(cwd);
        var previewAccount = value.account || value.hostUser || '';
        var structuredKind = rfPreviewFailureKind(structured);
        if (structuredKind === 'preview-unsupported') return renderUnsupportedPage(preview, opts);
        var previewTitle = structuredKind === 'preview-unsupported'
          ? t('remoteFiles.previewUnsupportedTitle')
          : structuredKind === 'preview-too-large'
            ? t('remoteFiles.previewTooLargeTitle')
            : structuredKind === 'preview-not-file'
              ? t('remoteFiles.previewNotFileTitle')
              : structuredKind === 'permission'
          ? t('remoteFiles.permissionTitle')
          : structuredKind === 'sftp-failure'
            ? t('remoteFiles.sftpFailureTitle')
            : structuredKind === 'local-write'
              ? t('remoteFiles.transferLocalWriteTitle')
              : structuredKind === 'read-only'
                ? t('remoteFiles.readOnlyFsTitle')
                : structuredKind === 'unsupported'
                  ? t('remoteFiles.channelUnsupportedTitle')
                  : structuredKind === 'not-found'
                    ? t('remoteFiles.fileNotFoundTitle')
                    : structuredKind === 'connection' || structuredKind === 'timeout'
                      ? t('remoteFiles.connectionLostTitle')
                      : t('remoteFiles.readErrorTitle', { name: preview.name });
        var previewDesc = structuredKind === 'preview-unsupported'
          ? t('remoteFiles.previewUnsupportedDesc')
          : structuredKind === 'preview-too-large'
            ? t('remoteFiles.previewTooLargeDesc')
            : structuredKind === 'preview-not-file'
              ? t('remoteFiles.previewNotFileDesc')
              : structuredKind === 'permission'
          ? t('remoteFiles.permissionDesc', { account: previewAccount || structured.account || t('remoteFiles.accountLabel'), operation: rfPermissionOperation(t, structured.operation) })
          : structuredKind === 'sftp-failure'
            ? t('remoteFiles.sftpFailureDesc')
            : structuredKind === 'local-write'
              ? t('remoteFiles.transferLocalWriteHint')
              : structuredKind === 'read-only'
                ? t('remoteFiles.readOnlyFsDesc')
                : structuredKind === 'unsupported'
                  ? t('remoteFiles.channelUnsupportedDesc')
                  : structuredKind === 'not-found'
                    ? t('remoteFiles.fileNotFoundDesc')
                    : structuredKind === 'connection' || structuredKind === 'timeout'
                      ? t('remoteFiles.connectionLostDesc')
                      : t('remoteFiles.readErrorDesc');
        var previewRows = [];
        previewRows.push({
          key: 'account', label: t('remoteFiles.accountLabel'),
          value: previewAccount || structured.account || '—', mono: true
        });
        previewRows.push({ key: 'path', label: t('remoteFiles.pathLabel'), value: preview.remotePath || structured.path || '', mono: true });
        previewRows.push({ key: 'channel', label: t('remoteFiles.channel'), value: remoteChannelLabel(), mono: true });
        previewRows.push({
          key: 'reason', label: t('remoteFiles.reasonLabel'),
          value: structured.code + (structured.status !== null && structured.status !== undefined ? ' (' + structured.status + ')' : ''),
          mono: true
        });
        if (structured.details) {
          var detailBits = [structured.details.permissions];
          if (structured.details.owner || structured.details.group) {
            detailBits.push((structured.details.owner || '') + (structured.details.group ? ':' + structured.details.group : ''));
          }
          var detailText = detailBits.filter(Boolean).join(' · ');
          if (detailText) previewRows.push({ key: 'details', label: t('remoteFiles.infoPermissions'), value: detailText, mono: true });
        }
        var actions = [{
          label: t('remoteFiles.retryBypassCache'),
          variant: structuredKind === 'permission' ? undefined : 'primary',
          onClick: function () { openFile(preview.rel, preview.name, preview.quickLook, preview.line, true); }
        }];
        if (!opts.quickLook) actions.push({ label: t('remoteFiles.backToDir'), onClick: function () { setPreview(null); } });
        return React.createElement(RemoteAccessView, {
          t: t,
          variant: (structuredKind === 'local-write' || structuredKind === 'read-only') ? 'local' : 'permission',
          compact: !opts.quickLook,
          alert: true,
          title: previewTitle,
          description: previewDesc,
          rows: previewRows,
          requestText: structuredKind === 'permission' ? (structured.permissionRequest || '') : '',
          detail: rfDetailCodeLine(structured)
            + (structured.detail ? '\n' + structured.detail : '')
            + (structured.details && structured.details.permissions ? '\n' + structured.details.permissions + ' ' + (structured.details.owner || '') + (structured.details.group ? ':' + structured.details.group : '') : ''),
          actions: actions
        });
      }

      function renderQuickLook() {
        if (!preview || !preview.quickLook) return null;
        var content = preview.status === 'loading'
          ? React.createElement(RemotePreviewLoading, { media: preview.media, t: t, bytes: preview.bytes, name: preview.name })
          : preview.status === 'unsupported'
            ? renderUnsupportedPage(preview, { quickLook: true })
            : preview.status === 'error'
            ? (preview.officeFailure
              ? renderOfficeFailure(preview)
              : (previewFailureNode(preview, { quickLook: true })
                || React.createElement('div', { className: 'rw-quicklook-error' }, preview.error || preview.detail || t('remoteFiles.error'))))
            : renderPreviewBody(preview);
        return React.createElement(Modal, {
          open: true,
          onClose: function () { setPreview(null); },
          title: preview.name,
          closeLabel: t('remoteFiles.close'),
          className: 'rw-quicklook'
        }, React.createElement('div', { ref: quickLookFocusRef, tabIndex: -1, className: 'rw-quicklook-shell' },
          React.createElement('div', { className: 'rw-quicklook-nav' },
            React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.previous'), 'aria-label': t('remoteFiles.previous'), onClick: function () { quickLookMove(-1); } }, '←'),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.next'), 'aria-label': t('remoteFiles.next'), onClick: function () { quickLookMove(1); } }, '→'),
            React.createElement('span', { className: 'rw-quicklook-hint' }, t('remoteFiles.quickLookHint'))),
          React.createElement('div', { className: 'rw-quicklook-body' }, content)));
      }

      function renderInspector() {
        if (!inspector || !inspector.target) return null;
        var target = inspector.target;
        var entry = target.entry || {};
        var path = target.path || remotePathFor(target.rel);
        var typeText = entry.type === 'dir' ? t('remoteFiles.folder') : t('remoteFiles.file');
        var rows = [
          [t('remoteFiles.detailsType'), typeText],
          [t('remoteFiles.detailsSize'), entry.type === 'dir' ? '—' : (entry.size != null ? remoteFormatBytes(entry.size) : '—')],
          [t('remoteFiles.detailsPermissions'), entry.permissions || (entry.mode != null ? remotePermissionsFromMode(entry.mode) : '—')],
          [t('remoteFiles.detailsOwner'), remoteOwnerText(entry) || '—'],
          [t('remoteFiles.detailsModified'), remoteAbsoluteTime(entry.mtime) || '—'],
          [t('remoteFiles.detailsPath'), path]
        ];
        return React.createElement('div', { className: 'rw-inspector', role: 'dialog', 'aria-label': t('remoteFiles.detailsTitle') },
          React.createElement('div', { className: 'rw-inspector-head' },
            React.createElement('span', { className: 'rw-inspector-title' }, entry.name || target.rel),
            React.createElement('span', { className: 'rw-inspector-sub' }, typeText),
            React.createElement('span', { className: 'rw-inspector-spacer' }),
            React.createElement('button', {
              type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.menuPermissions'), 'aria-label': t('remoteFiles.menuPermissions'),
              onClick: function () { openRemoteDialog('permissions', target); }
            }, React.createElement(IconEditOutlineRegular, { size: 13 })),
            React.createElement('button', {
              type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.close'), 'aria-label': t('remoteFiles.close'),
              onClick: function () { setInspector(null); }
            }, React.createElement(IconCloseOutlineRegular, { size: 13 }))),
          React.createElement('div', { className: 'rw-inspector-body' },
            rows.map(function (row, index) {
              return React.createElement('div', { className: 'rw-inspector-row', key: index },
                React.createElement('span', { className: 'rw-inspector-k' }, row[0]),
                React.createElement('span', { className: 'rw-inspector-v', title: String(row[1]) }, row[1]));
            }),
            React.createElement('button', {
              type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.menuCopyPath'), 'aria-label': t('remoteFiles.menuCopyPath'),
              onClick: function () { remoteCopyText(path); }
            }, React.createElement(IconCopyGlyph, { size: 13 }))));
      }

      function renderTransferPanel(standalone) {
        if (transfers.length === 0) {
          return standalone ? React.createElement('div', { className: 'rw-transfers standalone' },
            React.createElement('div', { className: 'rw-transfers-empty' }, t('remoteFiles.transfersEmpty'))) : null;
        }
        var activeItems = transfers.filter(function (item) { return item.status === 'uploading' || item.status === 'downloading'; });
        var activeCount = activeItems.length;
        var doneCount = transfers.filter(function (item) { return item.status === 'done'; }).length;
        var failedCount = transfers.filter(function (item) { return item.status === 'failed'; }).length;
        var finishedCount = transfers.filter(function (item) { return item.status === 'done' || item.status === 'canceled' || item.status === 'failed'; }).length;
        var totalLoaded = activeItems.reduce(function (sum, item) { return sum + (Number(item.loaded) || 0); }, 0);
        var totalBytes = activeItems.reduce(function (sum, item) { return sum + (Number(item.total) || 0); }, 0);
        var aggregatePercent = totalBytes > 0 ? Math.min(100, Math.round(totalLoaded / totalBytes * 100)) : 0;
        var aggregateSpeed = activeItems.reduce(function (sum, item) { return sum + (Number(item.speed) || 0); }, 0);
        var panelOpen = standalone === true ? true : transferOpen;
        return React.createElement('div', { className: 'rw-transfers' + (panelOpen ? ' open' : '') + (standalone === true ? ' standalone' : '') },
          React.createElement('button', {
            type: 'button',
            className: 'rw-transfer-toggle' + (panelOpen ? ' open' : ''),
            'aria-expanded': panelOpen,
            onClick: function () { if (standalone !== true) setTransferOpen(!transferOpen); }
          },
            React.createElement(IconChevronDownOutlineRegular, { size: 12, style: { transform: panelOpen ? 'rotate(180deg)' : 'none', transition: 'transform .12s ease' } }),
            React.createElement(IconDownloadOutlineRegular, { size: 13 }),
            t('remoteFiles.transfers'),
            activeCount > 0 ? React.createElement('span', { className: 'rw-transfer-count' }, activeCount) : null,
            activeCount > 0 ? React.createElement('span', { className: 'rw-transfer-summary' },
              (totalBytes > 0 ? aggregatePercent + '%' : '') +
              (aggregateSpeed > 0 ? (totalBytes > 0 ? ' · ' : '') + remoteTransferRate(aggregateSpeed) : '')) : null,
            activeCount === 0 && (doneCount + failedCount) > 0 ? React.createElement('span', { className: 'rw-transfer-summary' },
              doneCount > 0 && failedCount > 0
                ? t('remoteFiles.batchPartial', { done: doneCount, failed: failedCount })
                : t('remoteFiles.batchSummary', { done: doneCount, failed: failedCount })) : null,
            React.createElement('span', { className: 'rw-transfer-spacer' })),
          panelOpen ? React.createElement('div', { className: 'rw-transfer-panel' },
            React.createElement('div', { className: 'rw-transfer-panel-head' },
              React.createElement('span', null, (function () {
                var done = transfers.filter(function (item) { return item.status === 'done'; }).length;
                var failed = transfers.filter(function (item) { return item.status === 'failed'; }).length;
                if (done > 0 && failed > 0) return t('remoteFiles.batchPartial', { done: done, failed: failed });
                return failed > 0 ? t('remoteFiles.batchSummary', { done: done, failed: failed }) : t('remoteFiles.transfers');
              })()),
              React.createElement('span', { className: 'rw-transfer-muted' }, (function () {
                var value = info && info.value ? info.value : null;
                if (!value) return '';
                return [value.hostName || value.hostId, value.account || value.hostUser || '', remoteChannelLabel(), t('remoteFiles.connected')].filter(Boolean).join(' · ');
              })()),
              React.createElement('span', { className: 'rw-transfer-spacer' }),
              transfers.some(function (item) { return item.status === 'failed'; }) ? React.createElement('button', {
                type: 'button', className: 'rw-transfer-clear', onClick: retryFailedTransfers
              }, t('remoteFiles.batchRetryFailed')) : null,
              transfers.some(function (item) { return item.status === 'failed'; }) ? React.createElement('button', {
                type: 'button', className: 'rw-transfer-clear', onClick: copyTransferFailures
              }, t('remoteFiles.transferFailedList')) : null,
              finishedCount > 0 ? React.createElement('button', {
                type: 'button', className: 'rw-transfer-clear', onClick: clearFinishedTransfers
              }, t('remoteFiles.transferClear')) : null,
              transferNotice ? React.createElement('span', { className: 'rw-transfer-muted' }, transferNotice) : null),
            transfers.slice().reverse().map(function (item) {
              var percent = item.total > 0 ? Math.min(100, Math.round(item.loaded / item.total * 100)) : 0;
              var itemWarnings = Array.isArray(item.warnings) ? item.warnings : [];
              var doneBase = item.direction === 'upload' ? t('remoteFiles.transferUploaded') : t('remoteFiles.transferDownloaded');
              var stateText = item.status === 'done'
                ? (itemWarnings.length > 0 ? doneBase + ' · ' + attributeWarningSummary(itemWarnings) : doneBase)
                : item.status === 'failed'
                  ? (item.unconfirmed ? t('remoteFiles.resultUnconfirmed') : t('remoteFiles.transferFailed'))
                  : item.status === 'canceled' ? t('remoteFiles.transferCanceled')
                    : item.status === 'paused' ? t('remoteFiles.transferPaused')
                      : item.status === 'interrupted' ? t('remoteFiles.transferInterrupted')
                        : item.direction === 'upload' ? t('remoteFiles.uploading') : t('remoteFiles.downloading');
              var failure = item.status === 'failed'
                ? (item.unconfirmed
                  ? { title: t('remoteFiles.resultUnconfirmed'), hint: t('remoteFiles.resultUnconfirmedHint') }
                  : transferFailureCopy(item.errorKind, t, item.direction))
                : null;
              var actions = [];
              if (item.status === 'uploading' || item.status === 'downloading') {
                if (item.pauseable) actions.push(['pause', t('remoteFiles.transferPause'), function () { pauseTransfer(item); }]);
                actions.push(['cancel', t('remoteFiles.transferCancel'), function () { cancelTransfer(item); }]);
              } else if (item.status === 'paused') {
                actions.push(['resume', t('remoteFiles.transferResume'), function () { resumeTransfer(item); }]);
                actions.push(['cancel', t('remoteFiles.transferCancel'), function () { cancelTransfer(item); }]);
              } else if (item.status === 'interrupted') {
                actions.push(['resume', item.direction === 'download' ? t('remoteFiles.transferResume') : t('remoteFiles.transferReselect'), function () { resumeTransfer(item); }]);
                actions.push(['remove', t('remoteFiles.transferRemove'), function () { removeTransfer(item); }]);
              } else if (item.status === 'failed') {
                actions.push(['retry', item.unconfirmed ? t('remoteFiles.verifyAndRetry') : t('remoteFiles.transferRetry'), function () { retryTransfer(item); }]);
                actions.push(['remove', t('remoteFiles.transferRemove'), function () { removeTransfer(item); }]);
              } else {
                actions.push(['remove', t('remoteFiles.transferRemove'), function () { removeTransfer(item); }]);
              }
              return React.createElement('div', { className: 'rw-transfer-row', key: item.id },
                React.createElement('div', { className: 'rw-transfer-head' },
                  React.createElement('span', { className: 'rw-transfer-dir' }, item.direction === 'upload' ? '↑' : '↓'),
                  React.createElement('span', { className: 'rw-transfer-name', title: item.name }, item.name),
                  React.createElement('span', { className: 'rw-transfer-state' }, stateText)),
                React.createElement('div', { className: 'rw-transfer-bar' },
                  React.createElement('span', { className: 'rw-transfer-fill' + (item.status === 'failed' ? ' failed' : item.status === 'paused' ? ' paused' : ''), style: { width: percent + '%' } })),
                React.createElement('div', { className: 'rw-transfer-meta' },
                  React.createElement('span', null, remoteFormatBytes(item.loaded) + (item.total ? ' / ' + remoteFormatBytes(item.total) : '') + (percent ? ' · ' + percent + '%' : '')),
                  React.createElement('span', null, [transferStageLabel(item.errorStage || item.stage), item.errorCode].filter(Boolean).join(' · ')),
                  item.speed ? React.createElement('span', null, remoteTransferRate(item.speed) + (item.eta ? ' · ' + remoteTransferEta(item.eta) : '')) : null),
                failure ? React.createElement('div', { className: 'rw-transfer-error' },
                  React.createElement('span', { className: 'rw-transfer-error-title' }, failure.title),
                  React.createElement('span', { className: 'rw-transfer-error-hint' }, failure.hint),
                  React.createElement('details', { className: 'rw-transfer-details' },
                    React.createElement('summary', null, t('remoteFiles.details')),
                    React.createElement('pre', null,
                      [t('remoteFiles.fileAccessLabel'), item.channel === 'exec' ? t('remoteFiles.channelExec') : t('remoteFiles.channelSftp')].join(': ')
                      + (item.account ? ' · ' + t('remoteFiles.accountLabel') + ': ' + item.account : '')
                      + '\n' + [transferStageLabel(item.errorStage), item.errorCode].filter(Boolean).join(' · ')
                      + (item.errorDetail ? '\n' + item.errorDetail : '')
                      + (!item.errorDetail && item.error ? '\n' + item.error : '')),
                    item.errorRequest ? React.createElement('button', {
                      type: 'button', className: 'rw-transfer-action',
                      onClick: function () { remoteCopyText(item.errorRequest); }
                    }, t('remoteFiles.copyPermissionRequest')) : null)) : null,
                itemWarnings.length > 0 ? React.createElement('div', { className: 'rw-transfer-warning' },
                  t('remoteFiles.attributeWarning') + ': ' + attributeWarningSummary(itemWarnings)) : null,
                actions.length > 0 ? React.createElement('div', { className: 'rw-transfer-actions' },
                  actions.map(function (action) {
                    return React.createElement('button', {
                      type: 'button', className: 'rw-transfer-action', key: action[0], onClick: action[2]
                    }, action[1]);
                  })) : null);
            })) : null);
      }
      function selectOnly(entry, rel) {
        var next = {};
        next[rel] = { rel: rel, entry: entry, path: remotePathFor(rel) };
        setSelected(next);
        setFocusedRel(rel);
        lastSelectedRef.current = rel;
      }
      function selectedList() {
        return Object.keys(selected).map(function (rel) { return selected[rel]; }).filter(Boolean);
      }
      function toggleSelection(entry, rel) {
        setSelected(function (previous) {
          var next = Object.assign({}, previous);
          if (next[rel]) delete next[rel];
          else next[rel] = { rel: rel, entry: entry, path: remotePathFor(rel) };
          return next;
        });
        lastSelectedRef.current = rel;
        setFocusedRel(rel);
      }
      function selectRange(entries, rel) {
        var list = sortRemoteEntries(entries.filter(function (entry) { return showHidden || String(entry.name || '').charAt(0) !== '.'; }), sort);
        var index = list.findIndex(function (entry) { return (rel.indexOf('/') >= 0 ? rel.slice(rel.lastIndexOf('/') + 1) : rel) === entry.name; });
        var last = lastSelectedRef.current;
        var lastIndex = list.findIndex(function (entry) { return entry.name === last || (last && last.endsWith('/' + entry.name)); });
        if (index < 0 || lastIndex < 0) { toggleSelection(list[index] || { name: rel }, rel); return; }
        var start = Math.min(index, lastIndex);
        var end = Math.max(index, lastIndex);
        var next = {};
        for (var i = start; i <= end; i += 1) {
          var child = last && last.indexOf('/') >= 0 ? last.slice(0, last.lastIndexOf('/') + 1) : '';
          var stable = child + list[i].name;
          var entry = list[i];
          next[stable] = { rel: stable, entry: entry, path: remotePathFor(stable) };
        }
        setSelected(next);
        lastSelectedRef.current = rel;
        setFocusedRel(rel);
      }
      function clearSelection() { setSelected({}); lastSelectedRef.current = ''; }
      function selectedForMenu(target) {
        var list = selectedList();
        if (list.length > 1 && selected[target.rel]) return list;
        return [{ rel: target.rel, entry: target.entry, path: target.path }];
      }
      function selectedPaths(target) { return selectedForMenu(target).map(function (item) { return remotePathFor(item.rel); }); }
      function clipboardFor(target, move) {
        setClipboard({ hostId: (infoRef.current && infoRef.current.value ? infoRef.current.value.hostId : ''), paths: selectedPaths(target), move: !!move });
      }
      function clipboardForSelection(move) {
        var list = selectedList();
        if (list.length === 0) return;
        setClipboard({
          hostId: (infoRef.current && infoRef.current.value ? infoRef.current.value.hostId : ''),
          paths: list.map(function (item) { return item.path || remotePathFor(item.rel); }),
          move: !!move
        });
      }
      function remotePathFor(rel) {
        var current = infoRef.current && infoRef.current.value;
        return current ? joinRemotePath(current.remotePath, rel) : rel;
      }
      function refreshRemoteRel(rel, force) {
        loadDir(genRef.current, remoteParentRel(rel), undefined, force ? { force: true } : undefined);
      }
      function remoteTargetRel(targetRel) {
        return targetRel
          ? normalizeRel(targetRel)
          : (viewMode === 'tree' ? '' : normalizeRel(currentDir));
      }
      function refreshRemoteDir(rel, force) {
        var target = normalizeRel(rel);
        var options = force ? { force: true } : undefined;
        loadDir(genRef.current, target, undefined, options);
        var parent = remoteParentRel(target);
        if (parent !== target) loadDir(genRef.current, parent, undefined, options);
      }
      function openRemoteContextMenu(event, entry, rel) {
        if (!event) return;
        event.preventDefault();
        event.stopPropagation();
        if (!entry) {
          setContextMenu({ x: event.clientX, y: event.clientY, entry: null, rel: '', isDir: false, path: '', blank: true });
          return;
        }
        if (!selected[rel]) {
          setSelected((function () { var next = {}; next[rel] = { rel: rel, entry: entry, path: remotePathFor(rel) }; return next; })());
        }
        setContextMenu({
          x: event.clientX, y: event.clientY, entry: entry, rel: rel,
          isDir: entry.type === 'dir', path: remotePathFor(rel), blank: false
        });
      }
      function remoteContextItems(target) {
        var entryIcon = function (Icon, size) { return React.createElement(Icon, { size: size || 14 }); };
        var sc = function () { return { keys: Array.prototype.slice.call(arguments), aria: Array.prototype.join.call(arguments, '+') }; };
        var make = function (id, label, icon, shortcut, danger) {
          var item = { id: id, label: label, icon: icon };
          if (shortcut) item.shortcut = shortcut;
          if (danger) item.danger = true;
          return item;
        };
        if (target.blank) {
          var blank = [
            make('new-folder', t('remoteFiles.menuNewFolder'), entryIcon(IconFolderPlusGlyph)),
            make('new-file', t('remoteFiles.menuNewFile'), entryIcon(IconFileGlyph))
          ];
          if (clipboard) blank.push(make('paste', t('remoteFiles.menuPaste'), entryIcon(IconPasteGlyph), sc('⌘', 'V')));
          blank.push(make('refresh', t('remoteFiles.refresh'), entryIcon(IconRefreshOutlineRegular)));
          return blank;
        }
        var selection = selectedForMenu(target);
        if (selection.length > 1) {
          return [
            make('batch-download', t('remoteFiles.menuDownload'), entryIcon(IconDownloadOutlineRegular)),
            make('batch-rename', t('remoteFiles.menuBatchRename'), entryIcon(IconEditOutlineRegular)),
            make('batch-copy', t('remoteFiles.menuCopy'), entryIcon(IconCopyGlyph), sc('⌘', 'C')),
            make('batch-cut', t('remoteFiles.menuCut'), entryIcon(IconScissorsGlyph), sc('⌘', 'X')),
            { type: 'separator', id: 'batch-sep' },
            make('batch-delete', t('remoteFiles.menuDelete'), entryIcon(IconTrashOutlineRegular), sc('⌫'), true)
          ];
        }
        var items = [make('open', t('remoteFiles.menuOpen'), entryIcon(IconFileGlyph), sc('↵'))];
        items.push(make('download',
          target.isDir ? t('remoteFiles.menuDownloadFolder') : t('remoteFiles.menuDownload'),
          entryIcon(IconDownloadOutlineRegular)));
        items.push(make('copy-path', t('remoteFiles.menuCopyPath'), entryIcon(IconCopyGlyph)));
        // A symlink can point outside the workspace, so only real file/dir rows
        // are referenceable (the @ candidates never return links either).
        var referenceTarget = !!(target.entry && (target.entry.type === 'file' || target.entry.type === 'dir'));
        if (referenceFile && referenceTarget) {
          var referenceItem = make('reference', t('remoteFiles.referenceInChat'), entryIcon(IconAtGlyph));
          if (rwFileMention(target.rel, target.isDir) === null) {
            // The @ grammar has no spelling for quotes/control chars. Keep the
            // row visible but disabled and state the reason instead of hiding it
            // or accepting a click that cannot insert anything.
            referenceItem.label = t('remoteFiles.referenceInChat') + ' · ' + t('remoteFiles.referenceUnrepresentable');
            referenceItem.disabled = true;
          }
          items.push(referenceItem);
        }
        items.push({ type: 'separator', id: 'sep-1' });
        items.push(make('details', t('remoteFiles.menuDetails'), entryIcon(IconInfoGlyph), sc('⌘', 'I')));
        items.push(make('rename', t('remoteFiles.menuRename'), entryIcon(IconEditOutlineRegular), sc('F2')));
        items.push(make('permissions', t('remoteFiles.menuPermissions'), entryIcon(IconLockGlyph)));
        items.push(make('duplicate', t('remoteFiles.menuDuplicate'), entryIcon(IconCopyGlyph)));
        items.push(make('copy', t('remoteFiles.menuCopy'), entryIcon(IconCopyGlyph), sc('⌘', 'C')));
        items.push(make('cut', t('remoteFiles.menuCut'), entryIcon(IconScissorsGlyph), sc('⌘', 'X')));
        items.push({ type: 'separator', id: 'sep-2' });
        if (target.isDir) {
          items.push(make('new-folder', t('remoteFiles.menuNewFolder'), entryIcon(IconFolderPlusGlyph)));
          items.push(make('new-file', t('remoteFiles.menuNewFile'), entryIcon(IconFileGlyph)));
          items.push(make('terminal', t('remoteFiles.menuTerminal'), entryIcon(IconTerminalGlyph)));
        }
        var archiveFormat = !target.isDir ? remoteDetectArchive(target.entry.name) : null;
        var canArchive = cap('tar') || cap('zip');
        if (canArchive) items.push(make('compress', t('remoteFiles.menuCompress'), entryIcon(IconArchiveGlyph)));
        if (archiveFormat && (archiveFormat === 'zip' ? cap('unzip') : cap('tar'))) {
          items.push(make('extract', t('remoteFiles.menuExtract'), entryIcon(IconArchiveGlyph)));
          items.push(make('browse-archive', t('remoteFiles.menuBrowseArchive'), entryIcon(IconArchiveGlyph)));
        }
        if (!target.isDir && cap('checksum')) items.push(make('checksum', t('remoteFiles.menuChecksum'), entryIcon(IconHashGlyph)));
        items.push({ type: 'separator', id: 'sep-delete' });
        items.push(make('delete', t('remoteFiles.menuDelete'), entryIcon(IconTrashOutlineRegular), sc('⌫'), true));
        return items;
      }
      function handleRemoteContextAction(id, target) {
        if (!target) return;
        if (id === 'new-folder' || id === 'new-file') {
          openCreateDialog(id, target.isDir ? target.rel : (viewMode === 'tree' ? '' : normalizeRel(currentDir)));
          return;
        }
        if (id === 'paste') { pasteClipboard(''); return; }
        if (id === 'refresh') { setPreview(null); loadDir(genRef.current, viewMode === 'tree' ? '' : currentDir); return; }
        if (id === 'batch-download') { downloadSelected(); return; }
        if (id === 'batch-rename') { openBatchRename(target); return; }
        if (id === 'batch-copy' || id === 'batch-cut') { clipboardFor(target, id === 'batch-cut'); return; }
        if (id === 'batch-delete') { openDeleteDialog(selectedForMenu(target)); return; }
        if (id === 'open') {
          if (target.isDir) { if (viewMode === 'tree') toggleDir(target.rel); else navigateTo(target.rel); }
          else openFile(target.rel, target.entry.name);
          return;
        }
        if (id === 'download') {
          if (target.isDir) downloadFolder(target.entry, target.rel);
          else downloadEntry(target.entry, target.rel);
          return;
        }
        if (id === 'copy-path') { remoteCopyText(target.path); return; }
        if (id === 'reference') {
          if (referenceFile && target.entry && (target.entry.type === 'file' || target.entry.type === 'dir')) {
            referenceFile(target.rel, target.isDir);
          }
          return;
        }
        if (id === 'details') { openRemoteDialog('details', target); return; }
        if (id === 'rename') { startInlineRename(target); return; }
        if (id === 'permissions') { openRemoteDialog('permissions', target); return; }
        if (id === 'duplicate') { duplicateRemote(target); return; }
        if (id === 'copy') { clipboardFor(target, false); return; }
        if (id === 'cut') { clipboardFor(target, true); return; }
        if (id === 'terminal') { openTerminalHere(target); return; }
        if (id === 'compress') { openRemoteDialog('compress', target); return; }
        if (id === 'extract') { openRemoteDialog('extract', target); return; }
        if (id === 'browse-archive') { openArchiveDialog(target); return; }
        if (id === 'checksum') { openRemoteDialog('checksum', target); return; }
        if (id === 'delete') { openDeleteDialog(selectedForMenu(target)); return; }
      }
      async function ensureRemoteDirs(hostId, root, segments) {
        var ssh = getSsh();
        var current = root;
        for (var i = 0; i < segments.length; i += 1) {
          try {
            var result = unwrapRemoteResponse(await ssh.mkdirRemotePath(hostId, current, segments[i]));
            if (result && result.path) current = result.path;
            else current = joinRemotePath(current, segments[i]);
          } catch (err) {
            var text = messageOf(err);
            if (!/already exists/i.test(text)) throw err;
            current = joinRemotePath(current, segments[i]);
          }
        }
        return current;
      }
      function hasInternalDrag(event) {
        var types = event && event.dataTransfer ? event.dataTransfer.types : null;
        return !!types && Array.prototype.indexOf.call(types, 'application/x-dsh-remote-path') >= 0;
      }
      function copyStageLabel(stage) {
        var mapped = rfCopyItemStage({ stage: stage });
        if (mapped === 'read') return t('remoteFiles.copyStageRead');
        if (mapped === 'create') return t('remoteFiles.copyStageCreate');
        if (mapped === 'replace') return t('remoteFiles.copyStageReplace');
        if (mapped === 'list') return t('remoteFiles.copyStageList');
        return '';
      }
      function noteCopyWriteEvidence(dest, result) {
        if (!dest || !result || !Array.isArray(result.items)) return;
        if (result.items.some(function (item) { return item.ok; })) {
          noteWriteAccess(dest, null);
          return;
        }
        var denied = result.items.find(function (item) {
          return !item.ok
            && (item.stage === 'create-target' || item.stage === 'replace-target')
            && (item.code === 'SSH_FX_PERMISSION_DENIED' || item.code === 'EROFS' || item.code === 'SSH_FX_OP_UNSUPPORTED');
        });
        if (denied) noteWriteAccess(dest, { kind: denied.code === 'SSH_FX_OP_UNSUPPORTED' ? 'unsupported' : denied.code === 'EROFS' ? 'read-only' : 'permission', code: denied.code });
      }
      function remoteRelFromAbsolute(absolutePath) {
        var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value);
        var root = value ? String(value.remotePath || '').replace(/\/+$/, '') : '';
        var abs = String(absolutePath || '').replace(/\/+$/, '');
        if (root === '') return abs.replace(/^\/+/, '');
        if (abs === root) return '';
        if (abs.indexOf(root + '/') === 0) return abs.slice(root.length + 1);
        return '';
      }
      function attributeWarningSummary(warnings) {
        var codes = (Array.isArray(warnings) ? warnings : []).map(function (warning) { return String(warning && warning.code || ''); });
        var mtime = codes.indexOf('mtime-not-preserved') !== -1;
        var perm = codes.indexOf('permission-not-preserved') !== -1;
        if (mtime && perm) return t('remoteFiles.attrsNotPreserved');
        if (mtime) return t('remoteFiles.mtimeNotPreserved');
        if (perm) return t('remoteFiles.permNotPreserved');
        return t('remoteFiles.attrsNotPreserved');
      }
      function copySideLabel(side) {
        if (side === 'source') return t('remoteFiles.copySideSource');
        if (side === 'target') return t('remoteFiles.copySideTarget');
        return '';
      }
      function copyFailureLabel(item) {
        var mapped = rfCopyItemStage(item);
        if (item.ok) return t('remoteFiles.transferDone');
        if (mapped === 'read' || item.side === 'source') {
          return t('remoteFiles.copyStageRead') + (item.side === 'source' && mapped !== 'read' ? ' · ' + copySideLabel(item.side) : '');
        }
        if (mapped === 'replace') return t('remoteFiles.copyStageReplace') + (item.side ? ' · ' + copySideLabel(item.side) : '');
        return t('remoteFiles.copyStageCreate') + (item.side ? ' · ' + copySideLabel(item.side) : '');
      }
      function copyHasTargetFailure(items) {
        return (Array.isArray(items) ? items : []).some(function (item) {
          return item && !item.ok && item.side !== 'source'
            && (rfCopyItemStage(item) === 'create' || rfCopyItemStage(item) === 'replace');
        });
      }
      function showCopyReport(result, meta) {
        if (!result || !Array.isArray(result.items)) return false;
        var summary = rfSummarizeCopy(result.items);
        // A single successful item needs no report; failures and batches do, so a
        // partial batch keeps its per-item result and can retry only failures.
        if (summary.failed === 0 && summary.warnings === 0 && result.items.length <= 1) return false;
        var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value) || {};
        setFileDialog({
          type: 'copy-result', items: result.items, hostId: meta.hostId, dest: meta.dest,
          destDraft: meta.dest, destEditing: false,
          channel: remoteChannel(), account: value.account || value.hostUser || '',
          move: !!meta.move, summary: summary, busy: false, error: '', feedback: ''
        });
        return true;
      }
      async function retryCopyReport(destOverride) {
        var dialog = fileDialog;
        var ssh = getSsh();
        if (!dialog || dialog.type !== 'copy-result' || dialog.busy || !ssh) return;
        var retryDest = String(destOverride || dialog.dest || '').trim();
        if (destOverride !== undefined && (retryDest === '' || retryDest.charAt(0) !== '/')) {
          patchFileDialog({ error: t('remoteFiles.targetInvalid') });
          return;
        }
        var candidates = rfRetryableCopyItems(dialog.items);
        if (candidates.length === 0) {
          patchFileDialog({ error: t('remoteFiles.copyNothingRetry') });
          return;
        }
        patchFileDialog({
          busy: true, error: '', feedback: '', errorTitle: '', errorHint: '',
          errorDetail: '', errorCode: '', errorStage: '', errorOperation: '',
          errorChannel: '', errorPath: '', errorRequest: '',
        });
        var toSend = [];
        var verified = [];
        try {
          for (var i = 0; i < candidates.length; i += 1) {
            var item = candidates[i];
            // A write/move interrupted by a dropped connection is unconfirmed.
            // Verify the target first; never send it blindly.
            if (item.verifyFirst && item.target) {
              var stat = unwrapRemoteResponse(await ssh.statRemote(dialog.hostId, item.target));
              if (stat) {
                verified.push(Object.assign({}, item, {
                  ok: true, stage: 'done', code: '', message: '', verified: true,
                  warnings: item.warnings || []
                }));
                continue;
              }
              toSend.push(item);
              continue;
            }
            toSend.push(item);
          }
          var merged = dialog.items;
          if (toSend.length > 0) {
            var response = await ssh.copyRemotePaths(
              dialog.hostId,
              toSend.map(function (item) { return item.source; }),
              retryDest,
              dialog.move
            );
            var result = unwrapRemoteResponse(response);
            if (!result) throw gatewayError(response, t('remoteFiles.actionFailed'));
            noteCopyWriteEvidence(retryDest, result);
            merged = rfMergeCopyItems(rfMergeCopyItems(dialog.items, result.items || []), verified);
          } else {
            merged = rfMergeCopyItems(dialog.items, verified);
          }
          clearSelection();
          refreshRemoteDir(remoteRelFromAbsolute(retryDest), true);
          patchFileDialog({
            items: merged, summary: rfSummarizeCopy(merged), busy: false, error: '',
            dest: retryDest, destDraft: retryDest, destEditing: false,
            feedback: verified.length > 0 ? t('remoteFiles.copyVerified') : ''
          });
        } catch (err) {
          var fields = operationErrorFields(err, {
            hostId: dialog.hostId, account: dialog.account,
            operation: dialog.move ? 'move' : 'copy',
            stage: (err && err.stage) || 'create-target', path: dialog.dest,
          });
          patchFileDialog(Object.assign({ busy: false, feedback: '' }, fields.patch));
        }
      }
      async function moveRemoteTo(sourceRel, targetRel, copy) {
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh) return;
        var source = selected[sourceRel] ? selectedList() : [{ rel: sourceRel, entry: null, path: remotePathFor(sourceRel) }];
        var dest = remotePathFor(targetRel);
        if (sourceRel === targetRel || targetRel.indexOf(sourceRel + '/') === 0) return;
        try {
          var result = requireRemoteValue(await ssh.copyRemotePaths(current.hostId, source.map(function (item) { return item.path || remotePathFor(item.rel); }), dest, !copy), t('remoteFiles.actionFailed'), 'create-target');
          clearSelection();
          loadDir(genRef.current, remoteParentRel(sourceRel));
          refreshRemoteDir(targetRel, true);
          noteCopyWriteEvidence(dest, result);
          showCopyReport(result, { hostId: current.hostId, dest: dest, move: !copy });
        } catch (err) {
          openOperationError(err, { hostId: current.hostId, operation: copy ? 'copy' : 'move', stage: 'create-target', path: dest });
        }
      }
      function readAllDirectoryEntries(reader) {
        return new Promise(function (resolve, reject) {
          var all = [];
          function next() {
            reader.readEntries(function (entries) {
              if (!entries || entries.length === 0) { resolve(all); return; }
              all = all.concat(Array.prototype.slice.call(entries));
              next();
            }, reject);
          }
          next();
        });
      }
      async function collectDropEntry(entry, prefix, files, dirs) {
        if (!entry) return;
        if (entry.isFile) {
          var file = await new Promise(function (resolve, reject) { entry.file(resolve, reject); });
          files.push({ file: file, path: prefix.concat([file.name]) });
          return;
        }
        if (entry.isDirectory) {
          var dirPath = prefix.concat([entry.name]);
          dirs.push(dirPath);
          var reader = entry.createReader();
          var children = await readAllDirectoryEntries(reader);
          for (var i = 0; i < children.length; i += 1) {
            await collectDropEntry(children[i], dirPath, files, dirs);
          }
        }
      }
      async function startDroppedUpload(dataTransfer, targetRel) {
        var items = dataTransfer && dataTransfer.items ? Array.prototype.slice.call(dataTransfer.items) : [];
        var hasEntryDirectory = false;
        var entries = [];
        for (var i = 0; i < items.length; i += 1) {
          if (typeof items[i].webkitGetAsEntry !== 'function') continue;
          var entry = items[i].webkitGetAsEntry();
          if (entry) {
            entries.push(entry);
            if (entry.isDirectory) hasEntryDirectory = true;
          }
        }
        if (!hasEntryDirectory) {
          startUploads(dataTransfer.files, targetRel, directoryAccessDenied(targetRel) ? { exclusive: true, delivery: true } : undefined);
          return;
        }
        var files = [];
        var dirs = [];
        try {
          for (var j = 0; j < entries.length; j += 1) await collectDropEntry(entries[j], [], files, dirs);
        } catch (err) {
          openOperationError(err, { operation: 'upload', stage: 'upload-write' });
          return;
        }
        if (files.length === 0 && dirs.length === 0) return;
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh) return;
        setTransferOpen(true);
        var targetRelFull = remoteTargetRel(targetRel);
        var targetSegments = targetRelFull.split('/').filter(Boolean);
        var baseAbs = joinRemotePath(current.remotePath, targetSegments.join('/'));
        try {
          for (var d = 0; d < dirs.length; d += 1) {
            await ensureRemoteDirs(current.hostId, baseAbs, dirs[d]);
          }
          var roots = {};
          entries.forEach(function (entry) { if (entry && entry.name) roots[entry.name] = true; });
          for (var f = 0; f < files.length; f += 1) {
            var filePath = files[f].path.slice();
            var name = filePath.pop();
            var dirSegments = filePath;
            var dirAbs = dirSegments.length > 0 ? await ensureRemoteDirs(current.hostId, baseAbs, dirSegments) : baseAbs;
            var fullDirRel = normalizeRel(targetSegments.concat(dirSegments).join('/'));
            await uploadOne(files[f].file, dirAbs, fullDirRel);
          }
          refreshRemoteDir(targetRelFull, true);
        } catch (err) {
          openOperationError(err, { hostId: current.hostId, operation: 'upload', stage: 'upload-write', path: baseAbs });
        }
      }

      async function startUploadStructured(fileList) {
        var current = infoRef.current && infoRef.current.value;
        var files = Array.prototype.slice.call(fileList || []);
        if (!current || files.length === 0) return;
        var relative = files.some(function (file) { return file.webkitRelativePath; });
        if (!relative) { startUploads(files, ''); return; }
        setTransferOpen(true);
        var baseSegments = viewMode === 'tree' ? [] : normalizeRel(currentDir).split('/').filter(Boolean);
        var baseAbs = joinRemotePath(current.remotePath, baseSegments.join('/'));
        try {
          for (var i = 0; i < files.length; i += 1) {
            var path = String(files[i].webkitRelativePath || files[i].name).split('/').filter(Boolean);
            var name = path.pop();
            var dirRel = path.join('/');
            var dirAbs = path.length > 0 ? await ensureRemoteDirs(current.hostId, baseAbs, path) : baseAbs;
            var fullDirRel = normalizeRel(baseSegments.concat(path).join('/'));
            await uploadOne(new File([files[i]], name, { type: files[i].type }), dirAbs, fullDirRel);
          }
          loadDir(genRef.current, viewMode === 'tree' ? '' : normalizeRel(currentDir));
        } catch (err) {
          openOperationError(err, { hostId: current.hostId, operation: 'upload', stage: 'upload-write', path: baseAbs });
        }
      }
      async function downloadSelected() {
        var list = selectedList();
        for (var i = 0; i < list.length; i += 1) {
          if (list[i].entry && list[i].entry.type === 'dir') await downloadFolder(list[i].entry, list[i].rel);
          else if (list[i].entry) await downloadEntry(list[i].entry, list[i].rel);
        }
      }
      function renderRemoteToolbar() {
        var count = selectedList().length;
        var batch = count > 1;
        return React.createElement(React.Fragment, null,
          batch ? React.createElement('div', { className: 'rw-selection-bar' },
            React.createElement('span', { className: 'rw-selection-count' }, t('remoteFiles.selectionCount', { n: count })),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.menuDownload'), 'aria-label': t('remoteFiles.menuDownload'), onClick: downloadSelected }, React.createElement(IconDownloadOutlineRegular, { size: 14 }), React.createElement('span', { className: 'rw-selection-label' }, t('remoteFiles.menuDownload'))),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.menuBatchRename'), 'aria-label': t('remoteFiles.menuBatchRename'), onClick: function () { openBatchRename(selectedList()[0]); } }, React.createElement(IconEditOutlineRegular, { size: 14 })),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.menuCopy'), 'aria-label': t('remoteFiles.menuCopy'), onClick: function () { clipboardForSelection(false); } }, React.createElement(IconCopyGlyph, { size: 14 })),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.menuCut'), 'aria-label': t('remoteFiles.menuCut'), onClick: function () { clipboardForSelection(true); } }, React.createElement(IconScissorsGlyph, { size: 14 })),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn danger', title: t('remoteFiles.menuDelete'), 'aria-label': t('remoteFiles.menuDelete'), onClick: function () { openDeleteDialog(selectedList()); } }, React.createElement(IconTrashOutlineRegular, { size: 14 })),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.clearSelection'), 'aria-label': t('remoteFiles.clearSelection'), onClick: clearSelection }, React.createElement(IconCloseOutlineRegular, { size: 14 }))) :
          React.createElement('div', { className: 'rw-toolbar rw-commandbar' },
            React.createElement('button', { type: 'button', className: 'rw-command-primary', onClick: function () { openCreateDialog('new-folder', viewMode === 'tree' ? '' : normalizeRel(currentDir)); } }, React.createElement(IconFolderPlusGlyph, { size: 14 }), t('remoteFiles.menuNewFolder')),
            React.createElement('button', { type: 'button', className: 'rw-command-action', title: t('remoteFiles.menuNewFile'), 'aria-label': t('remoteFiles.menuNewFile'), onClick: function () { openCreateDialog('new-file', viewMode === 'tree' ? '' : normalizeRel(currentDir)); } }, React.createElement(IconFileGlyph, { size: 14 }), React.createElement('span', { className: 'rw-command-label' }, t('remoteFiles.menuNewFile'))),
            React.createElement(RemoteUploadMenu, {
              t: t,
              canUploadFolder: !directoryAccessDenied(''),
              onUploadFiles: function () { pickUploadTarget(''); },
              onUploadFolder: function () { if (folderInputRef.current) folderInputRef.current.click(); },
            }),
            React.createElement('span', { className: 'rw-toolbar-spacer' }),
            React.createElement('button', {
              type: 'button', className: 'rw-iconbtn',
              title: viewMode === 'tree' ? t('remoteFiles.listView') : t('remoteFiles.treeView'),
              'aria-label': viewMode === 'tree' ? t('remoteFiles.listView') : t('remoteFiles.treeView'),
              onClick: function () { changeViewMode(viewMode === 'tree' ? 'list' : 'tree'); }
            }, React.createElement(viewMode === 'tree' ? IconListGlyph : IconTreeGlyph, { size: 14 })),
            React.createElement('button', { type: 'button', className: 'rw-iconbtn' + (showHidden ? ' on' : ''), title: showHidden ? t('remoteFiles.hideHidden') : t('remoteFiles.showHidden'), 'aria-label': showHidden ? t('remoteFiles.hideHidden') : t('remoteFiles.showHidden'), onClick: function () { var next = !showHidden; setShowHidden(next); try { window.localStorage.setItem('dsh-rw-show-hidden', next ? '1' : '0'); } catch (e) {} } }, React.createElement(showHidden ? IconEyeOffGlyph : IconEyeGlyph, { size: 14 })),
            clipboard ? React.createElement('button', { type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.menuPaste'), 'aria-label': t('remoteFiles.menuPaste'), onClick: function () { pasteClipboard(''); } }, React.createElement(IconPasteGlyph, { size: 14 })) : null,
            React.createElement('button', {
              type: 'button', className: 'rw-details-toggle' + (detailed ? ' on' : ''),
              title: t('remoteFiles.detailsMode'),
              'aria-pressed': detailed,
              onClick: toggleDetails
            },
              React.createElement('svg', { width: 11, height: 11, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', 'aria-hidden': true },
                React.createElement('path', { d: 'M3 4h10M3 8h10M3 12h6' })),
              React.createElement('span', { className: 'rw-command-label' }, t('remoteFiles.detailsMode'))),
            React.createElement('button', {
              type: 'button', className: 'rw-iconbtn', title: t('remoteFiles.refresh'), 'aria-label': t('remoteFiles.refresh'),
              onClick: function () {
                setPreview(null);
                setSearchNonce(searchNonce + 1);
                rfInvalidateErrors();
                loadDir(genRef.current, viewMode === 'tree' ? '' : currentDir, undefined, { force: true });
              }
            }, React.createElement(IconRefreshOutlineRegular, { size: 14 }))));
      }
      function remoteBatchNewName(name, d) {
        var text = String(name || '');
        if (d.find) text = text.split(d.find).join(d.replace || '');
        return String(d.prefix || '') + text + String(d.suffix || '');
      }
      function openBatchRename(target) {
        var list = selectedForMenu(target);
        setFileDialog({
          type: 'batch-rename', items: list, find: '', replace: '', prefix: '', suffix: '',
          busy: false, error: ''
        });
      }
      async function openTerminalHere(target) {
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh || !target || !target.isDir) return;
        try {
          var result = requireRemoteValue(await ssh.openRemoteTerminal(sessionId, current.hostId, target.path), t('remoteFiles.actionFailed'), 'open-terminal');
          if (!result.terminalId) throw new Error(t('remoteFiles.actionFailed'));
          if (!openTerminal || !openTerminal({
            terminalId: result.terminalId,
            sessionId: sessionId,
            hostId: current.hostId,
            remotePath: target.path
          })) {
            throw new Error(t('remoteFiles.terminalUnavailable'));
          }
        } catch (err) {
          openOperationError(err, { hostId: current.hostId, operation: 'terminal', stage: 'open-terminal', path: target.path });
        }
      }
      function openCreateDialog(type, parentRel) {
        setFileDialog({
          type: type, target: null, parentRel: parentRel || '', name: '',
          busy: false, error: ''
        });
      }
      function openDeleteDialog(items) {
        if (!items || items.length === 0) return;
        setFileDialog({ type: 'delete', items: items, paths: items.map(function (item) { return remotePathFor(item.rel); }), busy: false, error: '' });
      }
      async function pasteClipboard(targetRel) {
        if (!clipboard || clipboard.paths.length === 0) return;
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh) return;
        if (clipboard.hostId && clipboard.hostId !== current.hostId) return;
        var destRel = remoteTargetRel(targetRel);
        var dest = joinRemotePath(current.remotePath, destRel);
        try {
          var result = requireRemoteValue(await ssh.copyRemotePaths(current.hostId, clipboard.paths, dest, clipboard.move), t('remoteFiles.actionFailed'), 'create-target');
          if (clipboard.move) setClipboard(null);
          clearSelection();
          refreshRemoteDir(destRel, true);
          if (clipboard.move) {
            var sourceParents = {};
            for (var pi = 0; pi < clipboard.paths.length; pi += 1) {
              var relative = clipboard.paths[pi].indexOf(current.remotePath + '/') === 0
                ? clipboard.paths[pi].slice(current.remotePath.length + 1)
                : '';
              if (relative) sourceParents[remoteParentRel(relative)] = true;
            }
            Object.keys(sourceParents).forEach(function (parent) { loadDir(genRef.current, parent); });
          }
          noteCopyWriteEvidence(dest, result);
          showCopyReport(result, { hostId: current.hostId, dest: dest, move: !!clipboard.move });
        } catch (err) {
          openOperationError(err, { hostId: current.hostId, operation: clipboard.move ? 'move' : 'copy', stage: 'create-target', path: dest });
        }
      }
      async function duplicateRemote(target) {
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh || !target) return;
        try {
          var result = requireRemoteValue(await ssh.duplicateRemotePath(current.hostId, target.path), t('remoteFiles.actionFailed'), 'create-target');
          refreshRemoteRel(target.rel, true);
          if (Array.isArray(result.items)) {
            var firstTarget = result.items[0] && result.items[0].target ? result.items[0].target : '';
            var parent = firstTarget ? firstTarget.slice(0, firstTarget.lastIndexOf('/')) : '';
            showCopyReport(result, { hostId: current.hostId, dest: parent, move: false });
          }
        } catch (err) {
          openOperationError(err, { hostId: current.hostId, operation: 'copy', stage: 'create-target', path: target.path });
        }
      }
      async function downloadFolder(entry, rel) {
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh) return;
        try {
          var packed = requireRemoteValue(await ssh.compressRemotePath(current.hostId, remotePathFor(rel), 'tar.gz', 'op-' + remoteTransferId()), t('remoteFiles.actionFailed'), 'compress');
          var parent = remoteParentRel(rel);
          var archiveName = String(packed.path).slice(String(packed.path).lastIndexOf('/') + 1);
          var archiveRel = parent ? parent + '/' + archiveName : archiveName;
          var fake = { name: archiveName, type: 'file', size: undefined };
          var down = await downloadEntry(fake, archiveRel);
          if (down === 'done') {
            try { await ssh.deleteRemotePaths(current.hostId, [packed.path]); } catch (e) { /* keep archive */ }
          }
        } catch (err) {
          openOperationError(err, { hostId: current.hostId, operation: 'compress', stage: 'compress', path: remotePathFor(rel) });
        }
      }
      async function openArchiveDialog(target) {
        var ssh = getSsh();
        var current = infoRef.current && infoRef.current.value;
        if (!ssh || !current || !target) return;
        setFileDialog({ type: 'archive', target: target, entries: [], busy: true, error: '' });
        try {
          var result = requireRemoteValue(await ssh.listRemoteArchive(current.hostId, target.path), t('remoteFiles.actionFailed'), 'archive');
          setFileDialog({ type: 'archive', target: target, entries: result.entries || [], format: result.format, busy: false, error: '' });
        } catch (err) {
          var fields = operationErrorFields(err, {
            hostId: current.hostId, operation: 'archive', stage: 'archive',
            path: target.path,
          });
          setFileDialog(Object.assign({ type: 'archive', target: target, entries: [], busy: false }, fields.patch));
        }
      }
      function openRemoteDialog(type, target) {
        if (type === 'details' && target) {
          setInspector({ target: target });
          return;
        }
        if (type === 'permissions' && target) {
          setInspector(null);
        }
        if (target === null || target === undefined) {
          openCreateDialog(type === 'new-file' ? 'new-file' : 'new-folder', '');
          return;
        }
        var mode = remoteModeOfEntry(target.entry);
        var bits = remoteExecuteBits(mode === null ? 0 : mode);
        var format = cap('tar') ? 'tar.gz' : (cap('zip') ? 'zip' : 'tar.gz');
        setFileDialog({
          type: type, target: target, path: target.path, entry: target.entry,
          name: target.entry.name || '',
          owner: target.entry.owner || '',
          group: target.entry.group || '',
          mode: mode === null ? 0 : mode,
          execOwner: bits.owner, execGroup: bits.group, execOther: bits.other,
          perm: remotePermissionMatrix(mode === null ? 0 : mode),
          format: format,
          archiveName: remoteArchiveName(target.entry.name || '', format),
          destination: remoteExtractDirName(target.entry.name || ''),
          checksum: '',
          checksumStarted: false,
          operationId: 'op-' + remoteTransferId(),
          busy: false, error: ''
        });
      }
      function remoteDialogTitle(dialog) {
        if (dialog.type === 'details') return t('remoteFiles.detailsTitle');
        if (dialog.type === 'rename') return t('remoteFiles.renameTitle');
        if (dialog.type === 'permissions') return t('remoteFiles.permissionsTitle');
        if (dialog.type === 'compress') return t('remoteFiles.compressTitle');
        if (dialog.type === 'new-folder') return t('remoteFiles.newFolderTitle');
        if (dialog.type === 'new-file') return t('remoteFiles.newFileTitle');
        if (dialog.type === 'delete') return t('remoteFiles.deleteTitle');
        if (dialog.type === 'checksum') return t('remoteFiles.checksumTitle');
        if (dialog.type === 'archive') return t('remoteFiles.archiveTitle');
        if (dialog.type === 'batch-rename') return t('remoteFiles.batchRenameTitle');
        if (dialog.type === 'copy-result') return t('remoteFiles.copyResultTitle');
        if (dialog.type === 'error') return dialog.errorTitle || t('remoteFiles.actionFailed');
        return t('remoteFiles.extractTitle');
      }
      async function cancelRemoteDialogOperation() {
        var dialog = fileDialog;
        var ssh = getSsh();
        if (!dialog || !ssh || !dialog.operationId) return;
        try { await ssh.cancelRemoteOperation(dialog.operationId); } catch (e) { /* noop */ }
      }
      async function submitRemoteDialog() {
        var dialog = fileDialog;
        if (!dialog || dialog.busy) return;
        var ssh = getSsh();
        var current = infoRef.current && infoRef.current.value;
        if (!ssh || !current) return;
        if (!dialog.target && dialog.type !== 'new-folder' && dialog.type !== 'new-file' && dialog.type !== 'delete' && dialog.type !== 'batch-rename') return;
        patchFileDialog({
          busy: true, error: '', errorTitle: '', errorHint: '', errorDetail: '',
          errorCode: '', errorStage: '', errorOperation: '', errorChannel: '',
          errorPath: '', errorRequest: '',
        });
        try {
          if (dialog.type === 'new-folder' || dialog.type === 'new-file') {
            var createName = String(dialog.name || '').trim();
            if (!remoteValidName(createName)) throw new Error(t('remoteFiles.renameInvalid'));
            var parentPath = dialog.parentRel ? joinRemotePath(current.remotePath, dialog.parentRel) : current.remotePath;
            requireRemoteValue(await (dialog.type === 'new-folder'
              ? ssh.mkdirRemotePath(current.hostId, parentPath, createName)
              : ssh.createRemoteFile(current.hostId, parentPath, createName)), t('remoteFiles.actionFailed'), 'sftp-mkdir');
            noteWriteAccess(parentPath, null);
            refreshRemoteDir(dialog.parentRel || '', true);
            setFileDialog(null);
            return;
          }
          if (dialog.type === 'delete') {
            requireRemoteValue(await ssh.deleteRemotePaths(current.hostId, dialog.paths), t('remoteFiles.actionFailed'), 'sftp-unlink');
            clearSelection();
            var parents = {};
            for (var di = 0; di < dialog.items.length; di += 1) parents[remoteParentRel(dialog.items[di].rel)] = true;
            Object.keys(parents).forEach(function (parent) { loadDir(genRef.current, parent); });
            setFileDialog(null);
            return;
          }
          if (dialog.type === 'checksum') {
            var sum = requireRemoteValue(await ssh.checksumRemotePath(current.hostId, dialog.target.path), t('remoteFiles.actionFailed'), 'sftp-stat');
            patchFileDialog({ busy: false, checksum: sum.hex });
            return;
          }
          if (dialog.type === 'batch-rename') {
            var batchItems = dialog.items || [];
            for (var bi = 0; bi < batchItems.length; bi += 1) {
              var nextName = remoteBatchNewName(batchItems[bi].entry.name, dialog);
              if (!remoteValidName(nextName)) throw new Error(t('remoteFiles.renameInvalid'));
              requireRemoteValue(await ssh.renameRemotePath(current.hostId, remotePathFor(batchItems[bi].rel), nextName), t('remoteFiles.actionFailed'), 'sftp-rename');
            }
            clearSelection();
            var batchParents = {};
            batchItems.forEach(function (item) { batchParents[remoteParentRel(item.rel)] = true; });
            Object.keys(batchParents).forEach(function (parent) { loadDir(genRef.current, parent); });
            setFileDialog(null);
            return;
          }
          if (dialog.type === 'rename') {
            var newName = String(dialog.name || '').trim();
            if (!remoteValidName(newName)) throw new Error(t('remoteFiles.renameInvalid'));
            requireRemoteValue(await ssh.renameRemotePath(current.hostId, dialog.path, newName), t('remoteFiles.actionFailed'), 'sftp-rename');
            refreshRemoteRel(dialog.target.rel);
            setFileDialog(null);
            return;
          }
          if (dialog.type === 'permissions') {
            var owner = String(dialog.owner || '').trim();
            var group = String(dialog.group || '').trim();
            var ownerChanged = String(dialog.entry.owner || '') !== owner || String(dialog.entry.group || '') !== group;
            if (ownerChanged) {
              if (owner === '') throw new Error(t('remoteFiles.ownerLabel'));
              requireRemoteValue(await ssh.chownRemotePath(current.hostId, dialog.path, owner, group), t('remoteFiles.actionFailed'), 'sftp-chown');
            }
            if (remoteModeOfEntry(dialog.entry) !== dialog.mode) {
              requireRemoteValue(await ssh.chmodRemotePath(current.hostId, dialog.path, dialog.mode), t('remoteFiles.actionFailed'), 'sftp-chmod');
            }
            // Permission/ownership changed: cached denials for this path (or its
            // parent listing) are stale — refresh and force a new request.
            rfInvalidateErrors({ path: dialog.path });
            clearAccessNotesForPath(dialog.path);
                refreshRemoteRel(dialog.target.rel, true);
            setFileDialog(null);
            return;
          }
          if (dialog.type === 'compress') {
            requireRemoteValue(await ssh.compressRemotePath(current.hostId, dialog.path, dialog.format, dialog.operationId), t('remoteFiles.actionFailed'), 'compress');
            refreshRemoteRel(dialog.target.rel);
            setFileDialog(null);
            return;
          }
          if (dialog.type === 'extract') {
            requireRemoteValue(await ssh.extractRemoteArchive(current.hostId, dialog.path, dialog.operationId), t('remoteFiles.actionFailed'), 'extract');
            refreshRemoteRel(dialog.target.rel);
            setFileDialog(null);
            return;
          }
          setFileDialog(null);
        } catch (err) {
          var opByDialog = {
            'new-folder': 'create', 'new-file': 'create', delete: 'delete', rename: 'rename',
            'batch-rename': 'rename', permissions: 'chmod', compress: 'compress', extract: 'extract',
            checksum: 'checksum',
          };
          var operation = opByDialog[dialog.type] || 'transfer';
          if (dialog.type === 'permissions') {
            var entryOwner = String((dialog.entry && dialog.entry.owner) || '');
            var entryGroup = String((dialog.entry && dialog.entry.group) || '');
            operation = (String(dialog.owner || '') !== entryOwner || String(dialog.group || '') !== entryGroup) ? 'chown' : 'chmod';
          }
          var targetPath = dialog.path || (dialog.target && dialog.target.path) || '';
          if (!targetPath && dialog.parentRel && dialog.name) {
            var createdRel = (dialog.parentRel ? dialog.parentRel + '/' : '') + String(dialog.name).trim();
            targetPath = joinRemotePath(current.remotePath, createdRel);
          }
          if (!targetPath && Array.isArray(dialog.paths) && dialog.paths.length > 0) {
            targetPath = dialog.paths[0] + (dialog.paths.length > 1 ? ' (+' + (dialog.paths.length - 1) + ')' : '');
          }
          var stageByOperation = {
            create: 'sftp-mkdir', delete: 'sftp-unlink', rename: 'sftp-rename',
            chmod: 'sftp-chmod', chown: 'sftp-chown', checksum: 'sftp-stat',
            compress: 'compress', extract: 'extract', transfer: 'transfer',
          };
          var fields = operationErrorFields(err, {
            hostId: current.hostId, hostName: current.hostName,
            account: current.account || current.hostUser,
            operation: operation, stage: (err && err.stage) || stageByOperation[operation] || operation,
            path: targetPath, entry: dialog.entry,
          });
          if (dialog.type === 'new-folder' || dialog.type === 'new-file') {
            var parentForEvidence = dialog.parentRel ? joinRemotePath(current.remotePath, dialog.parentRel) : current.remotePath;
            noteWriteAccess(parentForEvidence, fields.descriptor);
          }
          patchFileDialog(Object.assign({ busy: false }, fields.patch));
        }
      }
      function renderOperationError(dialog) {
        var title = dialog.errorTitle || dialog.error || t('remoteFiles.actionFailed');
        var hint = dialog.errorHint || '';
        var rows = [];
        if (dialog.errorOperation) rows.push([t('remoteFiles.operationLabel'), operationLabel(dialog.errorOperation, t)]);
        if (dialog.errorChannel) rows.push([t('remoteFiles.fileAccessLabel'), dialog.errorChannel === 'exec' ? t('remoteFiles.channelExec') : t('remoteFiles.channelSftp')]);
        if (dialog.errorCode) rows.push([t('remoteFiles.errorCodeLabel'), dialog.errorCode]);
        if (dialog.errorStage) rows.push([t('remoteFiles.errorStageLabel'), dialog.errorStage]);
        if (dialog.errorPath) rows.push([t('remoteFiles.detailsPath'), dialog.errorPath]);
        return React.createElement('div', { className: 'rw-dialog-error rw-operation-error', role: 'alert' },
          React.createElement('div', { className: 'rw-operation-error-title' }, title),
          hint ? React.createElement('div', { className: 'rw-operation-error-hint' }, hint) : null,
          React.createElement('details', { className: 'rw-operation-details' },
            React.createElement('summary', null, t('remoteFiles.details')),
            rows.length > 0 ? React.createElement('dl', { className: 'rw-operation-detail-list' },
              rows.map(function (row) {
                return React.createElement(React.Fragment, { key: row[0] },
                  React.createElement('dt', null, row[0]),
                  React.createElement('dd', null, row[1]));
              })) : null,
            dialog.errorDetail ? React.createElement('pre', { className: 'rw-operation-detail-pre' }, dialog.errorDetail) : null,
            dialog.errorRequest ? React.createElement('button', {
              type: 'button', className: 'rw-dialog-copy',
              onClick: function () { remoteCopyText(dialog.errorRequest); }
            }, t('remoteFiles.copyPermissionRequest')) : null));
      }
      function renderRemoteDialog() {
        if (!fileDialog) return null;
        var dialog = fileDialog;
        var body;
        if (dialog.type === 'details') {
          var isDirectory = !!(dialog.isDir || dialog.entry.type === 'dir');
          var rows = [
            [t('remoteFiles.detailsName'), dialog.entry.name],
            [t('remoteFiles.detailsType'), isDirectory ? t('remoteFiles.typeDirectory') : t('remoteFiles.typeFile')],
            [t('remoteFiles.detailsPath'), dialog.path],
            [t('remoteFiles.channel'), remoteChannelLabel()],
            [t('remoteFiles.detailsPermissions'), dialog.entry.permissions || ''],
            [t('remoteFiles.detailsNumericMode'), dialog.mode === null ? '' : dialog.mode.toString(8)],
            [t('remoteFiles.detailsOwner'), dialog.entry.owner || ''],
            [t('remoteFiles.detailsGroup'), dialog.entry.group || ''],
            [t('remoteFiles.detailsLinks'), dialog.entry.links || ''],
            [t('remoteFiles.detailsSize'), dialog.entry.size != null ? remoteFormatBytes(dialog.entry.size) + ' · ' + dialog.entry.size + ' bytes' : ''],
            [t('remoteFiles.detailsModified'), remoteMtimeText(dialog.entry.mtime)],
            [t('remoteFiles.detailsTarget'), dialog.entry.target || '']
          ];
          // Operation evidence is separate from rwx: these rows come from the
          // last actual list/write/read attempt on this exact path.
          if (isDirectory) {
            var listEvidence = accessFor('list', dialog.path);
            var writeEvidence = accessFor('write', dialog.path);
            rows.push([t('remoteFiles.listEvidence'), accessEvidenceLabel(listEvidence.status) + (listEvidence.code ? ' · ' + listEvidence.code : '')]);
            rows.push([t('remoteFiles.writeEvidence'), accessEvidenceLabel(writeEvidence.status) + (writeEvidence.code ? ' · ' + writeEvidence.code : '')]);
          } else {
            var readEvidence = accessFor('read', dialog.path);
            rows.push([t('remoteFiles.readEvidence'), accessEvidenceLabel(readEvidence.status) + (readEvidence.code ? ' · ' + readEvidence.code : '')]);
          }
          rows = rows.filter(function (row) { return row[1] !== undefined && row[1] !== null && String(row[1]) !== ''; });
          body = React.createElement('div', { className: 'rw-dialog-value' },
            React.createElement('div', { className: 'rw-dialog-grid' }, rows.map(function (row, index) {
              return React.createElement('div', { className: 'rw-dialog-row', key: index },
                React.createElement('span', { className: 'rw-dialog-label' }, row[0]),
                React.createElement('span', { className: 'rw-dialog-val', title: String(row[1]) }, String(row[1])));
            })),
            React.createElement('button', {
              type: 'button', className: 'rw-dialog-copy',
              onClick: function () { remoteCopyText(dialog.path); }
            }, t('remoteFiles.detailsCopy')));
        } else if (dialog.type === 'rename') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.renameLabel')),
            React.createElement(Input, {
              value: dialog.name,
              autoFocus: true,
              onChange: function (event) { patchFileDialog({ name: event.target.value }); },
              onKeyDown: function (event) { if (event.key === 'Enter') { event.preventDefault(); submitRemoteDialog(); } }
            }),
            React.createElement('div', { className: 'rw-dialog-hint' }, t('remoteFiles.renameHint')));
        } else if (dialog.type === 'permissions') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.ownerLabel')),
            React.createElement(Input, { value: dialog.owner, onChange: function (event) { patchFileDialog({ owner: event.target.value }); } }),
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.groupLabel')),
            React.createElement(Input, { value: dialog.group, onChange: function (event) { patchFileDialog({ group: event.target.value }); } }),
            React.createElement('div', { className: 'rw-dialog-label' }, t('remoteFiles.modeLabel')),
            React.createElement('div', { className: 'rw-perm-grid' },
              ['owner', 'group', 'other'].map(function (who) {
                return React.createElement('div', { className: 'rw-perm-row', key: who },
                  React.createElement('span', { className: 'rw-perm-who' }, t('remoteFiles.execute' + who.charAt(0).toUpperCase() + who.slice(1))),
                  ['read', 'write', 'execute'].map(function (permission) {
                    var checked = !!(dialog.perm && dialog.perm[who] && dialog.perm[who][permission]);
                    return React.createElement('label', { className: 'rw-dialog-check', key: permission },
                      React.createElement('input', {
                        type: 'checkbox', checked: checked,
                        onChange: function (event) {
                          var nextPerm = Object.assign({}, dialog.perm);
                          nextPerm[who] = Object.assign({}, nextPerm[who]);
                          nextPerm[who][permission] = event.target.checked;
                          patchFileDialog({ perm: nextPerm, mode: remoteWithPermission(dialog.mode, who, permission, event.target.checked) });
                        }
                      }),
                      permission === 'read' ? 'r' : permission === 'write' ? 'w' : 'x');
                  }));
              })),
            React.createElement('div', { className: 'rw-dialog-hint' },
              t('remoteFiles.modeLabel') + ': ' + dialog.mode.toString(8) + ' · ' + t('remoteFiles.ownerHint')));
        } else if (dialog.type === 'compress') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.compressFormat')),
            React.createElement('select', {
              className: 'rw-dialog-select', value: dialog.format,
              onChange: function (event) {
                var format = event.target.value;
                patchFileDialog({ format: format, archiveName: remoteArchiveName(dialog.entry.name || '', format) });
              }
            },
              [['tar.gz', 'tar.gz'], ['tar', 'tar'], ['zip', 'zip']].filter(function (option) {
                return option[0] === 'zip' ? cap('zip') : cap('tar');
              }).map(function (option) {
                return React.createElement('option', { value: option[0], key: option[0] }, option[1]);
              })),
            React.createElement('div', { className: 'rw-dialog-hint' },
              t('remoteFiles.compressName') + ': ' + dialog.archiveName));
        } else if (dialog.type === 'extract') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('div', { className: 'rw-dialog-label' }, t('remoteFiles.extractDestination')),
            React.createElement('div', { className: 'rw-dialog-val' }, dialog.destination),
            React.createElement('div', { className: 'rw-dialog-hint' }, t('remoteFiles.extractHint')),
            dialog.busy ? React.createElement('div', { className: 'rw-operation-progress' }, React.createElement('span', { className: 'rw-spinner' }), t('remoteFiles.operationElapsed', { n: fileDialogElapsed })) : null);
        } else if (dialog.type === 'new-folder' || dialog.type === 'new-file') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.renameLabel')),
            React.createElement(Input, {
              value: dialog.name, autoFocus: true,
              onChange: function (event) { patchFileDialog({ name: event.target.value }); },
              onKeyDown: function (event) { if (event.key === 'Enter') { event.preventDefault(); submitRemoteDialog(); } }
            }));
        } else if (dialog.type === 'delete') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('div', { className: 'rw-dialog-hint' }, t('remoteFiles.deleteConfirm', { n: dialog.items.length })),
            React.createElement('div', { className: 'rw-dialog-list' }, dialog.items.map(function (item) {
              return React.createElement('div', { className: 'rw-dialog-val', key: item.rel }, item.rel);
            })));
        } else if (dialog.type === 'checksum') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('div', { className: 'rw-dialog-hint' }, dialog.target.path || dialog.target.rel),
            dialog.busy
              ? React.createElement('div', { className: 'rw-operation-progress' }, React.createElement('span', { className: 'rw-spinner' }), t('remoteFiles.checksumComputing'))
              : dialog.checksum
                ? React.createElement(React.Fragment, null,
                  React.createElement('div', { className: 'rw-dialog-val rw-dialog-code' }, dialog.checksum),
                  React.createElement('button', {
                    type: 'button', className: 'rw-dialog-copy',
                    onClick: function () { remoteCopyText(dialog.checksum); }
                  }, t('remoteFiles.checksumCopy')))
                : React.createElement('div', { className: 'rw-dialog-hint' }, t('remoteFiles.checksumPending')));
        } else if (dialog.type === 'batch-rename') {
          var previewNames = (dialog.items || []).map(function (item) {
            return { from: item.entry.name, to: remoteBatchNewName(item.entry.name, dialog) };
          });
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.batchFind')),
            React.createElement(Input, { value: dialog.find, onChange: function (event) { patchFileDialog({ find: event.target.value }); } }),
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.batchReplace')),
            React.createElement(Input, { value: dialog.replace, onChange: function (event) { patchFileDialog({ replace: event.target.value }); } }),
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.batchPrefix')),
            React.createElement(Input, { value: dialog.prefix, onChange: function (event) { patchFileDialog({ prefix: event.target.value }); } }),
            React.createElement('label', { className: 'rw-dialog-label' }, t('remoteFiles.batchSuffix')),
            React.createElement(Input, { value: dialog.suffix, onChange: function (event) { patchFileDialog({ suffix: event.target.value }); } }),
            React.createElement('div', { className: 'rw-dialog-label' }, t('remoteFiles.batchPreview')),
            React.createElement('div', { className: 'rw-dialog-list' }, previewNames.map(function (item, index) {
              return React.createElement('div', { className: 'rw-dialog-val', key: index }, item.from + '  →  ' + item.to);
            })));
        } else if (dialog.type === 'archive') {
          body = React.createElement('div', { className: 'rw-dialog-form' },
            dialog.busy
              ? React.createElement('div', { className: 'rw-dialog-hint' }, t('remoteFiles.loading'))
              : React.createElement('div', { className: 'rw-dialog-list' }, (dialog.entries || []).map(function (entry, index) {
                return React.createElement('div', { className: 'rw-dialog-val', key: index }, entry);
              })),
            dialog.error ? React.createElement('div', { className: 'rw-dialog-error' }, dialog.error) : null);
        } else if (dialog.type === 'copy-result') {
          var reportItems = Array.isArray(dialog.items) ? dialog.items : [];
          var reportSummary = dialog.summary || rfSummarizeCopy(reportItems);
          body = React.createElement('div', { className: 'rw-dialog-form' },
            React.createElement('div', { className: 'rw-dialog-hint' },
              t('remoteFiles.batchSummary', { done: reportSummary.done, failed: reportSummary.failed })),
            React.createElement('div', { className: 'rw-copy-report' },
              React.createElement('div', { className: 'rw-copy-report-summary' },
                React.createElement('span', null, t('remoteFiles.copyResultTitle')),
                React.createElement('span', null, [dialog.account || '', dialog.channel === 'exec' ? t('remoteFiles.channelExec') : t('remoteFiles.channelSftp'), t('remoteFiles.copyRetryHint')].filter(Boolean).join(' · '))),
              reportItems.map(function (item, index) {
                var stageText = copyFailureLabel(item);
                return React.createElement('div', {
                  className: 'rw-copy-report-row ' + (item.ok ? 'ok' : 'fail'), key: (item.source || '') + ':' + index
                },
                  React.createElement('span', { className: 'rw-copy-report-mark', 'aria-hidden': true }, item.ok ? '✓' : '✕'),
                  React.createElement('span', { className: 'rw-copy-report-main' },
                    React.createElement('span', { className: 'rw-copy-report-name', title: item.target || item.source }, rfCopyItemName(item)),
                    React.createElement('span', { className: 'rw-copy-report-meta' },
                      [stageText, item.ok ? '' : item.code, item.ok ? '' : item.message, item.unconfirmed ? t('remoteFiles.copyUnconfirmed') : ''].filter(Boolean).join(' · ')),
                    item.unconfirmed ? React.createElement('span', { className: 'rw-copy-report-warn' }, t('remoteFiles.copyUnconfirmedHint')) : null,
                    item.warnings && item.warnings.length > 0
                      ? React.createElement('span', { className: 'rw-copy-report-warn' },
                        t('remoteFiles.attributeWarning') + ': ' + attributeWarningSummary(item.warnings))
                      : null));
              })),
            React.createElement('div', { className: 'rw-copy-report-tools' },
              copyHasTargetFailure(reportItems) ? React.createElement('button', {
                type: 'button', className: 'rw-dialog-copy',
                onClick: function () { patchFileDialog({ destEditing: true, destDraft: dialog.dest }); }
              }, t('remoteFiles.changeTarget')) : null,
              React.createElement('details', { className: 'rw-copy-report-details' },
                React.createElement('summary', null, t('remoteFiles.viewDetails')),
                React.createElement('pre', null, reportItems.filter(function (item) { return !item.ok; }).map(function (item) {
                  return rfCopyItemName(item) + '\n  ' + copyFailureLabel(item) + (item.code ? ' · ' + item.code : '') + (item.message ? '\n  ' + item.message : '');
                }).join('\n') || t('remoteFiles.copyNothingRetry')))),
            dialog.destEditing ? React.createElement('div', { className: 'rw-delivery-name' },
              React.createElement('input', {
                className: 'rw-delivery-input',
                type: 'text',
                value: dialog.destDraft || '',
                placeholder: t('remoteFiles.targetPlaceholder'),
                'aria-label': t('remoteFiles.targetPlaceholder'),
                spellCheck: false,
                onChange: function (event) { patchFileDialog({ destDraft: event.target.value }); },
                onKeyDown: function (event) { if (event.key === 'Enter') { event.preventDefault(); retryCopyReport(dialog.destDraft); } }
              }),
              React.createElement('button', {
                type: 'button', className: 'rw-dialog-copy', disabled: dialog.busy,
                onClick: function () { retryCopyReport(dialog.destDraft); }
              }, t('remoteFiles.applyTarget'))) : null,
            dialog.feedback ? React.createElement('div', { className: 'rw-dialog-hint' }, dialog.feedback) : null);
        } else if (dialog.type === 'error') {
          body = React.createElement('div', { className: 'rw-dialog-form' }, renderOperationError(dialog));
        }
        var busy = dialog.busy;
        var close = function () { if (!busy) setFileDialog(null); };
        var terminal = dialog.type === 'details' || dialog.type === 'checksum' || dialog.type === 'error' || dialog.type === 'archive';
        var footerNode = null;
        if (dialog.type === 'checksum') {
          footerNode = React.createElement(React.Fragment, null,
            React.createElement(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: close }, t('remoteFiles.detailsClose')),
            React.createElement(Button, { variant: 'primary', size: 'sm', disabled: busy, onClick: submitRemoteDialog },
              busy ? t('remoteFiles.checksumComputing') : dialog.checksum ? t('remoteFiles.checksumRecompute') : t('remoteFiles.checksumAction')));
        } else if (dialog.type === 'copy-result') {
          var retryCount = rfRetryableCopyItems(dialog.items).length;
          footerNode = React.createElement(React.Fragment, null,
            React.createElement(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: close }, t('remoteFiles.detailsClose')),
            React.createElement(Button, { variant: 'primary', size: 'sm', disabled: busy || retryCount === 0, onClick: retryCopyReport },
              t('remoteFiles.batchRetryFailed') + (retryCount > 0 ? ' (' + retryCount + ')' : '')));
        }
        return React.createElement(Modal, {
          open: true,
          onClose: close,
          title: remoteDialogTitle(dialog),
          closeLabel: t('remoteFiles.cancel'),
          className: 'rw-dialog',
          footer: footerNode || (terminal
            ? React.createElement(Button, { variant: 'outline', size: 'sm', onClick: close }, t('remoteFiles.detailsClose'))
            : React.createElement(React.Fragment, null,
              React.createElement(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: close }, t('remoteFiles.cancel')),
              (dialog.type === 'compress' || dialog.type === 'extract') && busy
                ? React.createElement(Button, { variant: 'outline', size: 'sm', onClick: cancelRemoteDialogOperation }, t('remoteFiles.cancelOperation'))
                : null,
              React.createElement(Button, { variant: 'primary', size: 'sm', disabled: busy, onClick: submitRemoteDialog },
                busy ? (dialog.type === 'compress' ? t('remoteFiles.compressBusy') : dialog.type === 'extract' ? t('remoteFiles.extractBusy') : t('remoteFiles.save'))
                  : dialog.type === 'compress' ? t('remoteFiles.compressAction')
                    : dialog.type === 'extract' ? t('remoteFiles.extractAction')
                      : dialog.type === 'delete' ? t('remoteFiles.deleteAction')
                        : t('remoteFiles.save'))))
        }, body, dialog.error && dialog.type !== 'error' ? renderOperationError(dialog) : null);
      }
      function renderRemoteContextMenu() {
        if (!contextMenu) return null;
        return React.createElement(Menu, {
          open: true,
          anchor: React.createElement('span', { style: { position: 'fixed', left: contextMenu.x, top: contextMenu.y, width: 0, height: 0 } }),
          anchorPoint: { x: contextMenu.x, y: contextMenu.y },
          contextual: true,
          portal: true,
          autoFocus: true,
          items: remoteContextItems(contextMenu),
          onSelect: function (id) {
            var target = contextMenu;
            setContextMenu(null);
            handleRemoteContextAction(id, target);
          },
          onClose: function () { setContextMenu(null); }
        });
      }

      function clearSearch() {
        setQuery('');
        setSearchRes(null);
      }

      React.useEffect(function () {
        var text = query.trim();
        var seq = ++searchSeqRef.current;
        if (text === '') {
          setSearchRes(null);
          setContentRes(null);
          return undefined;
        }
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh) {
          setSearchRes({ status: 'error', error: t('remoteFiles.searchError') });
          return undefined;
        }
        if (contentMode) {
          setContentRes({ status: 'loading' });
          var base = joinRemotePath(current.remotePath, currentDir);
          var contentTimer = setTimeout(function () {
            Promise.resolve(ssh.searchRemoteContent(current.hostId, base, text, 100)).then(function (response) {
              if (seq !== searchSeqRef.current) return;
              var value = unwrapRemoteResponse(response);
              if (!value) { setContentRes({ status: 'error', error: remoteResponseError(response, t('remoteFiles.searchError')) }); return; }
              setContentRes({
                status: 'ready',
                entries: Array.isArray(value.entries) ? value.entries : [],
                truncated: !!value.truncated,
                skipped: Number(value.skipped) > 0 ? Number(value.skipped) : 0,
              });
            }, function (err) {
              if (seq !== searchSeqRef.current) return;
              setContentRes({ status: 'error', error: remoteErrorText(messageOf(err), t) });
            });
          }, 250);
          return function () { clearTimeout(contentTimer); };
        }
        setContentRes(null);
        setSearchRes({ status: 'loading' });
        var timer = setTimeout(function () {
          Promise.resolve(ssh.searchRemoteFiles(current.hostId, current.remotePath, text)).then(function (response) {
            if (seq !== searchSeqRef.current) return;
            var value = unwrapRemoteResponse(response);
            if (!value) {
              setSearchRes({ status: 'error', error: remoteResponseError(response, t('remoteFiles.searchError')) });
              return;
            }
            setSearchRes({
              status: 'ready',
              entries: Array.isArray(value.entries) ? value.entries : [],
              truncated: !!value.truncated
            });
          }, function (err) {
            if (seq !== searchSeqRef.current) return;
            setSearchRes({ status: 'error', error: remoteErrorText(messageOf(err), t) });
          });
        }, 250);
        return function () { clearTimeout(timer); };
      }, [query, searchNonce, contentMode, currentDir]);

      React.useEffect(function () {
        if (!preview) return undefined;
        function onPreviewKey(event) {
          var target = event.target;
          if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
          if (event.repeat) {
            if (event.key === ' ') event.preventDefault();
            return;
          }
          if (preview.quickLook && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            event.preventDefault();
            quickLookMove(event.key === 'ArrowLeft' ? -1 : 1);
            return;
          }
          if (event.key === ' ' && preview.quickLook) {
            // Large media can stay in loading for a while; a held/repeated Space
            // must not dismiss the Quick Look the user just opened.
            if (preview.status === 'loading' || Date.now() - quickLookOpenedAtRef.current < 300) {
              event.preventDefault();
              return;
            }
          }
          if (event.key !== 'Escape' && event.key !== ' ') return;
          event.preventDefault();
          setPreview(null);
        }
        document.addEventListener('keydown', onPreviewKey);
        return function () { document.removeEventListener('keydown', onPreviewKey); };
      }, [preview]);

      React.useEffect(function () {
        if (!fileDialog || !fileDialog.busy || (fileDialog.type !== 'compress' && fileDialog.type !== 'extract')) return undefined;
        setFileDialogElapsed(Math.max(0, Math.floor((Date.now() - (fileDialog.startedAt || Date.now())) / 1000)));
        var timer = setInterval(function () {
          setFileDialogElapsed(Math.max(0, Math.floor((Date.now() - (fileDialog.startedAt || Date.now())) / 1000)));
        }, 1000);
        return function () { clearInterval(timer); };
      }, [fileDialog && fileDialog.busy, fileDialog && fileDialog.type, fileDialog && fileDialog.startedAt]);

      React.useEffect(function () {
        if (!fileDialog || fileDialog.type !== 'checksum' || fileDialog.busy || fileDialog.checksum || fileDialog.checksumStarted) return;
        patchFileDialog({ checksumStarted: true });
        submitRemoteDialog();
      }, [fileDialog && fileDialog.type, fileDialog && fileDialog.busy, fileDialog && fileDialog.checksum, fileDialog && fileDialog.checksumStarted]);

      React.useEffect(function () {
        if (!preview || preview.status !== 'ready' || !preview.line) return undefined;
        var timer = setTimeout(function () {
          var node = previewLineRef.current;
          if (!node) return;
          var lineHeight = parseFloat(window.getComputedStyle(node).lineHeight) || 18;
          node.scrollTop = Math.max(0, (preview.line - 1) * lineHeight - lineHeight * 2);
        }, 30);
        return function () { clearTimeout(timer); };
      }, [preview && preview.status, preview && preview.rel, preview && preview.line]);

      React.useEffect(function () {
        if (!preview || !preview.quickLook) return undefined;
        var timer = setTimeout(function () {
          if (quickLookFocusRef.current && quickLookFocusRef.current.focus) quickLookFocusRef.current.focus({ preventScroll: true });
        }, 0);
        return function () { clearTimeout(timer); };
      }, [preview && preview.quickLook, preview && preview.rel]);

      React.useEffect(function () {
        if (mediaUrlRef.current && (!preview || preview.media === undefined || preview.media === null)) {
          try { URL.revokeObjectURL(mediaUrlRef.current); } catch (e) { /* noop */ }
          mediaUrlRef.current = null;
        }
      }, [preview]);
      React.useEffect(function () {
        if (preview && preview.status === 'loading' && preview.media) return undefined;
        if (mediaAbortRef.current) {
          try { mediaAbortRef.current.abort(); } catch (e) { /* noop */ }
          mediaAbortRef.current = null;
        }
        return undefined;
      }, [preview && preview.status, preview && preview.rel, preview && preview.media]);
      React.useEffect(function () {
        if (preview && preview.status === 'office') return undefined;
        if (officeAbortRef.current) {
          try { officeAbortRef.current.abort(); } catch (e) { /* noop */ }
          officeAbortRef.current = null;
        }
        return undefined;
      }, [preview && preview.status, preview && preview.rel]);
      React.useEffect(function () {
        return function () {
          if (mediaAbortRef.current) {
            try { mediaAbortRef.current.abort(); } catch (e) { /* noop */ }
          }
          if (officeAbortRef.current) {
            try { officeAbortRef.current.abort(); } catch (e) { /* noop */ }
          }
          officeCacheRef.current.forEach(function (item) {
            if (item && item.url) { try { URL.revokeObjectURL(item.url); } catch (e) { /* noop */ } }
          });
          officeCacheRef.current.clear();
        };
      }, []);
      function toggleDetails() {
        setDetailed(function (value) {
          var next = !value;
          try { window.localStorage.setItem('dsh-rw-remote-details', next ? '1' : '0'); } catch (e) {}
          return next;
        });
      }
      var genRef = React.useRef(0);
      var infoRef = React.useRef(null);
      infoRef.current = info;

      function updateTree(gen, rel, value) {
        if (gen !== genRef.current) return;
        setTree(function (prev) {
          var next = Object.assign({}, prev);
          next[rel] = value;
          return next;
        });
      }

      function normalizeRel(rel) {
        var text = String(rel || '').replace(/^\/+/, '').replace(/\/+$/, '');
        return text;
      }
      function navigateTo(rel, pushHistory) {
        var target = normalizeRel(rel);
        setCurrentDir(target);
        if (pushHistory !== false) {
          setHistory(function (previous) {
            var base = previous.slice(0, historyIndex + 1);
            if (base[base.length - 1] !== target) base.push(target);
            setHistoryIndex(base.length - 1);
            return base;
          });
        }
        clearSelection();
        setHoveredRel('');
        setInlineEdit(null);
        setInspector(null);
        setPreview(null);
        var node = tree[target];
        if (!node || node.status === 'error') loadDir(genRef.current, target);
        setTimeout(function () {
          var scroller = document.querySelector('.rw-tree');
          if (scroller) scroller.scrollTop = 0;
        }, 0);
      }
      function goUp() {
        if (!currentDir) return;
        navigateTo(remoteParentRel(currentDir));
      }
      function goBack() {
        if (historyIndex <= 0) return;
        var next = historyIndex - 1;
        setHistoryIndex(next);
        navigateTo(history[next], false);
      }
      function goForward() {
        if (historyIndex >= history.length - 1) return;
        var next = historyIndex + 1;
        setHistoryIndex(next);
        navigateTo(history[next], false);
      }
      function changeViewMode(next) {
        setViewMode(next);
        try { window.localStorage.setItem('dsh-rw-view-mode', next); } catch (e) {}
        clearSelection();
        setPreview(null);
        if (next === 'list') loadDir(genRef.current, currentDir);
      }

      function startPathEdit() {
        setPathDraft(currentDir ? '/' + currentDir : '/');
        setPathEditing(true);
        setTimeout(function () { if (pathInputRef.current) { pathInputRef.current.focus(); pathInputRef.current.select(); } }, 30);
      }
      function submitPathEdit() {
        var raw = normalizeRel(pathDraft);
        if (raw.split('/').some(function (part) { return part === '..' || part === '.'; })) return;
        setPathEditing(false);
        navigateTo(raw);
      }

      function requestContext(value, rel, operation, extra) {
        return Object.assign({
          sessionId: sessionId,
          hostId: value ? value.hostId : '',
          hostName: value ? value.hostName : '',
          account: value ? (value.account || value.hostUser || '') : '',
          channel: remoteChannel(),
          path: value ? joinRemotePath(value.remotePath, rel || '') : (rel || ''),
          operation: operation,
        }, extra || {});
      }
      function gatewayError(response, fallback, stage) {
        var detail = remoteResponseError(response, fallback);
        var gateway = response && response.error && typeof response.error === 'object' ? response.error : {};
        return Object.assign(new Error(detail), {
          stage: gateway.stage || stage || 'sftp-readdir',
          code: gateway.code,
          sftpStatus: gateway.sftpStatus,
        });
      }
      function requireRemoteValue(response, fallback, stage) {
        var value = unwrapRemoteResponse(response);
        if (value == null || value === false) throw gatewayError(response, fallback, stage);
        return value;
      }
      function operationErrorFields(err, context) {
        var ctx = Object.assign({}, context || {});
        ctx.sessionId = ctx.sessionId || sessionId;
        ctx.channel = ctx.channel || remoteChannel();
        var descriptor = rfStructuredError(err, ctx, t);
        var copy = operationFailureCopy(descriptor.kind, t);
        return {
          descriptor: descriptor,
          patch: {
            error: copy.title,
            errorTitle: copy.title,
            errorHint: copy.hint,
            errorDetail: descriptor.detail || '',
            errorCode: descriptor.code || '',
            errorStage: descriptor.stage || '',
            errorOperation: descriptor.operation || '',
            errorChannel: descriptor.channel || remoteChannel(),
            errorPath: descriptor.path || ctx.path || '',
            errorRequest: descriptor.kind === 'permission' ? (descriptor.permissionRequest || '') : '',
          },
        };
      }
      function openOperationError(err, context) {
        var fields = operationErrorFields(err, context);
        setFileDialog(Object.assign({ type: 'error', busy: false }, fields.patch));
      }
      function loadDir(gen, rel, infoValue, options) {
        var value = infoValue || (infoRef.current && infoRef.current.value);
        if (!value) return;
        var ssh = getSsh();
        if (!ssh) return;
        var opts = options || {};
        var request = requestContext(value, rel, 'list');
        // A repeated poll within the TTL reuses the recorded failure instead of
        // firing the same request again. Manual retry passes force:true.
        if (!opts.force) {
          var cached = rfCachedError(request);
          if (cached) {
            updateTree(gen, rel, { status: 'error', error: cached.message, detail: cached.detail, structured: cached, code: cached.code });
            return;
          }
        } else {
          rfInvalidateErrors({ path: request.path, operation: 'list' });
        }
        updateTree(gen, rel, { status: 'loading' });
        Promise.resolve(ssh.listRemoteDir(value.hostId, joinRemotePath(value.remotePath, rel))).then(function (response) {
          if (gen !== genRef.current) return;
          var entries = unwrapRemoteResponse(response);
          if (Array.isArray(entries)) {
            rfNoteRemoteSuccess(request);
            noteListAccess(request.path, null);
            updateTree(gen, rel, { status: 'ready', entries: entries, structured: null, error: '', detail: '', code: '' });
          } else {
            var err = gatewayError(response, t('remoteFiles.error'));
            var descriptor = rfRememberError(request, rfStructuredError(err, Object.assign({}, request, { stage: err.stage }), t));
            noteListAccess(request.path, descriptor);
            updateTree(gen, rel, { status: 'error', error: descriptor.message, detail: descriptor.detail, structured: descriptor, code: descriptor.code });
          }
        }, function (err) {
          if (gen !== genRef.current) return;
          var descriptor = rfRememberError(request, rfStructuredError(err, request, t));
          noteListAccess(request.path, descriptor);
          updateTree(gen, rel, { status: 'error', error: descriptor.message, detail: descriptor.detail, structured: descriptor, code: descriptor.code });
        });
      }

      React.useEffect(function () {
        var gen = genRef.current + 1;
        genRef.current = gen;
        if (!sessionId || !cwd) { setInfo({ status: 'local' }); return function () {}; }
        // Reconnect / workspace switch: drop cached failures so the first list
        // and preview requests reflect the current connection, not the old one.
        rfInvalidateErrors();
        setAccess({});
        setInfo({ status: 'loading' });
        setCaps(null);
        setTree({});
        setExpanded({});
        setPreview(null);
        setCurrentDir('');
        setHistory(['']);
        setHistoryIndex(0);
        var cancelled = false;
        var attempts = 0;
        var timer = null;
        function connect() {
          if (cancelled || gen !== genRef.current) return;
          var ssh = getSsh();
          if (!ssh) {
            attempts += 1;
            if (attempts <= 40) {
              timer = setTimeout(connect, 250);
              return;
            }
            setInfo({ status: 'error', kind: 'runtime', error: t('remoteFiles.notReady'), detail: '' });
            return;
          }
          Promise.resolve().then(function () { return ssh.workspaceInfo(cwd); }).then(function (response) {
            if (cancelled || gen !== genRef.current) return;
            var value = unwrapRemoteResponse(response);
            if (!value || value.remote !== true) {
              setInfo({ status: 'local' });
              rwSetContext({ remote: false, sessionId: sessionId, cwd: cwd });
              return;
            }
            setInfo({ status: 'ready', value: value });
            // The file panel is also a context producer: the bottom dock must
            // appear even before the header probe settles (or if a host layout
            // change hides the header utilities seat).
            rwSetContext({
              remote: true, sessionId: sessionId, cwd: cwd,
              hostId: value.hostId || '', hostName: value.hostName || '',
              account: value.account || value.hostUser || '',
              hostAddress: value.hostAddress || '', hostPort: value.hostPort || 22,
              hostUser: value.hostUser || value.account || '',
              remotePath: value.remotePath || '',
              sshStatus: 'checking', sftpStatus: 'checking'
            });
            loadDir(gen, '', value);
          }, function (err) {
            if (cancelled || gen !== genRef.current) return;
            setInfo({
              status: 'error',
              kind: remoteErrorKindOf(err),
              error: remoteErrorText(err, t),
              detail: remoteErrorDetail(err)
            });
          });
        }
        connect();
        return function () { cancelled = true; if (timer) clearTimeout(timer); };
      }, [sessionId, cwd, tick]);

      React.useEffect(function () {
        if (!info || info.status !== 'ready' || !info.value || !info.value.hostId) return undefined;
        var hostId = info.value.hostId;
        var cancelled = false;
        var attempts = 0;
        var timer = null;
        setCaps(null);
        function probe() {
          if (cancelled) return;
          var ssh = getSsh();
          if (!ssh) {
            attempts += 1;
            if (attempts <= 20) timer = setTimeout(probe, 250);
            return;
          }
          Promise.resolve().then(function () { return ssh.probeRemoteCapabilities(hostId); }).then(function (result) {
            if (cancelled) return;
            var tools = result && Array.isArray(result.tools) ? result.tools : null;
            if (!tools) return;
            var next = { tools: tools };
            ['tar', 'zip', 'unzip', 'grep', 'diff', 'rsync', 'checksum', 'localRsync'].forEach(function (key) {
              next[key] = result[key] !== false;
            });
            next.channel = result.channel === 'exec' ? 'exec' : 'sftp';
            if (next.channel === 'exec') {
                    setAccess(function (previous) { return rfRechannelAccess(previous, 'sftp', 'exec'); });
              setTransfers(function (previous) {
                return previous.map(function (item) { return item.channel === 'sftp' ? Object.assign({}, item, { channel: 'exec' }) : item; });
              });
            }
            setCaps(next);
          }, function () { /* keep all capabilities on probe failure */ });
        }
        probe();
        return function () { cancelled = true; if (timer) clearTimeout(timer); };
      }, [info && info.status, info && info.value && info.value.hostId]);

      // Conversation file links navigate this panel through the tab's
      // navigation params (__rwOpen): open the seeded remote file once the
      // workspace root is known. installNativeFileRouting produces the seed;
      // the panel's own browsing never sets it, so this is a no-op for a panel
      // opened from the + menu.
      var seedHandledRef = React.useRef('');
      React.useEffect(function () {
        if (!visible || !info || info.status !== 'ready' || !info.value) return;
        var seed = rwSeedFromTab(props ? props.tab : undefined);
        if (!seed || seed.key === seedHandledRef.current) return;
        var rel = remoteRelForSeed(info.value.remotePath, seed.path);
        if (rel === null || rel === '') return;
        seedHandledRef.current = seed.key;
        openFile(rel, rel.indexOf('/') >= 0 ? rel.slice(rel.lastIndexOf('/') + 1) : rel, false, seed.line, true);
      }, [visible, info, props ? props.tab : undefined]);

      React.useEffect(function () {
        if (!caps || caps.grep !== false || !contentMode) return;
        setContentMode(false);
        setContentRes(null);
        setSearchNonce(searchNonce + 1);
      }, [caps && caps.grep, contentMode]);

      function toggleDir(rel) {
        var next = Object.assign({}, expanded);
        if (next[rel]) delete next[rel];
        else {
          next[rel] = true;
          if (!tree[rel] || tree[rel].status === 'error') loadDir(genRef.current, rel);
        }
        setExpanded(next);
      }

      function startInlineRename(target) {
        if (!target || !target.entry || inlineRenameBusyRef.current) return;
        inlineRenameBusyRef.current = false;
        setInlineEdit({ rel: target.rel, value: String(target.entry.name || ''), error: '', busy: false });
        setFocusedRel(target.rel);
        setSelected((function () { var next = {}; next[target.rel] = { rel: target.rel, entry: target.entry, path: target.path || remotePathFor(target.rel) }; return next; })());
      }
      function cancelInlineRename() {
        if (inlineRenameBusyRef.current) return;
        setInlineEdit(null);
      }
      async function submitInlineRename() {
        var edit = inlineEdit;
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!edit || !current || !ssh || edit.busy || inlineRenameBusyRef.current) return;
        var nextName = String(edit.value || '').trim();
        if (!remoteValidName(nextName)) {
          setInlineEdit(Object.assign({}, edit, { error: t('remoteFiles.renameInvalid'), busy: false }));
          return;
        }
        inlineRenameBusyRef.current = true;
        setInlineEdit(Object.assign({}, edit, { error: '', busy: true }));
        try {
          requireRemoteValue(
            await ssh.renameRemotePath(current.hostId, remotePathFor(edit.rel), nextName),
            t('remoteFiles.actionFailed'), 'sftp-rename',
          );
          setInlineEdit(null);
          clearSelection();
          refreshRemoteRel(edit.rel);
        } catch (err) {
          setInlineEdit(function (previous) {
            if (!previous || previous.rel !== edit.rel) return previous;
            return Object.assign({}, previous, { error: messageOf(err), busy: false });
          });
        } finally {
          inlineRenameBusyRef.current = false;
        }
      }
      function inlineEditRow(entry, childRel) {
        if (!inlineEdit || inlineEdit.rel !== childRel) return null;
        var busy = !!inlineEdit.busy;
        return React.createElement('span', {
          className: 'rw-inline-wrap',
          onClick: function (event) { event.stopPropagation(); },
          onBlur: function (event) {
            if (inlineRenameBusyRef.current) return;
            if (event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return;
            cancelInlineRename();
          },
          onKeyDown: function (event) {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              cancelInlineRename();
            }
          }
        },
          React.createElement('input', {
            className: 'rw-inline-input',
            value: inlineEdit.value,
            autoFocus: true,
            spellCheck: false,
            readOnly: busy,
            title: t('remoteFiles.renameInlineHint'),
            'aria-label': t('remoteFiles.renameHint'),
            'aria-busy': busy ? 'true' : 'false',
            onChange: function (event) { setInlineEdit(Object.assign({}, inlineEdit, { value: event.target.value, error: '' })); },
            onKeyDown: function (event) {
              event.stopPropagation();
              if (event.key === 'Enter') { event.preventDefault(); submitInlineRename(); }
              else if (event.key === 'Escape') { event.preventDefault(); cancelInlineRename(); }
            },
            onClick: function (event) { event.stopPropagation(); }
          }),
          inlineEdit.error ? React.createElement('span', {
            className: 'rw-inline-edit-error',
            title: inlineEdit.error,
            role: 'alert'
          }, inlineEdit.error) : React.createElement('span', { className: 'rw-inline-edit-hint' }, t('remoteFiles.renameInlineHint')));
      }
      function findEntryForRel(rel) {
        var parent = remoteParentRel(rel);
        var node = tree[parent];
        if (!node || !Array.isArray(node.entries)) return null;
        var name = rel.indexOf('/') >= 0 ? rel.slice(rel.lastIndexOf('/') + 1) : rel;
        for (var i = 0; i < node.entries.length; i += 1) if (node.entries[i].name === name) return node.entries[i];
        return null;
      }
      function focusRel(rel) {
        setFocusedRel(rel);
        var node = document.querySelector('[data-rel="' + (window.CSS && CSS.escape ? CSS.escape(rel) : rel) + '"]');
        if (node && node.focus) node.focus();
      }
      function handleRemoteKeyDown(event) {
        var target = event.target;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
        if (target && typeof target.closest === 'function' && target.closest('button')) return;
        var rows = Array.prototype.slice.call(document.querySelectorAll('.rw-tree .rw-row'));
        var rels = rows.map(function (row) { return row.getAttribute('data-rel') || ''; });
        var currentRel = focusedRel || (selectedList()[0] && selectedList()[0].rel) || '';
        var currentIndex = rels.indexOf(currentRel);
        var mod = event.metaKey || event.ctrlKey;
        if (mod && event.key.toLowerCase() === 'f') { event.preventDefault(); if (searchInputRef.current) searchInputRef.current.focus(); return; }
        if (mod && event.key.toLowerCase() === 'l') { event.preventDefault(); startPathEdit(); return; }
        if (mod && event.key === 'ArrowUp') { event.preventDefault(); goUp(); return; }
        if (mod && event.key === '[') { event.preventDefault(); goBack(); return; }
        if (mod && event.key === ']') { event.preventDefault(); goForward(); return; }
        if (mod && event.shiftKey && event.key.toLowerCase() === 'n') {
          event.preventDefault();
          openCreateDialog('new-folder', viewMode === 'tree' ? '' : normalizeRel(currentDir));
          return;
        }
        if (event.shiftKey && event.key === 'F10') {
          var menuItem = selectedList()[0];
          if (!menuItem) return;
          var menuNode = document.querySelector('[data-rel="' + (window.CSS && CSS.escape ? CSS.escape(menuItem.rel) : menuItem.rel) + '"]');
          if (!menuNode) return;
          var menuRect = menuNode.getBoundingClientRect();
          event.preventDefault();
          openRemoteContextMenu({
            clientX: menuRect.left + 16,
            clientY: menuRect.bottom - 2,
            preventDefault: function () {},
            stopPropagation: function () {}
          }, menuItem.entry, menuItem.rel);
          return;
        }
        if (mod && event.key.toLowerCase() === 'c') { event.preventDefault(); if (selectedList().length > 0) clipboardForSelection(false); return; }
        if (mod && event.key.toLowerCase() === 'x') { event.preventDefault(); if (selectedList().length > 0) clipboardForSelection(true); return; }
        if (mod && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteClipboard(''); return; }
        if (mod && event.key.toLowerCase() === 'i') {
          var infoItem = selectedList()[0];
          if (infoItem) { event.preventDefault(); openRemoteDialog('details', infoItem); }
          return;
        }
        if (mod && event.shiftKey && (event.key === '.' || event.key === '>' || event.code === 'Period')) {
          event.preventDefault();
          var hiddenNext = !showHidden;
          setShowHidden(hiddenNext);
          try { window.localStorage.setItem('dsh-rw-show-hidden', hiddenNext ? '1' : '0'); } catch (e) {}
          return;
        }
        if (mod && event.key.toLowerCase() === 'a') {
          event.preventDefault();
          var next = {};
          rows.forEach(function (row) {
            var rel = row.getAttribute('data-rel') || '';
            var entry = findEntryForRel(rel);
            if (entry) next[rel] = { rel: rel, entry: entry, path: remotePathFor(rel) };
          });
          setSelected(next);
          return;
        }
        if (event.key === 'Escape') {
          if (inlineEdit) { cancelInlineRename(); return; }
          if (query) { clearSearch(); return; }
          if (selectedList().length > 0) { clearSelection(); return; }
          return;
        }
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (rows.length === 0) return;
          var nextIndex = currentIndex < 0 ? 0 : currentIndex + (event.key === 'ArrowDown' ? 1 : -1);
          nextIndex = Math.max(0, Math.min(rows.length - 1, nextIndex));
          var rel = rels[nextIndex];
          var entry = findEntryForRel(rel);
          if (entry) { selectOnly(entry, rel); focusRel(rel); }
          return;
        }
        if (event.key === 'F2') {
          event.preventDefault();
          var item = selectedList()[0];
          if (item) startInlineRename(item);
          return;
        }
        if (event.key === 'Delete' || event.key === 'Backspace') {
          if (selectedList().length === 0) return;
          event.preventDefault();
          openDeleteDialog(selectedList());
          return;
        }
        if (event.key === 'Enter') {
          var openItem = selectedList()[0];
          if (!openItem) return;
          event.preventDefault();
          if (openItem.entry && openItem.entry.type === 'dir') {
            if (viewMode === 'tree') toggleDir(openItem.rel); else navigateTo(openItem.rel);
          } else if (openItem.entry) openFile(openItem.rel, openItem.entry.name);
          return;
        }
        if (event.key === ' ') {
          var lookItem = selectedList()[0];
          if (!lookItem || !lookItem.entry || lookItem.entry.type === 'dir') return;
          if (event.repeat) return;
          event.preventDefault();
          event.stopPropagation();
          quickLookOpenedAtRef.current = Date.now();
          openFile(lookItem.rel, lookItem.entry.name, true);
        }
      }

      async function startEditingPreview(preview) {
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh || !preview) return;
        try {
          var st = unwrapRemoteResponse(await ssh.statRemote(current.hostId, preview.remotePath));
          if (!st || st.type !== 'file') throw new Error(t('remoteFiles.error'));
          if (typeof st.size === 'number' && st.size > 2 * 1024 * 1024) throw new Error('file is too large to edit (2 MiB limit)');
          setPreview(Object.assign({}, preview, {
            editing: true, draft: preview.text || '', editMtime: st.mtime, editSize: st.size, editError: ''
          }));
        } catch (err) {
          setPreview(Object.assign({}, preview, { editError: messageOf(err), editing: false }));
        }
      }
      function savePreviewDraftAsLocal(preview) {
        try {
          var name = String((preview && preview.name) || 'untitled') + '.local';
          var blob = new Blob([String((preview && preview.draft) || '')], { type: 'text/plain;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = name;
          anchor.style.display = 'none';
          document.body.appendChild(anchor);
          anchor.click();
          document.body.removeChild(anchor);
          setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { /* noop */ } }, 1000);
          setPreview(Object.assign({}, preview, { editFeedback: t('remoteFiles.saveAsHint') }));
        } catch (err) {
          setPreview(Object.assign({}, preview, { editError: messageOf(err) }));
        }
      }
      async function saveEditingPreview(preview) {
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh || !preview) return;
        var request = requestContext(current, preview.rel, 'replace', {
          path: preview.remotePath, entry: entryForRel(preview.rel),
        });
        try {
          var result = unwrapRemoteResponse(await ssh.writeRemoteText(
            current.hostId, preview.remotePath, preview.draft || '', preview.editMtime, preview.editSize
          ));
          if (!result) throw gatewayError({ ok: false }, t('remoteFiles.actionFailed'));
          rfNoteRemoteSuccess(request);
          var text = String(preview.draft || '');
          setPreview({
            rel: preview.rel, name: preview.name, remotePath: preview.remotePath,
            status: 'ready', text: text, lines: text === '' ? 0 : text.split('\n').length,
            eof: true, bytes: result.size, mtime: result.mtime, editing: false, editError: '',
            editUnconfirmed: false, editVerifying: false, editFeedback: ''
          });
          refreshRemoteRel(preview.rel);
        } catch (err) {
          var descriptor = rfRememberError(request, rfStructuredError(err, Object.assign({}, request, {
            stage: (err && err.stage) || 'write-text',
          }), t));
          // writeFileAtomic moves the previous file aside and restores it before
          // reporting, so the original is preserved; "Save as" gives the user a
          // way to keep the draft locally.
          setPreview(Object.assign({}, preview, {
            editError: descriptor.message,
            editErrorKind: descriptor.kind,
            editErrorDetail: descriptor.detail,
            editStructured: descriptor,
            editErrorLabel: descriptor.phase === 'rename' ? t('remoteFiles.copyStageReplace') : t('remoteFiles.editSaveFailed'),
            editUnconfirmed: descriptor.kind === 'connection' || descriptor.kind === 'timeout',
            editVerifying: false,
          }));
        }
      }
      async function verifyAndSaveEditingPreview(preview) {
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh || !preview) return;
        setPreview(Object.assign({}, preview, { editVerifying: true, editError: '', editFeedback: t('remoteFiles.verifyingWrite') }));
        try {
          var st = unwrapRemoteResponse(await ssh.statRemote(current.hostId, preview.remotePath));
          if (!st) {
            // The file vanished; let the normal save path report that instead of
            // silently recreating it.
            await saveEditingPreview(preview);
            return;
          }
          var page = unwrapRemoteResponse(await ssh.readRemoteText(current.hostId, preview.remotePath, 1, 5000));
          if (page && String(page.text) === String(preview.draft || '')) {
            clearAccessNote(preview.rel);
            var text = String(preview.draft || '');
            setPreview({
              rel: preview.rel, name: preview.name, remotePath: preview.remotePath,
              status: 'ready', text: text, lines: text === '' ? 0 : text.split('\n').length,
              eof: true, bytes: st.size, mtime: st.mtime, editing: false,
              editError: '', editUnconfirmed: false, editVerifying: false,
              editFeedback: t('remoteFiles.writeAlreadySaved'),
            });
            refreshRemoteRel(preview.rel, true);
            return;
          }
          // The server content is not our draft: do not clobber it automatically.
          setPreview(Object.assign({}, preview, {
            editVerifying: false, editUnconfirmed: true,
            editError: t('remoteFiles.writeUnknownDifferent'), editFeedback: '',
          }));
        } catch (err) {
          var descriptor = rfStructuredError(err, requestContext(current, preview.rel, 'replace', {
            path: preview.remotePath, entry: entryForRel(preview.rel),
          }), t);
          setPreview(Object.assign({}, preview, {
            editVerifying: false, editUnconfirmed: true,
            editError: descriptor.message, editDetail: descriptor.detail, editFeedback: '',
          }));
        }
      }

      function renderPreviewBody(preview) {
        if (preview.status === 'office') return renderOfficeConverting(preview);
        if (preview.media === 'image' && preview.url) {
          return React.createElement('div', { className: 'rw-media' },
            React.createElement('img', { src: preview.url, alt: preview.name, draggable: false }));
        }
        if (preview.media === 'pdf' && preview.url) {
          // The iframe must stay a direct flex child of the preview column: the
          // centering media row would collapse its height to the iframe default.
          return React.createElement(React.Fragment, null,
            React.createElement('iframe', { className: 'rw-media-pdf', src: preview.url, title: preview.name }),
            preview.missingFonts && preview.missingFonts.length
              ? React.createElement('div', { className: 'rw-note' },
                t('remoteFiles.officeMissingFonts', { fonts: preview.missingFonts.slice(0, 6).join(', ') }))
              : null);
        }
        var bar = null;
        if (!preview.media) {
          if (preview.editing) {
            bar = React.createElement('div', { className: 'rw-editbar' },
              React.createElement('textarea', {
                className: 'rw-editor', value: preview.draft || '',
                spellCheck: false, autoFocus: true,
                onChange: function (event) { setPreview(Object.assign({}, preview, { draft: event.target.value })); },
                onKeyDown: function (event) {
                  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
                    event.preventDefault();
                    if (preview.editUnconfirmed) verifyAndSaveEditingPreview(preview);
                    else saveEditingPreview(preview);
                  }
                }
              }),
              preview.editError ? React.createElement('div', { className: 'rw-dialog-error', role: 'alert' },
                React.createElement('strong', null, (preview.editErrorLabel || t('remoteFiles.editSaveFailed')) + ': ' + preview.editError),
                preview.editErrorKind === 'permission' ? React.createElement('div', { className: 'rw-dialog-hint' }, t('remoteFiles.saveAsHint')) : null,
                preview.editUnconfirmed ? React.createElement('div', { className: 'rw-dialog-hint' }, t('remoteFiles.saveUnconfirmedHint')) : null) : null,
              preview.editFeedback ? React.createElement('div', { className: 'rw-dialog-hint' }, preview.editFeedback) : null,
              React.createElement('div', { className: 'rw-edit-actions' },
                React.createElement('button', {
                  type: 'button', className: 'rw-toolbar-btn', disabled: !!preview.editVerifying,
                  onClick: function () { if (preview.editUnconfirmed) verifyAndSaveEditingPreview(preview); else saveEditingPreview(preview); }
                }, preview.editUnconfirmed ? t('remoteFiles.verifyAndRetry') : t('remoteFiles.save')),
                preview.editError ? React.createElement('button', {
                  type: 'button', className: 'rw-toolbar-btn',
                  title: t('remoteFiles.saveAsHint'),
                  onClick: function () { savePreviewDraftAsLocal(preview); }
                }, t('remoteFiles.saveAs')) : null,
                React.createElement('button', { type: 'button', className: 'rw-toolbar-btn', onClick: function () { setPreview(Object.assign({}, preview, { editing: false, editError: '', editFeedback: '', editUnconfirmed: false, editVerifying: false })); } }, t('remoteFiles.cancel'))));
          } else {
            bar = React.createElement('div', { className: 'rw-editbar' },
              React.createElement('button', {
                type: 'button', className: 'rw-toolbar-btn', disabled: !preview.eof,
                onClick: function () { startEditingPreview(preview); }
              }, '编辑'),
              preview.eof === false ? React.createElement('span', { className: 'rw-note' }, t('remoteFiles.renderTruncated', { count: preview.lines })) : null,
              preview.editError ? React.createElement('span', { className: 'rw-dialog-error' }, preview.editError) : null);
          }
        }
        return React.createElement(React.Fragment, null, bar, preview.editing ? null
          : (preview.tableDelimiter ? renderTablePreview(preview) : renderViewer(preview)));
      }

      function renderViewer(preview) {
        var remotePath = preview.remotePath || joinRemotePath(
          infoRef.current && infoRef.current.value ? infoRef.current.value.remotePath : '',
          preview.rel
        );
        var plain = React.createElement('pre', { className: 'rw-preview', ref: previewLineRef }, remoteNumberedText(preview));
        // A line target (search result / reference) keeps the numbered text so
        // the landing line can be scrolled to and highlighted.
        if (preview.line > 0) return plain;
        var content = String(preview.text || '');
        // Markdown renders as Markdown; every other text file (code, logs, HTML
        // source, ...) goes through the same renderer inside a code fence — the
        // code-block view this panel has always shown.
        if (!rfIsMarkdown(remotePath)) content = rfCodeFenceFor(remotePath, content);
        return React.createElement(RemoteViewerBoundary, {
          key: preview.rel + ':' + viewerAttempt,
          fallback: React.createElement('div', { className: 'rw-viewer-fallback' },
            React.createElement(RemoteInlineError, {
              t: t,
              message: t('remoteFiles.renderFallback'),
              onRetry: function () { setViewerAttempt(viewerAttempt + 1); }
            }),
            plain)
        },
          React.createElement('div', { className: 'rw-better' },
            React.createElement(MarkdownText, { text: content, omitHtml: true, labels: mdLabels })));
      }

      function entryForRel(rel) {
        var parent = rel.indexOf('/') >= 0 ? rel.slice(0, rel.lastIndexOf('/')) : '';
        var node = viewMode === 'tree' ? tree[parent] : tree[currentDir];
        if (!node || !Array.isArray(node.entries)) return null;
        var base = rel.indexOf('/') >= 0 ? rel.slice(rel.lastIndexOf('/') + 1) : rel;
        for (var i = 0; i < node.entries.length; i += 1) {
          if (node.entries[i] && node.entries[i].name === base) return node.entries[i];
        }
        return null;
      }
      /** Cache key for a converted PDF: the same path at a new size/mtime is a new document. */
      function officeCacheKey(remotePath, entry) {
        var size = entry && typeof entry.size === 'number' ? entry.size : '';
        var mtime = entry && entry.mtime != null ? entry.mtime : '';
        return remotePath + '|' + size + '|' + mtime;
      }
      function startOfficePreview(rel, name, remotePath, quickLook, line, entry) {
        if (officeAbortRef.current) {
          try { officeAbortRef.current.abort(); } catch (e) { /* noop */ }
          officeAbortRef.current = null;
        }
        var bytes = entry && typeof entry.size === 'number' ? entry.size : 0;
        var base = {
          rel: rel, name: name, remotePath: remotePath, media: null,
          quickLook: !!quickLook, line: line || 0, bytes: bytes,
          officeExt: sshPathExtension(remotePath)
        };
        var office = getOfficeKit();
        if (!office || typeof office.render !== 'function' || !sessionId) {
          setPreview(Object.assign({}, base, { status: 'office' }));
          setPreview(Object.assign({}, base, {
            status: 'error', kind: 'other', officeFailure: true,
            error: t('remoteFiles.officeUnavailable'), detail: ''
          }));
          return true;
        }
        var cacheKey = officeCacheKey(remotePath, entry);
        var cached = officeCacheRef.current.get(cacheKey);
        if (cached) {
          setPreview(Object.assign({}, base, {
            status: 'ready', media: 'pdf', url: cached.url, converted: true,
            missingFonts: cached.missingFonts || [], bytes: cached.bytes || bytes
          }));
          return true;
        }
        if (bytes > 50 * 1024 * 1024) {
          setPreview(Object.assign({}, base, { status: 'office' }));
          setPreview(Object.assign({}, base, {
            status: 'error', kind: 'other', officeFailure: true,
            error: t('remoteFiles.officeTooLarge'), detail: ''
          }));
          return true;
        }
        setPreview(Object.assign({}, base, { status: 'office' }));
        var controller = new AbortController();
        officeAbortRef.current = controller;
        var gen = genRef.current;
        Promise.resolve().then(function () {
          // The Host resolves this against the Session workspace root, exactly
          // like DSH's own document preview: the returned absolutePath is then
          // the placeholder path the host fs bridge serves over SFTP.
          return office.render(sessionId, rel, 'foreground', controller.signal);
        }).then(function (result) {
          if (controller.signal.aborted || gen !== genRef.current) return;
          officeAbortRef.current = null;
          var pdf = rwOfficeResultPdf(result);
          if (!pdf) {
            var failure = result && result.ok === false && result.error ? result.error : null;
            var failureKey = failure ? rwOfficeFailureKey(failure) : 'remoteFiles.officeFailed';
            if (!failure && result && result.ok === true && result.value
              && typeof result.value.bytes === 'number' && result.value.bytes > 64 * 1024 * 1024) {
              failureKey = 'remoteFiles.officeTooLarge';
            }
            setPreview(Object.assign({}, base, {
              status: 'error', kind: 'other', officeFailure: true,
              error: t(failureKey),
              detail: failure ? ((failure.code || '') + (failure.message ? ': ' + failure.message : '')) : ''
            }));
            return;
          }
          var blob = new Blob([pdf], { type: 'application/pdf' });
          var url = URL.createObjectURL(blob);
          var missingFonts = result.value && Array.isArray(result.value.missingFonts) ? result.value.missingFonts : [];
          var cache = officeCacheRef.current;
          cache.set(cacheKey, { url: url, bytes: pdf.byteLength, missingFonts: missingFonts });
          while (cache.size > 3) {
            var oldestKey = cache.keys().next().value;
            var oldest = cache.get(oldestKey);
            cache.delete(oldestKey);
            if (oldest && oldest.url && oldestKey !== cacheKey) {
              try { URL.revokeObjectURL(oldest.url); } catch (e) { /* noop */ }
            }
          }
          setPreview(Object.assign({}, base, {
            status: 'ready', media: 'pdf', url: url, converted: true,
            missingFonts: missingFonts, bytes: pdf.byteLength
          }));
        }, function (err) {
          if (controller.signal.aborted || gen !== genRef.current) return;
          officeAbortRef.current = null;
          setPreview(Object.assign({}, base, {
            status: 'error', kind: 'other', officeFailure: true,
            error: t('remoteFiles.officeFailed'),
            detail: err && err.message ? String(err.message) : ''
          }));
        });
        return true;
      }

      /** The "converting" body: the same shimmer skeleton every other preview shows. */
      function renderOfficeConverting(preview) {
        return React.createElement(RemotePreviewLoading, {
          t: t,
          bytes: preview.bytes,
          name: preview.name,
          kind: rwSkeletonKind(preview.name, null)
        });
      }

      /** The failure body for a conversion that never produced a PDF. */
      function renderOfficeFailure(preview) {
        var actions = [
          {
            label: t('remoteFiles.officeRetry'), variant: 'primary',
            onClick: function () {
              officeCacheRef.current.delete(officeCacheKey(preview.remotePath, entryForRel(preview.rel)));
              openFile(preview.rel, preview.name, preview.quickLook, preview.line, true);
            }
          }
        ];
        if (!preview.quickLook) actions.push({ label: t('remoteFiles.backToDir'), onClick: function () { setPreview(null); } });
        return React.createElement(RemoteStateView, {
          kind: 'empty', t: t, alert: true,
          title: t('remoteFiles.officeFailedTitle'),
          description: preview.error || t('remoteFiles.officeFailed'),
          detail: preview.detail || '',
          context: { path: preview.remotePath },
          actions: actions
        });
      }

      /** The terminal page for types the panel will never preview. */
      function renderUnsupportedPage(preview, options) {
        var opts = options || {};
        var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value) || {};
        var account = value.account || value.hostUser || '';
        var rows = [
          { key: 'account', label: t('remoteFiles.accountLabel'), value: account || '—', mono: true },
          { key: 'path', label: t('remoteFiles.pathLabel'), value: preview.remotePath || '', mono: true },
          { key: 'channel', label: t('remoteFiles.channel'), value: remoteChannelLabel(), mono: true }
        ];
        var actions = [{
          label: t('remoteFiles.menuDownload'),
          variant: 'primary',
          onClick: function () { downloadEntry(entryForRel(preview.rel), preview.rel); }
        }];
        actions.push(opts.quickLook
          ? { label: t('remoteFiles.close'), onClick: function () { setPreview(null); } }
          : { label: t('remoteFiles.backToDir'), onClick: function () { setPreview(null); } });
        return React.createElement(RemoteAccessView, {
          t: t,
          variant: 'permission',
          compact: !opts.quickLook,
          alert: false,
          title: t('remoteFiles.previewUnsupportedTitle'),
          description: t('remoteFiles.previewUnsupportedDesc'),
          rows: rows,
          actions: actions
        });
      }

      /** Render delimited text as a bounded table; the edit bar still edits the raw text. */
      function renderTablePreview(preview) {
        var parsed = rwParseDelimited(preview.text, preview.tableDelimiter);
        if (parsed.header.length === 0 && parsed.rows.length === 0) {
          return React.createElement(RemoteStateView, {
            kind: 'empty', t: t,
            title: t('remoteFiles.csvEmpty'),
            context: { path: preview.remotePath }
          });
        }
        var columns = parsed.header.length;
        parsed.rows.forEach(function (row) { columns = Math.max(columns, row.length); });
        columns = Math.min(columns, RW_CSV_MAX_COLS);
        var headCells = [];
        for (var c = 0; c < columns; c += 1) {
          headCells.push(React.createElement('th', { key: 'h' + c, title: parsed.header[c] || '' }, parsed.header[c] != null ? parsed.header[c] : ''));
        }
        var bodyRows = parsed.rows.map(function (row, r) {
          var cells = [];
          for (var i = 0; i < columns; i += 1) {
            cells.push(React.createElement('td', { key: 'c' + i, title: row[i] == null ? '' : String(row[i]) }, row[i] != null ? row[i] : ''));
          }
          return React.createElement('tr', { key: 'r' + r }, cells);
        });
        return React.createElement('div', { className: 'rw-csv-wrap' },
          React.createElement('table', { className: 'rw-csv-table' },
            React.createElement('thead', null, React.createElement('tr', null, headCells)),
            React.createElement('tbody', null, bodyRows)),
          parsed.truncated ? React.createElement('div', { className: 'rw-note' }, t('remoteFiles.csvTruncated')) : null);
      }

      function openFile(rel, name, quickLook, line, force) {
        if (quickLook) quickLookOpenedAtRef.current = Date.now();
        var current = infoRef.current && infoRef.current.value;
        var ssh = getSsh();
        if (!current || !ssh) return;
        var remotePath = joinRemotePath(current.remotePath, rel);
        var gen = genRef.current;
        var media = remoteMediaKind(name);
        var entry = entryForRel(rel);
        var request = requestContext(current, rel, 'read', { path: remotePath, entry: entry });
        setHoveredRel('');
        setInspector(null);
        var plan = rwPreviewPlan(name, media);
        // Binary Office documents are converted to PDF by DSH's authorized Host
        // Remote and rendered with the panel's own PDF viewer. When that Remote
        // is unavailable the panel says so; it never opens a native preview tab.
        if (plan.load === 'office') {
          startOfficePreview(rel, name, remotePath, quickLook, line, entry);
          return;
        }
        if (plan.load === 'none') {
          // Known non-previewable type: never read it just to fail. The page
          // still offers Download so the file can be opened locally.
          setPreview({
            rel: rel, name: name, remotePath: remotePath, status: 'unsupported',
            kind: 'unsupported', planKind: plan.kind, media: null,
            bytes: entry && typeof entry.size === 'number' ? entry.size : 0,
            quickLook: !!quickLook, line: line || 0, structured: null
          });
          return;
        }
        var tableDelimiter = rwTableDelimiter(name);
        setPreview({
          rel: rel, name: name, remotePath: remotePath, status: 'loading', media: media,
          bytes: entry && typeof entry.size === 'number' ? entry.size : 0,
          quickLook: !!quickLook, line: line || 0, structured: null,
        });
        // The list item stays selected and visible: a denied preview only replaces
        // the preview pane. A repeated open within the TTL shows the recorded
        // failure; the retry button passes force:true and sends a new request.
        if (!force) {
          var cached = rfCachedError(request);
          if (cached) {
            noteAccessDenied(rel, cached);
            setPreview({
              rel: rel, name: name, remotePath: remotePath, status: 'error',
              kind: remoteErrorKindOf(new Error(cached.message)), error: cached.message, detail: cached.detail,
              structured: cached, entry: entry, media: media, quickLook: !!quickLook, line: line || 0
            });
            return;
          }
        } else {
          rfInvalidateErrors({ path: remotePath, operation: 'read' });
        }
        function failed(err, stage, contextPatch) {
          if (gen !== genRef.current) return;
          var descriptor = rfStructuredError(err, Object.assign({}, request, contextPatch || {}, {
            stage: stage || (err && err.stage) || 'sftp-open-file',
          }), t);
          rfRememberError(request, descriptor);
          noteAccessDenied(rel, descriptor);
          setPreview({
            rel: rel, name: name, remotePath: remotePath, status: 'error',
            kind: remoteErrorKindOf(err), error: descriptor.message, detail: descriptor.detail,
            structured: descriptor, entry: entry, media: media, quickLook: !!quickLook, line: line || 0
          });
        }
        if (media) {
          (async function () {
            if (mediaAbortRef.current) {
              try { mediaAbortRef.current.abort(); } catch (e) { /* noop */ }
            }
            var controller = new AbortController();
            mediaAbortRef.current = controller;
            try {
              var st = unwrapRemoteResponse(await ssh.statRemote(current.hostId, remotePath));
              var size = st && typeof st.size === 'number' ? st.size : 0;
              if (size > 32 * 1024 * 1024) throw new Error('file is too large to preview (32 MiB limit)');
              var response = await fetch(remoteTransferRoute('download') + '?hostId=' + encodeURIComponent(current.hostId) + '&remotePath=' + encodeURIComponent(remotePath), { signal: controller.signal });
              if (!response.ok) throw await readTransferFailure(response, 'preview failed');
              var rawBlob = await response.blob();
              if (gen !== genRef.current || controller.signal.aborted) return;
              var mime = remoteMediaMime(media, name);
              var blob = mime ? rawBlob.slice(0, rawBlob.size, mime) : rawBlob;
              rfNoteRemoteSuccess(request);
              clearAccessNote(rel);
              if (mediaUrlRef.current) { try { URL.revokeObjectURL(mediaUrlRef.current); } catch (e) {} }
              var url = URL.createObjectURL(blob);
              mediaUrlRef.current = url;
              setPreview({ rel: rel, name: name, remotePath: remotePath, status: 'ready', media: media, url: url, bytes: size, quickLook: !!quickLook, line: line || 0 });
            } catch (err) {
              if ((err && err.name === 'AbortError') || controller.signal.aborted) return;
              if (gen !== genRef.current) return;
              failed(err, (err && err.stage) || 'download', { operation: 'download', channel: remoteChannel(), httpStatus: err && err.status });
            } finally {
              if (mediaAbortRef.current === controller) mediaAbortRef.current = null;
            }
          })();
          return;
        }
        function done(page) {
          if (gen !== genRef.current) return;
          rfNoteRemoteSuccess(request);
          clearAccessNote(rel);
          setPreview({
            rel: rel, name: name, remotePath: remotePath, status: 'ready',
            text: page.text, lines: page.lines, eof: page.eof, bytes: page.bytes,
            quickLook: !!quickLook, line: line || 0, tableDelimiter: tableDelimiter || void 0
          });
        }
        function attempt(limit) {
          return Promise.resolve(ssh.readRemoteText(current.hostId, remotePath, 1, limit)).then(function (response) {
            var page = unwrapRemoteResponse(response);
            if (!page) { failed(gatewayError(response, t('remoteFiles.error')), 'read-text'); return; }
            done(page);
          }, function (err) {
            var message = messageOf(err);
            if (limit > 500 && /too-large|exceed/i.test(message)) return attempt(500);
            failed(err, 'read-text');
            return undefined;
          });
        }
        attempt(5000).catch(function (err) { failed(err, 'read-text'); });
      }

      function renderParentRow(rel, depth) {
        if (viewMode === 'tree' || rel === '') return null;
        return React.createElement('span', {
          className: 'rw-row rw-parent-row',
          key: 'parent-row',
          role: 'option',
          'aria-selected': false,
          tabIndex: 0,
          title: t('remoteFiles.up'),
          onDoubleClick: goUp,
          onKeyDown: function (event) {
            if (event.key === 'Enter') { event.preventDefault(); goUp(); }
          }
        },
          React.createElement('span', { className: 'rw-name-cell', style: { paddingLeft: (depth * 14) + 'px' } },
            React.createElement('span', { className: 'rw-chevron' }),
            React.createElement('span', { className: 'rw-icon' }, React.createElement(IconFolderCloseRegular, { size: 14 })),
            React.createElement('span', { className: 'rw-name' }, '..')),
          React.createElement('span', { className: 'rw-size' }, '—'),
          React.createElement('span', { className: 'rw-date' }, '—'),
          React.createElement('span', { className: 'rw-perm-col' }, '—'),
          React.createElement('span', { className: 'rw-owner-col' }, '—'));
      }

      function renderEntries(rel, depth) {
        var node = tree[rel];
        if (!node || node.status === 'loading') {
          return React.createElement(RemoteInlineLoading, {
            t: t, style: { paddingLeft: (8 + depth * 14) + 'px' }
          });
        }
        if (node.status === 'error') {
          var valueForNode = infoRef.current && infoRef.current.value;
          var absoluteForNode = valueForNode ? joinRemotePath(valueForNode.remotePath, rel) : rel;
          var structuredForNode = node.structured || null;
          var listOutcome = structuredForNode ? rfAccessOutcome(structuredForNode) : 'other';
          var dirStateForNode = valueForNode ? directoryStateFor(absoluteForNode, valueForNode) : 'unconfirmed';
          var nodeMessage = node.error || t('remoteFiles.error');
          var nodeNote = t('remoteFiles.channel') + ': ' + remoteChannelLabel();
          var nodeActions = [];
          if (listOutcome === 'denied' || listOutcome === 'unsupported') {
            var writeEvidence = accessFor('write', absoluteForNode);
            nodeNote = t('remoteFiles.channel') + ': ' + remoteChannelLabel()
              + ' · ' + t('remoteFiles.writeEvidence') + ': ' + accessEvidenceLabel(writeEvidence.status)
              + (writeEvidence.code ? ' · ' + writeEvidence.code : '');
            nodeMessage = dirStateForNode === 'restricted'
              ? t('remoteFiles.accessRestrictedTitle')
              : dirStateForNode === 'unsupported'
                ? t('remoteFiles.channelUnsupportedTitle')
                : dirStateForNode === 'delivery'
                  ? t('remoteFiles.deliveryBadge')
                  : t('remoteFiles.noBrowseTitle');
            if (rfChildDirectoryMode(dirStateForNode) === 'delivery-panel') {
              // Confirmed delivery child: render the same full panel as the
              // top-level directory, reusing path/name/upload handling.
              return React.createElement('div', {
                className: 'rw-tree-delivery',
                key: 'delivery-panel:' + rel,
                style: { paddingLeft: (depth * 14) + 'px' }
              }, renderNoBrowse(rel, node));
            }
            if (dirStateForNode === 'no-browse') {
              nodeActions.push({
                label: t('remoteFiles.uploadHere'),
                onClick: function () {
                  // Child-tree delivery uses the same exclusive upload route as
                  // the top-level delivery panel.
                  deliveryPendingRef.current = { rel: rel };
                  if (deliveryFileInputRef.current) deliveryFileInputRef.current.click();
                }
              });
              nodeActions.push({
                label: t('remoteFiles.deliveryConfirm'),
                onClick: function () {
                  markDeliveryDir(valueForNode.hostId, absoluteForNode, 'confirmed');
                }
              });
            }
          } else if (structuredForNode) {
            // Generic SFTP Failure, connection/timeout and not-found keep their
            // own feedback; they are not confirmed permission denials.
            nodeMessage = structuredForNode.kind === 'sftp-failure'
              ? t('remoteFiles.sftpFailureTitle')
              : structuredForNode.kind === 'connection' || structuredForNode.kind === 'timeout'
                ? t('remoteFiles.connectionLostTitle')
                : structuredForNode.kind === 'not-found'
                  ? t('remoteFiles.fileNotFoundTitle')
                  : nodeMessage;
          }
          return React.createElement(RemoteInlineError, {
            t: t,
            message: nodeMessage,
            detail: node.detail,
            note: nodeNote,
            retryLabel: t('remoteFiles.reload'),
            extraActions: nodeActions,
            style: { paddingLeft: (8 + depth * 14) + 'px' },
            onRetry: function () { loadDir(genRef.current, rel, undefined, { force: true }); }
          });
        }
        if (!node.entries || node.entries.length === 0) {
          var emptyRows = [];
          var parentForEmpty = renderParentRow(rel, depth);
          if (parentForEmpty) emptyRows.push(parentForEmpty);
          emptyRows.push(React.createElement(RemoteInlineEmpty, {
            key: 'empty',
            t: t,
            mode: viewMode === 'tree' ? 'tree' : 'list',
            style: { paddingLeft: (8 + depth * 14) + 'px' }
          }));
          return emptyRows;
        }
        var rootValue = infoRef.current && infoRef.current.value;
        var visibleEntries = node.entries.filter(function (entry) { return showHidden || String(entry.name || '').charAt(0) !== '.'; });
        var parentRow = renderParentRow(rel, depth);
        var mappedRows = sortRemoteEntries(visibleEntries, sort).map(function (entry, entryIndex) {
          var childRel = rel ? rel + '/' + entry.name : entry.name;
          var isDir = entry.type === 'dir';
          var isList = viewMode !== 'tree';
          var isOpen = !isList && !!expanded[childRel];
          var remotePath = rootValue ? joinRemotePath(rootValue.remotePath, childRel) : childRel;
          var icon = remoteEntryIcon(remotePath, isDir);
          var target = entry.target || '';
          var permissions = entry.permissions || '';
          var owner = remoteOwnerText(entry);
          var ownerName = remoteOwnerName(entry);
          var octalMode = remoteOctalMode(entry);
          var relative = remoteColumnTime(entry.mtime) || '—';
          var sizeText = isDir ? '—' : (entry.size != null ? remoteLineCount(entry) : '');
          var showMeta = detailed && (permissions !== '' || owner !== '' || relative !== '');
          var dirState = isDir && rootValue ? directoryStateFor(remotePath, rootValue) : '';
          var dirBadge = null;
          if (dirState === 'delivery') {
            dirBadge = React.createElement('span', { className: 'rw-delivery-badge', title: t('remoteFiles.deliveryHint') }, t('remoteFiles.deliveryBadge'));
          } else if (dirState === 'read-only') {
            dirBadge = React.createElement('span', {
              className: 'rw-access-badge warn',
              title: t('remoteFiles.folderReadOnlyHint', { code: accessFor('write', remotePath).code || '—' })
            }, t('remoteFiles.folderReadOnly'));
          } else if (dirState === 'restricted') {
            dirBadge = React.createElement('span', { className: 'rw-access-badge warn', title: t('remoteFiles.folderRestrictedHint') }, t('remoteFiles.folderRestricted'));
          } else if (dirState === 'no-browse') {
            dirBadge = React.createElement('span', { className: 'rw-access-badge', title: t('remoteFiles.noBrowseDesc') }, t('remoteFiles.folderNoBrowse'));
          } else if (dirState === 'unsupported') {
            dirBadge = React.createElement('span', { className: 'rw-access-badge warn', title: t('remoteFiles.channelUnsupportedDesc') }, t('remoteFiles.folderChannelUnsupported'));
          }
          var readState = !isDir ? accessFor('read', remotePath) : { status: 'unconfirmed' };
          var accessBadge = readState.status === 'denied'
            ? React.createElement('span', {
              className: 'rw-access-badge warn',
              title: t('remoteFiles.details') + ': ' + (readState.code || 'SSH_FX_PERMISSION_DENIED')
            }, t('remoteFiles.readRestricted'))
            : readState.status === 'unsupported'
              ? React.createElement('span', {
                className: 'rw-access-badge warn',
                title: t('remoteFiles.channelUnsupportedDesc')
              }, t('remoteFiles.folderChannelUnsupported'))
              : null;
          var nameLine = React.createElement('span', { className: 'rw-name-line' },
            inlineEdit && inlineEdit.rel === childRel ? inlineEditRow(entry, childRel) : React.createElement('span', { className: 'rw-name' }, entry.name),
            dirBadge,
            accessBadge,
            !inlineEdit || inlineEdit.rel !== childRel ? (target !== '' ? React.createElement('span', { className: 'rw-target', title: target }, '→ ' + target) : null) : null);
          var indentStyle = { paddingLeft: (depth * 14) + 'px' };
          var chevron = React.createElement('span', {
            key: 'chev', className: 'rw-chevron' + (isDir && isOpen ? ' open' : '') + (isList && isDir ? ' list-enter' : ''),
            onClick: isDir ? function (event) {
              event.stopPropagation();
              if (isList) navigateTo(childRel); else toggleDir(childRel);
            } : null
          }, isDir ? React.createElement(IconChevronDownOutlineRegular, { size: 12, style: isList ? { transform: 'rotate(-90deg)' } : undefined }) : null);
          var iconNode = React.createElement('span', { key: 'icon', className: 'rw-icon' }, icon);
          var rowChildren = [
            React.createElement('span', { key: 'name-cell', className: 'rw-name-cell', style: indentStyle },
              chevron,
              iconNode,
              showMeta ? React.createElement('span', { key: 'main', className: 'rw-main' },
                React.createElement('span', { className: 'rw-line1' }, nameLine),
                React.createElement('span', { className: 'rw-meta-line' },
                  permissions !== '' ? React.createElement('span', { className: 'rw-perm' }, permissions) : null,
                  owner !== '' ? React.createElement('span', { className: 'rw-owner' }, owner) : null)) : nameLine),
            React.createElement('span', { key: 'size', className: 'rw-size' }, sizeText || '—'),
            React.createElement('span', { key: 'date', className: 'rw-date' }, relative),
            React.createElement('span', { key: 'perm', className: 'rw-perm-col', title: permissions ? permissions + ' · ' + octalMode : octalMode }, octalMode),
            React.createElement('span', { key: 'owner', className: 'rw-owner-col', title: ownerName }, ownerName)
          ];
          var row = React.createElement('span', {
            className: 'rw-row' + (showMeta ? ' detailed' : '') + (dropTarget === childRel ? ' drop-target' : '') + (selected[childRel] ? ' selected' : '') + (hoveredRel === childRel ? ' hovered' : ''),
            'data-rel': childRel,
            'data-dir': isDir ? '1' : '0',
            onPointerEnter: function () { setHoveredRel(childRel); },
            onPointerLeave: function () { setHoveredRel(function (current) { return current === childRel ? '' : current; }); },
            onMouseEnter: function () { setHoveredRel(childRel); },
            onMouseLeave: function () { setHoveredRel(function (current) { return current === childRel ? '' : current; }); },
            title: remoteMetaTitle(entry, remotePath),
            tabIndex: focusedRel === childRel || (!focusedRel && entryIndex === 0) ? 0 : -1,
            role: viewMode === 'tree' ? 'treeitem' : 'option',
            'aria-selected': !!selected[childRel],
            draggable: true,
            onFocus: function () { setFocusedRel(childRel); },
            onDragStart: function (event) {
              setHoveredRel('');
              try {
                event.dataTransfer.setData('application/x-dsh-remote-path', childRel);
                event.dataTransfer.effectAllowed = 'copyMove';
              } catch (e) { /* noop */ }
              if (!selected[childRel]) {
                var only = {};
                only[childRel] = { rel: childRel, entry: entry, path: remotePath };
                setSelected(only);
              }
            },
            onClick: function (event) {
              if (event.metaKey || event.ctrlKey) { event.preventDefault(); toggleSelection(entry, childRel); return; }
              if (event.shiftKey) { event.preventDefault(); selectRange(visibleEntries, childRel); return; }
              selectOnly(entry, childRel);
            },
            onDoubleClick: function () {
              if (isDir) { if (isList) navigateTo(childRel); else toggleDir(childRel); }
              else openFile(childRel, entry.name);
            },
            onContextMenu: function (event) { openRemoteContextMenu(event, entry, childRel); },
            onDragOver: function (event) {
              if (!isDir || (!hasTransferFiles(event) && !hasInternalDrag(event))) return;
              event.preventDefault();
              event.stopPropagation();
              setDropTarget(childRel);
            },
            onDragLeave: function (event) {
              if (isDir && dropTarget === childRel && event.currentTarget === event.target) setDropTarget('');
            },
            onDrop: function (event) {
              if (!isDir) return;
              if (hasInternalDrag(event)) {
                event.preventDefault();
                event.stopPropagation();
                var sourceRel = '';
                try { sourceRel = event.dataTransfer.getData('application/x-dsh-remote-path'); } catch (e) { sourceRel = ''; }
                setDropTarget('');
                if (sourceRel) moveRemoteTo(sourceRel, childRel, !!event.altKey);
                return;
              }
              if (!hasTransferFiles(event)) return;
              event.preventDefault();
              event.stopPropagation();
              setDropTarget('');
              setDropDepth(0);
              startDroppedUpload(event.dataTransfer, childRel);
            }
          }, rowChildren);
          var info = React.createElement(RemoteInfoCard, { t: t, entry: entry, remotePath: remotePath, icon: icon });
          return React.createElement('div', { className: 'rw-hover', key: childRel },
            React.createElement(HoverCard, { anchor: row, content: info, openDelayMs: 350 }),
            !isList && isDir && isOpen ? renderEntries(childRel, depth + 1) : null);
        });
        return parentRow ? [parentRow].concat(mappedRows) : mappedRows;
      }

      function renderSearchBar() {
        return React.createElement('div', { className: 'rw-search' },
          React.createElement('span', { className: 'rw-search-icon' }, React.createElement(IconSearchOutlineRegular, { size: 13 })),
          React.createElement('input', {
            ref: searchInputRef,
            type: 'text',
            className: 'rw-search-input',
            value: query,
            placeholder: contentMode ? t('remoteFiles.searchContentPlaceholder') : t('remoteFiles.searchPlaceholder'),
            'aria-label': contentMode ? t('remoteFiles.searchContentPlaceholder') : t('remoteFiles.searchPlaceholder'),
            spellCheck: false,
            autoComplete: 'off',
            onChange: function (event) { setQuery(event.target.value); },
            onKeyDown: function (event) { if (event.key === 'Escape') { event.preventDefault(); clearSearch(); } }
          }),
          cap('grep') ? React.createElement('button', {
            type: 'button',
            className: 'rw-search-mode' + (contentMode ? ' on' : ''),
            title: contentMode ? t('remoteFiles.searchNames') : t('remoteFiles.searchContents'),
            'aria-label': contentMode ? t('remoteFiles.searchNames') : t('remoteFiles.searchContents'),
            'aria-pressed': contentMode,
            onClick: function () { setContentMode(!contentMode); setSearchNonce(searchNonce + 1); }
          }, contentMode ? t('remoteFiles.searchModeContent') : t('remoteFiles.searchModeName')) : null,
          searchRes && searchRes.status === 'loading' ? React.createElement('span', { className: 'rw-spinner' }) : null,
          query !== '' ? React.createElement('button', {
            type: 'button',
            className: 'rw-search-clear',
            title: t('remoteFiles.searchClear'),
            'aria-label': t('remoteFiles.searchClear'),
            onClick: clearSearch
          }, React.createElement(IconCloseOutlineRegular, { size: 12 })) : null);
      }

      function renderSearchResults() {
        var current = infoRef.current && infoRef.current.value;
        var needle = query.trim();
        if (contentMode) {
          if (!contentRes || contentRes.status === 'loading') return React.createElement('div', { className: 'rw-search-loading' }, React.createElement('span', { className: 'rw-spinner' }), t('remoteFiles.searchLoading'));
          if (contentRes.status === 'error') return React.createElement(RemoteInlineError, { t: t, message: contentRes.error || t('remoteFiles.searchError'), style: { margin: '10px 8px' }, onRetry: function () { setSearchNonce(searchNonce + 1); } });
          var contentEntries = Array.isArray(contentRes.entries) ? contentRes.entries : [];
          var contentSkipped = Number(contentRes.skipped) > 0 ? Number(contentRes.skipped) : 0;
          if (contentEntries.length === 0) return React.createElement('div', { className: 'rw-search-empty' },
            React.createElement(IconSearchOutlineRegular, { size: 18 }),
            React.createElement('span', { className: 'rw-search-empty-title' }, t('remoteFiles.searchEmpty')),
            React.createElement('span', { className: 'rw-search-empty-hint' },
              contentSkipped > 0 ? t('remoteFiles.searchSkippedEmpty', { n: contentSkipped }) : t('remoteFiles.searchEmptyHint')));
          return React.createElement('div', { className: 'rw-search-results' },
            React.createElement('div', { className: 'rw-search-summary' },
              t('remoteFiles.searchCount', { n: contentEntries.length })
                + (contentRes.truncated ? ' · ' + t('remoteFiles.searchTruncated', { n: 100 }) : '')
                + (contentSkipped > 0 ? ' · ' + t('remoteFiles.searchSkipped', { n: contentSkipped }) : '')),
            contentEntries.map(function (entry) {
              var rel = current && entry.path.indexOf(current.remotePath + '/') === 0 ? entry.path.slice(current.remotePath.length + 1) : entry.path;
              var name = rel.slice(rel.lastIndexOf('/') + 1);
              return React.createElement('button', {
                type: 'button', className: 'rw-result', key: entry.path + ':' + entry.line, title: entry.path + ':' + entry.line,
                onClick: function () { openFile(rel, name, false, entry.line); }
              },
                React.createElement('span', { className: 'rw-result-icon' }, remoteEntryIcon(entry.path, false)),
                React.createElement('span', { className: 'rw-result-main' },
                  React.createElement('span', { className: 'rw-result-name' }, rel + ':' + entry.line),
                  React.createElement('span', { className: 'rw-result-meta' }, entry.text || '')),
                React.createElement('span', { className: 'rw-result-size' }, 'L' + entry.line));
            }));
        }
        if (!searchRes || searchRes.status === 'loading') {
          return React.createElement('div', { className: 'rw-search-loading' },
            React.createElement('span', { className: 'rw-spinner' }),
            t('remoteFiles.searchLoading'));
        }
        if (searchRes.status === 'error') {
          return React.createElement(RemoteInlineError, {
            t: t,
            message: searchRes.error || t('remoteFiles.searchError'),
            style: { margin: '10px 8px' },
            onRetry: function () { setSearchNonce(searchNonce + 1); }
          });
        }
        var entries = Array.isArray(searchRes.entries) ? searchRes.entries : [];
        if (entries.length === 0) {
          return React.createElement('div', { className: 'rw-search-empty' },
            React.createElement(IconSearchOutlineRegular, { size: 18 }),
            React.createElement('span', { className: 'rw-search-empty-title' }, t('remoteFiles.searchEmpty')),
            React.createElement('span', { className: 'rw-search-empty-hint' }, t('remoteFiles.searchEmptyHint')));
        }
        return React.createElement('div', { className: 'rw-search-results' },
          React.createElement('div', { className: 'rw-search-summary' },
            t('remoteFiles.searchCount', { n: entries.length }),
            searchRes.truncated ? ' · ' + t('remoteFiles.searchTruncated', { n: 200 }) : null),
          entries.map(function (entry) {
            var remotePath = current ? joinRemotePath(current.remotePath, entry.relPath) : entry.relPath;
            var parent = entry.relPath.indexOf('/') >= 0 ? entry.relPath.slice(0, entry.relPath.lastIndexOf('/')) : '';
            var relative = remoteRelativeTime(entry.mtime, t);
            return React.createElement('button', {
              type: 'button',
              className: 'rw-result',
              key: entry.relPath,
              title: remotePath,
              onClick: function () { openFile(entry.relPath, entry.name); },
              onContextMenu: function (event) {
                openRemoteContextMenu(event, Object.assign({ type: 'file' }, entry), entry.relPath);
              }
            },
              React.createElement('span', { className: 'rw-result-icon' }, remoteEntryIcon(remotePath, false)),
              React.createElement('span', { className: 'rw-result-main' },
                React.createElement('span', { className: 'rw-result-name' }, remoteHighlightName(entry.name, needle)),
                React.createElement('span', { className: 'rw-result-meta' },
                  parent !== '' ? parent + '/' : t('remoteFiles.searchRoot'),
                  relative !== '' ? ' · ' + relative : '')),
              entry.size != null ? React.createElement('span', { className: 'rw-result-size' }, remoteLineCount(entry)) : null);
          }));
      }

      function previewHeader(name, extra) {
        return React.createElement('div', { className: 'rw-head' },
          React.createElement('button', {
            type: 'button', className: 'rw-back', title: t('remoteFiles.back'), 'aria-label': t('remoteFiles.back'),
            onClick: function () { setPreview(null); }
          }, React.createElement(IconChevronLeftOutlineRegular, { size: 14 })),
          React.createElement('span', { className: 'rw-preview-name', title: name }, name),
          React.createElement('span', { className: 'rw-badge' }, t('remoteFiles.readonly')),
          extra || null);
      }

      function columnHead() {
        function column(key, label, title) {
          var active = sort.key === key;
          var direction = active ? (sort.dir === 'asc' ? t('remoteFiles.sortAsc') : t('remoteFiles.sortDesc')) : '';
          return React.createElement('button', {
            type: 'button',
            className: 'rw-col-btn rw-col-' + key + (active ? ' active' : ''),
            title: title + (direction !== '' ? ' · ' + direction : ''),
            'aria-sort': active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none',
            onClick: function () { changeSort(key); }
          },
            React.createElement('span', null, label),
            active ? React.createElement('span', { className: 'rw-sort-arrow' }, sort.dir === 'asc' ? '↑' : '↓') : null);
        }
        return React.createElement('div', { className: 'rw-list-head' },
          column('name', t('remoteFiles.colName'), t('remoteFiles.sortByName')),
          column('size', t('remoteFiles.colSize'), t('remoteFiles.sortBySize')),
          column('mtime', t('remoteFiles.colModified'), t('remoteFiles.sortByMtime')),
          React.createElement('span', { className: 'rw-col-perm', title: t('remoteFiles.colPermissionsHint') }, t('remoteFiles.colPermissions')),
          React.createElement('span', { className: 'rw-col-owner', title: t('remoteFiles.colOwner') }, t('remoteFiles.colOwner')));
      }

      function header() {
        var value = info && info.value ? info.value : null;
        var fullPath = value ? String(value.remotePath || '') : '';
        var pathParts = fullPath.split('/').filter(function (part) { return part !== ''; });
        var rootName = pathParts.length > 0 ? pathParts[pathParts.length - 1] : '/';
        var dirParts = viewMode === 'tree' || !currentDir ? [] : currentDir.split('/').filter(Boolean);
        var rootTitle = fullPath + (currentDir ? '/' + currentDir : '');
        var pathTitle = value && (value.hostName || value.hostId)
          ? (value.hostName || value.hostId) + ' · ' + rootTitle
          : rootTitle;
        return React.createElement('div', { className: 'rw-head' },
          React.createElement('span', { className: 'rw-nav-group' },
            React.createElement('button', {
              type: 'button', className: 'rw-navbtn', title: t('remoteFiles.back'), 'aria-label': t('remoteFiles.back'),
              disabled: historyIndex <= 0,
              onClick: goBack
            }, React.createElement(IconChevronLeftOutlineRegular, { size: 15 })),
            React.createElement('button', {
              type: 'button', className: 'rw-navbtn', title: t('remoteFiles.forward'), 'aria-label': t('remoteFiles.forward'),
              disabled: historyIndex >= history.length - 1,
              onClick: goForward
            }, React.createElement('span', { className: 'rw-nav-forward-icon' }, React.createElement(IconChevronLeftOutlineRegular, { size: 15 })))),
          React.createElement('span', { className: 'rw-path-field', title: pathTitle },
            pathEditing ? React.createElement('input', {
              ref: pathInputRef,
              className: 'rw-path-input',
              value: pathDraft,
              'aria-label': t('remoteFiles.pathEdit'),
              spellCheck: false,
              onChange: function (event) { setPathDraft(event.target.value); },
              onKeyDown: function (event) {
                if (event.key === 'Enter') { event.preventDefault(); submitPathEdit(); }
                else if (event.key === 'Escape') { event.preventDefault(); setPathEditing(false); }
              },
              onBlur: function () { setPathEditing(false); }
            }) : React.createElement('span', { className: 'rw-breadcrumb', title: rootTitle, onDoubleClick: startPathEdit },
              rootName !== '/' ? React.createElement('span', { className: 'rw-crumb-slash' }, '/') : null,
              React.createElement('button', {
                type: 'button', className: 'rw-crumb' + (dirParts.length === 0 ? ' current' : ''),
                title: fullPath,
                onClick: function () { navigateTo(''); }
              }, rootName),
              dirParts.map(function (part, index) {
                var prefix = dirParts.slice(0, index + 1).join('/');
                return React.createElement(React.Fragment, { key: prefix },
                  React.createElement('span', { className: 'rw-crumb-sep' }, '/'),
                  React.createElement('button', {
                    type: 'button', className: 'rw-crumb' + (index === dirParts.length - 1 ? ' current' : ''),
                    title: '/' + prefix,
                    onClick: function () { navigateTo(prefix); }
                  }, part));
              })),
            !pathEditing ? React.createElement('button', {
              type: 'button', className: 'rw-path-chevron',
              title: t('remoteFiles.pathEdit'),
              'aria-label': t('remoteFiles.pathEdit'),
              onClick: startPathEdit
            }, React.createElement(IconChevronDownOutlineRegular, { size: 14 })) : null),
          React.createElement('button', {
            type: 'button',
            className: 'rw-toolbar-btn',
            title: t('remoteFiles.openTerminalHere'),
            'aria-label': t('remoteFiles.openTerminalHere'),
            onClick: function () {
              var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value);
              if (!value) return;
              openTerminalHere({ path: joinRemotePath(value.remotePath, currentDir), isDir: true });
            }
          }, React.createElement(IconTerminalGlyph, { size: 13 }), React.createElement('span', { className: 'rw-command-label' }, t('remoteFiles.openTerminalHere')))
        );
      }

      function directoryAccessDenied(targetRel) {
        var rel = normalizeRel(targetRel || '');
        if (viewMode === 'tree') {
          // already workspace-relative
        } else if (rel === '') {
          rel = normalizeRel(currentDir);
        } else if (currentDir !== '' && rel.indexOf(normalizeRel(currentDir) + '/') !== 0) {
          rel = normalizeRel(currentDir + '/' + rel);
        }
        var node = tree[rel];
        if (!(node && node.status === 'error' && node.structured)) return false;
        var outcome = rfAccessOutcome(node.structured);
        if (outcome !== 'denied' && outcome !== 'unsupported') return false;
        var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value) || {};
        var abs = joinRemotePath(value.remotePath, rel);
        var state = directoryStateFor(abs, value);
        // Only an explicit permission refusal can enter the delivery path; a
        // generic SFTP Failure/connection problem is not a confirmed denial.
        return outcome === 'denied' && state !== 'restricted' && state !== 'unsupported';
      }
      function pickUploadTarget(targetRel) {
        if (directoryAccessDenied(targetRel)) {
          // The directory cannot be listed: enter through the delivery path so
          // the server publishes by name instead of the route listing the dir.
          deliveryPendingRef.current = { rel: targetRel || '' };
          if (deliveryFileInputRef.current) deliveryFileInputRef.current.click();
          return;
        }
        if (transferFileInputRef.current) transferFileInputRef.current.click();
      }
      function renderNoBrowse(rel, node) {
        var value = info && info.value ? info.value : (infoRef.current && infoRef.current.value);
        if (!value) return null;
        var structured = node && node.structured ? node.structured : null;
        var abs = joinRemotePath(value.remotePath, rel);
        var dirState = directoryStateFor(abs, value);
        var delivery = dirState === 'delivery';
        var restricted = dirState === 'restricted';
        var unsupported = dirState === 'unsupported';
        var account = value.account || value.hostUser || (structured && structured.account) || '';
        var writeState = accessFor('write', abs);
        var rows = [
          { key: 'account', label: t('remoteFiles.accountLabel'), value: account || '—', mono: true },
          { key: 'path', label: t('remoteFiles.pathLabel'), value: abs, mono: true },
          { key: 'channel', label: t('remoteFiles.channel'), value: remoteChannelLabel(), mono: true }
        ];
        if (structured) {
          rows.push({
            key: 'reason', label: t('remoteFiles.reasonLabel'),
            value: structured.code + (structured.status !== null && structured.status !== undefined ? ' (' + structured.status + ')' : ''),
            mono: true
          });
        }
        rows.push({
          key: 'write', label: t('remoteFiles.writeEvidence'),
          value: accessEvidenceLabel(writeState.status) + (writeState.code ? ' · ' + writeState.code : ''), mono: true
        });
        // In list mode currentDir already IS the denied directory, so the upload
        // target is relative ''; in tree mode it is the node path from the root.
        var uploadRel = viewMode === 'tree' ? rel : '';
        function pickDeliveryFiles() {
          deliveryPendingRef.current = { rel: uploadRel };
          if (deliveryFileInputRef.current) deliveryFileInputRef.current.click();
        }
        var actions = [];
        if (dirState === 'no-browse' || dirState === 'delivery') {
          actions.push({ key: 'upload', label: t('remoteFiles.uploadHere'), variant: 'primary', onClick: pickDeliveryFiles });
        }
        if (dirState === 'no-browse') {
          actions.push({
            key: 'mark', label: t('remoteFiles.deliveryConfirm'),
            onClick: function () { markDeliveryDir(value.hostId, abs, 'confirmed'); }
          });
        }
        if (dirState === 'no-browse' || dirState === 'delivery') {
          actions.push({
            key: 'reload', label: t('remoteFiles.reload'),
            onClick: function () { loadDir(genRef.current, rel, undefined, { force: true }); }
          });
        }
        if (restricted || unsupported) {
          actions.push({
            key: 'retry', label: t('remoteFiles.reload'), variant: 'primary',
            onClick: function () { loadDir(genRef.current, rel, undefined, { force: true }); }
          });
        }
        var extra = null;
        if (dirState === 'no-browse' || dirState === 'delivery') {
          extra = React.createElement('div', { className: 'rw-delivery-name' },
            React.createElement('input', {
              className: 'rw-delivery-input',
              type: 'text',
              value: deliveryName,
              placeholder: t('remoteFiles.deliveryNameHint'),
              'aria-label': t('remoteFiles.deliveryName'),
              spellCheck: false,
              onChange: function (event) { setDeliveryName(event.target.value); },
              onKeyDown: function (event) { if (event.key === 'Enter') { event.preventDefault(); pickDeliveryFiles(); } }
            }),
            delivery ? React.createElement('span', { className: 'rw-delivery-badge' }, t('remoteFiles.deliveryUploaded')) : null);
        }
        var title = delivery
          ? t('remoteFiles.deliveryBadge')
          : restricted
            ? t('remoteFiles.accessRestrictedTitle')
            : unsupported
              ? t('remoteFiles.channelUnsupportedTitle')
              : t('remoteFiles.noBrowseTitle');
        var description = delivery
          ? t('remoteFiles.deliveryHint')
          : restricted
            ? t('remoteFiles.accessRestrictedDesc')
            : unsupported
              ? t('remoteFiles.channelUnsupportedDesc')
              : t('remoteFiles.noBrowseDesc');
        return React.createElement(RemoteAccessView, {
          t: t,
          variant: delivery || dirState === 'no-browse' ? 'delivery' : 'permission',
          alert: true,
          title: title,
          description: description,
          rows: rows,
          requestText: structured && structured.kind === 'permission' ? (structured.permissionRequest || '') : '',
          detail: structured
            ? (rfDetailCodeLine(structured) + (structured.detail ? '\n' + structured.detail : ''))
            : '',
          actions: actions,
          extra: extra
        });
      }

      var body;
      if (!visible) body = null;
      else if (!info || info.status === 'loading') {
        var connectingHost = remoteHostFromCwd(cwd);
        body = React.createElement('div', { className: 'rw-loading-wrap' },
          React.createElement('div', { className: 'rw-connecting' },
            React.createElement('span', { className: 'rw-spinner', 'aria-hidden': true }),
            React.createElement('span', null, t('remoteFiles.connecting') + (connectingHost ? ' ' + connectingHost : ''))),
          React.createElement(RemoteSkeletonTree));
      } else if (info.status === 'local') {
        body = React.createElement(RemoteStateView, {
          kind: 'local',
          t: t,
          title: t('remoteFiles.localTitle'),
          description: t('remoteFiles.localDesc'),
          context: { path: cwd }
        });
      } else if (info.status === 'error') {
        var infoKind = info.kind === 'runtime' ? 'runtime' : 'offline';
        body = React.createElement(RemoteStateView, {
          kind: infoKind,
          t: t,
          title: infoKind === 'runtime' ? t('remoteFiles.runtimeTitle') : t('remoteFiles.offlineTitle'),
          description: info.error || t(infoKind === 'runtime' ? 'remoteFiles.runtimeDesc' : 'remoteFiles.offlineDesc'),
          context: { host: remoteHostFromCwd(cwd) },
          detail: info.detail,
          alert: true,
          actions: [{
            label: t('remoteFiles.retry'),
            variant: 'primary',
            onClick: function () { setPreview(null); setTick(tick + 1); }
          }]
        });
      } else if (preview && !preview.quickLook) {
        if (preview.status === 'loading') {
          body = React.createElement('div', { className: 'rw-preview-wrap' },
            previewHeader(preview.name),
            React.createElement(RemotePreviewLoading, { media: preview.media, t: t, bytes: preview.bytes, name: preview.name }));
        } else if (preview.status === 'unsupported') {
          body = React.createElement('div', { className: 'rw-preview-wrap' },
            previewHeader(preview.name),
            renderUnsupportedPage(preview, {}));
        } else if (preview.status === 'error') {
          var previewHost = info && info.value ? (info.value.hostName || info.value.hostId) : remoteHostFromCwd(cwd);
          var previewBody = preview.officeFailure
            ? renderOfficeFailure(preview)
            : (previewFailureNode(preview, {}) || React.createElement(RemoteStateView, {
            kind: preview.kind === 'runtime' ? 'runtime' : 'offline',
            compact: true,
            t: t,
            title: t('remoteFiles.readErrorTitle', { name: preview.name }),
            description: t('remoteFiles.readErrorDesc'),
            context: { host: previewHost, path: preview.remotePath },
            detail: preview.detail,
            alert: true,
            actions: [
              { label: t('remoteFiles.retry'), variant: 'primary', onClick: function () { openFile(preview.rel, preview.name, preview.quickLook, preview.line, true); } },
              { label: t('remoteFiles.backToDir'), onClick: function () { setPreview(null); } }
            ]
          }));
          body = React.createElement('div', { className: 'rw-preview-wrap' }, previewHeader(preview.name), previewBody);
        } else {
          body = React.createElement('div', {
            className: 'rw-preview-wrap',
            onKeyDown: function (event) {
              if (event.key === 'Escape' || (event.key === ' ' && !(event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')))) {
                event.preventDefault();
                setPreview(null);
              }
            }
          },
            previewHeader(
              preview.name,
              preview.eof === false
                ? React.createElement('span', { className: 'rw-note' }, t('remoteFiles.renderTruncated', { count: preview.lines }))
                : preview.line > 0
                  ? React.createElement('span', { className: 'rw-note' }, t('remoteFiles.lineNumber', { n: preview.line }))
                  : null
            ),
            renderPreviewBody(preview));
        }
      } else {
        var searching = query.trim() !== '';
        var rootRel = viewMode === 'tree' ? '' : currentDir;
        var rootNode = tree[rootRel];
        var rootOutcome = rootNode && rootNode.structured ? rfAccessOutcome(rootNode.structured) : 'other';
        var rootDenied = !searching && rootNode && rootNode.status === 'error'
          && (rootOutcome === 'denied' || rootOutcome === 'unsupported');
        var treeArea = searching
          ? renderSearchResults()
          : rootDenied
            ? renderNoBrowse(rootRel, rootNode)
            : React.createElement('div', {
            className: 'rw-tree',
            role: viewMode === 'tree' ? 'tree' : 'listbox',
            'aria-label': t('remoteFiles.title'),
            onClick: function (event) { if (event.target === event.currentTarget) clearSelection(); },
            onContextMenu: function (event) { openRemoteContextMenu(event, null, ''); }
          }, columnHead(), renderEntries(rootRel, 0));
        body = React.createElement('div', {
          className: 'rw-tree-body',
          onKeyDown: handleRemoteKeyDown
        },
          header(),
          renderSearchBar(),
          renderRemoteToolbar(),
          React.createElement('input', {
            ref: transferFileInputRef,
            type: 'file',
            multiple: true,
            style: { display: 'none' },
            onChange: function (event) {
              var files = event.target.files;
              event.target.value = '';
              startUploads(files, '');
            }
          }),
          React.createElement('input', {
            ref: folderInputRef,
            type: 'file',
            multiple: true,
            webkitdirectory: 'true',
            directory: 'true',
            style: { display: 'none' },
            onChange: function (event) {
              var files = event.target.files;
              event.target.value = '';
              startUploadStructured(files);
            }
          }),
          React.createElement('input', {
            ref: resumeFileInputRef,
            type: 'file',
            multiple: false,
            style: { display: 'none' },
            onChange: function (event) {
              var file = event.target.files && event.target.files[0];
              event.target.value = '';
              var pending = resumePendingRef.current;
              resumePendingRef.current = null;
              if (pending && file) resumeInterruptedUpload(pending, file);
            }
          }),
          React.createElement('input', {
            ref: deliveryFileInputRef,
            type: 'file',
            multiple: true,
            style: { display: 'none' },
            onChange: function (event) {
              var files = event.target.files;
              event.target.value = '';
              var pending = deliveryPendingRef.current || { rel: '' };
              deliveryPendingRef.current = null;
              startUploads(files, pending.rel, { exclusive: true, delivery: true, name: deliveryName.trim() });
            }
          }),
          treeArea,
          React.createElement('div', { className: 'rw-status' },
            React.createElement('span', null, (function () {
              var rootNode = tree[viewMode === 'tree' ? '' : currentDir];
              if (searching && searchRes && Array.isArray(searchRes.entries)) return t('remoteFiles.searchCount', { n: searchRes.entries.length });
              return t('remoteFiles.statusItems', { n: rootNode && Array.isArray(rootNode.entries) ? rootNode.entries.length : 0 });
            })()),
            selectedList().length > 0 ? React.createElement('span', { className: 'rw-status-sel' }, t('remoteFiles.selectionCount', { n: selectedList().length })) : null,
            showHidden ? React.createElement('span', { className: 'rw-status-muted' }, t('remoteFiles.hideHidden')) : null,
            React.createElement('span', { className: 'rw-status-spacer' }),
            React.createElement('span', { className: 'rw-status-muted' }, (function () {
              if (!info || !info.value) return '';
              return [info.value.hostName || info.value.hostId, info.value.account || info.value.hostUser || '', remoteChannelLabel(), t('remoteFiles.connected')].filter(Boolean).join(' · ');
            })())),
          dropDepth > 0 ? React.createElement('div', { className: 'rw-drop-overlay', 'aria-hidden': true },
            React.createElement('div', { className: 'rw-drop-card' },
              React.createElement('span', { className: 'rw-drop-icon' }, React.createElement(IconDownloadOutlineRegular, { size: 20 })),
              React.createElement('span', null, t('remoteFiles.dropFiles')))) : null);
      }

      React.useEffect(function () {
        if (!visible) return undefined;
        function guardFileDrag(event) {
          if (!hasTransferFiles(event)) return;
          var target = event.target;
          if (!target || !target.closest || !target.closest('.rw-root')) return;
          event.preventDefault();
          event.stopPropagation();
          if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
          var row = target.closest('.rw-row');
          setDropTarget(row && row.getAttribute('data-dir') === '1' ? row.getAttribute('data-rel') || '' : '');
          setDropDepth(1);
        }
        window.addEventListener('dragenter', guardFileDrag, true);
        window.addEventListener('dragover', guardFileDrag, true);
        return function () {
          window.removeEventListener('dragenter', guardFileDrag, true);
          window.removeEventListener('dragover', guardFileDrag, true);
        };
      }, [visible]);

      var rootDragProps = {
        onDragEnterCapture: function (event) {
          if (!hasTransferFiles(event)) return;
          event.preventDefault();
          event.stopPropagation();
          setDropDepth(1);
        },
        onDragEnter: function (event) {
          if (!hasTransferFiles(event)) return;
          event.preventDefault();
          event.stopPropagation();
          setDropDepth(1);
        },
        onDragOver: function (event) {
          if (!hasTransferFiles(event)) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'copy';
          setDropDepth(1);
        },
        onDragLeave: function (event) {
          if (!hasTransferFiles(event)) return;
          if (event.currentTarget.contains(event.relatedTarget)) return;
          event.stopPropagation();
          setDropDepth(0);
          setDropTarget('');
        },
        onDrop: function (event) {
          if (!hasTransferFiles(event)) return;
          event.preventDefault();
          event.stopPropagation();
          var dropRow = event.target && event.target.closest ? event.target.closest('.rw-row[data-dir="1"]') : null;
          var target = dropRow ? (dropRow.getAttribute('data-rel') || '') : dropTarget;
          setDropDepth(0);
          setDropTarget('');
          startDroppedUpload(event.dataTransfer, target);
        }
      };
      return React.createElement('div', Object.assign({ className: 'rw-root' }, rootDragProps), body, renderTransferPanel(), renderInspector(), renderQuickLook(), renderRemoteContextMenu(), renderRemoteDialog());
    }

    // Header split button: one primary action + a menu for the secondary ones.
    function NewConnectionSplit(props) {
      var t = props.t;
      var openState = React.useState(false);
      var open = openState[0];
      var setOpen = openState[1];
      var items = [];
      if (props.detected > 0) {
        items.push({
          id: "import",
          label: t("emptyImport"),
          icon: React.createElement(IconDownloadOutlineRegular, { size: 14 })
        });
      }
      items.push({ type: "separator", id: "sep" });
      items.push({
        id: "scan",
        label: props.scanning ? t("detectScanning") : t("scan"),
        disabled: props.scanning,
        icon: props.scanning
          ? React.createElement(IconLoadingOutlineRegular, { size: 14 })
          : React.createElement(IconRefreshOutlineRegular, { size: 14 })
      });
      var anchor = React.createElement("button", {
        type: "button", className: "tk-split-chev", "aria-label": t("moreActions"),
        "aria-haspopup": "menu", "aria-expanded": open,
        onClick: function (e) { e.stopPropagation(); setOpen(!open); }
      }, React.createElement(IconChevronDownOutlineRegular, { size: 12 }));
      return React.createElement("div", { className: "tk-split" },
        React.createElement("button", { type: "button", onClick: function () { props.onNew(); } },
          React.createElement(IconPlusOutlineRegular, { size: 13 }),
          t("newConnection")),
        React.createElement(Menu, {
          open: open, anchor: anchor, items: items, align: "end", portal: true,
          onSelect: function (id) {
            setOpen(false);
            if (id === "import") props.onImport();
            else if (id === "scan") props.onScan();
          },
          onClose: function () { setOpen(false); }
        })
      );
    }

    // ---------- v0.9 connection manager (SSH phase 1) ----------
    // The manager is still the same controller/host model: only the surface
    // changes to the folder rail + stat cards + connection cards in the design.
    function h(type) {
      var args = [type];
      for (var i = 1; i < arguments.length; i += 1) args.push(arguments[i]);
      return React.createElement.apply(React, args);
    }

    function hostAddressOf(host) {
      var value = host || {};
      return (value.user ? value.user + '@' : '')
        + String(value.host != null ? value.host : '')
        + (value.port && Number(value.port) !== 22 ? ':' + value.port : '');
    }

    function hostTestSummary(host, testStatus, t) {
      var entry = testStatusOf(host, testStatus);
      if (!entry) return { tone: 'idle', label: t('conn.neverTested'), detail: '' };
      var age = testAgeLabel(entry, t);
      if (entry.ok && entry.sftpOk === false) {
        return { tone: 'warn', label: t('conn.lastSuccessNoSftp'), detail: age };
      }
      return entry.ok
        ? { tone: 'ok', label: t('conn.lastSuccess'), detail: age }
        : { tone: 'fail', label: t('conn.lastFail'), detail: age };
    }

    function folderRows(folders) {
      var map = folderMapOf(folders);
      var out = [];
      var seen = {};
      function walk(parent, depth) {
        var ids = Object.keys(map).filter(function (id) {
          return !seen[id] && effectiveFolderParent(map, id) === parent;
        });
        ids.sort(function (a, b) {
          var an = String(map[a].name || a).toLowerCase();
          var bn = String(map[b].name || b).toLowerCase();
          return an < bn ? -1 : an > bn ? 1 : 0;
        });
        for (var i = 0; i < ids.length; i += 1) {
          var id = ids[i];
          seen[id] = true;
          out.push({ id: id, folder: map[id], depth: depth });
          walk(id, depth + 1);
        }
      }
      walk('', 0);
      // A corrupt parent reference must not hide the folder entirely.
      Object.keys(map).forEach(function (id) {
        if (!seen[id]) out.push({ id: id, folder: map[id], depth: 0 });
      });
      return out;
    }

    function folderHostCount(folders, hosts, folderId) {
      var ids = folderSubtreeIds(folders, folderId);
      var total = 0;
      for (var i = 0; i < hosts.length; i += 1) {
        if (hosts[i].folderId && ids[hosts[i].folderId]) total += 1;
      }
      return total;
    }

    function filterHosts(hosts, query, folderId, filter, testStatus, folders) {
      var q = String(query || '').trim().toLowerCase();
      var sub = folderId && folderId !== '__root__' ? folderSubtreeIds(folders, folderId) : null;
      return hosts.filter(function (host) {
        if (folderId === '__root__') {
          if (host.folderId) return false;
        } else if (folderId) {
          if (!host.folderId || !sub[host.folderId]) return false;
        }
        if (filter === 'tested' || filter === 'untested' || filter === 'failed') {
          var entry = testStatusOf(host, testStatus);
          if (filter === 'untested' && entry) return false;
          if (filter === 'tested' && (!entry || !entry.ok)) return false;
          if (filter === 'failed' && (!entry || entry.ok)) return false;
        }
        if (!q) return true;
        var hay = [host.name, host.host, host.user].filter(Boolean).join(' ').toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }

    function ManagerStat(props) {
      return h('div', { className: 'tkx-stat tkx-stat-' + props.tone },
        h('span', { className: 'tkx-stat-icon' }, props.icon),
        h('span', { className: 'tkx-stat-main' },
          h('span', { className: 'tkx-stat-label' }, props.label),
          h('span', { className: 'tkx-stat-value' }, String(props.value))));
    }

    function ConnectionCard(props) {
      var host = props.host;
      var t = props.t;
      var testing = String(props.testingId || '') === String(host.id);
      var active = String(props.activeId || '') === String(host.id);
      var status = hostTestSummary(host, props.testStatus, t);
      var folder = folderNameOf(props.folders, host.folderId);
      var trigger = props.triggerProps || {};
      return h('article', Object.assign({}, trigger, {
        className: 'tkx-conn-card' + (active ? ' is-active' : '') + (props.list ? ' is-list' : ''),
        role: 'button',
        tabIndex: trigger.tabIndex != null ? trigger.tabIndex : 0,
        onClick: function () { props.onEdit(host.id); },
        onKeyDown: function (event) {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); props.onEdit(host.id); }
        },
      }),
        h('div', { className: 'tkx-conn-top' },
          h('span', { className: 'tkx-conn-icon' }, h(ServerGlyph, { size: 17 })),
          h('div', { className: 'tkx-conn-title' },
            h('span', { className: 'tkx-conn-name', title: displayHostTitle(host) },
              h(HighlightText, { text: displayHostTitle(host), query: props.query || '' })),
            h('span', { className: 'tkx-conn-status-dot ' + status.tone, title: status.label + (status.detail ? ' · ' + status.detail : '') })),
          h('div', { className: 'tkx-conn-kebab', onClick: function (e) { e.stopPropagation(); } },
            h(HostKebab, {
              t: t,
              onTest: function () { props.onTest(host.id); },
              onEdit: function () { props.onEdit(host.id); },
              onDelete: function () { props.onDelete(host.id); },
            }))),
        h('div', { className: 'tkx-conn-addr', title: hostAddressOf(host) },
          h(HighlightText, { text: hostAddressOf(host), query: props.query || '' })),
        h('div', { className: 'tkx-conn-chips' },
          h(AuthChip, { host: host, t: t }),
          folder ? h('span', { className: 'tkx-chip' }, h(FolderGlyph, { size: 11 }), folder) : null,
          host.proxyJump ? h('span', { className: 'tkx-chip tkx-chip-muted' }, t('conn.viaJump')) : null),
        h('div', { className: 'tkx-conn-foot' },
          h('span', { className: 'tkx-conn-status ' + status.tone },
            testing ? h(IconLoadingOutlineRegular, { size: 12 }) : null,
            h('span', null, testing ? t('testing') : status.label),
            status.detail ? h('span', { className: 'tkx-conn-age' }, ' · ' + status.detail) : null),
          h('div', { className: 'tkx-conn-actions' },
            h('button', {
              type: 'button',
              className: 'tkx-conn-action' + (testing ? ' is-busy' : ''),
              disabled: testing,
              onClick: function (e) { e.stopPropagation(); props.onTest(host.id); },
            }, testing ? h(IconLoadingOutlineRegular, { size: 12 }) : h(IconRefreshOutlineRegular, { size: 12 }), t('test')),
            h('button', {
              type: 'button',
              className: 'tkx-conn-action',
              onClick: function (e) { e.stopPropagation(); props.onEdit(host.id); },
            }, h(IconEditOutlineRegular, { size: 12 }), t('edit')),
            h('button', {
              type: 'button',
              className: 'tkx-conn-action tkx-conn-delete',
              title: t('delete'),
              'aria-label': t('delete'),
              onClick: function (e) { e.stopPropagation(); props.onDelete(host.id); },
            }, h(IconTrashOutlineRegular, { size: 12 })))));
    }

    function FolderRailRow(props) {
      var t = props.t;
      var row = props.row;
      var trigger = props.triggerProps || {};
      var count = folderHostCount(props.folders, props.hosts, row.id);
      return h('div', Object.assign({}, trigger, {
        className: 'tkx-folder-row' + (props.active ? ' is-active' : ''),
        role: 'button',
        tabIndex: trigger.tabIndex != null ? trigger.tabIndex : 0,
        style: { paddingLeft: 10 + row.depth * 14 + 'px' },
        onClick: function () { props.onSelect(row.id); },
        onKeyDown: function (event) {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); props.onSelect(row.id); }
        },
      }),
        h('span', { className: 'tkx-folder-icon' }, h(FolderGlyph, { size: 14 })),
        h('span', { className: 'tkx-folder-name' }, String(row.folder.name || row.id)),
        h('span', { className: 'tkx-folder-count' }, String(count)),
        h('button', {
          type: 'button',
          className: 'tkx-folder-add',
          title: t('folder.addConnection', { name: row.folder.name || row.id }),
          'aria-label': t('folder.addConnection', { name: row.folder.name || row.id }),
          onClick: function (event) { event.stopPropagation(); props.onAdd(row.id); },
        }, h(IconPlusOutlineRegular, { size: 12 })));
    }

    var TEST_STEP_IDS = ['tcp', 'handshake', 'hostkey', 'auth', 'exec', 'sftp'];

    function testStepTitle(t, id) {
      return t('conn.step.' + id);
    }

    function testStepDesc(t, id) {
      return t('conn.step.' + id + 'Desc');
    }

    function testStepStatusLabel(t, status) {
      if (status === 'ok') return t('conn.step.ok');
      if (status === 'failed') return t('conn.step.failed');
      if (status === 'warning') return t('conn.step.warning');
      if (status === 'running') return t('conn.step.running');
      if (status === 'pending') return t('conn.step.pending');
      return t('conn.step.skipped');
    }

    function testStepMark(status) {
      if (status === 'ok') return h(IconCheckOutlineRegular, { size: 12 });
      if (status === 'failed') return h(IconCloseOutlineRegular, { size: 12 });
      if (status === 'warning') return h('span', { className: 'tkx-step-bang' }, '!');
      if (status === 'running') return h(IconLoadingOutlineRegular, { size: 12 });
      return h('span', { className: 'tkx-step-empty' });
    }

    /**
     * Steps shown by the connection-test dialog. While the Host request is in
     * flight every step stays `pending` and the dialog only says 「测试中」; no
     * step may claim success before the server actually reported it. Once the
     * result arrives the real per-step statuses are rendered.
     */
    function connectionTestSteps(result) {
      if (result && Array.isArray(result.steps) && result.steps.length > 0) return result.steps;
      if (result && result.ok) {
        return TEST_STEP_IDS.map(function (id) {
          return { id: id, status: id === 'sftp' && result.sftpOk === false ? 'warning' : 'ok', ms: null };
        });
      }
      if (result) {
        return TEST_STEP_IDS.map(function (id, index) {
          return { id: id, status: index === 0 ? 'failed' : 'skipped', ms: null };
        });
      }
      return TEST_STEP_IDS.map(function (id) {
        return { id: id, status: 'pending', ms: null };
      });
    }

    function ConnectionTestDialog(props) {
      var dialog = props.dialog;
      var t = props.t;
      if (!dialog) return null;
      var result = dialog.result || null;
      var testing = !!dialog.testing && !result;
      var ok = !!(result && result.ok);
      var steps = connectionTestSteps(result);
      var failed = null;
      for (var i = 0; i < steps.length; i += 1) if (steps[i].status === 'failed') { failed = steps[i]; break; }
      var host = dialog.host || {};
      var authMode = displayAuthMode(host);
      var authLabel = authMode === 'password' ? t('field.authPassword')
        : authMode === 'agent' ? t('field.authAgent') : t('field.authKey');
      var timeout = Math.max(1, Math.round(Number(host.connectTimeoutMs || 10000) / 1000));
      var sftpWarn = !testing && ok && result && result.sftpOk === false;
      var overall = testing ? t('conn.testing') : ok ? (sftpWarn ? t('conn.testWarn') : t('conn.testSuccess')) : t('conn.testFailed');
      var tone = testing ? 'running' : ok ? (sftpWarn ? 'warn' : 'ok') : 'fail';
      return h(Modal, {
        open: true,
        headless: true,
        onClose: props.onClose,
        closeLabel: t('cancel'),
        className: 'tkx-dialog tkx-test-dialog',
      },
        h('div', { className: 'tkx-dialog-shell' },
          h('header', { className: 'tkx-dialog-head' },
            h('span', { className: 'tkx-dialog-icon tkx-dialog-icon-test' }, h(IconActivityGlyph, { size: 18 })),
            h('div', { className: 'tkx-dialog-heading' },
              h('h2', { className: 'tkx-dialog-title' }, t('conn.testTitle')),
              h('p', { className: 'tkx-dialog-sub' }, t('conn.testSubtitle'))),
            h('span', { className: 'tkx-status-pill ' + tone }, overall),
            h('button', { type: 'button', className: 'tkx-dialog-close', 'aria-label': t('cancel'), onClick: props.onClose }, h(IconCloseOutlineRegular, { size: 14 }))),
          h('div', { className: 'tkx-dialog-body' },
            h('div', { className: 'tkx-test-host' },
              h('span', { className: 'tkx-test-host-icon' }, h(ServerGlyph, { size: 18 })),
              h('div', { className: 'tkx-test-host-main' },
                h('strong', null, displayHostTitle(host) || t('newConnection')),
                h('span', null, hostAddressOf(host))),
              h('span', { className: 'tkx-chip' }, authLabel),
              h('span', { className: 'tkx-chip tkx-chip-muted' }, dialog.folderName || t('ungrouped'))),
            h('div', { className: 'tkx-test-meta' },
              h('span', null, h('b', null, t('conn.authMode')), authLabel),
              h('span', null, h('b', null, t('conn.folder')), dialog.folderName || t('ungrouped')),
              h('span', null, h('b', null, t('conn.target')), t('conn.targetValue')),
              h('span', null, h('b', null, t('conn.timeout')), timeout + ' s')),
            h('div', { className: 'tkx-test-steps' },
              steps.map(function (step) {
                return h('div', { key: step.id, className: 'tkx-step is-' + step.status },
                  h('span', { className: 'tkx-step-mark' }, testStepMark(step.status)),
                  h('div', { className: 'tkx-step-text' },
                    h('span', { className: 'tkx-step-title' }, testStepTitle(t, step.id)),
                    h('span', { className: 'tkx-step-desc' }, testStepDesc(t, step.id))),
                  h('span', { className: 'tkx-step-pill ' + step.status }, testStepStatusLabel(t, step.status)),
                  h('span', { className: 'tkx-step-ms' }, step.ms != null ? step.ms + ' ms' : '—'));
              })),
            testing ? h('div', { className: 'tkx-test-running', role: 'status' },
              h(IconLoadingOutlineRegular, { size: 14 }), t('conn.testInProgress')) : null,
            !testing && ok ? h('div', { className: 'tkx-test-success' },
              h('span', { className: 'tkx-test-success-icon' }, h(IconCheckOutlineRegular, { size: 15 })),
              h('div', null,
                h('strong', null, t('conn.successTitle')),
                h('span', null, result && result.sftpOk === false ? t('conn.successNoSftp') : t('conn.successBody')),
                result && result.sftpOk === false && (result.sftpTimeout || result.sftpError)
                  ? h('small', { className: 'tkx-test-sftp-reason' }, result.sftpTimeout ? t('conn.sftpTimeout') : String(result.sftpError))
                  : null)) : null,
            !testing && !ok ? h('div', { className: 'tkx-test-error', role: 'alert' },
              h('span', { className: 'tkx-test-error-icon' }, h(IconAlertGlyph, { size: 15 })),
              h('div', null,
                h('strong', null, failed ? t('conn.fail.' + failed.id) : t('conn.testFailed')),
                h('span', null, (result && result.error) || t('conn.unknownError')),
                h('small', null, t('conn.errorHint')))) : null),
          h('footer', { className: 'tkx-dialog-foot' },
            h('span', { className: 'tkx-dialog-foot-note' }, result && result.totalMs != null ? t('conn.totalTime', { ms: result.totalMs }) : ''),
            h('span', { className: 'tkx-dialog-spacer' }),
            h(Button, { variant: 'outline', size: 'sm', disabled: testing, onClick: props.onClose }, t('cancel')),
            h(Button, {
              variant: 'primary', size: 'sm', disabled: testing,
              icon: testing ? h(IconLoadingOutlineRegular, { size: 14 }) : h(IconRefreshOutlineRegular, { size: 14 }),
              onClick: props.onRetest,
            }, testing ? t('testing') : t('conn.retest')))));
    }

    function IconActivityGlyph(props) {
      var size = props && props.size ? props.size : 16;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M1.8 8h2.6l1.5-3.4L8.4 12l1.6-4H14' }));
    }

    function IconAlertGlyph(props) {
      var size = props && props.size ? props.size : 16;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M8 2.2 14 13H2z' }),
        h('path', { d: 'M8 6.1v3.1M8 11.4h.01' }));
    }

    function DeleteHostDialog(props) {
      var host = props.host;
      var t = props.t;
      if (!host) return null;
      var workspaces = Array.isArray(props.workspaces) ? props.workspaces : null;
      // A failed association read must not look like an empty list: keep the
      // confirm button disabled and offer a retry instead.
      var failed = workspaces === null && !!props.workspacesError;
      var loading = workspaces === null && !failed;
      var affected = workspaces ? workspaces.length : 0;
      var needsCheck = affected > 0;
      var confirmDisabled = props.deleting || loading || failed || (needsCheck && !props.confirmed);
      return h(Modal, {
        open: true,
        headless: true,
        onClose: props.onCancel,
        closeLabel: t('cancel'),
        className: 'tkx-dialog tkx-delete-dialog',
      },
        h('div', { className: 'tkx-dialog-shell' },
          h('header', { className: 'tkx-dialog-head' },
            h('span', { className: 'tkx-dialog-icon tkx-dialog-icon-danger' }, h(IconTrashOutlineRegular, { size: 18 })),
            h('div', { className: 'tkx-dialog-heading' },
              h('h2', { className: 'tkx-dialog-title' }, t('conn.deleteTitle')),
              h('p', { className: 'tkx-dialog-sub' }, t('conn.deleteSubtitle'))),
            h('button', { type: 'button', className: 'tkx-dialog-close', 'aria-label': t('cancel'), onClick: props.onCancel }, h(IconCloseOutlineRegular, { size: 14 }))),
          h('div', { className: 'tkx-dialog-body' },
            h('div', { className: 'tkx-delete-host' },
              h('span', { className: 'tkx-test-host-icon' }, h(ServerGlyph, { size: 18 })),
              h('div', { className: 'tkx-test-host-main' },
                h('strong', null, displayHostTitle(host)),
                h('span', null, hostAddressOf(host))),
              h('span', { className: 'tkx-chip' }, displayAuthMode(host) === 'password' ? t('field.authPassword') : displayAuthMode(host) === 'agent' ? t('field.authAgent') : t('field.authKey'))),
            loading ? h('div', { className: 'tkx-delete-loading' },
              h(IconLoadingOutlineRegular, { size: 14 }), t('conn.loadingWorkspaces')) : null,
            workspaces !== null && affected > 0 ? h('div', { className: 'tkx-delete-warning' },
              h('div', { className: 'tkx-delete-warning-head' },
                h(IconAlertGlyph, { size: 15 }),
                h('strong', null, t('conn.deleteInUse', { n: affected }))),
              h('p', null, t('conn.deleteInUseBody')),
              h('div', { className: 'tkx-delete-list' },
                workspaces.map(function (workspace) {
                  return h('div', { className: 'tkx-delete-row', key: workspace.workspaceId || workspace.remotePath },
                    h('span', { className: 'tkx-delete-row-icon' }, h(FolderGlyph, { size: 14 })),
                    h('div', { className: 'tkx-delete-row-main' },
                      h('strong', null, workspace.title || workspace.remotePath),
                      h('span', null, workspace.remotePath)),
                    h('span', { className: 'tkx-badge-warn' }, t('conn.affected')));
                }))) : null,
            workspaces !== null && affected === 0 ? h('div', { className: 'tkx-delete-clear' },
              h(IconCheckOutlineRegular, { size: 15 }),
              h('span', null, t('conn.noAffected'))) : null,
            failed ? h('div', { className: 'tkx-delete-error', role: 'alert' },
              h('div', { className: 'tkx-delete-error-text' },
                h('strong', null, t('conn.loadWorkspacesFailed')),
                h('span', null, props.workspacesError)),
              h(Button, { variant: 'outline', size: 'sm', disabled: props.deleting, onClick: props.onRetryWorkspaces }, t('conn.retryWorkspaces'))) : null,
            h('p', { className: 'tkx-delete-note' }, t('conn.deleteNote')),
            needsCheck ? h('label', { className: 'tkx-check' },
              h('input', {
                type: 'checkbox',
                checked: !!props.confirmed,
                onChange: function (event) { props.onToggleConfirm(event.target.checked); },
              }),
              h('span', null, t('conn.deleteConfirmCheck', { n: affected }))) : null),
          h('footer', { className: 'tkx-dialog-foot' },
            h('span', { className: 'tkx-dialog-spacer' }),
            h(Button, { variant: 'outline', size: 'sm', disabled: props.deleting, onClick: props.onCancel }, t('cancel')),
            h(Button, {
              variant: 'primary', size: 'sm', className: 'tk-danger-btn', disabled: confirmDisabled,
              icon: props.deleting ? h(IconLoadingOutlineRegular, { size: 14 }) : h(IconTrashOutlineRegular, { size: 14 }),
              onClick: props.onConfirm,
            }, props.deleting ? t('deleting') : t('conn.deleteConfirm')))));
    }

    function ConnectionEditorV2(props) {
      var t = props.t;
      var open = !!props.form;
      var snapRef = React.useRef(null);
      if (open) {
        snapRef.current = {
          form: props.form,
          data: props.state.formData || {},
          errors: props.state.formErrors || {},
          testResult: props.state.formTestResult || null,
          testing: !!props.state.formTesting,
          saving: !!props.state.saving,
          secrets: props.state.secrets || {},
        };
      }
      var mountedState = React.useState(false);
      var mounted = mountedState[0];
      var setMounted = mountedState[1];
      var closingState = React.useState(false);
      var closing = closingState[0];
      var setClosing = closingState[1];
      var advancedState = React.useState(false);
      var advanced = advancedState[0];
      var setAdvanced = advancedState[1];
      var formRef = React.useRef(null);
      React.useEffect(function () {
        if (open) { setMounted(true); setClosing(false); setAdvanced(false); return; }
        if (!mounted) return undefined;
        setClosing(true);
        var timer = setTimeout(function () { setMounted(false); setClosing(false); }, 170);
        return function () { clearTimeout(timer); };
      }, [open, mounted]);

      var snap = snapRef.current || { form: null, data: {}, errors: {}, testResult: null, testing: false, saving: false, secrets: {} };
      var form = open ? props.form : snap.form;
      var data = open ? (props.state.formData || {}) : snap.data;
      var errors = open ? (props.state.formErrors || {}) : snap.errors;
      var testing = open ? !!props.state.formTesting : snap.testing;
      var saving = open ? !!props.state.saving : snap.saving;

      // Test and submit share validateHostForm; both set formErrors. Focus the
      // first invalid field in visual order, once per error set.
      React.useEffect(function () {
        if (!open || !errors) return;
        var order = ['name', 'host', 'port', 'user', 'newPassword', 'privateKeyPath', 'folderId'];
        var first = null;
        for (var i = 0; i < order.length; i += 1) if (errors[order[i]]) { first = order[i]; break; }
        if (!first || !formRef.current) return;
        var node = formRef.current.querySelector('[data-field="' + first + '"] input, [data-field="' + first + '"] textarea, [data-field="' + first + '"] .dsh-select');
        if (!node) return;
        try {
          node.focus();
          if (typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
        } catch (e) {}
      }, [errors, open]);

      if (!mounted || !form) return null;
      var editing = form.mode === 'edit';
      var secretSet = editing && isHostSecretSet(snap.secrets, form.id);
      var err = function (key) { return errors[key] ? t('err.' + errors[key]) : null; };
      var authType = data.authType === 'password' ? 'password' : data.authType === 'agent' ? 'agent' : 'key';

      var jumpOptions = [{ value: '', label: t('field.proxyJumpNone') }];
      (props.hosts || []).forEach(function (candidate) {
        if (!candidate || candidate.id === (form && form.id)) return;
        jumpOptions.push({ value: candidate.id, label: displayHostTitle(candidate) });
      });
      var folderOptions = [{ value: '', label: t('field.folderRoot') }];
      var folderMap = props.state.folders || {};
      var folderEntries = [];
      for (var folderKey in folderMap) {
        if (!Object.prototype.hasOwnProperty.call(folderMap, folderKey)) continue;
        folderEntries.push({ id: folderKey, path: folderPath(folderMap, folderKey) });
      }
      folderEntries.sort(function (a, b) {
        return a.path.toLowerCase() < b.path.toLowerCase() ? -1 : a.path.toLowerCase() > b.path.toLowerCase() ? 1 : 0;
      });
      for (var folderIndex = 0; folderIndex < folderEntries.length; folderIndex += 1) {
        folderOptions.push({ value: folderEntries[folderIndex].id, label: folderEntries[folderIndex].path });
      }

      function authChoice(id, label, icon) {
        return h('button', {
          type: 'button',
          className: 'tkx-auth-choice' + (authType === id ? ' is-active' : ''),
          onClick: function () {
            if (id === 'agent') props.patchForm({ authType: 'agent', privateKeyPath: '' });
            else props.patchForm({ authType: id });
          },
        }, icon, h('span', null, label));
      }

      var authBody = null;
      if (authType === 'password') {
        authBody = h('div', { className: 'tkx-auth-body' },
          h(Field, {
            field: 'newPassword', span: 6, type: 'password',
            label: t('field.password'), value: data.newPassword || '',
            placeholder: secretSet ? t('field.passwordKeep') : t('field.passwordPh'),
            autoComplete: 'new-password', error: err('newPassword'),
            onChange: function (value) { props.patchForm({ newPassword: value }); },
          }),
          secretSet ? h('div', { className: 'dsh-hint' }, t('passwordSet')) : null,
          h('div', { className: 'dsh-hint' }, t('conn.passwordHint')));
      } else if (authType === 'key') {
        authBody = h('div', { className: 'tkx-auth-body' },
          h(Field, {
            field: 'privateKeyPath', span: 6,
            label: t('field.keyPath'), value: data.privateKeyPath || '',
            placeholder: t('field.keyPathPh'), error: err('privateKeyPath'),
            onChange: function (value) { props.patchForm({ privateKeyPath: value }); },
          }),
          h('div', { className: 'dsh-hint' }, t('conn.keyHint')));
      } else {
        authBody = h('div', { className: 'tkx-auth-body' },
          h('div', { className: 'tkx-auth-note' },
            h(IconAgentGlyph, { size: 16 }),
            h('div', null,
              h('strong', null, t('conn.agentTitle')),
              h('span', null, t('conn.agentHint')))));
      }

      return h(Modal, {
        open: true,
        headless: true,
        onClose: props.cancelForm,
        closeLabel: t('cancel'),
        className: 'tkx-dialog tkx-editor-dialog',
      },
        h('div', { className: 'tkx-dialog-shell tkx-editor' + (closing ? ' is-closing' : ''), ref: formRef },
          h('header', { className: 'tkx-dialog-head' },
            h('span', { className: 'tkx-dialog-icon' }, h(ServerGlyph, { size: 18 })),
            h('div', { className: 'tkx-dialog-heading' },
              h('h2', { className: 'tkx-dialog-title' }, editing ? t('conn.editTitle') : t('conn.newTitle')),
              h('p', { className: 'tkx-dialog-sub' }, t('conn.editorSubtitle'))),
            h('button', { type: 'button', className: 'tkx-dialog-close', 'aria-label': t('cancel'), onClick: props.cancelForm }, h(IconCloseOutlineRegular, { size: 14 }))),
          h('div', { className: 'tkx-editor-body' },
            h('section', { className: 'tkx-editor-section' },
              h('h3', { className: 'tkx-section-title' }, t('conn.section.basic')),
              h('div', { className: 'tkx-form-grid' },
                h(Field, { field: 'name', span: 3, label: t('field.name'), value: data.name || '', placeholder: t('field.namePh'), error: err('name'), onChange: function (v) { props.patchForm({ name: v }); } }),
                h(Field, { field: 'host', span: 3, label: t('field.host'), value: data.host || '', placeholder: t('field.hostPh'), error: err('host'), onChange: function (v) { props.patchForm({ host: v }); } }),
                h(Field, { field: 'port', span: 3, label: t('field.port'), value: data.port || '', placeholder: '22', error: err('port'), onChange: function (v) { props.patchForm({ port: v }); } }),
                h(Field, { field: 'user', span: 3, label: t('field.user'), value: data.user || '', placeholder: t('field.userPh'), error: err('user'), onChange: function (v) { props.patchForm({ user: v }); } }),
                h(Field, { field: 'folderId', span: 6, kind: 'select', label: t('field.folder'), value: data.folderId || '', options: folderOptions, onChange: function (v) { props.patchForm({ folderId: v }); } }))),
            h('section', { className: 'tkx-editor-section' },
              h('h3', { className: 'tkx-section-title' }, t('conn.section.auth')),
              h('div', { className: 'tkx-auth-choices' },
                authChoice('password', t('field.authPassword'), h(IconLockGlyph, { size: 14 })),
                authChoice('key', t('field.authKey'), h(IconKeyGlyph, { size: 14 })),
                authChoice('agent', t('field.authAgent'), h(IconAgentGlyph, { size: 14 }))),
              authBody,
              h('label', { className: 'tkx-check' },
                h('input', { type: 'checkbox', checked: true, disabled: true }),
                h('span', null, t('conn.rememberAuth')))),
            h('section', { className: 'tkx-editor-section' },
              h('button', {
                type: 'button', className: 'tkx-advanced-toggle', 'aria-expanded': advanced,
                onClick: function () { setAdvanced(!advanced); },
              },
                h('span', { className: 'tkx-advanced-chev' + (advanced ? ' is-open' : '') }, h(IconChevronDownOutlineRegular, { size: 13 })),
                h('span', null, t('conn.section.advanced')),
                h('span', { className: 'tkx-advanced-hint' }, advanced ? t('conn.advancedHide') : t('conn.advancedShow'))),
              advanced ? h('div', { className: 'tkx-form-grid tkx-advanced-body' },
                h('div', { className: 'dsh-field tkx-col-6' },
                  h('div', { className: 'dsh-field-label' }, t('field.proxyJump')),
                  h(SelectMenu, { value: data.proxyJump || '', options: jumpOptions, onChange: function (v) { props.patchForm({ proxyJump: v }); } })),
                h('div', { className: 'dsh-field tkx-col-6' },
                  h('div', { className: 'dsh-field-label' }, t('field.proxyCommand')),
                  h(Input, { value: data.proxyCommand || '', placeholder: 'ssh -W %h:%p bastion', onChange: function (e) { props.patchForm({ proxyCommand: e.currentTarget.value }); } })),
                h('div', { className: 'dsh-hint tkx-col-6' }, t('field.proxyCommandHint'))) : null)),
          h('footer', { className: 'tkx-dialog-foot tkx-editor-foot' },
            h(Button, {
              variant: 'ghost', size: 'sm', disabled: saving || testing,
              icon: testing ? h(IconLoadingOutlineRegular, { size: 14 }) : h(IconActivityGlyph, { size: 14 }),
              onClick: props.testConnectionForm,
            }, testing ? t('testing') : t('test')),
            h('span', { className: 'tkx-dialog-spacer' }),
            h(Button, { variant: 'outline', size: 'sm', onClick: props.cancelForm }, t('cancel')),
            h(Button, { variant: 'primary', size: 'sm', disabled: saving || testing, onClick: props.saveForm }, saving ? t('saving') : (editing ? t('save') : t('conn.createConnection'))))));
    }

    function IconServerGlyphSmall(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        h('rect', { x: 2, y: 2.6, width: 12, height: 4.4, rx: 1.2 }),
        h('rect', { x: 2, y: 9, width: 12, height: 4.4, rx: 1.2 }),
        h('path', { d: 'M4.5 4.8h.01M4.5 11.2h.01' }));
    }

    function IconKeyGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        h('circle', { cx: 5, cy: 5.4, r: 2.4 }),
        h('path', { d: 'm6.8 7.2 6 6M10.6 11l1.6-1.6' }));
    }

    function IconAgentGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 5.2, r: 2.2 }),
        h('path', { d: 'M3.8 13c.5-2.3 2.1-3.5 4.2-3.5s3.7 1.2 4.2 3.5' }));
    }

    function IconLockGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        h('rect', { x: 3, y: 7, width: 10, height: 6, rx: 1.4 }),
        h('path', { d: 'M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7' }));
    }

    function IconSlidersGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M2.5 4.5h11M2.5 11.5h11' }),
        h('circle', { cx: 6, cy: 4.5, r: 1.4, fill: 'var(--dsw-alias-bg-base,#fff)' }),
        h('circle', { cx: 10.5, cy: 11.5, r: 1.4, fill: 'var(--dsw-alias-bg-base,#fff)' }));
    }

    function IconClockGlyph(props) {
      var size = props && props.size ? props.size : 16;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('circle', { cx: 8, cy: 8, r: 5.7 }),
        h('path', { d: 'M8 4.8V8l2.2 1.5' }));
    }

    function IconGridGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, 'aria-hidden': true },
        h('rect', { x: 2, y: 2, width: 4.5, height: 4.5, rx: 1 }),
        h('rect', { x: 9.5, y: 2, width: 4.5, height: 4.5, rx: 1 }),
        h('rect', { x: 2, y: 9.5, width: 4.5, height: 4.5, rx: 1 }),
        h('rect', { x: 9.5, y: 9.5, width: 4.5, height: 4.5, rx: 1 }));
    }

    function IconListGlyph(props) {
      var size = props && props.size ? props.size : 14;
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', 'aria-hidden': true },
        h('path', { d: 'M3 4.2h10M3 8h10M3 11.8h10' }));
    }

    function DetectedHostsPanel(props) {
      var t = props.t;
      var detected = props.detected || [];
      if (detected.length === 0) return null;
      var q = String(props.query || '').trim().toLowerCase();
      var visible = detected.filter(function (entry) {
        if (!q) return true;
        return [entry.alias, entry.host, entry.user].filter(Boolean).join(' ').toLowerCase().indexOf(q) !== -1;
      });
      return h('section', { className: 'tkx-import' + (props.open ? ' is-open' : '') },
        h('button', {
          type: 'button', className: 'tkx-import-head', 'aria-expanded': !!props.open,
          onClick: props.onToggle,
        },
          h(IconDownloadOutlineRegular, { size: 14 }),
          h('span', { className: 'tkx-import-title' }, t('importTitle')),
          h('span', { className: 'tkx-count-pill' }, String(detected.length)),
          h(IconChevronDownOutlineRegular, { size: 13, className: 'tkx-import-chev' + (props.open ? ' is-open' : '') })),
        props.open ? h('div', { className: 'tkx-import-body' },
          h('p', { className: 'tkx-import-hint' }, t('importHint')),
          visible.length === 0 ? h('div', { className: 'tkx-import-hint' }, t('noMatch', { q: props.query })) : null,
          visible.map(function (entry) {
            var busy = props.importing === entry.alias;
            return h('div', { className: 'tkx-detected', key: entry.alias },
              h('div', { className: 'tkx-detected-main' },
                h('strong', null, entry.alias),
                h('span', null, (entry.user || t('detectNoUser')) + '@' + maskHostAddress(entry.host) + (entry.port && entry.port !== 22 ? ':' + entry.port : ''))),
              h(Button, {
                variant: 'outline', size: 'sm',
                disabled: !entry.user || props.importing != null,
                icon: busy ? h(IconLoadingOutlineRegular, { size: 13 }) : h(IconPlusOutlineRegular, { size: 13 }),
                onClick: function () { props.onImport(entry); },
              }, busy ? t('detectImporting') : t('detectImport')));
          }),
          h('div', { className: 'tkx-import-foot' },
            h('span', { className: 'tkx-import-hint' }, t('importFooter')),
            h(Button, {
              variant: 'outline', size: 'sm', disabled: props.importing != null,
              onClick: props.onImportAll,
            }, t('importAllCount', { count: visible.filter(function (entry) { return !!entry.user; }).length })))) : null);
    }

    function SshHostsSection(props) {
      var state = props.useSshHosts(function (snap) { return snap; });
      var t = props.t;
      var queryState = React.useState('');
      var query = queryState[0];
      var setQuery = queryState[1];
      var folderState = React.useState('');
      var activeFolder = folderState[0];
      var setActiveFolder = folderState[1];
      var filterState = React.useState('all');
      var filter = filterState[0];
      var setFilter = filterState[1];
      var viewState = React.useState(function () {
        try {
          var saved = window.localStorage.getItem('dsh-rw-conn-view');
          return saved === 'list' ? 'list' : 'grid';
        } catch (e) { return 'grid'; }
      });
      var viewMode = viewState[0];
      var setViewMode = function (next) {
        setViewState(next);
        try { window.localStorage.setItem('dsh-rw-conn-view', next); } catch (e) {}
      };
      var importState = React.useState(false);
      var importOpen = importState[0];
      var setImportOpen = importState[1];

      React.useEffect(function () { props.load(); }, []);

      var updateState = React.useState(null);
      var update = updateState[0];
      var setUpdate = updateState[1];
      React.useEffect(function () {
        if (update !== null) return undefined;
        if (state.status === 'error' || state.status === 'unavailable') return undefined;
        var alive = true;
        Promise.resolve().then(function () { return props.checkUpdate(); }).then(function (response) {
          if (!alive) return;
          var value = unwrapRemoteResponse(response);
          if (value && typeof value === 'object' && typeof value.current === 'string') setUpdate(value);
        }, function () { /* not ready yet */ });
        return function () { alive = false; };
      }, [state.status, update]);

      var hosts = sortedHosts(state.hosts);
      var folders = state.folders || {};
      var testStatus = state.testStatus || {};
      var rows = folderRows(folders);
      var q = String(query || '').trim().toLowerCase();
      var visibleHosts = filterHosts(hosts, query, activeFolder, filter, testStatus, folders);

      React.useEffect(function () {
        if (activeFolder && activeFolder !== '__root__' && !folders[activeFolder]) setActiveFolder('');
      }, [activeFolder, folders]);

      var useContextMenu = props.useContextMenu;
      var menu = typeof useContextMenu === 'function' ? useContextMenu() : null;
      function menuProps(target) {
        if (!menu) return {};
        try { return menu.getTriggerProps(target); } catch (e) { return {}; }
      }

      var testedOk = 0;
      var untested = 0;
      hosts.forEach(function (host) {
        var entry = testStatusOf(host, testStatus);
        if (!entry) untested += 1;
        else if (entry.ok) testedOk += 1;
      });
      var folderCount = Object.keys(folders).length;
      var ungrouped = hosts.filter(function (host) { return !host.folderId; }).length;
      var folderHostTotal = activeFolder === '__root__' ? ungrouped
        : activeFolder ? folderHostCount(folders, hosts, activeFolder) : hosts.length;
      var activeFolderLabel = activeFolder === '__root__'
        ? t('ungrouped')
        : activeFolder ? (folderPath(folders, activeFolder) || t('conn.allConnections')) : t('conn.allConnections');

      var errorNode = state.error
        ? h('div', { className: 'tkx-alert' },
            h(StatusNote, { state: 'error', text: state.error === 'conflict' ? t('err.conflict') : String(state.error) }),
            h(Button, { variant: 'outline', size: 'sm', onClick: props.load }, t('retry')))
        : null;
      var detectErrorNode = state.detectError
        ? h(StatusNote, { state: 'error', text: String(state.detectError), onDismiss: null })
        : null;
      var noticeNode = state.notice
        ? h('p', { className: 'tkx-notice', role: 'status', 'aria-live': 'polite' }, t('saved'))
        : null;

      var header = h('header', { className: 'tkx-head' },
        h('div', null,
          h('h2', { className: 'tkx-title' }, t('title')),
          h('p', { className: 'tkx-sub' }, t('subtitle'))),
        h('div', { className: 'tkx-head-actions' },
          h(Button, {
            variant: 'outline', size: 'sm',
            icon: h(FolderGlyph, { size: 14 }),
            onClick: function () { props.openFolderDialog({ mode: 'add', parentId: '' }); },
          }, t('menu.newFolder')),
          h(NewConnectionSplit, {
            t: t,
            detected: (state.detected || []).length,
            scanning: !!state.scanning,
            onNew: function () { props.beginAdd(''); },
            onNewFolder: function () { props.openFolderDialog({ mode: 'add', parentId: '' }); },
            onImport: function () { setImportOpen(true); },
            onScan: function () { props.scan(); },
          })));

      var stats = h('div', { className: 'tkx-stats' },
        h(ManagerStat, { tone: 'brand', label: t('conn.statAll'), value: hosts.length, icon: h(ServerGlyph, { size: 17 }) }),
        h(ManagerStat, { tone: 'ok', label: t('conn.statOk'), value: testedOk, icon: h(IconCheckOutlineRegular, { size: 17 }) }),
        h(ManagerStat, { tone: 'warn', label: t('conn.statUntested'), value: untested, icon: h(IconClockGlyph, { size: 17 }) }),
        h(ManagerStat, { tone: 'muted', label: t('conn.statFolders'), value: folderCount, icon: h(FolderGlyph, { size: 17 }) }));

      var rail = h('aside', { className: 'tkx-rail' },
        h('div', { className: 'tkx-rail-head' },
          h('h3', null, t('conn.folders')),
          h('button', {
            type: 'button', className: 'tkx-rail-add', 'aria-label': t('menu.newFolder'), title: t('menu.newFolder'),
            onClick: function () { props.openFolderDialog({ mode: 'add', parentId: '' }); },
          }, h(IconPlusOutlineRegular, { size: 13 }))),
        h('div', { className: 'tkx-rail-list' },
          h('div', {
            className: 'tkx-folder-row' + (activeFolder === '' ? ' is-active' : ''),
            role: 'button', tabIndex: 0,
            onClick: function () { setActiveFolder(''); },
            onKeyDown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveFolder(''); } },
          },
            h('span', { className: 'tkx-folder-icon' }, h(IconServerGlyphSmall, { size: 14 })),
            h('span', { className: 'tkx-folder-name' }, t('conn.allConnections')),
            h('span', { className: 'tkx-folder-count' }, String(hosts.length))),
          rows.map(function (row) {
            return h(FolderRailRow, {
              key: row.id,
              row: row,
              t: t,
              folders: folders,
              hosts: hosts,
              active: activeFolder === row.id,
              triggerProps: menuProps({ kind: 'remote-folder', value: { folderId: row.id } }),
              onSelect: setActiveFolder,
              onAdd: function (id) { props.beginAdd(id); },
            });
          }),
          h('div', {
            className: 'tkx-folder-row' + (activeFolder === '__root__' ? ' is-active' : ''),
            role: 'button', tabIndex: 0,
            onClick: function () { setActiveFolder('__root__'); },
            onKeyDown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveFolder('__root__'); } },
          },
            h('span', { className: 'tkx-folder-icon' }, h(FolderGlyph, { size: 14 })),
            h('span', { className: 'tkx-folder-name' }, t('ungrouped')),
            h('span', { className: 'tkx-folder-count' }, String(ungrouped)))),
        h('div', { className: 'tkx-rail-foot' },
          h('button', {
            type: 'button', className: 'tkx-rail-link',
            onClick: function () { props.openFolderDialog({ mode: 'add', parentId: '' }); },
          }, h(IconPlusOutlineRegular, { size: 12 }), t('menu.newFolder'))));

      var search = h('div', { className: 'tkx-search' },
        h(IconSearchOutlineRegular, { size: 14 }),
        h('input', {
          value: query,
          placeholder: t('conn.searchPh'),
          'aria-label': t('conn.searchPh'),
          onChange: function (e) { setQuery(e.target.value); },
        }),
        query ? h('button', { type: 'button', className: 'tkx-search-clear', 'aria-label': t('clearSearch'), onClick: function () { setQuery(''); } }, h(IconCloseOutlineRegular, { size: 12 })) : null);

      var filterOptions = [
        { value: 'all', label: t('conn.filterAll') },
        { value: 'tested', label: t('conn.filterTested') },
        { value: 'untested', label: t('conn.filterUntested') },
        { value: 'failed', label: t('conn.filterFailed') },
      ];
      var tools = h('div', { className: 'tkx-main-tools' },
        search,
        h('div', { className: 'tkx-filter' },
          h(SelectMenu, { value: filter, options: filterOptions, onChange: setFilter })),
        h('div', { className: 'tkx-view-toggle' },
          h('button', {
            type: 'button', className: viewMode === 'grid' ? 'is-active' : '', title: t('conn.grid'), 'aria-label': t('conn.grid'), 'aria-pressed': viewMode === 'grid',
            onClick: function () { setViewMode('grid'); },
          }, h(IconGridGlyph, { size: 14 })),
          h('button', {
            type: 'button', className: viewMode === 'list' ? 'is-active' : '', title: t('conn.list'), 'aria-label': t('conn.list'), 'aria-pressed': viewMode === 'list',
            onClick: function () { setViewMode('list'); },
          }, h(IconListGlyph, { size: 14 }))));

      var cards = visibleHosts.map(function (host) {
        return h(ConnectionCard, {
          key: host.id,
          host: host,
          t: t,
          folders: folders,
          testStatus: testStatus,
          testingId: state.testing && state.testing.id,
          activeId: state.form && state.form.mode === 'edit' ? state.form.id : '',
          list: viewMode === 'list',
          query: query,
          triggerProps: menuProps({ kind: 'remote-host', value: { hostId: host.id } }),
          onTest: props.testConnection,
          onEdit: props.beginEdit,
          onDelete: props.requestDelete,
        });
      });

      function skeleton() {
        return h('div', { className: 'tkx-conn-grid' }, [0, 1, 2, 3, 4, 5].map(function (index) {
          return h('div', { className: 'tkx-skel-card', key: index },
            h('span', { className: 'tkx-skel tkx-skel-icon' }),
            h('div', { className: 'tkx-skel-lines' },
              h('span', { className: 'tkx-skel tkx-skel-line', style: { width: 42 + index * 5 + '%' } }),
              h('span', { className: 'tkx-skel tkx-skel-line', style: { width: 64 - index * 4 + '%' } })));
        }));
      }

      var body;
      if (state.status === 'idle' || state.status === 'loading') {
        body = skeleton();
      } else if (state.status === 'error') {
        body = h('div', { className: 'tkx-empty' },
          h('div', { className: 'tkx-empty-title' }, t('loadError')),
          h('div', { className: 'tkx-empty-actions' }, h(Button, { variant: 'primary', size: 'sm', onClick: props.load }, t('retry'))));
      } else if (state.status === 'unavailable') {
        body = h('div', { className: 'tkx-empty' }, h('div', { className: 'tkx-empty-body' }, t('unavailable')));
      } else if (!q && !activeFolder && hosts.length === 0 && folderCount === 0) {
        body = h('div', { className: 'tkx-empty' },
          h('div', { className: 'tkx-empty-art' }, h(ServerGlyph, { size: 30 })),
          h('h3', { className: 'tkx-empty-title' }, t('emptyTitle')),
          h('p', { className: 'tkx-empty-body' }, t('empty.first')),
          h('div', { className: 'tkx-empty-actions' },
            h(Button, { variant: 'primary', size: 'sm', icon: h(IconPlusOutlineRegular, { size: 14 }), onClick: function () { props.beginAdd(''); } }, t('newConnection')),
            (state.detected || []).length > 0
              ? h(Button, { variant: 'outline', size: 'sm', icon: h(IconDownloadOutlineRegular, { size: 14 }), onClick: function () { setImportOpen(true); } }, t('emptyImport'))
              : h(Button, { variant: 'outline', size: 'sm', icon: h(FolderGlyph, { size: 14 }), onClick: function () { props.openFolderDialog({ mode: 'add', parentId: '' }); } }, t('menu.newFolder'))));
      } else if (!q && folderHostTotal === 0) {
        var emptyFolderTitle = activeFolder === '__root__' ? t('conn.emptyUngrouped')
          : activeFolder ? t('folder.empty') : t('emptyTitle');
        body = h('div', { className: 'tkx-empty' },
          h('h3', { className: 'tkx-empty-title' }, emptyFolderTitle),
          activeFolder !== '__root__' ? h('div', { className: 'tkx-empty-actions' },
            h(Button, { variant: 'primary', size: 'sm', icon: h(IconPlusOutlineRegular, { size: 14 }), onClick: function () { props.beginAdd(activeFolder); } }, t('newConnection'))) : null);
      } else if (visibleHosts.length === 0) {
        body = h('div', { className: 'tkx-empty' },
          h('div', { className: 'tkx-empty-title' }, q ? t('noMatch', { q: query.trim() }) : t('conn.noStatusMatch')),
          h('div', { className: 'tkx-empty-actions' },
            h(Button, { variant: 'outline', size: 'sm', onClick: function () { setQuery(''); setFilter('all'); } }, filter === 'all' ? t('clearSearch') : t('conn.clearFilters'))));
      } else {
        body = h('div', { className: viewMode === 'list' ? 'tkx-conn-list' : 'tkx-conn-grid' }, cards);
      }

      var main = h('section', { className: 'tkx-main' },
        h('div', { className: 'tkx-main-head' },
          h('div', { className: 'tkx-main-title' },
            h('h3', null, activeFolderLabel),
            h('span', null, t('conn.count', { count: visibleHosts.length }))),
          tools),
        errorNode,
        noticeNode,
        detectErrorNode,
        body,
        h(DetectedHostsPanel, {
          t: t,
          detected: state.detected || [],
          open: importOpen,
          query: query,
          importing: state.importing,
          onToggle: function () { setImportOpen(!importOpen); },
          onImport: props.importDetected,
          onImportAll: props.importAllDetected,
        }));

      var pendHost = null;
      if (state.pendingDelete != null) {
        for (var pi = 0; pi < hosts.length; pi += 1) {
          if (String(hosts[pi].id) === String(state.pendingDelete)) { pendHost = hosts[pi]; break; }
        }
      }

      var deleteModal = pendHost ? h(DeleteHostDialog, {
        host: pendHost,
        t: t,
        workspaces: state.deleteWorkspaces,
        workspacesError: state.deleteWorkspacesError,
        confirmed: !!state.deleteConfirmed,
        deleting: !!state.deleting,
        onToggleConfirm: props.setDeleteConfirmed,
        onCancel: props.cancelDelete,
        onConfirm: props.confirmDelete,
        onRetryWorkspaces: function () { props.requestDelete(pendHost.id); },
      }) : null;

      var testDialogNode = h(ConnectionTestDialog, {
        dialog: state.testDialog,
        t: t,
        onClose: props.dismissTest,
        onRetest: props.retestTestDialog,
      });

      var editorNode = h(ConnectionEditorV2, {
        form: state.form,
        state: state,
        t: t,
        hosts: hosts,
        patchForm: props.patchForm,
        saveForm: props.saveForm,
        cancelForm: props.cancelForm,
        testConnectionForm: props.testConnectionForm,
        dismissFormTest: props.dismissFormTest,
      });

      var folderDialogNode = state.folderDialog ? h(FolderDialog, {
        dialog: state.folderDialog,
        t: t,
        error: state.folderDialogError,
        saving: state.folderDialogSaving,
        onChange: props.patchFolderDialog,
        onSubmit: props.saveFolderDialog,
        onCancel: props.cancelFolderDialog,
      }) : null;

      var pendingFolder = state.pendingFolderDelete != null ? (state.folders || {})[state.pendingFolderDelete] : null;
      var folderSummary = pendingFolder
        ? folderDeleteSummary(state.folders || {}, state.hosts || {}, state.pendingFolderDelete)
        : { folders: 0, hosts: 0 };
      var folderDeleteModal = pendingFolder ? h(Modal, {
        open: true,
        onClose: props.cancelDeleteFolder,
        title: t('folder.deleteTitle', { name: pendingFolder.name || '' }),
        closeLabel: t('cancel'),
        description: t('folder.deleteHint', { folders: folderSummary.folders, hosts: folderSummary.hosts }),
        className: 'dsh-delete-modal tk-delete-dialog',
        footer: h(React.Fragment, null,
          h(Button, { variant: 'outline', size: 'sm', disabled: state.folderDeleting, onClick: props.cancelDeleteFolder }, t('cancel')),
          h(Button, { variant: 'primary', size: 'sm', className: 'tk-danger-btn', disabled: state.folderDeleting, onClick: props.confirmDeleteFolder }, t('menu.delete'))),
      }) : null;

      var versionFooter = h('div', { className: 'tkx-version' },
        h('span', null, 'dsh-remote-workspace' + (update && update.current ? ' v' + update.current : '')),
        update && update.updateAvailable
          ? h('button', {
              type: 'button', className: 'tkx-version-link',
              onClick: function () {
                var url = update && typeof update.url === 'string' ? update.url : '';
                if (!url) return;
                try { window.open(url, '_blank', 'noopener,noreferrer'); } catch (e) {}
              },
            }, t('updateAvailable', { version: update.latest }))
          : update && !update.error && update.latest
            ? h('span', { className: 'tkx-version-ok' }, t('upToDate'))
            : null);

      return h(React.Fragment, null,
        h('div', { className: 'tk-page tkx-page' },
          header,
          stats,
          h('div', { className: 'tkx-body' }, rail, main),
          versionFooter),
        editorNode,
        testDialogNode,
        deleteModal,
        folderDeleteModal,
        folderDialogNode,
        h(TrustHostKeyModal, {
          info: state.trustHostKey,
          t: t,
          onCancel: props.cancelTrust,
          onTrust: props.trustAndRetry,
        }));
    }

    // ---------- left sidebar panel (main column) ----------
    // The host manager lives in the left sidebar's global panel list. The sidebar
    // button id and the main panel key share 'ssh-hosts', so the shell wires the
    // button to this panel; no extra navigation code is needed.
    function SshHostsPanel(props) {
      return React.createElement("div", { className: "tk-panel-host" },
        React.createElement(SshHostsSection, props)
      );
    }

    // Sidebar icon: a terminal screen, drawn at the size the shell asks for and
    // coloured with currentColor so the theme owns its normal/selected state.
    function SshHostsIcon(props) {
      var size = props && typeof props.size === "number" ? props.size : 16;
      return React.createElement("svg", {
        className: "tk-nav-icon",
        "aria-hidden": true,
        focusable: false,
        width: size,
        height: size,
        viewBox: "0 0 16 16",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.2,
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
        React.createElement("rect", { x: 2, y: 3, width: 12, height: 7.5, rx: 1.4 }),
        React.createElement("path", { d: "M5.2 6.2l1.6 1.3-1.6 1.3" }),
        React.createElement("path", { d: "M8.8 8.8h2" }),
        React.createElement("path", { d: "M5.5 13h5" })
      );
    }

    // ---------- combined directory-flow occupant ----------
    // Fills BOTH directoryFlow holes (conversation.hero.workspace /
    // sidebar.workspaces) at priority -1 — shadowing the stock browse picker,
    // which registers at default priority 0 (single slots are unique per
    // priority; lowest renders — dsh-client-ui-slots/lib/index.js:68-73,122).
    // One dialog, two tabs:
    //   local    — simplified local directory browser over the official wire
    //              face ctx.uiWorkspace.listDirectory/createDirectory
    //              (dsh-client-ui-workspace/lib/client.js:1560-1573). Entries are the
    //              host-side DIRECTORY children, name-sorted, so no client-side
    //              sort; showHidden is deliberately omitted (simplification).
    //   remote   — the remote directory-flow logic (pick host → browse →
    //              createPlaceholder → onPicked(localPath)).
    // Outcome contract: each open reports exactly ONE result. The combined
    // component owns the generation + reported refs (bumped on the open rising
    // edge during render — before the active tab's effects fire) and hands both
    // tabs the shared reportOutcome.
    // Normalize the editable remote directory field. The path is deliberately a
    // literal POSIX path: the only expansion is a leading "~" (or "~/") against
    // the selected host's server-resolved home. Environment variables, globs,
    // "~user" and relative paths are not interpreted.
    function normalizeRemoteDirDraft(value, home) {
      var raw = typeof value === 'string' ? value : '';
      if (/[\u0000-\u001f\u007f]/.test(raw)) return { ok: false, reason: 'invalid' };
      var text = raw.trim();
      if (!text) return { ok: false, reason: 'empty' };
      if (text === '~' || text.indexOf('~/') === 0) {
        var base = typeof home === 'string' ? home : '';
        if (!base || base.charAt(0) !== '/' || /[\u0000-\u001f\u007f]/.test(base)) {
          return { ok: false, reason: 'home-unknown' };
        }
        text = text === '~' ? base : base.replace(/\/+$/, '') + '/' + text.slice(2);
      }
      if (text.charAt(0) !== '/') return { ok: false, reason: 'absolute' };
      var segments = text.split('/');
      var parts = [];
      for (var i = 0; i < segments.length; i++) {
        var segment = segments[i];
        if (!segment || segment === '.') continue;
        if (segment === '..') {
          if (parts.length > 0) parts.pop();
          continue;
        }
        parts.push(segment);
      }
      return { ok: true, path: '/' + parts.join('/') };
    }

    // The gateway only forwards an error message, so directory browsing gets a
    // small, ordered classifier rather than rendering the transport error as
    // the user-facing text. The raw message is kept for the technical-details
    // disclosure. Strip the target path before matching so a folder named
    // "auth" or "timeout" cannot change the diagnosis.
    function remotePickerFailureMessage(value) {
      if (typeof value === 'string') return value;
      if (!value || typeof value !== 'object') return value == null ? '' : String(value);
      if (value.error && typeof value.error === 'object' && typeof value.error.message === 'string') return value.error.message;
      if (typeof value.message === 'string') return value.message;
      if (value.rpcError && typeof value.rpcError === 'object' && typeof value.rpcError.message === 'string') return value.rpcError.message;
      if (typeof value.error === 'string') return value.error;
      return '';
    }

    function remotePickerFailureKind(value, path) {
      var message = remotePickerFailureMessage(value);
      var stage = value && typeof value === 'object' && typeof value.stage === 'string' ? value.stage : '';
      var code = value && typeof value === 'object' && value.code != null ? String(value.code) : '';
      var sftpStatus = value && typeof value === 'object' && Number.isInteger(value.sftpStatus) ? value.sftpStatus : null;
      if (path && typeof path === 'string' && path.length > 1) message = message.split(path).join(' ');
      var probe = message + ' ' + stage + ' ' + code;

      if (stage === 'verify-host-key'
        || /host[-_ ]?key|known_hosts|remote host identification has changed|verification failed/i.test(probe)) return 'hostKey';
      if (stage === 'auth'
        || /all configured authentication methods failed|authentication (?:failed|failure|error|rejected)|auth failed|unable to authenticate|no supported authentication methods|permission denied \(publickey|permission denied.*please try again|userauth|invalid (?:username|password|credentials)|incorrect password|bad password|login incorrect|password authentication failed|encrypted private key|too many authentication failures/i.test(probe)) return 'auth';
      if (/too many open ssh connections|connection limit (?:reached|exceeded)|too many connections|maximum .*connections/i.test(probe)) return 'limit';
      if (/ENAMETOOLONG|file name too long|path too long|name too long|路径太长|文件名过长/i.test(probe)) return 'tooLong';
      if (/ELOOP|too many levels of symbolic links|symbolic links? .*loop|symbolic link.*loop|symlink loop|符号链接.*循环/i.test(probe)) return 'loop';
      if (sftpStatus === 6 || sftpStatus === 7) return 'connection';
      if (sftpStatus === 2) return 'notFound';
      if (sftpStatus === 3) return 'permission';
      if (sftpStatus === 8) return 'unsupported';
      if (RF_TIMEOUT.test(probe)) return 'timeout';
      if (stage === 'connect' || stage === 'handshake' || stage === 'tcp' || RF_CONNECTION.test(probe)
        || /ENOTCONN|ECONNABORTED|EAI_AGAIN|could not connect|couldn.t connect|failed to connect|unable to connect|connection (?:closed|failed)|could not resolve|name or service not known|nodename nor servname/i.test(probe)) return 'connection';
      if (/SSH_FX_NOT_A_DIRECTORY|not a directory|ENOTDIR|not a folder|不是目录|不是文件夹/i.test(probe)) return 'notDirectory';
      if (RF_NOT_FOUND.test(probe) || /does not exist|no such directory|could not find|找不到/i.test(probe)) return 'notFound';
      if (RF_PERMISSION_ERROR.test(probe)) return 'permission';
      if (RF_ALREADY_EXISTS.test(probe)) return 'exists';
      if (RF_READ_ONLY.test(probe)) return 'readOnly';
      if (RF_DISK_FULL.test(probe)) return 'diskFull';
      if (/subsystem.*sftp|sftp.*subsystem|sftp.*(?:unavailable|disabled|not available)|no sftp|exec channel.*(?:disabled|unavailable|not available)|channel open failure|administratively prohibited/i.test(probe)) return 'unsupported';
      if (RF_UNSUPPORTED.test(probe)) return 'unsupported';
      if (sftpStatus === 4 || RF_SFTP_FAILURE.test(probe)) return 'server';
      return 'unknown';
    }

    function remotePickerIssueRetryable(kind) {
      return kind !== 'hostKey' && kind !== 'unsupported' && kind !== 'tooLong'
        && kind !== 'loop' && kind !== 'exists' && kind !== 'readOnly' && kind !== 'invalid';
    }

    function remotePickerIssue(operation, value, path, retry) {
      return {
        operation: operation || 'browse',
        kind: remotePickerFailureKind(value, path),
        detail: remotePickerFailureMessage(value),
        path: typeof path === 'string' ? path : '',
        retry: typeof retry === 'function' ? retry : null,
      };
    }

    function PickerIssueCard(props) {
      var issue = props.issue;
      var t = props.t;
      if (!issue) return null;
      var kind = issue.kind || 'unknown';
      var operation = issue.operation || 'browse';
      var hint = t('pickerErr.kind.' + kind + '.hint');
      if (operation === 'home' && (kind === 'invalid' || kind === 'unknown' || kind === 'server')) {
        hint += ' ' + t('pickerErr.homeAbsolute');
      }
      return React.createElement('div', { className: 'dsh-remote-issue', role: 'alert' },
        React.createElement('div', { className: 'dsh-remote-issue-title' }, t('pickerErr.title.' + operation)),
        issue.path ? React.createElement('div', { className: 'dsh-remote-issue-target' },
          t('pickerErr.target'), React.createElement('code', null, issue.path)) : null,
        React.createElement('p', { className: 'dsh-remote-issue-copy' }, t('pickerErr.kind.' + kind + '.reason')),
        React.createElement('p', { className: 'dsh-remote-issue-hint' }, hint),
        issue.detail ? React.createElement('details', { className: 'dsh-remote-issue-details' },
          React.createElement('summary', null, t('pickerErr.technical')),
          React.createElement('div', { className: 'dsh-remote-issue-detail' }, issue.detail)) : null,
        props.onRetry ? React.createElement('div', { className: 'dsh-remote-issue-actions' },
          React.createElement(Button, { variant: 'outline', size: 'sm', onClick: props.onRetry }, t('retry'))) : null
      );
    }

    function LocalFlowBody(props) {
      var t = props.t;
      var busy = props.busy;
      var onPicked = props.onPicked;
      var onCancel = props.onCancel;
      var onError = props.onError;
      var listDirectory = props.listDirectory;
      var createDirectory = props.createDirectory;
      var pickDirectory = props.pickDirectory;
      var nativeModeRef = props.nativeModeRef;
      var reportOutcome = props.reportOutcome;

      var cwdState = React.useState(null);
      var cwd = cwdState[0];
      var setCwd = cwdState[1];
      var homeState = React.useState('');
      var home = homeState[0];
      var setHome = homeState[1];
      var crumbsState = React.useState([]);
      var crumbs = crumbsState[0];
      var setCrumbs = crumbsState[1];
      var entriesState = React.useState([]);
      var entries = entriesState[0];
      var setEntries = entriesState[1];
      var loadingState = React.useState(false);
      var loading = loadingState[0];
      var setLoading = loadingState[1];
      var errorState = React.useState(null);
      var error = errorState[0];
      var setError = errorState[1];
      var creatingState = React.useState(false);
      var creating = creatingState[0];
      var setCreating = creatingState[1];
      var createErrorState = React.useState(null);
      var createError = createErrorState[0];
      var setCreateError = createErrorState[1];
      var newFolderState = React.useState(false);
      var newFolder = newFolderState[0];
      var setNewFolder = newFolderState[1];
      var draftState = React.useState('');
      var draft = draftState[0];
      var setDraft = draftState[1];
      var scanRef = React.useRef(null);
      // Native fallback: when the host has no browse capability, the local tab
      // switches to the system dialog (ctx.uiWorkspace.pickDirectory). nativeModeRef
      // is owned by the parent and remembered across tab switches / remounts so
      // that listDirectory is not retried repeatedly.
      var nativeModeState = React.useState(false);
      var nativeMode = nativeModeState[0];
      var setNativeMode = nativeModeState[1];
      var nativeFiredRef = React.useRef(false);
      var nativeCancelledState = React.useState(false);
      var nativeCancelled = nativeCancelledState[0];
      var setNativeCancelled = nativeCancelledState[1];

      function failureText(err) {
        if (err && typeof err === 'object') {
          if (err.rpcError && err.rpcError.message) return String(err.rpcError.message);
          if (err.message) return String(err.message);
        }
        return String(err);
      }
      function supersede() {
        if (scanRef.current) {
          try { scanRef.current.abort(); } catch (e) {}
          scanRef.current = null;
        }
      }
      // Unified call into the injected listDirectory: a synchronous throw or a
      // returned promise both converge to a promise.
      function list(path) {
        var gen = props.generationRef.current;
        supersede();
        var controller = new AbortController();
        scanRef.current = controller;
        var request = path === undefined || path === null ? undefined : path;
        setLoading(true);
        setError(null);
        Promise.resolve().then(function () {
          return listDirectory(request, controller.signal);
        }).then(function (listing) {
          if (gen !== props.generationRef.current || scanRef.current !== controller) return;
          scanRef.current = null;
          setLoading(false);
          setCwd(listing && listing.path ? listing.path : null);
          setHome(listing && listing.home ? listing.home : '');
          setCrumbs(listing && Array.isArray(listing.crumbs) ? listing.crumbs : []);
          setEntries(listing && Array.isArray(listing.entries) ? listing.entries : []);
          setCreateError(null);
        }, function (err) {
          if (gen !== props.generationRef.current || scanRef.current !== controller) return;
          scanRef.current = null;
          if (isBrowseCapabilityError(err)) {
            // Host has no browse capability (composed picker serves only "native"):
            // enter the fallback UI only — never auto-open the system dialog; the
            // explicit "choose local folder…" button triggers it on click.
            enterNativeMode();
            return;
          }
          setLoading(false);
          setError(t('local.loadFailed') + (request ? ': ' + request : '') + ' — ' + failureText(err));
        });
      }
      React.useEffect(function () {
        // When the environment is known to have only a native directory picker,
        // skip listDirectory and enter the fallback UI directly (never auto-open the
        // system dialog — the remembered nativeModeRef, held by the owner, persists
        // across tab switches / multiple opens, but "popup on entry" is removed; an
        // explicit button click triggers it).
        if (nativeModeRef && nativeModeRef.current) {
          enterNativeMode();
        } else {
          list(undefined);
        }
        return function () { supersede(); };
      }, []);

      function goUp() {
        if (!cwd || loading || busy || crumbs.length < 2) return;
        list(crumbs[crumbs.length - 2].path);
      }
      function goHome() {
        if (loading || busy) return;
        list(undefined);
      }
      function enter(entry) {
        if (!entry || !entry.path || loading || busy) return;
        list(entry.path);
      }
      function retry() {
        if (loading || busy) return;
        list(cwd === null || cwd === undefined ? undefined : cwd);
      }
      function openCurrent() {
        if (!cwd || loading || busy) return;
        reportOutcome(onPicked, cwd);
      }
      function toggleNewFolder() {
        if (loading || busy) return;
        setCreateError(null);
        setNewFolder(!newFolder);
        if (!newFolder) setDraft('');
      }
      function createFolder() {
        var name = String(draft || '').trim();
        if (!cwd || creating || !name) return;
        var gen = props.generationRef.current;
        setCreating(true);
        setCreateError(null);
        Promise.resolve().then(function () {
          return createDirectory(cwd, name);
        }).then(function () {
          if (gen !== props.generationRef.current) return;
          setCreating(false);
          setNewFolder(false);
          setDraft('');
          list(cwd);
        }, function (err) {
          if (gen !== props.generationRef.current) return;
          setCreating(false);
          setCreateError(t('local.createFailed') + ': ' + failureText(err));
        });
      }
      function onDraftKeyDown(e) {
        if (e.key === 'Enter') { e.preventDefault(); createFolder(); }
      }

      // ---- native system-dialog fallback ----
      // The official native picker (dsh-client-ui-directory-picker-native/lib/client.js)
      // pops the system dialog exactly once on the open rising edge and reports one
      // result; align with that when browse capability is missing (marker hit): each
      // "enter local tab" triggers one pick whose result goes through the shared
      // reportOutcome (picked → onPicked; failure → onError). Cancelling the system
      // dialog returns to this plugin dialog instead of closing the whole flow.
      // The system dialog cannot create folders, so native mode does not render
      // "new folder" (matching the official native picker).
      function fireNativePick() {
        if (nativeFiredRef.current) return;
        nativeFiredRef.current = true;
        var gen = props.generationRef.current;
        var fn = pickDirectory;
        Promise.resolve().then(function () { return fn(); }).then(function (path) {
          if (gen !== props.generationRef.current) return;
          if (path === null || path === undefined) {
            // Cancelling the system picker returns to the plugin's local picker.
            // It must not report an outcome: the workspace directory dialog stays
            // open so the user can retry or choose Cancel explicitly.
            nativeFiredRef.current = false;
            setNativeCancelled(true);
          } else {
            reportOutcome(onPicked, path);
          }
        }, function (err) {
          if (gen !== props.generationRef.current) return;
          reportOutcome(onError, failureText(err));
        });
      }
      // Split "entering the native fallback UI" from "triggering the system dialog"
      // into two separate actions: this only enters the fallback UI (showing
      // local.nativeHint + an explicit "choose local folder…" button) and never
      // auto-fires fireNativePick on mount (the system dialog never pops by itself;
      // it is user-triggered).
      function enterNativeMode() {
        if (nativeModeRef) nativeModeRef.current = true;
        setNativeMode(true);
        setNativeCancelled(false);
        setLoading(false);
        setError(null);
        setCreateError(null);
        setNewFolder(false);
      }
      function pickNative() {
        nativeFiredRef.current = false;
        setNativeCancelled(false);
        fireNativePick();
      }

      var rows;
      if (entries.length === 0) {
        rows = React.createElement('div', { className: 'dsh-remote-empty' }, t('local.empty'));
      } else {
        rows = React.createElement('div', { className: 'dsh-remote-list' }, entries.map(function (entry) {
          return React.createElement('button', {
            key: entry.path,
            type: 'button',
            className: 'dsh-remote-row',
            disabled: loading || busy,
            onClick: function () { enter(entry); },
            title: entry.path
          }, React.createElement(React.Fragment, null,
            React.createElement(IconFolderCloseRegular, { size: 14 }),
            React.createElement('span', { className: 'dsh-remote-row-name' }, entry.name)));
        }));
      }
      var pathBar = React.createElement('div', { className: 'dsh-remote-pathbar' },
        React.createElement('span', { className: 'dsh-remote-path', title: cwd || home }, cwd || home),
        React.createElement(Button, { variant: 'ghost', size: 'sm', disabled: loading || busy, onClick: goHome }, t('local.home')),
        React.createElement(Button, { variant: 'ghost', size: 'sm', disabled: loading || busy || crumbs.length < 2, onClick: goUp }, t('local.up')),
        React.createElement(Button, { variant: 'ghost', size: 'sm', disabled: !cwd || loading || busy, onClick: toggleNewFolder }, t('local.newFolder'))
      );
      var errorNode = error ? React.createElement(StatusNote, {
        state: 'error',
        text: error,
        onRetry: retry,
        retryLabel: t('retry')
      }) : null;
      var createNode = newFolder ? React.createElement('div', { className: 'dsh-newfolder' },
        React.createElement('label', { className: 'dsh-remote-label' }, t('local.folderName')),
        React.createElement('input', {
          className: 'dsh-newfolder-input',
          value: draft,
          placeholder: t('local.folderName'),
          disabled: creating,
          autoFocus: true,
          onChange: function (e) { setDraft(e.target.value); },
          onKeyDown: onDraftKeyDown
        }),
        createError ? React.createElement(StatusNote, { state: 'error', text: createError }) : null,
        React.createElement('div', { className: 'dsh-local-actions' },
          React.createElement(Button, { variant: 'ghost', size: 'sm', disabled: creating, onClick: toggleNewFolder }, t('cancel')),
          React.createElement(Button, { variant: 'primary', size: 'sm', disabled: creating || !String(draft || '').trim(), onClick: createFolder }, t('local.create'))
        )
      ) : null;
      if (nativeMode) {
        // Native fallback UI: explanatory text + an explicit "choose local folder…"
        // button (clicking it pops the system dialog) + cancel — no directory list
        // and no "new folder", aligned with the official native picker.
        return React.createElement('div', { className: 'dsh-remote-browse is-native' },
          React.createElement('div', { className: 'dsh-remote-native' },
            React.createElement('span', { className: 'dsh-remote-native-icon' }, React.createElement(IconFolderCloseRegular, { size: 22 })),
            React.createElement('strong', { className: 'dsh-remote-native-title' }, t('local.nativeTitle')),
            React.createElement('p', { className: 'dsh-remote-native-desc' }, t('local.nativeHint')),
            React.createElement('div', { className: 'dsh-local-actions' },
              React.createElement(Button, {
                variant: 'primary',
                size: 'sm',
                disabled: busy,
                onClick: pickNative
              }, nativeCancelled ? t('local.nativeAgain') : t('local.nativePick')),
              React.createElement(Button, {
                variant: 'ghost',
                size: 'sm',
                disabled: busy,
                onClick: onCancel
              }, t('cancel'))
            )
          )
        );
      }
      return React.createElement('div', { className: 'dsh-remote-browse' },
        pathBar,
        rows,
        loading ? React.createElement('div', { className: 'dsh-remote-hint' }, t('local.loading')) : null,
        errorNode,
        createNode,
        React.createElement('div', { className: 'dsh-local-actions' },
          React.createElement(Button, { variant: 'outline', size: 'sm', disabled: busy, onClick: props.onCancel }, t('cancel')),
          React.createElement(Button, {
            variant: 'primary',
            size: 'sm',
            disabled: !cwd || loading || busy,
            onClick: openCurrent
          }, t('local.open'))
        )
      );
    }

    function RemoteFlowBody(props) {
      var t = props.t;
      var busy = props.busy;
      var onPicked = props.onPicked;
      var onError = props.onError;
      var reportOutcome = props.reportOutcome;
      var adoptingRef = props.adoptingRef;
      var onSelectHost = props.onSelectHost;
      var initialHostId = props.initialHostId;
      var ssh = {
        listHosts: props.listHosts,
        listRemoteDir: props.listRemoteDir,
        mkdirRemotePath: props.mkdirRemotePath,
        resolveRemoteHome: props.resolveRemoteHome,
        createPlaceholder: props.createPlaceholder,
        trustHostKey: props.trustHostKey,
      };

      // TOFU trust state for directory browsing (local state; the dialog is rendered
      // inside this component's returned Fragment).
      // trustInfo = { hostId, host, port, keyType, fingerprint, rawKeyBase64, retry, trusting, error }.
      var HKU_STAGE = 'host-key-unknown';
      var trustState = React.useState(null);
      var trustInfo = trustState[0];
      var setTrustInfo = trustState[1];
      // Detect host-key-unknown from a gateway response (the browse method returns it
      // as a "value" and the gateway wraps it as {ok:true, value:{ok:false,stage,...}}).
      function hostKeyInfoOf(response) {
        if (response && typeof response === 'object') {
          var value = response.ok === true ? response.value : response;
          if (value && typeof value === 'object' && value.stage === HKU_STAGE) return value;
        }
        return null;
      }
      function openTrust(info) {
        setTrustInfo({
          hostId: info.hostId, host: info.host, port: info.port, keyType: info.keyType,
          fingerprint: info.fingerprint, rawKeyBase64: info.rawKeyBase64,
          retry: info.retry, trusting: false, error: null
        });
      }
      function cancelTrust() { setTrustInfo(null); }
      function trustAndRetry() {
        if (!trustInfo) return;
        setTrustInfo(Object.assign({}, trustInfo, { trusting: true, error: null }));
        call('trustHostKey', trustInfo.hostId, trustInfo.rawKeyBase64, trustInfo.fingerprint, null).then(function (response) {
          if (!response || !response.ok) {
            setTrustInfo(Object.assign({}, trustInfo, { trusting: false, error: messageOfRemote(response, t('placeholderFailed')) }));
            return;
          }
          setTrustInfo(null);
          if (typeof trustInfo.retry === 'function') { try { trustInfo.retry(); } catch (e) {} }
        }, function (err) {
          setTrustInfo(Object.assign({}, trustInfo, { trusting: false, error: messageOf(err) }));
        });
      }

      var phaseState = React.useState('hosts');
      var phase = phaseState[0];
      var setPhase = phaseState[1];
      var hostsState = React.useState([]);
      var hosts = hostsState[0];
      var setHosts = hostsState[1];
      var hostIdState = React.useState('');
      var hostId = hostIdState[0];
      var setHostId = hostIdState[1];
      var cwdState = React.useState('');
      var cwd = cwdState[0];
      var setCwd = cwdState[1];
      var entriesState = React.useState([]);
      var entries = entriesState[0];
      var setEntries = entriesState[1];
      var stackState = React.useState([]);
      var stack = stackState[0];
      var setStack = stackState[1];
      var loadingState = React.useState(false);
      var loading = loadingState[0];
      var setLoading = loadingState[1];
      // Structured browse/selection issue; it also carries the retry callback
      // for the exact failed operation. This replaces separate raw-error and
      // retry-description states that could drift apart.
      var issueState = React.useState(null);
      var issue = issueState[0];
      var setIssue = issueState[1];
      var hostsIssueState = React.useState(null);
      var hostsIssue = hostsIssueState[0];
      var setHostsIssue = hostsIssueState[1];
      var adoptingState = React.useState(false);
      var adopting = adoptingState[0];
      var setAdopting = adoptingState[1];
      var autoBrowseRef = React.useRef(false);
      // Every host resolve and directory listing takes a navigation token. A
      // response is applied only while its token is still current, so a late
      // listing from an earlier host/path cannot overwrite the latest choice.
      var navSeqRef = React.useRef(0);
      var pathInputRef = React.useRef(null);
      var pendingPathFocusRef = React.useRef(false);
      var pathDraftState = React.useState('');
      var pathDraft = pathDraftState[0];
      var setPathDraft = pathDraftState[1];
      var pathErrorState = React.useState(null);
      var pathError = pathErrorState[0];
      var setPathError = pathErrorState[1];
      var pathBlockedState = React.useState(false);
      var pathBlocked = pathBlockedState[0];
      var setPathBlocked = pathBlockedState[1];
      var homePathState = React.useState('');
      var homePath = homePathState[0];
      var setHomePath = homePathState[1];
      // Type-ahead filter over the current directory. Cleared on every navigation
      // so the next folder always opens with its full listing.
      var filterState = React.useState('');
      var filter = filterState[0];
      var setFilter = filterState[1];
      var filterRef = React.useRef(null);
      var newFolderState = React.useState(false);
      var newFolder = newFolderState[0];
      var setNewFolder = newFolderState[1];
      var newFolderDraftState = React.useState('');
      var newFolderDraft = newFolderDraftState[0];
      var setNewFolderDraft = newFolderDraftState[1];
      var newFolderErrorState = React.useState(null);
      var newFolderError = newFolderErrorState[0];
      var setNewFolderError = newFolderErrorState[1];
      var newFolderBusyState = React.useState(false);
      var newFolderBusy = newFolderBusyState[0];
      var setNewFolderBusy = newFolderBusyState[1];
      var newFolderRef = React.useRef(null);
      React.useEffect(function () {
        if (newFolder && newFolderRef.current && typeof newFolderRef.current.focus === 'function') newFolderRef.current.focus();
      }, [newFolder]);

      // Unified call into the injected remote method: a synchronous throw or a
      // returned promise both converge to a promise.
      function call(name) {
        var args = Array.prototype.slice.call(arguments, 1);
        var fn = ssh[name];
        try {
          return Promise.resolve(fn.apply(ssh, args));
        } catch (err) {
          return Promise.reject(err);
        }
      }
      function messageOfRemote(response, fallback) {
        return response && response.error && response.error.message
          ? String(response.error.message)
          : (fallback || 'remote call failed');
      }
      function hostOptionLabel(host) {
        if (!host.folder) return host.title;
        return React.createElement('span', { className: 'dsh-remote-host-option' },
          React.createElement('span', { className: 'dsh-remote-host-option-name', title: host.title }, host.title),
          React.createElement('span', { className: 'dsh-remote-host-option-folder', title: host.folder }, '[' + host.folder + ']'));
      }

      // Load the host list (retryable): on failure set phase='error' and show an
      // inline error with a retry button instead of closing the dialog via
      // reportOutcome (avoids a dead end).
      function reloadHosts() {
        var gen = props.generationRef.current;
        setAdopting(false);
        setLoading(true);
        setIssue(null);
        setHostsIssue(null);
        setPhase('hosts');
        call('listHosts').then(function (response) {
          if (gen !== props.generationRef.current) return;
          setLoading(false);
          if (!response || !response.ok) {
            setPhase('error');
            setHostsIssue(remotePickerIssue('hosts', response, '', reloadHosts));
            return;
          }
          var dict = (response.value && response.value.hosts) || {};
          var folders = (response.value && response.value.folders) || {};
          var list = [];
          for (var id in dict) {
            if (!Object.prototype.hasOwnProperty.call(dict, id)) continue;
            var entry = dict[id] && typeof dict[id] === 'object' ? dict[id] : {};
            var meta = remoteHostPickerLabel(Object.assign({}, entry, { id: entry.id != null ? entry.id : id }), folders);
            list.push({ id: id, title: meta.title, folder: meta.folder, triggerLabel: meta.label });
          }
          list.sort(function (a, b) {
            var an = String(a.title).toLowerCase() + '\u0000' + String(a.folder).toLowerCase();
            var bn = String(b.title).toLowerCase() + '\u0000' + String(b.folder).toLowerCase();
            return an < bn ? -1 : an > bn ? 1 : 0;
          });
          setHosts(list);
          setPhase(list.length === 0 ? 'empty' : 'hosts');
          // Restore the previously selected host (if any) — auto-enter browse only on
          // the initial load; a retry does not repeat it.
          if (!autoBrowseRef.current && initialHostId) {
            for (var ai = 0; ai < list.length; ai++) {
              if (String(list[ai].id) === String(initialHostId)) {
                autoBrowseRef.current = true;
                startBrowse(initialHostId);
                break;
              }
            }
          }
        }, function (err) {
          if (gen !== props.generationRef.current) return;
          setLoading(false);
          setPhase('error');
          setHostsIssue(remotePickerIssue('hosts', err, '', reloadHosts));
        });
      }
      // On the open rising edge (component mounts with open=true): load the host
      // list; results are guarded by the shared generation.
      React.useEffect(function () {
        reloadHosts();
      }, []);

      function listInto(host, path, history, fromPath) {
        var gen = props.generationRef.current;
        var seq = ++navSeqRef.current;
        fromPath = fromPath === true;
        var retryList = function () {
          pendingPathFocusRef.current = fromPath;
          listInto(host, path, history, fromPath);
        };
        setLoading(true);
        setIssue(null);
        setPathError(null);
        setFilter('');
        setNewFolder(false);
        setNewFolderDraft('');
        setNewFolderError(null);
        call('listRemoteDir', host, path).then(function (response) {
          if (gen !== props.generationRef.current || seq !== navSeqRef.current) return;
          setLoading(false);
          var hki = hostKeyInfoOf(response);
          if (hki) {
            // TOFU: directory-browse connection hits unknown; show the trust dialog,
            // then automatically retry listing the directory.
            // A typed target is not confirmed until its retry lists successfully;
            // cancelling trust must not leave the previous cwd adoptable under it.
            if (fromPath) setPathBlocked(true);
            openTrust({ hostId: host, host: hki.host, port: hki.port, keyType: hki.keyType, fingerprint: hki.fingerprint, rawKeyBase64: hki.rawKeyBase64, retry: function () { listInto(host, path, history, fromPath); } });
            return;
          }
          if (!response || !response.ok) {
            setIssue(remotePickerIssue('browse', response, path, retryList));
            if (fromPath) setPathBlocked(true);
            return;
          }
          setCwd(path);
          setStack(history);
          setEntries(Array.isArray(response.value) ? response.value : []);
          setPathDraft(path);
          setPathError(null);
          setPathBlocked(false);
          setIssue(null);
          pendingPathFocusRef.current = false;
          setPhase('browse');
        }, function (err) {
          if (gen !== props.generationRef.current || seq !== navSeqRef.current) return;
          setLoading(false);
          setIssue(remotePickerIssue('browse', err, path, retryList));
          if (fromPath) setPathBlocked(true);
        });
      }

      function startBrowse(host) {
        var gen = props.generationRef.current;
        var seq = ++navSeqRef.current;
        var retryHome = function () { startBrowse(host); };
        setHostId(host);
        setPhase('browse');
        setLoading(true);
        setIssue(null);
        setPathError(null);
        setPathBlocked(false);
        setHomePath('');
        setPathDraft('');
        pendingPathFocusRef.current = false;
        // Never show the previous host's listing under the new host: on a resolve
        // failure it would stay visible, and Retry / "Use this folder" would act on
        // a path that was never listed on this host.
        setEntries([]);
        setCwd('');
        setStack([]);
        setFilter('');
        setNewFolder(false);
        setNewFolderDraft('');
        setNewFolderError(null);
        call('resolveRemoteHome', host).then(function (home) {
          if (gen !== props.generationRef.current || seq !== navSeqRef.current) return;
          var hki = hostKeyInfoOf(home);
          if (hki) {
            // TOFU: directory-browse connection hits unknown; show the trust dialog,
            // then automatically retry resolveRemoteHome.
            setLoading(false);
            openTrust({ hostId: host, host: hki.host, port: hki.port, keyType: hki.keyType, fingerprint: hki.fingerprint, rawKeyBase64: hki.rawKeyBase64, retry: function () { startBrowse(host); } });
            return;
          }
          // The gateway wraps the host result as { ok: true, value: '/home/...' }; if
          // not unwrapped, home would remain an object, so read value and still verify
          // it is an absolute path.
          var resolved = unwrapRemoteResponse(home);
          if (typeof resolved === 'string' && resolved.startsWith('/')) {
            setHomePath(resolved);
            setPathDraft(resolved);
            listInto(host, resolved, [], false);
          } else {
            setLoading(false);
            if (home && home.ok === false) {
              setIssue(remotePickerIssue('home', home, '', retryHome));
            } else {
              setIssue({
                operation: 'home', kind: 'invalid',
                detail: remotePickerFailureMessage(home), path: '', retry: retryHome,
              });
            }
          }
        }, function (err) {
          if (gen !== props.generationRef.current || seq !== navSeqRef.current) return;
          setLoading(false);
          setIssue(remotePickerIssue('home', err, '', retryHome));
        });
      }

      function selectHost(id) {
        if (!id || loading || adopting) return;
        if (onSelectHost) onSelectHost(id);
        startBrowse(id);
      }
      function pathInputMessage(reason) {
        if (reason === 'empty') return t('pathEmpty');
        if (reason === 'invalid') return t('pathInvalid');
        if (reason === 'home-unknown') return t('pathHomeUnknown');
        return t('pathAbsolute');
      }
      function submitPath() {
        if (loading || adopting || busy || newFolderBusy) return;
        setNewFolder(false);
        setNewFolderDraft('');
        setNewFolderError(null);
        var parsed = normalizeRemoteDirDraft(pathDraft, homePath);
        if (!parsed.ok) {
          setPathError(parsed.reason);
          setIssue(null);
          setPathBlocked(true);
          pendingPathFocusRef.current = true;
          if (pathInputRef.current && typeof pathInputRef.current.focus === 'function') pathInputRef.current.focus();
          return;
        }
        var target = parsed.path;
        setPathError(null);
        setIssue(null);
        if (cwd && target === cwd) {
          setPathDraft(cwd);
          setPathBlocked(false);
          pendingPathFocusRef.current = false;
          if (filterRef.current && typeof filterRef.current.focus === 'function') filterRef.current.focus();
          return;
        }
        // A typed jump is a navigation like opening a folder: keep the old
        // directory in Back history and use the normalized target for the RPC.
        var history = stack.slice();
        if (cwd) history.push(cwd);
        setPathDraft(target);
        setPathBlocked(false);
        pendingPathFocusRef.current = true;
        listInto(hostId, target, history, true);
      }
      function enterDir(entry) {
        if (!entry || entry.type !== 'dir' || loading || adopting || busy || !cwd) return;
        pendingPathFocusRef.current = false;
        var next = stack.concat([cwd]);
        listInto(hostId, (cwd.endsWith('/') ? cwd : cwd + '/') + entry.name, next);
      }
      function toggleNewFolder() {
        if (loading || adopting || busy || pathBlocked) return;
        setNewFolderError(null);
        setNewFolderDraft('');
        setNewFolder(function (open) { return !open; });
      }
      function createRemoteFolder() {
        var name = String(newFolderDraft || '').trim();
        if (!name || newFolderBusy || loading || adopting || busy || pathBlocked || !cwd) return;
        var targetPath = (cwd.endsWith('/') ? cwd : cwd + '/') + name;
        setNewFolderBusy(true);
        setNewFolderError(null);
        var gen = props.generationRef.current;
        call('mkdirRemotePath', hostId, cwd, name).then(function (response) {
          if (gen !== props.generationRef.current) return;
          setNewFolderBusy(false);
          if (!response || response.ok !== true) {
            setNewFolderError(remotePickerIssue('create', response, targetPath, createRemoteFolder));
            return;
          }
          var value = response.value;
          if (value && value.ok === false) {
            setNewFolderError(remotePickerIssue('create', value, targetPath, createRemoteFolder));
            return;
          }
          setNewFolder(false);
          setNewFolderDraft('');
          setNewFolderError(null);
          listInto(hostId, cwd, stack);
        }, function (err) {
          if (gen !== props.generationRef.current) return;
          setNewFolderBusy(false);
          setNewFolderError(remotePickerIssue('create', err, targetPath, createRemoteFolder));
        });
      }
      function goBack() {
        if (stack.length === 0 || loading || adopting) return;
        pendingPathFocusRef.current = false;
        var history = stack.slice(0, -1);
        listInto(hostId, stack[stack.length - 1], history);
      }
      function goHome() {
        if (loading || adopting) return;
        pendingPathFocusRef.current = false;
        startBrowse(hostId);
      }
      function retry() {
        if (!issue || loading || adopting || busy || newFolderBusy) return;
        if (!remotePickerIssueRetryable(issue.kind) || typeof issue.retry !== 'function') return;
        issue.retry();
      }
      function retryNewFolder() {
        if (!newFolderError || newFolderBusy || loading || adopting || busy) return;
        if (!remotePickerIssueRetryable(newFolderError.kind) || typeof newFolderError.retry !== 'function') return;
        newFolderError.retry();
      }
      function adopt() {
        if (!cwd || pathBlocked || loading || adopting || busy) return;
        var gen = props.generationRef.current;
        setAdopting(true);
        adoptingRef.current = true;
        setIssue(null);
        call('createPlaceholder', hostId, cwd).then(function (response) {
          if (gen !== props.generationRef.current) return;
          setAdopting(false);
          adoptingRef.current = false;
          if (!response || !response.ok) {
            setIssue(remotePickerIssue('adopt', response, cwd, adopt));
            return;
          }
          var value = response.value;
          var localPath = value && typeof value.localPath === 'string' ? value.localPath : null;
          if (!localPath) {
            var invalid = remotePickerIssue('adopt', value, cwd, adopt);
            invalid.kind = 'invalid';
            if (!invalid.detail) invalid.detail = 'missing localPath';
            setIssue(invalid);
            return;
          }
          reportOutcome(onPicked, localPath);
        }, function (err) {
          if (gen !== props.generationRef.current) return;
          setAdopting(false);
          adoptingRef.current = false;
          setIssue(remotePickerIssue('adopt', err, cwd, adopt));
        });
      }

      // Case-insensitive substring filter, directories first, prefix matches before
      // later-in-the-name matches, then alphabetical — the stock host order minus the
      // rows that do not match what the user typed.
      function filterEntries(list, query) {
        var q = String(query || '').trim().toLowerCase();
        if (!q) return list;
        var out = [];
        for (var i = 0; i < list.length; i++) {
          if (String(list[i].name).toLowerCase().indexOf(q) !== -1) out.push(list[i]);
        }
        out.sort(function (a, b) {
          var ad = a.type === 'dir' ? 0 : 1;
          var bd = b.type === 'dir' ? 0 : 1;
          if (ad !== bd) return ad - bd;
          var ap = String(a.name).toLowerCase().indexOf(q) === 0 ? 0 : 1;
          var bp = String(b.name).toLowerCase().indexOf(q) === 0 ? 0 : 1;
          if (ap !== bp) return ap - bp;
          var an = String(a.name).toLowerCase();
          var bn = String(b.name).toLowerCase();
          return an < bn ? -1 : an > bn ? 1 : 0;
        });
        return out;
      }
      // Focus the filter when a directory is shown so the user can type the first
      // letters immediately (the dialog opened from a click; nothing else needs focus).
      React.useEffect(function () {
        // Do not steal focus to the input behind the TOFU dialog (typing would filter
        // the obscured list and Enter could start another listing).
        if (phase !== 'browse' || loading || adopting || trustInfo) return;
        if (pendingPathFocusRef.current) {
          pendingPathFocusRef.current = false;
          if (pathInputRef.current && typeof pathInputRef.current.focus === 'function') {
            pathInputRef.current.focus();
            return;
          }
        }
        if (filterRef.current && typeof filterRef.current.focus === 'function') filterRef.current.focus();
      }, [phase, cwd, loading, trustInfo]);

      var body = null;
      if (phase === 'hosts' || phase === 'empty' || phase === 'error') {
        var options = hosts.map(function (h) {
          return { value: h.id, label: hostOptionLabel(h), triggerLabel: h.triggerLabel };
        });
        var emptyOrError = null;
        if (phase === 'error') {
          var hostIssue = hostsIssue || {
            operation: 'hosts', kind: 'unknown', detail: '', path: '', retry: reloadHosts,
          };
          emptyOrError = React.createElement(PickerIssueCard, {
            t: t, issue: hostIssue,
            onRetry: remotePickerIssueRetryable(hostIssue.kind) && typeof hostIssue.retry === 'function' ? hostIssue.retry : null,
          });
        } else if (phase === 'empty') {
          // Remote empty state: value-directed text + a "go add host" CTA (clicking it
          // cancels the dialog and guides the user to the settings page).
          emptyOrError = React.createElement('div', { className: 'dsh-remote-empty', style: { flexDirection: 'column', gap: 10 } },
            React.createElement('div', null, t('noHosts')),
            React.createElement(Button, {
              variant: 'outline', size: 'sm', disabled: busy,
              onClick: props.onCancel
            }, t('select.remote.emptyCTA'))
          );
        }
        body = React.createElement('div', { className: 'dsh-remote-pick' },
          React.createElement('div', { className: 'dsh-remote-header' },
            React.createElement('div', { className: 'dsh-remote-hostbar' },
              React.createElement('span', { className: 'dsh-remote-hosticon' }, React.createElement(IconServerGlyphSmall, { size: 14 })),
              React.createElement('div', { className: 'dsh-remote-hostcontrol' },
                React.createElement(SelectMenu, {
                  value: hostId,
                  disabled: loading || phase === 'error',
                  placeholder: t('hostPh'),
                  options: options,
                  onChange: function (id) { selectHost(id); }
                })
              )
            )
          ),
          emptyOrError,
          loading ? React.createElement('div', { className: 'dsh-remote-hint' }, t('loading')) : null,
          React.createElement('div', { className: 'dsh-remote-footer' },
            React.createElement('div', { className: 'dsh-remote-actions' },
              React.createElement(Button, { variant: 'outline', size: 'sm', disabled: busy || adopting, onClick: props.onCancel }, t('cancel'))
            )
          )
        );
      } else if (phase === 'browse') {
        var visible = filterEntries(entries, filter);
        var listHead = React.createElement('div', { className: 'dsh-remote-list-head' },
          React.createElement('span', null, t('colName')),
          React.createElement('span', null, t('colModified')),
          React.createElement('span', null, t('colPermissions')),
          React.createElement('span', null, t('colOwner')));
        var newFolderEntry = newFolder ? React.createElement('div', { className: 'dsh-remote-newfolder-entry' },
          React.createElement('div', { className: 'dsh-remote-newfolder-row' },
            React.createElement(IconFolderCloseRegular, { size: 14 }),
            React.createElement('input', {
              ref: newFolderRef,
              type: 'text',
              className: 'dsh-remote-newfolder-input',
              value: newFolderDraft,
              placeholder: t('local.folderName'),
              'aria-label': t('local.newFolder'),
              autoComplete: 'off',
              disabled: newFolderBusy || loading || adopting || busy,
              onChange: function (event) { setNewFolderDraft(event.target.value); setNewFolderError(null); },
              onKeyDown: function (event) {
                if (event.key === 'Enter') { event.preventDefault(); createRemoteFolder(); }
                if (event.key === 'Escape' && !newFolderBusy) { event.preventDefault(); setNewFolder(false); setNewFolderDraft(''); setNewFolderError(null); }
              }
            }),
            React.createElement('button', {
              type: 'button', className: 'dsh-remote-newfolder-action is-primary',
              title: t('local.create'), 'aria-label': t('local.create'),
              disabled: newFolderBusy || loading || adopting || busy || !String(newFolderDraft || '').trim(),
              onClick: createRemoteFolder
            }, newFolderBusy ? React.createElement(IconLoadingOutlineRegular, { size: 13 }) : React.createElement(IconCheckOutlineRegular, { size: 13 })),
            React.createElement('button', {
              type: 'button', className: 'dsh-remote-newfolder-action',
              title: t('cancel'), 'aria-label': t('cancel'),
              disabled: newFolderBusy,
              onClick: function () { setNewFolder(false); setNewFolderDraft(''); setNewFolderError(null); }
            }, React.createElement(IconCloseOutlineRegular, { size: 13 }))
          ),
          newFolderError ? React.createElement(PickerIssueCard, {
            t: t, issue: newFolderError,
            onRetry: remotePickerIssueRetryable(newFolderError.kind) ? retryNewFolder : null,
          }) : null
        ) : null;
        var rows;
        if (visible.length === 0 && !newFolder) {
          // Keep the fixed-height list box even when nothing matches, so the dialog
          // does not resize as the filter narrows.
          rows = React.createElement('div', { className: 'dsh-remote-list' },
            listHead,
            React.createElement('div', { className: 'dsh-remote-empty' },
              filter.trim() ? t('filterNone', { query: filter.trim() }) : t('emptyDir')));
        } else {
          rows = React.createElement('div', { className: 'dsh-remote-list' },
            listHead,
            newFolderEntry,
            visible.map(function (entry) {
              var isDir = entry.type === 'dir';
              var nameCell = React.createElement('span', { className: 'dsh-remote-row-name' },
                isDir ? React.createElement(IconFolderCloseRegular, { size: 14 }) : null,
                React.createElement('span', { className: 'dsh-remote-row-label' }, entry.name));
              var time = remoteColumnTime(entry.mtime) || '—';
              var permissions = remoteNumericPermissions(entry) || '—';
              var owner = remoteOwnerName(entry);
              return React.createElement(isDir ? 'button' : 'div', {
                key: entry.name,
                type: isDir ? 'button' : undefined,
                className: 'dsh-remote-row dsh-remote-row-withmeta' + (isDir ? '' : ' dsh-remote-row-file'),
                disabled: isDir ? (loading || adopting || busy) : undefined,
                onClick: isDir ? function () { enterDir(entry); } : undefined,
                title: [entry.name, remoteMtimeText(entry.mtime), permissions, owner].filter(Boolean).join('\n')
              },
                nameCell,
                React.createElement('span', { className: 'dsh-remote-row-meta' }, time),
                React.createElement('span', { className: 'dsh-remote-row-meta' }, permissions),
                React.createElement('span', { className: 'dsh-remote-row-meta' }, owner));
            })
          );
        }
        var curHostLabel = '';
        for (var ci = 0; ci < hosts.length; ci++) {
          if (String(hosts[ci].id) === String(hostId)) { curHostLabel = hosts[ci].triggerLabel || hosts[ci].title; break; }
        }
        // Host switcher: when more than one host is configured show a SelectMenu so the
        // user can switch hosts mid-browse (re-browses the newly chosen host). A single
        // host stays a static pill as the "current host" label.
        var hostSwitcher;
        if (hosts.length > 1) {
          var switchOptions = hosts.map(function (h) { return { value: h.id, label: hostOptionLabel(h), triggerLabel: h.triggerLabel }; });
          hostSwitcher = React.createElement('div', { className: 'dsh-remote-hostswitch' },
            React.createElement(SelectMenu, {
              value: hostId,
              disabled: loading || adopting,
              options: switchOptions,
              onChange: function (id) { selectHost(id); }
            })
          );
        } else if (curHostLabel) {
          hostSwitcher = React.createElement(Pill, { active: true, className: 'dsh-remote-hostpill', title: curHostLabel }, curHostLabel);
        } else {
          hostSwitcher = React.createElement('span', { className: 'dsh-remote-hint' }, t('hostPh'));
        }
        var errorNode = issue ? React.createElement(PickerIssueCard, {
          t: t, issue: issue,
          onRetry: remotePickerIssueRetryable(issue.kind) && typeof issue.retry === 'function' ? retry : null,
        }) : null;
        var pathInput = React.createElement('input', {
          ref: pathInputRef,
          type: 'text',
          className: 'dsh-remote-path-input',
          value: pathDraft,
          placeholder: t('pathPh'),
          'aria-label': t('pathLabel'),
          title: pathDraft || cwd,
          autoComplete: 'off',
          autoCorrect: 'off',
          spellCheck: false,
          disabled: loading || adopting || busy || newFolderBusy,
          onChange: function (event) {
            setPathDraft(event.target.value);
            if (pathError) setPathError(null);
            if (issue) setIssue(null);
          },
          onKeyDown: function (event) {
            if (event.key !== 'Enter') return;
            if (event.nativeEvent && event.nativeEvent.isComposing) return;
            event.preventDefault();
            submitPath();
          }
        });
        var pathErrorNode = pathError ? React.createElement('div', {
          className: 'dsh-remote-path-error', role: 'alert'
        }, pathInputMessage(pathError)) : null;
        // Type-ahead: typing the first letters narrows the current directory; Enter
        // opens the first matching folder. The input is disabled while a listing or
        // adopt is in flight so keystrokes never race a navigation.
        var filterInput = React.createElement('div', { className: 'dsh-remote-filter' },
          React.createElement('span', { className: 'dsh-remote-filter-icon' }, React.createElement(IconSearchOutlineRegular, { size: 13 })),
          React.createElement('input', {
            ref: filterRef,
            type: 'text',
            value: filter,
            className: 'dsh-remote-filter-input',
            placeholder: t('filterPh'),
            autoComplete: 'off',
            autoCorrect: 'off',
            spellCheck: false,
            disabled: loading || adopting || busy || pathBlocked,
            onChange: function (event) { setFilter(event.target.value); },
            onKeyDown: function (event) {
              if (event.key !== 'Enter' || filter.trim() === '') return;
              var target = null;
              for (var fi = 0; fi < visible.length; fi++) {
                if (visible[fi].type === 'dir') { target = visible[fi]; break; }
              }
              if (target === null) return;
              event.preventDefault();
              enterDir(target);
            }
          }),
          filter ? React.createElement('button', {
            type: 'button', className: 'dsh-remote-filter-clear', title: t('filterClear'), 'aria-label': t('filterClear'),
            onClick: function () { setFilter(''); if (filterRef.current && filterRef.current.focus) filterRef.current.focus(); }
          }, React.createElement(IconCloseOutlineRegular, { size: 12 })) : null
        );
        var hostHeader = React.createElement('div', { className: 'dsh-remote-header' },
          React.createElement('div', { className: 'dsh-remote-hostbar' },
            React.createElement('span', { className: 'dsh-remote-hosticon' }, React.createElement(IconServerGlyphSmall, { size: 14 })),
            React.createElement('div', { className: 'dsh-remote-hostcontrol' }, hostSwitcher)
          ),
          React.createElement('div', { className: 'dsh-remote-navbar' },
            React.createElement('button', {
              type: 'button', className: 'dsh-remote-back',
              disabled: stack.length === 0 || loading || adopting,
              onClick: goBack, title: t('back'), 'aria-label': t('back')
            },
              React.createElement(IconChevronLeftOutlineRegular, { size: 13 }),
              React.createElement('span', null, t('back'))),
            pathInput,
            React.createElement(Button, {
              variant: 'ghost', size: 'sm',
              disabled: loading || adopting, onClick: goHome, title: t('home')
            }, t('home'))
          ),
          pathErrorNode,
          filterInput
        );
        body = React.createElement('div', { className: 'dsh-remote-browse' },
          hostHeader,
          pathBlocked ? null : rows,
          loading ? React.createElement('div', { className: 'dsh-remote-hint' }, t('loading')) : null,
          errorNode,
          React.createElement('div', { className: 'dsh-remote-footer' },
            !newFolder ? React.createElement(Button, {
              variant: 'outline', size: 'sm', disabled: !cwd || pathBlocked || loading || adopting || busy || newFolderBusy,
              icon: React.createElement(IconPlusOutlineRegular, { size: 13 }),
              onClick: toggleNewFolder
            }, t('local.newFolder')) : null,
            React.createElement('div', { className: 'dsh-remote-actions' },
              React.createElement(Button, { variant: 'outline', size: 'sm', disabled: busy || adopting, onClick: props.onCancel }, t('cancel')),
              React.createElement(Button, {
                variant: 'primary',
                size: 'sm',
                disabled: !cwd || pathBlocked || loading || busy || adopting,
                onClick: adopt
              }, adopting ? t('using') : t('use'))
            )
          )
        );
      }
      var trustModal = trustInfo ? React.createElement(TrustHostKeyModal, {
        info: trustInfo,
        t: t,
        onCancel: cancelTrust,
        onTrust: trustAndRetry
      }) : null;
      return React.createElement(React.Fragment, null, body, trustModal);
    }

    // Tab / host memory: persisted in browser localStorage because the client cannot
    // write the plugin namespace via api.settings (the host hard-codes an allow-list)
    // and no write channel may be added to src/remote.js. Keys follow the
    // dsh-ssh.ui.lastWorkspaceTab / dsh-ssh.ui.lastHostId convention without touching
    // host-config validation. Survives page refreshes; when localStorage is unavailable
    // it silently degrades to session-only memory.
    var UI_TAB_KEY = 'dsh-ssh.ui.lastWorkspaceTab';
    var UI_HOST_KEY = 'dsh-ssh.ui.lastHostId';
    function uiRead(key) {
      try { return (typeof window !== 'undefined' && window.localStorage) ? window.localStorage.getItem(key) : null; }
      catch (e) { return null; }
    }
    function uiWrite(key, value) {
      try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(key, value); } catch (e) {}
    }

    function DirectoryFlowCombined(props) {
      var open = props.open;
      var busy = props.busy;
      var t = props.t;
      var onPicked = props.onPicked;
      var onCancel = props.onCancel;
      var onError = props.onError;

      // Default tab unresolved (null) until memory / host-count parsing; deciding
      // means resolution is in progress (light loading).
      var tabState = React.useState(null);
      var tab = tabState[0];
      var setTab = tabState[1];
      var decidingState = React.useState(false);
      var deciding = decidingState[0];
      var setDeciding = decidingState[1];
      var generation = React.useRef(0);
      var reported = React.useRef(false);
      var adoptingRef = React.useRef(false);
      var prevOpen = React.useRef(false);
      // Native-fallback memory for the local tab: set when the host has no browse
      // capability; prevents retrying listDirectory for the rest of this open across
      // tab switches / remounts (enters the fallback UI only, never auto-pops).
      var nativeModeRef = React.useRef(false);
      var openRef = React.useRef(open);
      openRef.current = open;
      // On the open rising edge reset the result guard. Done during render — before
      // child effects fire — so the active tab's initial request gets the new generation.
      if (open !== prevOpen.current) {
        prevOpen.current = open;
        if (open) {
          generation.current += 1;
          reported.current = false;
          // An adopt from the previous open may still be in flight; its completion is
          // dropped by the generation check, so clear the guard here or Cancel would
          // stay disabled forever.
          adoptingRef.current = false;
        }
      }
      function reportOutcome(fn, value) {
        if (reported.current) return;
        reported.current = true;
        fn(value);
      }
      function cancel() {
        if (busy || adoptingRef.current || reported.current) return;
        reportOutcome(onCancel, undefined);
      }

      // On the open rising edge resolve the default tab: restore memory first; with
      // no memory, default smartly by configured host count (listHosts non-empty →
      // remote, else local); render light loading while unresolved.
      React.useEffect(function () {
        if (!open) return;
        var remembered = uiRead(UI_TAB_KEY);
        if (remembered === 'local' || remembered === 'remote') {
          setTab(remembered);
          setDeciding(false);
          return;
        }
        setDeciding(true);
        setTab(null);
        Promise.resolve().then(function () { return props.listHosts(); }).then(function (response) {
          if (!openRef.current) return;
          var dict = response && response.ok && response.value ? response.value.hosts : null;
          var has = !!(dict && typeof dict === 'object' && Object.keys(dict).length > 0);
          setTab(has ? 'remote' : 'local');
          setDeciding(false);
        }, function () {
          if (!openRef.current) return;
          setTab('local');
          setDeciding(false);
        });
      }, [open]);

      // Persist the memory when the tab is switched manually.
      function selectTab(next) {
        setTab(next);
        uiWrite(UI_TAB_KEY, next);
      }
      function rememberHost(id) {
        if (id) uiWrite(UI_HOST_KEY, String(id));
      }

      if (!open) return null;

      var shared = {
        busy: busy,
        t: t,
        reportOutcome: reportOutcome,
        generationRef: generation,
      };
      var body;
      if (tab === null || deciding) {
        // Light loading while unresolved (renders no tab content and never pops the
        // system dialog).
        body = React.createElement('div', { className: 'dsh-remote-empty' },
          React.createElement(IconLoadingOutlineRegular, { size: 14 }), ' ', t('loading'));
      } else if (tab === 'local') {
        body = React.createElement(LocalFlowBody, Object.assign({}, shared, {
          onPicked: onPicked,
          onCancel: cancel,
          onError: onError,
          listDirectory: props.listDirectory,
          createDirectory: props.createDirectory,
          pickDirectory: props.pickDirectory,
          nativeModeRef: nativeModeRef,
        }));
      } else {
        body = React.createElement(RemoteFlowBody, Object.assign({}, shared, {
          onPicked: onPicked,
          onCancel: cancel,
          onError: onError,
          adoptingRef: adoptingRef,
          listHosts: props.listHosts,
          listRemoteDir: props.listRemoteDir,
          mkdirRemotePath: props.mkdirRemotePath,
          resolveRemoteHome: props.resolveRemoteHome,
          createPlaceholder: props.createPlaceholder,
          trustHostKey: props.trustHostKey,
          onSelectHost: rememberHost,
          initialHostId: uiRead(UI_HOST_KEY) || '',
        }));
      }
      var tabBar = React.createElement('div', { className: 'dsh-tabs' },
        React.createElement('button', {
          type: 'button',
          className: 'dsh-tab' + (tab === 'local' ? ' active' : ''),
          onClick: function () { selectTab('local'); }
        }, t('tab.local')),
        React.createElement('button', {
          type: 'button',
          className: 'dsh-tab' + (tab === 'remote' ? ' active' : ''),
          onClick: function () { selectTab('remote'); }
        }, t('tab.remote'))
      );
      return React.createElement(Modal, {
        open: open,
        onClose: cancel,
        title: t('title'),
        closeLabel: t('cancel'),
        description: t('intro'),
        className: 'dsh-remote-dialog',
        children: React.createElement('div', { className: 'dsh-flow' },
          React.createElement('div', { className: 'dsh-remote-scope' },
            React.createElement('span', null, t('scopeA')),
            React.createElement('strong', null, t('scopeRemote')),
            React.createElement('span', null, t('scopeB')),
            React.createElement('strong', null, t('scopeLocal')),
            React.createElement('span', null, t('scopeC'))),
          tabBar,
          body)
      });
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Custom toolview for the bash tool card (a client-side override so the remote
    // placeholder cwd is displayed as a readable path).
    // ── Background ──
    // A remote-workspace session's cwd is a local placeholder directory
    // <root>/remote/<hostId>/<base64url(remote abs path)> (see src/router.js
    // mapRemoteToLocal / encodeRemotePath). The official bash card BashRow
    // (@deepseek-ai/dsh-client-ui-tool/lib/client.js:1146) displays only the last cwd
    // segment to the terminal promptLabel (primitives' promptLabel takes the last path
    // segment), so the user sees a base64 blob like
    // "L3Nydi93b3Jr".
    // ── Why it must be overridden client-side ──
    // The host-side presentCall only receives args (no session/routing context), and
    // the route depends on that base64 segment to decode the real remote path (the
    // directory name cannot change), so the bash tool view must be overridden on the
    // client.
    // ── Mechanism ──
    // 'tool.call.toolview' is a keyed slot (scope:session) dispatched by tool name
    // (dsh-client-ui-tool/lib/types/client/contract/slots.d.ts:20-25). The official bash
    // row registers key:'bash' at default priority 0 (dsh-client-ui-tool/lib/client.js:
    // 1252-1266); here the same key is registered at priority -1, and the lowest
    // priority renders (dsh-client-ui-slots/lib/index.js:68-73,122), taking over the
    // official bash view. The standard kit injects useSessions/sessionId/t etc. props
    // per session  — identical to what BashRow receives — so the official rendering can
    // be reproduced verbatim.
    // ── The single difference ──
    // Before rendering, the terminal card's cwd (its final displayed value) is decoded
    // from the remote placeholder: when it matches <...>/remote/<hostId>/<base64url>,
    // it is decoded into a readable remote path, otherwise returned as-is. A local
    // path never matches this shape, so its cwd passes through unchanged and displays
    // byte-identically to the official render (no regression).
    // The model/rendering logic is synced verbatim from
    // @deepseek-ai/dsh-client-ui-tool@0.1.0-rc.7 (pure display layer, no core changes;
    // follow the repo's existing "inlined verbatim copy" convention when syncing on
    // DSH upgrades).
    var SSH_BASH_CSS = {
      "ioLabel": "CY-8Ka_ioLabel",
      "chevron": "CY-8Ka_chevron",
      "leading": "CY-8Ka_leading",
      "ioSection": "CY-8Ka_ioSection",
      "chevronHover": "CY-8Ka_chevronHover",
      "inspectButton": "CY-8Ka_inspectButton",
      "iconIdle": "CY-8Ka_iconIdle",
      "card": "CY-8Ka_card",
      "ioCard": "CY-8Ka_ioCard",
      "sep": "CY-8Ka_sep",
      "title": "CY-8Ka_title",
      "terminal": "CY-8Ka_terminal",
      "bodyWrap": "CY-8Ka_bodyWrap",
      "ioText": "CY-8Ka_ioText",
      "root": "CY-8Ka_root",
      "ioDivider": "CY-8Ka_ioDivider",
      "errorSummary": "CY-8Ka_errorSummary",
      "visuallyHidden": "CY-8Ka_visuallyHidden",
      "summary": "CY-8Ka_summary"
    };
    // Join class names, skipping falsy ones (replaces clsx; keeps zero extra deps).
    function sshCx() {
      var out = "";
      for (var i = 0; i < arguments.length; i++) {
        if (arguments[i]) out = out === "" ? String(arguments[i]) : out + " " + String(arguments[i]);
      }
      return out;
    }
    // ── remote placeholder cwd → readable remote path (client mirror of the
    //    reversible determination in src/router.js) ──
    function sshIsValidHostId(s) {
      if (typeof s !== "string" || s.length === 0) return false;
      if (s === "." || s === "..") return false;
      return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(s);
    }
    function sshEncodeBase64Url(text) {
      var bytes = new TextEncoder().encode(String(text));
      var bin = "";
      for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    }
    // base64url (or a plain base64 variant) → string; invalid / irreversible /
    // non-UTF-8 input returns null (falls back to the original text).
    function sshDecodeBase64Url(enc) {
      if (typeof enc !== "string" || enc.length === 0) return null;
      if (!/^[A-Za-z0-9_-]+$/.test(enc)) return null;
      var b64 = enc.replace(/-/g, "+").replace(/_/g, "/");
      var bin;
      try {
        bin = atob(b64);
      } catch (e) {
        return null;
      }
      var bytes = new Uint8Array(bin.length);
      for (var j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
      var text;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch (e) {
        return null;
      }
      // Reversibility guard: only accept when a round-trip matches (excludes ambiguity /
      // false positives; isomorphic with the router).
      if (sshEncodeBase64Url(text) !== enc) return null;
      return text;
    }
    // Rewrite a placeholder prefix of the form <...>/remote/<hostId>/<base64url> in cwd
    // into a readable remote absolute path; any trailing path segments (subdirectories
    // under the placeholder) are re-appended. Non-matching input is returned unchanged
    // (local display stays byte-identical).
    function sshDecodeRemoteCwd(cwd) {
      if (typeof cwd !== "string" || cwd === "") return cwd;
      var segments = cwd.split(/[\\/]/);
      for (var i = segments.length - 2; i >= 2; i--) {
        if (segments[i - 1] !== "remote") continue;
        var hostId = segments[i];
        var enc = segments[i + 1];
        if (!sshIsValidHostId(hostId) || enc === void 0) return cwd;
        var remote = sshDecodeBase64Url(enc);
        if (remote === null || remote.charAt(0) !== "/") return cwd;
        var suffix = segments.slice(i + 2).join("/");
        return suffix === "" ? remote : remote.replace(/[\\/]+$/, "") + "/" + suffix;
      }
      return cwd;
    }
    // ═══════════════════════════════════════════════════════════════════════
    // Remote-workspace file links open where the right side shows them.
    // ── Background ──
    // A chat/tool-row file link is a dsh-resource://file/session/<id>/<path>
    // address opened through ctx.sidebarRight.openResource, which lets the tab
    // registry pick the viewing type. Earlier releases depended on
    // dsh-better-sidebar for the rich remote file panel, and that plugin's
    // `editor` type claimed every such address and read it from the LOCAL
    // filesystem. The panel is now a native DSH right-Sidebar tab registered by
    // this plugin itself, so no third-party UI host is involved anywhere in the
    // remote file flow.
    // ── Mechanism ──
    // The target decides the reader, not the conversation's cwd:
    //  * A remote reference goes to this plugin's own 「远程文件」 panel, opened
    //    as a DSH page tab with a navigation seed (params.__rwOpen) the body
    //    reads on arrival. When that page cannot take the open, DSH's native
    //    "text" type is the fallback and reads through the SFTP host bridge.
    //  * A local absolute file is re-addressed through a local Session. DSH's
    //    native preview, or better-sidebar's original editor when it claims the
    //    resource, then reads this machine and never enters the SFTP path.
    // Explicit caller-chosen kinds, placement, and unrecognisable addresses
    // keep the registry's routing. Guarded and idempotent: when the page type
    // is not registered (or the native "text" type is missing) nothing changes.
    var SSH_FILE_ADDRESS_BASE = "dsh-resource://file/";
    var SSH_FILE_ADDRESS_PREFIX = SSH_FILE_ADDRESS_BASE + "session/";
    // While a remote-workspace Session is on screen, the plugin TAKES OVER DSH's
    // `files` page kind (an extension-band registration shadows the builtin), so
    // the existing 「工作区文件」 entry/page IS the remote manager — no extra tab
    // type is added. Another extension holding the same kind (an enabled
    // better-sidebar, for instance) makes the takeover registration fail; the
    // standalone page below then keeps the panel reachable.
    var RW_FILES_TAKEOVER_KIND = "files";
    var RW_FILES_TAKEOVER_ID = "@xiaobaozi01/dsh-remote-workspace/workspace-files";
    var RW_REMOTE_FILES_KIND = "dsh-remote-workspace-files";
    var RW_REMOTE_FILES_ID = "@xiaobaozi01/dsh-remote-workspace/files";
    var RW_LOCAL_DIRECTORY_KIND = "dsh-remote-workspace-local-directory";
    var RW_LOCAL_DIRECTORY_ID = "@xiaobaozi01/dsh-remote-workspace/local-directory";
    // Optional better-sidebar compatibility bridge (see
    // installBetterSidebarFilesBridge): marks the wrapped editor body so a
    // second activation cannot double-wrap it.
    var BS_EDITOR_TAB = "editor";
    var BS_BRIDGE_MARK = "__dshRemoteFilesBridge";
    var sshSeedNonce = 0;

    /** The Session id of a session-scoped file address, or "" for any other address. */
    function sshFileAddressSessionId(address) {
      if (typeof address !== "string" || address.slice(0, SSH_FILE_ADDRESS_PREFIX.length) !== SSH_FILE_ADDRESS_PREFIX) return "";
      var rest = address.slice(SSH_FILE_ADDRESS_PREFIX.length).split("/");
      if (rest.length < 2 || rest[0] === "") return "";
      try { return decodeURIComponent(rest[0]); } catch (e) { return ""; }
    }

    /** The decoded path of a session-scoped file address, or null for any other address. */
    function sshFileAddressPath(address) {
      if (typeof address !== "string" || address.slice(0, SSH_FILE_ADDRESS_PREFIX.length) !== SSH_FILE_ADDRESS_PREFIX) return null;
      var rest = address.slice(SSH_FILE_ADDRESS_PREFIX.length).split("/");
      if (rest.length < 2 || rest[0] === "") return null;
      var segments = [];
      for (var i = 1; i < rest.length; i += 1) {
        try { segments.push(decodeURIComponent(rest[i])); } catch (e) { return null; }
      }
      return segments.join("/");
    }

    /**
     * Both file-address scopes DSH defines: a session-scoped address (relative
     * or absolute path read in a Session's filesystem) and a legacy absolute
     * address (the current machine, with no Session). Query and fragment
     * suffixes are not part of the file identity, as in DSH's own parser.
     */
    function sshFileAddressInfo(address) {
      if (typeof address !== "string" || address.slice(0, SSH_FILE_ADDRESS_BASE.length) !== SSH_FILE_ADDRESS_BASE) return null;
      var rest = address.slice(SSH_FILE_ADDRESS_BASE.length);
      var cut = rest.search(/[?#]/);
      if (cut >= 0) rest = rest.slice(0, cut);
      var slash = rest.indexOf("/");
      if (slash < 0) return null;
      var scope = rest.slice(0, slash);
      var body = rest.slice(slash + 1);
      if (scope === "session") {
        var first = body.indexOf("/");
        if (first <= 0 || first === body.length - 1) return null;
        var sessionId;
        var sessionPath = [];
        try {
          sessionId = decodeURIComponent(body.slice(0, first));
          var sessionParts = body.slice(first + 1).split("/");
          for (var i = 0; i < sessionParts.length; i += 1) sessionPath.push(decodeURIComponent(sessionParts[i]));
        } catch (e) { return null; }
        if (sessionId === "") return null;
        return { scope: "session", sessionId: sessionId, path: sessionPath.join("/") };
      }
      if (scope === "absolute") {
        var raw = body.split("/");
        var decoded = [];
        try {
          for (var j = 0; j < raw.length; j += 1) decoded.push(decodeURIComponent(raw[j]));
        } catch (e) { return null; }
        if (decoded.length === 0 || (decoded[0] === "" && decoded.length === 1)) return null;
        if (decoded[0] === "" && decoded.length > 1) return { scope: "absolute", path: "//" + decoded.slice(1).join("/") };
        if (decoded[0] === "") return null;
        if (/^[A-Za-z]:$/.test(decoded[0])) return { scope: "absolute", path: decoded.join("/") };
        return { scope: "absolute", path: "/" + decoded.join("/") };
      }
      return null;
    }

    /**
     * A session-scoped address for a local absolute path. It mirrors DSH's
     * component encoding exactly: the local Session id selects the filesystem,
     * and every path component keeps its own `/`, `#`, `?`, `%` and spaces.
     */
    function sshSessionFileAddressFor(sessionId, targetPath) {
      var normalized = String(targetPath == null ? "" : targetPath).replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
      var segments = normalized.split("/").map(function (segment) {
        return encodeURIComponent(segment).replace(/%3A/gi, ":");
      });
      return SSH_FILE_ADDRESS_PREFIX + encodeURIComponent(String(sessionId)) + "/" + segments.join("/");
    }

    /** A live Session's workspace root, or "" when the client does not hold it. */
    function sshSessionCwd(sessions, sessionId) {
      try {
        var list = sessions && sessions.list ? sessions.list.getSnapshot() : null;
        var summary = list && list.byId ? list.byId[sessionId] : null;
        return summary && typeof summary.cwd === "string" ? summary.cwd : "";
      } catch (e) { return ""; }
    }

    /**
     * The remote workspace identity a placeholder cwd names:
     * `{ hostId, remotePath }` (the root, ignoring subdirectory suffixes), or
     * null for a local path / malformed placeholder. Two paths are the same
     * workspace only when both the host and the remote root match.
     */
    function sshRemoteWorkspaceOf(cwd) {
      if (typeof cwd !== "string" || cwd === "") return null;
      var segments = cwd.split(/[\\/]/);
      for (var i = segments.length - 2; i >= 2; i -= 1) {
        if (segments[i - 1] !== "remote") continue;
        var hostId = segments[i];
        var enc = segments[i + 1];
        if (!sshIsValidHostId(hostId) || enc === void 0) return null;
        var remote = sshDecodeBase64Url(enc);
        if (remote === null || remote.charAt(0) !== "/") return null;
        return { hostId: hostId, remotePath: remote.length > 1 ? remote.replace(/\/+$/, "") : remote };
      }
      return null;
    }

    /** Fold one `/`-separated path; null when a `..` walks above the root. */
    function sshFoldRemotePath(parts) {
      var out = [];
      for (var i = 0; i < parts.length; i += 1) {
        var part = parts[i];
        if (part === "" || part === ".") continue;
        if (part === "..") {
          if (out.length === 0) return null;
          out.pop();
          continue;
        }
        out.push(part);
      }
      return out;
    }

    /**
     * The remote absolute path a session file address names, or null when the
     * path leaves the remote workspace root (or the session is not remote).
     * Address paths are workspace-relative, remote-absolute, or the local
     * placeholder spelling (re-anchored to the remote root).
     */
    function sshRemoteAddressTarget(cwd, addressPath) {
      var placeholderRoot = String(cwd == null ? "" : cwd).replace(/\\/g, "/").replace(/\/+$/, "");
      var remoteRoot = sshDecodeRemoteCwd(cwd);
      // sshDecodeRemoteCwd only changes under a remote placeholder workspace.
      if (placeholderRoot === "" || remoteRoot === cwd) return null;
      remoteRoot = String(remoteRoot == null ? "" : remoteRoot).replace(/\\/g, "/");
      if (remoteRoot.length > 1) remoteRoot = remoteRoot.replace(/\/+$/, "");
      if (remoteRoot === "") return null;
      var text = String(addressPath == null ? "" : addressPath).replace(/\\/g, "/");
      if (text === "") return null;
      var parts;
      if (text === placeholderRoot || text.indexOf(placeholderRoot + "/") === 0) {
        var suffix = text === placeholderRoot ? [] : text.slice(placeholderRoot.length + 1).split("/");
        parts = remoteRoot.split("/").concat(suffix);
      } else if (text.charAt(0) === "/") {
        parts = text.split("/");
      } else {
        parts = remoteRoot.split("/").concat(text.split("/"));
      }
      var folded = sshFoldRemotePath(parts);
      if (folded === null || folded.length === 0) return null;
      var absolute = "/" + folded.join("/");
      var rootSegments = sshFoldRemotePath(remoteRoot.split("/"));
      var rootPath = rootSegments === null || rootSegments.length === 0 ? "/" : "/" + rootSegments.join("/");
      if (rootPath === "/") return absolute;
      if (absolute === rootPath || absolute.indexOf(rootPath + "/") === 0) return absolute;
      return null;
    }

    /** Whether a Session cwd is one of this plugin's remote placeholder roots. */
    function sshIsRemoteWorkspaceCwd(cwd) {
      return typeof cwd === "string" && cwd !== "" && sshDecodeRemoteCwd(cwd) !== cwd;
    }

    /** A Windows drive-absolute path (either separator spelling). */
    function sshIsWindowsDrivePath(path) {
      return /^[A-Za-z]:[\\/]/.test(String(path == null ? "" : path));
    }

    /** An absolute path owned by the local machine, in either host spelling. */
    function sshIsLocalAbsolutePath(path) {
      var text = String(path == null ? "" : path);
      return text.charAt(0) === "/" || sshIsWindowsDrivePath(text) || text.slice(0, 2) === "\\\\";
    }

    /** Whether a path is the local placeholder spelling of this remote Session's cwd. */
    function sshIsPlaceholderPath(cwd, path) {
      var root = String(cwd == null ? "" : cwd).replace(/\\/g, "/").replace(/\/+$/, "");
      var text = String(path == null ? "" : path).replace(/\\/g, "/");
      return root !== "" && (text === root || text.indexOf(root + "/") === 0);
    }

    /** Join one directory entry name to an absolute local directory path. */
    function sshLocalJoinPath(directory, name) {
      var base = String(directory == null ? "" : directory).replace(/[\\/]+$/, "");
      return (base === "" ? "" : base) + "/" + String(name == null ? "" : name);
    }

    /**
     * The parent local directory, or null at a filesystem/share root. Paths from
     * file addresses are `/`-spelled; Windows drive and UNC roots stay intact.
     */
    function sshLocalParentPath(path) {
      var text = String(path == null ? "" : path).replace(/\\/g, "/");
      if (text === "/" || text === "") return null;
      var trimmed = text.length > 1 ? text.replace(/\/+$/, "") : text;
      if (trimmed === "/" || trimmed === "") return null;
      if (trimmed.indexOf("//") === 0) {
        var parts = trimmed.slice(2).split("/").filter(Boolean);
        return parts.length > 2 ? "//" + parts.slice(0, -1).join("/") : null;
      }
      var slash = trimmed.lastIndexOf("/");
      if (slash < 0) return null;
      if (slash === 0) return "/";
      var parent = trimmed.slice(0, slash);
      return /^[A-Za-z]:$/.test(parent) ? parent + "/" : parent;
    }

    /**
     * Which filesystem a session file path names. A remote placeholder cwd
     * makes relative paths and paths inside the remote workspace remote. The
     * machine's own absolute paths stay local (including Windows drives and
     * UNC paths, which must not be mistaken for remote-relative paths).
     *
     * @returns `{ origin: 'remote', path }`, `{ origin: 'local', path }`, or
     *   null when the remote path escapes its workspace / cannot be classified.
     */
    function sshFileLinkTarget(cwd, addressPath) {
      if (typeof cwd !== "string" || cwd === "" || typeof addressPath !== "string" || addressPath === "") return null;
      if (!sshIsRemoteWorkspaceCwd(cwd)) return { origin: "local", path: addressPath };
      // Placeholder spellings can themselves be Windows drives or UNC paths.
      // They name the remote workspace, so check them before local absolutes.
      if (sshIsPlaceholderPath(cwd, addressPath)) {
        var placeholderTarget = sshRemoteAddressTarget(cwd, addressPath);
        if (placeholderTarget !== null) return { origin: "remote", path: placeholderTarget };
      }
      // A drive path can never be a path on this plugin's POSIX remote hosts.
      // Check it before the generic "not starting with / means relative" rule.
      if (sshIsWindowsDrivePath(addressPath)) return { origin: "local", path: addressPath.replace(/\\/g, "/") };
      if (addressPath.slice(0, 2) === "\\\\" || addressPath.slice(0, 2) === "//") {
        return { origin: "local", path: addressPath.replace(/\\/g, "/") };
      }
      var remote = sshRemoteAddressTarget(cwd, addressPath);
      if (remote !== null) return { origin: "remote", path: remote };
      if (sshIsLocalAbsolutePath(addressPath)) {
        return { origin: "local", path: addressPath.slice(0, 2) === "\\\\" ? addressPath.replace(/\\/g, "/") : addressPath };
      }
      return null;
    }

    /** Canonical comparison spelling for a local absolute path. */
    function sshComparablePath(path) {
      var text = String(path == null ? "" : path).replace(/\\/g, "/");
      var windows = /^[A-Za-z]:\//.test(text) || text.slice(0, 2) === "//";
      if (windows) text = text.toLowerCase();
      if (text.length > 1) text = text.replace(/\/+$/, "");
      return text === "" ? "/" : text;
    }

    /** Whether `target` is `root` itself or sits below it, at a path boundary. */
    function sshPathIsUnder(root, target) {
      var base = sshComparablePath(root);
      var full = sshComparablePath(target);
      if (base === "" || full === "") return false;
      if (full === base) return true;
      if (base === "/") return full.charAt(0) === "/";
      return full.slice(0, base.length + 1) === base + "/";
    }

    function sshSessionRecency(summary) {
      var value = summary && (summary.updatedAt !== undefined ? summary.updatedAt : summary.lastActiveAt);
      if (typeof value === "number" && isFinite(value)) return value;
      if (typeof value === "string") {
        var parsed = Date.parse(value);
        if (!isNaN(parsed)) return parsed;
      }
      return 0;
    }

    /**
     * A local Session to read a local absolute path through. Any local Session
     * can read an absolute path (its path is not joined to that Session's cwd),
     * but prefer the Session whose local workspace owns the file, then the most
     * recently active local one. A remote Session is never returned: its read
     * would go through this plugin's SFTP bridge again.
     */
    function sshLocalFileSessionId(sessions, targetPath) {
      try {
        var list = sessions && sessions.list ? sessions.list.getSnapshot() : null;
        var byId = list && list.byId ? list.byId : null;
        if (!byId || typeof targetPath !== "string" || targetPath === "") return "";
        var best = "";
        var bestDepth = -1;
        var bestTime = -Infinity;
        var newest = "";
        var newestTime = -Infinity;
        for (var id in byId) {
          if (!Object.prototype.hasOwnProperty.call(byId, id)) continue;
          var summary = byId[id];
          var cwd = summary && typeof summary.cwd === "string" ? summary.cwd : "";
          if (cwd === "" || sshIsRemoteWorkspaceCwd(cwd)) continue;
          var time = sshSessionRecency(summary);
          if (time >= newestTime) { newest = id; newestTime = time; }
          if (!sshIsLocalAbsolutePath(targetPath)) continue;
          var under = sshPathIsUnder(cwd, targetPath);
          var depth = under ? sshComparablePath(cwd).length : -1;
          if (depth > bestDepth || (depth === bestDepth && under && time > bestTime)) {
            best = id;
            bestDepth = depth;
            bestTime = time;
          }
        }
        return best !== "" ? best : newest;
      } catch (e) { return ""; }
    }

    /**
     * The local Session whose workspace contains a directory, preferring the
     * deepest root. Unlike sshLocalFileSessionId there is no "any local Session"
     * fallback: DSH's file browser can only reveal a directory inside its own
     * Session's workspace.
     */
    function sshOwningLocalSessionId(sessions, targetPath) {
      try {
        var list = sessions && sessions.list ? sessions.list.getSnapshot() : null;
        var byId = list && list.byId ? list.byId : null;
        if (!byId || typeof targetPath !== "string" || !sshIsLocalAbsolutePath(targetPath)) return "";
        var best = "";
        var bestDepth = -1;
        var bestTime = -Infinity;
        for (var id in byId) {
          if (!Object.prototype.hasOwnProperty.call(byId, id)) continue;
          var summary = byId[id];
          var cwd = summary && typeof summary.cwd === "string" ? summary.cwd : "";
          if (cwd === "" || sshIsRemoteWorkspaceCwd(cwd) || !sshPathIsUnder(cwd, targetPath)) continue;
          var depth = sshComparablePath(cwd).length;
          var time = sshSessionRecency(summary);
          if (depth > bestDepth || (depth === bestDepth && time > bestTime)) {
            best = id;
            bestDepth = depth;
            bestTime = time;
          }
        }
        return best;
      } catch (e) { return ""; }
    }

    /** Best-effort error toast in one Session's composer, using DSH's own input notify. */
    function sshNotifySession(ctx, sessionId, message) {
      try {
        if (!ctx || typeof sessionId !== "string" || sessionId === "") return false;
        var actx = ctx.sessions && typeof ctx.sessions.scope === "function" ? ctx.sessions.scope(sessionId) : null;
        if (!actx) return false;
        var conversation = ctx.get ? ctx.get("conversation") : null;
        var input = conversation && conversation.input && typeof conversation.input.for === "function"
          ? conversation.input.for(actx) : null;
        if (input && typeof input.notify === "function") {
          input.notify("error", message);
          return true;
        }
      } catch (e) { /* an unavailable toast must not block the local preview fallback */ }
      return false;
    }

    /** The lowercase extension of a path ("" for an extensionless or dotfile name). */
    function sshPathExtension(path) {
      var text = String(path == null ? "" : path).replace(/\\/g, "/");
      var name = text.slice(text.lastIndexOf("/") + 1);
      var dot = name.lastIndexOf(".");
      return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
    }

    // Binary Office formats the panel previews by converting them to PDF through
    // DSH's authorized Host Remote (`officeKit.render`). Spreadsheets/Office need
    // a converter: the browser itself cannot render OOXML.
    var RW_OFFICE_PREVIEW_EXTS = { xls: 1, xlsx: 1, doc: 1, docx: 1, ppt: 1, pptx: 1 };

    function rwOfficePreviewExtension(path) {
      return RW_OFFICE_PREVIEW_EXTS[sshPathExtension(path)] === 1;
    }

    // Unified preview policy: the single source of truth for how a file opens,
    // whether the panel may read it at all, and which skeleton it shows while
    // loading. Extensions not listed anywhere fall through to a text probe.
    var RW_PREVIEW_IMAGE_EXTS = { png: 1, jpg: 1, jpeg: 1, gif: 1, webp: 1, bmp: 1, svg: 1, avif: 1 };
    var RW_PREVIEW_OFFICE_EXTS = { doc: 1, docx: 1, xls: 1, xlsx: 1, ppt: 1, pptx: 1 };
    var RW_PREVIEW_TABLE_EXTS = { csv: 1, tsv: 1 };
    var RW_PREVIEW_UNSUPPORTED_EXTS = {
      // archives
      zip: 1, tar: 1, gz: 1, tgz: 1, bz2: 1, xz: 1, '7z': 1, rar: 1, zst: 1, lz4: 1,
      // audio
      mp3: 1, wav: 1, flac: 1, m4a: 1, aac: 1, ogg: 1, oga: 1, opus: 1, wma: 1, aiff: 1, aif: 1, alac: 1,
      // video
      mp4: 1, m4v: 1, mov: 1, webm: 1, mkv: 1, avi: 1, wmv: 1, flv: 1, mpg: 1, mpeg: 1, ogv: 1, '3gp': 1,
      // executables / databases / containers / fonts
      exe: 1, dll: 1, so: 1, dylib: 1, bin: 1, dmg: 1, iso: 1, img: 1, db: 1, sqlite: 1,
      class: 1, jar: 1, apk: 1, wasm: 1, o: 1, a: 1, ttf: 1, otf: 1, woff: 1, woff2: 1,
      tif: 1, tiff: 1, heic: 1, heif: 1,
      // zipped office formats the preview engine cannot convert
      odt: 1, ods: 1, odp: 1, pages: 1, key: 1, xlsm: 1, docm: 1, pptm: 1,
    };
    var RW_PREVIEW_OFFICE_SKELETON = { doc: 'document', docx: 'document', xls: 'sheet', xlsx: 'sheet', ppt: 'slides', pptx: 'slides' };

    /** Classify one file: kind, whether it loads, and its loading skeleton. */
    function rwPreviewPlan(name, media) {
      var ext = sshPathExtension(name);
      if (media === 'pdf') return { kind: 'pdf', load: 'media', skeleton: 'pdf' };
      if (media === 'image') return { kind: 'image', load: 'media', skeleton: 'image' };
      if (ext === 'pdf') return { kind: 'pdf', load: 'media', skeleton: 'pdf' };
      if (RW_PREVIEW_IMAGE_EXTS[ext] === 1) return { kind: 'image', load: 'media', skeleton: 'image' };
      if (RW_PREVIEW_OFFICE_EXTS[ext] === 1) {
        return { kind: 'office', load: 'office', skeleton: RW_PREVIEW_OFFICE_SKELETON[ext] };
      }
      if (RW_PREVIEW_TABLE_EXTS[ext] === 1) return { kind: 'table', load: 'text', skeleton: 'sheet' };
      if (ext === 'md' || ext === 'markdown') return { kind: 'markdown', load: 'text', skeleton: 'text' };
      if (RW_PREVIEW_UNSUPPORTED_EXTS[ext] === 1) return { kind: 'unsupported', load: 'none', skeleton: null };
      return { kind: 'text', load: 'text', skeleton: 'text' };
    }

    /** Skeleton family for a file that actually loads (unsupported files have none). */
    function rwSkeletonKind(name, media) {
      return rwPreviewPlan(name, media).skeleton || 'text';
    }

    /** Delimited text files the panel renders as a table instead of a code block. */
    function rwTableDelimiter(name) {
      var ext = String(name == null ? '' : name).toLowerCase().split('.').pop();
      if (ext === 'csv') return ',';
      if (ext === 'tsv') return '\t';
      return null;
    }

    var RW_CSV_MAX_ROWS = 2000;
    var RW_CSV_MAX_COLS = 128;
    var RW_CSV_MAX_CELL = 2000;

    /**
     * Parse RFC4180-style delimited text into a header and rows, bounded so a
     * pathological file cannot build an unbounded table.
     */
    function rwParseDelimited(text, delimiter) {
      var source = String(text == null ? '' : text);
      if (source.charCodeAt(0) === 0xfeff) source = source.slice(1);
      var sep = typeof delimiter === 'string' && delimiter !== '' ? delimiter : ',';
      var rows = [];
      var row = [];
      var cell = '';
      var inQuotes = false;
      var truncated = false;
      var pushCell = function () {
        if (cell.length > RW_CSV_MAX_CELL) {
          cell = cell.slice(0, RW_CSV_MAX_CELL);
          truncated = true;
        }
        row.push(cell);
        cell = '';
      };
      for (var i = 0; i < source.length; i += 1) {
        var ch = source.charAt(i);
        if (inQuotes) {
          if (ch === '"') {
            if (source.charAt(i + 1) === '"') { cell += '"'; i += 1; }
            else inQuotes = false;
          } else {
            cell += ch;
          }
          continue;
        }
        if (ch === '"' && cell === '') { inQuotes = true; continue; }
        if (ch === sep) { pushCell(); continue; }
        if (ch === '\n') {
          pushCell();
          if (row.length > RW_CSV_MAX_COLS) { row = row.slice(0, RW_CSV_MAX_COLS); truncated = true; }
          rows.push(row);
          row = [];
          if (rows.length >= RW_CSV_MAX_ROWS) { truncated = true; break; }
          continue;
        }
        if (ch === '\r') continue;
        if (cell.length <= RW_CSV_MAX_CELL) {
          cell += ch;
          if (cell.length > RW_CSV_MAX_CELL) truncated = true;
        } else {
          truncated = true;
        }
      }
      if (!truncated || rows.length < RW_CSV_MAX_ROWS) {
        if (cell !== '' || row.length > 0) {
          pushCell();
          if (row.length > RW_CSV_MAX_COLS) { row = row.slice(0, RW_CSV_MAX_COLS); truncated = true; }
          rows.push(row);
        }
      }
      if (rows.length > RW_CSV_MAX_ROWS) { rows = rows.slice(0, RW_CSV_MAX_ROWS); truncated = true; }
      var header = rows.length > 0 ? rows[0] : [];
      if (header.length > RW_CSV_MAX_COLS) { header = header.slice(0, RW_CSV_MAX_COLS); truncated = true; }
      var body = rows.slice(1).map(function (cells) {
        return cells.length > RW_CSV_MAX_COLS ? cells.slice(0, RW_CSV_MAX_COLS) : cells;
      });
      return { header: header, rows: body, truncated: truncated };
    }

    /** Localized failure key for one officeKit Remote error. */
    function rwOfficeFailureKey(error) {
      var code = error && typeof error === 'object' ? String(error.code || '') : '';
      var reason = error && error.details && typeof error.details === 'object' ? String(error.details.reason || '') : '';
      if (code === 'document-render/failed') {
        if (reason === 'unavailable') return 'remoteFiles.officeUnavailable';
        if (reason === 'timeout') return 'remoteFiles.officeTimeout';
        if (reason === 'input-too-large' || reason === 'output-too-large') return 'remoteFiles.officeTooLarge';
        if (reason === 'invalid-document' || reason === 'unsupported-format') return 'remoteFiles.officeInvalid';
        if (reason === 'busy') return 'remoteFiles.officeBusy';
        if (reason === 'source-changed') return 'remoteFiles.officeChanged';
      }
      var text = error && typeof error === 'object' ? String(error.message || '') : '';
      if (/too[- ]?large|FILE_TOO_LARGE|FS_TOO_LARGE/i.test(text)) return 'remoteFiles.officeTooLarge';
      return 'remoteFiles.officeFailed';
    }

    /** The PDF bytes of one officeKit.render result, or null when it is unusable. */
    function rwOfficeResultPdf(result) {
      if (!result || result.ok !== true || !result.value) return null;
      var data = result.value.data;
      if (!(data instanceof Uint8Array) || data.byteLength === 0) return null;
      if (typeof result.value.bytes === 'number' && result.value.bytes > 64 * 1024 * 1024) return null;
      return data;
    }

    /**
     * Convert a seeded/session path into a path relative to the panel's remote
     * workspace root: root-relative for an absolute path inside it, the folded
     * relative path for a relative one, null when the path is outside or empty.
     */
    function remoteRelForSeed(remoteRoot, path) {
      var root = String(remoteRoot == null ? "" : remoteRoot).replace(/\\/g, "/");
      if (root.length > 1) root = root.replace(/\/+$/, "");
      var text = String(path == null ? "" : path).replace(/\\/g, "/");
      if (root === "" || text === "") return null;
      if (text.charAt(0) !== "/") return text.replace(/^(?:\.\/)+/, "");
      if (root === "/") return text.slice(1).replace(/^\/+/, "");
      if (text === root) return "";
      if (text.indexOf(root + "/") === 0) return text.slice(root.length + 1);
      return null;
    }

    /**
     * The navigation seed a panel tab carries: the conversation open's target
     * path and line, handed to the body as the tab's navigation params meta.
     * The nonce makes a repeat open of the same file a new navigation.
     */
    function rwSeedFromTab(tab) {
      if (!tab || typeof tab !== "object") return null;
      var meta = tab.meta;
      if (meta && typeof meta === "object" && meta.__rwOpen && typeof meta.__rwOpen === "object"
        && typeof meta.__rwOpen.path === "string" && meta.__rwOpen.path !== "") {
        var seededLine = typeof meta.__rwOpen.line === "number" && meta.__rwOpen.line >= 1 ? meta.__rwOpen.line : 0;
        return {
          key: "m:" + String(meta.__rwOpen.nonce || "") + "|" + meta.__rwOpen.path + "|" + seededLine,
          path: meta.__rwOpen.path,
          line: seededLine
        };
      }
      if (typeof tab.path === "string" && tab.path !== "") {
        var tabLine = typeof tab.line === "number" && tab.line >= 1 ? tab.line : 0;
        return { key: "p:" + tab.path + "|" + tabLine, path: tab.path, line: tabLine };
      }
      return null;
    }

    /**
     * Reveal an already-allocated remote terminal in DSH's native right
     * Sidebar (`ssh.openRemoteTerminal` did the allocation; this only brings
     * the tab on screen). Shared by the DSH page body and the optional
     * better-sidebar bridge so both surfaces behave identically.
     */
    function rwRevealRightTerminal(sourceCtx, payload, fallbackSessionId) {
      var value = payload && typeof payload === 'object' ? payload : { terminalId: payload };
      var targetSession = value.sessionId || fallbackSessionId || '';
      if (!targetSession || !value.terminalId) return false;
      var sidebarRight = sourceCtx && sourceCtx.get ? sourceCtx.get('sidebarRight') : null;
      if (!sidebarRight || typeof sidebarRight.openTab !== 'function') return false;
      sidebarRight.openTab('terminal', { params: { terminalId: value.terminalId } });
      rwFocusRightTerminal();
      return true;
    }

    /**
     * The DSH `@` spelling for one workspace-relative file/folder path.
     *
     * This is a FINISHED mention (not the picker's in-progress form): a folder
     * keeps its trailing slash inside the quotes (`@docs/`, `@"my docs/"`),
     * matching DSH's own attachment flow and the message tokenizer, which only
     * classifies a closed quoted token as a folder. Control characters or an
     * embedded quote cannot be represented safely → null.
     */
    function rwFileMention(relPath, isDir) {
      // Remote hosts are POSIX: "\" is a legal filename character, NOT a path
      // separator. Keep it verbatim; only "/" separates workspace-relative
      // segments here. Rewriting it would silently retarget the reference
      // (alpha\beta.txt -> alpha/beta.txt).
      var path = String(relPath == null ? '' : relPath).replace(/\/+$/, '');
      if (path === '' || /[\u0000-\u001f\u007f-\u009f"]/u.test(path)) return null;
      var target = isDir ? path + '/' : path;
      return /\s/u.test(target) ? '@"' + target + '"' : '@' + target;
    }

    /**
     * Append a file reference chip to the addressed Session's composer.
     *
     * The host's own file drop uses `SessionInput.addFiles(references, ids)`,
     * which inserts chips at the caret/end while KEEPING existing chips; that
     * is the primary path. When this DSH build lacks the member, fall back to
     * the public CAS `insertReference` only on a chipless draft (never
     * `setDraft`, which would flatten every existing chip). Returns whether
     * the draft accepted the reference.
     */
    function rwReferenceFileInChat(ctx, t, sessionId, workspaceCwd, relPath, isDir) {
      try {
        if (!ctx || !sessionId) return false;
        var actx = ctx.sessions && typeof ctx.sessions.scope === 'function' ? ctx.sessions.scope(sessionId) : null;
        if (!actx) return false;
        var conversation = ctx.get ? ctx.get('conversation') : null;
        var input = conversation && conversation.input && typeof conversation.input.for === 'function'
          ? conversation.input.for(actx) : null;
        if (!input) return false;
        var mention = rwFileMention(relPath, isDir);
        if (mention === null) {
          // The host @ grammar cannot express double quotes or control chars
          // (including a real newline); refuse with the concrete reason instead
          // of silently doing nothing (the right-click menu also disables the
          // item and shows this reason).
          if (typeof input.notify === 'function') input.notify('error', t('remoteFiles.referenceUnrepresentable'));
          return false;
        }
        // Only the addressed Session's OWN remote workspace is referenceable.
        // The panel's workspace must be a remote placeholder and must resolve to
        // the same host + root as the Session's live cwd; a local Session, another
        // remote workspace, or a stale/mismatched panel is refused outright.
        var refuseOtherWorkspace = function () {
          if (input && typeof input.notify === 'function') input.notify('error', t('remoteFiles.referenceOtherWorkspace'));
          return false;
        };
        var panelRoot = sshRemoteWorkspaceOf(workspaceCwd);
        if (panelRoot === null) return refuseOtherWorkspace();
        var sessionRoot = sshRemoteWorkspaceOf(sshSessionCwd(ctx.sessions, sessionId));
        if (sessionRoot === null || sessionRoot.hostId !== panelRoot.hostId
          || sessionRoot.remotePath !== panelRoot.remotePath) {
          return refuseOtherWorkspace();
        }
        // POSIX remote paths: "/" is the only separator; a literal "\" in a
        // filename stays part of that name.
        var rel = String(relPath == null ? '' : relPath);
        if (rel === '' || rel.charAt(0) === '/' || rel.split('/').some(function (segment) {
          return segment === '' || segment === '.' || segment === '..';
        })) return refuseOtherWorkspace();
        var name = rel.split('/').filter(Boolean).pop() || rel;
        var chip = {
          source: 'reference',
          ref: mention,
          label: isDir ? name + '/' : name,
          appearance: isDir ? 'folder' : 'file',
          clipboardText: mention,
        };
        // Primary: the host's own file-addition path (preserves chips).
        if (typeof input.addFiles === 'function') {
          try { if (input.addFiles([chip], []) === true) return true; } catch (e) { /* fall through */ }
        }
        var snap = input.state && typeof input.state.getSnapshot === 'function' ? input.state.getSnapshot() : null;
        if (!snap || typeof snap.draftRev !== 'number') return false;
        if (snap.phase === 'adjudicating' || snap.phase === 'submitting' || snap.phase === 'sending') {
          if (typeof input.notify === 'function') input.notify('error', t('remoteFiles.referenceBusy'));
          return false;
        }
        var occurrences = Array.isArray(snap.occurrences) ? snap.occurrences : [];
        if (occurrences.length > 0 || snap.phase === 'claimed') {
          if (typeof input.notify === 'function') input.notify('error', t('remoteFiles.referenceFailed'));
          return false;
        }
        var draft = String(snap.draft == null ? '' : snap.draft);
        var rev = snap.draftRev;
        var at = draft.length;
        if (draft !== '' && !/\s$/u.test(draft)) {
          try {
            if (typeof actx.emit === 'function') {
              actx.emit('slash/input-insert-text', { text: ' ', span: { draftRev: rev, start: at, end: at } });
            }
          } catch (e) { /* fall through to the plain append */ }
          var after = input.state.getSnapshot();
          if (after && typeof after.draftRev === 'number' && after.draftRev !== rev) {
            rev = after.draftRev;
            at += 1;
          } else {
            at = -1;
          }
        }
        if (at >= 0 && typeof input.insertReference === 'function') {
          try {
            if (input.insertReference(chip, { draftRev: rev, start: at, end: at }) === true) return true;
          } catch (e) { /* fall through */ }
        }
        // Last resort: a chipless draft may be replaced with plain text safely.
        if (typeof input.setDraft === 'function') {
          var separator = draft !== '' && !/\s$/u.test(draft) ? ' ' : '';
          input.setDraft(draft + separator + mention);
          return true;
        }
        return false;
      } catch (e) {
        return false;
      }
    }

    /**
     * Whether a better-sidebar TabComponentProps scope names a remote
     * workspace: only a decoded placeholder cwd is remote (a local path
     * passes through unchanged).
     */
    function rwBetterSidebarRemote(scope) {
      var cwd = scope && typeof scope.cwd === 'string' ? scope.cwd : '';
      return cwd !== '' && sshDecodeRemoteCwd(cwd) !== cwd;
    }

    /**
     * Whether an editor tab's own target belongs to the remote workspace. The
     * section scope alone is not enough: a local file link opened beside a
     * remote conversation carries that remote Session in `scope`, while the
     * better-sidebar tab's file address names a local Session (or its target
     * path is a local absolute path). Such a tab must keep the original editor.
     * A workspace/files page has no file target and keeps the scope decision.
     */
    function rwBetterSidebarRemoteFile(scope, tab, sessions) {
      var scopeRemote = rwBetterSidebarRemote(scope);
      if (!tab || typeof tab !== 'object') return scopeRemote;
      var address = typeof tab.contentId === 'string' ? tab.contentId : '';
      if (address !== '') {
        var info = sshFileAddressInfo(address);
        if (info !== null) {
          if (info.scope === 'absolute') return false;
          var addressCwd = sshSessionCwd(sessions, info.sessionId);
          if (addressCwd === '') addressCwd = scope && typeof scope.cwd === 'string' ? scope.cwd : '';
          if (addressCwd === '') return scopeRemote;
          if (!sshIsRemoteWorkspaceCwd(addressCwd)) return false;
          var byAddress = sshFileLinkTarget(addressCwd, info.path);
          return byAddress === null ? scopeRemote : byAddress.origin === 'remote';
        }
      }
      var targetPath = '';
      if (typeof tab.path === 'string') targetPath = tab.path;
      else if (tab.meta && typeof tab.meta === 'object' && tab.meta.__rwOpen
        && typeof tab.meta.__rwOpen.path === 'string') targetPath = tab.meta.__rwOpen.path;
      if (targetPath === '') return scopeRemote;
      var scopeCwd = scope && typeof scope.cwd === 'string' ? scope.cwd : '';
      if (!sshIsRemoteWorkspaceCwd(scopeCwd)) return false;
      var byPath = sshFileLinkTarget(scopeCwd, targetPath);
      return byPath === null ? scopeRemote : byPath.origin === 'remote';
    }

    /**
     * Build the body the bridge substitutes for better-sidebar's editor body.
     * It is a normal React component (no hooks of its own) that maps
     * better-sidebar's TabComponentProps onto the plugin's remote manager;
     * `tab.path` / `tab.meta` are forwarded so a file tab opens seeded
     * (`rwSeedFromTab` already understands both spellings).
     */
    function makeRemoteFilesBridgeBody(deps) {
      var bridgeGetSsh = deps.getSsh;
      var bridgeGetOfficeKit = deps.getOfficeKit;
      var bridgeT = deps.t;
      var bridgeCtx = deps.ctx || null;
      return function RemoteFilesBridgeBody(props) {
        var scope = props && props.scope ? props.scope : {};
        var tab = props && props.tab ? props.tab : {};
        var bridgeSessionId = scope.sessionId != null ? String(scope.sessionId) : '';
        var bridgeCwd = scope.cwd != null ? String(scope.cwd) : '';
        return React.createElement(RemoteTabBoundary, { t: bridgeT },
          React.createElement(RemoteFilesView, {
            scope: { sessionId: bridgeSessionId, cwd: bridgeCwd },
            visible: props ? props.visible !== false : true,
            getSsh: bridgeGetSsh,
            getOfficeKit: bridgeGetOfficeKit,
            t: bridgeT,
            tab: { meta: tab.meta || void 0, path: tab.path, line: tab.line },
            openTerminal: function (payload) {
              return rwRevealRightTerminal(props ? props.ctx : null, payload, bridgeSessionId);
            },
            referenceFile: function (rel, isDir) {
              return rwReferenceFileInChat(bridgeCtx, bridgeT, bridgeSessionId, bridgeCwd, rel, isDir);
            },
          }));
      };
    }

    /**
     * Optional better-sidebar bridge — NOT a hard dependency.
     *
     * better-sidebar's self-drawn bottom workbench and its native `files`
     * page both render the registered `editor` descriptor's `component`
     * (its own host-side file API is plain node:fs), which is why a remote
     * workspace session showed local/placeholder files there. `ctx.inject`
     * waits for the optional client service; when it is absent or disabled
     * the callback never runs and the plugin is unchanged. An editor tab whose
     * own target is remote, or a target-less workspace/files page in a remote
     * scope, renders the remote manager in that same body; local targets and
     * local scopes delegate to the original component untouched. The registry
     * subscription re-wraps a re-registered editor
     * descriptor (better-sidebar HMR/update), and disposal restores the
     * original component (guarded; a frozen descriptor degrades to the
     * previous local behavior without breaking apply).
     */
    function installBetterSidebarFilesBridge(ctx, deps) {
      if (!ctx || typeof ctx.inject !== 'function') return;
      var bridgeBody = makeRemoteFilesBridgeBody(Object.assign({}, deps, { ctx: ctx }));
      try {
        ctx.inject(['betterSidebar'], function (scope) {
          var service = scope && (typeof scope.get === 'function'
            ? scope.get('betterSidebar')
            : scope.betterSidebar);
          if (!service || typeof service.getTab !== 'function') return;
          if (typeof scope.effect !== 'function') return;
          var records = [];
          function wrap(descriptor) {
            if (!descriptor || descriptor.id !== BS_EDITOR_TAB) return;
            if (typeof descriptor.component !== 'function') return;
            if (descriptor.component[BS_BRIDGE_MARK] === true) return;
            var original = descriptor.component;
            var sessionLookup = function () {
              try { return ctx.get ? ctx.get('sessions') : null; } catch (e) { return null; }
            };
            function WrappedEditorBody(props) {
              return rwBetterSidebarRemoteFile(props && props.scope, props && props.tab, sessionLookup())
                ? React.createElement(bridgeBody, props)
                : React.createElement(original, props);
            }
            WrappedEditorBody[BS_BRIDGE_MARK] = true;
            try { descriptor.component = WrappedEditorBody; } catch (e) { return; }
            if (descriptor.component !== WrappedEditorBody) return;
            records.push({ descriptor: descriptor, original: original, wrapped: WrappedEditorBody });
          }
          function sync() {
            var editor;
            try { editor = service.getTab(BS_EDITOR_TAB); } catch (e) { editor = undefined; }
            wrap(editor);
          }
          var off = null;
          if (typeof service.subscribe === 'function') {
            try { off = service.subscribe(sync); } catch (e) { off = null; }
          }
          sync();
          scope.effect(function () {
            return function () {
              if (off !== null) { try { off(); } catch (e) { /* keep going */ } }
              for (var i = 0; i < records.length; i += 1) {
                var record = records[i];
                if (record.descriptor.component === record.wrapped) {
                  try { record.descriptor.component = record.original; } catch (e) { /* frozen: nothing to restore */ }
                }
              }
              records.length = 0;
            };
          }, 'dsh-remote-workspace: better-sidebar files bridge');
        });
      } catch (e) {
        console.warn('dsh-remote-workspace: better-sidebar files bridge unavailable:', e);
      }
    }

    /**
     * A leftover local "editor" tab (from a build that used a third-party
     * editor) showing this same address in this Session, or null. Replaced in
     * place on the native-preview fallback so one click leaves one tab.
     */
    function sshLocalEditorTabId(sidebarRight, sessionId, address) {
      try {
        var source = sidebarRight && sidebarRight.openTabs;
        var tabs = source && typeof source.getSnapshot === "function" ? source.getSnapshot() : null;
        if (!Array.isArray(tabs)) return null;
        for (var i = 0; i < tabs.length; i++) {
          var tab = tabs[i];
          if (tab && tab.kind === "editor" && tab.contentId === address && tab.sessionId === sessionId) {
            return tab.tabId || null;
          }
        }
      } catch (e) { /* inventory unavailable: open a fresh tab instead */ }
      return null;
    }

    /** Close this Session's leftover file tabs for one address after the panel opens. */
    function sshCloseFileTabs(sidebarRight, sessionId, address) {
      if (!sidebarRight || typeof sidebarRight.close !== "function") return;
      try {
        var source = sidebarRight.openTabs;
        var tabs = source && typeof source.getSnapshot === "function" ? source.getSnapshot() : null;
        if (!Array.isArray(tabs)) return;
        for (var i = 0; i < tabs.length; i += 1) {
          var tab = tabs[i];
          if (!tab || tab.sessionId !== sessionId || tab.contentId !== address) continue;
          if (tab.kind !== "text" && tab.kind !== "editor") continue;
          try { sidebarRight.close(tab.tabId); } catch (e) { /* keep closing the rest */ }
        }
      } catch (e) { /* inventory unavailable */ }
    }

    /**
     * The Session the right Sidebar is drawing, or undefined. `openResource`
     * acts on that Session, so a stale-tab cleanup is only offered when the
     * address names the same one — another Session's tab id means nothing here.
     */
    function sshOnScreenSession(sidebarRight) {
      try {
        var mounted = sidebarRight && sidebarRight.mounted;
        return mounted && typeof mounted.getSnapshot === "function" ? mounted.getSnapshot() : void 0;
      } catch (e) { return void 0; }
    }

    /**
     * Patch sidebarRight.openResource / openResourceIn. A remote reference goes
     * to the remote panel; a local absolute file is re-addressed through a local
     * Session so DSH's native preview (and better-sidebar's editor) reads it
     * from this machine. Only explicit caller kinds and unrecognisable
     * addresses keep the registry's routing untouched. Idempotent across hot
     * reloads: a previous wrapper is removed before the current one is installed.
     */
    function installNativeFileRouting(sidebarRight, sessions, tabs, notify, probeLocalKind, switchToLocalSession, useBetterSidebarFolder) {
      if (!sidebarRight || typeof sidebarRight.openResource !== "function") return;
      var marker = "__dshRemoteFileRoutingState";
      var previous = sidebarRight[marker];
      if (previous) {
        try {
          if (sidebarRight.openResource === previous.openResource) delete sidebarRight.openResource;
          if (previous.openResourceIn !== null && sidebarRight.openResourceIn === previous.openResourceIn) delete sidebarRight.openResourceIn;
        } catch (e) { /* non-configurable own method: keep the working wrapper */ }
      }
      var originalOpenResource = sidebarRight.openResource.bind(sidebarRight);
      var originalOpenResourceIn = typeof sidebarRight.openResourceIn === "function"
        ? sidebarRight.openResourceIn.bind(sidebarRight) : null;
      var localOpenSeq = Object.create(null);

      /**
       * The destination plan for one file open. A local plan either opens
       * through its existing local Session or carries a local-Session address
       * for DSH's native preview. `anchored: false` means no local Session was
       * available; the caller keeps DSH's native path and tells the user.
       */
      function fileOpenPlan(address, options) {
        if (options && options.kind !== void 0) return null;
        if (options && (options.destination !== void 0 || options.replaceTab !== void 0)) return null;
        var info = sshFileAddressInfo(address);
        if (info === null) return null;
        if (info.scope === "absolute") {
          var absoluteAnchor = sshLocalFileSessionId(sessions, info.path);
          return {
            origin: "local",
            path: info.path,
            address: absoluteAnchor === "" ? address : sshSessionFileAddressFor(absoluteAnchor, info.path),
            anchored: absoluteAnchor !== "",
            needsNotice: absoluteAnchor === "",
            sourceSessionId: "",
          };
        }
        var sessionId = info.sessionId;
        var cwd = sshSessionCwd(sessions, sessionId);
        if (cwd === "") return null;
        var target = sshFileLinkTarget(cwd, info.path);
        if (target === null) return null;
        if (target.origin === "remote") {
          return { origin: "remote", sessionId: sessionId, cwd: cwd, path: target.path };
        }
        if (!sshIsRemoteWorkspaceCwd(cwd)) {
          return {
            origin: "local",
            path: target.path,
            address: address,
            anchored: true,
            needsNotice: false,
            sourceSessionId: sessionId,
          };
        }
        var localSession = sshLocalFileSessionId(sessions, target.path);
        return {
          origin: "local",
          path: target.path,
          address: localSession === "" ? address : sshSessionFileAddressFor(localSession, target.path),
          anchored: localSession !== "",
          needsNotice: localSession === "",
          sourceSessionId: sessionId,
        };
      }

      /**
       * The page kind currently carrying the remote panel, or "" when neither the
       * `files` takeover nor the standalone fallback is in force.
       */
      function remoteFilesPageKind() {
        if (!tabs || typeof tabs.get !== "function") return "";
        var filesDefinition = tabs.get(RW_FILES_TAKEOVER_KIND);
        if (filesDefinition && filesDefinition.id === RW_FILES_TAKEOVER_ID) return RW_FILES_TAKEOVER_KIND;
        var fallbackDefinition = tabs.get(RW_REMOTE_FILES_KIND);
        if (fallbackDefinition && fallbackDefinition.id === RW_REMOTE_FILES_ID) return RW_REMOTE_FILES_KIND;
        return "";
      }

      /**
       * Open the remote panel at a plan in `targetSessionId`; false when the page
       * cannot take it (no page in force, cross-session authority, no targeted
       * open on this host), in which case the caller falls back to the preview.
       */
      function openRemotePanel(plan, options, address, targetSessionId) {
        if (!plan || plan.sessionId !== targetSessionId) return false;
        var pageKind = remoteFilesPageKind();
        if (pageKind === "") return false;
        var line = options && options.params && typeof options.params.line === "number" ? options.params.line : 0;
        sshSeedNonce += 1;
        var placement = {};
        if (options && options.paneId !== void 0) placement.paneId = options.paneId;
        if (options && options.preferNewPane !== void 0) placement.preferNewPane = options.preferNewPane;
        placement.params = { __rwOpen: { path: plan.path, line: line, nonce: Date.now() + ":" + sshSeedNonce } };
        try {
          if (typeof sidebarRight.openTabIn === "function") {
            sidebarRight.openTabIn(targetSessionId, pageKind, placement);
          } else if (targetSessionId === sshOnScreenSession(sidebarRight)) {
            sidebarRight.openTab(pageKind, placement);
          } else {
            return false;
          }
        } catch (e) { return false; }
        if (sshOnScreenSession(sidebarRight) === targetSessionId) {
          sshCloseFileTabs(sidebarRight, targetSessionId, address);
        }
        return true;
      }

      /** Open a local plan, keeping the tab in the Session that initiated the click. */
      function openLocalPlan(plan, options, targetSessionId, viaIn) {
        if (!plan.anchored && plan.needsNotice && typeof notify === "function") {
          notify(plan.sourceSessionId || targetSessionId || "");
        }
        if (viaIn) return originalOpenResourceIn(targetSessionId, plan.address, options);
        return originalOpenResource(plan.address, options);
      }

      /**
       * Open a directory in its owning local Session's own folder UI. Switching
       * Sessions is deliberate: DSH's native file browser only reveals folders
       * inside that Session's workspace, and Better-sidebar's editor does the
       * same when it claims the local file address.
       */
      function openLocalFolder(path) {
        var localSessionId = sshOwningLocalSessionId(sessions, path);
        if (localSessionId === "" || typeof switchToLocalSession !== "function") return false;
        var useBetterSidebar = false;
        try { useBetterSidebar = typeof useBetterSidebarFolder === "function" && useBetterSidebarFolder() === true; } catch (e) { useBetterSidebar = false; }
        try {
          switchToLocalSession(localSessionId);
        } catch (e) { return false; }
        var attempts = 0;
        function openWhenMounted() {
          if (sshOnScreenSession(sidebarRight) !== localSessionId) {
            if (attempts++ < 100) setTimeout(openWhenMounted, 20);
            return;
          }
          var address = sshSessionFileAddressFor(localSessionId, path);
          if (useBetterSidebar) {
            // Let the local Session's registry pick its editor. With
            // Better-sidebar enabled this is its folder window, not our remote view.
            if (originalOpenResourceIn !== null) originalOpenResourceIn(localSessionId, address, undefined);
            else originalOpenResource(address, undefined);
            return;
          }
          // No Better-sidebar editor: DSH's own file browser is the folder UI.
          // Opening its `files` page directly also handles a directory equal to
          // the workspace root, which native text-preview handoff deliberately
          // excludes.
          var filesNow = tabs && typeof tabs.get === "function" ? tabs.get("files") : void 0;
          var ourFiles = filesNow && (filesNow.id === RW_FILES_TAKEOVER_ID || filesNow.id === RW_REMOTE_FILES_ID);
          if (ourFiles) {
            if (attempts++ < 100) setTimeout(openWhenMounted, 20);
            return;
          }
          try {
            if (typeof sidebarRight.openTabIn === "function") {
              sidebarRight.openTabIn(localSessionId, "files", { params: { path: path } });
            } else if (sshOnScreenSession(sidebarRight) === localSessionId && typeof sidebarRight.openTab === "function") {
              sidebarRight.openTab("files", { params: { path: path } });
            }
          } catch (e) { /* fall through to no-op */ }
        }
        openWhenMounted();
        return true;
      }

      /** Fallback for a local directory outside every local workspace. */
      function openLocalDirectory(path, options, targetSessionId) {
        var definition = tabs && typeof tabs.get === "function" ? tabs.get(RW_LOCAL_DIRECTORY_KIND) : void 0;
        if (!definition || definition.id !== RW_LOCAL_DIRECTORY_ID) return false;
        sshSeedNonce += 1;
        var placement = {};
        if (options && options.paneId !== void 0) placement.paneId = options.paneId;
        if (options && options.preferNewPane !== void 0) placement.preferNewPane = options.preferNewPane;
        placement.params = { __rwLocalDir: { path: path, nonce: Date.now() + ":" + sshSeedNonce } };
        try {
          if (typeof sidebarRight.openTabIn === "function") {
            sidebarRight.openTabIn(targetSessionId, RW_LOCAL_DIRECTORY_KIND, placement);
          } else if (targetSessionId === sshOnScreenSession(sidebarRight)) {
            sidebarRight.openTab(RW_LOCAL_DIRECTORY_KIND, placement);
          } else return false;
        } catch (e) { return false; }
        return true;
      }

      /**
       * A local target in a remote conversation needs one local stat before it
       * can go to DSH's file preview or the directory page. Files keep the old
       * path after that check; directories never reach an SFTP viewer.
       */
      function openLocalOrDirectory(plan, options, targetSessionId, viaIn) {
        var key = targetSessionId || "";
        var seq = (localOpenSeq[key] || 0) + 1;
        localOpenSeq[key] = seq;
        var openFile = function () {
          if (localOpenSeq[key] !== seq) return;
          openLocalPlan(plan, options, targetSessionId, viaIn);
        };
        if (targetSessionId === "" || typeof probeLocalKind !== "function"
          || !sshIsRemoteWorkspaceCwd(sshSessionCwd(sessions, targetSessionId))) {
          openFile();
          return;
        }
        Promise.resolve().then(function () { return probeLocalKind(plan.path); }).then(function (kind) {
          if (localOpenSeq[key] !== seq) return;
          if (kind === "directory" && openLocalFolder(plan.path)) return;
          if (kind === "directory" && openLocalDirectory(plan.path, options, targetSessionId)) return;
          openLocalPlan(plan, options, targetSessionId, viaIn);
        }, openFile);
      }

      /** The native "text" preview options for an address, or null to leave it alone. */
      function nativeTextOptions(actOnSessionId, address, options) {
        if (options && options.kind !== void 0) return null;
        var sessionId = sshFileAddressSessionId(address);
        if (sessionId === "") return null;
        var cwd = sshSessionCwd(sessions, sessionId);
        if (cwd === "" || sshDecodeRemoteCwd(cwd) === cwd) return null;
        var definition = tabs && typeof tabs.get === "function" ? tabs.get("text") : void 0;
        if (!definition) return null;
        if (typeof definition.canOpen === "function") {
          try { if (definition.canOpen(address) !== true) return null; } catch (e) { return null; }
        }
        var next = {};
        if (options) {
          for (var key in options) {
            if (Object.prototype.hasOwnProperty.call(options, key)) next[key] = options[key];
          }
        }
        next.kind = "text";
        if (next.destination === void 0 && next.replaceTab === void 0 && actOnSessionId) {
          var stale = sshLocalEditorTabId(sidebarRight, actOnSessionId, address);
          if (stale !== null) next.replaceTab = stale;
        }
        return next;
      }

      var openResource = function (address, options) {
        var addressSession = sshFileAddressSessionId(address);
        var mounted = sshOnScreenSession(sidebarRight);
        var actOn = addressSession !== "" && addressSession === mounted ? addressSession : "";
        var plan = fileOpenPlan(address, options);
        if (plan !== null && plan.origin === "local") {
          return openLocalOrDirectory(plan, options, actOn || mounted || addressSession, false);
        }
        // The page is per Session: only the Session on screen can take it.
        if (plan !== null && plan.origin === "remote" && mounted !== void 0 && plan.sessionId === mounted
          && openRemotePanel(plan, options, address, mounted)) return;
        var next = nativeTextOptions(actOn, address, options);
        return next === null ? originalOpenResource(address, options) : originalOpenResource(address, next);
      };
      var openResourceIn = originalOpenResourceIn === null ? null : function (sessionId, address, options) {
        var plan = fileOpenPlan(address, options);
        if (plan !== null && plan.origin === "local") {
          return openLocalOrDirectory(plan, options, sessionId, true);
        }
        if (plan !== null && plan.origin === "remote" && plan.sessionId === sessionId
          && openRemotePanel(plan, options, address, sessionId)) return;
        var next = nativeTextOptions(sessionId, address, options);
        return next === null ? originalOpenResourceIn(sessionId, address, options) : originalOpenResourceIn(sessionId, address, next);
      };
      sidebarRight.openResource = openResource;
      if (openResourceIn !== null) sidebarRight.openResourceIn = openResourceIn;
      try {
        Object.defineProperty(sidebarRight, marker, {
          value: { openResource: openResource, openResourceIn: openResourceIn },
          enumerable: false,
          configurable: true,
        });
      } catch (e) { /* noop */ }
    }

    /**
     * Add an explicit local choice to file-link menus in a remote Session.
     * A plain click keeps the workspace-based rule; this covers a path that is
     * spelled the same on both machines (for example a workspace rooted at /),
     * where DSH's session-scoped file address carries no authoring-side origin.
     */
    function installLocalFileOpenMenu(menuCtx, ctx, t) {
      if (!menuCtx || !menuCtx.contextMenus || typeof menuCtx.contextMenus.register !== 'function') return;
      if (typeof menuCtx.effect !== 'function') return;
      try {
        menuCtx.effect(function () {
          return menuCtx.contextMenus.register({
            id: 'dsh-remote-workspace.open-local-file',
            target: 'file',
            order: 150,
            resolve: function (target) {
              var sessions = null;
              try { sessions = ctx.get('sessions'); } catch (e) { sessions = null; }
              var sessionId = target && typeof target.sessionId === 'string' ? target.sessionId : '';
              var cwd = sshSessionCwd(sessions, sessionId);
              var targetPath = target && typeof target.path === 'string' ? target.path : '';
              if (!sshIsRemoteWorkspaceCwd(cwd) || !sshIsLocalAbsolutePath(targetPath)) return [];
              var anchor = sshLocalFileSessionId(sessions, targetPath);
              var unavailable = anchor === '';
              var item = {
                id: 'open-local',
                label: t('remoteFiles.openLocal'),
                separatorBefore: true,
                disabled: unavailable,
              };
              if (unavailable) {
                item.failureLabel = t('remoteFiles.openLocalUnavailable');
              } else {
                item.run = function () {
                  var localSession = sshLocalFileSessionId(sessions, targetPath);
                  if (localSession === '') throw new Error(t('remoteFiles.openLocalUnavailable'));
                  var sidebarRight = null;
                  try { sidebarRight = ctx.get('sidebarRight'); } catch (e) { sidebarRight = null; }
                  if (!sidebarRight || typeof sidebarRight.openResourceIn !== 'function') {
                    throw new Error('file preview unavailable');
                  }
                  var line = target && typeof target.line === 'number' && target.line >= 1 ? target.line : 0;
                  sidebarRight.openResourceIn(sessionId, sshSessionFileAddressFor(localSession, targetPath),
                    line === 0 ? undefined : { params: { line: line } });
                };
              }
              return [item];
            },
          });
        }, 'dsh-remote-workspace: local file link menu');
      } catch (e) { /* optional context menu service */ }
    }

    /** The local directory a page tab was opened at, or null for another page. */
    function rwLocalDirSeedFromTab(tab) {
      var params = tab && tab.navigation ? tab.navigation.params : null;
      var seed = params && params.__rwLocalDir;
      if (!seed || typeof seed !== "object" || typeof seed.path !== "string" || seed.path === "") return null;
      return { path: seed.path, nonce: typeof seed.nonce === "string" ? seed.nonce : seed.path };
    }

    /**
     * Read-only local directory viewer. It stays in the current remote
     * conversation's right Sidebar; the local path never enters the SSH/SFTP
     * panel. Directory rows navigate in place, file rows go through the normal
     * file-link router (which opens them locally).
     */
    function RWSshLocalDirectoryView(props) {
      var t = props.t;
      var [currentPath, setCurrentPath] = React.useState(props.path);
      var [attempt, setAttempt] = React.useState(0);
      var [state, setState] = React.useState({ status: "loading" });

      React.useEffect(function () {
        var cancelled = false;
        setState({ status: "loading" });
        Promise.resolve(props.waitReady ? props.waitReady() : null).then(function () {
          if (cancelled) return null;
          var ssh = props.getSsh();
          if (!ssh || typeof ssh.listLocalDirectory !== "function") {
            throw new Error(t("remoteFiles.localDirectoryFailed"));
          }
          return ssh.listLocalDirectory(currentPath);
        }).then(function (response) {
          if (cancelled) return;
          if (!response || response.ok !== true || !response.value) {
            throw new Error(remoteResponseError(response, t("remoteFiles.localDirectoryFailed")));
          }
          setState({ status: "ready", value: response.value });
        }).catch(function (error) {
          if (cancelled) return;
          setState({
            status: "error",
            message: error && typeof error.message === "string" ? error.message : String(error),
          });
        });
        return function () { cancelled = true; };
      }, [currentPath, attempt]);

      var upper = sshLocalParentPath(currentPath);
      var head = React.createElement("div", { className: "rw-local-dir-head" },
        React.createElement("span", { className: "rw-local-dir-title" },
          React.createElement(FolderGlyph, { size: 15 }),
          t("remoteFiles.localDirectory")),
        React.createElement("span", { className: "rw-local-dir-path", title: currentPath }, currentPath),
        React.createElement("div", { className: "rw-local-dir-actions" },
          React.createElement("button", {
            type: "button", className: "rw-toolbar-btn", disabled: upper === null,
            title: t("remoteFiles.localDirectoryUp"), "aria-label": t("remoteFiles.localDirectoryUp"),
            onClick: function () { if (upper !== null) setCurrentPath(upper); },
          }, t("remoteFiles.localDirectoryUp")),
          React.createElement("button", {
            type: "button", className: "rw-toolbar-btn",
            title: t("remoteFiles.localDirectoryRefresh"), "aria-label": t("remoteFiles.localDirectoryRefresh"),
            onClick: function () { setAttempt(function (n) { return n + 1; }); },
          }, t("remoteFiles.localDirectoryRefresh"))));

      var body;
      if (state.status === "loading") {
        body = React.createElement("div", { className: "rw-state compact", role: "status", "aria-live": "polite" },
          React.createElement("div", { className: "rw-state-title" }, t("remoteFiles.localDirectoryLoading")));
      } else if (state.status === "error") {
        body = React.createElement("div", { className: "rw-state compact", role: "alert" },
          React.createElement("div", { className: "rw-state-title" }, t("remoteFiles.localDirectoryFailed")),
          React.createElement("div", { className: "rw-state-desc" }, state.message),
          React.createElement("div", { className: "rw-state-actions" },
            React.createElement("button", {
              type: "button", className: "rw-toolbar-btn",
              onClick: function () { setAttempt(function (n) { return n + 1; }); },
            }, t("remoteFiles.localDirectoryRetry"))));
      } else {
        var entries = state.value && Array.isArray(state.value.entries) ? state.value.entries : [];
        if (entries.length === 0) {
          body = React.createElement("div", { className: "rw-state compact", role: "status" },
            React.createElement("div", { className: "rw-state-title" }, t("remoteFiles.localDirectoryEmpty")));
        } else {
          var rows = entries.map(function (entry) {
            var child = sshLocalJoinPath(currentPath, entry.name);
            var isDir = entry.type === "directory";
            var isFile = entry.type === "file";
            return React.createElement("button", {
              key: entry.name,
              type: "button",
              className: "rw-local-dir-row",
              disabled: !isDir && !isFile,
              title: entry.name,
              "aria-label": entry.name,
              onClick: function () {
                if (isDir) setCurrentPath(child);
                else if (isFile) props.openFile(child);
              },
            },
            React.createElement("span", { className: "rw-local-dir-icon" + (isDir ? " folder" : "") },
              isDir ? React.createElement(FolderGlyph, { size: 14 }) : React.createElement(IconFileGlyph, { size: 14 })),
            React.createElement("span", { className: "rw-local-dir-name" }, entry.name));
          });
          body = React.createElement("div", { className: "rw-local-dir-list" },
            rows,
            state.value && state.value.truncated === true
              ? React.createElement("div", { className: "rw-local-dir-note", role: "status" },
                t("remoteFiles.localDirectoryTruncated", { count: entries.length }))
              : null);
        }
      }

      return React.createElement("div", { className: "rw-local-dir", "data-rw-local-directory": currentPath }, head, body);
    }

    // ── The model/render logic below is synced verbatim from the official
    //    dsh-client-ui-tool (tool-call-model + bash-sample) ──
    var SSH_TOOL_VARIANTS = {
      bash: "bash", pwsh: "bash", read: "read", web_fetch: "read", web_search: "search",
      grep: "search", glob: "search", write: "write", edit: "edit", run_code: "code",
      cordis_package_inspect: "read", cordis_runtime_inspect: "read", cordis_run: "others",
      cordis_stop: "others", cordis_undefine: "others"
    };
    var SSH_TOOL_TITLES = {
      cordis_package_inspect: "Inspect", cordis_runtime_inspect: "Inspect", cordis_run: "Run Cordis Plugin",
      cordis_stop: "Stop Cordis Plugin", cordis_undefine: "Remove Cordis Plugin", pwsh: "Pwsh"
    };
    var SSH_VARIANT_TITLES = {
      search: "Search", read: "Read", bash: "Bash", write: "Write", edit: "Edit",
      code: "Code", others: "Tool call"
    };
    var SSH_SUMMARY_KEYS = {
      bash: ["description", "command"], read: ["path", "file_path"], search: ["query", "pattern", "url"],
      write: ["path", "file_path"], edit: ["path", "file_path"], code: ["description"], others: []
    };
    function sshClassifyTool(toolName) {
      return SSH_TOOL_VARIANTS[toolName] ?? "others";
    }
    function sshRelativizeToCwd(text, cwd) {
      if (cwd === void 0 || cwd === "") return text;
      var root = cwd.replace(/[\\/]+$/, "");
      if (text.startsWith(root + "/") || text.startsWith(root + "\\")) return text.slice(root.length + 1);
      return text;
    }
    function sshParseArgs(argsRaw) {
      try { return JSON.parse(argsRaw); } catch (e) { return; }
    }
    function sshFirstLine(text) {
      var nl = text.indexOf("\n");
      return nl === -1 ? text : text.slice(0, nl);
    }
    function sshPickString(args, keys) {
      for (var i = 0; i < keys.length; i++) { var v = args[keys[i]]; if (typeof v === "string" && v !== "") return v; }
    }
    function sshDeriveSummary(variant, argsRaw) {
      var parsed = sshParseArgs(argsRaw);
      if (typeof parsed !== "object" || parsed === null) return sshFirstLine(argsRaw);
      var picked = sshPickString(parsed, SSH_SUMMARY_KEYS[variant]);
      if (picked !== void 0) return sshFirstLine(picked);
      for (var k in parsed) { var v = parsed[k]; if (typeof v === "string" && v !== "") return sshFirstLine(v); }
      return sshFirstLine(argsRaw);
    }
    function sshDeriveFilePath(variant, argsRaw) {
      if (variant !== "read" && variant !== "write" && variant !== "edit") return void 0;
      var parsed = sshParseArgs(argsRaw);
      if (typeof parsed !== "object" || parsed === null) return void 0;
      var picked = sshPickString(parsed, ["path", "file_path"]);
      return picked === void 0 ? void 0 : sshFirstLine(picked);
    }
    function sshDeriveBody(variant, argsRaw) {
      if (argsRaw === "") return null;
      var parsed = sshParseArgs(argsRaw);
      if (parsed === void 0) return argsRaw;
      if (variant === "code" && typeof parsed === "object" && parsed !== null) {
        var code = parsed.code;
        if (typeof code === "string" && code !== "") return code;
      }
      return JSON.stringify(parsed, null, 2);
    }
    function sshResultText(node) {
      var parts = [];
      for (var i = 0; i < node.content.length; i++) {
        var block = node.content[i];
        if (block.type === "text") parts.push(block.text);
        else parts.push(JSON.stringify(block, null, 2));
      }
      if (parts.length === 0 && node.error !== void 0) parts.push(node.error.name + ": " + node.error.code);
      return parts.join("\n");
    }
    function sshToolRowModel(toolName, block) {
      var variant = sshClassifyTool(toolName);
      var done = "kind" in block;
      var argsRaw = (done ? block.call && block.call.argsRaw : block.argsRaw) ?? "";
      var state = !done ? "running" : block.error && block.error.code === "interrupted" ? "stopped" : block.isError ? "error" : "ok";
      var base = argsRaw === "" ? block.callId : sshRelativizeToCwd(sshDeriveSummary(variant, argsRaw), void 0);
      var toolTitle = SSH_TOOL_TITLES[toolName];
      var summary = variant === "others" && toolName !== "" && toolTitle === void 0 ? toolName + " · " + base : base;
      var output = done ? sshResultText(block) || null : null;
      var errorSummary = state === "error" && output !== null ? sshFirstLine(output) : null;
      return {
        variant: variant,
        title: toolTitle ?? SSH_VARIANT_TITLES[variant],
        summary: summary,
        filePath: sshDeriveFilePath(variant, argsRaw),
        body: sshDeriveBody(variant, argsRaw),
        output: output,
        errorSummary: errorSummary,
        state: state
      };
    }
    // ── Terminal card model (official terminalCardModel / resolveTerminalCwd /
    //    normalizeSegments / collapse) ──
    function sshCollapse(body, rooted, separator) {
      if (separator === void 0) separator = "/";
      var kept = [];
      var segs = body.split(/[\\/]/);
      for (var i = 0; i < segs.length; i++) {
        var segment = segs[i];
        if (segment === "" || segment === ".") continue;
        if (segment === "..") {
          if (kept.length > 0 && kept[kept.length - 1] !== "..") kept.pop();
          else if (!rooted) kept.push(segment);
          continue;
        }
        kept.push(segment);
      }
      return kept.join(separator);
    }
    function sshNormalizeSegments(path) {
      if (!/(?:^|[\\/])\.\.?(?:[\\/]|$)/.test(path)) return path;
      var unc = /^[\\/]{2}([^\\/]+)[\\/]+([^\\/]+)/.exec(path);
      if (unc !== null) {
        var matched = unc[0], server = unc[1], share = unc[2];
        var uncRoot = "\\\\" + server + "\\" + share;
        var rest = sshCollapse(path.slice(matched.length), true);
        return rest === "" ? uncRoot : uncRoot + "\\" + rest;
      }
      var separator = path.indexOf("\\") !== -1 && path.indexOf("/") === -1 ? "\\" : "/";
      var rooted = /^[\\/]/.test(path);
      var drive = (/^[A-Za-z]:/.exec(path) || [])[0] || "";
      var body = sshCollapse(path.slice(drive.length), rooted || drive !== "", separator);
      var leading = rooted ? separator : "";
      return drive === "" ? leading + body : drive + (rooted ? leading : separator) + body;
    }
    function sshResolveTerminalCwd(viewCwd, sessionCwd) {
      if (viewCwd === void 0 || viewCwd === "") return sessionCwd;
      if (sessionCwd === void 0 || sessionCwd === "") return sshNormalizeSegments(viewCwd);
      return sshNormalizeSegments(sshJoinWorkspace(sessionCwd, viewCwd));
    }
    // The official kit uses resolveWorkspacePath(sessionCwd, viewCwd) from
    // @deepseek-ai/dsh-client-runtime/client: absolute paths pass through unchanged,
    // relative paths are normalized against the workspace root (matching the semantics
    // the official bash resolves before executing).
    function sshJoinWorkspace(sessionCwd, viewCwd) {
      if (/^[\\/]/.test(viewCwd)) return viewCwd;
      var root = String(sessionCwd).replace(/[\\/]+$/, "");
      var sep = root.indexOf("\\") !== -1 && String(viewCwd).indexOf("/") === -1 ? "\\" : "/";
      return sshNormalizeSegments(root + sep + String(viewCwd));
    }
    function sshTerminalCardModel(block, sessionCwd) {
      var call = block.callView && block.callView.card === "terminal" ? block.callView : null;
      if (!("kind" in block)) {
        if (call === null) return null;
        return {
          description: call.description,
          card: {
            command: call.title,
            cwd: sshResolveTerminalCwd(call.cwd, sessionCwd),
            output: void 0, exitCode: void 0, signal: void 0, running: true
          }
        };
      }
      var result = block.resultView && block.resultView.card === "terminal" ? block.resultView : null;
      if (result === null) return null;
      return {
        description: call !== null ? call.description : void 0,
        card: {
          command: result.title ?? (call !== null ? call.title : void 0) ?? "",
          cwd: call === null ? void 0 : sshResolveTerminalCwd(call.cwd, sessionCwd),
          output: result.output,
          exitCode: result.exitCode,
          signal: result.signal,
          running: false
        }
      };
    }
    function sshTerminalFailed(model) {
      var card = model.card;
      return card.running !== true && (card.exitCode !== void 0 && card.exitCode !== 0 || card.signal !== void 0);
    }
    function sshTerminalBlockLabels(t) {
      return {
        signal: function (signal) { return t("terminal.signal", { signal: signal }); },
        exitCode: function (code) { return t("terminal.exitCode", { code: code }); },
        running: t("terminal.running"),
        failed: t("terminal.failed"),
        done: t("terminal.done"),
        copy: t("copy"),
        copied: t("copied"),
        noOutput: t("terminal.noOutput"),
        collapseAria: t("terminal.collapseAria"),
        collapse: t("collapse"),
        expandAria: function (hidden) { return t("terminal.expandAria", { n: hidden }); },
        expand: function (hidden) { return t("terminal.expandRest", { n: hidden }); }
      };
    }
    function sshLeadingFor(state) {
      if (state === "error") return React.createElement(primitives.StateDot, { state: "error" });
      if (state === "stopped") return React.createElement(primitives.StateDot, { state: "warning" });
      return React.createElement(primitives.IconApiOutlineRegular, { size: 14 });
    }
    function sshStateStatus(state, t) {
      if (state === "running") return t("bash.running");
      if (state === "error") return t("bash.failed");
      if (state === "stopped") return t("bash.stopped");
      return null;
    }
    // ── BashSshRow: a verbatim reproduction of the official BashRow
    //    (dsh-client-ui-tool/lib/client.js:1146-1247); the only difference is that the
    //    cwd passed to the terminal card is first decoded from the remote placeholder
    //    (sshDecodeRemoteCwd); non-matching local input passes through unchanged, so
    //    the display matches the official one. ──
    function BashSshRow(props) {
      var toolName = props.toolName, block = props.block, sessionId = props.sessionId,
        useSessions = props.useSessions, inspect = props.inspect, t = props.t;
      var model = sshToolRowModel(toolName, block);
      var sessionCwd = useSessions ? useSessions(function (list) {
        return list.byId && list.byId[sessionId] ? list.byId[sessionId].cwd : void 0;
      }) : void 0;
      var terminal = sshTerminalCardModel(block, sessionCwd);
      // The only difference: only the terminal card's final displayed cwd string is
      // changed (decode placeholder → readable remote path).
      if (terminal !== null && terminal.card && typeof terminal.card.cwd === "string") {
        terminal.card.cwd = sshDecodeRemoteCwd(terminal.card.cwd);
      }
      var state = model.state === "ok" && terminal !== null && sshTerminalFailed(terminal) ? "error" : model.state;
      var status = sshStateStatus(state, t);
      var expandedState = React.useState(false);
      var expanded = expandedState[0];
      var setExpanded = expandedState[1];
      var genericError = terminal === null && model.state === "error" && (model.body !== null || model.output !== null);
      var expandable = terminal !== null || genericError;
      var open = expanded && expandable;
      var failureLine = model.state === "error" ? model.errorSummary : null;
      var toggleExpand = function () { setExpanded(function (v) { return !v; }); };
      var toggleFromKeyboard = function (event) {
        if (!expandable || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        toggleExpand();
      };
      var leading;
      if (open) {
        leading = React.createElement(primitives.IconChevronDownOutlineRegular, { className: SSH_BASH_CSS.chevron });
      } else if (expandable) {
        leading = React.createElement(React.Fragment, null,
          React.createElement("span", { className: SSH_BASH_CSS.iconIdle }, sshLeadingFor(state)),
          React.createElement(primitives.IconChevronDownOutlineRegular, { className: sshCx(SSH_BASH_CSS.chevron, SSH_BASH_CSS.chevronHover) }));
      } else {
        leading = sshLeadingFor(state);
      }
      var summaryText = failureLine !== null ? failureLine
        : terminal !== null && terminal.description !== void 0 ? terminal.description
        : model.summary;
      var root = React.createElement("div", {
        className: SSH_BASH_CSS.root,
        "data-sample": "bash",
        "data-variant": "bash",
        "data-state": state,
        "data-expandable": expandable || void 0,
        role: expandable ? "button" : void 0,
        tabIndex: expandable ? 0 : void 0,
        "aria-expanded": expandable ? open : void 0,
        onClick: expandable ? toggleExpand : void 0,
        onKeyDown: expandable ? toggleFromKeyboard : void 0
      },
        React.createElement("span", { className: SSH_BASH_CSS.leading }, leading),
        status !== null ? React.createElement("span", { className: SSH_BASH_CSS.visuallyHidden }, status) : null,
        React.createElement("span", { className: SSH_BASH_CSS.title }, model.title),
        React.createElement("span", { className: SSH_BASH_CSS.sep, "aria-hidden": true }),
        React.createElement("span", {
          className: sshCx(SSH_BASH_CSS.summary, failureLine !== null && SSH_BASH_CSS.errorSummary)
        }, summaryText));
      var bodyNode = null;
      if (open) {
        if (terminal !== null) {
          bodyNode = React.createElement(primitives.TerminalBlock, Object.assign({}, terminal.card, {
            maxLines: Infinity,
            labels: sshTerminalBlockLabels(t),
            className: SSH_BASH_CSS.terminal
          }));
        } else {
          bodyNode = React.createElement("div", { className: SSH_BASH_CSS.ioCard },
            model.body !== null ? React.createElement("div", { className: SSH_BASH_CSS.ioSection },
              React.createElement("span", { className: SSH_BASH_CSS.ioLabel }, "IN"),
              React.createElement("span", { className: SSH_BASH_CSS.ioText }, model.body)) : null,
            model.body !== null && model.output !== null ? React.createElement("span", { className: SSH_BASH_CSS.ioDivider, "aria-hidden": true }) : null,
            model.output !== null ? React.createElement("div", { className: SSH_BASH_CSS.ioSection },
              React.createElement("span", { className: SSH_BASH_CSS.ioLabel }, "OUT"),
              React.createElement("span", { className: SSH_BASH_CSS.ioText, "data-error": true }, model.output)) : null);
        }
        if (inspect !== void 0) {
          bodyNode = React.createElement(React.Fragment, null, bodyNode,
            React.createElement("button", { type: "button", className: SSH_BASH_CSS.inspectButton, onClick: inspect },
              React.createElement(primitives.IconInspectOutlineRegular, null), "Inspect"));
        }
      }
      return React.createElement("div", { className: SSH_BASH_CSS.card },
        root,
        open ? React.createElement("div", { className: SSH_BASH_CSS.bodyWrap }, bodyNode) : null);
    }

    // ---------- sidebar presence dots ----------
    // DSH 0.2.1 exposes no slot for decorating a workspace row (the sidebar
    // browser renders those rows itself; only session rows publish action
    // slots). The row does carry data-row-key="workspace:<workspaceId>" — the
    // identity stock drag and menus already rely on — so the dot rides that node
    // as an attribute and is painted by CSS ::after. No DOM node is inserted
    // into React's child list, so reconciliation cannot fight it.
    // Poll every 10s; the host keeps each probe for one window (PRESENCE_TTL_MS),
    // so the session header's own 10s probe shares the same SSH dial instead of
    // adding a second one. Every tick still re-probes: the cache only collapses
    // two callers that land inside the same window.
    function installPresenceDots(ctx, remoteCall) {
      if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
      var t = ctx.locale.bind("workspace.ssh");
      var ATTR = "data-ssh-presence";
      var REMOTE_ATTR = "data-ssh-remote";
      var HOST_ATTR = "data-ssh-host";
      var FOLDER_ATTR = "data-ssh-folder";
      var stateById = {};
      var identityById = {};
      var knownKeys = {};
      var disposed = false;
      var pollTimer = null;
      var paintTimer = null;
      var retryTimer = null;
      var retryDelayMs = 1000;
      // Request order shared by both snapshots. A slow answer must never overwrite
      // a newer one: the 10s poll and a just-created row's poll can overlap.
      var callSeq = 0;
      var identitySeq = 0;
      var statusSeq = 0;

      function rows() {
        try {
          return document.querySelectorAll('[data-row-key^="workspace:"]');
        } catch (err) {
          return [];
        }
      }
      // The title span is stock-rendered; it is the only element carrying the
      // CSS-module suffix "_title" inside a workspace row (the row itself is
      // "_projectRow"). Fall back to the documented child order
      // [folder, chevron, projectText, rowActions] if the suffix changes.
      function titleNode(row) {
        // Anchored lookup first: the title is the first child of the row's
        // projectText box. Fall back to the generic class suffix, then to the
        // documented child order [folder, chevron, projectText, rowActions].
        var box = null;
        try { box = row.querySelector('[class*="_projectText"]'); } catch (err) { box = null; }
        if (box && box.firstElementChild) return box.firstElementChild;
        var title = null;
        try { title = row.querySelector('[class*="_title"]'); } catch (err) { title = null; }
        if (title) return title;
        var fallback = row.children && row.children.length > 2 ? row.children[2] : null;
        return fallback && fallback.firstElementChild ? fallback.firstElementChild : null;
      }
      function clearRow(row) {
        // Only our paint sets this title; leave any title a future stock row owns alone.
        if (row.hasAttribute(ATTR) || row.hasAttribute(REMOTE_ATTR)) row.removeAttribute("title");
        row.removeAttribute(ATTR);
        row.removeAttribute(REMOTE_ATTR);
        var title = titleNode(row);
        if (title) {
          title.removeAttribute(HOST_ATTR);
          title.removeAttribute(FOLDER_ATTR);
        }
      }
      function identityFromStates(states) {
        var next = {};
        for (var i = 0; i < states.length; i++) {
          var state = states[i];
          if (state && typeof state.workspaceId === "string") {
            next[state.workspaceId] = {
              hostName: typeof state.hostName === "string" ? state.hostName : "",
              hostFolder: typeof state.hostFolder === "string" ? state.hostFolder : "",
            };
          }
        }
        return next;
      }
      // Identity is a local registry read on the host (no SSH), so the server icon
      // and host chip land before workspacePresence's reachability round-trip.
      function refreshIdentity() {
        if (disposed) return Promise.resolve();
        if (typeof document !== "undefined" && document.hidden) return Promise.resolve();
        if (rows().length === 0) return Promise.resolve();
        var seq = ++callSeq;
        var call = remoteCall("workspaceHosts");
        return Promise.resolve()
          .then(function () { return call(); })
          .then(function (response) {
            var value = unwrapRemoteResponse(response);
            if (value === null) return; // identity falls back to the presence snapshot
            if (seq <= identitySeq) return;
            identitySeq = seq;
            identityById = identityFromStates(value && Array.isArray(value.states) ? value.states : []);
            paint();
          }, function () { /* remote not mounted yet; presence will carry identity */ });
      }
      // A rejected presence call is usually the $mount race at app start; retry
      // soon instead of leaving the dots blank until the next 10s tick.
      function scheduleRetry() {
        if (disposed || retryTimer !== null) return;
        var delay = retryDelayMs;
        retryDelayMs = Math.min(retryDelayMs * 2, 8000);
        retryTimer = window.setTimeout(function () { retryTimer = null; poll(); }, delay);
      }
      function paint() {
        paintTimer = null;
        if (disposed) return;
        var nodes = rows();
        // A row that just appeared — the sidebar's first render, or a workspace
        // created while the app is open — has no stateYet. Ask for identity and
        // status now instead of waiting for the next tick. paint is already
        // debounced by schedulePaint, which coalesces a first-render burst.
        var sawNewRow = false;
        for (var i = 0; i < nodes.length; i++) {
          var row = nodes[i];
          var key = row.getAttribute("data-row-key") || "";
          if (key !== "" && !knownKeys[key]) {
            knownKeys[key] = true;
            sawNewRow = true;
          }
          var id = key.slice("workspace:".length);
          var info = stateById[id];
          var identity = identityById[id];
          if (!info && !identity) {
            clearRow(row);
            continue;
          }
          if (!row.hasAttribute(REMOTE_ATTR)) row.setAttribute(REMOTE_ATTR, "");
          var host = identity && typeof identity.hostName === "string" ? identity.hostName
            : (info && typeof info.hostName === "string" ? info.hostName : "");
          var folder = identity && typeof identity.hostFolder === "string" ? identity.hostFolder
            : (info && typeof info.hostFolder === "string" ? info.hostFolder : "");
          var title = titleNode(row);
          if (title) {
            if (host) {
              if (title.getAttribute(HOST_ATTR) !== host) title.setAttribute(HOST_ATTR, host);
            } else if (title.hasAttribute(HOST_ATTR)) {
              title.removeAttribute(HOST_ATTR);
            }
            if (host && folder) {
              if (title.getAttribute(FOLDER_ATTR) !== folder) title.setAttribute(FOLDER_ATTR, folder);
            } else if (title.hasAttribute(FOLDER_ATTR)) {
              title.removeAttribute(FOLDER_ATTR);
            }
          }
          // Keep the same order as the connection pickers: host name, then folder
          // path. The row tooltip keeps the full label readable when the chip clips.
          var hostLabel = host + (folder ? " · " + folder : "");
          // The dot still needs reachability: identity alone only proves "remote".
          var status = info && (info.status === "online" || info.status === "offline") ? info.status : null;
          var statusLabel = status === null ? ""
            : t(status === "online" ? "presence.online" : "presence.offline");
          var tip = statusLabel + (statusLabel && hostLabel ? " · " : "") + hostLabel;
          if (tip) {
            if (row.getAttribute("title") !== tip) row.setAttribute("title", tip);
          } else if (row.hasAttribute(REMOTE_ATTR)) {
            row.removeAttribute("title");
          }
          if (status === null) {
            if (row.hasAttribute(ATTR)) row.removeAttribute(ATTR);
            continue;
          }
          if (row.getAttribute(ATTR) !== status) row.setAttribute(ATTR, status);
        }
        if (sawNewRow) {
          refreshIdentity();
          poll();
        }
      }
      function schedulePaint() {
        if (disposed || paintTimer !== null) return;
        if (typeof document !== "undefined" && document.hidden) return;
        // Coalesce mutation bursts (chat streaming, tool cards) instead of querying
        // the whole document every 120ms.
        paintTimer = window.setTimeout(paint, 300);
      }
      function onVisibilityChange() {
        if (typeof document !== "undefined" && !document.hidden) schedulePaint();
      }
      function poll() {
        if (disposed) return Promise.resolve();
        // A poll can open real SSH connections per host. Skip it when the window is
        // hidden or the sidebar is collapsed (no row exists to paint), and let the
        // observer/next tick catch up once rows are visible again.
        if (typeof document !== "undefined" && document.hidden) return Promise.resolve();
        if (rows().length === 0) return Promise.resolve();
        var seq = ++callSeq;
        var call = remoteCall("workspacePresence");
        return Promise.resolve()
          .then(function () { return call(); })
          .then(function (response) {
            var value = unwrapRemoteResponse(response);
            if (value === null) { // transport/business failure: keep the last known dots
              scheduleRetry();
              return;
            }
            var states = value && Array.isArray(value.states) ? value.states : [];
            var next = {};
            for (var i = 0; i < states.length; i++) {
              var state = states[i];
              if (state && typeof state.workspaceId === "string") {
                next[state.workspaceId] = {
                  status: state.status,
                  hostName: typeof state.hostName === "string" ? state.hostName : "",
                  hostFolder: typeof state.hostFolder === "string" ? state.hostFolder : "",
                };
              }
            }
            retryDelayMs = 1000;
            if (retryTimer !== null) {
              window.clearTimeout(retryTimer);
              retryTimer = null;
            }
            if (seq > statusSeq) {
              statusSeq = seq;
              stateById = next;
            }
            // A presence snapshot also carries identity; take it when it is newer
            // than the last workspaceHosts answer (and drop rows it no longer lists,
            // e.g. after the host was deleted).
            if (seq > identitySeq) {
              identitySeq = seq;
              identityById = identityFromStates(states);
            }
            paint();
          }, function () { scheduleRetry(); });
      }
      var watchRoot = document.body || document.documentElement;
      if (!watchRoot) return;
      var observer = new MutationObserver(schedulePaint);
      observer.observe(watchRoot, { childList: true, subtree: true });
      if (typeof document.addEventListener === "function") document.addEventListener("visibilitychange", onVisibilityChange);
      // Rows already on screen at install are covered by the immediate poll
      // below; without seeding them the first paint would probe a second time.
      var initialRows = rows();
      for (var r = 0; r < initialRows.length; r++) {
        var initialKey = initialRows[r].getAttribute("data-row-key") || "";
        if (initialKey !== "") knownKeys[initialKey] = true;
      }
      pollTimer = window.setInterval(poll, 10000);
      // Rows already on screen get identity (icon + chip) and status right away.
      refreshIdentity();
      poll();
      ctx.effect(function () {
        return function () {
          disposed = true;
          observer.disconnect();
          if (typeof document.removeEventListener === "function") document.removeEventListener("visibilitychange", onVisibilityChange);
          if (pollTimer !== null) window.clearInterval(pollTimer);
          if (paintTimer !== null) window.clearTimeout(paintTimer);
          if (retryTimer !== null) window.clearTimeout(retryTimer);
          var nodes = rows();
          for (var i = 0; i < nodes.length; i++) clearRow(nodes[i]);
        };
      }, "dsh-remote-workspace: sidebar presence dots");
    }

    // ═══════════════════════════════════════════════════════════════════════
    // Remote workbench: session context, header and bottom terminal dock.
    // ═══════════════════════════════════════════════════════════════════════

    var rwContext = { remote: false, sessionId: "", cwd: "" };
    var rwContextListeners = [];
    function rwContextSnapshot() { return rwContext; }
    function rwContextSubscribe(listener) {
      rwContextListeners.push(listener);
      return function () {
        var index = rwContextListeners.indexOf(listener);
        if (index >= 0) rwContextListeners.splice(index, 1);
      };
    }
    function rwSetContext(next) {
      var previous = rwContext;
      var same = previous.remote === next.remote
        && previous.sessionId === next.sessionId
        && previous.cwd === next.cwd
        && previous.hostId === next.hostId
        && previous.remotePath === next.remotePath
        && previous.sshStatus === next.sshStatus
        && previous.sftpStatus === next.sftpStatus;
      rwContext = Object.assign({}, next);
      if (same) return;
      rwContextListeners.slice().forEach(function (listener) { try { listener(); } catch (e) { /* noop */ } });
    }

    /** Focus the freshly opened native right terminal so xterm paints its theme
     *  immediately instead of waiting for the user's first selection. Retries
     *  cover the tab's asynchronous mount; it never sends input. */
    function rwFocusRightTerminal(attempts) {
      var left = typeof attempts === "number" ? attempts : 5;
      function tryFocus() {
        var node = document.querySelector("[data-sidebar-terminal] .xterm-helper-textarea")
          || document.querySelector("[data-sidebar-terminal] .xterm-screen")
          || document.querySelector("[data-sidebar-terminal] .xterm");
        if (node && typeof node.focus === "function") {
          try { node.focus(); } catch (e) { /* noop */ }
          return true;
        }
        return false;
      }
      if (tryFocus() || left <= 0) return;
      setTimeout(function () { rwFocusRightTerminal(left - 1); }, 80);
    }

    /** Allocate one user terminal and reveal it in the native right Sidebar. */
    function rwOpenRightTerminalAt(ctx, getSsh, sessionId, hostId, remotePath) {
      var ssh = getSsh && getSsh();
      var sidebarRight = ctx && ctx.get ? ctx.get('sidebarRight') : null;
      if (!ssh || !sidebarRight || typeof sidebarRight.openTab !== 'function') {
        return Promise.reject(new Error('terminal panel is not available'));
      }
      return Promise.resolve().then(function () { return ssh.openRemoteTerminal(sessionId, hostId, remotePath); }).then(function (response) {
        var value = unwrapRemoteResponse(response);
        if (!value || !value.terminalId) throw new Error(remoteResponseError(response, 'terminal open failed'));
        sidebarRight.openTab('terminal', { params: { terminalId: value.terminalId } });
        rwFocusRightTerminal();
        return value.terminalId;
      });
    }

    function RemoteWorkspaceHeader(props) {
      var sessionId = String(props.sessionId || "");
      var getSsh = props.getSsh;
      var t = typeof props.t === "function" ? props.t : function (key) { return key; };
      var getCwd = props.getCwd;
      var viewValue = React.useState(null);
      var view = viewValue[0];
      var setView = viewValue[1];

      React.useEffect(function () {
        if (!sessionId || typeof getCwd !== "function") return undefined;
        var disposed = false;
        var timer = null;
        // A probe can outlive the 10s tick (connect timeout is 10s too), so one
        // run at a time: a skipped tick simply keeps the previous reading.
        var busy = false;
        // Only a freshly opened session starts at "checking". A periodic probe
        // must keep the previous reading, otherwise the header flashes
        // 「检测中」 every 10 seconds before the new answer lands.
        var lastStatus = { sshStatus: "checking", sftpStatus: "checking" };
        function probe() {
          if (busy) return;
          var ssh = getSsh && getSsh();
          var cwd = getCwd(sessionId);
          if (!ssh || !cwd) {
            if (!disposed) {
              setView({ remote: false, cwd: cwd || "" });
              rwSetContext({ remote: false, sessionId: sessionId, cwd: cwd || "" });
            }
            return;
          }
          busy = true;
          Promise.resolve(ssh.workspaceInfo(cwd)).then(function (response) {
            if (disposed) return;
            var value = unwrapRemoteResponse(response);
            if (!value || !value.remote) {
              setView({ remote: false, cwd: cwd });
              rwSetContext({ remote: false, sessionId: sessionId, cwd: cwd });
              return;
            }
            var next = {
              remote: true, sessionId: sessionId, cwd: cwd,
              hostId: value.hostId || "", hostName: value.hostName || "",
              account: value.account || value.hostUser || "",
              hostAddress: value.hostAddress || "", hostPort: value.hostPort || 22,
              hostUser: value.hostUser || value.account || "",
              remotePath: value.remotePath || "",
              sshStatus: lastStatus.sshStatus, sftpStatus: lastStatus.sftpStatus
            };
            setView(next);
            rwSetContext(next);
            var presence = ssh.workspacePresence().then(function (presenceResponse) {
              var presenceValue = unwrapRemoteResponse(presenceResponse);
              var states = presenceValue && Array.isArray(presenceValue.states) ? presenceValue.states : [];
              for (var i = 0; i < states.length; i += 1) {
                if (states[i] && states[i].hostId === value.hostId) return states[i].status === "online" ? "online" : "offline";
              }
              return "unknown";
            }).catch(function () { return "unknown"; });
            var capabilities = ssh.probeRemoteCapabilities(value.hostId, false).then(function (capResponse) {
              var capValue = unwrapRemoteResponse(capResponse);
              if (!capValue) return "unknown";
              return capValue.channel === "exec" ? "unavailable" : "connected";
            }).catch(function () { return "unknown"; });
            return Promise.all([presence, capabilities]).then(function (results) {
              if (disposed) return;
              var sshStatus = results[0] === "online" ? "connected"
                : results[0] === "offline" ? "offline"
                  : results[1] !== "unknown" ? "connected" : "checking";
              var sftpStatus = results[1] === "connected" ? "connected" : results[1] === "unavailable" ? "unavailable" : "unknown";
              lastStatus = { sshStatus: sshStatus, sftpStatus: sftpStatus };
              var updated = Object.assign({}, next, { sshStatus: sshStatus, sftpStatus: sftpStatus });
              setView(updated);
              rwSetContext(updated);
            });
          }).catch(function () {
            if (!disposed) {
              setView({ remote: false, cwd: cwd });
              rwSetContext({ remote: false, sessionId: sessionId, cwd: cwd });
            }
          }).then(function () { busy = false; });
        }
        probe();
        timer = window.setInterval(function () { if (!document.hidden) probe(); }, 10000);
        return function () {
          disposed = true;
          if (timer !== null) window.clearInterval(timer);
        };
      }, [sessionId, getSsh, getCwd]);

      if (!view || !view.remote) return null;
      var name = String(view.remotePath || "").split("/").filter(Boolean).pop() || view.hostName || view.hostId;
      var hostLine = (view.hostUser || view.account || "") + "@" + (view.hostAddress || view.hostName || "");
      if (view.hostPort && Number(view.hostPort) !== 22) hostLine += ":" + view.hostPort;
      function statusClass(value) {
        if (value === "connected" || value === "online") return "ok";
        if (value === "offline") return "bad";
        if (value === "unavailable") return "warn";
        return "wait";
      }
      function sshText() {
        if (view.sshStatus === "connected") return t("remoteWorkbench.sshConnected");
        if (view.sshStatus === "offline") return t("remoteWorkbench.sshDisconnected");
        return t("remoteWorkbench.checking");
      }
      function sftpText() {
        if (view.sftpStatus === "connected") return t("remoteWorkbench.sftpConnected");
        if (view.sftpStatus === "unavailable") return t("remoteWorkbench.sftpUnavailable");
        if (view.sftpStatus === "unknown") return t("remoteWorkbench.sftpUnknown");
        return t("remoteWorkbench.checking");
      }
      return React.createElement("span", { className: "rw-remote-context", "data-rw-remote-context": "true" },
        React.createElement("span", { className: "rw-remote-badge" }, t("remoteWorkbench.badge")),
        React.createElement("span", { className: "rw-remote-host" }, hostLine),
        React.createElement("span", { className: "rw-remote-subrow", "data-rw-remote-subrow": "true" },
          React.createElement("strong", { className: "rw-remote-name" }, name),
          React.createElement("span", { className: "rw-remote-sep" }, "·"),
          React.createElement("span", { className: "rw-remote-path", title: view.remotePath }, view.remotePath),
          React.createElement("span", { className: "rw-remote-sep" }, "·"),
          React.createElement("span", { className: "rw-remote-status " + statusClass(view.sshStatus) },
            React.createElement("span", { className: "rw-remote-dot" }), sshText()),
          React.createElement("span", { className: "rw-remote-status " + statusClass(view.sftpStatus) },
            React.createElement("span", { className: "rw-remote-dot" }), sftpText()),
          React.createElement("button", {
            type: "button", className: "rw-remote-action", title: t("terminal.new"),
            onClick: function () {
              if (typeof props.openRightTerminal === "function") {
                Promise.resolve(props.openRightTerminal(view.hostId, view.remotePath)).catch(function () { /* header guidance only */ });
              }
            }
          }, React.createElement(IconTerminalGlyph, { size: 11 }), t("terminal.title"))));
    }

    // ---------- remote session Environment row (DSH 0.3 session panel) ----------
    /** Split a remote POSIX directory path into the name and its parent prefix. */
    function rwRemotePathParts(remotePath) {
      var value = String(remotePath == null ? "" : remotePath);
      var trimmed = value.replace(/\/+$/, "");
      if (trimmed === "") return { name: value || "/", parent: "" };
      var cut = trimmed.lastIndexOf("/") + 1;
      var name = trimmed.slice(cut) || trimmed;
      var directory = trimmed.slice(0, cut);
      return { name: name, parent: directory === "/" ? "/" : directory.replace(/\/+$/, "") };
    }

    /** Compact host label shown beside the remote working folder. */
    function rwRemoteHostLabel(info) {
      var hostName = info && info.hostName ? String(info.hostName).trim() : "";
      if (hostName) return hostName;
      var address = info && info.hostAddress ? String(info.hostAddress).trim() : "";
      if (address) {
        var user = info && info.hostUser ? String(info.hostUser).trim() : "";
        var port = Number(info && info.hostPort);
        return (user ? user + "@" : "") + address + (Number.isInteger(port) && port > 0 && port !== 22 ? ":" + port : "");
      }
      return info && info.hostId ? String(info.hostId) : "";
    }

    /** Row model from one ssh/workspaceInfo result; null for a local session. */
    function rwRemoteEnvironmentModel(info) {
      if (!info || info.remote !== true) return null;
      var remotePath = typeof info.remotePath === "string" ? info.remotePath : "";
      if (!remotePath) return null;
      var parts = rwRemotePathParts(remotePath);
      return {
        name: parts.name,
        parent: parts.parent,
        remotePath: remotePath,
        host: rwRemoteHostLabel(info),
      };
    }

    /**
     * Working-folder row for a remote session in the session panel's Environment
     * section. It follows the stock row's path resolution and renders only when
     * the host maps that path to a remote placeholder; otherwise the stock local
     * row stays visible (the CSS only hides it while this row's marker exists).
     */
    function RemoteEnvironmentProjectRow(props) {
      var sessionId = props.sessionId != null ? String(props.sessionId) : "";
      var t = typeof props.t === "function" ? props.t : function (key) { return key; };
      var getSsh = props.getSsh;
      var whenReady = props.whenReady;
      var current = typeof props.useProjection === "function"
        ? props.useProjection("workingDirectory") : undefined;
      var createdIn = typeof props.useSessions === "function"
        ? props.useSessions(function (snapshot) {
          var row = snapshot && snapshot.byId ? snapshot.byId[sessionId] : null;
          return row && typeof row.cwd === "string" ? row.cwd : undefined;
        })
        : undefined;
      var workspacePath = typeof props.useWorkspaces === "function"
        ? props.useWorkspaces(function (snapshot) {
          var items = snapshot && Array.isArray(snapshot.items) ? snapshot.items : [];
          for (var i = 0; i < items.length; i += 1) {
            if (items[i] && Array.isArray(items[i].sessionIds) && items[i].sessionIds.indexOf(sessionId) !== -1) return items[i].path;
          }
          return undefined;
        })
        : undefined;
      var path = current != null ? current : (createdIn != null ? createdIn : workspacePath);
      var state = React.useState(null);
      var model = state[0];
      var setModel = state[1];

      React.useEffect(function () {
        if (!path) {
          setModel(null);
          return undefined;
        }
        var cancelled = false;
        var requestedPath = path;
        setModel(null);
        var ready = typeof whenReady === "function" ? whenReady() : Promise.resolve();
        Promise.resolve(ready).then(function () {
          if (cancelled) return null;
          var ssh = typeof getSsh === "function" ? getSsh() : null;
          if (!ssh || typeof ssh.workspaceInfo !== "function") return null;
          return Promise.resolve(ssh.workspaceInfo(requestedPath)).then(function (response) {
            return rwRemoteEnvironmentModel(unwrapRemoteResponse(response));
          });
        }).then(function (next) {
          if (!cancelled) setModel(next ? { path: requestedPath, model: next } : null);
        }).catch(function () {
          if (!cancelled) setModel(null);
        });
        return function () { cancelled = true; };
      }, [path, sessionId]);

      if (!model || model.path !== path || !model.model) return null;
      var view = model.model;
      var tip = t("remoteEnvironment.workingFolder") + "\n"
        + (view.host ? view.host + " · " : "") + view.remotePath;
      return React.createElement("div", {
          "data-session-panel-row": "",
          "data-rw-remote-environment-project": "",
        },
        React.createElement("span", { "data-row-part": "body" },
          React.createElement("span", { "data-row-part": "icon", "aria-hidden": "true" },
            React.createElement(IconServerGlyphSmall, { size: 16 })),
          React.createElement("span", { "data-row-part": "content" },
            React.createElement(Tooltip, { label: tip, side: "left", delayMs: 500 },
              React.createElement("span", { className: "rw-env-folder", tabIndex: 0 },
                React.createElement("span", { className: "rw-env-name" }, view.name),
                view.parent ? React.createElement("span", { className: "rw-env-parent" }, view.parent) : null)))),
        view.host
          ? React.createElement("span", { "data-row-part": "trailing", className: "rw-env-host", title: view.host }, view.host)
          : null);
    }

    // ---------- registration ----------
    var inject = ["slots", "uiWorkspace", "locale", "remote", "sessions"];

    function apply(ctx) {
      ctx.effect(function () {
        return ctx.locale.register("settings.ssh", { zh: ZH, en: EN });
      }, "dsh-remote-workspace: host manager locale");

      // Readiness flag: ctx.remote.ssh must not be touched until $mount succeeds (a
      // property access itself throws a proxy error). The sshService reference is
      // captured by the ctx.inject child fiber below, not accessed directly from the
      // plugin fiber.
      var sshService = null;
      var mountFailure = null;
      function getSsh() { return sshService; }
      // DSH's authorized Office → PDF Host Remote (mounted by api/remotes). It is
      // optional: compositions without office-kit keep the native-preview path.
      var officeKitRemote = null;
      ctx.inject(["remote", "remote.officeKit"], function (officeScope) {
        officeKitRemote = officeScope && officeScope.remote ? officeScope.remote.officeKit : null;
      });
      var sshT = ctx.locale.bind("settings.ssh");
      function remoteError() { return sshT('notReady') + (mountFailure ? ': ' + mountFailure : ''); }

      var controller = createController(ctx.remote, getSsh, remoteError);
      controller.setMountFailureSource(function () { return mountFailure; });

      // Mount the Typert remote contribution so ctx.remote.ssh.* works.
      // $mount registers its own effect on the caller fiber; the returned disposer
      // is for manual teardown only. The first load must wait for the mount to finish
      // (async); on mount failure the real cause is surfaced to the settings-page error
      // area (instead of being masked by remote.ssh's proxy error).
      var mountReady = ctx.remote.$mount(CLIENT_TYPERT_REMOTE).catch(function (err) {
        mountFailure = err && err.message ? String(err.message) : String(err);
        console.error("dsh-remote-workspace: typert remote mount failed:", err);
        controller.setLoadError(sshT('mountFail') + ': ' + mountFailure);
      });

      ctx.effect(function () {
        var refresh = function () { controller.load(); };
        var disposers = [ctx.on("connection/reset", refresh)];
        // Hosts now live in the dsh_ssh_hosts storage domain, so the settings
        // document event no longer describes them. Keep the subscription
        // defensively (an external settings edit may still be worth a refresh)
        // but never let a changed/absent event contract fail plugin activation.
        try {
          disposers.push(ctx.remote.$on("settings/document-updated", function (ns) {
            if (ns !== HOSTS_NS && ns !== "dsh_ssh_hosts") return;
            refresh();
          }));
        } catch (err) {
          console.warn("dsh-remote-workspace: settings refresh subscription unavailable:", err);
        }
        return function () {
          for (var i = 0; i < disposers.length; i++) disposers[i]();
        };
      }, "dsh-remote-workspace: settings refresh");

      // remote.ssh is registered by the api-gateway framework under a flattened key on
      // its own fiber; to access ctx.remote.ssh from the plugin fiber, the flattened key
      // must be explicitly injected (cf. dsh-client-runtime's inject "remote.commands").
      // Wait for readiness on a child fiber: adding it to the main inject directly
      // deadlocks (it waits on the service, which $mount inside apply registers). The
      // mount-failure path still surfaces the real cause via mountReady.catch above.
      ctx.inject(["remote.ssh"], function (sshCtx) {
        if (mountFailure !== null) return;
        sshService = sshCtx.remote.ssh;
        controller.load();
        controller.scan();
      });

      // directoryFlow occupant locale (workspace.ssh).
      ctx.effect(function () {
        return ctx.locale.register("workspace.ssh", { zh: SSH_ZH, en: SSH_EN });
      }, "dsh-remote-workspace: workspace ssh locale");

      var injected = function () {
        return {
          hooks: { sshHosts: controller.store },
          // Settings footer: version probe. Same mount guard as remoteCall (defined
          // below, so it cannot be reused here); a not-yet-mounted $mount rejects and
          // the footer simply stays hidden.
          checkUpdate: function () {
            var ssh = getSsh();
            if (!ssh || typeof ssh.checkUpdate !== 'function') return Promise.reject(new Error(remoteError()));
            return ssh.checkUpdate();
          },
          load: controller.load,
          beginAdd: controller.beginAdd,
          beginEdit: controller.beginEdit,
          cancelForm: controller.cancelForm,
          patchForm: controller.patchForm,
          saveForm: controller.saveForm,
          requestDelete: controller.requestDelete,
          cancelDelete: controller.cancelDelete,
          confirmDelete: controller.confirmDelete,
          setDeleteConfirmed: controller.setDeleteConfirmed,
          testConnection: controller.testConnection,
          retestTestDialog: controller.retestTestDialog,
          dismissTest: controller.dismissTest,
          dismissNotice: controller.dismissNotice,
          testConnectionForm: controller.testConnectionForm,
          dismissFormTest: controller.dismissFormTest,
          cancelTrust: controller.cancelHostKeyTrust,
          trustAndRetry: controller.trustAndRetry,
          scan: controller.scan,
          importDetected: controller.importDetected,
          importAllDetected: controller.importAllDetected,
          openFolderDialog: controller.openFolderDialog,
          patchFolderDialog: controller.patchFolderDialog,
          cancelFolderDialog: controller.cancelFolderDialog,
          saveFolderDialog: controller.saveFolderDialog,
          requestDeleteFolder: controller.requestDeleteFolder,
          cancelDeleteFolder: controller.cancelDeleteFolder,
          confirmDeleteFolder: controller.confirmDeleteFolder,
          moveNode: controller.moveNode,
        };
      };

      // Right-click tree menus (official contextMenus service): folder rows,
      // connection rows and the blank area bind their own targets, and these
      // three providers populate the shared popup.
      ctx.inject(["contextMenus"], function (menuCtx) {
        if (!menuCtx || !menuCtx.contextMenus || typeof menuCtx.contextMenus.register !== 'function' || !menuCtx.locale) return;
        function tt() { return menuCtx.locale.bind("settings.ssh"); }
        function snap() { return controller.store.getSnapshot(); }
        function moveActions(kind, id) {
          var t = tt();
          var stateNow = snap();
          var folders = stateNow.folders || {};
          var currentParent = '';
          if (kind === 'host') currentParent = String(((stateNow.hosts || {})[id] || {}).folderId || '').trim();
          else currentParent = String((folders[id] || {}).parentId || '').trim();
          var actions = [];
          if (currentParent !== '') {
            actions.push({ id: 'move-root', label: t('menu.moveToRoot'), run: function () { controller.moveNode(kind, id, ''); } });
          }
          var entries = [];
          for (var fid in folders) {
            if (!Object.prototype.hasOwnProperty.call(folders, fid)) continue;
            entries.push({ id: fid, path: folderPath(folders, fid) });
          }
          entries.sort(function (a, b) {
            return a.path.toLowerCase() < b.path.toLowerCase() ? -1 : a.path.toLowerCase() > b.path.toLowerCase() ? 1 : 0;
          });
          for (var i = 0; i < entries.length; i++) {
            var target = entries[i];
            if (target.id === currentParent) continue;
            if (kind === 'folder' && !canMoveFolder(folders, id, target.id)) continue;
            actions.push({
              id: 'move-' + target.id,
              label: t('menu.moveTo', { path: target.path }),
              run: (function (parentId) {
                return function () { controller.moveNode(kind, id, parentId); };
              })(target.id)
            });
          }
          return actions.length > 0 ? [{ id: 'move', label: t('menu.move'), children: actions }] : [];
        }
        function rootMenu() {
          var t = tt();
          return [
            { id: 'new-folder', label: t('menu.newFolder'), run: function () { controller.openFolderDialog({ mode: 'add', parentId: '' }); } },
            { id: 'new-connection', label: t('menu.newConnection'), run: function () { controller.beginAdd(''); } }
          ];
        }
        function folderMenu(value) {
          var folderId = value && value.folderId ? String(value.folderId) : '';
          var t = tt();
          var folder = (snap().folders || {})[folderId];
          if (!folder) return [];
          var actions = [
            { id: 'new-connection', label: t('menu.newConnection'), run: function () { controller.beginAdd(folderId); } },
            { id: 'new-subfolder', label: t('menu.newSubfolder'), run: function () { controller.openFolderDialog({ mode: 'add', parentId: folderId }); } },
            { id: 'rename', label: t('menu.rename'), run: function () { controller.openFolderDialog({ mode: 'rename', id: folderId, parentId: folder.parentId || '', name: folder.name || '' }); } }
          ];
          actions = actions.concat(moveActions('folder', folderId));
          actions.push({ id: 'delete', label: t('menu.delete'), danger: true, separatorBefore: true, run: function () { controller.requestDeleteFolder(folderId); } });
          return actions;
        }
        function hostMenu(value) {
          var hostId = value && value.hostId ? String(value.hostId) : '';
          var t = tt();
          if (!(snap().hosts || {})[hostId]) return [];
          var actions = [
            { id: 'edit', label: t('menu.edit'), run: function () { controller.beginEdit(hostId); } },
            { id: 'test', label: t('menu.test'), run: function () { controller.testConnection(hostId); } }
          ];
          actions = actions.concat(moveActions('host', hostId));
          actions.push({ id: 'delete', label: t('menu.delete'), danger: true, separatorBefore: true, run: function () { controller.requestDelete(hostId); } });
          return actions;
        }
        function register(id, target, resolve) {
          menuCtx.effect(function () {
            return menuCtx.contextMenus.register({ id: id, target: target, order: 10, resolve: resolve });
          }, 'dsh-remote-workspace: context menu ' + target);
        }
        register('dsh-remote-workspace/tree-root', 'remote-host-root', function () { return rootMenu(); });
        register('dsh-remote-workspace/tree-folder', 'remote-folder', function (value) { return folderMenu(value); });
        register('dsh-remote-workspace/tree-host', 'remote-host', function (value) { return hostMenu(value); });
      });

      // DSH's builtin terminal tab type omits keepMounted, so switching away
      // unmounts its body; returning shows "connecting" and replays a snapshot.
      // Mark the already-registered type as retained. This is a guarded runtime
      // patch: if a future DSH freezes the definition, the tab still works.
      ctx.inject(["sidebarRightTabs"], function (tabsCtx) {
        var attempts = 0;
        function retainTerminalTab() {
          attempts += 1;
          var definition;
          try {
            var registry = tabsCtx.sidebarRightTabs || (tabsCtx.get && tabsCtx.get('sidebarRightTabs'));
            definition = registry && typeof registry.get === 'function' ? registry.get('terminal') : undefined;
            if (definition && definition.keepMounted !== true) {
              try {
                Object.defineProperty(definition, 'keepMounted', { value: true, configurable: true, enumerable: true, writable: true });
              } catch (e) {
                definition.keepMounted = true;
              }
            }
          } catch (e) { /* noop */ }
          if (!definition && attempts < 10) setTimeout(retainTerminalTab, 100);
        }
        retainTerminalTab();
      });

      // Remote-workspace file links must land where the right side shows them:
      // the 「远程文件」panel for everything the panel previews, DSH's native
      // preview for the document formats it owns. See installNativeFileRouting
      // for the routing rule.
      ctx.inject(["sidebarRight", "sessions", "sidebarRightTabs"], function (routingCtx) {
        var tabs = routingCtx.sidebarRightTabs || (routingCtx.get && routingCtx.get("sidebarRightTabs"));
        installNativeFileRouting(routingCtx.sidebarRight, routingCtx.sessions, tabs, function (sessionId) {
          sshNotifySession(ctx, sessionId, sshT('remoteFiles.openLocalUnavailable'));
        }, function (path) {
          return Promise.resolve(mountReady).then(function () {
            var ssh = getSsh();
            if (!ssh || typeof ssh.inspectLocalPath !== 'function') return null;
            return Promise.resolve(ssh.inspectLocalPath(path)).then(function (response) {
              if (!response || response.ok !== true || !response.value) return null;
              return response.value.type === 'directory' ? 'directory' : 'file';
            }, function () { return null; });
          });
        }, function (localSessionId) {
          if (ctx.uiWorkspace && typeof ctx.uiWorkspace.openSession === 'function') {
            ctx.uiWorkspace.openSession(localSessionId);
          }
        }, function () {
          try {
            var better = ctx.get('betterSidebar');
            if (!better || typeof better.getTab !== 'function' || !better.getTab('editor')) return false;
            if (typeof better.isTabEnabled === 'function' && better.isTabEnabled('editor') === false) return false;
            return true;
          } catch (e) { return false; }
        });
      });
      ctx.inject(["contextMenus"], function (menuCtx) {
        installLocalFileOpenMenu(menuCtx, ctx, sshT);
      });

      // better-sidebar (when installed) draws its own bottom workbench and its
      // native right-Sidebar `files` page from its tab descriptors, reading the
      // LOCAL fs — our DSH-page takeover never reaches them. Bridge its `editor`
      // body to the remote manager only for a remote file target or a remote
      // workspace/files page; local file tabs keep its original editor. Optional
      // service, no hard dependency, disabled/uninstalled = inert.
      installBetterSidebarFilesBridge(ctx, {
        getSsh: getSsh,
        getOfficeKit: function () { return officeKitRemote; },
        t: sshT
      });

      // The remote file manager IS the right Sidebar's file page: while a
      // remote workspace Session is on screen this plugin takes DSH's `files`
      // kind over. The replacement reuses the ORIGINAL definition's `title` and
      // `guide` entries (the very same functions), so the menu row is identical
      // in every locale: same label, description, icon, order and shortcut hint.
      // If another extension already holds the kind (better-sidebar), its guide
      // row is hidden for the duration and our standalone page carries the same
      // row; both are restored when the Session is no longer remote.
      function RemoteFilesTabBody(tabProps) {
        var bodySessionId = tabProps && tabProps.sessionId != null ? String(tabProps.sessionId) : '';
        var bodyCwd = tabProps && typeof tabProps.useSessions === 'function'
          ? tabProps.useSessions(function (sessionList) {
            var summary = sessionList && sessionList.byId ? sessionList.byId[bodySessionId] : null;
            return summary && typeof summary.cwd === 'string' ? summary.cwd : '';
          })
          : '';
        var tabInfo = tabProps && typeof tabProps.useTabInfo === 'function' ? tabProps.useTabInfo() : null;
        var bodyTab = tabInfo && tabInfo.tab ? tabInfo.tab : null;
        var bodyVisible = bodyTab ? bodyTab.visible !== false : true;
        var bodyParams = bodyTab && bodyTab.navigation ? bodyTab.navigation.params : void 0;
        return React.createElement(RemoteTabBoundary, { t: sshT },
          React.createElement(RemoteFilesView, {
            scope: { sessionId: bodySessionId, cwd: bodyCwd },
            visible: bodyVisible,
            getSsh: getSsh,
            getOfficeKit: function () { return officeKitRemote; },
            t: sshT,
            tab: { meta: bodyParams || void 0 },
            openTerminal: function (payload) {
              return rwRevealRightTerminal(ctx, payload, bodySessionId);
            },
            referenceFile: function (rel, isDir) {
              return rwReferenceFileInChat(ctx, sshT, bodySessionId, bodyCwd, rel, isDir);
            },
          }));
      }

      function LocalDirectoryTabBody(tabProps) {
        var bodySessionId = tabProps && tabProps.sessionId != null ? String(tabProps.sessionId) : '';
        var tabInfo = tabProps && typeof tabProps.useTabInfo === 'function' ? tabProps.useTabInfo() : null;
        var bodyTab = tabInfo && tabInfo.tab ? tabInfo.tab : null;
        var seed = rwLocalDirSeedFromTab(bodyTab);
        if (seed === null) return null;
        return React.createElement(RWSshLocalDirectoryView, {
          key: seed.nonce,
          path: seed.path,
          sessionId: bodySessionId,
          getSsh: getSsh,
          waitReady: function () { return mountReady; },
          t: sshT,
          openFile: function (childPath) {
            var right = ctx.get('sidebarRight');
            if (!right) return;
            var address = sshSessionFileAddressFor(bodySessionId, childPath);
            if (typeof right.openResourceIn === 'function') right.openResourceIn(bodySessionId, address);
            else if (typeof right.openResource === 'function') right.openResource(address);
          },
        });
      }

      /** Shallow-copy a definition's guide entries, keeping every function by reference. */
      function cloneGuide(entries, fallbackTitle, fallbackDescription, fallbackIcon) {
        if (Array.isArray(entries) && entries.length > 0) {
          return entries.map(function (entry) {
            var copy = {};
            for (var key in entry) {
              if (Object.prototype.hasOwnProperty.call(entry, key)) copy[key] = entry[key];
            }
            return copy;
          });
        }
        return [{
          id: 'workspace-files',
          order: 10,
          title: fallbackTitle,
          description: fallbackDescription,
          icon: fallbackIcon
        }];
      }

      /** The title the replaced page shows for its own chip; ours as a last resort. */
      function baseTitle(definition) {
        return definition && typeof definition.title === 'function'
          ? definition.title
          : function () { return sshT('remoteFiles.filesType'); };
      }

      /** Our takeover of `files`: the replaced page's title/guide, our body. */
      function workspaceFilesTakeover(base) {
        return {
          id: RW_FILES_TAKEOVER_ID,
          kind: RW_FILES_TAKEOVER_KIND,
          priority: 'extension',
          keepMounted: true,
          title: baseTitle(base),
          guide: cloneGuide(base && base.guide,
            function () { return sshT('remoteFiles.workspaceTitle'); },
            function () { return sshT('remoteFiles.workspaceDesc'); },
            GuideArtworkFiles || RemoteFilesGlyph)
        };
      }

      /**
       * The standalone page used when another extension holds `files`.
       * `withGuide` reproduces that definition's own title and guide row (its
       * original row is hidden for the duration); without a guide the page is
       * reachable only through file opens and the menu gains no row.
       */
      function standaloneFilesPage(base, withGuide, guideEntries) {
        var page = {
          id: RW_REMOTE_FILES_ID,
          kind: RW_REMOTE_FILES_KIND,
          priority: 'extension',
          keepMounted: true,
          title: baseTitle(base)
        };
        if (withGuide) {
          page.guide = cloneGuide(guideEntries !== undefined ? guideEntries : (base && base.guide),
            function () { return sshT('remoteFiles.filesType'); },
            function () { return sshT('remoteFiles.workspaceDesc'); },
            GuideArtworkFiles || RemoteFilesGlyph);
        }
        return page;
      }

      // Both bodies are keyed by the definition id the host resolves at render
      // time (`definition.id` for the tab's kind), so the takeover/standalone
      // swap is just a different in-force definition.
      ctx.slots.inject("sidebar.right.pane.tab", function () {
        return ctx.slots.register({
          name: "sidebar.right.pane.tab",
          key: RW_FILES_TAKEOVER_ID,
          locale: "settings.ssh",
        }, RemoteFilesTabBody);
      });
      ctx.slots.inject("sidebar.right.pane.tab", function () {
        return ctx.slots.register({
          name: "sidebar.right.pane.tab",
          key: RW_REMOTE_FILES_ID,
          locale: "settings.ssh",
        }, RemoteFilesTabBody);
      });
      ctx.slots.inject("sidebar.right.pane.tab", function () {
        return ctx.slots.register({
          name: "sidebar.right.pane.tab",
          key: RW_LOCAL_DIRECTORY_ID,
          locale: "settings.ssh",
        }, LocalDirectoryTabBody);
      });
      ctx.inject(["sidebarRightTabs"], function (localDirectoryCtx) {
        var registry = localDirectoryCtx.sidebarRightTabs || (localDirectoryCtx.get && localDirectoryCtx.get("sidebarRightTabs"));
        if (!registry || typeof registry.register !== 'function' || typeof localDirectoryCtx.effect !== 'function') return;
        localDirectoryCtx.effect(function () {
          return registry.register({
            id: RW_LOCAL_DIRECTORY_ID,
            kind: RW_LOCAL_DIRECTORY_KIND,
            priority: "extension",
            keepMounted: true,
            title: function () { return sshT("remoteFiles.localDirectory"); },
          });
        }, 'dsh-remote-workspace: local directory page');
      });

      // Take `files` over exactly while the on-screen Session is a remote
      // placeholder workspace. `sidebarRight.mounted` moves before the selection
      // renders, so the page/body is in force by the time a file link opens.
      ctx.inject(["sidebarRight", "sessions", "sidebarRightTabs"], function (scope) {
        var right = scope.sidebarRight;
        var registry = scope.sidebarRightTabs || (scope.get && scope.get("sidebarRightTabs"));
        if (!right || !right.mounted || typeof right.mounted.subscribe !== 'function') return;
        if (!registry || typeof registry.register !== 'function') return;
        var takeover = null;
        var fallback = null;
        var hidden = null; // { definition, guide } currently hidden from the guide
        var applying = false;

        function onScreenRemote() {
          var sessionId = right.mounted.getSnapshot();
          var cwd = sessionId ? sshSessionCwd(scope.sessions, sessionId) : "";
          // sshDecodeRemoteCwd only changes under a remote placeholder workspace.
          return cwd !== "" && sshDecodeRemoteCwd(cwd) !== cwd;
        }
        function inForceFiles() {
          return registry.get ? registry.get(RW_FILES_TAKEOVER_KIND) : void 0;
        }
        function competingDefinition() {
          var definition = inForceFiles();
          if (!definition || definition.id === RW_FILES_TAKEOVER_ID || definition.id === RW_REMOTE_FILES_ID) return void 0;
          return definition;
        }
        function restoreGuide() {
          if (hidden === null) return;
          var current = hidden;
          hidden = null;
          try { current.definition.guide = current.guide; } catch (e) { /* frozen: nothing to restore */ }
        }
        function hideGuide(definition) {
          if (!definition) return false;
          var guide = definition.guide;
          if (!Array.isArray(guide) || guide.length === 0) return false;
          try { definition.guide = []; } catch (e) { return false; }
          if (!Array.isArray(definition.guide) || definition.guide.length !== 0) return false;
          hidden = { definition: definition, guide: guide };
          return true;
        }
        function releaseTakeover() {
          if (takeover === null) return;
          var dispose = takeover;
          takeover = null;
          try { dispose(); } catch (e) { /* keep going */ }
        }
        function releaseFallback() {
          if (fallback === null) return;
          var dispose = fallback;
          fallback = null;
          try { dispose(); } catch (e) { /* keep going */ }
        }
        function disposeOurs() {
          restoreGuide();
          releaseTakeover();
          releaseFallback();
        }
        function registerFallback(base, withGuide, guideEntries) {
          if (fallback !== null) return true;
          try {
            fallback = registry.register(standaloneFilesPage(base, withGuide, guideEntries));
            return true;
          } catch (e) {
            fallback = null;
            return false;
          }
        }
        function sync() {
          // Registering notifies registry subscribers synchronously, and
          // `reapply` is one of them: guard the whole transition so a nested
          // notification cannot register a second page mid-way.
          if (applying) return;
          applying = true;
          try {
            if (!onScreenRemote()) { disposeOurs(); return; }
            if (takeover !== null) return;
            var base = inForceFiles();
            // 1) Own the kind; the replacement carries the base title/guide.
            try {
              takeover = registry.register(workspaceFilesTakeover(base));
              restoreGuide();
              releaseFallback();
              return;
            } catch (e) {
              takeover = null;
            }
            // 2) Someone else owns `files`: hide its row and stand in for it
            //    with the same row text (or with no row at all when it has
            //    none). The row entries are captured BEFORE the row is hidden.
            var competing = competingDefinition();
            var originalGuide = competing && competing.guide;
            var hid = hideGuide(competing);
            if (hid) {
              if (registerFallback(competing, true, originalGuide)) return;
              restoreGuide();
            }
            // 3) Fall back to an entry-less page so opens still work; never add
            //    a 「远程文件」 row of our own.
            if (!registerFallback(competing || base, false)) restoreGuide();
          } finally {
            applying = false;
          }
        }
        function reapply() {
          if (applying || takeover !== null) return;
          if (!onScreenRemote()) return;
          var competing = competingDefinition();
          if (competing === undefined) { sync(); return; }
          if (hidden !== null && hidden.definition === competing
            && Array.isArray(competing.guide) && competing.guide.length === 0
            && fallback !== null) return;
          applying = true;
          try {
            restoreGuide();
            var originalGuide = competing && competing.guide;
            var hid = hideGuide(competing);
            releaseFallback();
            if (hid && registerFallback(competing, true, originalGuide)) return;
            restoreGuide();
            registerFallback(competing, false);
          } finally {
            applying = false;
          }
        }
        scope.effect(function () {
          var unsubscribe = right.mounted.subscribe(sync);
          var unsubscribeRegistry = typeof registry.subscribe === 'function' ? registry.subscribe(reapply) : null;
          sync();
          return function () {
            unsubscribe();
            if (unsubscribeRegistry !== null) { try { unsubscribeRegistry(); } catch (e) { /* keep going */ } }
            disposeOurs();
          };
        }, "dsh-remote-workspace: workspace files takeover");
      });

      ctx.slots.inject("main", function () {
        return ctx.slots.register({
          name: "main",
          key: "ssh-hosts",
          locale: "settings.ssh",
          inject: injected,
        }, SshHostsPanel);
      });

      ctx.slots.inject("sidebar.panellist", function () {
        return ctx.slots.register({
          name: "sidebar.panellist",
          id: "ssh-hosts",
          order: 20,
          label: function () { return ctx.locale.bind("settings.ssh")("nav"); },
          locale: "settings.ssh",
        }, SshHostsIcon);
      });

      // Remote workbench header: one capsule + a second line under the Session
      // header, showing the workspace, host and root. It also publishes the
      // active remote session context used by the bottom terminal dock.
      function getSessionCwd(id) {
        try {
          var sessions = ctx.get("sessions");
          var list = sessions && sessions.list ? sessions.list.getSnapshot() : null;
          var summary = list && list.byId ? list.byId[id] : null;
          return summary && typeof summary.cwd === "string" ? summary.cwd : "";
        } catch (e) { return ""; }
      }
      ctx.slots.inject("conversation.session.header.utilities", function () {
        return ctx.slots.register({
          name: "conversation.session.header.utilities",
          id: "remote-workbench",
          order: 20,
          locale: "settings.ssh",
          inject: function (sessionId) {
            return {
              sessionId: sessionId,
              getSsh: getSsh,
              getCwd: getSessionCwd,
              openRightTerminal: function (hostId, remotePath) {
                return rwOpenRightTerminalAt(ctx, getSsh, sessionId, hostId, remotePath);
              },
            };
          },
        }, RemoteWorkspaceHeader);
      });

      // The DSH 0.3 session panel adds an Environment section whose built-in
      // "project" row shows the local placeholder cwd for a remote session. Add
      // a remote working-folder row beside it; CSS hides the stock row only
      // while this one renders (local sessions therefore keep the stock row).
      // slots.inject waits for the slot declaration, so DSH 0.2.x is unaffected.
      ctx.slots.inject("conversation.session.panel.environment.row", function () {
        return ctx.slots.register({
          name: "conversation.session.panel.environment.row",
          id: "ssh.remote-project",
          order: 1,
          locale: "settings.ssh",
          inject: function () {
            return {
              getSsh: getSsh,
              whenReady: function () { return mountReady; },
            };
          },
        }, RemoteEnvironmentProjectRow);
      });

      // Custom toolview for the bash tool card: the keyed slot 'tool.call.toolview' is
      // registered with key:'bash' at priority -1 and the lowest priority renders
      // (dsh-client-ui-slots/lib/index.js:68-73,122), taking over the official bash row
      // (which registers key:'bash' at default priority 0). The locale must be the
      // conversation namespace so t() inside BashSshRow resolves official keys like
      // bash.* / terminal.*.
      ctx.slots.inject("tool.call.toolview", function () {
        return ctx.slots.register({
          name: "tool.call.toolview",
          key: "bash",
          priority: -1,
          locale: "conversation",
        }, BashSshRow);
      });

      // Fill BOTH directoryFlow holes with the combined picker at
      // priority -1, shadowing the stock browse picker (registered at default
      // priority 0; a single slot is unique per priority and the lowest
      // renders — dsh-client-ui-slots/lib/index.js:68-73,122). Nested
      // slots.inject generator pattern (reference:
      // dsh-client-ui-directory-picker-browse/lib/client.js:1026-1035).
      // remoteCall guards a not-yet-mounted ctx.remote.ssh (the $mount above is
      // async) by rejecting instead of throwing synchronously. The local tab's
      // listDirectory/createDirectory ride the official ui-workspace client
      // service ctx.uiWorkspace (UiWorkspaceService, dsh-client-ui-workspace/lib/
      // client.js:1560-1573), the same seams the stock browse picker uses
      // (dsh-client-ui-directory-picker-browse/lib/client.js:1023-1031).
      // Older builds exposed these on ctx.workspaces; 0.2.1-rc.5 does not.
      var remoteCall = function (name) {
        return function () {
          var args = Array.prototype.slice.call(arguments);
          var ssh = getSsh();
          if (!ssh || typeof ssh[name] !== 'function') {
            return Promise.reject(new Error(remoteError()));
          }
          return ssh[name].apply(ssh, args);
        };
      };
      var injectedFlow = function () {
        return {
          listHosts: remoteCall('listHosts'),
          listRemoteDir: remoteCall('listRemoteDir'),
          mkdirRemotePath: remoteCall('mkdirRemotePath'),
          resolveRemoteHome: remoteCall('resolveRemoteHome'),
          createPlaceholder: remoteCall('createPlaceholder'),
          trustHostKey: remoteCall('trustHostKey'),
          listDirectory: function (path, signal) { return ctx.uiWorkspace.listDirectory(path, signal); },
          createDirectory: function (path, name) { return ctx.uiWorkspace.createDirectory(path, name); },
          // Native fallback: when the host has no browse capability, pop the system
          // dialog. On the desktop build the preload exposes the Electron dialog over
          // IPC (`__DSH_DIRECTORY_PICKER__.pick()`) and that is what the stock native
          // picker uses (dsh-client-ui-directory-picker-native/lib/client.js:64-65).
          // ctx.uiWorkspace.pickDirectory falls through to the host backend, which on
          // macOS spawns osascript/JXA just to show NSOpenPanel — seconds of delay for
          // a dialog Electron can open directly. Prefer the IPC bridge when present.
          pickDirectory: function () {
            var desktop = typeof globalThis !== 'undefined' ? globalThis.__DSH_DIRECTORY_PICKER__ : undefined;
            if (desktop && typeof desktop.pick === 'function') return desktop.pick();
            return ctx.uiWorkspace.pickDirectory();
          },
          t: ctx.locale.bind("workspace.ssh"),
        };
      };
      // Online/offline dot on each remote workspace row in the sidebar (see
      // installPresenceDots). Registered here so remoteCall's mount guard is in
      // scope; the first poll may reject until $mount lands and retries later.
      installPresenceDots(ctx, remoteCall);
      ctx.slots.inject("conversation.hero.workspace.directoryFlow", function () {
        return ctx.slots.inject("sidebar.workspaces.directoryFlow", function* () {
          yield ctx.slots.register({
            name: "conversation.hero.workspace.directoryFlow",
            priority: -1,
            inject: injectedFlow,
          }, DirectoryFlowCombined);
          yield ctx.slots.register({
            name: "sidebar.workspaces.directoryFlow",
            priority: -1,
            inject: injectedFlow,
          }, DirectoryFlowCombined);
        });
      });
    }

    // Test seam for the pure client-side mirrors (classifier/cache/copy report).
    // Not part of the plugin API; source-level mirrors are usually covered by
    // static assertions, but behaviour around cache keys and retry selection is
    // worth exercising directly.
    var __internals = {
      RemoteAccessView: RemoteAccessView,
      // Remote file-address routing (conversation link → remote panel).
      sshFileAddressPath: sshFileAddressPath,
      sshFileAddressSessionId: sshFileAddressSessionId,
      sshFileAddressInfo: sshFileAddressInfo,
      sshSessionFileAddressFor: sshSessionFileAddressFor,
      sshFileLinkTarget: sshFileLinkTarget,
      sshLocalFileSessionId: sshLocalFileSessionId,
      sshOwningLocalSessionId: sshOwningLocalSessionId,
      sshLocalJoinPath: sshLocalJoinPath,
      sshLocalParentPath: sshLocalParentPath,
      rwLocalDirSeedFromTab: rwLocalDirSeedFromTab,
      rwOfficePreviewExtension: rwOfficePreviewExtension,
      rwSkeletonKind: rwSkeletonKind,
      rwPreviewPlan: rwPreviewPlan,
      rwTableDelimiter: rwTableDelimiter,
      rwParseDelimited: rwParseDelimited,
      rwOfficeFailureKey: rwOfficeFailureKey,
      rwOfficeResultPdf: rwOfficeResultPdf,
      sshRemoteAddressTarget: sshRemoteAddressTarget,
      remoteRelForSeed: remoteRelForSeed,
      rwSeedFromTab: rwSeedFromTab,
      // Optional better-sidebar bridge (editor body → remote manager while the
      // session is a remote placeholder; local scopes keep the original body).
      installBetterSidebarFilesBridge: installBetterSidebarFilesBridge,
      makeRemoteFilesBridgeBody: makeRemoteFilesBridgeBody,
      rwBetterSidebarRemote: rwBetterSidebarRemote,
      rwBetterSidebarRemoteFile: rwBetterSidebarRemoteFile,
      rwRevealRightTerminal: rwRevealRightTerminal,
      // Right-click "Reference in chat": @mention formatting + composer chip insert.
      rwFileMention: rwFileMention,
      rwReferenceFileInChat: rwReferenceFileInChat,
      sshRemoteWorkspaceOf: sshRemoteWorkspaceOf,
      rfStructuredError: rfStructuredError,
      rfRemoteFailureKind: rfRemoteFailureKind,
      rfPermissionRequest: rfPermissionRequest,
      rfCachedError: rfCachedError,
      rfRememberError: rfRememberError,
      rfInvalidateErrors: rfInvalidateErrors,
      rfNoteRemoteSuccess: rfNoteRemoteSuccess,
      rfSummarizeCopy: rfSummarizeCopy,
      rfRetryableCopyItems: rfRetryableCopyItems,
      rfMergeCopyItems: rfMergeCopyItems,
      rfCopyItemStage: rfCopyItemStage,
      rfAccessKey: rfAccessKey,
      rfAccessStatus: rfAccessStatus,
      rfRecordAccess: rfRecordAccess,
      rfInvalidateAccess: rfInvalidateAccess,
      rfRechannelAccess: rfRechannelAccess,
      rfDirectoryState: rfDirectoryState,
      rfChildDirectoryMode: rfChildDirectoryMode,
      operationFailureCopy: operationFailureCopy,
      operationLabel: operationLabel,
      remoteOwnerName: remoteOwnerName,
      remoteNumericPermissions: remoteNumericPermissions,
      remoteOctalMode: remoteOctalMode,
      rfPreviewFailureKind: rfPreviewFailureKind,
      remoteMediaMime: remoteMediaMime,
      rfAccessOutcome: rfAccessOutcome,
      setCacheClock: function (fn) { rfCacheClock = typeof fn === 'function' ? fn : function () { return Date.now(); }; },
      cacheTtl: RF_ERROR_CACHE_TTL_MS,
      // Remote workbench seams (right-Sidebar terminal, no bottom dock).
      rwSetContext: rwSetContext,
      rwContextSnapshot: rwContextSnapshot,
      RemoteWorkspaceHeader: RemoteWorkspaceHeader,
      RemoteEnvironmentProjectRow: RemoteEnvironmentProjectRow,
      rwRemotePathParts: rwRemotePathParts,
      rwRemoteHostLabel: rwRemoteHostLabel,
      rwRemoteEnvironmentModel: rwRemoteEnvironmentModel,
      remoteEntryIcon: remoteEntryIcon,
      connectionTestSteps: connectionTestSteps,
      remoteHostPickerLabel: remoteHostPickerLabel,
      normalizeRemoteDirDraft: normalizeRemoteDirDraft,
      remotePickerFailureKind: remotePickerFailureKind,
      remotePickerIssueRetryable: remotePickerIssueRetryable,
      RemoteFlowBody: RemoteFlowBody,
    };

    return { apply: apply, inject: inject, __internals: __internals };
  }
});
