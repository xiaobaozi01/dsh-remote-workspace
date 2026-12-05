// Render the real client panel component to static HTML with a tiny React-like
// renderer, then screenshot it with Chrome. This is a development aid: it
// exercises the actual client.js component tree and CSS without DSH.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const code = readFileSync(join(root, 'client.js'), 'utf8');

// ---------- tiny React ----------
let dirty = false;
const hookMap = new Map();
let cur = null;
let cursor = 0;
const Fragment = Symbol('Fragment');
function createElement(type, props, ...children) {
  const merged = Object.assign({}, props || {});
  merged.children = children.length === 0 ? undefined : children.length === 1 ? children[0] : children;
  return { type, props: merged, children };
}
function useState(initial) {
  const box = cur;
  const index = cursor++;
  if (!(index in box.values)) box.values[index] = typeof initial === 'function' ? initial() : initial;
  return [box.values[index], (next) => {
    const value = typeof next === 'function' ? next(box.values[index]) : next;
    if (value !== box.values[index]) { box.values[index] = value; dirty = true; }
  }];
}
function useEffect(fn, deps) {
  const box = cur;
  const index = cursor++;
  const prev = box.deps[index];
  const changed = !prev || !deps || deps.some((value, i) => value !== prev[i]);
  if (changed) {
    box.deps[index] = deps || null;
    box.effects.push(fn);
  }
}
function useRef(initial) {
  const box = cur;
  const index = cursor++;
  if (!(index in box.refs)) box.refs[index] = { current: initial };
  return box.refs[index];
}
class Component {
  constructor(props) { this.props = props; this.state = {}; }
  setState(next) { this.state = Object.assign({}, this.state, typeof next === 'function' ? next(this.state) : next); }
}
const React = { createElement, useState, useEffect, useRef, Component, Fragment };

// ---------- tiny primitives ----------
const el = (type, props, ...children) => ({ type, props: props || {}, children });
const icon = (name) => function Icon(props) {
  const size = props && props.size ? props.size : 16;
  return el('svg', { width: size, height: size, viewBox: '0 0 16 16', className: 'dsh-icon ' + (props && props.className ? props.className : '') },
    el('circle', { cx: 8, cy: 8, r: 5.5, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }));
};
function Button(props) {
  const variant = props.variant || 'ghost';
  const size = props.size || 'md';
  return el('button', {
    type: 'button', className: 'dsh-button ' + variant + ' ' + size + (props.className ? ' ' + props.className : ''),
    disabled: props.disabled ? true : undefined,
  }, props.icon || null, props.children);
}
function Input(props) {
  return el('input', {
    className: 'dsh-input', type: props.type || 'text', value: props.value ?? '', placeholder: props.placeholder,
    autoComplete: props.autoComplete, onChange: () => {},
  });
}
function Menu(props) {
  // Closed menu still shows its anchor; an open one adds a floating list.
  const anchor = props.anchor || null;
  if (!props.open) return anchor;
  const list = el('div', { className: 'dsh-menu-list' }, (props.items || []).filter((item) => item && !item.type).map((item) =>
    el('div', { className: 'dsh-menu-row' + (item.danger ? ' danger' : ''), key: item.id }, item.icon || null, el('span', null, item.label))));
  return el(Fragment, null, anchor, list);
}
function Modal(props) {
  if (!props.open) return null;
  const card = props.headless
    ? el('div', { className: 'dsh-modal ' + (props.className || '') }, props.children)
    : el('div', { className: 'dsh-modal ' + (props.className || '') },
        el('div', { className: 'dsh-modal-head' }, el('h2', null, props.title || '')),
        props.description ? el('p', { className: 'dsh-modal-desc' }, props.description) : null,
        el('div', { className: 'dsh-modal-body' }, props.children),
        props.footer ? el('div', { className: 'dsh-modal-foot' }, props.footer) : null);
  return el('div', { className: 'dsh-modal-root' }, el('div', { className: 'dsh-modal-mask' }), card);
}
const primitives = new Proxy({
  Button, Input, Menu, Modal,
  StateDot: (props) => el('span', { className: 'dsh-dot ' + (props.state || '') }),
  Pill: (props) => el('span', { className: 'dsh-pill' }, props.children),
}, {
  get(target, key) {
    if (key in target) return target[key];
    if (typeof key !== 'string') return undefined;
    if (/^Icon/.test(key)) return icon(key);
    return (props) => el('span', { className: 'dsh-generic' }, props && props.children);
  },
});

