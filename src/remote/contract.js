// dsh-remote-workspace — Typert remote contribution for the SSH host editor.
// The official settings wire (api.settings.*) is NOT exposed to configuration
// clients for plugin namespaces (hard whitelist in dsh-host-apiproxy/lib/
// index.js:888 WEB_SETTINGS_NAMESPACES), so ALL host-editor RPC —
// testConnection AND the CRUD listHosts/saveHost/deleteHost — rides this
// self-built Typert remote:
//   host:   SshRemoteService (ctx.ssh) + ctx.typert.register(HOST_TYPERT_CONTRIBUTION)
//   client: ctx.remote.$mount(CLIENT_TYPERT_REMOTE) then ctx.remote.ssh.*
// The host gateway (dsh-api-gateway/lib/index.js) resolves strict descriptors
// from ctx.typert.local, validates the receiver's typertRemote binding, and
// invokes ctx.get(service).<method>(...).
//
// Codec asymmetry is intentional and documented:
//   - Host side uses { mode: 'src-json' } codecs (no validation in the bundle;
//     ssh-core + hosts-model.validateHostConfig + the settings schema do the
//     real validation).
//   - Client side MUST use { mode: 'strict' } codecs (dsh-api-gateway client
//     rejects src-json at $mount). DSH 0.2's client runtime requires a real
//     Zod `create()` factory on every strict codec (it composes the parameter
//     object with z.strictObject), so the passthrough uses z.any(): values are
//     already validated host-side and the gateway re-asserts JSON-safety.
// This module is pure data + a shape checker; it imports Zod only to build the
// client codecs, and client.js inlines the same descriptor objects.
import { z } from 'zod';

