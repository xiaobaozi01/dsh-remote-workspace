// Behavioural coverage for the editable remote-directory field. The existing
// client tests use a tiny React stub; this file mounts the real picker body
// with react-dom + jsdom so the input, RPC target, retry and adoption states
// are exercised together.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import React from 'react';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { createRoot } = await import('react-dom/client');
const act = React.act;

function ButtonStub(props) {
  const out = {
    type: 'button', disabled: props.disabled, title: props.title,
    className: props.className, onClick: props.onClick,
  };
  if (props['aria-label']) out['aria-label'] = props['aria-label'];
  return React.createElement('button', out, props.icon || null, props.children);
}
function PillStub(props) {
  return React.createElement('span', { className: props.className, title: props.title }, props.children);
}
function ModalStub(props) {
  return props.open ? React.createElement('div', { role: 'dialog' }, props.children) : null;
}
function SelectMenuStub(props) {
  return React.createElement('select', {
    value: props.value, disabled: props.disabled, 'aria-label': props.placeholder,
    onChange: (event) => props.onChange(event.target.value),
  }, (props.options || []).map((option) => React.createElement('option', {
    key: option.value, value: option.value,
  }, option.triggerLabel || String(option.value))));
}
function MenuStub(props) {
  return React.createElement('div', null, props.anchor,
    props.open ? (props.items || []).map((item) => React.createElement('button', {
      key: item.id, type: 'button', onClick: () => props.onSelect(item.id),
    }, item.label)) : null);
}
function StatusNoteStub(props) {
  return React.createElement('div', { role: 'alert' },
    React.createElement('span', null, props.text),
    props.onRetry ? React.createElement('button', { type: 'button', onClick: props.onRetry }, props.retryLabel) : null);
}
function stubIcon() {
  return React.createElement('span', { 'aria-hidden': true });
}
const primitives = new Proxy({}, {
  get(target, key) {
    if (key === 'Button') return ButtonStub;
    if (key === 'Pill') return PillStub;
    if (key === 'Modal') return ModalStub;
    if (key === 'SelectMenu') return SelectMenuStub;
    if (key === 'Menu') return MenuStub;
    if (key === 'StatusNote') return StatusNoteStub;
    return stubIcon;
  },
});

let loaded = null;
dom.window.__ModuleLoader__ = { load: (options) => { loaded = options; } };
(0, eval)(readFileSync(new URL('../client.js', import.meta.url), 'utf8'));
assert.ok(loaded);
const moduleExports = loaded.factory((id) => {
  if (id === 'react') return React;
  if (id === 'zod') return { z: { any: () => ({}) } };
  if (id === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
  throw new Error('unexpected client require: ' + id);
});
const RemoteFlowBody = moduleExports.__internals.RemoteFlowBody;

async function settle(times = 7) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => { await new Promise((resolve) => setImmediate(resolve)); });
  }
}

async function mountPicker(handlers = {}) {
  const calls = { resolve: [], list: [], placeholder: [], trust: [] };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let result = null;
  let cancelled = false;
  const props = {
    t: (key) => key,
    busy: false,
    onPicked: (value) => { result = value; },
    onCancel: () => { cancelled = true; },
    onError: () => {},
    reportOutcome: (fn, value) => fn(value),
    generationRef: { current: 1 },
    adoptingRef: { current: false },
    onSelectHost: () => {},
    initialHostId: 'h1',
    listHosts: async () => handlers.listHosts
      ? handlers.listHosts()
      : ({ ok: true, value: { hosts: { h1: { id: 'h1', name: 'prod' } }, folders: {} } }),
    resolveRemoteHome: async (host) => {
      calls.resolve.push(host);
      if (handlers.resolveRemoteHome) return handlers.resolveRemoteHome(host, calls);
      return { ok: true, value: '/home/deploy' };
    },
    listRemoteDir: async (host, path) => {
      calls.list.push([host, path]);
      if (handlers.listRemoteDir) return handlers.listRemoteDir(host, path, calls);
      return { ok: true, value: path === '/home/deploy' ? [{ name: 'docs', type: 'dir' }] : [] };
    },
    mkdirRemotePath: handlers.mkdirRemotePath || (async () => ({ ok: true, value: { ok: true } })),
    createPlaceholder: async (host, path) => {
      calls.placeholder.push([host, path]);
      if (handlers.createPlaceholder) return handlers.createPlaceholder(host, path, calls);
      return { ok: true, value: { localPath: '/placeholder/remote/project' } };
    },
    trustHostKey: async (...args) => {
      calls.trust.push(args);
      if (handlers.trustHostKey) return handlers.trustHostKey(...args, calls);
      return { ok: true, value: { ok: true } };
    },
  };
  await act(async () => { root.render(React.createElement(RemoteFlowBody, props)); });
  await settle();
  return {
    container, root, calls,
    get result() { return result; },
    get cancelled() { return cancelled; },
    unmount: async () => {
      await act(async () => { root.unmount(); });
      container.remove();
    },
  };
}

