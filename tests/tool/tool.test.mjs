import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { admin, fixture, pointAnchor } from '../support/service.mjs';

const execute = promisify(execFile);
const tool = new URL('../../bin/ui-feedback', import.meta.url);

function cli(service, ...args) {
  return execute(tool.pathname, args, {
    env: { ...process.env, UI_FEEDBACK_URL: service.url, UI_FEEDBACK_ADMIN_TOKEN: admin },
  });
}

const anchor = {
  selector: '#headline', rect: { x: 0.1, y: 0.2, w: 0.5, h: 0.4 },
  fallback: { x: 90, y: 120, w: 450, h: 240, viewport: { width: 900, height: 600 } },
  context: { tag: 'h1', id: 'headline', role: 'heading', name: 'Welcome',
    outerHTML: '<h1 id="headline">Welcome</h1>' },
  viewport: { width: 900, height: 600, devicePixelRatio: 1 }, userAgent: 'Example browser',
};
const page = '/page?tab=details';
const fullUrl = 'https://reader.example/page?tab=details';

async function seed(service, { key = page, url = fullUrl, mark = anchor } = {}) {
  const pat = await service.person('pat-reviewer');
  const response = await service.request('/threads', { method: 'POST', token: pat, body: {
    page: key, url, anchor: mark, text: 'Original feedback\nSecond line',
  } });
  assert.equal(response.status, 201);
  return response.data;
}

test('list summarises each thread and accepts page and status filters', async t => {
  const service = await fixture(t, { now: () => Date.parse('2026-03-04T05:06:07Z') });
  const first = await seed(service);
  const second = await seed(service, { key: '/another', url: 'https://reader.example/another',
    mark: { ...pointAnchor('#intro'), point: { x: 0.2, y: 0.6 } } });
  await service.request(`/threads/${second.id}/close`, { method: 'POST', token: admin });
  const lines = (await cli(service, 'list')).stdout.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], new RegExp(`^${first.id}\\s+open\\s+/page\\?tab=details\\s`));
  assert.match(lines[0], /#headline.*rect.*0\.1.*0\.2.*0\.5.*0\.4/i);
  assert.match(lines[0], /\b1\b.*pat-reviewer.*2026-03-04T05:06:07\.000Z/);
  assert.match(lines[1], new RegExp(`^${second.id}\\s+closed\\s+/another\\s`));
  assert.match(lines[1], /#intro.*point.*0\.2.*0\.6/i);
  assert.equal((await cli(service, 'list', '--page', page)).stdout.trim(), lines[0]);
  assert.equal((await cli(service, 'list', '--status', 'closed')).stdout.trim(), lines[1]);
  assert.equal((await cli(service, 'list', '--status', 'open', '--page', '/another')).stdout.trim(), '');

  const raw = await service.request('/threads', { token: admin });
  assert.deepEqual(JSON.parse((await cli(service, '--json', 'list')).stdout), raw.data);
});

test('show prints the stored URL, full anchor and complete comments', async t => {
  const service = await fixture(t, { now: () => Date.parse('2026-03-04T05:06:07Z') });
  const thread = await seed(service);
  const { stdout } = await cli(service, 'show', String(thread.id));
  for (const fragment of [
    page, fullUrl, '#headline', 'rect', '0.1', '0.2', '0.5', '0.4',
    'h1', 'Welcome', '900', '600', 'devicePixelRatio', 'Example browser',
    'pat-reviewer', '2026-03-04T05:06:07.000Z', 'Original feedback\nSecond line',
  ]) assert.ok(stdout.includes(fragment), fragment);
  assert.deepEqual(JSON.parse((await cli(service, 'show', String(thread.id), '--json')).stdout), thread);
});