export const REMOTE_PACKAGE = 'dsh-remote-workspace';
export const REMOTE_SERVICE = 'ssh';
export const REMOTE_NAMESPACE = 'ssh';
export const TEST_CONNECTION_METHOD = 'testConnection';
export const TEST_CONNECTION_ENDPOINT = REMOTE_NAMESPACE + '/' + TEST_CONNECTION_METHOD;
export const LIST_HOSTS_METHOD = 'listHosts';
export const LIST_HOSTS_ENDPOINT = REMOTE_NAMESPACE + '/' + LIST_HOSTS_METHOD;
export const SAVE_HOST_METHOD = 'saveHost';
export const SAVE_HOST_ENDPOINT = REMOTE_NAMESPACE + '/' + SAVE_HOST_METHOD;
export const DELETE_HOST_METHOD = 'deleteHost';
export const DELETE_HOST_ENDPOINT = REMOTE_NAMESPACE + '/' + DELETE_HOST_METHOD;
// Connection-tree folders: nested groups of hosts.
export const SAVE_FOLDER_METHOD = 'saveFolder';
export const SAVE_FOLDER_ENDPOINT = REMOTE_NAMESPACE + '/' + SAVE_FOLDER_METHOD;
export const DELETE_FOLDER_METHOD = 'deleteFolder';
export const DELETE_FOLDER_ENDPOINT = REMOTE_NAMESPACE + '/' + DELETE_FOLDER_METHOD;
export const MOVE_NODE_METHOD = 'moveNode';
export const MOVE_NODE_ENDPOINT = REMOTE_NAMESPACE + '/' + MOVE_NODE_METHOD;
// Right-sidebar remote file tab: workspace path → remote coordinates, and one
// page of remote text for the read-only preview.
export const WORKSPACE_INFO_METHOD = 'workspaceInfo';
export const WORKSPACE_INFO_ENDPOINT = REMOTE_NAMESPACE + '/' + WORKSPACE_INFO_METHOD;
export const READ_REMOTE_TEXT_METHOD = 'readRemoteText';
export const READ_REMOTE_TEXT_ENDPOINT = REMOTE_NAMESPACE + '/' + READ_REMOTE_TEXT_METHOD;
// Remote directory browsing + placeholder creation (remote workspace flow).
export const LIST_REMOTE_DIR_METHOD = 'listRemoteDir';
export const LIST_REMOTE_DIR_ENDPOINT = REMOTE_NAMESPACE + '/' + LIST_REMOTE_DIR_METHOD;
export const SEARCH_REMOTE_FILES_METHOD = 'searchRemoteFiles';
export const SEARCH_REMOTE_FILES_ENDPOINT = REMOTE_NAMESPACE + '/' + SEARCH_REMOTE_FILES_METHOD;
export const STAT_REMOTE_METHOD = 'statRemote';
export const STAT_REMOTE_ENDPOINT = REMOTE_NAMESPACE + '/' + STAT_REMOTE_METHOD;
export const RENAME_REMOTE_PATH_METHOD = 'renameRemotePath';
export const RENAME_REMOTE_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + RENAME_REMOTE_PATH_METHOD;
export const MKDIR_REMOTE_PATH_METHOD = 'mkdirRemotePath';
export const MKDIR_REMOTE_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + MKDIR_REMOTE_PATH_METHOD;
export const CREATE_REMOTE_FILE_METHOD = 'createRemoteFile';
export const CREATE_REMOTE_FILE_ENDPOINT = REMOTE_NAMESPACE + '/' + CREATE_REMOTE_FILE_METHOD;
export const DELETE_REMOTE_PATHS_METHOD = 'deleteRemotePaths';
export const DELETE_REMOTE_PATHS_ENDPOINT = REMOTE_NAMESPACE + '/' + DELETE_REMOTE_PATHS_METHOD;
export const COPY_REMOTE_PATHS_METHOD = 'copyRemotePaths';
export const COPY_REMOTE_PATHS_ENDPOINT = REMOTE_NAMESPACE + '/' + COPY_REMOTE_PATHS_METHOD;
export const DUPLICATE_REMOTE_PATH_METHOD = 'duplicateRemotePath';
export const DUPLICATE_REMOTE_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + DUPLICATE_REMOTE_PATH_METHOD;
export const CHECKSUM_REMOTE_PATH_METHOD = 'checksumRemotePath';
export const CHECKSUM_REMOTE_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + CHECKSUM_REMOTE_PATH_METHOD;
export const WRITE_REMOTE_TEXT_METHOD = 'writeRemoteText';
export const WRITE_REMOTE_TEXT_ENDPOINT = REMOTE_NAMESPACE + '/' + WRITE_REMOTE_TEXT_METHOD;
export const LIST_REMOTE_ARCHIVE_METHOD = 'listRemoteArchive';
export const LIST_REMOTE_ARCHIVE_ENDPOINT = REMOTE_NAMESPACE + '/' + LIST_REMOTE_ARCHIVE_METHOD;
export const COMPARE_REMOTE_DIRS_METHOD = 'compareRemoteDirs';
export const COMPARE_REMOTE_DIRS_ENDPOINT = REMOTE_NAMESPACE + '/' + COMPARE_REMOTE_DIRS_METHOD;
export const SYNC_REMOTE_DIRS_METHOD = 'syncRemoteDirs';
export const SYNC_REMOTE_DIRS_ENDPOINT = REMOTE_NAMESPACE + '/' + SYNC_REMOTE_DIRS_METHOD;
export const OPEN_REMOTE_TERMINAL_METHOD = 'openRemoteTerminal';
export const OPEN_REMOTE_TERMINAL_ENDPOINT = REMOTE_NAMESPACE + '/' + OPEN_REMOTE_TERMINAL_METHOD;
export const SEARCH_REMOTE_CONTENT_METHOD = 'searchRemoteContent';
export const SEARCH_REMOTE_CONTENT_ENDPOINT = REMOTE_NAMESPACE + '/' + SEARCH_REMOTE_CONTENT_METHOD;
export const SYNC_LOCAL_REMOTE_METHOD = 'syncLocalRemote';
export const SYNC_LOCAL_REMOTE_ENDPOINT = REMOTE_NAMESPACE + '/' + SYNC_LOCAL_REMOTE_METHOD;
export const CHMOD_REMOTE_PATH_METHOD = 'chmodRemotePath';
export const CHMOD_REMOTE_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + CHMOD_REMOTE_PATH_METHOD;
export const CHOWN_REMOTE_PATH_METHOD = 'chownRemotePath';
export const CHOWN_REMOTE_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + CHOWN_REMOTE_PATH_METHOD;
export const COMPRESS_REMOTE_PATH_METHOD = 'compressRemotePath';
export const COMPRESS_REMOTE_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + COMPRESS_REMOTE_PATH_METHOD;
export const EXTRACT_REMOTE_ARCHIVE_METHOD = 'extractRemoteArchive';
export const EXTRACT_REMOTE_ARCHIVE_ENDPOINT = REMOTE_NAMESPACE + '/' + EXTRACT_REMOTE_ARCHIVE_METHOD;
export const CANCEL_REMOTE_OPERATION_METHOD = 'cancelRemoteOperation';
export const CANCEL_REMOTE_OPERATION_ENDPOINT = REMOTE_NAMESPACE + '/' + CANCEL_REMOTE_OPERATION_METHOD;
export const PROBE_REMOTE_CAPABILITIES_METHOD = 'probeRemoteCapabilities';
export const PROBE_REMOTE_CAPABILITIES_ENDPOINT = REMOTE_NAMESPACE + '/' + PROBE_REMOTE_CAPABILITIES_METHOD;
export const RESOLVE_REMOTE_HOME_METHOD = 'resolveRemoteHome';
export const RESOLVE_REMOTE_HOME_ENDPOINT = REMOTE_NAMESPACE + '/' + RESOLVE_REMOTE_HOME_METHOD;
export const CREATE_PLACEHOLDER_METHOD = 'createPlaceholder';
export const CREATE_PLACEHOLDER_ENDPOINT = REMOTE_NAMESPACE + '/' + CREATE_PLACEHOLDER_METHOD;
// TOFU trust-save: append the user-confirmed host public key to known_hosts.
export const TRUST_HOST_KEY_METHOD = 'trustHostKey';
export const TRUST_HOST_KEY_ENDPOINT = REMOTE_NAMESPACE + '/' + TRUST_HOST_KEY_METHOD;
// Import existing hosts from the local OpenSSH client config (~/.ssh/config).
export const SCAN_SSH_CONFIG_METHOD = 'scanSshConfig';
export const SCAN_SSH_CONFIG_ENDPOINT = REMOTE_NAMESPACE + '/' + SCAN_SSH_CONFIG_METHOD;
// Sidebar presence dots: which placeholder workspaces point at which host, and
// whether that host answers right now (cached host-side, so polling is cheap).
export const WORKSPACE_PRESENCE_METHOD = 'workspacePresence';
export const WORKSPACE_PRESENCE_ENDPOINT = REMOTE_NAMESPACE + '/' + WORKSPACE_PRESENCE_METHOD;
// Sidebar identity (server icon + host chip): which placeholder workspaces are
// remote and on which host. Registry + stored hosts only, no SSH dial, so the
// rows can be decorated before workspacePresence finishes probing.
export const WORKSPACE_HOSTS_METHOD = 'workspaceHosts';
export const WORKSPACE_HOSTS_ENDPOINT = REMOTE_NAMESPACE + '/' + WORKSPACE_HOSTS_METHOD;
export const HOST_WORKSPACES_METHOD = 'hostWorkspaces';
export const HOST_WORKSPACES_ENDPOINT = REMOTE_NAMESPACE + '/' + HOST_WORKSPACES_METHOD;
// Update check: the highest stable tag in the GitHub repo versus package.json.
export const CHECK_UPDATE_METHOD = 'checkUpdate';
export const CHECK_UPDATE_ENDPOINT = REMOTE_NAMESPACE + '/' + CHECK_UPDATE_METHOD;
// Local file links in a remote conversation: inspect/list this machine's
// directories without going through SSH or SFTP.
export const INSPECT_LOCAL_PATH_METHOD = 'inspectLocalPath';
export const INSPECT_LOCAL_PATH_ENDPOINT = REMOTE_NAMESPACE + '/' + INSPECT_LOCAL_PATH_METHOD;
export const LIST_LOCAL_DIRECTORY_METHOD = 'listLocalDirectory';
export const LIST_LOCAL_DIRECTORY_ENDPOINT = REMOTE_NAMESPACE + '/' + LIST_LOCAL_DIRECTORY_METHOD;