// ---------- load client ----------
const styleSink = { textContent: '' };
globalThis.window = {
  setTimeout: (fn) => { return 1; }, clearTimeout() {}, setInterval: () => 1, clearInterval() {},
  localStorage: { getItem: () => null, setItem() {} },
  open() {},
};
let loaded = null;
window.__ModuleLoader__ = { load: (options) => { loaded = options; } };
const zodStub = { z: { any: () => ({}) } };
const requireStub = (id) => {
  if (id === 'react') return React;
  if (id === 'zod') return zodStub;
  if (id === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
  throw new Error('unexpected module ' + id);
};
globalThis.document = {
  body: {},
  documentElement: {},
  querySelector: () => null,
  createElement: () => ({ dataset: {}, set textContent(v) { styleSink.textContent = v; } }),
  head: { appendChild: () => {} },
  querySelectorAll: () => [],
};
globalThis.MutationObserver = class { observe() {} disconnect() {} };
(0, eval)(code);
const mod = loaded.factory(requireStub);

// ---------- stub context + capture main component ----------
const tTable = {
  title: 'SSH 连接', subtitle: '管理服务器、认证信息与连接分组', newConnection: '新建连接', editConnection: '编辑连接',
  add: '添加主机', save: '保存', cancel: '取消', saving: '保存中…', create: '创建', deleting: '正在删除…',
  searchPh: '搜索主机、地址或用户…', connectionsCount: '{count} 个连接', ungrouped: '未分组',
  'menu.more': '更多操作', 'menu.test': '测试连接', 'menu.edit': '编辑', 'menu.delete': '删除', edit: '编辑', test: '测试连接',
  'menu.newFolder': '新建文件夹', 'folder.addConnection': '在「{name}」中新建连接', 'folder.empty': '空文件夹',
  'section.connection': '连接', 'section.auth': '认证', 'section.network': '网络', advanced: '高级',
  'field.name': '名称', 'field.host': '地址', 'field.port': '端口', 'field.user': '用户名', 'field.folder': '位置',
  'field.auth': '认证', 'field.authKey': '密钥', 'field.authPassword': '密码', 'field.keyPath': '私钥路径',
  'field.keyPathPh': '~/.ssh/id_ed25519', 'field.password': '密码', 'field.passwordPh': '输入密码',
  'field.namePh': '例如：生产跳板机', 'field.hostPh': '例如：10.0.0.5', 'field.userPh': '例如：root',
  'field.folderRoot': '根目录', 'field.folderHint': '', 'field.proxyJump': '跳板机', 'field.proxyJumpNone': '直连',
  'field.proxyJumpHint': '', 'field.proxyCommand': 'ProxyCommand', 'field.proxyCommandHint': '',
  'detectNoUser': '未识别用户', 'detectImport': '导入', 'detectImporting': '导入中…', 'importAction': '导入',
  'importTitle': '从 ~/.ssh/config 导入', 'importHint': '选中要导入的主机。', 'importFooter': '',
  'importAllCount': '全部导入 ({count})', 'importCandidates': '发现 {count} 个可导入的主机',
  'emptyTitle': '还没有 SSH 连接', 'empty.first': '新建一个连接，或从 ~/.ssh/config 导入已有主机。连接可以放进文件夹里整理。',
  'emptyImport': '从 ~/.ssh/config 导入', 'emptyAdd': '新建连接', clearSearch: '清除搜索', retry: '重试',
  'test': '测试连接', 'testing': '正在测试…', 'testOk': '已连接', 'testFail': '连接失败', 'passwordSet': '已保存密码',
  'saved': '已保存', 'noMatch': '没有匹配「{q}」的结果', 'loading': '正在加载…', 'loadError': '无法读取配置，请稍后重试。',
  'unavailable': '远程服务未就绪。', scan: '扫描', detectScanning: '扫描中…', moreActions: '更多操作',
  'confirmDelete': '删除「{name}」？', 'confirmDeleteHint': '该操作不可撤销。', 'confirmDeleteAction': '删除',
  'folder.newTitle': '新建文件夹', 'folder.renameTitle': '重命名文件夹', 'folder.name': '名称', 'folder.namePh': '文件夹名称',
  'folder.deleteTitle': '删除文件夹「{name}」？', 'folder.deleteHint': '包含 {folders} 个子文件夹、{hosts} 个连接。',
  'err.name': '请填写名称', 'err.host': '请填写地址', 'err.port': '端口无效', 'err.user': '请填写用户名',
  'err.required': '必填', 'err.tooLong': '太长', 'err.controlChars': '包含非法字符', 'err.folderDuplicate': '名称已存在',
  'err.conflict': '配置已变化，请重试', 'testOkLong': '', 'updateAvailable': '', 'upToDate': '',
  'field.authAgent': 'SSH Agent', 'field.passwordKeep': '已保存；留空沿用',
  'conn.statAll': '全部连接', 'conn.statOk': '最近测试成功', 'conn.statUntested': '尚未测试', 'conn.statFolders': '文件夹',
  'conn.folders': '文件夹', 'conn.allConnections': '全部连接', 'conn.count': '{count} 个 SSH 连接',
  'conn.searchPh': '搜索连接名称、主机地址或用户名…', 'conn.filterAll': '全部状态', 'conn.filterTested': '最近测试成功',
  'conn.filterUntested': '尚未测试', 'conn.filterFailed': '最近测试失败', 'conn.grid': '卡片视图', 'conn.list': '列表视图',
  'conn.lastSuccess': '最近测试成功', 'conn.cardSuccess': '测试成功', 'conn.cardFail': '测试失败', 'conn.cardWarn': 'SFTP 不可用', 'conn.lastSuccessNoSftp': '连接成功 · SFTP 不可用', 'conn.lastFail': '最近测试失败', 'conn.neverTested': '尚未测试', 'conn.viaJump': '跳板机',
  'conn.time.justNow': '刚刚', 'conn.time.minutesAgo': '{n} 分钟前', 'conn.time.hoursAgo': '{n} 小时前', 'conn.time.yesterday': '昨天', 'conn.time.daysAgo': '{n} 天前',
  'conn.testTitle': '测试 SSH 连接', 'conn.testSubtitle': '检查连通性、身份认证和 SFTP 能力。',
  'conn.testSuccess': '测试成功', 'conn.testWarn': '连接成功 · SFTP 不可用', 'conn.testFailed': '测试失败', 'conn.testInProgress': '正在连接服务器，请稍候…',
  'conn.retest': '重新测试', 'conn.totalTime': '总耗时：{ms} ms', 'conn.authMode': '认证方式', 'conn.folder': '所属文件夹',
  'conn.target': '测试目标', 'conn.targetValue': 'SSH 连接 + SFTP', 'conn.timeout': '连接超时',
  'conn.successTitle': 'SSH 连接测试成功', 'conn.successBody': '服务器可以正常连接，身份认证成功，SFTP 子系统可用。',
  'conn.successNoSftp': 'SSH 连接与身份认证成功，但 SFTP 子系统不可用。', 'conn.unknownError': '连接失败，请检查地址、端口和认证凭据。',
  'conn.errorHint': '请检查用户名、密码、私钥或服务器认证策略。',
  'conn.fail.tcp': 'TCP 网络连接失败', 'conn.fail.handshake': 'SSH 协议握手失败', 'conn.fail.hostkey': '主机密钥校验失败',
  'conn.fail.auth': '身份认证失败', 'conn.fail.exec': '远程命令执行失败', 'conn.fail.sftp': 'SFTP 子系统不可用',
  'conn.step.tcp': 'TCP 网络连接', 'conn.step.tcpDesc': '连接服务器的 SSH 端口',
  'conn.step.handshake': 'SSH 协议握手', 'conn.step.handshakeDesc': '协商协议版本与加密算法',
  'conn.step.hostkey': '主机密钥校验', 'conn.step.hostkeyDesc': '验证服务器身份指纹',
  'conn.step.auth': '用户身份认证', 'conn.step.authDesc': '验证用户名与认证凭据',
  'conn.step.exec': '远程命令执行', 'conn.step.execDesc': '确认用户可执行远程命令',
  'conn.step.sftp': 'SFTP 子系统检查', 'conn.step.sftpDesc': '确认远程文件管理子系统可用',
  'conn.step.ok': '成功', 'conn.step.failed': '失败', 'conn.step.warning': '不可用', 'conn.step.running': '进行中',
  'conn.step.pending': '等待', 'conn.step.skipped': '未执行',
  'conn.deleteTitle': '删除 SSH 连接', 'conn.deleteSubtitle': '删除连接配置前，检查关联的远程工作区。',
  'conn.loadingWorkspaces': '正在检查关联的远程工作区…', 'conn.deleteInUse': '该连接正在被 {n} 个远程工作区使用',
  'conn.deleteInUseBody': '删除后，这些工作区将失去该 SSH 连接。工作区配置和远程目录信息仍会保留。',
  'conn.affected': '受影响', 'conn.noAffected': '没有远程工作区使用该连接，可以安全删除。',
  'conn.deleteNote': '说明：删除 SSH 连接不会删除远程工作区，也不会删除服务器上的任何文件。',
  'conn.deleteConfirmCheck': '我已了解以上 {n} 个工作区将暂时失去该 SSH 连接。', 'conn.deleteConfirm': '确认删除连接',
  'conn.editorSubtitle': '添加一台远程服务器，配置连接与认证信息。', 'conn.newTitle': '新建 SSH 连接', 'conn.editTitle': '编辑 SSH 连接', 'conn.editorSections': '连接配置分区',
  'conn.section.basic': '基本信息', 'conn.section.auth': '身份认证', 'conn.section.advanced': '高级配置',
  'conn.passwordHint': '认证信息保存在本机 profile 中。', 'conn.keyHint': '私钥只保存路径，不复制私钥内容。',
  'conn.agentTitle': '使用 SSH Agent', 'conn.agentHint': '不保存私钥路径，使用本机 ssh-agent 或默认私钥。',
  'conn.rememberAuth': '认证信息将保存在本机配置中', deleting: '正在删除…',
};
function translate(key, params) {
  let text = tTable[key] ?? key;
  if (params && typeof params === 'object') {
    for (const name of Object.keys(params)) text = text.split('{' + name + '}').join(String(params[name]));
  }
  return text;
}
const slots = [];
const ctx = {
  locale: {
    register() {}, bind: () => translate, getSnapshot: () => ({ active: 'zh' }),
  },
  effect(fn) { try { fn(); } catch {} },
  on() { return () => {}; },
  inject(deps, fn) { try { fn({ remote: { ssh: null }, locale: ctx.locale, effect: (f) => f() }); } catch {} },
  slots: { inject(name, fn) { try { fn(); } catch (e) { console.error('slot inject failed', name, e); } }, register(def, comp) { slots.push({ def, comp }); return () => {}; } },
  remote: { $mount: () => Promise.resolve(), $on: () => () => {}, $stream: () => ({ dispose() {}, [Symbol.asyncIterator]: async function* () {} }) },
  uiWorkspace: {},
};
mod.apply(ctx);
const main = slots.find((entry) => entry.def && entry.def.name === 'main' && entry.def.key === 'ssh-hosts');
if (!main) throw new Error('main slot component not captured');
const Panel = main.comp;

// ---------- renderer ----------
function escapeHtml(text) { return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function styleAttr(style) {
  if (!style) return '';
  const parts = [];
  for (const key of Object.keys(style)) {
    if (style[key] == null || style[key] === false) continue;
    const name = key.startsWith('--') ? key : key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
    parts.push(name + ':' + style[key]);
  }
  return parts.join(';');
}
const voidTags = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon']);
const skipAttrs = new Set(['onClick', 'onChange', 'onClose', 'onSelect', 'onKeyDown', 'onContextMenu', 'ref', 'autoFocus', 'children']);
function attrs(props) {
  const out = [];
  for (const key of Object.keys(props || {})) {
    if (skipAttrs.has(key) || key === 'key') continue;
    let value = props[key];
    if (value == null || value === false) continue;
    const name = key === 'className' ? 'class' : key === 'htmlFor' ? 'for' : key.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
    if (key === 'style') value = styleAttr(value);
    if (value === true) { out.push(name); continue; }
    out.push(name + '="' + String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"');
  }
  return out.length ? ' ' + out.join(' ') : '';
}
function renderChildren(children, path) {
  return (children || []).map((child, index) => renderVNode(child, path + '/' + index)).join('');
}
function renderVNode(vnode, path) {
  if (vnode == null || vnode === false || vnode === true) return '';
  if (typeof vnode === 'string' || typeof vnode === 'number') return escapeHtml(vnode);
  if (Array.isArray(vnode)) return vnode.map((child, i) => renderVNode(child, path + '/' + i)).join('');
  if (typeof vnode.type === 'function') {
    const box = hookMap.get(path) || { values: {}, deps: {}, refs: {}, effects: [] };
    hookMap.set(path, box);
    const prev = cur; const prevCursor = cursor;
    cur = box; cursor = 0;
    let output;
    try { output = vnode.type(vnode.props); } catch (e) { console.error('component failed', vnode.type && (vnode.type.name || 'anonymous'), e); throw e; }
    cur = prev; cursor = prevCursor;
    return renderVNode(output, path);
  }
  if (vnode.type === Fragment) return renderChildren(vnode.children, path);
  const tag = vnode.type;
  return '<' + tag + attrs(vnode.props) + '>' + (voidTags.has(tag) ? '' : renderChildren(vnode.children, path) + '</' + tag + '>');
}
function render(props) {
  let html = '';
  for (let pass = 0; pass < 4; pass += 1) {
    dirty = false;
    html = renderVNode(createElement(Panel, props), 'root');
    const effects = [];
    for (const box of hookMap.values()) { effects.push(...box.effects); box.effects = []; }
    for (const fn of effects) { try { fn(); } catch (e) { console.error('effect failed', e); } }
    if (!dirty) break;
  }
  return html;
}

// ---------- snapshots ----------
const hosts = {
  'demo-local': { id: 'demo-local', name: '本地测试机', host: '127.0.0.1', port: 2222, user: 'zhangzhiheng', folderId: 'f-local-sub', auth: { type: 'key', privateKeyPath: '/tmp/dsh-sshd/client_key' }, knownHostsPath: '/tmp/dsh-sshd/known_hosts' },
  'demo-local-2': { id: 'demo-local-2', name: '本地测试机（根目录）', host: '127.0.0.1', port: 2222, user: 'zhangzhiheng', folderId: '', auth: { type: 'key', privateKeyPath: '/tmp/dsh-sshd/client_key' } },
  'demo-prod': { id: 'demo-prod', name: '华东跳板机', host: '47.100.32.18', port: 22, user: 'root', folderId: 'f-prod-sub', auth: { type: 'password' } },
  'demo-build': { id: 'demo-build', name: '构建机', host: '192.168.1.120', port: 2222, user: 'dev', folderId: '', auth: { type: 'key', privateKeyPath: '~/.ssh/id_ed25519' } },
};
const folders = {
  'f-local': { id: 'f-local', name: '本地', parentId: '' },
  'f-local-sub': { id: 'f-local-sub', name: '子目录', parentId: 'f-local' },
  'f-prod': { id: 'f-prod', name: '生产', parentId: '' },
  'f-prod-sub': { id: 'f-prod-sub', name: '华东', parentId: 'f-prod' },
};
const baseState = {
  status: 'ready', hosts, folders, secrets: {}, revision: 1,
  detected: [{ alias: 'dsh-demo-local', host: '127.0.0.1', port: 2222, user: 'zhangzhiheng' }],
  scanning: false, importing: null, error: null, detectError: null, notice: null,
  testing: null, testResult: null, testDialog: null, pendingDelete: null, deleting: false,
  deleteConfirmed: false, deleteWorkspaces: null, deleteWorkspacesError: null,
  testStatus: {
    'demo-local': { fingerprint: ['127.0.0.1','2222','zhangzhiheng','key','/tmp/dsh-sshd/client_key'].join('\0'), ok: true, sftpOk: true, at: Date.now() - 120000 },
    'demo-build': { fingerprint: ['192.168.1.120','2222','dev','key','~/.ssh/id_ed25519'].join('\0'), ok: true, sftpOk: true, at: Date.now() - 86400000 },
    'demo-prod': { fingerprint: ['47.100.32.18','22','root','password',''].join('\0'), ok: false, sftpOk: false, at: Date.now() - 3600000 },
  },
  folderDialog: null, folderDialogError: null, folderDialogSaving: false, pendingFolderDelete: null, folderDeleting: false,
  form: null, formData: {}, formErrors: {}, saving: false, formTesting: false, formTestResult: null, trustHostKey: null,
};
const controller = {
  load() {}, scan() {}, beginAdd() {}, beginEdit() {}, requestDelete() {}, testConnection() {}, retestTestDialog() {}, setDeleteConfirmed() {}, dismissTest() {},
  openFolderDialog() {}, patchForm() {}, saveForm() {}, cancelForm() {}, testConnectionForm() {}, dismissFormTest() {},
  importDetected() {}, importAllDetected() {}, checkUpdate: async () => ({ ok: true, value: { current: '0.4.0' } }),
  cancelDelete() {}, confirmDelete() {}, cancelDeleteFolder() {}, confirmDeleteFolder() {},
  patchFolderDialog() {}, saveFolderDialog() {}, cancelFolderDialog() {}, cancelTrust() {}, trustAndRetry() {},
};
function propsFor(state) {
  return Object.assign({
    t: translate,
    useSshHosts: (selector) => selector(state),
    useContextMenu: () => null,
  }, controller);
}

// ---------- HTML ----------
function tokens(dark) {
  const values = dark
    ? `--dsw-alias-bg-base:#15161a;--dsw-alias-bg-layer-1:#1d1e23;--dsw-alias-bg-layer-2:#26282e;--dsw-alias-bg-layer-3:#2f3138;
--dsw-alias-border-l1:#2b2d33;--dsw-alias-border-l2:#3a3c44;--dsw-alias-label-primary:#eceef1;--dsw-alias-label-secondary:#b3b7c0;
--dsw-alias-label-tertiary:#868c96;--dsw-alias-brand-primary:#6f9cff;--dsw-alias-state-error-primary:#f87171;
--dsw-alias-state-success-primary:#34d399;--dsw-alias-state-warn-primary:#f0b34a;--dsw-alias-link:#6f9cff;--dsw-alias-link-hover:#8db0ff`
    : `--dsw-alias-bg-base:#ffffff;--dsw-alias-bg-layer-1:#f6f6f7;--dsw-alias-bg-layer-2:#ececef;--dsw-alias-bg-layer-3:#e3e3e7;
--dsw-alias-border-l1:#e7e7ea;--dsw-alias-border-l2:#d9d9de;--dsw-alias-label-primary:#1f2329;--dsw-alias-label-secondary:#59606a;
--dsw-alias-label-tertiary:#8b919b;--dsw-alias-brand-primary:#3f7cff;--dsw-alias-state-error-primary:#ef4444;
--dsw-alias-state-success-primary:#22c55e;--dsw-alias-state-warn-primary:#d9a03d;--dsw-alias-link:#3f7cff;--dsw-alias-link-hover:#2d63d6`;
  return `:root{${values}}
html,body{margin:0;height:100%;background:var(--dsw-alias-bg-base);font-family:-apple-system,"SF Pro Text","PingFang SC",sans-serif}
.preview *,.preview *::before,.preview *::after{animation-duration:.001s!important;animation-delay:0s!important;transition-duration:.001s!important}`;
}
const baseCss = `
body{padding:0}
.preview{width:1180px;height:1000px;overflow:hidden}
.tk-panel-host{height:100%;overflow:auto}
.dsh-button{height:28px;padding:0 10px;border-radius:7px;border:1px solid transparent;background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.dsh-button.primary{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600}
.dsh-button.outline{border-color:var(--dsw-alias-border-l2)}
.dsh-button.ghost{color:var(--dsw-alias-label-secondary)}
.dsh-button:disabled{opacity:.5}
.dsh-input{height:32px;width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-base);color:inherit;font:inherit;font-size:12px;padding:0 9px}
.dsh-icon{display:inline-block;flex:none;color:currentColor;vertical-align:-2px}
.dsh-modal-root{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;z-index:100}
.dsh-modal-mask{position:absolute;inset:0;background:rgba(10,12,16,.34)}
.dsh-modal{position:relative;z-index:1}
.dsh-menu-list{position:absolute;margin-top:4px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:4px;font-size:12px}
.dsh-menu-row{display:flex;gap:8px;padding:6px 8px;border-radius:5px}
.dsh-menu-row.danger{color:var(--dsw-alias-state-error-primary)}
`;
const css = styleSink.textContent || '';
function page(state, filename, dark) {
  const panel = render(propsFor(state));
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>preview</title><style>${tokens(dark)}${baseCss}</style><style>${css}</style></head><body><div class="preview">${panel}</div></body></html>`;
  writeFileSync(filename, html);
  console.log('wrote', filename, html.length);
}
page(baseState, join(tmpdir(), 'dsh-panel-light.html'));
page(baseState, join(tmpdir(), 'dsh-panel-dark.html'), true);
page(Object.assign({}, baseState, { hosts: {}, folders: {}, detected: [{ alias: 'dsh-demo-local', host: '127.0.0.1', port: 2222, user: 'zhangzhiheng' }] }), join(tmpdir(), 'dsh-panel-empty.html'));
const editState = Object.assign({}, baseState, {
  form: { mode: 'edit', id: 'demo-local' },
  formData: {
    name: '本地测试机', host: '127.0.0.1', port: '2222', user: 'zhangzhiheng', folderId: 'f-local-sub', authType: 'key',
    privateKeyPath: '/tmp/dsh-sshd/client_key', newPassword: '', proxyJump: '', proxyCommand: '',
  },
});

const testSuccessSteps = [
  { id: 'tcp', status: 'ok', ms: 25 },
  { id: 'handshake', status: 'ok', ms: 48 },
  { id: 'hostkey', status: 'ok', ms: 0 },
  { id: 'auth', status: 'ok', ms: 107 },
  { id: 'exec', status: 'ok', ms: 27 },
  { id: 'sftp', status: 'ok', ms: 31 },
];
const testFailSteps = [
  { id: 'tcp', status: 'ok', ms: 1 },
  { id: 'handshake', status: 'ok', ms: 33 },
  { id: 'hostkey', status: 'ok', ms: 0 },
  { id: 'auth', status: 'failed', ms: null },
  { id: 'exec', status: 'skipped', ms: null },
  { id: 'sftp', status: 'skipped', ms: null },
];
const testSuccessState = Object.assign({}, baseState, {
  testDialog: {
    mode: 'stored', hostId: 'demo-local', host: hosts['demo-local'], folderName: '子目录',
    startedAt: Date.now() - 237, testing: false,
    result: { ok: true, banner: 'ok', steps: testSuccessSteps, totalMs: 237, sftpOk: true },
  },
});
page(testSuccessState, join(tmpdir(), 'dsh-panel-test-success.html'));
const testFailState = Object.assign({}, baseState, {
  testDialog: {
    mode: 'stored', hostId: 'demo-prod', host: hosts['demo-prod'], folderName: '子目录',
    startedAt: Date.now() - 144, testing: false,
    result: { ok: false, error: 'All configured authentication methods failed', steps: testFailSteps, totalMs: 144, sftpOk: false },
  },
});
page(testFailState, join(tmpdir(), 'dsh-panel-test-fail.html'));
const deleteAffectedState = Object.assign({}, baseState, {
  pendingDelete: 'demo-local', deleteConfirmed: true,
  deleteWorkspaces: [
    { workspaceId: 'w1', title: 'GNS3MgmtService', remotePath: '/opt/GNS3MgmtService' },
    { workspaceId: 'w2', title: '日志分析', remotePath: '/var/log' },
    { workspaceId: 'w3', title: '配置文件管理', remotePath: '/etc' },
  ],
});
page(deleteAffectedState, join(tmpdir(), 'dsh-panel-delete-affected.html'));
const deleteClearState = Object.assign({}, baseState, {
  pendingDelete: 'demo-build', deleteConfirmed: false, deleteWorkspaces: [],
});
page(deleteClearState, join(tmpdir(), 'dsh-panel-delete-clear.html'));
const newState = Object.assign({}, baseState, {
  form: { mode: 'add' },
  formData: { name: 'new-server', host: '10.10.1.20', port: '22', user: 'root', folderId: 'f-local', authType: 'password', privateKeyPath: '', newPassword: '', proxyJump: '', proxyCommand: '' },
});
page(newState, join(tmpdir(), 'dsh-panel-new.html'));
page(editState, join(tmpdir(), 'dsh-panel-editor.html'));
