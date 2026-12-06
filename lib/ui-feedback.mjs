import { takeInvite, watchAddress } from './address.mjs';
import { createClient } from './client.mjs';
import { element, placeNear, reference } from './dom.mjs';
import { createFloating } from './floating.mjs';
import { createMarks } from './marks.mjs';
import { composer, threadList, threadPanel } from './panels.mjs';
import { createSelection } from './selection.mjs';
import { viewState } from './state.mjs';
import { styles } from './styles.mjs';

const pageKey = () => location.pathname + location.search;

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Mount the feedback widget and return a handle that removes it. */
export function mount({ endpoint }) {
  const life = new AbortController();
  const storage = getStorage();
  const state = viewState(storage);
  const host = element('div');
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  shadow.adoptedStyleSheets = [sheet];
  const surface = element('div', { class: 'surface' });
  shadow.append(surface);
  document.body.append(host);

  let page = pageKey();
  let threads = [];
  let everyPage = [];
  let pageRequest = 0;
  let joinRequest = 0;
  let allRequest = 0;
  let frame = 0;
  let showClosed = true;
  let open = null;
  let draft = null;

  const request = createClient(endpoint, life.signal, () => state.session?.session, refused);
  const marks = createMarks(surface, life.signal, schedule, openThread);
  const floating = createFloating(surface, storage, state, {
    menu() {
      state.toggleMenu();
      render();
      if (state.menu) refresh();
    },
    visibility() {
      state.toggleMarks();
      render();
      if (state.marks) refresh();
    },
    add() {
      state.setMenu(false);
      list.root.hidden = true;
      dismissThread();
      selection.start();
      render();
    },
    threads() {
      state.setMenu(false);
      list.root.hidden = false;
      list.address('');
      render();
      refresh();
    },
  });
  const list = threadList(surface, {
    close() { list.root.hidden = true; },
    scope(allPages) {
      render();
      if (allPages) refreshAll();
    },
    showClosed(value) {
      showClosed = value;
      render();
    },
    open(thread) {
      if (thread.page !== page) {
        list.address(thread.url);
        return;
      }
      marks.scrollTo(thread);
      list.root.hidden = true;
      openThread(thread.id, thread);
    },
  });
  const selection = createSelection(surface, shadow, life.signal, { chosen, cancel: cancelDraft });

  function schedule() {
    if (frame || life.signal.aborted) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      marks.layout();
      floating.layout();
      if (!list.root.hidden) placeNear(list.root, floating.reference(), true);
      if (draft) placeNear(draft.root, reference(draft.shape));
      if (open) {
        const thread = threads.find(item => item.id === open.id);
        const point = thread && marks.position(thread);
        placeNear(open.root, point ? reference(point) : floating.reference());
      }
    });
  }

  function render() {
    if (life.signal.aborted) return;
    floating.update(threads.filter(thread => thread.status === 'open').length);
    marks.setThreads(state.session && state.marks
      ? threads.filter(thread => showClosed || thread.status === 'open') : []);
    if (!list.root.hidden) list.render(list.allPages ? everyPage : threads, page);
    if (open) {
      const current = threads.find(thread => thread.id === open.id);
      if (current) open.render(current, state.session?.name);
      else dismissThread();
    }
    schedule();
  }

  async function refresh() {
    if (!state.session || life.signal.aborted) return;
    const run = ++pageRequest;
    try {
      const result = await request(`/threads?page=${encodeURIComponent(page)}`);
      if (run === pageRequest) {
        threads = result;
        render();
      }
    } catch {
      // Keep the last view if a background refresh temporarily fails.
    }
    if (run === pageRequest && !list.root.hidden && list.allPages) refreshAll();
  }

  async function refreshAll() {
    if (!state.session || life.signal.aborted) return;
    const run = ++allRequest;
    try {
      const result = await request('/threads');
      if (run === allRequest) {
        everyPage = result;
        render();
      }
    } catch {
      // The next refresh can retry the list.
    }
  }

  function refused(token) {
    if (state.session?.session !== token || life.signal.aborted) return;
    state.setSession(null);
    pageRequest++;
    allRequest++;
    threads = [];
    everyPage = [];
    list.root.hidden = true;
    dismissThread();
    cancelDraft();
    render();
  }

  function applyThread(thread, id, key, session) {
    if (life.signal.aborted || state.session?.session !== session) return;
    function update(rows) {
      const next = rows.filter(row => row.id !== id);
      if (thread) next.push(thread);
      return next.sort((a, b) => a.id - b.id);
    }
    allRequest++;
    everyPage = update(everyPage);
    if (page === key) {
      pageRequest++;
      threads = update(threads);
    }
    render();
    refresh();
  }

  function dismissThread() {
    open?.root.remove();
    open = null;
  }

  function openThread(id, known = threads.find(thread => thread.id === id)) {
    if (!known || !state.session) return;
    if (!threads.some(thread => thread.id === id)) threads = [...threads, known];
    dismissThread();
    const path = `/threads/${id}`;
    async function change(suffix, method, body, readBack = false) {
      const key = page;
      const session = state.session?.session;
      if (!session) return;
      let result = await request(path + suffix, { method, body });
      if (readBack) {
        try {
          result = await request(path);
        } catch (error) {
          if (error.status !== 404) throw error;
          result = null;
        }
      }
      applyThread(method === 'DELETE' && !readBack ? null : result, id, key, session);
    }
    open = threadPanel(surface, id, {
      dismiss: dismissThread,
      reply: text => change('/comments', 'POST', { text }, true),
      changeStatus: action => change(`/${action}`, 'POST'),
      deleteComment: comment => change(`/comments/${comment}`, 'DELETE', undefined, true),
      deleteThread: () => change('', 'DELETE'),
    });
    render();
    refresh();
  }

  function cancelDraft() {
    selection.stop();
    draft = null;
  }

  function chosen(anchor, shape) {
    const key = page;
    const url = location.origin + key;
    const form = composer(async text => {
      const session = state.session?.session;
      if (!session) return;
      const thread = await request('/threads', { method: 'POST', body: { page: key, url, anchor, text } });
      if (draft?.root === form.root) cancelDraft();
      applyThread(thread, thread.id, key, session);
    }, cancelDraft);
    draft = { root: form.root, shape };
    selection.show(form.root);
    placeNear(form.root, reference(shape));
    form.focus();
  }

  function joinFromAddress() {
    const invite = takeInvite();
    if (!invite) return false;
    const run = ++joinRequest;
    request('/join', { method: 'POST', body: { token: invite }, join: true })
      .then(joined => {
        if (life.signal.aborted || run !== joinRequest) return;
        state.setSession(joined);
        render();
      })
      .catch(() => {})
      .finally(() => {
        if (run === joinRequest) refresh();
      });
    return true;
  }

  function addressChanged() {
    const next = pageKey();
    const changed = next !== page;
    if (changed) {
      page = next;
      pageRequest++;
      threads = [];
      state.setMenu(false);
      list.address('');
      dismissThread();
      cancelDraft();
      render();
    }
    if (!joinFromAddress() && changed) refresh();
  }

  const unwatch = watchAddress(addressChanged);
  window.addEventListener('pointerdown', event => {
    if (state.menu && !event.composedPath().includes(host)) {
      state.setMenu(false);
      render();
    }
  }, { signal: life.signal, capture: true });
  const timer = setInterval(() => {
    if (state.marks) refresh();
  }, 30_000);

  render();
  if (!joinFromAddress()) refresh();

  return {
    /** Remove the widget, cancel its requests, and release browser hooks. */
    unmount() {
      if (life.signal.aborted) return;
      cancelDraft();
      life.abort();
      clearInterval(timer);
      cancelAnimationFrame(frame);
      unwatch();
      marks.destroy();
      host.remove();
    },
  };
}
