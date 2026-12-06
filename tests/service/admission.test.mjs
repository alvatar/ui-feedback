import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../../server/database.mjs';
import { peopleStore } from '../../server/people.mjs';
import { createRouter } from '../../server/routes.mjs';
import { threadStore } from '../../server/threads.mjs';
import { admin, joinUrl, pointAnchor } from '../support/service.mjs';

test('a session revoked while a request body is read cannot commit a mutation', async t => {
  for (const [method, suffix, body] of [
    ['POST', '', { page: '/', url: 'https://example.test/', anchor: pointAnchor('#note'), text: 'New' }],
    ['POST', '/1/comments', { text: 'Reply' }],
    ['POST', '/1/close', {}], ['POST', '/1/reopen', {}],
    ['DELETE', '/1/comments/1', {}], ['DELETE', '/1', {}],
  ]) {
    await t.test(`${method} /threads${suffix}`, async () => {
      const db = openDatabase(':memory:');
      try {
        const timestamp = () => '2026-03-04T05:06:07.000Z';
        const people = peopleStore(db, { adminToken: admin, joinUrl }, timestamp);
        const threads = threadStore(db, timestamp, people.recordUse);
        const charges = [];
        const router = createRouter({ people, threads, db, limit: (...args) => charges.push(args) });
        function call(path, method, token, bodyReader) {
          const url = new URL(path, 'https://example.test');
          return router({
            url: path, method, headers: {
              authorization: `Bearer ${token}`,
              ...(bodyReader && { 'transfer-encoding': 'chunked' }),
            },
            iterator: bodyReader,
          }, url);
        }
        const { session } = people.join(people.invite('pat').token, 'First device');
        const seed = { page: '/', url: 'https://example.test/', anchor: pointAnchor('#note'), text: 'Keep me' };
        const before = (await call('/threads', 'POST', session, async function* () {
          yield Buffer.from(JSON.stringify(seed));
        })).data;
        if (suffix === '/1/reopen') await call('/threads/1/close', 'POST', admin);
        const previous = (await call('/threads', 'GET', admin)).data;
        const reading = Promise.withResolvers();
        const resume = Promise.withResolvers();
        const pending = call('/threads' + suffix, method, session, async function* () {
          const json = JSON.stringify(body);
          yield Buffer.from(json.slice(0, 1));
          reading.resolve();
          await resume.promise;
          yield Buffer.from(json.slice(1));
        });
        await reading.promise;
        try {
          const device = people.list()[0].devices[0].id;
          assert.equal((await call(`/admin/devices/${device}`, 'DELETE', admin)).status, 200);
        } finally {
          resume.resolve();
        }
        await assert.rejects(pending, { status: 401, code: 'unauthorized' });
        assert.deepEqual((await call('/threads', 'GET', admin)).data, previous);
        assert.equal(before.id, 1);
        assert.deepEqual(charges, [['device:1:write', 30], ['device:1:write', 30]]);
      } finally {
        db.close();
      }
    });
  }
});
