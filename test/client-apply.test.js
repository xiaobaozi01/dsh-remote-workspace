// dsh-remote-workspace — client bundle runtime smoke test.
// The static self-check parses client.js but never calls apply(); this loads the
// bundle the way the module loader does and runs apply() against a stubbed cordis
// context, so a load-time crash (bad hook, missing guard, wrong ctx key) fails CI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const element = (type, props, ...children) => ({ type, props, children });
class Component {
  constructor(props) { this.props = props; this.state = {}; }
  setState(next) { this.state = Object.assign({}, this.state, typeof next === 'function' ? next(this.state) : next); }
}
const reactStub = {
  createElement: element,
  useState: () => [{}, () => {}],
  useEffect: () => {},
  useRef: () => ({ current: null }),
  Component,
  Fragment: 'Fragment',
};
const zodStub = { z: { any: () => ({}) } };
const primitivesStub = new Proxy({}, {
  get: (target, key) => (typeof key === 'string' ? (props) => element(key, props) : undefined),
});
const requireStub = (id) => {
  if (id === 'react') return reactStub;
  if (id === 'zod') return zodStub;
  if (id === '@deepseek-ai/dsh-client-ui-primitives') return primitivesStub;
  throw new Error('client.js required an unexpected module: ' + id);
};

let loaded = null;
const intervals = [];
// Timers are queued and flushed by tick(), so a paint debounce never wedges the
// next one (a stub that runs the callback synchronously would leave paintTimer set).
const pendingTimeouts = [];
let nextTimeoutId = 1;
globalThis.window = {
  setTimeout: (fn) => { const id = nextTimeoutId++; pendingTimeouts.push({ id, fn }); return id; },
  clearTimeout: (id) => { const index = pendingTimeouts.findIndex((entry) => entry.id === id); if (index !== -1) pendingTimeouts.splice(index, 1); },
  setInterval: (fn) => { intervals.push(fn); return intervals.length; },
  clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {} },
};
window.__ModuleLoader__ = { load: (options) => { loaded = options; } };
(0, eval)(code);
assert.ok(loaded, 'window.__ModuleLoader__.load was not called');

// Minimal DOM: the bundle injects one stylesheet at load and the presence dots
// read workspace rows plus their title span.
function fakeRow(workspaceId, { title = null } = {}) {
  const attrs = new Map([['data-row-key', 'workspace:' + workspaceId]]);
  const titleNode = title === null ? null : {
    attrs: new Map(),
    getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; },
    setAttribute(name, value) { this.attrs.set(name, value); },
    hasAttribute(name) { return this.attrs.has(name); },
    removeAttribute(name) { this.attrs.delete(name); },
  };
  return {
    attrs,
    titleNode,
    getAttribute(name) { return this.attrs.has(name) ? this.attrs.get(name) : null; },
    setAttribute(name, value) { this.attrs.set(name, value); },
    hasAttribute(name) { return this.attrs.has(name); },
    removeAttribute(name) { this.attrs.delete(name); },
    children: [],
    querySelector(selector) { return selector.includes('_title') ? titleNode : null; },
  };
}

let rows = [];
globalThis.document = {
  body: {},
  documentElement: {},
  querySelector: () => null,
  createElement: () => ({ dataset: {}, textContent: '' }),
  head: { appendChild: () => {} },
  querySelectorAll: () => rows,
};
// Fire the newest observer: earlier applies in previous tests leave their own
// observer behind, and replaying those would poke at stale closures.
const mutationObservers = [];
globalThis.MutationObserver = class {
  constructor(callback) { this.callback = callback; mutationObservers.push(this); }
  observe() {}
  disconnect() {}
};
const fireMutations = () => {
  const observer = mutationObservers[mutationObservers.length - 1];
  if (observer) observer.callback();
};

function flushTimeouts() {
  let guard = 0;
  while (pendingTimeouts.length > 0 && guard < 1000) {
    guard += 1;
    pendingTimeouts.shift().fn();
  }
}

const tick = async () => {
  flushTimeouts();
  await new Promise((resolve) => setImmediate(resolve));
  flushTimeouts();
};

const settleLocalOpen = async () => {
  await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await Promise.resolve();
};

function makeCtx(ssh, services = {}) {
  const effects = [];
  const slots = [];
  const slotRegistrations = [];
  const menuRegistrations = [];
  const scoped = () => ({ ...services, get: (key) => services[key] });
  const ctx = {
    get: (key) => services[key],
    locale: {
      register: () => {},
      bind: () => (key, params) => (params ? key + JSON.stringify(params) : key),
      getSnapshot: () => ({ active: 'en' }),
    },
    effect(fn) { effects.push(fn()); },
    on() { return () => {}; },
    inject(deps, fn) {
      if (Array.isArray(deps) && deps[0] === 'contextMenus') {
        fn({
          locale: ctx.locale,
          effect: (f) => f(),
          contextMenus: { register: (c) => { menuRegistrations.push(c); return () => {}; } },
        });
        return;
      }
      if (Array.isArray(deps) && deps.includes('sidebarRightTabs')) {
        fn({ ...scoped(), effect: (f) => f() });
        return;
      }
      if (Array.isArray(deps) && deps.includes('sidebarRight')) {
        fn(scoped());
        return;
      }
      // Optional client service: only a present better-sidebar triggers the
      // callback, exactly like Cordis (the fiber waits while the service is
      // absent). The bridge effect must be tracked so tests can dispose it.
      if (Array.isArray(deps) && deps.includes('betterSidebar')) {
        if (services.betterSidebar !== undefined) {
          fn({ ...scoped(), effect: (f) => { effects.push(f()); } });
        }
        return;
      }
      fn({ remote: { ssh } });
    },
    slots: {
      inject(name, fn) { slots.push(name); try { fn(); } catch { /* generator bodies do not run here */ } },
      register(registration) { slotRegistrations.push(registration); return () => {}; },
    },
    remote: {
      $mount: () => Promise.resolve(),
      $on: () => () => {},
      $stream: () => ({ dispose: () => {}, [Symbol.asyncIterator]: async function* () {} }),
    },
    uiWorkspace: services.uiWorkspace || {},
  };
  return { ctx, effects, slots, slotRegistrations, menuRegistrations };
}

/** A tiny observable snapshot with a test-only setter. */
function observable(value) {
  const listeners = new Set();
  return {
    getSnapshot: () => value,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    set(next) { value = next; for (const listener of [...listeners]) listener(); },
  };
}

/** A tab-type registry fake: registration enters in force, the disposer restores the seed. */
function fakeRegistry(seed = {}) {
  const state = { base: { ...seed }, inForce: { ...seed }, registered: [], disposed: [], listeners: new Set() };
  const notify = () => { for (const listener of [...state.listeners]) listener(); };
  return {
    state,
    get: (kind) => state.inForce[kind],
    subscribe(listener) { state.listeners.add(listener); return () => state.listeners.delete(listener); },
    register(def) {
      state.registered.push(def);
      state.inForce[def.kind] = def;
      notify();
      return () => {
        state.disposed.push(def);
        if (state.inForce[def.kind] === def) {
          if (state.base[def.kind] === undefined) delete state.inForce[def.kind];
          else state.inForce[def.kind] = state.base[def.kind];
        }
        notify();
      };
    },
    replace(kind, def) { state.base[kind] = def; state.inForce[kind] = def; notify(); },
  };
}

/** A `files` page definition shaped like DSH's builtin or better-sidebar's takeover. */
function filesPageDefinition({ id, label, description, order = 10 }) {
  return {
    id,
    kind: 'files',
    priority: 'extension',
    title: () => label,
    guide: [{ id: 'files', order, title: () => label, description: () => description, icon: () => null }],
  };
}

function applyWith(options = {}) {
  const registry = options.registry;
  if (options.conflict) {
    const original = registry.register;
    registry.register = (def) => {
      if (def.kind === 'files') throw new Error('sidebarRight: tab kind "files" is already registered (extension)');
      return original.call(registry, def);
    };
  }
  const mounted = observable('s1');
  const sessions = { list: { getSnapshot: () => ({ byId: {
    s1: { cwd: '/Users/me/.dsh/remote/host-1/L3Nydi9hcHA' },
    s2: { cwd: '/Users/me/project' },
  } }) } };
  class FakeSidebarRight {
    constructor() { this.mounted = mounted; }
    openResource() {}
    openResourceIn() {}
  }
  const made = makeCtx(undefined, { sidebarRight: new FakeSidebarRight(), sessions, sidebarRightTabs: registry });
  loaded.factory(requireStub).apply(made.ctx);
  return { ...made, registry, mounted };
}

test('the files takeover reuses the replaced page title and guide verbatim', () => {
  const base = filesPageDefinition({ id: '@deepseek-ai/dsh-client-ui-sidebar-files', label: '工作区文件', description: '浏览会话工作区的文件' });
  const registry = fakeRegistry({ files: base });
  const harness = applyWith({ registry });

  const takeover = registry.state.registered.find((def) => def.id === FILES_TAKEOVER_ID);
  assert.ok(takeover, 'the files takeover is registered for a remote session');
  assert.equal(takeover.kind, 'files');
  assert.equal(takeover.priority, 'extension');
  assert.equal(takeover.keepMounted, true);
  // The menu row is the replaced page's own functions: identical in every locale.
  assert.equal(takeover.title, base.title);
  assert.equal(takeover.guide.length, 1);
  assert.equal(takeover.guide[0].order, 10);
  assert.equal(takeover.guide[0].title, base.guide[0].title);
  assert.equal(takeover.guide[0].description, base.guide[0].description);
  assert.equal(takeover.guide[0].icon, base.guide[0].icon);
  assert.equal(registry.state.inForce.files.id, FILES_TAKEOVER_ID);
  // No standalone row while the takeover works.
  assert.equal(registry.state.registered.some((def) => def.id === FALLBACK_ID), false);
  // Both bodies are registered (takeover id and standalone id).
  const bodyKeys = harness.slotRegistrations.filter((r) => r.name === 'sidebar.right.pane.tab').map((r) => r.key).sort();
  assert.deepEqual(bodyKeys, [FALLBACK_ID, FILES_TAKEOVER_ID, '@xiaobaozi01/dsh-remote-workspace/local-directory'].sort());
  // Local session releases it; switching back re-takes it.
  harness.mounted.set('s2');
  assert.equal(registry.state.inForce.files.id, base.id);
  harness.mounted.set('s1');
  assert.equal(registry.state.inForce.files.id, FILES_TAKEOVER_ID);
});

test('the local directory page is registered as its own sidebar tab', () => {
  const registry = fakeRegistry({});
  const harness = applyWith({ registry });
  const page = registry.state.registered.find((definition) => definition.kind === 'dsh-remote-workspace-local-directory');
  assert.ok(page, 'the local directory kind is registered');
  assert.equal(page.id, '@xiaobaozi01/dsh-remote-workspace/local-directory');
  assert.equal(page.keepMounted, true);
  assert.ok(harness.slotRegistrations.some((registration) =>
    registration.name === 'sidebar.right.pane.tab' && registration.key === page.id));
});

test('a files-kind conflict hides the owning row and substitutes our page with the same row', () => {
  const competitor = filesPageDefinition({ id: 'dsh-better-sidebar:files', label: '文件', description: '它原本的描述' });
  const originalGuide = competitor.guide;
  const registry = fakeRegistry({ files: competitor });
  const harness = applyWith({ registry, conflict: true });

  // The owner's row is hidden; our page carries the identical row functions.
  assert.deepEqual(competitor.guide, []);
  const fallback = registry.state.registered.find((def) => def.id === FALLBACK_ID);
  assert.ok(fallback, 'the standalone page stands in for the hidden row');
  assert.equal(fallback.kind, FALLBACK_KIND);
  assert.equal(fallback.title, competitor.title);
  assert.equal(fallback.guide.length, 1);
  assert.equal(fallback.guide[0].title, originalGuide[0].title);
  assert.equal(fallback.guide[0].description, originalGuide[0].description);
  assert.equal(fallback.guide[0].icon, originalGuide[0].icon);
  assert.equal(fallback.guide[0].order, 10);
  assert.equal(registry.state.inForce[FALLBACK_KIND].id, FALLBACK_ID);

  // Leaving the remote session restores the owner's row and drops ours.
  harness.mounted.set('s2');
  assert.equal(competitor.guide, originalGuide);
  assert.equal(registry.state.inForce[FALLBACK_KIND], undefined);
  // Switching back hides and substitutes again.
  harness.mounted.set('s1');
  assert.deepEqual(competitor.guide, []);
  assert.equal(registry.state.inForce[FALLBACK_KIND].id, FALLBACK_ID);
});

