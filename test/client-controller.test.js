// Client-side controller smoke tests: exercise the real controller behind the
// SSH connection manager with a fake Typert remote. No DOM render needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeHostPatch, mergeTestConfig, displayAuthMode } from '../src/hosts/model.js';

const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8');

function makeReactStub() {
  const element = (type, props, ...children) => ({ type, props, children });
  class Component { constructor(props) { this.props = props; this.state = {}; } }
  return {
    createElement: element,
    useState: () => [{}, () => {}],
    useEffect: () => {},
    useRef: () => ({ current: null }),
    Component,
    Fragment: 'Fragment',
  };
}

function loadClient() {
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
  const required = [];
  const react = makeReactStub();
  const primitives = new Proxy({}, {
    get: (_target, key) => {
      if (typeof key !== 'string') return undefined;
      return (props) => react.createElement(key, props || {});
    },
  });
  const requireStub = (id) => {
    required.push(id);
    if (id === 'react') return react;
    if (id === 'zod') return { z: { any: () => ({}) } };
    if (id === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
    throw new Error('unexpected require: ' + id);
  };
  (0, eval)(code);
  if (!loaded) throw new Error('client factory not loaded');
  return loaded.factory(requireStub);
}

function makeFakeSsh(overrides = {}) {
  const hosts = {
    h1: { id: 'h1', name: '主服务器', host: '10.10.1.10', port: 22, user: 'root', folderId: 'f1', auth: { type: 'key', privateKeyPath: '/k1' }, knownHostsPath: '/tmp/custom-known_hosts', connectTimeoutMs: 4321, keepaliveIntervalMs: 8765 },
    h2: { id: 'h2', name: '备用机', host: '10.10.1.11', port: 2222, user: 'deploy', auth: { type: 'key' } },
    h3: { id: 'h3', name: '密码主机', host: '10.10.1.12', port: 22, user: 'root', auth: { type: 'password' } },
  };
  const secrets = [{ path: ['hosts', 'h3', 'auth', 'password'], set: true }];
  const folders = { f1: { id: 'f1', name: '生产', parentId: '' } };
  const calls = { save: [], delete: [], test: [], trust: [], workspaces: [] };
  let revision = 1;
  const ssh = {
    async listHosts() {
      return { ok: true, value: { hosts: JSON.parse(JSON.stringify(hosts)), folders: JSON.parse(JSON.stringify(folders)), secrets, revision, writable: true } };
    },
    async scanSshConfig() { return { ok: true, value: { hosts: [], sources: [], errors: [] } }; },
    async saveHost(id, patch) {
      calls.save.push({ id, patch: JSON.parse(JSON.stringify(patch)) });
      hosts[id] = { ...(hosts[id] || {}), ...JSON.parse(JSON.stringify(patch)), id };
      revision += 1;
      return { ok: true, value: { ok: true } };
    },
    async deleteHost(id) {
      calls.delete.push(id);
      delete hosts[id];
      revision += 1;
      return { ok: true, value: { ok: true } };
    },
    async hostWorkspaces(id) {
      calls.workspaces.push(id);
      if (overrides.workspacesFailure) throw new Error('workspace registry offline');
      return { ok: true, value: { hostId: id, workspaces: id === 'h1' ? [
        { workspaceId: 'w1', title: 'GNS3MgmtService', remotePath: '/opt/GNS3MgmtService' },
        { workspaceId: 'w2', title: '日志分析', remotePath: '/var/log' },
      ] : [] } };
    },
    async testConnection(cfg) {
      calls.test.push(cfg);
      if (overrides.unknownHostKey && calls.trust.length === 0) {
        return { ok: true, value: {
          ok: false, stage: 'host-key-unknown', hostId: cfg.cfg.id, host: cfg.cfg.host, port: cfg.cfg.port,
          rawKeyBase64: 'Zm9v', fingerprint: 'SHA256:test-key', trustPrompt: 'test-prompt',
        } };
      }
      if (overrides.testFailure) {
        return { ok: true, value: {
          ok: false, error: 'All configured authentication methods failed', totalMs: 12, sftpOk: false,
          steps: [
            { id: 'tcp', status: 'ok', ms: 1 },
            { id: 'handshake', status: 'ok', ms: 2 },
            { id: 'hostkey', status: 'ok', ms: 0 },
            { id: 'auth', status: 'failed', ms: null },
            { id: 'exec', status: 'skipped', ms: null },
            { id: 'sftp', status: 'skipped', ms: null },
          ],
        } };
      }
      return { ok: true, value: {
        ok: true, banner: 'ok', totalMs: 20, sftpOk: true,
        steps: [
          { id: 'tcp', status: 'ok', ms: 2 },
          { id: 'handshake', status: 'ok', ms: 3 },
          { id: 'hostkey', status: 'ok', ms: 1 },
          { id: 'auth', status: 'ok', ms: 4 },
          { id: 'exec', status: 'ok', ms: 5 },
          { id: 'sftp', status: 'ok', ms: 5 },
        ],
      } };
    },
    async trustHostKey(...args) {
      calls.trust.push(args);
      return { ok: true, value: { ok: true } };
    },
    async checkUpdate() { return { ok: true, value: { current: '0.9.0' } }; },
    async saveFolder() { return { ok: true }; },
    async deleteFolder() { return { ok: true }; },
    async moveNode() { return { ok: true }; },
  };
  return { ssh, hosts, folders, calls };
}

async function makeManager(overrides) {
  const mod = loadClient();
  const fake = makeFakeSsh(overrides);
  const registrations = [];
  const ctx = {
    locale: {
      register() {},
      bind: () => (key, params) => {
        let text = key;
        if (params && typeof params === 'object') for (const name of Object.keys(params)) text = text.split('{' + name + '}').join(String(params[name]));
        return text;
      },
    },
    effect(fn) { try { fn(); } catch { /* ignore */ } },
    on() { return () => {}; },
    get() { return undefined; },
    inject(deps, fn) {
      if (Array.isArray(deps) && deps.includes('remote.ssh')) fn({ remote: { ssh: fake.ssh } });
    },
    slots: {
      inject(_name, fn) { try { fn(); } catch { /* ignore */ } return () => {}; },
      register(def, comp) { registrations.push({ def, comp }); return () => {}; },
    },
    remote: {
      $mount: async () => {},
      $on: () => () => {},
      $stream: () => ({ dispose() {}, [Symbol.asyncIterator]: async function* () {} }),
    },
    uiWorkspace: {},
  };
  mod.apply(ctx);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const main = registrations.find((entry) => entry.def && entry.def.name === 'main' && entry.def.key === 'ssh-hosts');
  assert.ok(main, 'main ssh-hosts slot must register');
  const props = main.def.inject();
  assert.ok(props.hooks && props.hooks.sshHosts, 'slot inject must expose the controller store');
  return { props, fake, snapshot: () => props.hooks.sshHosts.getSnapshot() };
}

test('controller loads hosts, creates a password host, edits it to agent auth and tests success', async () => {
  const { props, fake, snapshot } = await makeManager();
  assert.equal(snapshot().status, 'ready');
  assert.equal(Object.keys(snapshot().hosts).length, 3);
  assert.equal(snapshot().folders.f1.name, '生产');

  // New: validation must block, then save a valid password host.
  props.beginAdd('f1');
  assert.equal(snapshot().form.mode, 'add');
  await props.saveForm();
  assert.ok(snapshot().formErrors.name);
  props.patchForm({ name: '新机器', host: '10.10.1.12', port: '22', user: 'ops', authType: 'password', newPassword: 's3cret' });
  await props.saveForm();
  assert.equal(snapshot().form, null);
  const created = fake.calls.save.at(-1);
  assert.equal(created.patch.auth.type, 'password');
  assert.equal(created.patch.auth.password, 's3cret');
  assert.equal(created.patch.folderId, 'f1');

  // Edit the new host to SSH Agent: stored config must be key auth with no path.
  const newHostId = Object.keys(snapshot().hosts).find((id) => snapshot().hosts[id].name === '新机器');
  props.beginEdit(newHostId);
  props.patchForm({ authType: 'agent', privateKeyPath: '/should/be/ignored', newPassword: '' });
  await props.saveForm();
  const edited = fake.calls.save.at(-1);
  assert.equal(edited.id, newHostId);
  assert.deepEqual(edited.patch.auth, { type: 'key', privateKeyPath: '' });

  // Test success populates the dialog and remembers the result.
  await props.testConnection('h1');
  assert.equal(snapshot().testDialog.testing, false);
  assert.equal(snapshot().testDialog.result.ok, true);
  assert.equal(snapshot().testDialog.result.steps.length, 6);
  assert.equal(snapshot().testStatus.h1.ok, true);
  props.dismissTest();
  assert.equal(snapshot().testDialog, null);
});

test('new connection: password/key credentials are required; agent needs none', async () => {
  const { props, fake, snapshot } = await makeManager();
  props.beginAdd('');
  props.patchForm({ name: '密码新机', host: '10.0.0.20', port: '22', user: 'root', authType: 'password', newPassword: '' });
  const saves = fake.calls.save.length;
  await props.saveForm();
  assert.equal(snapshot().formErrors.newPassword, 'passwordRequired');
  assert.equal(fake.calls.save.length, saves);
  await props.testConnectionForm();
  assert.equal(snapshot().formErrors.newPassword, 'passwordRequired');
  assert.equal(fake.calls.test.length, 0);
  props.patchForm({ newPassword: 'pw' });
  await props.saveForm();
  assert.equal(snapshot().form, null);
  assert.deepEqual(fake.calls.save.at(-1).patch.auth, { type: 'password', password: 'pw' });

  props.beginAdd('');
  props.patchForm({ name: '密钥新机', host: '10.0.0.21', port: '22', user: 'root', authType: 'key', privateKeyPath: '' });
  await props.saveForm();
  assert.equal(snapshot().formErrors.privateKeyPath, 'keyRequired');
  assert.equal(fake.calls.save.at(-1).patch.name, '密码新机');
  props.patchForm({ privateKeyPath: '/tmp/id_ed25519' });
  await props.saveForm();
  assert.deepEqual(fake.calls.save.at(-1).patch.auth, { type: 'key', privateKeyPath: '/tmp/id_ed25519' });

  props.beginAdd('');
  props.patchForm({ name: 'Agent 新机', host: '10.0.0.22', port: '22', user: 'root', authType: 'agent' });
  await props.saveForm();
  assert.deepEqual(fake.calls.save.at(-1).patch.auth, { type: 'key', privateKeyPath: '' });
});

test('edit password host with a blank field keeps the stored password; test uses form config', async () => {
  const { props, fake, snapshot } = await makeManager();
  props.beginEdit('h3');
  assert.equal(snapshot().formData.newPassword, '');
  await props.testConnectionForm();
  assert.equal(snapshot().testDialog.mode, 'form');
  assert.deepEqual(fake.calls.test.at(-1).cfg.auth, { type: 'password' });
  props.dismissTest();
  await props.saveForm();
  assert.equal(snapshot().form, null);
  assert.deepEqual(fake.calls.save.at(-1).patch.auth, { type: 'password' });
});

test('switch key to agent clears the key path and tests the new auth mode', async () => {
  const { props, fake, snapshot } = await makeManager();
  props.beginEdit('h1');
  assert.equal(snapshot().formData.privateKeyPath, '/k1');
  props.patchForm({ authType: 'agent', privateKeyPath: '' });
  await props.testConnectionForm();
  assert.equal(snapshot().testDialog.mode, 'form');
  const testCfg = fake.calls.test.at(-1).cfg;
  assert.deepEqual(testCfg.auth, { type: 'key', privateKeyPath: '' });
  props.dismissTest();
  await props.saveForm();
  const patch = fake.calls.save.at(-1).patch;
  assert.deepEqual(patch.auth, { type: 'key', privateKeyPath: '' });

  // Use the real host-side merge functions: the Agent switch must clear the
  // stored key for both the pre-save test and the persisted/reopened config.
  const stored = { id: 'h1', name: '主服务器', host: '10.10.1.10', port: 22, user: 'root', auth: { type: 'key', privateKeyPath: '/k1' } };
  const mergedTest = mergeTestConfig(testCfg, stored);
  assert.equal(displayAuthMode(mergedTest), 'agent');
  assert.equal('privateKeyPath' in mergedTest.auth, false);
  const mergedStored = mergeHostPatch(stored, patch, 'h1');
  assert.equal(displayAuthMode(mergedStored), 'agent');
  assert.equal('privateKeyPath' in mergedStored.auth, false);
});

test('stored connection test sends the full saved host transport fields', async () => {
  const { props, fake } = await makeManager();
  await props.testConnection('h1');
  const cfg = fake.calls.test.at(-1).cfg;
  assert.equal(cfg.knownHostsPath, '/tmp/custom-known_hosts');
  assert.equal(cfg.connectTimeoutMs, 4321);
  assert.equal(cfg.keepaliveIntervalMs, 8765);
  assert.equal(cfg.auth.privateKeyPath, '/k1');
});

test('controller test failure keeps the failed step and a specific error', async () => {
  const { props, snapshot } = await makeManager({ testFailure: true });
  await props.testConnection('h1');
  const dialog = snapshot().testDialog;
  assert.equal(dialog.testing, false);
  assert.equal(dialog.result.ok, false);
  assert.equal(dialog.result.steps.find((step) => step.id === 'auth').status, 'failed');
  assert.match(dialog.result.error, /authentication/i);
  assert.equal(snapshot().testStatus.h1.ok, false);
});

test('edit keeps a test result for a name-only change and drops it when auth changes', async () => {
  const { props, snapshot } = await makeManager();
  await props.testConnection('h1');
  assert.equal(snapshot().testStatus.h1.ok, true);
  props.beginEdit('h1');
  props.patchForm({ name: '重命名后的主机' });
  await props.saveForm();
  assert.equal(snapshot().testStatus.h1.ok, true);
  props.beginEdit('h1');
  props.patchForm({ authType: 'agent', privateKeyPath: '' });
  await props.saveForm();
  assert.equal(snapshot().testStatus.h1, undefined);
});

test('folder dialog stores the typed name as dialog.name (object and string patch)', async () => {
  const { props, snapshot } = await makeManager();
  props.openFolderDialog({ mode: 'add', parentId: '' });
  assert.equal(snapshot().folderDialog.name, '');
  props.patchFolderDialog('测试文件夹');
  assert.equal(snapshot().folderDialog.name, '测试文件夹');
  props.patchFolderDialog({ name: '生产' });
  assert.equal(snapshot().folderDialog.name, '生产');
});

test('pre-save connection test uses the current form and opens the same dialog', async () => {
  const { props, snapshot } = await makeManager();
  props.beginAdd('');
  await props.testConnectionForm();
  assert.ok(snapshot().formErrors.name);
  assert.equal(snapshot().testDialog, null);
  props.patchForm({ name: 'form-test', host: '10.0.0.9', port: '22', user: 'root', authType: 'password', newPassword: 'pw' });
  await props.testConnectionForm();
  assert.equal(snapshot().testDialog.mode, 'form');
  assert.equal(snapshot().testDialog.result.ok, true);
  assert.equal(snapshot().testDialog.result.steps.length, 6);
  props.dismissTest();
  assert.equal(snapshot().testDialog, null);
  assert.notEqual(snapshot().form, null);
});

test('trusting the host key retries a new connection without saving the form', async () => {
  const { props, fake, snapshot } = await makeManager({ unknownHostKey: true });
  props.beginAdd('');
  props.patchForm({ name: 'new', host: 'ssh.example', port: '2222', user: 'root', authType: 'password', newPassword: 'pw' });
  await props.testConnectionForm();

  const draft = fake.calls.test[0].cfg;
  assert.equal(snapshot().trustHostKey.hostId, draft.id);
  assert.equal(snapshot().trustHostKey.host, draft.host);
  assert.equal(snapshot().trustHostKey.port, 2222);
  await props.trustAndRetry();

  assert.deepEqual(fake.calls.trust, [[draft.id, 'Zm9v', 'SHA256:test-key', 'test-prompt']]);
  assert.equal(fake.calls.test.length, 2);
  assert.deepEqual(fake.calls.test[1].cfg.auth, draft.auth);
  assert.equal(fake.calls.test[1].cfg.host, draft.host);
  assert.deepEqual(fake.calls.save, []);
  assert.equal(snapshot().trustHostKey, null);
  assert.equal(snapshot().testDialog.result.ok, true);
  assert.equal(snapshot().form.mode, 'add');
});

test('delete keeps workspace records, loads affected workspaces and requires confirmation', async () => {
  const { props, fake, snapshot } = await makeManager();
  props.requestDelete('h1');
  // Confirmation is refused until the association read settles.
  await props.confirmDelete();
  assert.equal(fake.calls.delete.length, 0);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(snapshot().deleteWorkspaces.map((workspace) => workspace.workspaceId), ['w1', 'w2']);
  assert.equal(snapshot().deleteConfirmed, false);
  // The controller refuses to delete while confirmation is required.
  await props.confirmDelete();
  assert.equal(fake.calls.delete.length, 0);
  props.setDeleteConfirmed(true);
  await props.confirmDelete();
  assert.deepEqual(fake.calls.delete, ['h1']);
  assert.equal(snapshot().pendingDelete, null);
  assert.equal(snapshot().testStatus.h1, undefined);
  // The fake host map loses the connection, while its workspace list is separate data.
  assert.equal(fake.hosts.h1, undefined);
  assert.equal(snapshot().deleteWorkspaces, null);
});

test('delete without affected workspaces needs no checkbox', async () => {
  const { props, fake, snapshot } = await makeManager();
  props.requestDelete('h2');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(snapshot().deleteWorkspaces, []);
  await props.confirmDelete();
  assert.deepEqual(fake.calls.delete, ['h2']);
  assert.equal(snapshot().pendingDelete, null);
});

test('a failed workspace query blocks deletion and can be retried', async () => {
  const overrides = { workspacesFailure: true };
  const { props, fake, snapshot } = await makeManager(overrides);
  props.requestDelete('h1');
  await new Promise((resolve) => setTimeout(resolve, 0));
  // Failure is distinct from 「无关联」: the list stays unresolved and the error is kept.
  assert.equal(snapshot().deleteWorkspaces, null);
  assert.match(snapshot().deleteWorkspacesError, /workspace registry offline/);
  await props.confirmDelete();
  assert.equal(fake.calls.delete.length, 0);
  assert.equal(snapshot().pendingDelete, 'h1');

  // Retry succeeds, then the normal association confirmation still applies.
  overrides.workspacesFailure = false;
  props.requestDelete('h1');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(snapshot().deleteWorkspacesError, null);
  assert.deepEqual(snapshot().deleteWorkspaces.map((workspace) => workspace.workspaceId), ['w1', 'w2']);
  await props.confirmDelete();
  assert.equal(fake.calls.delete.length, 0);
  props.setDeleteConfirmed(true);
  await props.confirmDelete();
  assert.deepEqual(fake.calls.delete, ['h1']);
});

test('connection-test steps never claim success before the Host result arrives', () => {
  const mod = loadClient();
  const pending = mod.__internals.connectionTestSteps(null);
  assert.equal(pending.length, 6);
  assert.ok(pending.every((step) => step.status === 'pending'));
  const real = [
    { id: 'tcp', status: 'ok', ms: 1 },
    { id: 'handshake', status: 'failed', ms: null },
  ];
  assert.deepEqual(mod.__internals.connectionTestSteps({ ok: false, steps: real }), real);
  const fallbackOk = mod.__internals.connectionTestSteps({ ok: true, sftpOk: false });
  assert.ok(fallbackOk.every((step) => step.status === 'ok' || step.status === 'warning'));
  assert.equal(fallbackOk.at(-1).status, 'warning');
  // The dialog no longer advances synthetic steps on a timer.
  assert.equal(code.includes('function syntheticTestSteps'), false);
  assert.equal(code.includes('progressState'), false);
});
