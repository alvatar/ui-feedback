import test from 'node:test';
import assert from 'node:assert/strict';
import { admin, fixture, pointAnchor } from '../support/service.mjs';

const mark = {
  page: '/review?view=full', url: 'https://demo.test/review?view=full',
  anchor: pointAnchor('#hero'), text: '  First note  ',
};

test('health, authentication and route errors return JSON', async t => {
  const { request, person } = await fixture(t);
  const session = await person('pat');
  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.data, { ok: true });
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
  assert.deepEqual((await request('/me', { token: session })).data, { name: 'pat' });
});

test('creates, lists, filters, reads, replies, closes and reopens threads', async t => {
  let now = Date.parse('2026-01-02T03:04:05Z');
  const { request, person } = await fixture(t, { now: () => now });
  const pat = await person('pat');
  const kim = await person('kim');

  const result = await request('/threads', { method: 'POST', token: pat, body: mark });
  assert.equal(result.status, 201);
  const thread = result.data;
  const { id } = thread;
  assert.ok(id);
  assert.equal(thread.page, '/review?view=full');
  assert.equal(thread.url, 'https://demo.test/review?view=full');
  assert.deepEqual(thread.anchor, pointAnchor('#hero'));
  assert.equal(thread.status, 'open');
  assert.equal(thread.created, '2026-01-02T03:04:05.000Z');
  assert.equal(thread.createdBy, 'pat');
  assert.equal(thread.closedAt, null);
  assert.equal(thread.closedBy, null);
  assert.equal(thread.comments.length, 1);
  assert.equal(thread.comments[0].author, 'pat');
  assert.equal(thread.comments[0].text, 'First note');
  assert.deepEqual((await request(`/threads/${id}`, { token: admin })).data, thread);

  const other = (await request('/threads', { method: 'POST', token: admin,
    body: { ...mark, page: '/else', url: 'https://demo.test/else' } })).data;
  assert.equal(other.createdBy, 'agent');
  const replies = [
    [kim, { 'X-UI-Feedback-As': 'pat' }, 'kim', 'A reply from kim'],
    [admin, {}, 'agent', 'A reply from the agent'],
    [admin, { 'X-UI-Feedback-As': 'pat' }, 'pat', 'A reply for pat'],
  ];
  for (const [token, headers, author, text] of replies) {
    const reply = await request(`/threads/${id}/comments`, { method: 'POST', token, headers, body: { text } });
    assert.equal(reply.status, 201);
    assert.equal(reply.data.author, author);
    assert.equal(reply.data.text, text);
  }
  assert.equal((await request(`/threads/${id}/comments`, { method: 'POST', token: admin,
    headers: { 'X-UI-Feedback-As': 'unknown' }, body: { text: 'Reply' } })).status, 404);

  now += 60_000;
  const closed = await request(`/threads/${id}/close`, { method: 'POST', token: kim });
  assert.equal(closed.data.status, 'closed');
  assert.equal(closed.data.closedBy, 'kim');
  assert.equal(closed.data.closedAt, '2026-01-02T03:05:05.000Z');
  assert.deepEqual(closed.data.comments.map(comment => comment.author), ['pat', 'kim', 'agent', 'pat']);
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

test('applies admin impersonation across routes without dropping admin rights', async t => {
  const { request, person } = await fixture(t);
  const kim = await person('kim');
  await person('pat');
  const asPat = { token: admin, headers: { 'X-UI-Feedback-As': 'pat' } };
  const created = await request('/threads', { ...asPat, method: 'POST', body: mark });
  assert.equal(created.status, 201);
  assert.equal(created.data.createdBy, 'pat');
  assert.equal(created.data.comments[0].author, 'pat');
  assert.equal(created.data.comments[0].authorIsAgent, false);

  const path = `/threads/${created.data.id}`;
  const closed = await request(path + '/close', { ...asPat, method: 'POST' });
  assert.equal(closed.data.closedBy, 'pat');
  const reply = await request(path + '/comments', { token: kim, method: 'POST', body: { text: 'Kim reply' } });
  assert.equal((await request(path + '/comments/' + reply.data.id, { ...asPat, method: 'DELETE' })).status, 200);
  await request(path + '/comments', { token: kim, method: 'POST', body: { text: 'Another reply' } });
  assert.equal((await request(path, { ...asPat, method: 'DELETE' })).status, 200);

  for (const [route, token] of [['/threads', admin], ['/admin/people', admin], ['/me', kim]]) {
    assert.equal((await request(route, { token, headers: { 'X-UI-Feedback-As': 'Invalid' } })).status, 400);
  }
  const unknown = { token: admin, headers: { 'X-UI-Feedback-As': 'unknown' } };
  assert.equal((await request('/threads', unknown)).status, 404);
  assert.equal((await request('/threads', { ...unknown, method: 'POST', body: mark })).status, 404);
  assert.deepEqual((await request('/threads', { token: admin })).data, []);
});

test('enforces deletion ownership and removes empty threads', async t => {
  const { request, person } = await fixture(t);
  const pat = await person('pat');
  const kim = await person('kim');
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
  const { invite, joinDevice, request, restart } = await fixture(t);
  const { data: { token } } = await invite('pat');
  const pat = (await joinDevice(token)).data.session;
  const revoked = (await joinDevice(token, { 'User-Agent': 'Revoked device' })).data.session;
  const devices = (await request('/admin/people', { token: admin })).data[0].devices;
  const device = devices.find(item => item.userAgent === 'Revoked device');
  assert.equal((await request(`/admin/devices/${device.id}`, { method: 'DELETE', token: admin })).status, 200);
  const created = (await request('/threads', { method: 'POST', token: pat, body: mark })).data;
  const path = `/threads/${created.id}`;
  assert.equal((await request(path + '/comments', { method: 'POST', token: admin, body: { text: 'Persistent reply' } })).status, 201);
  assert.equal((await request(path + '/close', { method: 'POST', token: pat })).status, 200);
  await restart();
  assert.deepEqual((await request('/me', { token: pat })).data, { name: 'pat' });
  assert.equal((await request('/me', { token: revoked })).status, 401);
  assert.equal((await joinDevice(token)).status, 200);
  const restored = (await request(path, { token: pat })).data;
  assert.equal(restored.status, 'closed');
  assert.equal(restored.closedBy, 'pat');
  assert.deepEqual(restored.comments.map(({ author, text }) => [author, text]), [
    ['pat', 'First note'], ['agent', 'Persistent reply'],
  ]);
  assert.equal(restored.url, mark.url);
  assert.deepEqual(restored.anchor, mark.anchor);
});

test('rejects malformed, ambiguous and unserializable anchors without storing them', async t => {
  const { request } = await fixture(t);
  const { anchor } = mark;
  const malformed = [
    { ...anchor, selector: '' },
    { ...anchor, point: null },
    { ...anchor, point: { x: '0.25', y: 0.5 } },
    { ...anchor, rect: { x: 0, y: 0, w: 1, h: 1 } },
    { ...anchor, fallback: { x: 120, y: 180 } },
    { ...anchor, viewport: { width: 0, height: 900, devicePixelRatio: 1 } },
    { ...anchor, context: { ...anchor.context, name: false } },
    { ...anchor, userAgent: undefined },
  ];
  for (const bad of malformed) {
    const response = await request('/threads', { method: 'POST', token: admin,
      body: { ...mark, anchor: bad } });
    assert.equal(response.status, 400, JSON.stringify(bad));
    assert.equal(response.data.error, 'invalid_input');
  }
  for (const rawAnchor of [
    JSON.stringify(anchor).replace('"x":0.25', '"x":1e309'),
    JSON.stringify(anchor).slice(0, -1) + ',"nested":' + '['.repeat(15_000) + '0' + ']'.repeat(15_000) + '}',
  ]) {
    const response = await request('/threads', { method: 'POST', token: admin,
      raw: JSON.stringify(mark).replace(JSON.stringify(anchor), rawAnchor) });
    assert.equal(response.status, 400);
    assert.equal(response.data.error, 'invalid_input');
  }
  assert.deepEqual((await request('/threads', { token: admin })).data, []);
});

test('accepts full page URLs as supplied and rejects incompatible addresses', async t => {
  const { request } = await fixture(t);
  const create = url => request('/threads', { method: 'POST', token: admin, body: { ...mark, url } });
  for (const url of [
    'not a URL', '/review?view=full', '//demo.test/review?view=full',
    'https://demo.test/review?view=full#', 'https://demo.test/review?view=full#mark',
    'https://demo.test/review?view=other', 'https://demo.test/else?view=full',
    'https://user:pass@demo.test/review?view=full', 'javascript:review?view=full',
  ]) {
    const response = await create(url);
    assert.equal(response.status, 400, url);
    assert.equal(response.data.error, 'invalid_input');
  }
  assert.deepEqual((await request('/threads', { token: admin })).data, []);
  const url = 'https://DEMO.test:443/review?view=full';
  const accepted = await create(url);
  assert.equal(accepted.status, 201);
  assert.equal(accepted.data.url, url);
});

test('enforces access and error responses on each protected route', async t => {
  const { request, invite, joinDevice } = await fixture(t);
  const invitation = (await invite('pat')).data.token;
  const session = (await joinDevice(invitation)).data.session;
  const { data: before } = await request('/threads', { method: 'POST', token: session, body: mark });
  const { data: sibling } = await request('/threads', { method: 'POST', token: session, body: mark });
  const path = `/threads/${before.id}`;
  const targetComment = `${path}/comments/${before.comments[0].id}`;
  const calls = [
    ['GET', '/threads'], ['GET', path], ['POST', '/threads', mark], ['POST', path + '/comments', { text: 'Reply' }],
    ['POST', path + '/close'], ['POST', path + '/reopen'], ['DELETE', targetComment], ['DELETE', path],
    ['POST', '/admin/invites', { name: 'new-person' }], ['GET', '/admin/people'],
    ['DELETE', '/admin/people/pat'], ['DELETE', '/admin/devices/1'],
  ];
  async function check(method, path, token, body, status, code, message) {
    const response = await request(path, { method, token, body });
    assert.equal(response.status, status, `${method} ${path}`);
    assert.deepEqual(Object.keys(response.data).sort(), ['error', 'message']);
    assert.equal(response.data.error, code);
    if (message) assert.equal(response.data.message, message);
    else assert.ok(response.data.message);
  }
  for (const [method, target, body] of calls) {
    for (const bearer of [undefined, 'wrong']) {
      await check(method, target, bearer, body, 401, 'unauthorized');
    }
    if (target.startsWith('/admin/')) await check(method, target, session, body, 403, 'forbidden');
  }
  for (const [method, suffix, body] of [
    ['GET', ''], ['POST', '/comments', { text: 'Reply' }], ['POST', '/close'], ['POST', '/reopen'],
    ['DELETE', '/comments/1'], ['DELETE', ''],
  ]) await check(method, '/threads/999' + suffix, session, body, 404, 'not_found', 'Thread was not found.');
  await check('DELETE', `${path}/comments/${sibling.comments[0].id}`, session, undefined,
    404, 'not_found', 'Comment was not found.');
  await check('POST', '/admin/invites', admin, {}, 400, 'invalid_input');
  await check('POST', '/join', undefined, {}, 401, 'unauthorized');
  const malformed = await request('/join', { method: 'POST', raw: '{' });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.data.error, 'invalid_json');
  for (const [target, kind] of [['/admin/people/missing', 'Person'], ['/admin/devices/999', 'Device']]) {
    await check('DELETE', target, admin, undefined, 404, 'not_found', kind + ' was not found.');
  }
  const people = (await request('/admin/people', { token: admin })).data;
  assert.deepEqual(people.map(person => [person.name, person.devices.map(device => device.revoked)]), [['pat', [false]]]);
  assert.equal((await joinDevice(invitation)).status, 200);
  assert.deepEqual((await request('/threads', { token: admin })).data, [before, sibling]);
});

test('enforces exact byte limits for buffered and streamed requests and character limits for replies', async t => {
  const { request } = await fixture(t);
  const create = options => request('/threads', { method: 'POST', token: admin, ...options });
  for (const size of [16_384, 16_385]) {
    const anchor = { ...mark.anchor, selector: '#a' };
    anchor.selector += 'é'.repeat(Math.floor((size - Buffer.byteLength(JSON.stringify(anchor))) / 2));
    anchor.selector += 'z'.repeat(size - Buffer.byteLength(JSON.stringify(anchor)));
    assert.equal(Buffer.byteLength(JSON.stringify(anchor)), size);
    assert.equal((await create({ body: { ...mark, anchor } })).status, size === 16_384 ? 201 : 400);
  }

  for (const size of [65_536, 65_537]) {
    const prefix = JSON.stringify(mark).slice(0, -1) + ',"padding":"';
    const raw = Buffer.from(prefix + 'a'.repeat(size - Buffer.byteLength(prefix) - 2) + '"}');
    assert.equal(raw.length, size);
    const status = size === 65_536 ? 201 : 413;
    assert.equal((await create({ raw })).status, status);
    assert.equal((await create({ raw: (async function* () {
      yield raw.subarray(0, 40_000);
      yield raw.subarray(40_000);
    })() })).status, status);
  }

  const text = '🦊'.repeat(5000);
  const accepted = await create({ body: { ...mark, text: ' ' + text + ' ' } });
  assert.equal(accepted.status, 201);
  assert.equal(accepted.data.comments[0].text, text);
  assert.equal((await create({ body: { ...mark, text: text + '🦊' } })).status, 400);
  const reply = text => request(`/threads/${accepted.data.id}/comments`, { method: 'POST', token: admin, body: { text } });
  assert.equal((await reply(text)).data.text, text);
  assert.equal((await reply(text + '🦊')).status, 400);
});