test('a frozen owner guide degrades to an entry-less page without adding a row', () => {
  const competitor = filesPageDefinition({ id: 'dsh-better-sidebar:files', label: '文件', description: 'x' });
  const guide = competitor.guide;
  Object.defineProperty(competitor, 'guide', {
    get: () => guide,
    set: () => { throw new Error('sidebarRight: definition is frozen'); },
    enumerable: true,
    configurable: true,
  });
  const registry = fakeRegistry({ files: competitor });
  applyWith({ registry, conflict: true });

  assert.equal(competitor.guide, guide, 'the owner row is left untouched');
  const fallback = registry.state.registered.find((def) => def.id === FALLBACK_ID);
  assert.ok(fallback, 'the opens still have a page to land on');
  assert.equal(fallback.guide, undefined, 'no new menu row is added');
});

test('a re-registered files page has its row hidden again', () => {
  const first = filesPageDefinition({ id: 'dsh-better-sidebar:files', label: '文件', description: 'one' });
  const registry = fakeRegistry({ files: first });
  applyWith({ registry, conflict: true });
  assert.deepEqual(first.guide, []);

  const second = filesPageDefinition({ id: 'dsh-better-sidebar:files', label: '文件', description: 'two' });
  const secondGuide = second.guide;
  registry.replace('files', second);
  assert.deepEqual(second.guide, []);
  assert.equal(first.guide.length, 1, "the previous owner's row is restored first");
  const latest = registry.state.registered.filter((def) => def.id === FALLBACK_ID).at(-1);
  assert.equal(latest.guide[0].title, secondGuide[0].title);
  assert.equal(latest.guide[0].description, secondGuide[0].description);
});

const FILES_TAKEOVER_ID = '@xiaobaozi01/dsh-remote-workspace/workspace-files';
const FALLBACK_ID = '@xiaobaozi01/dsh-remote-workspace/files';
const FALLBACK_KIND = 'dsh-remote-workspace-files';
const BUILTIN_FILES_ID = '@deepseek-ai/dsh-client-ui-sidebar-files';
const REMOTE_PLACEHOLDER = '/Users/me/.dsh/remote/host-1/L3Nydi9hcHA'; // decodes to /srv/app

/** A client context whose right Sidebar is a fake with the panel's native APIs. */
function routingHarness(options = {}) {
  const calls = { opened: [], panels: [], closed: [] };
  const localTypes = options.localTypes || {};
  const ssh = options.ssh || {
    inspectLocalPath: (path) => Promise.resolve({ ok: true, value: { type: localTypes[path] || 'file' } }),
    listLocalDirectory: (path) => Promise.resolve({ ok: true, value: { path, entries: [], truncated: false } }),
  };
  class FakeSidebarRight {
    constructor() {
      // The concrete controller has openTabIn; older faces do not. Own property
      // so a harness can model either shape.
      if (options.targeted !== false) {
        this.openTabIn = (sessionId, kind, opts) => {
          if (options.openTabInThrows) throw new Error('targeted open failed');
          calls.panels.push({ method: 'openTabIn', sessionId, kind, options: opts });
        };
      }
    }
    openResource(address, opts) { calls.opened.push({ method: 'openResource', address, options: opts }); }
    openResourceIn(sessionId, address, opts) { calls.opened.push({ method: 'openResourceIn', sessionId, address, options: opts }); }
    openTab(kind, opts) {
      if (options.openTabThrows) throw new Error('no tab type is registered as "' + kind + '"');
      calls.panels.push({ method: 'openTab', kind, options: opts });
    }
    close(tabId) { calls.closed.push(tabId); }
  }
  const sidebarRight = new FakeSidebarRight();
  sidebarRight.openTabs = { getSnapshot: () => options.staleTabs || [] };
  let mountedId = options.mounted === undefined ? 's1' : options.mounted;
  sidebarRight.mounted = { getSnapshot: () => mountedId, set(next) { mountedId = next; } };
  const sessions = options.sessions || { list: { getSnapshot: () => ({ byId: {
    s1: { cwd: options.remoteCwd || REMOTE_PLACEHOLDER },
    s2: { cwd: '/Users/me/project' },
  } }) } };
  const inForce = options.inForce || 'takeover';
  let localDirectoryDefinition = null;
  const tabs = {
    register(definition) {
      if (definition.kind === 'dsh-remote-workspace-local-directory') localDirectoryDefinition = definition;
      return () => { if (localDirectoryDefinition === definition) localDirectoryDefinition = null; };
    },
    get(kind) {
      if (kind === 'text') return { kind: 'text', canOpen: () => true };
      if (kind === 'files') {
        if (inForce === 'takeover') return { id: FILES_TAKEOVER_ID, kind: 'files' };
        return { id: BUILTIN_FILES_ID, kind: 'files' };
      }
      if (kind === FALLBACK_KIND) return inForce === 'fallback' ? { id: FALLBACK_ID, kind: FALLBACK_KIND } : undefined;
      if (kind === 'dsh-remote-workspace-local-directory') return localDirectoryDefinition;
      return undefined;
    },
  };
  const uiWorkspace = options.uiWorkspace || {
    openSession(sessionId) { sidebarRight.mounted.set(sessionId); },
  };
  const { ctx, menuRegistrations } = makeCtx(ssh, {
    sidebarRight, sessions, sidebarRightTabs: tabs, uiWorkspace,
    ...(options.betterSidebar === undefined ? {} : { betterSidebar: options.betterSidebar }),
  });
  loaded.factory(requireStub).apply(ctx);
  return { calls, ctx, right: ctx.get('sidebarRight'), menus: menuRegistrations };
}

test('a remote text file link opens the native remote-files panel with a navigation seed', () => {
  const address = 'dsh-resource://file/session/s1//srv/app/notes.txt';
  const staleTabs = [
    { sessionId: 's1', tabId: 'tab-editor', kind: 'editor', contentId: address },
    { sessionId: 's1', tabId: 'tab-text', kind: 'text', contentId: address },
    { sessionId: 's1', tabId: 'tab-other', kind: 'text', contentId: 'dsh-resource://file/session/s1/other.txt' },
  ];
  const { calls, right } = routingHarness({ staleTabs, targeted: false });
  right.openResource(address, { params: { line: 3 } });

  assert.equal(calls.opened.length, 0, 'the panel open must not go through openResource');
  assert.equal(calls.panels.length, 1);
  assert.equal(calls.panels[0].method, 'openTab');
  assert.equal(calls.panels[0].kind, 'files');
  assert.equal(calls.panels[0].options.params.__rwOpen.path, '/srv/app/notes.txt');
  assert.equal(calls.panels[0].options.params.__rwOpen.line, 3);
  assert.equal(typeof calls.panels[0].options.params.__rwOpen.nonce, 'string');
  // The stale local rendering of the same file is cleaned up; other tabs stay.
  assert.deepEqual(calls.closed.sort(), ['tab-editor', 'tab-text']);
});

test('relative addresses resolve inside the remote root and targeted opens use openTabIn', () => {
  const { calls, right } = routingHarness();
  right.openResource('dsh-resource://file/session/s1/notes.txt');
  assert.equal(calls.panels[0].options.params.__rwOpen.path, '/srv/app/notes.txt');

  right.openResourceIn('s1', 'dsh-resource://file/session/s1//srv/app/docs/readme.md', { revealIfOpened: false });
  const targeted = calls.panels.at(-1);
  assert.equal(targeted.method, 'openTabIn');
  assert.equal(targeted.sessionId, 's1');
  assert.equal(targeted.kind, 'files');
  assert.equal(targeted.options.params.__rwOpen.path, '/srv/app/docs/readme.md');

  // When the kind takeover is impossible, the standalone page carries the open.
  const fallback = routingHarness({ inForce: 'fallback' });
  fallback.right.openResource('dsh-resource://file/session/s1//srv/app/notes.txt');
  assert.equal(fallback.calls.panels[0].kind, FALLBACK_KIND);
  // With neither page in force the native preview stays.
  const none = routingHarness({ inForce: 'none' });
  none.right.openResource('dsh-resource://file/session/s1//srv/app/notes.txt');
  assert.equal(none.calls.panels.length, 0);
  assert.equal(none.calls.opened.at(-1).options.kind, 'text');
});

test('every remote file link opens the panel; non-panel cases stay untouched', async () => {
  const addressOf = (path) => 'dsh-resource://file/session/s1/' + path;
  const { calls, right } = routingHarness();
  // Spreadsheets, Office and delimited text now land in our panel too.
  for (const path of ['/srv/app/data.xlsx', '/srv/app/book.docx', '/srv/app/sheet.csv', '/srv/app/deck.pptx', '/srv/app/report.pdf', '/srv/app/pic.png', '/srv/app/notes.txt', '/srv/app/Makefile', '/srv/app/readme.md']) {
    const before = calls.panels.length;
    right.openResource(addressOf(path));
    assert.equal(calls.panels.length, before + 1, path + ' must open the remote panel');
    assert.equal(calls.panels.at(-1).options.params.__rwOpen.path, path);
  }
  assert.equal(calls.opened.length, 0, 'no link should go through the resource opener');
  // A local absolute file is re-addressed through a local Session so DSH's
  // preview (or better-sidebar's editor) reads this machine, never the panel.
  right.openResource(addressOf('/tmp/scratch.txt'));
  await settleLocalOpen();
  assert.equal(calls.opened.at(-1).address, 'dsh-resource://file/session/s2//tmp/scratch.txt');
  assert.equal(calls.opened.at(-1).options, undefined);
  // A page type that cannot accept the open leaves the registry's routing alone.
  const failing = routingHarness({ openTabThrows: true, targeted: false });
  failing.right.openResource(addressOf('/srv/app/notes.txt'));
  assert.equal(failing.calls.panels.length, 0);
  // A local Session and an explicit kind are never redirected.
  const local = routingHarness();
  local.right.openResource('dsh-resource://file/session/s2/notes.txt');
  await settleLocalOpen();
  assert.equal(local.calls.opened.at(-1).options, undefined);
  local.right.openResource('dsh-resource://file/session/s2/notes.txt', { kind: 'editor' });
  assert.deepEqual(local.calls.opened.at(-1).options, { kind: 'editor' });
  // The page is per Session: another Session on screen is not the panel's.
  const cross = routingHarness({ mounted: 's2' });
  cross.right.openResource(addressOf('/srv/app/notes.txt'));
  assert.equal(cross.calls.panels.length, 0);
});

test('remote file-address helpers fold, contain and classify paths', () => {
  const internals = loaded.factory(requireStub).__internals;
  const cwd = REMOTE_PLACEHOLDER;
  assert.equal(internals.sshFileAddressPath('dsh-resource://file/session/s1//srv/app/a%20b.md'), '/srv/app/a b.md');
  assert.equal(internals.sshFileAddressPath('sidebar://guide'), null);
  assert.equal(internals.sshRemoteAddressTarget(cwd, 'notes.txt'), '/srv/app/notes.txt');
  assert.equal(internals.sshRemoteAddressTarget(cwd, '/srv/app/docs/a.md'), '/srv/app/docs/a.md');
  assert.equal(internals.sshRemoteAddressTarget(cwd, cwd + '/docs/a.md'), '/srv/app/docs/a.md');
  assert.equal(internals.sshRemoteAddressTarget(cwd, '/srv/app'), '/srv/app');
  assert.equal(internals.sshRemoteAddressTarget(cwd, '/srv/app/../etc/passwd'), null);
  assert.equal(internals.sshRemoteAddressTarget(cwd, '/tmp/x'), null);
  assert.equal(internals.sshRemoteAddressTarget(cwd, '../../x'), null);
  assert.equal(internals.sshRemoteAddressTarget('/Users/me/project', 'a.txt'), null);
  assert.equal(internals.remoteRelForSeed('/srv/app', '/srv/app/docs/a.md'), 'docs/a.md');
  assert.equal(internals.remoteRelForSeed('/srv/app', '/srv/app'), '');
  assert.equal(internals.remoteRelForSeed('/srv/app', '/tmp/x'), null);
  assert.equal(internals.remoteRelForSeed('/', '/Users/me/a.md'), 'Users/me/a.md');
  assert.equal(internals.remoteRelForSeed('/', '/'), '');
  assert.equal(internals.remoteRelForSeed('/srv/app', './docs/a.md'), 'docs/a.md');
  const seeded = internals.rwSeedFromTab({ meta: { __rwOpen: { path: '/srv/app/a.md', line: 4, nonce: 'n1' } } });
  assert.equal(seeded.path, '/srv/app/a.md');
  assert.equal(seeded.line, 4);
  assert.match(seeded.key, /n1/);
  assert.equal(internals.rwSeedFromTab({ path: '/srv/app/a.md', line: 2 }).key, 'p:/srv/app/a.md|2');
  assert.equal(internals.rwSeedFromTab(null), null);
});

