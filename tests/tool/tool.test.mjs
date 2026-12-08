import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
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

const firstTime = '2026-03-04T05:06:07.000Z';
const replyTime = '2026-03-04T05:07:08.000Z';

async function seedReply(service, thread) {
  const { status, data } = await service.request(`/threads/${thread.id}/comments`, {
    method: 'POST', token: admin, body: { text: 'Follow-up from the agent' },
  });
  assert.equal(status, 201);
  return data;
}

test('list summarises each thread and accepts page and status filters', async t => {
  let now = Date.parse(firstTime);
  const service = await fixture(t, { now: () => now });
  const first = await seed(service);
  const second = await seed(service, { key: '/another', url: 'https://reader.example/another',
    mark: { ...pointAnchor('#intro'), point: { x: 0.2, y: 0.6 } } });
  now = Date.parse(replyTime);
  await seedReply(service, first);
  await service.request(`/threads/${second.id}/close`, { method: 'POST', token: admin });

  const expected = [
    [String(first.id), 'open', page, '#headline rect {"x":0.1,"y":0.2,"w":0.5,"h":0.4}', '2', 'agent', replyTime],
    [String(second.id), 'closed', '/another', '#intro point {"x":0.2,"y":0.6}', '1', 'pat-reviewer', firstTime],
  ];
  const readRows = async (...flags) => (await cli(service, 'list', ...flags)).stdout.trimEnd()
    .split('\n').filter(Boolean).map(row => row.split('\t'));
  assert.deepEqual(await readRows(), expected);
  assert.deepEqual(await readRows('--page', page), [expected[0]]);
  assert.deepEqual(await readRows('--status', 'closed'), [expected[1]]);
  assert.deepEqual(await readRows('--status', 'open', '--page', '/another'), []);

  const raw = await service.request('/threads', { token: admin });
  assert.equal((await cli(service, '--json', 'list')).stdout, raw.text + '\n');
});

test('show prints the stored URL, full anchor and complete comments', async t => {
  let now = Date.parse(firstTime);
  const service = await fixture(t, { now: () => now });
  const thread = await seed(service);
  now = Date.parse(replyTime);
  const reply = await seedReply(service, thread);
  const { stdout } = await cli(service, 'show', String(thread.id));
  const [title, pageLine, urlLine, created, body, first, second] = stdout.trimEnd().split('\n\n');
  assert.equal(title, `Thread #${thread.id} (open)`);
  assert.equal(pageLine, 'Page: ' + page);
  assert.equal(urlLine, 'URL: ' + fullUrl);
  assert.equal(created, 'Created: ' + firstTime + ' by pat-reviewer');
  assert.ok(body.startsWith('Anchor: '));
  assert.deepEqual(JSON.parse(body.slice('Anchor: '.length)), anchor);
  assert.equal(first, `#${thread.comments[0].id} pat-reviewer ${firstTime}\nOriginal feedback\nSecond line`);
  assert.equal(second, `#${reply.id} agent ${replyTime}\nFollow-up from the agent`);
  const raw = await service.request(`/threads/${thread.id}`, { token: admin });
  assert.equal((await cli(service, 'show', String(thread.id), '--json')).stdout, raw.text + '\n');
});

test('reply, close, reopen and both delete commands update the service', async t => {
  let now = Date.parse(firstTime);
  const service = await fixture(t, { now: () => now });
  const thread = await seed(service);
  const id = String(thread.id);
  const get = () => service.request(`/threads/${id}`, { token: admin });
  now = Date.parse(replyTime);
  const asAgent = await cli(service, 'reply', id, 'Agent reply');
  const asPat = await cli(service, 'reply', id, 'A reply from pat', '--as', 'pat-reviewer');
  const rawReply = await cli(service, 'reply', id, 'JSON reply', '--as', 'pat-reviewer', '--json');
  const [original, agentReply, patReply, jsonReply] = (await get()).data.comments;
  assert.equal(asAgent.stdout, `#${agentReply.id} agent ${replyTime}\nAgent reply\n`);
  assert.equal(asPat.stdout, `#${patReply.id} pat-reviewer ${replyTime}\nA reply from pat\n`);
  assert.equal(rawReply.stdout, JSON.stringify(jsonReply) + '\n');
  assert.deepEqual([agentReply.author, patReply.author, jsonReply.author], ['agent', 'pat-reviewer', 'pat-reviewer']);

  assert.equal((await cli(service, 'close', id)).stdout, `Thread #${id} closed.\n`);
  assert.equal((await get()).data.status, 'closed');
  assert.equal((await cli(service, 'reopen', id)).stdout, `Thread #${id} reopened.\n`);
  assert.equal((await get()).data.status, 'open');

  const survivors = [original, agentReply, jsonReply].map(comment => comment.id);
  const deletion = await cli(service, 'delete-comment', id, String(patReply.id));
  assert.equal(deletion.stdout, `Comment #${patReply.id} deleted.\n`);
  assert.deepEqual((await get()).data.comments.map(comment => comment.id), survivors);
  assert.equal((await cli(service, 'delete', id)).stdout, `Thread #${id} deleted.\n`);
  assert.equal((await get()).status, 404);
});