test('reply, close, reopen and both delete commands update the service', async t => {
  const service = await fixture(t);
  const thread = await seed(service);
  const id = String(thread.id);
  const get = () => service.request(`/threads/${id}`, { token: admin });
  const asAgent = await cli(service, 'reply', id, 'Agent reply');
  assert.match(asAgent.stdout, /agent.*Agent reply/s);
  const reply = JSON.parse((await cli(service, 'reply', id, 'A reply from pat', '--as', 'pat-reviewer', '--json')).stdout);
  assert.equal(reply.author, 'pat-reviewer');
  assert.equal(reply.text, 'A reply from pat');
  assert.deepEqual((await get()).data.comments.map(comment => comment.author), ['pat-reviewer', 'agent', 'pat-reviewer']);

  assert.match((await cli(service, 'close', id)).stdout, /closed/i);
  assert.equal((await get()).data.status, 'closed');
  assert.match((await cli(service, 'reopen', id)).stdout, /open/i);
  assert.equal((await get()).data.status, 'open');

  const deletion = await cli(service, 'delete-comment', id, String(reply.id));
  assert.match(deletion.stdout, /deleted/i);
  assert.equal((await get()).data.comments.length, 2);
  assert.match((await cli(service, 'delete', id)).stdout, /deleted/i);
  assert.equal((await get()).status, 404);
});

test('invite, people and revoke commands report and manage access', async t => {
  const service = await fixture(t, { now: () => Date.parse('2026-03-04T05:06:07Z') });
  const { stdout } = await cli(service, 'invite', 'pat-reviewer');
  const link = stdout.trim();
  assert.match(link, /^https:\/\/example\.test\/review\?view=full#ui-feedback-join=[A-Za-z0-9_-]{43}$/);
  const token = new URL(link).hash.split('=')[1];
  const first = (await service.joinDevice(token, { 'User-Agent': 'Laptop' })).data.session;
  const second = (await service.joinDevice(token, { 'User-Agent': 'Phone' })).data.session;
  const listing = (await cli(service, 'people')).stdout;
  for (const fragment of ['pat-reviewer', 'Laptop', 'Phone', '2026-03-04T05:06:07.000Z']) {
    assert.ok(listing.includes(fragment), fragment);
  }
  const people = JSON.parse((await cli(service, 'people', '--json')).stdout);
  const id = people[0].devices.find(device => device.userAgent === 'Laptop').id;
  assert.match((await cli(service, 'revoke-device', String(id))).stdout, /revoked/i);
  assert.equal((await service.request('/me', { token: first })).status, 401);
  assert.equal((await service.request('/me', { token: second })).status, 200);
  assert.match((await cli(service, 'people')).stdout, /revoked/i);
  assert.match((await cli(service, 'revoke', 'pat-reviewer')).stdout, /revoked/i);
  assert.equal((await service.request('/me', { token: second })).status, 401);
  assert.equal((await service.joinDevice(token)).status, 401);
});

test('loads a named env file and reports invalid commands and API failures', async t => {
  const service = await fixture(t);
  const envFile = join(dirname(service.settings.database), 'tool.env');
  await writeFile(envFile, `UI_FEEDBACK_URL="${service.url}/feedback"\nUI_FEEDBACK_ADMIN_TOKEN='${admin}'\n`);
  const env = { ...process.env };
  delete env.UI_FEEDBACK_URL;
  delete env.UI_FEEDBACK_ADMIN_TOKEN;
  const { stdout } = await execute(tool.pathname, ['--env', envFile, 'list', '--json'], { env });
  assert.deepEqual(JSON.parse(stdout), []);
  await assert.rejects(execute(tool.pathname, ['list'], { env }), /UI_FEEDBACK_URL/);
  await assert.rejects(cli(service, 'show', '9999'), /404.*Thread was not found/);
  await assert.rejects(cli(service, 'unknown'), /unknown command/);
  await assert.rejects(cli(service, 'reply', '1'), /Usage:.*reply/);
});

test('prints the raw error JSON and returns a failing exit status', async t => {
  const service = await fixture(t);
  const api = await service.request('/threads/9999', { token: admin });
  await assert.rejects(cli(service, 'show', '9999', '--json'), error => {
    assert.equal(error.code, 1);
    assert.deepEqual(JSON.parse(error.stdout), api.data);
    return true;
  });
});