test('file-link classification and local-reader selection follow the link target', () => {
  const internals = loaded.factory(requireStub).__internals;
  assert.deepEqual(internals.sshFileLinkTarget(REMOTE_PLACEHOLDER, '/srv/app/a.md'), { origin: 'remote', path: '/srv/app/a.md' });
  assert.deepEqual(internals.sshFileLinkTarget(REMOTE_PLACEHOLDER, REMOTE_PLACEHOLDER + '/a.md'), { origin: 'remote', path: '/srv/app/a.md' });
  assert.deepEqual(internals.sshFileLinkTarget(REMOTE_PLACEHOLDER, 'docs/a.md'), { origin: 'remote', path: '/srv/app/docs/a.md' });
  assert.deepEqual(internals.sshFileLinkTarget(REMOTE_PLACEHOLDER, '/Users/me/project/a.md'), { origin: 'local', path: '/Users/me/project/a.md' });
  assert.deepEqual(internals.sshFileLinkTarget(REMOTE_PLACEHOLDER, 'C:\\Users\\me\\a.txt'), { origin: 'local', path: 'C:/Users/me/a.txt' });
  assert.deepEqual(internals.sshFileLinkTarget(REMOTE_PLACEHOLDER, '\\\\server\\share\\a.txt'), { origin: 'local', path: '//server/share/a.txt' });
  assert.deepEqual(internals.sshFileLinkTarget('/Users/me/project', 'a.md'), { origin: 'local', path: 'a.md' });
  assert.deepEqual(internals.sshFileLinkTarget('/Users/me/.dsh/remote/host-1/Lw', '/Users/me/a.md'), { origin: 'remote', path: '/Users/me/a.md' });
  assert.deepEqual(internals.sshFileLinkTarget('/Users/me/.dsh/remote/host-1/Lw', '//server/share/a.txt'), { origin: 'local', path: '//server/share/a.txt' });
  const windowsPlaceholder = 'C:\\Users\\me\\.dsh\\remote\\host-1\\L3Nydi9hcHA';
  assert.deepEqual(internals.sshFileLinkTarget(windowsPlaceholder, 'C:/Users/me/.dsh/remote/host-1/L3Nydi9hcHA/a.md'), { origin: 'remote', path: '/srv/app/a.md' });
  assert.equal(internals.sshFileLinkTarget(REMOTE_PLACEHOLDER, '../../etc/passwd'), null);

  assert.deepEqual(internals.sshFileAddressInfo('dsh-resource://file/session/s1//srv/app/a%20b.md?x=1'), {
    scope: 'session', sessionId: 's1', path: '/srv/app/a b.md',
  });
  assert.deepEqual(internals.sshFileAddressInfo('dsh-resource://file/absolute/Users/me/a%23b.md'), {
    scope: 'absolute', path: '/Users/me/a#b.md',
  });
  const localAddress = internals.sshSessionFileAddressFor('local session', '/Users/me/My Project/a#b.md');
  assert.deepEqual(internals.sshFileAddressInfo(localAddress), {
    scope: 'session', sessionId: 'local session', path: '/Users/me/My Project/a#b.md',
  });

  const sessions = { list: { getSnapshot: () => ({ byId: {
    s1: { cwd: REMOTE_PLACEHOLDER, updatedAt: 500 },
    s2: { cwd: '/Users/me/project', updatedAt: 50 },
    s3: { cwd: '/Users/me/project/sub', updatedAt: 10 },
    s4: { cwd: '/opt/other', updatedAt: 99 },
  } }) } };
  assert.equal(internals.sshLocalFileSessionId(sessions, '/Users/me/project/sub/a.md'), 's3');
  assert.equal(internals.sshLocalFileSessionId(sessions, '/tmp/a.md'), 's4');
  assert.equal(internals.sshOwningLocalSessionId(sessions, '/Users/me/project/sub/a.md'), 's3');
  assert.equal(internals.sshOwningLocalSessionId(sessions, '/tmp/a.md'), '');

  assert.equal(internals.sshLocalJoinPath('/Users/me/project', 'src'), '/Users/me/project/src');
  assert.equal(internals.sshLocalJoinPath('/', 'Users'), '/Users');
  assert.equal(internals.sshLocalJoinPath('C:/', 'Users'), 'C:/Users');
  assert.equal(internals.sshLocalJoinPath('//server/share', 'docs'), '//server/share/docs');
  assert.equal(internals.sshLocalParentPath('/Users/me/project'), '/Users/me');
  assert.equal(internals.sshLocalParentPath('/'), null);
  assert.equal(internals.sshLocalParentPath('C:/Users'), 'C:/');
  assert.equal(internals.sshLocalParentPath('C:/'), null);
  assert.equal(internals.sshLocalParentPath('//server/share/docs'), '//server/share');
  assert.equal(internals.sshLocalParentPath('//server/share'), null);
  assert.deepEqual(internals.rwLocalDirSeedFromTab({ navigation: { params: {
    __rwLocalDir: { path: '/Users/me/project', nonce: 'n1' },
  } } }), { path: '/Users/me/project', nonce: 'n1' });
});

test('local links re-address through a local Session and keep their tab Session', async () => {
  const { calls, right } = routingHarness();
  const address = 'dsh-resource://file/session/s1//Users/me/project/docs/a.md';
  right.openResource(address, { params: { line: 4 } });
  await settleLocalOpen();
  assert.equal(calls.panels.length, 0);
  assert.equal(calls.opened.at(-1).method, 'openResource');
  assert.equal(calls.opened.at(-1).address, 'dsh-resource://file/session/s2//Users/me/project/docs/a.md');
  assert.deepEqual(calls.opened.at(-1).options, { params: { line: 4 } });

  right.openResourceIn('s1', address, { params: { line: 7 } });
  await settleLocalOpen();
  assert.equal(calls.panels.length, 0);
  assert.equal(calls.opened.at(-1).method, 'openResourceIn');
  assert.equal(calls.opened.at(-1).sessionId, 's1');
  assert.equal(calls.opened.at(-1).address, 'dsh-resource://file/session/s2//Users/me/project/docs/a.md');
  assert.deepEqual(calls.opened.at(-1).options, { params: { line: 7 } });

  // A sessionless absolute address and a Windows local spelling also become
  // local-Session addresses; neither is sent to the remote panel.
  right.openResource('dsh-resource://file/absolute/Users/me/project/a%20b.md');
  await settleLocalOpen();
  assert.equal(calls.opened.at(-1).address, 'dsh-resource://file/session/s2//Users/me/project/a%20b.md');
  right.openResource('dsh-resource://file/session/s1/C:/Users/me/a.txt');
  await settleLocalOpen();
  assert.equal(calls.opened.at(-1).address, 'dsh-resource://file/session/s2/C:/Users/me/a.txt');
  assert.equal(calls.panels.length, 0);
});

test('a local link never falls back to SFTP when no local Session exists', async () => {
  const sessions = { list: { getSnapshot: () => ({ byId: { s1: { cwd: REMOTE_PLACEHOLDER } } }) } };
  const { calls, right } = routingHarness({ sessions });
  const address = 'dsh-resource://file/session/s1//Users/me/project/a.md';
  right.openResource(address, { params: { line: 2 } });
  await settleLocalOpen();
  assert.equal(calls.panels.length, 0);
  assert.equal(calls.opened.at(-1).address, address);
  assert.deepEqual(calls.opened.at(-1).options, { params: { line: 2 } });

  // Caller-chosen kinds remain untouched even when a local Session exists.
  const normal = routingHarness();
  const remoteKind = 'dsh-resource://file/session/s1//Users/me/project/a.md';
  normal.right.openResource(remoteKind, { kind: 'editor' });
  assert.equal(normal.calls.opened.at(-1).address, remoteKind);
  assert.deepEqual(normal.calls.opened.at(-1).options, { kind: 'editor' });
});

test('a local directory link switches to the owning local Session and opens its file browser', async () => {
  const directory = '/Users/me/project/src';
  const { calls, right } = routingHarness({ inForce: 'none', localTypes: { [directory]: 'directory' } });
  const address = 'dsh-resource://file/session/s1/' + directory;
  right.openResource(address);
  await settleLocalOpen();
  assert.equal(calls.opened.length, 0, 'a directory never goes through the document opener');
  assert.equal(calls.panels.length, 1);
  assert.equal(calls.panels[0].method, 'openTabIn');
  assert.equal(calls.panels[0].sessionId, 's2');
  assert.equal(calls.panels[0].kind, 'files');
  assert.deepEqual(calls.panels[0].options.params, { path: directory });
  assert.equal(right.mounted.getSnapshot(), 's2');
});

test('Better-sidebar’s editor receives a local directory in its owning local Session', async () => {
  const directory = '/Users/me/project/src';
  const betterSidebar = {
    getTab: (id) => (id === 'editor' ? { id: 'editor' } : undefined),
    isTabEnabled: () => true,
  };
  const { calls, right } = routingHarness({
    inForce: 'none', localTypes: { [directory]: 'directory' }, betterSidebar,
  });
  right.openResource('dsh-resource://file/session/s1/' + directory);
  await settleLocalOpen();
  assert.equal(right.mounted.getSnapshot(), 's2');
  assert.equal(calls.panels.length, 0, 'do not open the native files page behind Better-sidebar');
  const opened = calls.opened.at(-1);
  assert.equal(opened.method, 'openResourceIn');
  assert.equal(opened.sessionId, 's2');
  assert.equal(opened.address, 'dsh-resource://file/session/s2//Users/me/project/src');
});

test('a local directory outside every local workspace keeps the read-only fallback page', async () => {
  const directory = '/tmp/outside-workspace';
  const { calls, right } = routingHarness({ localTypes: { [directory]: 'directory' } });
  right.openResource('dsh-resource://file/session/s1/' + directory);
  await settleLocalOpen();
  assert.equal(calls.opened.length, 0);
  assert.equal(calls.panels.length, 1);
  assert.equal(calls.panels[0].sessionId, 's1');
  assert.equal(calls.panels[0].kind, 'dsh-remote-workspace-local-directory');
  assert.equal(calls.panels[0].options.params.__rwLocalDir.path, directory);
});

test('directory probing only applies to local targets in a remote conversation', async () => {
  const probes = [];
  const ssh = {
    inspectLocalPath(path) { probes.push(path); return Promise.resolve({ ok: true, value: { type: 'file' } }); },
  };
  const localSeat = routingHarness({ mounted: 's2', ssh });
  localSeat.right.openResource('dsh-resource://file/session/s2//Users/me/project/a.md');
  assert.equal(probes.length, 0, 'a local session keeps its native directory behavior');
  assert.equal(localSeat.calls.opened.length, 1);
  await settleLocalOpen();
  assert.equal(probes.length, 0);

  const remote = routingHarness({ ssh });
  remote.right.openResource('dsh-resource://file/session/s1//srv/app/notes.md');
  await settleLocalOpen();
  assert.equal(probes.length, 0, 'a remote target never asks the local machine');
  assert.equal(remote.calls.panels.length, 1);
});

