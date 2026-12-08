import assert from 'node:assert/strict';
import test from 'node:test';
import { admin, fixture, pointAnchor } from '../support/service.mjs';

const draft = { page: '/review', url: 'https://example.test/review', anchor: pointAnchor('#save'), text: 'Save' };
const details = {
  state: 'Editing draft', location: { role: 'main', name: 'Workspace', heading: 'Draft' },
  snapshot: '<main><h1>Draft</h1><div id="save" data-ui-feedback-anchor=""></div></main>',
};
const at = '2026-03-04T05:06:07.000Z';

test('stores optional capture fields and validates their limits', async t => {
  const service = await fixture(t);
  const create = fields => service.request('/threads', { method: 'POST', token: admin, body: { ...draft, ...fields } });
  for (const fields of [
    { state: '' }, { state: ' padded' }, { state: '🦊'.repeat(201) }, { state: null },
    { location: [] }, { location: { heading: 'x'.repeat(201) } }, { location: { unknown: 'value' } },
    { snapshot: 123 }, { snapshot: '' }, { snapshot: 'é'.repeat(4096) + 'x' },
  ]) assert.equal((await create(fields)).status, 400, JSON.stringify(fields).slice(0, 100));

  const legacy = await create({});
  assert.equal(legacy.status, 201);
  for (const field of ['state', 'location', 'snapshot', 'presence']) assert.ok(!(field in legacy.data));
  const created = await create(details);
  assert.equal(created.status, 201);
  assert.deepEqual((await create({ state: '🦊'.repeat(200), snapshot: 'é'.repeat(4096) })).status, 201);
  await service.restart();
  const result = await service.request('/threads', { token: admin });
  assert.deepEqual(result.data[0], legacy.data);
  const { state, location, snapshot } = result.data[1];
  assert.deepEqual({ state, location, snapshot }, details);
  assert.deepEqual((await service.request('/threads/' + created.data.id, { token: admin })).data, result.data[1]);
});

test('accepts session presence in validated batches and keeps the last report across restarts', async t => {
  const service = await fixture(t);
  const session = await service.person('reviewer');
  const { data: { id } } = await service.request('/threads', { method: 'POST', token: admin, body: { ...draft, ...details } });
  const presence = (reports, token = session) => service.request('/presence', { method: 'POST', token, body: { reports } });
  const read = async () => (await service.request('/threads/' + id, { token: admin })).data;
  const report = { id, mark: 'visible', at, state: 'Preview' };
  assert.equal((await presence([report], 'invalid')).status, 401);
  assert.equal((await presence([report], admin)).status, 403);
  for (const reports of [
    [], [report, report], Array.from({ length: 26 }, (_, i) => ({ ...report, id: i + 1 })),
    [report, { ...report, id: 0 }], [{ ...report, mark: 'detached' }],
    [{ ...report, at: '2026-02-31T05:06:07.000Z' }], [{ ...report, state: 'x'.repeat(201) }],
  ]) assert.equal((await presence(reports)).status, 400);
  assert.equal((await read()).presence, undefined);

  assert.deepEqual((await presence([report, { ...report, id: 9999 }])).data, { ok: true });
  assert.deepEqual((await read()).presence, { mark: 'visible', at, state: 'Preview' });
  const later = '2026-03-04T05:08:09.000Z';
  assert.equal((await presence([{ id, mark: 'gone', at: later }])).status, 200);
  await service.restart();
  const saved = await read();
  assert.equal(saved.state, 'Editing draft');
  assert.deepEqual(saved.presence, { mark: 'gone', at: later });
  assert.deepEqual((await service.request('/threads', { token: admin })).data[0], saved);

  await service.request('/threads/' + id, { method: 'DELETE', token: admin });
  assert.deepEqual((await presence([report])).data, { ok: true });
  assert.equal((await service.request('/threads/' + id, { token: admin })).status, 404);
});

test('limits presence separately from comment writes', async t => {
  let now = Date.parse(at);
  const service = await fixture(t, { now: () => now });
  const token = await service.person('reviewer');
  const { data: { id } } = await service.request('/threads', { method: 'POST', token, body: draft });
  const send = () => service.request('/presence', { method: 'POST', token, body: { reports: [{ id, mark: 'hidden', at }] } });
  for (let i = 0; i < 30; i++) assert.equal((await send()).status, 200);
  const refused = await send();
  assert.equal(refused.status, 429);
  assert.equal(refused.headers.get('retry-after'), '60');
  assert.equal((await service.request('/threads/' + id + '/comments', {
    method: 'POST', token, body: { text: 'Still able to reply' },
  })).status, 201);
  now += 60_000;
  assert.equal((await send()).status, 200);
});
