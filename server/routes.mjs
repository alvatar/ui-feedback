import { serializeAnchor } from './anchor.mjs';
import { personName } from './people.mjs';
import { HttpError, readBody } from './http.mjs';
import { presenceReports, threadDetails } from './thread-details.mjs';

const ok = { ok: true };
const writes = new Set(['POST', 'DELETE']);
const countCharacters = value => Array.from(value).length;

function hasBody(request) {
  return Number(request.headers['content-length']) > 0 || Boolean(request.headers['transfer-encoding']);
}

function invalid(message) {
  return new HttpError(400, 'invalid_input', message);
}

function text(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!trimmed || countCharacters(trimmed) > 5000) {
    throw invalid('Comment text must contain 1 to 5,000 characters.');
  }
  return trimmed;
}

function newThread(body) {
  if (typeof body.page !== 'string' || !body.page) throw invalid('A page key is required.');
  if (typeof body.url !== 'string' || !body.url || countCharacters(body.url) > 2048) {
    throw invalid('A page URL of at most 2,048 characters is required.');
  }
  const url = URL.parse(body.url);
  if (!/^https?:\/\/[^/\\@\s]+\//i.test(body.url) || /[\s#\\]/.test(body.url) ||
      !url || url.username || url.password || url.pathname + url.search !== body.page) {
    throw invalid('The URL must be a full page address matching the page key.');
  }
  return { page: body.page, url: body.url, anchor: serializeAnchor(body.anchor),
    text: text(body.text), details: threadDetails(body) };
}

function decode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw invalid('The path contains invalid encoding.');
  }
}

/** Dispatch the service API and enforce route access and limits. */
export function createRouter({ people, threads, db, limit, trustProxy }) {
  const routes = [
    ['GET', /^\/health$/, null, () => ({ ok: db.prepare('SELECT 1').get() !== undefined })],
    ['POST', /^\/join$/, null, async ({ request }) => {
      const forwarded = trustProxy && request.headers['x-forwarded-for']?.split(',')[0].trim();
      limit(`join:${forwarded || request.socket.remoteAddress}`, 10);
      return people.join((await readBody(request)).token, request.headers['user-agent'] ?? '');
    }],
    ['GET', /^\/me$/, 'session', ({ actor }) => ({ name: actor.name })],
    ['GET', /^\/threads$/, 'any', ({ url }) => {
      const status = url.searchParams.get('status') ?? 'all';
      if (!['all', 'open', 'closed'].includes(status)) throw invalid('Status must be open, closed, or all.');
      return threads.list(url.searchParams.get('page'), status);
    }],
    ['POST', /^\/threads$/, 'any', async ({ request, actor }) =>
      threads.create(newThread(await readBody(request)), actor), 201],
    ['POST', /^\/presence$/, 'session', async ({ request, actor }) => {
      threads.reportPresence(presenceReports(await readBody(request)), actor);
      return ok;
    }],
    ['GET', /^\/threads\/(\d+)$/, 'any', ({ params }) => threads.get(params[0])],
    ['POST', /^\/threads\/(\d+)\/comments$/, 'any', async ({ request, params, actor }) => {
      const body = await readBody(request);
      return threads.reply(params[0], text(body.text), actor);
    }, 201],
    ['POST', /^\/threads\/(\d+)\/(close|reopen)$/, 'any', async ({ request, params, actor }) => {
      if (hasBody(request)) await readBody(request);
      return threads.changeStatus(params[0], params[1] === 'close' ? 'closed' : 'open', actor);
    }],
    ['DELETE', /^\/threads\/(\d+)\/comments\/(\d+)$/, 'any', ({ params, actor }) => {
      threads.deleteComment(...params, actor);
      return ok;
    }],
    ['DELETE', /^\/threads\/(\d+)$/, 'any', ({ params, actor }) => {
      threads.deleteThread(params[0], actor);
      return ok;
    }],
    ['POST', /^\/admin\/invites$/, 'admin', async ({ request }) => {
      const { name } = await readBody(request);
      return people.invite(personName(name));
    }, 201],
    ['GET', /^\/admin\/people$/, 'admin', () => people.list()],
    ['DELETE', /^\/admin\/people\/([^/]+)$/, 'admin', ({ params }) => {
      people.revokePerson(personName(decode(params[0])));
      return ok;
    }],
    ['DELETE', /^\/admin\/devices\/(\d+)$/, 'admin', ({ params }) => {
      people.revokeDevice(params[0]);
      return ok;
    }],
  ];

  return async (request, url) => {
    const path = (request.url?.split('?')[0] ?? url.pathname).replace(/^\/feedback(?=\/)/, '');
    for (const [method, pattern, access, handler, status = 200] of routes) {
      if (method !== request.method) continue;
      const match = pattern.exec(path);
      if (!match) continue;
      const actor = access && people.impersonate(
        people.authenticate(request.headers.authorization, access), request.headers['x-ui-feedback-as']);
      if (actor && !actor.admin) {
        const write = writes.has(method);
        const bucket = path === '/presence' ? 'presence' : write ? 'write' : 'read';
        limit(`device:${actor.device}:${bucket}`, write ? 30 : 120);
        if (!write) people.recordUse(actor);
      }
      if (method !== 'POST' && hasBody(request)) await readBody(request);
      return { status, data: await handler({ request, url, actor, params: match.slice(1) }) };
    }
    throw new HttpError(404, 'not_found', 'The route was not found.');
  };
}