test('a link whose path is also a remote-root path can be opened locally from its menu', async () => {
  const rootRemote = '/Users/me/.dsh/remote/host-1/Lw'; // decodes to /
  const { calls, right, menus } = routingHarness({ remoteCwd: rootRemote });
  const address = 'dsh-resource://file/session/s1//Users/me/project/notes.md';
  right.openResource(address);
  assert.equal(calls.panels.at(-1).options.params.__rwOpen.path, '/Users/me/project/notes.md');

  const menu = menus.find((entry) => entry.id === 'dsh-remote-workspace.open-local-file');
  assert.ok(menu, 'the file menu adds an explicit local choice');
  assert.equal(menu.target, 'file');
  const [item] = menu.resolve({ sessionId: 's1', path: '/Users/me/project/notes.md', line: 7 });
  assert.equal(item.id, 'open-local');
  assert.equal(item.label, 'remoteFiles.openLocal');
  assert.equal(item.disabled, false);
  item.run();
  await settleLocalOpen();
  const opened = calls.opened.at(-1);
  assert.equal(opened.method, 'openResourceIn');
  assert.equal(opened.sessionId, 's1');
  assert.equal(opened.address, 'dsh-resource://file/session/s2//Users/me/project/notes.md');
  assert.deepEqual(opened.options, { params: { line: 7 } });
  assert.equal(calls.panels.length, 1, 'the menu action adds no second remote-panel open');
});

test('the local-open menu uses the native file browser for a local directory', async () => {
  const directory = '/Users/me/project/src';
  const { calls, menus, right } = routingHarness({ inForce: 'none', localTypes: { [directory]: 'directory' } });
  const menu = menus.find((entry) => entry.id === 'dsh-remote-workspace.open-local-file');
  const [item] = menu.resolve({ sessionId: 's1', path: directory });
  assert.equal(item.disabled, false);
  item.run();
  await settleLocalOpen();
  assert.equal(calls.opened.length, 0);
  assert.equal(calls.panels.length, 1);
  assert.equal(calls.panels[0].kind, 'files');
  assert.equal(calls.panels[0].sessionId, 's2');
  assert.deepEqual(calls.panels[0].options.params, { path: directory });
  assert.equal(right.mounted.getSnapshot(), 's2');
});

test('the routing guard is inert without the native preview and survives re-apply', () => {
  const placeholder = '/Users/me/.dsh/remote/host-1/L3Nydi9hcHA';
  const remoteAddress = 'dsh-resource://file/session/s1//srv/app/notes.txt';
  const calls = [];
  class FakeSidebarRight {
    openResource(address, options) { calls.push({ method: 'openResource', address, options }); }
    openResourceIn(sessionId, address, options) { calls.push({ method: 'openResourceIn', sessionId, address, options }); }
  }
  const make = (tabs, applyTwice) => {
    calls.length = 0;
    const sidebarRight = new FakeSidebarRight();
    const sessions = { list: { getSnapshot: () => ({ byId: { s1: { cwd: placeholder } } }) } };
    const { ctx } = makeCtx(undefined, { sidebarRight, sessions, sidebarRightTabs: tabs });
    loaded.factory(requireStub).apply(ctx);
    if (applyTwice) loaded.factory(requireStub).apply(ctx);
    return ctx.get('sidebarRight');
  };
  // No native preview type: leave the registry's routing alone.
  const withoutText = make({ get: () => undefined }, false);
  withoutText.openResource(remoteAddress);
  assert.equal(calls.at(-1).options, undefined);
  // Re-applying over the same controller keeps exactly one wrapper installed.
  const right = make({ get: () => ({ kind: 'text', canOpen: () => true }) }, true);
  right.openResource(remoteAddress);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.kind, 'text');
});

test('the client bundle has no hard better-sidebar dependency', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  // The editor bridge is OPTIONAL: no package require and no direct service
  // property read. It may only be reached through ctx.inject/ctx.get, so a
  // profile without better-sidebar loads the client unchanged.
  assert.equal(/require\(\s*['"]dsh-better-sidebar['"]\s*\)/.test(source), false,
    'client.js must not require the better-sidebar package');
  assert.equal(/\bctx\.betterSidebar\b/.test(source), false,
    'client.js must reach the optional service through ctx.inject/ctx.get only');
});

test('Office and delimited files preview inside the panel', () => {
  const internals = loaded.factory(requireStub).__internals;

  // Office documents convert to PDF inside the panel; CSV/TSV render as a table.
  for (const path of ['/srv/app/data.xlsx', '/srv/app/book.docx', '/srv/app/deck.pptx', '/srv/app/legacy.xls', '/srv/app/old.ppt']) {
    assert.equal(internals.rwOfficePreviewExtension(path), true, path);
  }
  for (const path of ['/srv/app/notes.md', '/srv/app/main.ts', '/srv/app/pic.png', '/srv/app/report.pdf', '/srv/app/sheet.csv', '/srv/app/archive.zip', '/srv/app/Makefile']) {
    assert.equal(internals.rwOfficePreviewExtension(path), false, path);
  }
  assert.equal(internals.rwTableDelimiter('sheet.csv'), ',');
  assert.equal(internals.rwTableDelimiter('a.TSV'), '\t');
  for (const name of ['notes.md', 'main.ts', 'pic.png', 'report.pdf', 'book.docx']) {
    assert.equal(internals.rwTableDelimiter(name), null, name);
  }
});

test('preview plans classify every file family', () => {
  const plan = loaded.factory(requireStub).__internals.rwPreviewPlan;
  assert.deepEqual(plan('a.png'), { kind: 'image', load: 'media', skeleton: 'image' });
  assert.deepEqual(plan('a.avif'), { kind: 'image', load: 'media', skeleton: 'image' });
  assert.deepEqual(plan('a.pdf'), { kind: 'pdf', load: 'media', skeleton: 'pdf' });
  assert.deepEqual(plan('sheet.csv'), { kind: 'table', load: 'text', skeleton: 'sheet' });
  assert.deepEqual(plan('book.xlsx'), { kind: 'office', load: 'office', skeleton: 'sheet' });
  assert.deepEqual(plan('report.docx'), { kind: 'office', load: 'office', skeleton: 'document' });
  assert.deepEqual(plan('deck.pptx'), { kind: 'office', load: 'office', skeleton: 'slides' });
  assert.deepEqual(plan('notes.md'), { kind: 'markdown', load: 'text', skeleton: 'text' });
  assert.deepEqual(plan('notes.rtf'), { kind: 'text', load: 'text', skeleton: 'text' });
  assert.deepEqual(plan('flat.fods'), { kind: 'text', load: 'text', skeleton: 'text' });
  assert.deepEqual(plan('Makefile'), { kind: 'text', load: 'text', skeleton: 'text' });
  for (const name of ['x.zip', 'x.tar.gz', '中华孝道.mp3', 'clip.mov', 'tool.exe', 'pic.tiff', 'pic.heic', 'doc.odt', 'sheet.ods', 'deck.odp', 'doc.pages', 'deck.key']) {
    assert.deepEqual(plan(name), { kind: 'unsupported', load: 'none', skeleton: null }, name);
  }
  // Explicit media wins over the extension.
  assert.deepEqual(plan('weird.pdf', 'image'), { kind: 'image', load: 'media', skeleton: 'image' });
  assert.deepEqual(plan('a.mp3', 'pdf'), { kind: 'pdf', load: 'media', skeleton: 'pdf' });
});

test('only loading kinds keep a skeleton variant', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  for (const cls of ['rw-skel-video', 'rw-skel-sheet-grid', 'rw-skel-doc-page']) {
    assert.match(source, new RegExp('\\.' + cls + '\\{'), cls);
  }
  for (const cls of ['rw-skel-audio', 'rw-skel-wave', 'rw-skel-archive-wrap', 'rw-skel-binary-wrap', 'rw-skel-file-glyph']) {
    assert.equal(new RegExp('\\.' + cls + '\\{').test(source), false, cls);
  }
  assert.match(source, /\.rw-skel-sheet-wrap\{[^}]*min-height/);
  assert.match(source, /\.rw-skel-doc-page\{[^}]*min-height/);
});

test('unsupported types are classified before any read', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(source, /var plan = rwPreviewPlan\(name, media\);/);
  assert.match(source, /plan\.load === 'none'[\s\S]{0,700}status: 'unsupported'/);
  assert.equal(/settlePreview/.test(source), false);
  assert.equal(/RW_PREVIEW_SKELETON_MS/.test(source), false);
  assert.match(source, /function renderUnsupportedPage\(/);
  assert.match(source, /remoteFiles\.menuDownload/);
});

test('the unsupported page keeps the lock mark', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /icon:\s*remoteEntryIcon/);
  assert.doesNotMatch(source, /props\.icon \? props\.icon : art/);
  const match = source.match(/function renderUnsupportedPage\(preview, options\) \{([\s\S]*?)\n      \}/);
  assert.ok(match);
  assert.doesNotMatch(match[1], /icon:/);
});

test('the too-large copy no longer names image/PDF/text', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  assert.match(source, /previewTooLargeDesc": "文件超过预览大小上限；可下载后用本地应用打开。"/);
  assert.doesNotMatch(source, /previewTooLargeDesc": "[^"]*图片/);
});

test('the loading skeleton appears only after a short delay', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  // Fast previews must not flash a skeleton: it is invisible for 300ms and only
  // then fades in (fill-mode both applies the from keyframe during the delay).
  assert.match(source, /@keyframes rw-skel-appear\{from\{opacity:0\}to\{opacity:1\}\}/);
  assert.match(source, /\.rw-preview-loading\{[^}]*animation:rw-skel-appear \.12s linear 300ms both/);
});

test('skeleton bars are theme-adaptive and always visible', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  // The light theme maps bg-layer-1/2/3 to the same white; bars must not use it.
  assert.match(source, /\.rw-skel\{[^}]*background-color:/);
  assert.match(source, /\.rw-skel\{[^}]*label-tertiary/);
  assert.equal(/\.rw-skel\{[^}]*bg-layer-2/.test(source), false);
  // The shimmer window must stay over the element (200% sized image, 0-100%).
  assert.match(source, /@keyframes rw-shimmer\{from\{background-position:100% 0\}to\{background-position:0% 0\}\}/);
});

test('the loading skeleton has a definite height', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
  // A flex column with no definite parent height collapses its bars; the
  // skeleton must paint even then (see the panel's loading state).
  assert.match(source, /\.rw-preview-loading\{[^}]*min-height:\s*\d+px/);
  assert.match(source, /\.rw-skel-preview\{[^}]*min-height:\s*\d+px/);
  assert.match(source, /\.rw-root>\.rw-preview-wrap\{[^}]*flex:1 1 auto/);
});

test('csv/tsv parsing is bounded and handles RFC4180 quoting', () => {
  const internals = loaded.factory(requireStub).__internals;
  const simple = internals.rwParseDelimited('name,size\nnotes.txt,12\nmain.ts,40\n', ',');
  assert.deepEqual(simple.header, ['name', 'size']);
  assert.deepEqual(simple.rows, [['notes.txt', '12'], ['main.ts', '40']]);
  assert.equal(simple.truncated, false);

  const quoted = internals.rwParseDelimited('a,b\n"x,y","he said ""hi"""\n"multi\nline",z', ',');
  assert.deepEqual(quoted.rows, [['x,y', 'he said "hi"'], ['multi\nline', 'z']]);

  const crlf = internals.rwParseDelimited('\ufeffh1\th2\r\nv1\tv2\r\n', '\t');
  assert.deepEqual(crlf.header, ['h1', 'h2']);
  assert.deepEqual(crlf.rows, [['v1', 'v2']]);

  const empty = internals.rwParseDelimited('', ',');
  assert.deepEqual(empty.header, []);
  assert.deepEqual(empty.rows, []);

  const manyRows = ['h'];
  for (let i = 0; i < 2100; i += 1) manyRows.push('r' + i);
  const bounded = internals.rwParseDelimited(manyRows.join('\n'), ',');
  assert.equal(bounded.truncated, true);
  assert.ok(bounded.rows.length <= 1999, 'bounded rows');

  const wide = ['h'];
  for (let i = 0; i < 140; i += 1) wide.push('c' + i);
  const wideParsed = internals.rwParseDelimited(wide.join(','), ',');
  assert.equal(wideParsed.header.length, 128);
  assert.equal(wideParsed.truncated, true);
});