const SRC_JSON = { mode: 'src-json' };

/**
 * Identity codec satisfying the DSH 0.2 strict-codec contract. The client
 * runtime requires `create()` returning a real Zod schema (it composes the
 * parameter object with `z.strictObject`), so a plain `{ parse }` object is no
 * longer enough. Values are already validated host-side, hence z.any().
 */
function passthroughSchema(typeSymbol) {
  return {
    mode: 'strict',
    typeSymbol,
    jsonSchema: {},
    create: () => z.any(),
  };
}

/** One remote method descriptor, parameterized by codec style. */
function descriptor(client, method, parameters, resultType) {
  return {
    id: REMOTE_PACKAGE + '#' + REMOTE_NAMESPACE + '/' + method,
    service: REMOTE_SERVICE,
    namespace: REMOTE_NAMESPACE,
    method,
    invocation: { kind: 'direct' },
    parameters: parameters.map((name) => ({
      name,
      wire: name,
      source: 'json',
      codec: client ? passthroughSchema('dsh-remote-workspace#' + name) : SRC_JSON,
    })),
    result: client ? passthroughSchema('dsh-remote-workspace#' + resultType) : SRC_JSON,
  };
}

function testConnectionDescriptor(client) {
  return descriptor(client, TEST_CONNECTION_METHOD, ['cfg'], 'TestConnectionResult');
}

