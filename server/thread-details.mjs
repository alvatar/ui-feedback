import { presenceBatchLimit, snapshotLimit, stateLimit } from '../lib/thread-details.mjs';
import { HttpError } from './http.mjs';

const locationFields = new Set(['role', 'name', 'heading']);
const markStates = new Set(['visible', 'hidden', 'gone']);
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function invalid(message) {
  return new HttpError(400, 'invalid_input', message);
}

function object(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function shortString(value, field) {
  if (typeof value !== 'string' || !value || value !== value.trim() || Array.from(value).length > stateLimit) {
    throw invalid(`${field} must have 1 to ${stateLimit} characters and no surrounding whitespace.`);
  }
  return value;
}

/** Validate and collect optional context on a new thread. */
export function threadDetails({ state, location, snapshot }) {
  const details = {};
  if (state !== undefined) details.state = shortString(state, 'State');
  if (location !== undefined) {
    if (!object(location) || Object.keys(location).some(key => !locationFields.has(key))) {
      throw invalid('Location may contain only role, name, and heading.');
    }
    details.location = Object.fromEntries(Object.entries(location)
      .map(([key, value]) => [key, shortString(value, `Location ${key}`)]));
  }
  if (snapshot !== undefined) {
    if (typeof snapshot !== 'string' || !snapshot || Buffer.byteLength(snapshot) > snapshotLimit) {
      throw invalid(`Snapshot must be HTML of 1 to ${snapshotLimit} bytes.`);
    }
    details.snapshot = snapshot;
  }
  return details;
}

/** Validate a batch of browser observations before any are written. */
export function presenceReports({ reports }) {
  if (!Array.isArray(reports) || !reports.length || reports.length > presenceBatchLimit) {
    throw invalid(`Reports must contain 1 to ${presenceBatchLimit} observations.`);
  }
  const ids = new Set();
  return reports.map(report => {
    if (!object(report)) throw invalid('Each observation must be an object.');
    const { id, mark, at, state } = report;
    if (!Number.isSafeInteger(id) || id < 1 || ids.has(id)) {
      throw invalid('Each report must have a different positive integer thread ID.');
    }
    ids.add(id);
    if (!markStates.has(mark)) throw invalid('Mark must be visible, hidden, or gone.');
    const time = typeof at === 'string' && timestamp.test(at) ? Date.parse(at) : NaN;
    if (!Number.isFinite(time) || new Date(time).toISOString() !== at) {
      throw invalid('Observation time must be an ISO UTC timestamp.');
    }
    return { id, mark, at, ...(state !== undefined && { state: shortString(state, 'State') }) };
  });
}