test('Office conversion results and failures map to actionable states', () => {
  const internals = loaded.factory(requireStub).__internals;
  assert.equal(internals.rwOfficeFailureKey({ code: 'document-render/failed', details: { reason: 'unavailable' } }), 'remoteFiles.officeUnavailable');
  assert.equal(internals.rwOfficeFailureKey({ code: 'document-render/failed', details: { reason: 'timeout' } }), 'remoteFiles.officeTimeout');
  assert.equal(internals.rwOfficeFailureKey({ code: 'document-render/failed', details: { reason: 'input-too-large' } }), 'remoteFiles.officeTooLarge');
  assert.equal(internals.rwOfficeFailureKey({ code: 'document-render/failed', details: { reason: 'invalid-document' } }), 'remoteFiles.officeInvalid');
  assert.equal(internals.rwOfficeFailureKey({ code: 'document-render/failed', details: { reason: 'busy' } }), 'remoteFiles.officeBusy');
  assert.equal(internals.rwOfficeFailureKey({ code: 'document-render/failed', details: { reason: 'source-changed' } }), 'remoteFiles.officeChanged');
  assert.equal(internals.rwOfficeFailureKey({ code: 'gateway/internal', message: 'boom' }), 'remoteFiles.officeFailed');
  assert.equal(internals.rwOfficeFailureKey(null), 'remoteFiles.officeFailed');

  const pdf = new Uint8Array([37, 80, 68, 70]);
  assert.equal(internals.rwOfficeResultPdf({ ok: true, value: { data: pdf, bytes: 4 } }), pdf);
  assert.equal(internals.rwOfficeResultPdf({ ok: false, error: { code: 'x' } }), null);
  assert.equal(internals.rwOfficeResultPdf({ ok: true, value: { data: new Uint8Array(0) } }), null);
  assert.equal(internals.rwOfficeResultPdf({ ok: true, value: { data: [1, 2] } }), null);
  assert.equal(internals.rwOfficeResultPdf({ ok: true, value: { data: pdf, bytes: 65 * 1024 * 1024 } }), null);
});

test('file rows use the platform file-type artwork with a glyph fallback', () => {
  const internals = loaded.factory(requireStub).__internals;
  const fileEl = internals.remoteEntryIcon('/srv/app/src/main.ts', false);
  assert.equal(typeof fileEl.type, 'function');
  const fileInner = fileEl.type(fileEl.props);
  assert.equal(fileInner.type, 'FileTypeIcon');
  assert.equal(fileInner.props.path, '/srv/app/src/main.ts');
  assert.equal(fileInner.props.size, 14);

  const dirEl = internals.remoteEntryIcon('/srv/app/src', true);
  const dirInner = dirEl.type(dirEl.props);
  assert.equal(dirInner.type, 'FileTypeIcon');
  assert.deepEqual(dirInner.props, { kind: 'folder', size: 14 });

  // An older host without FileTypeIcon keeps the plugin's own glyphs.
  const glyphStub = new Proxy({
    FileTypeIcon: undefined,
    FolderGlyph: (props) => element('FolderGlyph', props),
    FileGlyph: (props) => element('FileGlyph', props),
  }, {
    get(target, key) {
      if (typeof key !== 'string') return undefined;
      if (Object.prototype.hasOwnProperty.call(target, key)) return target[key];
      return (props) => element(key, props);
    },
  });
  const stubRequire = (id) => {
    if (id === 'react') return reactStub;
    if (id === 'zod') return zodStub;
    if (id === '@deepseek-ai/dsh-client-ui-primitives') return glyphStub;
    throw new Error('unexpected module: ' + id);
  };
  const fallback = loaded.factory(stubRequire).__internals;
  // The local SVG glyphs take over; neither row may use FileTypeIcon.
  const fallbackFile = fallback.remoteEntryIcon('/srv/app/main.ts', false);
  assert.equal(typeof fallbackFile.type, 'function');
  assert.equal(fallbackFile.type(fallbackFile.props).type, 'svg');
  assert.equal(fallbackFile.props.size, 14);
  const fallbackDir = fallback.remoteEntryIcon('/srv/app', true);
  assert.equal(typeof fallbackDir.type, 'function');
  assert.equal(fallbackDir.type(fallbackDir.props).type, 'svg');
});

