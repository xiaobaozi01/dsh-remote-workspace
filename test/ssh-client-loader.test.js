import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSshClientCtor, setSshClientLoader, resetSshClientCache } from '../src/ssh/pool.js';

test('the ssh2 Client loader memoizes success, exposes a clear runtime error, and retries after failure', async () => {
  class FakeClient {}
  let calls = 0;
  resetSshClientCache();
  setSshClientLoader(async () => { calls += 1; return { Client: FakeClient }; });
  assert.equal(await loadSshClientCtor(), FakeClient);
  // Cached: a second call does not re-invoke the loader.
  assert.equal(await loadSshClientCtor(), FakeClient);
  assert.equal(calls, 1);

  resetSshClientCache();
  setSshClientLoader(async () => ({}));
  await assert.rejects(
    () => loadSshClientCtor(),
    (error) => error && error.stage === 'ssh-runtime' && /ssh2 Client is not loaded/.test(error.message),
  );

  // A failed load is not cached: the next call uses the new loader.
  setSshClientLoader(async () => ({ Client: FakeClient }));
  assert.equal(await loadSshClientCtor(), FakeClient);

  resetSshClientCache();
  setSshClientLoader(null);
});