function listHostsDescriptor(client) {
  return descriptor(client, LIST_HOSTS_METHOD, [], 'ListHostsResult');
}

// revision is an optional (src-json host side) optimistic-concurrency guard:
// the client echoes the listHosts revision and the host passes it to
// settings.mutate as expectedRevision; a stale one rejects with
// SETTINGS_CONFLICT and the client prompts a refresh.
function saveHostDescriptor(client) {
  return descriptor(client, SAVE_HOST_METHOD, ['id', 'patch', 'revision'], 'SaveHostResult');
}

function deleteHostDescriptor(client) {
  return descriptor(client, DELETE_HOST_METHOD, ['id', 'revision'], 'DeleteHostResult');
}

// Folder CRUD + node moves. parentId '' means the root level.
function saveFolderDescriptor(client) {
  return descriptor(client, SAVE_FOLDER_METHOD, ['id', 'patch', 'revision'], 'SaveFolderResult');
}

function deleteFolderDescriptor(client) {
  return descriptor(client, DELETE_FOLDER_METHOD, ['id', 'revision'], 'DeleteFolderResult');
}

function moveNodeDescriptor(client) {
  return descriptor(client, MOVE_NODE_METHOD, ['kind', 'id', 'parentId', 'revision'], 'MoveNodeResult');
}

function workspaceInfoDescriptor(client) {
  return descriptor(client, WORKSPACE_INFO_METHOD, ['workspacePath'], 'WorkspaceInfoResult');
}

function readRemoteTextDescriptor(client) {
  return descriptor(client, READ_REMOTE_TEXT_METHOD, ['hostId', 'remotePath', 'offset', 'limit'], 'ReadRemoteTextResult');
}

// Browse endpoints: positional wire args (Typert dispatch order); all returned
// values are JSON-safe (entries are {name,type,size?,mtime?}).
function listRemoteDirDescriptor(client) {
  return descriptor(client, LIST_REMOTE_DIR_METHOD, ['hostId', 'path'], 'ListRemoteDirResult');
}

function searchRemoteFilesDescriptor(client) {
  return descriptor(client, SEARCH_REMOTE_FILES_METHOD, ['hostId', 'path', 'query'], 'SearchRemoteFilesResult');
}

function statRemoteDescriptor(client) {
  return descriptor(client, STAT_REMOTE_METHOD, ['hostId', 'path'], 'StatRemoteResult');
}

function mkdirRemotePathDescriptor(client) {
  return descriptor(client, MKDIR_REMOTE_PATH_METHOD, ['hostId', 'parent', 'name'], 'MkdirRemotePathResult');
}
function createRemoteFileDescriptor(client) {
  return descriptor(client, CREATE_REMOTE_FILE_METHOD, ['hostId', 'parent', 'name'], 'CreateRemoteFileResult');
}
function deleteRemotePathsDescriptor(client) {
  return descriptor(client, DELETE_REMOTE_PATHS_METHOD, ['hostId', 'paths'], 'DeleteRemotePathsResult');
}
function copyRemotePathsDescriptor(client) {
  // The 4th parameter is either a boolean (move) or an options object
  // { move, exclusive|noOverwrite|deliver, name }: the object form lets the UI
  // request exclusive delivery (skip the target listing, reject a same-name
  // target server-side) without adding a wire parameter, so the strict Typert
  // descriptor stays backward compatible.
  return descriptor(client, COPY_REMOTE_PATHS_METHOD, ['hostId', 'paths', 'destDir', 'move'], 'CopyRemotePathsResult');
}
function duplicateRemotePathDescriptor(client) {
  return descriptor(client, DUPLICATE_REMOTE_PATH_METHOD, ['hostId', 'path'], 'DuplicateRemotePathResult');
}
function checksumRemotePathDescriptor(client) {
  return descriptor(client, CHECKSUM_REMOTE_PATH_METHOD, ['hostId', 'path'], 'ChecksumRemotePathResult');
}
function writeRemoteTextDescriptor(client) {
  return descriptor(client, WRITE_REMOTE_TEXT_METHOD, ['hostId', 'path', 'content', 'expectedMtime', 'expectedSize'], 'WriteRemoteTextResult');
}
function listRemoteArchiveDescriptor(client) {
  return descriptor(client, LIST_REMOTE_ARCHIVE_METHOD, ['hostId', 'path'], 'ListRemoteArchiveResult');
}
function compareRemoteDirsDescriptor(client) {
  return descriptor(client, COMPARE_REMOTE_DIRS_METHOD, ['hostId', 'left', 'right'], 'CompareRemoteDirsResult');
}
function syncRemoteDirsDescriptor(client) {
  return descriptor(client, SYNC_REMOTE_DIRS_METHOD, ['hostId', 'source', 'target', 'deleteExtra'], 'SyncRemoteDirsResult');
}
function openRemoteTerminalDescriptor(client) {
  return descriptor(client, OPEN_REMOTE_TERMINAL_METHOD, ['sessionId', 'hostId', 'remotePath'], 'OpenRemoteTerminalResult');
}
function searchRemoteContentDescriptor(client) {
  return descriptor(client, SEARCH_REMOTE_CONTENT_METHOD, ['hostId', 'basePath', 'query', 'maxResults'], 'SearchRemoteContentResult');
}
function syncLocalRemoteDescriptor(client) {
  return descriptor(client, SYNC_LOCAL_REMOTE_METHOD, ['hostId', 'remotePath', 'localPath', 'direction'], 'SyncLocalRemoteResult');
}