test('presence paint marks remote rows and clears them when the host state disappears', async () => {
  rows = [fakeRow('w1', { title: true }), fakeRow('w2', { title: true })];
  let states = [
    { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', hostFolder: '客户 A / 数据库', status: 'online' },
    { workspaceId: 'w2', hostId: 'h2', hostName: 'devuser', hostFolder: '运维', status: 'offline' },
  ];
  const ssh = { workspacePresence: async () => ({ ok: true, value: { states } }) };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();
  await tick();

  assert.equal(rows[0].getAttribute('data-ssh-presence'), 'online');
  assert.equal(rows[0].getAttribute('data-ssh-remote'), '');
  assert.equal(rows[0].titleNode.getAttribute('data-ssh-host'), 'build-box');
  assert.equal(rows[0].titleNode.getAttribute('data-ssh-folder'), '客户 A / 数据库');
  assert.equal(rows[0].getAttribute('title'), 'presence.online · build-box · 客户 A / 数据库');
  assert.equal(rows[1].getAttribute('data-ssh-presence'), 'offline');
  assert.equal(rows[1].titleNode.getAttribute('data-ssh-host'), 'devuser');
  assert.equal(rows[1].titleNode.getAttribute('data-ssh-folder'), '运维');

  // Moving the host back to the connection-tree root removes only the folder suffix.
  states[0] = { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', hostFolder: '', status: 'online' };
  await intervals[intervals.length - 1]();
  await tick();
  assert.equal(rows[0].titleNode.hasAttribute('data-ssh-folder'), false);
  assert.equal(rows[0].getAttribute('title'), 'presence.online · build-box');

  // The host dropped the remote workspace: the next poll paints it away.
  rows = [fakeRow('w2', { title: true })];
  rows[0].setAttribute('data-ssh-presence', 'offline');
  rows[0].setAttribute('data-ssh-remote', '');
  rows[0].titleNode.setAttribute('data-ssh-host', 'devuser');
  rows[0].titleNode.setAttribute('data-ssh-folder', '运维');
  states = [{ workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', status: 'online' }];
  await intervals[intervals.length - 1]();
  await tick();
  assert.equal(rows[0].hasAttribute('data-ssh-presence'), false);
  assert.equal(rows[0].hasAttribute('data-ssh-remote'), false);
  assert.equal(rows[0].titleNode.hasAttribute('data-ssh-host'), false);
  assert.equal(rows[0].titleNode.hasAttribute('data-ssh-folder'), false);
});

test('rows that render after the plugin loads get an immediate probe', async () => {
  rows = [];
  let calls = 0;
  const ssh = { workspacePresence: async () => { calls += 1; return { ok: true, value: { states: [] } }; } };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();
  // Nothing to paint yet: the install poll skips when the sidebar has no row.
  assert.equal(calls, 0);

  rows = [fakeRow('w1', { title: true })];
  fireMutations();
  await tick();
  assert.equal(calls, 1);
});

test('a workspace row added while the app is open probes without waiting for the next tick', async () => {
  rows = [fakeRow('w1', { title: true })];
  let states = [{ workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', status: 'online' }];
  let calls = 0;
  let identityCalls = 0;
  const ssh = {
    workspacePresence: async () => { calls += 1; return { ok: true, value: { states } }; },
    workspaceHosts: async () => { identityCalls += 1; return { ok: true, value: { states } }; },
  };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();
  await tick();
  assert.equal(calls, 1);
  assert.equal(rows[0].getAttribute('data-ssh-presence'), 'online');

  // A remote workspace created later: its row appears, and the row-set change
  // probes now instead of waiting for the 10s interval. Identity is asked for
  // too, so the icon/chip do not wait for the reachability round-trip.
  states = [
    { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', status: 'online' },
    { workspaceId: 'w2', hostId: 'h2', hostName: 'devuser', status: 'offline' },
  ];
  rows = [rows[0], fakeRow('w2', { title: true })];
  fireMutations();
  await tick();
  await tick();
  assert.equal(calls, 2);
  assert.equal(identityCalls, 2);
  assert.equal(rows[1].getAttribute('data-ssh-presence'), 'offline');
  assert.equal(rows[1].titleNode.getAttribute('data-ssh-host'), 'devuser');
});

test('repainting rows that are already known does not probe again', async () => {
  rows = [fakeRow('w1', { title: true })];
  let calls = 0;
  const ssh = { workspacePresence: async () => { calls += 1; return { ok: true, value: { states: [] } }; } };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();
  await tick();
  assert.equal(calls, 1);

  fireMutations();
  await tick();
  fireMutations();
  await tick();
  assert.equal(calls, 1);
});

test('workspaceHosts paints the remote icon and host chip before presence returns', async () => {
  rows = [fakeRow('w1', { title: true })];
  let release = null;
  const presence = new Promise((resolve) => { release = resolve; });
  const ssh = {
    workspaceHosts: async () => ({ ok: true, value: { states: [
      { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', remotePath: '/srv/app' },
    ] } }),
    workspacePresence: () => presence,
  };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();
  await tick();

  // Identity lands first: the row is already remote, the dot still waits.
  assert.equal(rows[0].hasAttribute('data-ssh-remote'), true);
  assert.equal(rows[0].titleNode.getAttribute('data-ssh-host'), 'build-box');
  assert.equal(rows[0].hasAttribute('data-ssh-presence'), false);

  release({ ok: true, value: { states: [
    { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', status: 'online' },
  ] } });
  await tick();
  assert.equal(rows[0].getAttribute('data-ssh-presence'), 'online');
});

test('same-named connections in different folders are distinguishable in the workspace list', async () => {
  rows = [fakeRow('w1', { title: true }), fakeRow('w2', { title: true })];
  let release = null;
  const presence = new Promise((resolve) => { release = resolve; });
  const ssh = {
    workspaceHosts: async () => ({ ok: true, value: { states: [
      { workspaceId: 'w1', hostId: 'h1', hostName: '腾讯云', hostFolder: '客户 A / 生产', remotePath: '/srv/app' },
      { workspaceId: 'w2', hostId: 'h2', hostName: '腾讯云', hostFolder: '客户 B / 测试', remotePath: '/srv/app' },
    ] } }),
    workspacePresence: () => presence,
  };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();
  await tick();

  assert.equal(rows[0].titleNode.getAttribute('data-ssh-host'), '腾讯云');
  assert.equal(rows[1].titleNode.getAttribute('data-ssh-host'), '腾讯云');
  assert.equal(rows[0].titleNode.getAttribute('data-ssh-folder'), '客户 A / 生产');
  assert.equal(rows[1].titleNode.getAttribute('data-ssh-folder'), '客户 B / 测试');
  assert.notEqual(rows[0].getAttribute('title'), rows[1].getAttribute('title'));
  assert.equal(rows[0].getAttribute('title'), '腾讯云 · 客户 A / 生产');
  assert.equal(rows[1].getAttribute('title'), '腾讯云 · 客户 B / 测试');

  release({ ok: true, value: { states: [
    { workspaceId: 'w1', hostId: 'h1', hostName: '腾讯云', hostFolder: '客户 A / 生产', status: 'online' },
    { workspaceId: 'w2', hostId: 'h2', hostName: '腾讯云', hostFolder: '客户 B / 测试', status: 'offline' },
  ] } });
  await tick();
  assert.equal(rows[0].titleNode.getAttribute('data-ssh-folder'), '客户 A / 生产');
  assert.equal(rows[1].titleNode.getAttribute('data-ssh-folder'), '客户 B / 测试');
});

test('a failed presence call retries without waiting for the 10s tick', async () => {
  rows = [fakeRow('w1', { title: true })];
  let calls = 0;
  const ssh = {
    workspacePresence: async () => {
      calls += 1;
      if (calls === 1) throw new Error('remote not mounted');
      return { ok: true, value: { states: [
        { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', status: 'online' },
      ] } };
    },
  };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();
  await tick();
  await tick();
  // The retry fired from the queued timeout, not from the 10s interval.
  assert.equal(calls, 2);
  assert.equal(rows[0].getAttribute('data-ssh-presence'), 'online');
});

test('a late presence answer does not overwrite a newer snapshot', async () => {
  rows = [fakeRow('w1', { title: true })];
  let releaseFirst = null;
  let calls = 0;
  const ssh = {
    workspacePresence: () => {
      calls += 1;
      if (calls === 1) return new Promise((resolve) => { releaseFirst = resolve; });
      return Promise.resolve({ ok: true, value: { states: [
        { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', status: 'online' },
        { workspaceId: 'w2', hostId: 'h2', hostName: 'devuser', status: 'offline' },
      ] } });
    },
  };
  const { ctx } = makeCtx(ssh);
  loaded.factory(requireStub).apply(ctx);
  await tick();

  // A new workspace arrives while the first poll is still in flight.
  rows = [rows[0], fakeRow('w2', { title: true })];
  fireMutations();
  await tick();
  await tick();
  assert.equal(rows[1].getAttribute('data-ssh-presence'), 'offline');

  // The older answer (w1 only) lands last and must be ignored.
  releaseFirst({ ok: true, value: { states: [
    { workspaceId: 'w1', hostId: 'h1', hostName: 'build-box', status: 'online' },
  ] } });
  await tick();
  assert.equal(rows[1].getAttribute('data-ssh-presence'), 'offline');
});

// ── optional better-sidebar editor bridge ────────────────────────────────
// better-sidebar renders its `editor` descriptor body from the registered
// component on every render (its own bottom workbench and the native `files`
// page both). The bridge swaps that body for the remote manager while the
// session is a remote placeholder and delegates to the original otherwise.

/** A minimal ctx that runs the optional-service callback with a trackable effect. */
function bridgeHarness(service, sessions = undefined) {
  const internals = loaded.factory(requireStub).__internals;
  let disposer = null;
  const ctx = {
    get(key) { return key === 'sessions' ? sessions : undefined; },
    inject(deps, fn) {
      assert.deepEqual(deps, ['betterSidebar']);
      fn({
        get: (key) => (key === 'betterSidebar' ? service : undefined),
        effect(body) { disposer = body(); },
      });
    },
  };
  internals.installBetterSidebarFilesBridge(ctx, {
    getSsh: () => ({}),
    getOfficeKit: () => null,
    t: (key) => key,
  });
  return {
    internals,
    dispose() { if (disposer !== null) { const run = disposer; disposer = null; run(); } },
  };
}

/** A fake better-sidebar client service with one editor descriptor. */
function fakeBetterSidebar(component = function OriginalEditor() { return null; }) {
  const descriptor = { id: 'editor', title: () => '文件', component };
  const listeners = new Set();
  return {
    descriptor,
    original: component,
    getTab: (id) => (id === 'editor' ? descriptor : undefined),
    getTabs: () => [descriptor],
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    notify() { for (const listener of [...listeners]) listener(); },
    replaceComponent(next) { descriptor.component = next; },
  };
}

test('the better-sidebar bridge only treats a remote placeholder cwd as remote', () => {
  const internals = loaded.factory(requireStub).__internals;
  assert.equal(internals.rwBetterSidebarRemote({ cwd: '/Users/me/project' }), false);
  assert.equal(internals.rwBetterSidebarRemote({ cwd: '' }), false);
  assert.equal(internals.rwBetterSidebarRemote(undefined), false);
  assert.equal(internals.rwBetterSidebarRemote({ cwd: REMOTE_PLACEHOLDER }), true);
  assert.equal(internals.rwBetterSidebarRemote({ cwd: REMOTE_PLACEHOLDER + '/src' }), true);
});

test('the better-sidebar bridge decides an editor tab by its file target', () => {
  const internals = loaded.factory(requireStub).__internals;
  const scope = { sessionId: 's1', cwd: REMOTE_PLACEHOLDER };
  assert.equal(internals.rwBetterSidebarRemoteFile(scope, { path: '/srv/app/notes.md' }), true);
  assert.equal(internals.rwBetterSidebarRemoteFile(scope, { path: 'notes.md' }), true);
  assert.equal(internals.rwBetterSidebarRemoteFile(scope, { path: '/Users/me/project/notes.md' }), false);
  assert.equal(internals.rwBetterSidebarRemoteFile(scope, { path: 'C:/Users/me/notes.md' }), false);
  // A workspace/files page has no file target and keeps the scope decision.
  assert.equal(internals.rwBetterSidebarRemoteFile(scope, {}), true);
  assert.equal(internals.rwBetterSidebarRemoteFile({ cwd: '/Users/me/project' }, {}), false);
});

test('a local file link in a remote conversation keeps better-sidebar’s local editor', () => {
  const service = fakeBetterSidebar();
  const harness = bridgeHarness(service);
  const localProps = {
    scope: { sessionId: 's1', cwd: REMOTE_PLACEHOLDER },
    tab: { path: '/Users/me/project/notes.md', title: 'notes.md' },
    visible: true,
  };
  const local = service.descriptor.component(localProps);
  assert.equal(local.type, service.original, 'a local target must not become RemoteFilesView');
  assert.equal(local.props, localProps);

  const remoteProps = {
    scope: localProps.scope,
    tab: { path: '/srv/app/notes.md', title: 'notes.md' },
    visible: true,
  };
  assert.equal(service.descriptor.component(remoteProps).type.name, 'RemoteFilesBridgeBody');
  // No target: the remote workspace/files page still uses the remote manager.
  assert.equal(service.descriptor.component({ scope: localProps.scope }).type.name, 'RemoteFilesBridgeBody');
  harness.dispose();
});

test('a local-session file address in a remote seat keeps better-sidebar’s local editor', () => {
  const service = fakeBetterSidebar();
  const sessions = { list: { getSnapshot: () => ({ byId: {
    s1: { cwd: REMOTE_PLACEHOLDER },
    s2: { cwd: '/Users/me/project' },
  } }) } };
  const harness = bridgeHarness(service, sessions);
  const props = {
    scope: { sessionId: 's1', cwd: REMOTE_PLACEHOLDER },
    tab: { contentId: 'dsh-resource://file/session/s2//Users/me/project/notes.md', path: '/Users/me/project/notes.md' },
    visible: true,
  };
  const result = service.descriptor.component(props);
  assert.equal(result.type, service.original);
  // Even with a still-remote seat scope, an editor tab naming a local file is local.
  const remoteAddressLocalPath = service.descriptor.component({
    scope: props.scope,
    tab: { contentId: 'dsh-resource://file/session/s1//Users/me/project/notes.md', path: '/Users/me/project/notes.md' },
  });
  assert.equal(remoteAddressLocalPath.type, service.original);
  harness.dispose();
});

test('the better-sidebar editor body becomes the remote manager for a remote session', () => {
  const service = fakeBetterSidebar();
  const harness = bridgeHarness(service);
  const original = service.original;
  assert.notEqual(service.descriptor.component, original, 'the descriptor body is wrapped');
  assert.equal(service.descriptor.component.__dshRemoteFilesBridge, true);

  const localProps = { scope: { sessionId: 's1', cwd: '/Users/me/project' }, visible: true };
  const local = service.descriptor.component(localProps);
  assert.equal(local.type, original, 'a local session keeps the original editor body');
  assert.equal(local.props, localProps);

  const remoteProps = {
    scope: { sessionId: 's1', cwd: REMOTE_PLACEHOLDER },
    visible: false,
    tab: { meta: { __rwOpen: { path: 'notes.md' } }, path: '/srv/app/notes.md', line: 3 },
  };
  const remote = service.descriptor.component(remoteProps);
  assert.equal(typeof remote.type, 'function');
  assert.equal(remote.type.name, 'RemoteFilesBridgeBody');
  assert.equal(remote.props, remoteProps);
  // Render the bridge body: it wraps RemoteFilesView in RemoteTabBoundary and
  // maps better-sidebar's props onto the panel's props.
  const rendered = remote.type(remote.props);
  assert.equal(rendered.children.length, 1);
  const view = rendered.children[0];
  assert.equal(view.props.scope.cwd, REMOTE_PLACEHOLDER);
  assert.equal(view.props.scope.sessionId, 's1');
  assert.equal(view.props.visible, false);
  assert.equal(view.props.tab.meta, remoteProps.tab.meta);
  assert.equal(view.props.tab.path, '/srv/app/notes.md');
  assert.equal(view.props.tab.line, 3);
  assert.equal(typeof view.props.getSsh, 'function');
  assert.equal(typeof view.props.getOfficeKit, 'function');
  assert.equal(typeof view.props.t, 'function');
  assert.equal(typeof view.props.openTerminal, 'function');
  assert.equal(harness.internals.rwBetterSidebarRemote(remote.props.scope), true);
  harness.dispose();
});

test('a re-registered better-sidebar editor is wrapped again', () => {
  const service = fakeBetterSidebar();
  const harness = bridgeHarness(service);
  const firstWrapper = service.descriptor.component;
  const replacement = function ReplacementEditor() { return null; };
  service.replaceComponent(replacement);
  service.notify();
  assert.notEqual(service.descriptor.component, replacement);
  assert.equal(service.descriptor.component.__dshRemoteFilesBridge, true);
  assert.notEqual(service.descriptor.component, firstWrapper);
  const local = service.descriptor.component({ scope: { cwd: '/Users/me/project' } });
  assert.equal(local.type, replacement);
  harness.dispose();
});

test('disposing the bridge restores the current original editor body', () => {
  const service = fakeBetterSidebar();
  const harness = bridgeHarness(service);
  assert.notEqual(service.descriptor.component, service.original);
  harness.dispose();
  assert.equal(service.descriptor.component, service.original);
  assert.equal(service.descriptor.component.__dshRemoteFilesBridge, undefined);

  // A re-registered descriptor is restored to its OWN original, not the first.
  const second = fakeBetterSidebar(function SecondEditor() { return null; });
  const secondHarness = bridgeHarness(second);
  const replacement = function ReplacementEditor() { return null; };
  second.replaceComponent(replacement);
  second.notify();
  secondHarness.dispose();
  assert.equal(second.descriptor.component, replacement);
});

test('a frozen better-sidebar descriptor degrades without throwing', () => {
  const service = fakeBetterSidebar();
  const original = service.descriptor.component;
  Object.defineProperty(service.descriptor, 'component', {
    value: original,
    writable: false,
    configurable: true,
    enumerable: true,
  });
  const harness = bridgeHarness(service);
  assert.equal(service.descriptor.component, original, 'the local body is left untouched');
  harness.dispose();
});

test('the bridge installs from apply when the optional service is present', () => {
  const service = fakeBetterSidebar();
  const { ctx } = makeCtx(undefined, { betterSidebar: service });
  loaded.factory(requireStub).apply(ctx);
  assert.equal(service.descriptor.component.__dshRemoteFilesBridge, true);
  const remote = service.descriptor.component({ scope: { cwd: REMOTE_PLACEHOLDER } });
  assert.equal(remote.type.name, 'RemoteFilesBridgeBody');
});

// ── right-click "Reference in chat" ──────────────────────────────────────
// The remote file manager's context menu appends an @path file chip to the
// addressed Session's composer. The host owns chip semantics; these tests pin
// the mention grammar, the primary addFiles path, and the safe fallback.

test('the @ mention grammar quotes whitespace and rejects unsafe paths', () => {
  const internals = loaded.factory(requireStub).__internals;
  assert.equal(internals.rwFileMention('src/main.ts', false), '@src/main.ts');
  assert.equal(internals.rwFileMention('my dir/a b.ts', false), '@"my dir/a b.ts"');
  assert.equal(internals.rwFileMention('docs', true), '@docs/');
  assert.equal(internals.rwFileMention('my docs', true), '@"my docs/"');
  assert.equal(internals.rwFileMention('', false), null);
  assert.equal(internals.rwFileMention('a"b.txt', false), null);
  assert.equal(internals.rwFileMention('a\nb.txt', false), null);
  // POSIX: a literal backslash is part of the filename, never a separator.
  assert.equal(internals.rwFileMention('alpha\\beta.txt', false), '@alpha\\beta.txt');
  assert.equal(internals.rwFileMention('dir/alpha\\beta.txt', false), '@dir/alpha\\beta.txt');
  assert.equal(internals.rwFileMention('alpha\\beta file.txt', false), '@"alpha\\beta file.txt"');
});

const REFERENCE_WORKSPACE = REMOTE_PLACEHOLDER;
const OTHER_WORKSPACE = '/Users/me/.dsh/remote/host-1/L3Nydi9i'; // /srv/b
const OTHER_HOST = '/Users/me/.dsh/remote/host-2/L3Nydi9hcHA';

/** A fake ctx whose session cwd is a remote placeholder by default. */
function referenceCtx(input, options = {}) {
  const sessionCwd = Object.prototype.hasOwnProperty.call(options, 'sessionCwd')
    ? options.sessionCwd : REFERENCE_WORKSPACE;
  const actx = options.scope || {};
  const summary = sessionCwd === undefined ? {} : { cwd: sessionCwd };
  return {
    sessions: {
      scope: () => actx,
      list: { getSnapshot: () => ({ byId: { s1: summary } }) },
    },
    get: () => ({ input: { for: () => input } }),
  };
}

test('remote workspace identity comes from the placeholder host and root', () => {
  const internals = loaded.factory(requireStub).__internals;
  assert.deepEqual(internals.sshRemoteWorkspaceOf(REFERENCE_WORKSPACE), { hostId: 'host-1', remotePath: '/srv/app' });
  assert.deepEqual(internals.sshRemoteWorkspaceOf(OTHER_WORKSPACE), { hostId: 'host-1', remotePath: '/srv/b' });
  assert.deepEqual(internals.sshRemoteWorkspaceOf(REFERENCE_WORKSPACE + '/sub/dir'), { hostId: 'host-1', remotePath: '/srv/app' });
  assert.equal(internals.sshRemoteWorkspaceOf('/Users/me/project'), null);
  assert.equal(internals.sshRemoteWorkspaceOf(''), null);
  assert.equal(internals.sshRemoteWorkspaceOf('/Users/me/.dsh/remote/host-1/not-base64!'), null);
});

test('referencing a file appends the native reference chip through addFiles', () => {
  const internals = loaded.factory(requireStub).__internals;
  const calls = [];
  const input = {
    addFiles: (chips, ids) => { calls.push({ chips, ids }); return true; },
    state: { getSnapshot: () => ({ draft: '', draftRev: 1, phase: 'plain', occurrences: [] }) },
  };
  const ctx = referenceCtx(input);
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'src/a b.ts', false), true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].chips, [{
    source: 'reference',
    ref: '@"src/a b.ts"',
    label: 'a b.ts',
    appearance: 'file',
    clipboardText: '@"src/a b.ts"',
  }]);
  assert.deepEqual(calls[0].ids, []);
});

test('referencing a literal-backslash file keeps its real path', () => {
  const internals = loaded.factory(requireStub).__internals;
  const calls = [];
  const input = {
    addFiles: (chips, ids) => { calls.push({ chips, ids }); return true; },
    state: { getSnapshot: () => ({ draft: '', draftRev: 1, phase: 'plain', occurrences: [] }) },
  };
  const ctx = referenceCtx(input);
  assert.equal(
    internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'alpha\\beta.txt', false),
    true,
  );
  assert.deepEqual(calls[0].chips, [{
    source: 'reference',
    ref: '@alpha\\beta.txt',
    label: 'alpha\\beta.txt',
    appearance: 'file',
    clipboardText: '@alpha\\beta.txt',
  }]);
});

test('unrepresentable file names explain the refusal and insert nothing', () => {
  const internals = loaded.factory(requireStub).__internals;
  const notices = [];
  const input = {
    addFiles: () => { throw new Error('must not insert an unrepresentable reference'); },
    state: { getSnapshot: () => ({ draft: '', draftRev: 1, phase: 'plain', occurrences: [] }) },
    notify: (level, text) => { notices.push({ level, text }); },
  };
  const ctx = referenceCtx(input);
  for (const rel of ['quote"name.txt', 'line\nbreak.txt', 'tab\tname.txt']) {
    assert.equal(
      internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, rel, false),
      false,
      rel,
    );
  }
  assert.deepEqual(notices, [
    { level: 'error', text: 'remoteFiles.referenceUnrepresentable' },
    { level: 'error', text: 'remoteFiles.referenceUnrepresentable' },
    { level: 'error', text: 'remoteFiles.referenceUnrepresentable' },
  ]);
});

test('referencing a folder appends a folder reference chip', () => {
  const internals = loaded.factory(requireStub).__internals;
  const calls = [];
  const input = {
    addFiles: (chips, ids) => { calls.push({ chips, ids }); return true; },
    state: { getSnapshot: () => ({ draft: '', draftRev: 1, phase: 'plain', occurrences: [] }) },
  };
  const ctx = referenceCtx(input);
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'docs', true), true);
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'my docs', true), true);
  assert.deepEqual(calls.map((call) => call.chips[0]), [
    {
      source: 'reference',
      ref: '@docs/',
      label: 'docs/',
      appearance: 'folder',
      clipboardText: '@docs/',
    },
    {
      source: 'reference',
      ref: '@"my docs/"',
      label: 'my docs/',
      appearance: 'folder',
      clipboardText: '@"my docs/"',
    },
  ]);
});

test('the fallback inserts a reference with the host-space convention', () => {
  const internals = loaded.factory(requireStub).__internals;
  let snapshot = { draft: 'hello', draftRev: 3, phase: 'plain', occurrences: [] };
  const emitted = [];
  const inserted = [];
  const input = {
    state: { getSnapshot: () => snapshot },
    insertReference: (chip, span) => { inserted.push({ chip, span }); return true; },
    setDraft: () => { throw new Error('chipless fallback must not be needed'); },
  };
  const actx = {
    id: 's1',
    emit(name, payload) {
      emitted.push({ name, payload });
      snapshot = { ...snapshot, draft: snapshot.draft + ' ', draftRev: 4 };
    },
  };
  const ctx = referenceCtx(input, { scope: actx });
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), true);
  assert.deepEqual(emitted, [{
    name: 'slash/input-insert-text',
    payload: { text: ' ', span: { draftRev: 3, start: 5, end: 5 } },
  }]);
  assert.equal(inserted.length, 1);
  assert.deepEqual(inserted[0].span, { draftRev: 4, start: 6, end: 6 });
  assert.equal(inserted[0].chip.ref, '@a.ts');
});

