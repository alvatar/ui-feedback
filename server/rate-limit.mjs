import { HttpError } from './http.mjs';

const minute = 60_000;

/** Make an in-memory limiter with an injectable clock. */
export function createLimiter(now) {
  const buckets = new Map();
  let nextSweep = 0;
  return (key, limit) => {
    const time = now();
    if (time >= nextSweep) {
      for (const [id, bucket] of buckets) if (bucket.until <= time) buckets.delete(id);
      nextSweep = time + minute;
    }
    let bucket = buckets.get(key);
    if (!bucket || time >= bucket.until) {
      bucket = { until: time + minute, count: 0 };
      buckets.set(key, bucket);
    }
    if (bucket.count >= limit) {
      throw new HttpError(429, 'rate_limit', 'Too many requests. Try again later.', {
        'Retry-After': String(Math.ceil((bucket.until - time) / 1000)),
      });
    }
    bucket.count++;
  };
}