test('invite, people and revoke commands report and manage access', async t => {
  let now = Date.parse(firstTime);
  const service = await fixture(t, { now: () => now });
  const { stdout } = await cli(service, 'invite', 'pat-reviewer');
  const link = stdout.trim();
  assert.match(link, /^https:\/\/example\.test\/review\?view=full#ui-feedback-join=[A-Za-z0-9_-]{43}$/);
  const token = new URL(link).hash.split('=')[1];
  const first = (await service.joinDevice(token, { 'User-Agent': 'Laptop' })).data.session;
  now = Date.parse(replyTime);
  const second = (await service.joinDevice(token, { 'User-Agent': 'Phone' })).data.session;
  const people = await service.request('/admin/people', { token: admin });
  const [laptop, phone] = people.data[0].devices;
  const lines = [
    ['pat-reviewer', firstTime], [' ', String(laptop.id), firstTime, firstTime, 'Laptop', 'active'],
    [' ', String(phone.id), replyTime, replyTime, 'Phone', 'active'],
  ];
  const readPeople = async () => (await cli(service, 'people')).stdout.trimEnd().split('\n').map(line => line.split('\t'));
  assert.deepEqual(await readPeople(), lines);
  assert.equal((await cli(service, 'people', '--json')).stdout, people.text + '\n');
  assert.equal((await cli(service, 'revoke-device', String(laptop.id))).stdout, `Device #${laptop.id} revoked.\n`);
  assert.equal((await service.request('/me', { token: first })).status, 401);
  assert.equal((await service.request('/me', { token: second })).status, 200);
  lines[1][5] = 'revoked';
  assert.deepEqual(await readPeople(), lines);
  assert.equal((await cli(service, 'revoke', 'pat-reviewer')).stdout, 'Access revoked for pat-reviewer.\n');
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
  await assert.rejects(cli(service, 'unknown'), /Unknown command/);
  await assert.rejects(cli(service, 'reply', '1'), /Usage:.*reply/);
});

test('prints the raw error JSON and returns a failing exit status', async t => {
  const service = await fixture(t);
  const api = await service.request('/threads/9999', { token: admin });
  await assert.rejects(cli(service, 'show', '9999', '--json'), error => {
    assert.equal(error.code, 1);
    assert.equal(error.stdout, api.text + '\n');
    return true;
  });
});

test('escapes terminal controls and keeps each list item on one line', async t => {
  const service = await fixture(t, { now: () => Date.parse(firstTime) });
  const storedAnchor = { ...anchor, userAgent: 'Example\x9b31m' };
  const thread = await seed(service, { mark: storedAnchor });
  const db = new DatabaseSync(service.settings.database);
  try {
    db.prepare('UPDATE comment SET author = ?, text = ? WHERE id = ?')
      .run('former\nname\t\x1b', 'First line\r\nNext\x1b[2J\x07', thread.comments[0].id);
  } finally { db.close(); }
  const id = String(thread.id);
  const { stdout: listing } = await cli(service, 'list');
  assert.equal(listing.split('\n').length, 2);
  assert.equal(listing.trimEnd().split('\t')[5], 'former\\nname\\t\\x1b');
  const { stdout: show } = await cli(service, 'show', id);
  assert.ok(show.includes('former\\nname\\t\\x1b'));
  assert.ok(show.includes('First line\nNext\\x1b[2J\\x07'));
  assert.doesNotMatch(show, /[\x07\x0d\x1b\x9b]/);
  const anchorText = show.split('\n\n').find(field => field.startsWith('Anchor: ')).slice(8);
  assert.deepEqual(JSON.parse(anchorText), storedAnchor);
  assert.equal((await cli(service, 'show', id, '--json')).stdout,
    (await service.request('/threads/' + id, { token: admin })).text + '\n');
});

test('list and show print captured context and the latest presence', async t => {
  const service = await fixture(t, { now: () => Date.parse(firstTime) });
  const token = await service.person('reviewer');
  const snapshot = '<main>\n<button data-ui-feedback-anchor="">Go</button>\x1b</main>';
  const created = await service.request('/threads', { method: 'POST', token, body: {
    page, url: fullUrl, anchor, text: 'Comment', state: 'Draft\tview',
    location: { role: 'main', name: 'Workspace', heading: 'Shipping' }, snapshot,
  } });
  const id = created.data.id;
  await service.request('/presence', { method: 'POST', token, body: {
    reports: [{ id, mark: 'hidden', at: replyTime, state: 'Preview' }],
  } });
  const { stdout: listing } = await cli(service, 'list');
  assert.deepEqual(listing.trimEnd().split('\t').slice(7), [
    'Draft\\tview', 'Workspace (main) › Shipping', 'hidden', replyTime, 'Preview',
  ]);
  assert.equal(listing.split('\n').length, 2);
  const { stdout: show } = await cli(service, 'show', String(id));
  assert.ok(show.includes('Page state: Draft\\tview'));
  assert.ok(show.includes('Location: Workspace (main) › Shipping'));
  assert.ok(show.includes('Mark: hidden at ' + replyTime + ' (page state: Preview)'));
  assert.ok(show.includes('Snapshot:\n<main>\n<button data-ui-feedback-anchor="">Go</button>\\x1b</main>'));
});
