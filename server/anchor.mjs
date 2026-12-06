import { HttpError } from './http.mjs';

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const positive = value => Number.isFinite(value) && value > 0;
const size = value => record(value) && positive(value.width) && positive(value.height);

function shape(value, rectangle) {
  if (!record(value) || !Number.isFinite(value.x) || !Number.isFinite(value.y)) return false;
  return rectangle
    ? Number.isFinite(value.w) && value.w >= 0 && Number.isFinite(value.h) && value.h >= 0
    : !Object.hasOwn(value, 'w') && !Object.hasOwn(value, 'h');
}

function context(value) {
  return record(value) && typeof value.tag === 'string' && value.tag.length > 0 &&
    typeof value.id === 'string' && (value.role === null || typeof value.role === 'string') &&
    typeof value.name === 'string' && value.name.length <= 200 &&
    typeof value.outerHTML === 'string' && value.outerHTML.length <= 1000;
}

/** Validate and serialize an anchor for storage. */
export function serializeAnchor(anchor) {
  const invalid = () => new HttpError(400, 'invalid_input', 'The anchor has an invalid shape or context.');
  if (!record(anchor)) throw invalid();
  const rectangle = Object.hasOwn(anchor, 'rect');
  if (rectangle === Object.hasOwn(anchor, 'point') ||
      typeof anchor.selector !== 'string' || !anchor.selector.trim() ||
      (Object.hasOwn(anchor, 'shadowHosts') && (!Array.isArray(anchor.shadowHosts) ||
        !anchor.shadowHosts.every(selector => typeof selector === 'string' && selector.trim()))) ||
      !shape(rectangle ? anchor.rect : anchor.point, rectangle) ||
      !shape(anchor.fallback, rectangle) || !size(anchor.fallback.viewport) ||
      !size(anchor.viewport) || !positive(anchor.viewport.devicePixelRatio) ||
      !context(anchor.context) || typeof anchor.userAgent !== 'string') throw invalid();

  let serialized;
  try {
    serialized = JSON.stringify(anchor);
  } catch {
    throw invalid();
  }
  if (Buffer.byteLength(serialized) > 16 * 1024) {
    throw new HttpError(400, 'invalid_input', 'The anchor exceeds 16 KB.');
  }
  return serialized;
}