test('the fallback inserts directly when the draft already ends in whitespace', () => {
  const internals = loaded.factory(requireStub).__internals;
  const inserted = [];
  const input = {
    state: { getSnapshot: () => ({ draft: 'hello ', draftRev: 2, phase: 'plain', occurrences: [] }) },
    insertReference: (chip, span) => { inserted.push({ chip, span }); return true; },
  };
  const ctx = referenceCtx(input);
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), true);
  assert.deepEqual(inserted[0].span, { draftRev: 2, start: 6, end: 6 });
});

test('a locked composer refuses the reference without touching the draft', () => {
  const internals = loaded.factory(requireStub).__internals;
  const notices = [];
  const input = {
    addFiles: () => false,
    state: { getSnapshot: () => ({ draft: 'x', draftRev: 2, phase: 'sending', occurrences: [] }) },
    notify: (level, text) => { notices.push({ level, text }); },
    setDraft: () => { throw new Error('locked draft must not be rewritten'); },
  };
  const ctx = referenceCtx(input);
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  assert.deepEqual(notices, [{ level: 'error', text: 'remoteFiles.referenceBusy' }]);
});

test('a chipped draft without addFiles refuses instead of flattening chips', () => {
  const internals = loaded.factory(requireStub).__internals;
  const notices = [];
  const input = {
    state: {
      getSnapshot: () => ({
        draft: '@x.ts', draftRev: 2, phase: 'plain',
        occurrences: [{ offset: 0, length: 5 }],
      }),
    },
    notify: (level, text) => { notices.push({ level, text }); },
    setDraft: () => { throw new Error('chips must never be flattened'); },
  };
  const ctx = referenceCtx(input);
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  assert.deepEqual(notices, [{ level: 'error', text: 'remoteFiles.referenceFailed' }]);
});

test('a local session cannot reference a remote file', () => {
  const internals = loaded.factory(requireStub).__internals;
  const notices = [];
  const input = {
    addFiles: () => { throw new Error('must not insert into a local session'); },
    state: { getSnapshot: () => ({ draft: '', draftRev: 1, phase: 'plain', occurrences: [] }) },
    notify: (level, text) => { notices.push({ level, text }); },
  };
  const ctx = referenceCtx(input, { sessionCwd: '/Users/me/project' });
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  assert.deepEqual(notices, [{ level: 'error', text: 'remoteFiles.referenceOtherWorkspace' }]);
});

test('a remote session cannot reference another remote workspace', () => {
  const internals = loaded.factory(requireStub).__internals;
  const notices = [];
  const input = {
    addFiles: () => { throw new Error('must not insert a foreign workspace path'); },
    state: { getSnapshot: () => ({ draft: '', draftRev: 1, phase: 'plain', occurrences: [] }) },
    notify: (level, text) => { notices.push({ level, text }); },
  };
  // Same host, different root.
  let ctx = referenceCtx(input, { sessionCwd: OTHER_WORKSPACE });
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  // Same root spelling, different host.
  ctx = referenceCtx(input, { sessionCwd: OTHER_HOST });
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  // A local panel cannot feed a remote session either.
  ctx = referenceCtx(input, { sessionCwd: REFERENCE_WORKSPACE });
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', '/Users/me/project', 'a.ts', false), false);
  assert.equal(notices.length, 3);
  assert.ok(notices.every((notice) => notice.text === 'remoteFiles.referenceOtherWorkspace'));
});

test('an unknown session workspace or a traversing path refuses', () => {
  const internals = loaded.factory(requireStub).__internals;
  const notices = [];
  const input = {
    addFiles: () => true,
    state: { getSnapshot: () => ({ draft: '', draftRev: 1, phase: 'plain', occurrences: [] }) },
    notify: (level, text) => { notices.push({ level, text }); },
  };
  const unknown = referenceCtx(input, { sessionCwd: undefined });
  assert.equal(internals.rwReferenceFileInChat(unknown, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  const ctx = referenceCtx(input);
  for (const rel of ['/etc/passwd', '../b/a.ts', 'src/../a.ts', 'src//a.ts']) {
    assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, rel, false), false, rel);
  }
  assert.ok(notices.every((notice) => notice.text === 'remoteFiles.referenceOtherWorkspace'));
});

