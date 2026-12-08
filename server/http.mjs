const maxBody = 64 * 1024;

/** A public error returned to the API caller. */
export class HttpError extends Error {
  constructor(status, code, message, headers = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

/** Return the public error for a missing resource. */
export function notFound(kind) {
  return new HttpError(404, 'not_found', `${kind} was not found.`);
}

/** Send a JSON response with caching disabled. */
export function json(response, status, value, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(value));
}

/** Read one JSON object within the request size limit. */
export async function readBody(request) {
  function tooLarge() {
    request.resume();
    throw new HttpError(413, 'body_too_large', 'The request body exceeds 64 KB.');
  }
  if (Number(request.headers['content-length']) > maxBody) tooLarge();

  let size = 0;
  const buffers = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBody) tooLarge();
    buffers.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(buffers).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new HttpError(400, 'invalid_json', 'The request body must be a JSON object.');
}

/** Set CORS headers and handle browser preflights. */
export function cors(request, response, origins) {
  const origin = request.headers.origin;
  const allowed = origins.includes(origin);
  if (origins.length) response.setHeader('Vary', 'Origin');
  if (allowed) {
    response.setHeader('Access-Control-Allow-Origin', origin);
    response.setHeader('Access-Control-Expose-Headers', 'Retry-After');
  }
  if (request.method !== 'OPTIONS' || !request.headers['access-control-request-method']) return false;
  if (!allowed) throw new HttpError(403, 'origin_forbidden', 'This origin is not allowed.');
  response.writeHead(204, {
    'Access-Control-Allow-Methods': 'GET, POST, DELETE',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-UI-Feedback-As',
  }).end();
  return true;
}