function pathInput(container) {
  return container.querySelector('.dsh-remote-path-input');
}

function buttonByText(container, text) {
  return Array.from(container.querySelectorAll('button')).find((button) => button.textContent === text);
}

async function setPathValue(container, value) {
  let input = pathInput(container);
  assert.ok(input, 'expected a path input');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
    setter.call(input, value);
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

async function enterPath(container, value) {
  await setPathValue(container, value);
  const input = pathInput(container);
  await act(async () => {
    input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  await settle();
}

async function click(button) {
  assert.ok(button, 'expected a button');
  await act(async () => {
    button.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  });
  await settle();
}

test('the remote picker accepts a typed path, uses its normalized target and can go back', async () => {
  const ui = await mountPicker({
    listRemoteDir: async (host, path) => ({
      ok: true,
      value: path === '/srv/project' ? [] : [{ name: 'docs', type: 'dir' }],
    }),
  });
  try {
    assert.equal(pathInput(ui.container).value, '/home/deploy');
    assert.ok(ui.container.querySelector('.dsh-remote-list'));
    assert.deepEqual(
      Array.from(ui.container.querySelectorAll('.dsh-remote-navbar button')).map((button) => button.textContent),
      ['back', 'home'],
    );
    const homeButton = buttonByText(ui.container, 'home');
    assert.equal(homeButton.querySelector('svg'), null);
    assert.equal(homeButton.textContent, 'home');
    await enterPath(ui.container, '  /srv//work/../project/  ');
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/srv/project']);
    assert.equal(pathInput(ui.container).value, '/srv/project');
    const use = buttonByText(ui.container, 'use');
    assert.equal(use.disabled, false);
    await click(use);
    assert.deepEqual(ui.calls.placeholder, [['h1', '/srv/project']]);
    assert.equal(ui.result, '/placeholder/remote/project');

    await click(buttonByText(ui.container, 'back'));
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/home/deploy']);
    assert.equal(pathInput(ui.container).value, '/home/deploy');
  } finally {
    await ui.unmount();
  }
});

test('a tilde path uses the selected host home, while Home always resets to that server path', async () => {
  const ui = await mountPicker();
  try {
    await enterPath(ui.container, '~/work/../project');
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/home/deploy/project']);
    assert.equal(pathInput(ui.container).value, '/home/deploy/project');
    await click(buttonByText(ui.container, 'home'));
    assert.equal(ui.calls.resolve.length, 2);
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/home/deploy']);
    assert.equal(pathInput(ui.container).value, '/home/deploy');
  } finally {
    await ui.unmount();
  }
});

test('a rejected path keeps its draft, cannot be adopted and Retry targets that path', async () => {
  let missing = true;
  const ui = await mountPicker({
    listRemoteDir: async (host, path) => {
      if (path === '/missing' && missing) return { ok: false, error: { message: 'No such file' } };
      return { ok: true, value: [] };
    },
  });
  try {
    const beforeInvalid = ui.calls.list.length;
    await enterPath(ui.container, 'relative/path');
    assert.equal(ui.calls.list.length, beforeInvalid);
    assert.equal(pathInput(ui.container).value, 'relative/path');
    assert.equal(buttonByText(ui.container, 'use').disabled, true);
    assert.equal(ui.container.querySelector('.dsh-remote-list'), null);
    assert.equal(ui.container.querySelector('.dsh-remote-path-error').textContent, 'pathAbsolute');

    await enterPath(ui.container, '/missing');
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/missing']);
    assert.equal(pathInput(ui.container).value, '/missing');
    assert.equal(buttonByText(ui.container, 'use').disabled, true);
    assert.equal(ui.container.querySelector('.dsh-remote-list'), null);
    let card = ui.container.querySelector('.dsh-remote-issue');
    assert.ok(card);
    assert.equal(card.querySelector('.dsh-remote-issue-title').textContent, 'pickerErr.title.browse');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.notFound.reason');
    assert.match(card.querySelector('.dsh-remote-issue-target').textContent, /\/missing/);
    assert.equal(card.querySelector('details').open, false);
    assert.match(card.querySelector('details').textContent, /No such file/);
    const retry = buttonByText(ui.container, 'retry');
    assert.ok(retry);
    const failedCount = ui.calls.list.length;
    await click(retry);
    assert.equal(ui.calls.list.length, failedCount + 1);
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/missing']);
    assert.equal(buttonByText(ui.container, 'use').disabled, true);

    missing = false;
    await click(buttonByText(ui.container, 'retry'));
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/missing']);
    assert.equal(buttonByText(ui.container, 'use').disabled, false);
    assert.ok(ui.container.querySelector('.dsh-remote-list'));
    assert.equal(ui.container.querySelector('.dsh-remote-issue'), null);
  } finally {
    await ui.unmount();
  }
});

test('a failed home lookup still lets the user open an absolute path and rejects tilde until known', async () => {
  const ui = await mountPicker({
    resolveRemoteHome: async () => ({ ok: false, error: { message: 'HOME is unavailable' } }),
  });
  try {
    assert.equal(pathInput(ui.container).value, '');
    const card = ui.container.querySelector('.dsh-remote-issue');
    assert.ok(card);
    assert.equal(card.querySelector('.dsh-remote-issue-title').textContent, 'pickerErr.title.home');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.unknown.reason');
    assert.match(card.querySelector('.dsh-remote-issue-hint').textContent, /pickerErr.homeAbsolute/);
    const initialCalls = ui.calls.list.length;
    await enterPath(ui.container, '~');
    assert.equal(ui.calls.list.length, initialCalls);
    assert.equal(ui.container.querySelector('.dsh-remote-path-error').textContent, 'pathHomeUnknown');

    await enterPath(ui.container, '/srv/project');
    assert.deepEqual(ui.calls.list.at(-1), ['h1', '/srv/project']);
    assert.equal(buttonByText(ui.container, 'use').disabled, false);
  } finally {
    await ui.unmount();
  }
});

test('browse failures distinguish directory permission, SSH sign-in and host-key problems', async () => {
  const ui = await mountPicker({
    listRemoteDir: async (host, path) => {
      if (path === '/srv/auth') return { ok: false, error: { message: '/srv/auth: Permission denied' } };
      if (path === '/login') return { ok: false, error: { message: 'All configured authentication methods failed' } };
      if (path === '/changed') return { ok: false, error: { message: 'host key mismatch for prod' } };
      return { ok: true, value: [] };
    },
  });
  try {
    await enterPath(ui.container, '/srv/auth');
    let card = ui.container.querySelector('.dsh-remote-issue');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.permission.reason');
    assert.ok(buttonByText(ui.container, 'retry'));

    await enterPath(ui.container, '/login');
    card = ui.container.querySelector('.dsh-remote-issue');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.auth.reason');

    await enterPath(ui.container, '/changed');
    card = ui.container.querySelector('.dsh-remote-issue');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.hostKey.reason');
    assert.equal(card.querySelector('.dsh-remote-issue-actions'), null);
    assert.equal(buttonByText(ui.container, 'use').disabled, true);
  } finally {
    await ui.unmount();
  }
});

test('folder creation and workspace activation failures use their own operation titles', async () => {
  const ui = await mountPicker({
    mkdirRemotePath: async () => ({ ok: false, error: { message: 'File exists' } }),
    createPlaceholder: async () => ({ ok: false, error: { message: 'Permission denied' } }),
  });
  try {
    await click(buttonByText(ui.container, 'local.newFolder'));
    const folderInput = ui.container.querySelector('.dsh-remote-newfolder-input');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      setter.call(folderInput, 'new-folder');
      folderInput.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await click(ui.container.querySelector('button[aria-label="local.create"]'));
    let card = ui.container.querySelector('.dsh-remote-issue');
    assert.equal(card.querySelector('.dsh-remote-issue-title').textContent, 'pickerErr.title.create');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.exists.reason');
    assert.equal(card.querySelector('.dsh-remote-issue-actions'), null);

    await click(ui.container.querySelector('.dsh-remote-newfolder-row button[aria-label="cancel"]'));
    await click(buttonByText(ui.container, 'use'));
    card = ui.container.querySelector('.dsh-remote-issue');
    assert.equal(card.querySelector('.dsh-remote-issue-title').textContent, 'pickerErr.title.adopt');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.permission.reason');
    assert.ok(buttonByText(ui.container, 'retry'));
  } finally {
    await ui.unmount();
  }
});

test('a failed host-list lookup uses the same friendly card and can be retried', async () => {
  let failures = 1;
  const ui = await mountPicker({
    listHosts: async () => {
      if (failures > 0) {
        failures -= 1;
        return { ok: false, error: { message: 'connect ECONNREFUSED 127.0.0.1:22' } };
      }
      return { ok: true, value: { hosts: { h1: { id: 'h1', name: 'prod' } }, folders: {} } };
    },
  });
  try {
    let card = ui.container.querySelector('.dsh-remote-issue');
    assert.equal(card.querySelector('.dsh-remote-issue-title').textContent, 'pickerErr.title.hosts');
    assert.equal(card.querySelector('.dsh-remote-issue-copy').textContent, 'pickerErr.kind.connection.reason');
    await click(buttonByText(ui.container, 'retry'));
    assert.equal(failures, 0);
    assert.ok(pathInput(ui.container));
    assert.equal(pathInput(ui.container).value, '/home/deploy');
  } finally {
    await ui.unmount();
  }
});

test('trusting an unknown host retries the typed target instead of the previous directory', async () => {
  let trusted = false;
  const ui = await mountPicker({
    listRemoteDir: async (host, path) => {
      if (path === '/srv/secret' && !trusted) {
        return { ok: true, value: {
          ok: false, stage: 'host-key-unknown', host: 'prod', port: 22,
          keyType: 'ssh-ed25519', fingerprint: 'SHA256:test', rawKeyBase64: 'AAAA',
        } };
      }
      return { ok: true, value: [] };
    },
    trustHostKey: async () => { trusted = true; return { ok: true, value: { ok: true } }; },
  });
  try {
    await enterPath(ui.container, '/srv/secret');
    await click(buttonByText(ui.container, 'trust.cancel'));
    assert.equal(pathInput(ui.container).value, '/srv/secret');
    assert.equal(buttonByText(ui.container, 'use').disabled, true);
    assert.equal(ui.container.querySelector('.dsh-remote-list'), null);

    await enterPath(ui.container, '/srv/secret');
    assert.ok(buttonByText(ui.container, 'trust.trust'));
    await click(buttonByText(ui.container, 'trust.trust'));
    assert.deepEqual(ui.calls.trust[0].slice(0, 3), ['h1', 'AAAA', 'SHA256:test']);
    assert.equal(ui.calls.list.filter((call) => call[1] === '/srv/secret').length, 3);
    assert.equal(pathInput(ui.container).value, '/srv/secret');
    assert.equal(buttonByText(ui.container, 'use').disabled, false);
  } finally {
    await ui.unmount();
  }
});

test('a late directory response cannot replace the result of a newer request', async () => {
  const pending = [];
  let raceCalls = 0;
  const ui = await mountPicker({
    listRemoteDir: async (host, path) => {
      if (path !== '/srv/race') return { ok: true, value: [] };
      raceCalls += 1;
      if (raceCalls === 1) return new Promise((resolve) => { pending.push(resolve); });
      return { ok: true, value: [{ name: 'fresh', type: 'dir' }] };
    },
  });
  try {
    let input = pathInput(ui.container);
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '/srv/race');
      input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    input = pathInput(ui.container);
    await act(async () => {
      input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settle();
    assert.equal(raceCalls, 2);
    assert.ok(pending[0], 'the first request should still be pending');
    assert.match(ui.container.textContent, /fresh/);
    await act(async () => { pending[0]({ ok: true, value: [{ name: 'stale', type: 'dir' }] }); });
    await settle();
    assert.match(ui.container.textContent, /fresh/);
    assert.doesNotMatch(ui.container.textContent, /stale/);
  } finally {
    await ui.unmount();
  }
});

test('switching hosts discards an unsaved path draft and loads the new host home', async () => {
  const ui = await mountPicker({
    listHosts: async () => ({ ok: true, value: {
      hosts: { h1: { id: 'h1', name: 'prod' }, h2: { id: 'h2', name: 'staging' } }, folders: {},
    } }),
    resolveRemoteHome: async (host) => ({ ok: true, value: '/home/' + host }),
    listRemoteDir: async () => ({ ok: true, value: [] }),
  });
  try {
    assert.equal(pathInput(ui.container).value, '/home/h1');
    await setPathValue(ui.container, '/draft/not-submitted');
    await click(ui.container.querySelector('button.dsh-select'));
    await click(buttonByText(ui.container, 'staging'));
    assert.equal(pathInput(ui.container).value, '/home/h2');
    assert.deepEqual(ui.calls.list.at(-1), ['h2', '/home/h2']);
  } finally {
    await ui.unmount();
  }
});

after(() => { dom.window.close(); });