function renameRemotePathDescriptor(client) {
  return descriptor(client, RENAME_REMOTE_PATH_METHOD, ['hostId', 'path', 'newName'], 'RenameRemotePathResult');
}
function chmodRemotePathDescriptor(client) {
  return descriptor(client, CHMOD_REMOTE_PATH_METHOD, ['hostId', 'path', 'mode'], 'ChmodRemotePathResult');
}
function chownRemotePathDescriptor(client) {
  return descriptor(client, CHOWN_REMOTE_PATH_METHOD, ['hostId', 'path', 'owner', 'group'], 'ChownRemotePathResult');
}
function compressRemotePathDescriptor(client) {
  return descriptor(client, COMPRESS_REMOTE_PATH_METHOD, ['hostId', 'path', 'format', 'operationId'], 'CompressRemotePathResult');
}
function extractRemoteArchiveDescriptor(client) {
  return descriptor(client, EXTRACT_REMOTE_ARCHIVE_METHOD, ['hostId', 'path', 'operationId'], 'ExtractRemoteArchiveResult');
}
function cancelRemoteOperationDescriptor(client) {
  return descriptor(client, CANCEL_REMOTE_OPERATION_METHOD, ['operationId'], 'CancelRemoteOperationResult');
}
function probeRemoteCapabilitiesDescriptor(client) {
  return descriptor(client, PROBE_REMOTE_CAPABILITIES_METHOD, ['hostId', 'refresh'], 'RemoteCapabilitiesResult');
}

function resolveRemoteHomeDescriptor(client) {
  return descriptor(client, RESOLVE_REMOTE_HOME_METHOD, ['hostId'], 'ResolveRemoteHomeResult');
}

function createPlaceholderDescriptor(client) {
  return descriptor(client, CREATE_PLACEHOLDER_METHOD, ['hostId', 'remotePath'], 'CreatePlaceholderResult');
}

// trustPrompt binds a test confirmation to the endpoint the host probed.
// Saved-host browsing passes null and uses the stored HostConfig.
function trustHostKeyDescriptor(client) {
  return descriptor(client, TRUST_HOST_KEY_METHOD, ['hostId', 'rawKeyBase64', 'fingerprint', 'trustPrompt'], 'TrustHostKeyResult');
}

// scanSshConfig(): read-only discovery of hosts in ~/.ssh/config (+ config.d/Include).
function scanSshConfigDescriptor(client) {
  return descriptor(client, SCAN_SSH_CONFIG_METHOD, [], 'ScanSshConfigResult');
}

// workspacePresence(): placeholder workspace → host → live reachability, for the
// sidebar online/offline dot. No wire arguments: the host owns the mapping through
// the workspace registry and probes each host at most once per TTL.
function workspacePresenceDescriptor(client) {
  return descriptor(client, WORKSPACE_PRESENCE_METHOD, [], 'WorkspacePresenceResult');
}

// workspaceHosts(): the same placeholder-workspace mapping as workspacePresence,
// without probing: it backs the sidebar icon/host chip so a row already renders
// as remote before the reachability round-trip lands. No wire arguments.
function workspaceHostsDescriptor(client) {
  return descriptor(client, WORKSPACE_HOSTS_METHOD, [], 'WorkspaceHostsResult');
}

// hostWorkspaces(hostId): the placeholder workspaces bound to one host, used by
// the delete-confirmation dialog. Read-only and local (no SSH probe): removing a
// host must not delete workspace records or remote files.
function hostWorkspacesDescriptor(client) {
  return descriptor(client, HOST_WORKSPACES_METHOD, ['hostId'], 'HostWorkspacesResult');
}

