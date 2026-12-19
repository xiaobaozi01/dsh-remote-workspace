// dsh-remote-workspace — Typert contribution shape tests.
// Verify the host contribution and client descriptors are structurally
// registrable: mirror the typert-registry validateInvocation rules and the
// client-side strict-codec requirement (dsh-api-gateway/lib/client.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HOST_TYPERT_CONTRIBUTION, CLIENT_TYPERT_REMOTE,
  assertContributionShape, allClientCodecsStrict,
  TEST_CONNECTION_ENDPOINT, LIST_HOSTS_ENDPOINT, SAVE_HOST_ENDPOINT, DELETE_HOST_ENDPOINT,
  SAVE_FOLDER_ENDPOINT, DELETE_FOLDER_ENDPOINT, MOVE_NODE_ENDPOINT,
  WORKSPACE_INFO_ENDPOINT, READ_REMOTE_TEXT_ENDPOINT,
  LIST_REMOTE_DIR_ENDPOINT, SEARCH_REMOTE_FILES_ENDPOINT, STAT_REMOTE_ENDPOINT, RESOLVE_REMOTE_HOME_ENDPOINT, CREATE_PLACEHOLDER_ENDPOINT,
  TRUST_HOST_KEY_ENDPOINT, SCAN_SSH_CONFIG_ENDPOINT, WORKSPACE_PRESENCE_ENDPOINT, WORKSPACE_HOSTS_ENDPOINT, HOST_WORKSPACES_ENDPOINT, CHECK_UPDATE_ENDPOINT,
  INSPECT_LOCAL_PATH_ENDPOINT, LIST_LOCAL_DIRECTORY_ENDPOINT,
  RENAME_REMOTE_PATH_ENDPOINT, CHMOD_REMOTE_PATH_ENDPOINT, CHOWN_REMOTE_PATH_ENDPOINT,
  MKDIR_REMOTE_PATH_ENDPOINT, CREATE_REMOTE_FILE_ENDPOINT, DELETE_REMOTE_PATHS_ENDPOINT,
  COPY_REMOTE_PATHS_ENDPOINT, DUPLICATE_REMOTE_PATH_ENDPOINT, CHECKSUM_REMOTE_PATH_ENDPOINT,
  WRITE_REMOTE_TEXT_ENDPOINT, LIST_REMOTE_ARCHIVE_ENDPOINT,
  COMPARE_REMOTE_DIRS_ENDPOINT, SYNC_REMOTE_DIRS_ENDPOINT, OPEN_REMOTE_TERMINAL_ENDPOINT,
  SEARCH_REMOTE_CONTENT_ENDPOINT, SYNC_LOCAL_REMOTE_ENDPOINT, CANCEL_REMOTE_OPERATION_ENDPOINT, PROBE_REMOTE_CAPABILITIES_ENDPOINT,
  COMPRESS_REMOTE_PATH_ENDPOINT, EXTRACT_REMOTE_ARCHIVE_ENDPOINT,
  REMOTE_PACKAGE, REMOTE_SERVICE, REMOTE_NAMESPACE,
} from '../src/remote/contract.js';

test('host contribution passes the shape checker', () => {
  assert.equal(assertContributionShape(HOST_TYPERT_CONTRIBUTION), true);
});

test('client remote passes the shape checker and is fully strict', () => {
  assert.equal(assertContributionShape(CLIENT_TYPERT_REMOTE), true);
  assert.equal(allClientCodecsStrict(CLIENT_TYPERT_REMOTE.descriptors), true);
});

