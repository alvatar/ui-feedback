import test from 'node:test';
import assert from 'node:assert/strict';
import { admin, fixture } from '../support/service.mjs';

const mark = {
  page: '/review?view=full', url: 'https://demo.test/review?view=full',
  anchor: { selector: '#hero', point: { x: 0.25, y: 0.5 } }, text: '  First note  ',
};

test('health, authentication and route errors return JSON', async t => {
  const { request, person } = await fixture(t);
  const session = await person('Pat');
  assert.deepEqual((await request('/health')).data, { ok: true });
  for (const [path, token, status] of [
    ['/me', undefined, 401], ['/me', 'wrong', 401], ['/me', admin, 403],
    ['/threads', undefined, 401], ['/admin/people', undefined, 401],
    ['/admin/people', session, 403], ['/threads/999', session, 404],
    ['/unavailable', session, 404], ['/threads?status=pending', session, 400],
  ]) {
    const response = await request(path, { token });
    assert.equal(response.status, status, path);
    assert.deepEqual(Object.keys(response.data).sort(), ['error', 'message']);
    assert.ok(response.data.error && response.data.message);
  }
  assert.deepEqual((await request('/me', { token: session })).data, { name: 'Pat' });
});

test('creates, lists, filters, reads, replies, closes and reopens threads', async t => {
  let now = Date.parse('2026-01-02T03:04:05Z');
  const { request, person } = await fixture(t, { now: () => now });
  const pat = await person('Pat');
  const kim = await person('Kim');

  const result = await request('/threads', { method: 'POST', token: pat, body: mark });
  assert.equal(result.status, 201);
  const thread = result.data;
  const { id } = thread;
  assert.ok(id);
  assert.equal(thread.page, '/review?view=full');
  assert.equal(thread.url, 'https://demo.test/review?view=full');
  assert.deepEqual(thread.anchor, { selector: '#hero', point: { x: 0.25, y: 0.5 } });
  assert.equal(thread.status, 'open');
  assert.equal(thread.created, '2026-01-02T03:04:05.000Z');
  assert.equal(thread.createdBy, 'Pat');
  assert.equal(thread.closedAt, null);
  assert.equal(thread.closedBy, null);
  assert.equal(thread.comments.length, 1);
  assert.equal(thread.comments[0].author, 'Pat');
  assert.equal(thread.comments[0].text, 'First note');
  assert.deepEqual((await request(`/threads/${id}`, { token: admin })).data, thread);

  const other = (await request('/threads', { method: 'POST', token: admin,
    body: { ...mark, page: '/else', url: 'https://demo.test/else' } })).data;
  assert.equal(other.createdBy, 'agent');
  const replies = [
    [kim, { 'X-UI-Feedback-As': 'Pat' }, 'Kim', 'A reply from Kim'],
    [admin, {}, 'agent', 'A reply from the agent'],
    [admin, { 'X-UI-Feedback-As': 'Pat' }, 'Pat', 'A reply for Pat'],
  ];
  for (const [token, headers, author, text] of replies) {
    const reply = await request(`/threads/${id}/comments`, { method: 'POST', token, headers, body: { text } });
    assert.equal(reply.status, 201);
    assert.equal(reply.data.author, author);
    assert.equal(reply.data.text, text);
  }
  assert.equal((await request(`/threads/${id}/comments`, { method: 'POST', token: admin,
    headers: { 'X-UI-Feedback-As': 'Unknown' }, body: { text: 'Reply' } })).status, 404);

  now += 60_000;
  const closed = await request(`/threads/${id}/close`, { method: 'POST', token: kim });
  assert.equal(closed.data.status, 'closed');
  assert.equal(closed.data.closedBy, 'Kim');
  assert.equal(closed.data.closedAt, '2026-01-02T03:05:05.000Z');
  assert.deepEqual(closed.data.comments.map(comment => comment.author), ['Pat', 'Kim', 'agent', 'Pat']);
  const list = async query => (await request(`/threads${query}`, { token: kim })).data.map(row => row.id);
  assert.deepEqual(await list('?status=open'), [other.id]);
  assert.deepEqual(await list('?status=closed'), [id]);
  assert.deepEqual(await list('?status=all&page=%2Freview%3Fview%3Dfull'), [id]);
  assert.deepEqual((await list('')).sort(), [id, other.id].sort());
  const reopened = await request(`/threads/${id}/reopen`, { method: 'POST', token: pat });
  assert.equal(reopened.data.status, 'open');
  assert.equal(reopened.data.closedAt, null);
  assert.equal(reopened.data.closedBy, null);
});