test('a missing conversation or scope and unsafe paths simply refuse', () => {
  const internals = loaded.factory(requireStub).__internals;
  const noConversation = {
    sessions: {
      scope: () => ({}),
      list: { getSnapshot: () => ({ byId: { s1: { cwd: REFERENCE_WORKSPACE } } }) },
    },
    get: () => undefined,
  };
  assert.equal(internals.rwReferenceFileInChat(noConversation, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  const noScope = {
    sessions: {
      scope: () => undefined,
      list: { getSnapshot: () => ({ byId: { s1: { cwd: REFERENCE_WORKSPACE } } }) },
    },
    get: () => ({}),
  };
  assert.equal(internals.rwReferenceFileInChat(noScope, (key) => key, 's1', REFERENCE_WORKSPACE, 'a.ts', false), false);
  const ctx = referenceCtx({});
  assert.equal(internals.rwReferenceFileInChat(ctx, (key) => key, 's1', REFERENCE_WORKSPACE, 'a"b', false), false);
});

test('plugin dialog widths survive DSH 0.3 modal defaults', () => {
  assert.match(code, /\.dsh-remote-dialog\.dsh-remote-dialog\{width:min\(520px,100%\)/);
  assert.match(code, /\.tkx-dialog\.tkx-dialog\.tkx-editor-dialog\{width:min\(660px,100%\)\}/);
});

test('directory picker host labels include the full folder path', () => {
  const internals = loaded.factory(requireStub).__internals;
  const folders = {
    customer: { id: 'customer', name: '客户A' },
    database: { id: 'database', name: '数据库', parentId: 'customer' },
  };
  const nested = internals.remoteHostPickerLabel({ id: 'h1', name: 'prod', folderId: 'database' }, folders);
  assert.equal(nested.title, 'prod');
  assert.equal(nested.folder, '客户A / 数据库');
  assert.equal(nested.label, 'prod · 客户A / 数据库');
  const root = internals.remoteHostPickerLabel({ id: 'h2', name: 'dev' }, folders);
  assert.equal(root.folder, '');
  assert.equal(root.label, 'dev');
  assert.match(code, /dsh-remote-host-option-folder/);
  assert.match(code, /triggerLabel/);
});

test('directory picker browse uses the folder-aware current host label', () => {
  assert.equal(code.includes('curHostTitle'), false);
});

test('cancelling the native folder picker keeps the workspace directory dialog open', () => {
  const fire = code.slice(code.indexOf('function fireNativePick'), code.indexOf('function enterNativeMode'));
  assert.match(fire, /setNativeCancelled\(true\)/);
  assert.equal(/onCancel\(\)/.test(fire), false);
  assert.match(code, /nativeCancelled \? t\('local\.nativeAgain'\) : t\('local\.nativePick'\)/);
});

test('the native local-folder fallback uses a compact empty-state card', () => {
  assert.match(code, /dsh-remote-browse is-native/);
  assert.match(code, /dsh-remote-native-title/);
  assert.match(code, /local\.nativeTitle/);
  assert.match(code, /\.dsh-remote-browse\.is-native\{min-height:0\}/);
});

test('remote directory picker separates host, path, filter and actions', () => {
  assert.match(code, /dsh-remote-header/);
  assert.match(code, /dsh-remote-hostcontrol/);
  assert.match(code, /dsh-remote-navbar/);
  assert.equal(code.includes('dsh-remote-infotip'), false);
  assert.match(code, /dsh-remote-filter-clear/);
  assert.match(code, /dsh-remote-footer/);
});

test('the remote back control has no horizontal inset before its icon', () => {
  assert.match(code, /\.dsh-remote-back\{[^}]*padding:0/);
  assert.match(code, /className: 'dsh-remote-back'/);
});

test('remote directory list shows metadata columns and can create folders', () => {
  assert.match(code, /dsh-remote-list-head\{position:sticky/);
  assert.match(code, /dsh-remote-row-meta/);
  assert.match(code, /remoteColumnTime\(entry\.mtime\)/);
  assert.match(code, /remoteNumericPermissions\(entry\)/);
  assert.match(code, /remoteOwnerName\(entry\)/);
  assert.match(code, /call\('mkdirRemotePath'/);
  assert.match(code, /local\.newFolder/);
});

test('remote numeric permissions keep special bits', () => {
  const internals = loaded.factory(requireStub).__internals;
  assert.equal(internals.remoteNumericPermissions({ mode: 0o100755 }), '755');
  assert.equal(internals.remoteNumericPermissions({ mode: 0o104755 }), '4755');
  assert.equal(internals.remoteNumericPermissions({ permissions: '-rw-r--r--' }), '644');
  assert.equal(internals.remoteNumericPermissions({ permissions: 'drwxr-sr-x' }), '2755');
});

test('remote directory drafts accept literal absolute and home-relative POSIX paths', () => {
  const internals = loaded.factory(requireStub).__internals;
  const norm = internals.normalizeRemoteDirDraft;
  assert.deepEqual(norm('/srv/project/', '/home/deploy'), { ok: true, path: '/srv/project' });
  assert.deepEqual(norm('  /srv//a/../b/./  ', '/home/deploy'), { ok: true, path: '/srv/b' });
  assert.deepEqual(norm('/', '/home/deploy'), { ok: true, path: '/' });
  assert.deepEqual(norm('/../../../etc', '/home/deploy'), { ok: true, path: '/etc' });
  assert.deepEqual(norm('~', '/home/deploy'), { ok: true, path: '/home/deploy' });
  assert.deepEqual(norm('~/work/../项目 一', '/home/deploy'), { ok: true, path: '/home/deploy/项目 一' });
  assert.deepEqual(norm('/data/my project', '/home/deploy'), { ok: true, path: '/data/my project' });
  assert.deepEqual(norm('', '/home/deploy'), { ok: false, reason: 'empty' });
  assert.deepEqual(norm('relative/path', '/home/deploy'), { ok: false, reason: 'absolute' });
  assert.deepEqual(norm('~other', '/home/deploy'), { ok: false, reason: 'absolute' });
  assert.deepEqual(norm('~', ''), { ok: false, reason: 'home-unknown' });
  assert.deepEqual(norm('/bad\u0000path', '/home/deploy'), { ok: false, reason: 'invalid' });
  assert.deepEqual(norm('/srv/project\n', '/home/deploy'), { ok: false, reason: 'invalid' });
});

test('remote picker failures get stable categories with authentication checked before permission', () => {
  const internals = loaded.factory(requireStub).__internals;
  const kind = (value, path) => internals.remotePickerFailureKind(value, path);
  assert.equal(kind('listRemoteDir: remote path does not exist'), 'notFound');
  assert.equal(kind('SSH_FX_NO_SUCH_FILE'), 'notFound');
  assert.equal(kind('listRemoteDir: remote path is not a directory'), 'notDirectory');
  assert.equal(kind('ENOTDIR: not a directory'), 'notDirectory');
  assert.equal(kind('remote: Permission denied'), 'permission');
  assert.equal(kind('SSH_FX_PERMISSION_DENIED'), 'permission');
  assert.equal(kind('All configured authentication methods failed'), 'auth');
  assert.equal(kind('Permission denied (publickey,password).'), 'auth');
  assert.equal(kind('Permission denied, please try again.'), 'auth');
  assert.equal(kind('host key mismatch for example.com'), 'hostKey');
  assert.equal(kind('Host denied (verification failed)'), 'hostKey');
  assert.equal(kind('connect ECONNREFUSED 127.0.0.1:22'), 'connection');
  assert.equal(kind('getaddrinfo ENOTFOUND example.invalid'), 'connection');
  assert.equal(kind('Timed out while waiting for handshake'), 'timeout');
  assert.equal(kind('too many open SSH connections (max 4)'), 'limit');
  assert.equal(kind('Unable to start subsystem: sftp'), 'unsupported');
  assert.equal(kind('ENAMETOOLONG: file name too long'), 'tooLong');
  assert.equal(kind('ELOOP: too many levels of symbolic links'), 'loop');
  assert.equal(kind('File already exists'), 'exists');
  assert.equal(kind('EROFS: read-only file system'), 'readOnly');
  assert.equal(kind('ENOSPC: no space left on device'), 'diskFull');
  assert.equal(kind('SSH_FX_FAILURE'), 'server');
  assert.equal(kind('something completely different'), 'unknown');
  assert.equal(kind({ message: 'Access denied', stage: 'auth' }), 'auth');
  assert.equal(kind({ message: 'Access denied', sftpStatus: 3 }), 'permission');
  assert.equal(kind({ message: 'Permission denied', sftpStatus: 4 }), 'permission');
  assert.equal(kind('connection closed by remote host'), 'connection');
});

test('remote picker classification ignores keywords that only occur in the target path', () => {
  const internals = loaded.factory(requireStub).__internals;
  const kind = internals.remotePickerFailureKind;
  assert.equal(kind('/srv/timeout: Permission denied', '/srv/timeout'), 'permission');
  assert.equal(kind('/srv/auth: Permission denied', '/srv/auth'), 'permission');
  assert.equal(kind({ message: '/srv/connection refused: Permission denied', stage: 'sftp-stat' }, '/srv/connection refused'), 'permission');
  assert.equal(internals.remotePickerIssueRetryable('permission'), true);
  assert.equal(internals.remotePickerIssueRetryable('unknown'), true);
  assert.equal(internals.remotePickerIssueRetryable('hostKey'), false);
  assert.equal(internals.remotePickerIssueRetryable('unsupported'), false);
  assert.equal(internals.remotePickerIssueRetryable('invalid'), false);
});

test('picker error explanations exist in both languages for every category and operation', () => {
  const zhStart = code.indexOf('var SSH_ZH = {');
  const enStart = code.indexOf('var SSH_EN = {');
  const enEnd = code.indexOf('// ---------- pure model helpers', enStart);
  assert.ok(zhStart >= 0 && enStart > zhStart && enEnd > enStart);
  const keysIn = (source) => new Set([...source.matchAll(/"((?:pickerErr\.|path)[^"]*)":/g)].map((match) => match[1]));
  const zh = keysIn(code.slice(zhStart, enStart));
  const en = keysIn(code.slice(enStart, enEnd));
  assert.deepEqual([...zh].sort(), [...en].sort());
  for (const operation of ['browse', 'home', 'hosts', 'create', 'adopt']) {
    assert.ok(zh.has('pickerErr.title.' + operation), 'missing operation title: ' + operation);
  }
  for (const kind of ['notFound', 'notDirectory', 'permission', 'auth', 'hostKey', 'timeout', 'connection',
    'limit', 'unsupported', 'tooLong', 'loop', 'exists', 'readOnly', 'diskFull', 'server', 'invalid', 'unknown']) {
    assert.ok(zh.has('pickerErr.kind.' + kind + '.reason'), 'missing reason: ' + kind);
    assert.ok(zh.has('pickerErr.kind.' + kind + '.hint'), 'missing hint: ' + kind);
  }
});

test('the right-side SFTP panel keeps its own column labels', () => {
  assert.match(code, /column\('name', t\('remoteFiles\.colName'\), t\('remoteFiles\.sortByName'\)\)/);
  assert.match(code, /column\('mtime', t\('remoteFiles\.colModified'\), t\('remoteFiles\.sortByMtime'\)\)/);
  assert.match(code, /t\('remoteFiles\.colPermissions'\)/);
  assert.match(code, /t\('remoteFiles\.colOwner'\)/);
  assert.match(code, /t\('colName'\)/);
});

test('the workspace directory dialog highlights where commands, skills and MCP run', () => {
  assert.match(code, /dsh-remote-scope/);
  assert.match(code, /\.dsh-remote-scope strong\{font-weight:600/);
  assert.match(code, /React\.createElement\('strong', null, t\('scopeRemote'\)\)/);
  assert.match(code, /React\.createElement\('strong', null, t\('scopeLocal'\)\)/);
  assert.equal(code.includes('dsh-remote-infotip'), false);
});

test('a remote working-folder row is added to the session panel Environment section', () => {
  const harness = applyWith();
  const registration = harness.slotRegistrations.find((r) => r.name === 'conversation.session.panel.environment.row');
  assert.ok(registration, 'expected an Environment row registration');
  assert.equal(registration.id, 'ssh.remote-project');
  assert.equal(registration.order, 1);
  assert.equal(registration.locale, 'settings.ssh');
  assert.equal(typeof registration.inject, 'function');
  const face = registration.inject('s1');
  assert.equal(typeof face.getSsh, 'function');
  assert.equal(typeof face.whenReady, 'function');
  assert.equal(harness.slots.includes('conversation.session.panel.environment.row'), true);
  assert.equal(registration.id === 'project', false, 'the stock local project row must not be replaced');
});

test('the remote Environment row model labels the remote host and splits remote paths', () => {
  const internals = loaded.factory(requireStub).__internals;
  assert.deepEqual(internals.rwRemotePathParts('/home/prod/app'), { name: 'app', parent: '/home/prod' });
  assert.deepEqual(internals.rwRemotePathParts('/home/prod/'), { name: 'prod', parent: '/home' });
  assert.deepEqual(internals.rwRemotePathParts('/'), { name: '/', parent: '' });
  const info = {
    remote: true, hostId: 'h1', hostName: '生产机', hostUser: 'root',
    hostAddress: '10.0.0.1', hostPort: 2222, remotePath: '/srv/app',
  };
  assert.deepEqual(internals.rwRemoteEnvironmentModel(info), {
    name: 'app', parent: '/srv', remotePath: '/srv/app', host: '生产机',
  });
  assert.equal(internals.rwRemoteEnvironmentModel({ ...info, hostName: '' }).host, 'root@10.0.0.1:2222');
  assert.equal(internals.rwRemoteEnvironmentModel({ remote: false }), null);
  assert.equal(internals.rwRemoteEnvironmentModel(null), null);
});