// checkUpdate(): the settings footer's version probe. No wire arguments;
// the host owns the GitHub tags read and the 6h cache.
function checkUpdateDescriptor(client) {
  return descriptor(client, CHECK_UPDATE_METHOD, [], 'CheckUpdateResult');
}

function inspectLocalPathDescriptor(client) {
  return descriptor(client, INSPECT_LOCAL_PATH_METHOD, ['path'], 'InspectLocalPathResult');
}

function listLocalDirectoryDescriptor(client) {
  return descriptor(client, LIST_LOCAL_DIRECTORY_METHOD, ['path'], 'ListLocalDirectoryResult');
}

/** Host-side contribution: ctx.typert.register(this) makes the gateway claim the /api/ssh/* endpoints. */
export const HOST_TYPERT_CONTRIBUTION = Object.freeze({
  package: REMOTE_PACKAGE,
  face: 'host',
  schemas: [],
  invocations: Object.freeze([
    Object.freeze(testConnectionDescriptor(false)),
    Object.freeze(listHostsDescriptor(false)),
    Object.freeze(saveHostDescriptor(false)),
    Object.freeze(deleteHostDescriptor(false)),
    Object.freeze(saveFolderDescriptor(false)),
    Object.freeze(deleteFolderDescriptor(false)),
    Object.freeze(moveNodeDescriptor(false)),
    Object.freeze(workspaceInfoDescriptor(false)),
    Object.freeze(readRemoteTextDescriptor(false)),
    Object.freeze(listRemoteDirDescriptor(false)),
    Object.freeze(searchRemoteFilesDescriptor(false)),
    Object.freeze(statRemoteDescriptor(false)),
    Object.freeze(mkdirRemotePathDescriptor(false)),
    Object.freeze(createRemoteFileDescriptor(false)),
    Object.freeze(deleteRemotePathsDescriptor(false)),
    Object.freeze(copyRemotePathsDescriptor(false)),
    Object.freeze(duplicateRemotePathDescriptor(false)),
    Object.freeze(checksumRemotePathDescriptor(false)),
    Object.freeze(writeRemoteTextDescriptor(false)),
    Object.freeze(listRemoteArchiveDescriptor(false)),
    Object.freeze(compareRemoteDirsDescriptor(false)),
    Object.freeze(syncRemoteDirsDescriptor(false)),
    Object.freeze(openRemoteTerminalDescriptor(false)),
    Object.freeze(searchRemoteContentDescriptor(false)),
    Object.freeze(syncLocalRemoteDescriptor(false)),
    Object.freeze(renameRemotePathDescriptor(false)),
    Object.freeze(chmodRemotePathDescriptor(false)),
    Object.freeze(chownRemotePathDescriptor(false)),
    Object.freeze(compressRemotePathDescriptor(false)),
    Object.freeze(extractRemoteArchiveDescriptor(false)),
    Object.freeze(cancelRemoteOperationDescriptor(false)),
    Object.freeze(probeRemoteCapabilitiesDescriptor(false)),
    Object.freeze(resolveRemoteHomeDescriptor(false)),
    Object.freeze(createPlaceholderDescriptor(false)),
    Object.freeze(trustHostKeyDescriptor(false)),
    Object.freeze(scanSshConfigDescriptor(false)),
    Object.freeze(workspacePresenceDescriptor(false)),
    Object.freeze(workspaceHostsDescriptor(false)),
    Object.freeze(hostWorkspacesDescriptor(false)),
    Object.freeze(checkUpdateDescriptor(false)),
    Object.freeze(inspectLocalPathDescriptor(false)),
    Object.freeze(listLocalDirectoryDescriptor(false)),
  ]),
  model: undefined,
});

