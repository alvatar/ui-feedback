import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { readSettings } from '../../server/settings.mjs';
import { admin, fixture, joinUrl, pointAnchor } from '../support/service.mjs';

test('invite tokens can be reissued while old sessions still work', async t => {
  let now = Date.parse('2026-02-01T10:00:00Z');
  const { request, invite, joinDevice, settings } = await fixture(t, { now: () => now });
  const first = await invite('jo-li');
  assert.equal(first.status, 201);
  assert.equal(first.data.name, 'jo-li');
  assert.match(first.data.token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(first.data.link, `${joinUrl}#ui-feedback-join=${first.data.token}`);
  const device = await joinDevice(first.data.token, { 'User-Agent': 'First device' });
  assert.equal(device.status, 200);
  assert.equal(device.data.name, 'jo-li');
  assert.match(device.data.session, /^[A-Za-z0-9_-]{43}$/);

  now += 1000;
  const second = await invite('jo-li');
  assert.notEqual(first.data.token, second.data.token);
  assert.equal((await joinDevice(first.data.token)).status, 401);
  assert.equal((await joinDevice(second.data.token)).status, 200);
  assert.equal((await request('/me', { token: device.data.session })).status, 200);
  const { data: people } = await request('/admin/people', { token: admin });
  assert.equal(people.length, 1);
  assert.equal(people[0].name, 'jo-li');
  assert.equal(people[0].devices.length, 2);
  const listed = people[0].devices.find(row => row.userAgent === 'First device');
  assert.ok(listed.id);
  assert.equal(listed.created, '2026-02-01T10:00:00.000Z');
  assert.equal(listed.lastUsed, '2026-02-01T10:00:01.000Z');
  assert.equal(listed.revoked, false);

  const db = new DatabaseSync(settings.database, { readOnly: true });
  try {
    const hash = value => createHash('sha256').update(value).digest('hex');
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
    const dump = JSON.stringify(tables.map(({ name }) => db.prepare(`SELECT * FROM "${name}"`).all()));
    assert.ok(dump.includes(hash(second.data.token)));
    assert.ok(dump.includes(hash(device.data.session)));
    assert.ok(!dump.includes(second.data.token));
    assert.ok(!dump.includes(device.data.session));
  } finally { db.close(); }
});

test('revokes one device or all access without erasing comments', async t => {
  const { request, invite, joinDevice } = await fixture(t);
  const { data: { token } } = await invite('jo-li');
  const first = (await joinDevice(token, { 'User-Agent': 'First' })).data.session;
  const second = (await joinDevice(token)).data.session;
  const { data: thread } = await request('/threads', { method: 'POST', token: first, body: {
    page: '/', url: 'https://example.test/', anchor: pointAnchor('#note'), text: 'Keep me',
  } });
  const people = () => request('/admin/people', { token: admin });
  const id = (await people()).data[0].devices.find(row => row.userAgent === 'First').id;
  const revoke = (path, token) => request(path, { method: 'DELETE', token });
  for (const path of [`/admin/devices/${id}`, '/admin/people/jo-li']) {
    assert.equal((await revoke(path, second)).status, 403);
    assert.equal((await revoke(path, 'wrong')).status, 401);
  }
  assert.equal((await revoke('/admin/devices/999', admin)).status, 404);
  assert.equal((await revoke('/admin/people/unknown', admin)).status, 404);
  assert.equal((await revoke(`/admin/devices/${id}`, admin)).status, 200);
  assert.equal((await request('/me', { token: first })).status, 401);
  assert.equal((await request('/me', { token: second })).status, 200);
  assert.equal((await revoke('/admin/people/jo-li', admin)).status, 200);
  assert.equal((await request('/me', { token: second })).status, 401);
  assert.equal((await joinDevice(token)).status, 401);
  assert.ok((await people()).data[0].devices.every(device => device.revoked));
  assert.equal((await request(`/threads/${thread.id}`, { token: admin })).data.comments[0].text, 'Keep me');
});

test('separates device read and write limits and exempts the admin', async t => {
  let now = 0;
  const { request, invite, joinDevice } = await fixture(t, { now: () => now });
  const { data: { token } } = await invite('pat');
  const session = (await joinDevice(token)).data.session;
  const other = (await joinDevice(token)).data.session;
  const write = token => request('/threads', { method: 'POST', token, body: {
    page: '/', url: 'https://example.test/', anchor: pointAnchor('body', { tag: 'body' }), text: 'Test',
  } });
  const read = token => request('/threads?status=open&page=%2Fother', { token });
  for (let count = 0; count < 30; count++) assert.equal((await write(session)).status, 201);
  for (let count = 0; count < 120; count++) assert.equal((await read(session)).status, 200);
  now = 17_001;
  for (const denied of [await write(session), await read(session)]) {
    assert.equal(denied.status, 429);
    assert.equal(denied.headers.get('retry-after'), '43');
  }
  assert.equal((await write(other)).status, 201);
  assert.equal((await read(other)).status, 200);
  for (let count = 0; count < 121; count++) assert.equal((await read(admin)).status, 200);
  for (let count = 0; count < 31; count++) assert.equal((await write(admin)).status, 201);
  now = 60_000;
  assert.equal((await read(session)).status, 200);
  assert.equal((await write(session)).status, 201);
});

for (const trustProxy of [false, true]) {
  test(`limits joins by ${trustProxy ? 'first forwarded IP' : 'socket address'}`, async t => {
    let now = 0;
    const { invite, joinDevice } = await fixture(t, { now: () => now, trustProxy });
    const { data: { token } } = await invite('pat');
    const first = { 'X-Forwarded-For': '203.0.113.1, 198.51.100.1' };
    const same = { 'X-Forwarded-For': '203.0.113.1, 198.51.100.2' };
    const other = { 'X-Forwarded-For': '203.0.113.2, 198.51.100.1' };
    for (let count = 0; count < 10; count++) assert.equal((await joinDevice('unknown', first)).status, 401);
    const denied = await joinDevice(token, same);
    assert.equal(denied.status, 429);
    assert.equal(denied.headers.get('retry-after'), '60');
    assert.equal((await joinDevice(token, other)).status, trustProxy ? 200 : 429);
    now = 60_000;
    assert.equal((await joinDevice(token, first)).status, 200);
  });
}

test('CORS only sends allow headers for configured origins', async t => {
  const origin = 'https://allowed.test';
  const settings = readSettings({ UI_FEEDBACK_DB: './feedback.sqlite', UI_FEEDBACK_ADMIN_TOKEN: admin,
    UI_FEEDBACK_JOIN_URL: joinUrl, UI_FEEDBACK_ORIGINS: ` , ${origin} , https://second.test, `,
  });
  assert.equal(settings.host, '127.0.0.1');
  assert.equal(settings.port, 8320);
  assert.deepEqual(settings.origins, [origin, 'https://second.test']);
  assert.equal(settings.joinUrl, joinUrl);
  const localJoin = 'http://127.0.0.1:8000/';
  assert.equal(readSettings({ UI_FEEDBACK_DB: './feedback.sqlite', UI_FEEDBACK_ADMIN_TOKEN: admin,
    UI_FEEDBACK_JOIN_URL: localJoin }).joinUrl, localJoin);
  const { request } = await fixture(t, { origins: settings.origins });
  const preflight = value => request('/threads', { method: 'OPTIONS', headers: {
    Origin: value, 'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization,content-type',
  } });
  const allowed = await preflight(origin);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), origin);
  assert.match(allowed.headers.get('access-control-allow-headers'), /authorization/i);
  assert.equal((await preflight('https://other.test')).headers.get('access-control-allow-origin'), null);
  assert.equal((await request('/health', { headers: { Origin: origin } })).headers.get('access-control-allow-origin'), origin);
});