test('endpoint identity is stable and shared', () => {
  assert.equal(TEST_CONNECTION_ENDPOINT, 'ssh/testConnection');
  assert.equal(LIST_HOSTS_ENDPOINT, 'ssh/listHosts');
  assert.equal(SAVE_HOST_ENDPOINT, 'ssh/saveHost');
  assert.equal(DELETE_HOST_ENDPOINT, 'ssh/deleteHost');
  assert.equal(SAVE_FOLDER_ENDPOINT, 'ssh/saveFolder');
  assert.equal(DELETE_FOLDER_ENDPOINT, 'ssh/deleteFolder');
  assert.equal(MOVE_NODE_ENDPOINT, 'ssh/moveNode');
  assert.equal(WORKSPACE_INFO_ENDPOINT, 'ssh/workspaceInfo');
  assert.equal(READ_REMOTE_TEXT_ENDPOINT, 'ssh/readRemoteText');
  assert.equal(LIST_REMOTE_DIR_ENDPOINT, 'ssh/listRemoteDir');
  assert.equal(SEARCH_REMOTE_FILES_ENDPOINT, 'ssh/searchRemoteFiles');
  assert.equal(STAT_REMOTE_ENDPOINT, 'ssh/statRemote');
  assert.equal(RENAME_REMOTE_PATH_ENDPOINT, 'ssh/renameRemotePath');
  assert.equal(MKDIR_REMOTE_PATH_ENDPOINT, 'ssh/mkdirRemotePath');
  assert.equal(CREATE_REMOTE_FILE_ENDPOINT, 'ssh/createRemoteFile');
  assert.equal(DELETE_REMOTE_PATHS_ENDPOINT, 'ssh/deleteRemotePaths');
  assert.equal(COPY_REMOTE_PATHS_ENDPOINT, 'ssh/copyRemotePaths');
  assert.equal(DUPLICATE_REMOTE_PATH_ENDPOINT, 'ssh/duplicateRemotePath');
  assert.equal(CHECKSUM_REMOTE_PATH_ENDPOINT, 'ssh/checksumRemotePath');
  assert.equal(WRITE_REMOTE_TEXT_ENDPOINT, 'ssh/writeRemoteText');
  assert.equal(LIST_REMOTE_ARCHIVE_ENDPOINT, 'ssh/listRemoteArchive');
  assert.equal(COMPARE_REMOTE_DIRS_ENDPOINT, 'ssh/compareRemoteDirs');
  assert.equal(SYNC_REMOTE_DIRS_ENDPOINT, 'ssh/syncRemoteDirs');
  assert.equal(OPEN_REMOTE_TERMINAL_ENDPOINT, 'ssh/openRemoteTerminal');
  assert.equal(SEARCH_REMOTE_CONTENT_ENDPOINT, 'ssh/searchRemoteContent');
  assert.equal(SYNC_LOCAL_REMOTE_ENDPOINT, 'ssh/syncLocalRemote');
  assert.equal(CANCEL_REMOTE_OPERATION_ENDPOINT, 'ssh/cancelRemoteOperation');
  assert.equal(PROBE_REMOTE_CAPABILITIES_ENDPOINT, 'ssh/probeRemoteCapabilities');
  assert.equal(CHMOD_REMOTE_PATH_ENDPOINT, 'ssh/chmodRemotePath');
  assert.equal(CHOWN_REMOTE_PATH_ENDPOINT, 'ssh/chownRemotePath');
  assert.equal(COMPRESS_REMOTE_PATH_ENDPOINT, 'ssh/compressRemotePath');
  assert.equal(EXTRACT_REMOTE_ARCHIVE_ENDPOINT, 'ssh/extractRemoteArchive');
  assert.equal(RESOLVE_REMOTE_HOME_ENDPOINT, 'ssh/resolveRemoteHome');
  assert.equal(CREATE_PLACEHOLDER_ENDPOINT, 'ssh/createPlaceholder');
  assert.equal(TRUST_HOST_KEY_ENDPOINT, 'ssh/trustHostKey');
  assert.equal(WORKSPACE_PRESENCE_ENDPOINT, 'ssh/workspacePresence');
  assert.equal(WORKSPACE_HOSTS_ENDPOINT, 'ssh/workspaceHosts');
  assert.equal(HOST_WORKSPACES_ENDPOINT, 'ssh/hostWorkspaces');
  assert.equal(CHECK_UPDATE_ENDPOINT, 'ssh/checkUpdate');
  assert.equal(INSPECT_LOCAL_PATH_ENDPOINT, 'ssh/inspectLocalPath');
  assert.equal(LIST_LOCAL_DIRECTORY_ENDPOINT, 'ssh/listLocalDirectory');
  assert.equal(HOST_TYPERT_CONTRIBUTION.invocations.length, 42);
  assert.equal(CLIENT_TYPERT_REMOTE.descriptors.length, 42);
  for (let i = 0; i < 42; i++) {
    const host = HOST_TYPERT_CONTRIBUTION.invocations[i];
    const client = CLIENT_TYPERT_REMOTE.descriptors[i];
    assert.equal(host.namespace + '/' + host.method, client.namespace + '/' + client.method);
    assert.equal(host.service, REMOTE_SERVICE);
    assert.equal(client.service, REMOTE_SERVICE);
    assert.equal(host.namespace, REMOTE_NAMESPACE);
    assert.equal(host.id, REMOTE_PACKAGE + '#' + host.namespace + '/' + host.method);
    assert.equal(client.id, host.id);
  }
  assert.equal(REMOTE_PACKAGE, 'dsh-remote-workspace');
});