/** Client-side contribution: ctx.remote.$mount(this) installs ctx.remote.ssh.* methods. */
export const CLIENT_TYPERT_REMOTE = Object.freeze({
  package: REMOTE_PACKAGE,
  descriptors: Object.freeze([
    Object.freeze(testConnectionDescriptor(true)),
    Object.freeze(listHostsDescriptor(true)),
    Object.freeze(saveHostDescriptor(true)),
    Object.freeze(deleteHostDescriptor(true)),
    Object.freeze(saveFolderDescriptor(true)),
    Object.freeze(deleteFolderDescriptor(true)),
    Object.freeze(moveNodeDescriptor(true)),
    Object.freeze(workspaceInfoDescriptor(true)),
    Object.freeze(readRemoteTextDescriptor(true)),
    Object.freeze(listRemoteDirDescriptor(true)),
    Object.freeze(searchRemoteFilesDescriptor(true)),
    Object.freeze(statRemoteDescriptor(true)),
    Object.freeze(mkdirRemotePathDescriptor(true)),
    Object.freeze(createRemoteFileDescriptor(true)),
    Object.freeze(deleteRemotePathsDescriptor(true)),
    Object.freeze(copyRemotePathsDescriptor(true)),
    Object.freeze(duplicateRemotePathDescriptor(true)),
    Object.freeze(checksumRemotePathDescriptor(true)),
    Object.freeze(writeRemoteTextDescriptor(true)),
    Object.freeze(listRemoteArchiveDescriptor(true)),
    Object.freeze(compareRemoteDirsDescriptor(true)),
    Object.freeze(syncRemoteDirsDescriptor(true)),
    Object.freeze(openRemoteTerminalDescriptor(true)),
    Object.freeze(searchRemoteContentDescriptor(true)),
    Object.freeze(syncLocalRemoteDescriptor(true)),
    Object.freeze(renameRemotePathDescriptor(true)),
    Object.freeze(chmodRemotePathDescriptor(true)),
    Object.freeze(chownRemotePathDescriptor(true)),
    Object.freeze(compressRemotePathDescriptor(true)),
    Object.freeze(extractRemoteArchiveDescriptor(true)),
    Object.freeze(cancelRemoteOperationDescriptor(true)),
    Object.freeze(probeRemoteCapabilitiesDescriptor(true)),
    Object.freeze(resolveRemoteHomeDescriptor(true)),
    Object.freeze(createPlaceholderDescriptor(true)),
    Object.freeze(trustHostKeyDescriptor(true)),
    Object.freeze(scanSshConfigDescriptor(true)),
    Object.freeze(workspacePresenceDescriptor(true)),
    Object.freeze(workspaceHostsDescriptor(true)),
    Object.freeze(hostWorkspacesDescriptor(true)),
    Object.freeze(checkUpdateDescriptor(true)),
    Object.freeze(inspectLocalPathDescriptor(true)),
    Object.freeze(listLocalDirectoryDescriptor(true)),
  ]),
});

/**
 * Structural checker mirroring dsh-typert-registry/lib/index.js validateInvocation
 * + the client-side strict-codec rule (dsh-api-gateway/lib/client.js
 * requireStrictCodec). Throws on the first violation; used by unit tests and
 * by src/remote.js before registering.
 */
export function assertContributionShape(contribution) {
  if (!contribution || typeof contribution !== 'object') throw new Error('typert contribution must be an object');
  const isHost = contribution.face === 'host' || Array.isArray(contribution.invocations);
  const list = isHost ? contribution.invocations : contribution.descriptors;
  if (!Array.isArray(list) || list.length === 0) throw new Error('typert contribution needs invocations/descriptors');
  const segment = (subject, value) => {
    if (typeof value !== 'string' || value.length === 0 || value.includes('#')) {
      throw new Error('typert: invalid ' + subject + ' ' + JSON.stringify(value));
    }
  };
  // validateInvocation (dsh-typert-registry/lib/index.js:510) requires only a
  // NONEMPTY id — generated ids are '<package>#<ns>/<method>' and legally carry '#'.
  const nonempty = (subject, value) => {
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error('typert: invalid ' + subject + ' ' + JSON.stringify(value));
    }
  };
  const wireName = (subject, value) => {
    if (typeof value !== 'string' || value === '.' || value === '..' || !/^[A-Za-z0-9_$.-]+$/.test(value)) {
      throw new Error('typert: invalid ' + subject + ' ' + JSON.stringify(value));
    }
  };
  const codec = (codec, subject, requireStrict) => {
    if (!codec || typeof codec !== 'object') throw new Error('typert: ' + subject + ' has no codec');
    if (codec.mode === 'src-json') {
      if (requireStrict) throw new Error('typert: ' + subject + ' client codec must be strict');
      return;
    }
    if (codec.mode !== 'strict') throw new Error('typert: ' + subject + ' has unknown codec mode');
    if (typeof codec.typeSymbol !== 'string' || codec.typeSymbol.length === 0) throw new Error('typert: ' + subject + ' strict codec needs typeSymbol');
    if (typeof codec.create !== 'function') throw new Error('typert: ' + subject + ' strict codec has no create() factory');
  };
  const endpoints = new Set();
  const ids = new Set();
  for (const d of list) {
    nonempty('invocation id', d.id);
    segment('invocation service key', d.service);
    wireName('invocation namespace', d.namespace);
    wireName('invocation method', d.method);
    const endpoint = d.namespace + '/' + d.method;
    if (endpoints.has(endpoint)) throw new Error('typert: endpoint "' + endpoint + '" repeats');
    if (ids.has(d.id)) throw new Error('typert: invocation id "' + d.id + '" repeats');
    endpoints.add(endpoint);
    ids.add(d.id);
    if (d.invocation && d.invocation.kind !== 'direct' && d.invocation.kind !== 'context') {
      throw new Error('typert: invocation "' + d.id + '" has invalid invocation kind');
    }
    codec(d.result, d.id + ' result', isHost ? false : true);
    const wires = new Set();
    if (Array.isArray(d.parameters)) {
      for (const p of d.parameters) {
        wireName('parameter name', p.name);
        wireName('parameter wire field', p.wire);
        if (wires.has(p.wire)) throw new Error('typert: invocation "' + d.id + '" repeats wire field "' + p.wire + '"');
        wires.add(p.wire);
        if (p.source === 'lookup') {
          if (!p.lookup) throw new Error('typert: invocation "' + d.id + '" lookup parameter has no lookup key');
          segment('lookup key', p.lookup);
        } else if (p.lookup !== undefined) {
          throw new Error('typert: invocation "' + d.id + '" JSON parameter declares a lookup key');
        }
        codec(p.codec, d.id + ' parameter ' + p.name, isHost ? false : true);
      }
    }
    if (d.cancellation !== undefined && (!d.cancellation || d.cancellation.parameter !== 'signal')) {
      throw new Error('typert: invocation "' + d.id + '" cancellation must be "signal"');
    }
  }
  return true;
}

