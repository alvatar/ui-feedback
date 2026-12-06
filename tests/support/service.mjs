import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../../server/server.mjs';

export const admin = 'tests-only-admin-token-0123456789';
export const joinUrl = 'https://example.test/review?view=full';

/** Return a complete saved point anchor for API fixtures. */
export function pointAnchor(selector, context = {}) {
  const size = { width: 1200, height: 900 };
  return {
    selector, point: { x: 0.25, y: 0.5 },
    fallback: { x: 120, y: 180, viewport: size },
    context: { tag: 'div', id: '', role: null, name: '', outerHTML: '<div></div>', ...context },
    viewport: { ...size, devicePixelRatio: 1 }, userAgent: 'Feedback test fixture',
  };
}

/** Start a real HTTP service with its own SQLite database. */
export async function fixture(t, options = {}) {
  const dir = await mkdtemp(fileURLToPath(new URL('../../.test-db-', import.meta.url)));
  const settings = { database: join(dir, 'feedback.sqlite'), adminToken: admin, joinUrl,
    origins: [], trustProxy: false, ...options };
  const servers = new Set();

  async function start() {
    const server = createService(settings);
    servers.add(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return `http://127.0.0.1:${server.address().port}`;
  }
  async function stop() {
    for (const server of servers) {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      servers.delete(server);
    }
  }
  t.after(async () => {
    try {
      await stop();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  let url = await start();

  async function request(path, { method = 'GET', token, body, raw, headers = {} } = {}) {
    const result = await fetch(url + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      ...(raw?.[Symbol.asyncIterator] && { duplex: 'half' }),
    });
    const responseText = await result.text();
    const data = responseText ? JSON.parse(responseText) : undefined;
    return { status: result.status, headers: result.headers, data, text: responseText };
  }
  const invite = name => request('/admin/invites', { method: 'POST', token: admin, body: { name } });
  const joinDevice = (token, headers) => request('/join', { method: 'POST', body: { token }, headers });
  async function person(name, headers) {
    return (await joinDevice((await invite(name)).data.token, headers)).data.session;
  }
  return {
    settings, get url() { return url; }, request, invite, joinDevice, person,
    async restart() { await stop(); url = await start(); },
  };
}
