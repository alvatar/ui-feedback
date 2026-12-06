import { realpathSync } from 'node:fs';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { openDatabase } from './database.mjs';
import { serveExample } from './example.mjs';
import { cors, HttpError, json } from './http.mjs';
import { peopleStore } from './people.mjs';
import { createLimiter } from './rate-limit.mjs';
import { createRouter } from './routes.mjs';
import { readSettings } from './settings.mjs';
import { threadStore } from './threads.mjs';

/** Create the HTTP service without binding it to a port. */
export function createService(settings) {
  const { database, now = Date.now, origins = [], trustProxy = false } = settings;
  const db = openDatabase(database);
  const timestamp = () => new Date(now()).toISOString();
  const people = peopleStore(db, settings, timestamp);
  const threads = threadStore(db, timestamp, people.recordUse);
  const route = createRouter({ people, threads, db, limit: createLimiter(now), trustProxy });

  const server = createServer(async (request, response) => {
    try {
      if (cors(request, response, origins)) return;
      const url = new URL(request.url, 'http://localhost');
      if (await serveExample(request, response, url.pathname)) return;
      const { status, data } = await route(request, url);
      json(response, status, data);
    } catch (error) {
      if (error instanceof HttpError) {
        json(response, error.status, { error: error.code, message: error.message }, error.headers);
      } else {
        console.error(error);
        json(response, 500, { error: 'internal_error', message: 'The service could not complete the request.' });
      }
    }
  });
  server.once('close', () => db.close());
  return server;
}

// Node resolves symbolic links in the module's own URL, so compare the resolved path.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const settings = readSettings();
    const server = createService(settings);
    server.on('error', error => {
      console.error(`UI_FEEDBACK_LISTEN: ${error.message}`);
      process.exitCode = 1;
    });
    server.listen(settings.port, settings.host, () => {
      console.log(`Listening on ${settings.host}:${server.address().port}`);
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