/** True when a client descriptor carries strict codecs everywhere (used by tests). */
export function allClientCodecsStrict(descriptors) {
  return descriptors.every((d) => {
    const ok = (c) => c && c.mode === 'strict' && typeof c.create === 'function' && typeof c.typeSymbol === 'string' && c.typeSymbol.length > 0;
    return ok(d.result) && d.parameters.every((p) => ok(p.codec)) && (d.invocation.kind !== 'context' || ok(d.invocation.codec));
  });
}

/**
 * Unwrap a gateway response: dsh-api-gateway wraps every host method return value as
 *   { ok: true, value } (success) / { ok: false, error } (business failure)
 * (lib/index.js:123-131 invokeRpc; lib/client.js:258-265 client invoke). Every
 * ctx.remote.ssh.* promise on the client resolves to this shape — a bare value (e.g.
 * resolveRemoteHome's string) never reaches the UI directly and must go through this
 * helper. Returns value on ok; null on failure/non-shape (the error is not lost; it
 * flows through remoteResponseError). Kept in sync with the inline copy in client.js.
 */
export function unwrapRemoteResponse(response) {
  return response && typeof response === 'object' && response.ok === true ? response.value : null;
}

/** Extract a displayable error message from a gateway failure response; fallback when none exists. */
export function remoteResponseError(response, fallback) {
  const err = response && typeof response === 'object' ? response : null;
  const msg = err && err.error && typeof err.error === 'object' && typeof err.error.message === 'string'
    ? err.error.message
    : '';
  return msg || fallback;
}

/**
 * Detect a missing directory-browsing capability. When the host-side composed
 * directory picker serves only the "native" capability, host.listDirectory /
 * host.createDirectory return
 *   { code: "directory-picker-unavailable",
 *     message: 'host.listDirectory needs the browse capability; the composed picker serves "native"',
 *     details: { capability: "native" } }
 * (dsh-host-apiproxy/lib/index.js:3174-3204); the client-side
 * ctx.uiWorkspace.listDirectory/createDirectory wrap them as DirectoryBrowseError
 * (err.rpcError carries that business code, err.message is prefixed
 * "directory browse failed:"). Matches the business code or the host message
 * "needs the browse capability" — the trigger for the native-dialog fallback.
 * Kept in sync with the inline copy in client.js.
 */
export function isBrowseCapabilityError(err) {
  if (!err || typeof err !== 'object') return false;
  const rpc = err.rpcError && typeof err.rpcError === 'object' ? err.rpcError : null;
  if (rpc && rpc.code === 'directory-picker-unavailable') return true;
  const rpcMsg = rpc && typeof rpc.message === 'string' ? rpc.message : '';
  const errMsg = typeof err.message === 'string' ? err.message : '';
  return rpcMsg.indexOf('needs the browse capability') !== -1
    || errMsg.indexOf('needs the browse capability') !== -1;
}