test('startup checks required settings and their values', () => {
  const clean = {
    PATH: process.env.PATH, UI_FEEDBACK_DB: './work/startup-test.sqlite',
    UI_FEEDBACK_ADMIN_TOKEN: admin, UI_FEEDBACK_JOIN_URL: joinUrl,
  };
  for (const [variable, value] of [
    ['UI_FEEDBACK_ADMIN_TOKEN', 'a sufficiently long token with spaces'],
    ['UI_FEEDBACK_DB', ':memory:'],
  ]) assert.throws(() => readSettings({ ...clean, [variable]: value }), new RegExp(variable));
  for (const [variable, value] of [
    ['UI_FEEDBACK_DB', undefined], ['UI_FEEDBACK_ADMIN_TOKEN', undefined],
    ['UI_FEEDBACK_ADMIN_TOKEN', 'short'],
    ['UI_FEEDBACK_JOIN_URL', undefined],
    ['UI_FEEDBACK_JOIN_URL', '/relative'], ['UI_FEEDBACK_JOIN_URL', 'ftp://example.test/'],
    ['UI_FEEDBACK_JOIN_URL', 'https://example.test/#other'], ['UI_FEEDBACK_LISTEN', 'wrong'],
    ['UI_FEEDBACK_DB', './missing-parent/feedback.sqlite'],
  ]) {
    const env = { ...clean };
    if (value === undefined) delete env[variable];
    else env[variable] = value;
    const result = spawnSync(process.execPath, ['server/server.mjs'], { env, encoding: 'utf8' });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, new RegExp(variable));
  }
});