test('enforces deletion ownership and removes empty threads', async t => {
  const { request, person } = await fixture(t);
  const pat = await person('Pat');
  const kim = await person('Kim');
  const post = (path, token, body) => request(path, { method: 'POST', token, body });
  const remove = (path, token) => request(path, { method: 'DELETE', token });
  const { data: thread } = await post('/threads', pat, mark);
  const path = `/threads/${thread.id}`;
  const first = `${path}/comments/${thread.comments[0].id}`;
  const { data: reply } = await post(`${path}/comments`, kim, { text: 'Reply' });
  assert.equal((await remove(first, kim)).status, 403);
  assert.equal((await remove(path, pat)).status, 403);
  assert.equal((await remove(path, kim)).status, 403);
  assert.equal((await remove(`${path}/comments/999`, pat)).status, 404);
  assert.equal((await remove(`${path}/comments/${reply.id}`, kim)).status, 200);
  assert.equal((await remove(first, pat)).status, 200);
  assert.equal((await request(path, { token: pat })).status, 404);

  const { data: own } = await post('/threads', kim, mark);
  assert.equal((await remove(`/threads/${own.id}`, kim)).status, 200);
  const { data: mixed } = await post('/threads', pat, mark);
  await post(`/threads/${mixed.id}/comments`, kim, { text: 'Mixed ownership' });
  assert.equal((await remove(`/threads/${mixed.id}/comments/${mixed.comments[0].id}`, admin)).status, 200);
  assert.equal((await remove(`/threads/${mixed.id}`, admin)).status, 200);

  const namedAgent = await person('agent');
  const { data: adminThread } = await post('/threads', admin, mark);
  assert.equal((await remove(`/threads/${adminThread.id}`, namedAgent)).status, 403);
});

test('checks JSON, text, URL, anchor and request size limits', async t => {
  const { request } = await fixture(t);
  const create = body => request('/threads', { method: 'POST', token: admin, body });
  const valid = await create({ ...mark, text: ` ${'a'.repeat(5000)} ` });
  assert.equal(valid.status, 201);
  assert.equal(valid.data.comments[0].text.length, 5000);
  for (const body of [
    { ...mark, text: '   ' }, { ...mark, text: 'a'.repeat(5001) },
    { ...mark, anchor: { text: 'a'.repeat(16384) } }, { ...mark, anchor: null },
    { ...mark, page: '' }, { ...mark, url: 'a'.repeat(2049) }, { ...mark, url: undefined },
  ]) assert.equal((await create(body)).status, 400);
  assert.equal((await request('/threads', { method: 'POST', token: admin, raw: '{' })).status, 400);
  assert.equal((await create({ ...mark, text: 'a'.repeat(65536) })).status, 413);
  assert.equal((await request(`/threads/${valid.data.id}/comments`, {
    method: 'POST', token: admin, body: { text: ' ' },
  })).status, 400);
});

test('restart preserves people, sessions, threads, and comments', async t => {
  const { request, person, restart } = await fixture(t);
  const pat = await person('Pat');
  const created = (await request('/threads', { method: 'POST', token: pat, body: mark })).data;
  await restart();
  assert.deepEqual((await request('/me', { token: pat })).data, { name: 'Pat' });
  assert.deepEqual((await request(`/threads/${created.id}`, { token: pat })).data, created);
  assert.equal((await request('/admin/people', { token: admin })).data[0].name, 'Pat');
});
