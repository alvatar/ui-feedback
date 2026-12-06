import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

const documentPaths = new Set(['/', '/example', '/example/', '/example/index.html']);
const assetTypes = { mjs: 'text/javascript', css: 'text/css' };

/** Serve the example page and its browser modules. */
export async function serveExample(request, response, path) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (path === '/favicon.ico') {
    response.writeHead(204).end();
    return true;
  }
  const isDocument = documentPaths.has(path);
  const asset = /^\/(?:example|lib)\/(?:[a-z][a-z0-9-]*\/)*[a-z][a-z0-9-]*\.(mjs|css)$/.exec(path);
  if (!isDocument && !asset) return false;

  const file = new URL(isDocument ? 'example/index.html' : path.slice(1), root);
  try {
    const contents = await readFile(file);
    response.writeHead(200, {
      'Content-Type': `${isDocument ? 'text/html' : assetTypes[asset[1]]}; charset=utf-8`,
      'Content-Security-Policy': "default-src 'self'",
    });
    response.end(request.method === 'HEAD' ? undefined : contents);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}