test('applies the person name rule to invites, impersonation and revocation', async t => {
  const { invite, request, url } = await fixture(t);
  const create = (await request('/threads', { method: 'POST', token: admin, body: {
    page: '/', url: 'https://example.test/', anchor: pointAnchor('body', { tag: 'body' }), text: 'Original',
  } })).data;
  const reply = name => request(`/threads/${create.id}/comments`, {
    method: 'POST', token: admin, headers: { 'X-UI-Feedback-As': name }, body: { text: 'Reply' },
  });
  const revoke = name => request('/admin/people/' + encodeURIComponent(name), { method: 'DELETE', token: admin });
  for (const name of ['UPPER', 'two names', 'épée', '_leading', '-leading', 'a'.repeat(33)]) {
    for (const result of [await invite(name), await reply(name), await revoke(name)]) {
      assert.equal(result.status, 400, name);
      assert.equal(result.data.error, 'invalid_input');
    }
  }
  for (const name of ['', '.', '..', '東京', ' pat ']) assert.equal((await invite(name)).status, 400, name);
  for (const name of ['.', '..']) {
    assert.equal((await reply(name)).status, 400, name);
    const status = await new Promise((resolve, reject) => {
      httpRequest(url, { path: '/admin/people/' + name, method: 'DELETE',
        headers: { Authorization: `Bearer ${admin}` } }, response => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject).end();
    });
    assert.equal(status, 400, name);
  }
  assert.equal((await reply('unknown')).status, 404);
  assert.deepEqual((await request('/admin/people', { token: admin })).data, []);
  assert.equal((await request(`/threads/${create.id}`, { token: admin })).data.comments.length, 1);
  for (const name of ['a', '9_a-' + 'b'.repeat(28)]) {
    assert.equal((await invite(name)).status, 201);
    assert.equal((await reply(name)).data.author, name);
    assert.equal((await revoke(name)).status, 200);
  }
});

test('denied access and rate-limited requests do not update a device', async t => {
  let now = 0;
  const { request, person } = await fixture(t, { now: () => now });
  const session = await person('pat');
  const lastUsed = async () => (await request('/admin/people', { token: admin })).data[0].devices[0].lastUsed;
  now = 1000;
  assert.equal((await request('/admin/people', { token: session })).status, 403);
  assert.equal(await lastUsed(), '1970-01-01T00:00:00.000Z');
  for (let count = 0; count < 120; count++) assert.equal((await request('/me', { token: session })).status, 200);
  now = 2000;
  assert.equal((await request('/me', { token: session })).status, 429);
  assert.equal(await lastUsed(), '1970-01-01T00:00:01.000Z');
});

test('starts when its path runs through a symbolic link', async t => {
  const { mkdtemp, rm, symlink } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join, resolve } = await import('node:path');
  const folder = await mkdtemp(join(tmpdir(), 'ui-feedback-link-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  await symlink(resolve('server'), join(folder, 'current'));
  const env = { PATH: process.env.PATH, UI_FEEDBACK_ADMIN_TOKEN: admin, UI_FEEDBACK_JOIN_URL: joinUrl };
  const result = spawnSync(process.execPath, [join(folder, 'current', 'server.mjs')], { env, encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /UI_FEEDBACK_DB/);
});