test('CRUD wire args: listHosts has none; saveHost/deleteHost carry id (+patch) and revision', () => {
  const host = (endpoint) => HOST_TYPERT_CONTRIBUTION.invocations.find((d) => d.namespace + '/' + d.method === endpoint);
  const client = (endpoint) => CLIENT_TYPERT_REMOTE.descriptors.find((d) => d.namespace + '/' + d.method === endpoint);
  const assertWires = (endpoint, wires) => {
    for (const side of [host(endpoint), client(endpoint)]) {
      assert.deepEqual(side.parameters.map((p) => p.wire), wires);
      assert.ok(side.parameters.every((p) => p.source === 'json'));
    }
  };
  assertWires(TEST_CONNECTION_ENDPOINT, ['cfg']);
  assertWires(LIST_HOSTS_ENDPOINT, []);
  assertWires(SAVE_HOST_ENDPOINT, ['id', 'patch', 'revision']);
  assertWires(DELETE_HOST_ENDPOINT, ['id', 'revision']);
  assertWires(SAVE_FOLDER_ENDPOINT, ['id', 'patch', 'revision']);
  assertWires(DELETE_FOLDER_ENDPOINT, ['id', 'revision']);
  assertWires(MOVE_NODE_ENDPOINT, ['kind', 'id', 'parentId', 'revision']);
  assertWires(WORKSPACE_INFO_ENDPOINT, ['workspacePath']);
  assertWires(READ_REMOTE_TEXT_ENDPOINT, ['hostId', 'remotePath', 'offset', 'limit']);
  // Browse endpoints are positional (hostId first, path/remotePath second)
  assertWires(LIST_REMOTE_DIR_ENDPOINT, ['hostId', 'path']);
  assertWires(SEARCH_REMOTE_FILES_ENDPOINT, ['hostId', 'path', 'query']);
  assertWires(STAT_REMOTE_ENDPOINT, ['hostId', 'path']);
  assertWires(RESOLVE_REMOTE_HOME_ENDPOINT, ['hostId']);
  assertWires(CREATE_PLACEHOLDER_ENDPOINT, ['hostId', 'remotePath']);
  assertWires(TRUST_HOST_KEY_ENDPOINT, ['hostId', 'rawKeyBase64', 'fingerprint', 'trustPrompt']);
  // scanSshConfig takes no wire arguments (read-only local discovery).
  assertWires(SCAN_SSH_CONFIG_ENDPOINT, []);
  // workspacePresence takes no wire arguments; the host owns the mapping.
  assertWires(WORKSPACE_PRESENCE_ENDPOINT, []);
  // workspaceHosts is the same mapping without probing (sidebar identity).
  assertWires(WORKSPACE_HOSTS_ENDPOINT, []);
  // hostWorkspaces takes the host id and returns its placeholder workspaces.
  assertWires(HOST_WORKSPACES_ENDPOINT, ['hostId']);
  // checkUpdate takes no wire arguments; the host owns the GitHub read and cache.
  assertWires(CHECK_UPDATE_ENDPOINT, []);
});

test('host descriptors use src-json codecs (no bundle validation)', () => {
  const d = HOST_TYPERT_CONTRIBUTION.invocations[0];
  assert.equal(d.parameters[0].codec.mode, 'src-json');
  assert.equal(d.result.mode, 'src-json');
});

test('wire args align: cfg with source json on both sides', () => {
  const host = HOST_TYPERT_CONTRIBUTION.invocations[0];
  const client = CLIENT_TYPERT_REMOTE.descriptors[0];
  assert.equal(host.parameters.length, 1);
  assert.equal(client.parameters.length, 1);
  assert.equal(host.parameters[0].wire, 'cfg');
  assert.equal(client.parameters[0].wire, 'cfg');
  assert.equal(host.parameters[0].source, 'json');
  assert.equal(client.parameters[0].source, 'json');
  assert.equal(host.invocation.kind, 'direct');
  assert.equal(client.invocation.kind, 'direct');
});

test('shape checker rejects bad contributions (guards regression)', () => {
  const dup = {
    package: 'x', face: 'host', schemas: [], model: undefined,
    invocations: [
      { id: 'x#n/m', service: 's', namespace: 'n', method: 'm', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'src-json' } },
      { id: 'x#n/m2', service: 's', namespace: 'n', method: 'm', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'src-json' } },
    ],
  };
  assert.throws(() => assertContributionShape(dup), /repeats/);

  const nonStrictClient = {
    package: 'x', descriptors: [
      { id: 'x#n/m', service: 's', namespace: 'n', method: 'm', invocation: { kind: 'direct' }, parameters: [], result: { mode: 'src-json' } },
    ],
  };
  assert.throws(() => assertContributionShape(nonStrictClient), /must be strict/);

  const badWire = {
    package: 'x', face: 'host', schemas: [], model: undefined,
    invocations: [
      { id: 'x#n/m', service: 's', namespace: 'n', method: 'm', invocation: { kind: 'direct' }, parameters: [{ name: 'a', wire: '..', source: 'json', codec: { mode: 'src-json' } }], result: { mode: 'src-json' } },
    ],
  };
  assert.throws(() => assertContributionShape(badWire), /wire field/);
});
