/** Keep the current page and all-page lists synchronized with requests and local writes. */
export function createThreadCache(initialPage, { request, session, changed }) {
  const current = { rows: [], revision: 0 };
  const all = { rows: [], revision: 0 };
  const deleted = new Set();
  let page = initialPage;

  function clear(scope) {
    scope.revision++;
    scope.rows = [];
  }

  return {
    get page() { return page; },
    get current() { return current.rows; },
    get all() { return all.rows; },
    move(next) {
      if (page === next) return false;
      page = next;
      clear(current);
      return true;
    },
    reset() {
      clear(current);
      clear(all);
      deleted.clear();
    },
    remember(thread) {
      if (deleted.has(thread.id)) return;
      if (!current.rows.some(row => row.id === thread.id)) current.rows.push(thread);
    },
    async refresh(allPages = false) {
      const token = session();
      if (!token) return false;
      const scope = allPages ? all : current;
      const revision = ++scope.revision;
      const path = allPages ? '/threads' : `/threads?page=${encodeURIComponent(page)}`;
      const valid = () => scope.revision === revision && session() === token;
      try {
        const rows = await request(path);
        if (!valid()) return false;
        scope.rows = rows.filter(row => !deleted.has(row.id));
        changed();
      } catch {
        // Keep the last view if a background refresh temporarily fails.
      }
      return valid();
    },
    apply(id, key, token, update, remove = false) {
      if (session() !== token || deleted.has(id)) return false;
      const previous = current.rows.find(row => row.id === id) ?? all.rows.find(row => row.id === id);
      const next = update(previous);
      if (next === undefined) return false;
      if (remove) deleted.add(id);
      for (const scope of key === page ? [current, all] : [all]) {
        scope.revision++;
        scope.rows = scope.rows.filter(row => row.id !== id);
        if (next) scope.rows.push(next);
        scope.rows.sort((a, b) => a.id - b.id);
      }
      changed();
      return true;
    },
  };
}
