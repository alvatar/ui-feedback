import test from 'node:test';
import assert from 'node:assert/strict';
import { createThreadCache } from '../../lib/thread-cache.mjs';

test('late page and all-page reads cannot replace newer cached data', async () => {
  const calls = [];
  let session = 'one';
  const cache = createThreadCache('/first', {
    request(path) {
      const result = Promise.withResolvers();
      calls.push({ path, ...result });
      return result.promise;
    },
    session: () => session,
    changed() {},
  });
  const first = cache.refresh();
  const all = cache.refresh(true);
  assert.equal(cache.move('/second'), true);
  const second = cache.refresh();
  const local = { id: 2, page: '/second' };
  cache.apply(local.id, local.page, session, () => local);
  assert.deepEqual(calls.map(call => call.path), ['/threads?page=%2Ffirst', '/threads', '/threads?page=%2Fsecond']);
  calls[2].resolve([]);
  calls[0].resolve([{ id: 1, page: '/first' }]);
  calls[1].resolve([]);
  assert.deepEqual(await Promise.all([first, all, second]), [false, false, false]);
  assert.deepEqual(cache.current, [local]);
  assert.deepEqual(cache.all, [local]);

  const previous = cache.refresh(true);
  session = 'two';
  cache.reset();
  calls[3].resolve([local]);
  assert.equal(await previous, false);
  assert.deepEqual(cache.all, []);
});
