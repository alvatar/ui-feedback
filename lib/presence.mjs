import { presenceBatchLimit } from './thread-details.mjs';

/** Batch mark observations and retry transient delivery failures while they remain relevant. */
export function createPresenceReporter(request, pageState, signal) {
  const pending = new Map();
  let active = new Set();
  let timer;
  let sending = false;
  let delay = 0;
  let generation = 0;

  function schedule() {
    if (timer !== undefined || sending || !pending.size || signal.aborted) return;
    timer = setTimeout(send, delay);
  }

  async function send() {
    timer = undefined;
    sending = true;
    const run = generation;
    const reports = [...pending.values()].slice(0, presenceBatchLimit);
    for (const { id } of reports) pending.delete(id);
    try {
      await request('/presence', { method: 'POST', body: { reports } });
      delay = 0;
    } catch (error) {
      if (generation === run && (!error.status || error.status >= 500 || error.status === 429)) {
        for (const report of reports) {
          if (active.has(report.id) && !pending.has(report.id)) pending.set(report.id, report);
        }
        delay = error.status === 429 ? (error.retryAfter || 60) * 1000 : Math.min(delay * 2 || 1000, 30_000);
      }
    } finally {
      sending = false;
      schedule();
    }
  }

  function reset() {
    generation++;
    clearTimeout(timer);
    timer = undefined;
    delay = 0;
    pending.clear();
    active.clear();
  }

  signal.addEventListener('abort', reset, { once: true });
  return {
    keep(ids) {
      active = ids;
      for (const id of pending.keys()) if (!ids.has(id)) pending.delete(id);
      if (!pending.size) {
        clearTimeout(timer);
        timer = undefined;
      }
    },
    observe(id, mark) {
      const at = new Date().toISOString();
      const state = pageState();
      pending.set(id, { id, mark, at, ...(state && { state }) });
      schedule();
    },
    reset,
  };
}
