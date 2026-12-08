import { takeInvite, watchAddress } from './address.mjs';
import { captureContext, readPageState } from './capture.mjs';
import { createClient } from './client.mjs';
import { element, placeNear, reference } from './dom.mjs';
import { createFloating } from './floating.mjs';
import { createMarks } from './marks.mjs';
import { watchPanelDismissal } from './panel-dismissal.mjs';
import { composer, threadList, threadPanel } from './panels.mjs';
import { createPresenceReporter } from './presence.mjs';
import { createSelection } from './selection.mjs';
import { viewState } from './state.mjs';
import { styles } from './styles.mjs';
import { createThreadCache } from './thread-cache.mjs';
import { createHost, raiseHost } from './top-layer.mjs';
import { createViewport } from './viewport.mjs';

const pageKey = () => location.pathname + location.search;

function getStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Mount the feedback widget and return a handle that removes it. */
export function mount({ endpoint, state: readState }) {
  const life = new AbortController();
  const storage = getStorage();
  const state = viewState(storage);
  const host = createHost();
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(styles);
  shadow.adoptedStyleSheets = [sheet];
  const surface = element('div', { class: 'surface' });
  shadow.append(surface);

  let joinRequest = 0;
  let frame = 0;
  let showClosed = true;
  let open = null;
  let draft = null;
  const statusWrites = new Map();
  const commentWrites = new Map();

  const session = () => life.signal.aborted ? undefined : state.session?.session;
  const request = createClient(endpoint, life.signal, session, refused);
  const cache = createThreadCache(pageKey(), { request, session, changed: render });
  const viewport = createViewport(surface, life.signal, schedule);
  const pageState = () => readPageState(readState);
  const presence = createPresenceReporter(request, pageState, life.signal);
  const marks = createMarks(surface, life.signal, schedule, openThread, presence);
  const floating = createFloating(surface, storage, state, viewport, {
    menu() {
      state.toggleMenu();
      if (state.menu) raiseHost(host);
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
      raiseHost(host);
      selection.start();
      render();
    },
    threads() {
      raiseHost(host);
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
      if (allPages) cache.refresh(true);
    },
    showClosed(value) {
      showClosed = value;
      render();
    },
    open(thread) {
      if (thread.page !== cache.page) {
        list.address(thread.url);
        return;
      }
      marks.scrollTo(thread);
      list.root.hidden = true;
      openThread(thread.id, thread);
    },
  });
  const selection = createSelection(surface, shadow, life.signal, {
    canStart: () => !draft?.pending,
    chosen,
    cancel() { if (!draft?.pending) cancelDraft(); },
  });
  const panels = new ResizeObserver(schedule);
  panels.observe(list.root, { box: 'border-box' });
  life.signal.addEventListener('abort', () => panels.disconnect(), { once: true });

  function placeDraft(bounds) {
    placeNear(draft.root, reference(draft.shape), bounds);
    const field = shadow.activeElement;
    if (field?.localName === 'textarea' && draft.root.contains(field)) {
      const panel = draft.root.getBoundingClientRect();
      const top = panel.top + draft.root.clientTop;
      const bottom = top + draft.root.clientHeight;
      const box = field.getBoundingClientRect();
      if (box.top < top) draft.root.scrollTop += box.top - top;
      else if (box.bottom > bottom) draft.root.scrollTop += box.bottom - bottom;
    }
  }

  function schedule() {
    if (frame || life.signal.aborted) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const bounds = viewport.measure();
      marks.layout(bounds);
      floating.layout(bounds);
      if (!list.root.hidden) placeNear(list.root, floating.reference(), bounds, true);
      if (draft) placeDraft(bounds);
      if (open) {
        const thread = cache.current.find(item => item.id === open.id);
        const point = thread && marks.position(thread);
        placeNear(open.root, point ? reference(point) : floating.reference(), bounds);
      }
    });
  }

  function render() {
    if (life.signal.aborted) return;
    const threads = cache.current;
    floating.update(threads.filter(thread => thread.status === 'open').length);
    marks.setThreads(state.session && state.marks
      ? threads.filter(thread => showClosed || thread.status === 'open') : []);
    if (!list.root.hidden) list.render(list.allPages ? cache.all : threads, cache.page);
    if (open) {
      const current = threads.find(thread => thread.id === open.id);
      if (current) open.render(current, state.session?.name);
      else dismissThread();
    }
    schedule();
  }

  async function refresh() {
    if (await cache.refresh() && !list.root.hidden && list.allPages) cache.refresh(true);
  }

  function resetThreads() {
    cache.reset();
    presence.reset();
    statusWrites.clear();
    commentWrites.clear();
  }

  function refused(token) {
    if (session() !== token) return;
    state.refuseSession(token);
    resetThreads();
    list.root.hidden = true;
    dismissThread();
    cancelDraft();
    render();
  }

  function dismissThread() {
    if (open) {
      panels.unobserve(open.root);
      open.root.remove();
    }
    open = null;
  }

  function openThread(id, known = cache.current.find(thread => thread.id === id)) {
    if (!known || !session()) return;
    raiseHost(host);
    dismissThread();
    cache.remember(known);
    const path = `/threads/${id}`;
    async function change(suffix, method, body, update, queue, remove = false) {
      const key = cache.page;
      const token = session();
      if (!token) return;
      async function perform() {
        if (session() !== token) return;
        const result = await request(path + suffix, { method, body });
        if (cache.apply(id, key, token, latest => update(result, latest), remove)) refresh();
      }
      if (!queue) return perform();
      const previous = queue.get(id);
      const pending = previous ? previous.catch(() => {}).then(perform) : perform();
      queue.set(id, pending);
      try {
        await pending;
      } finally {
        if (queue.get(id) === pending) queue.delete(id);
      }
    }
    open = threadPanel(surface, id, {
      dismiss: dismissThread,
      reply: text => change('/comments', 'POST', { text }, (comment, thread = known) => ({
        ...thread, comments: [...thread.comments.filter(row => row.id !== comment.id), comment]
          .sort((a, b) => a.id - b.id),
      }), commentWrites),
      changeStatus: action => change(`/${action}`, 'POST', undefined,
        ({ status, closedAt, closedBy }, thread) => thread && { ...thread, status, closedAt, closedBy }, statusWrites),
      deleteComment: comment => change(`/comments/${comment}`, 'DELETE', undefined, (_, thread = known) => {
        const comments = thread.comments.filter(row => row.id !== comment);
        return comments.length ? { ...thread, comments } : null;
      }, commentWrites),
      deleteThread: () => change('', 'DELETE', undefined, () => null, undefined, true),
    });
    panels.observe(open.root, { box: 'border-box' });
    render();
    refresh();
  }

  function cancelDraft() {
    if (draft) panels.unobserve(draft.root);
    selection.stop();
    draft = null;
  }

  function chosen(anchor, shape, node) {
    const state = pageState();
    const details = { ...captureContext(node, host), ...(state && { state }) };
    if (draft) {
      draft.anchor = anchor;
      draft.details = details;
      draft.shape = shape;
      placeDraft(viewport.measure());
      return;
    }
    raiseHost(host);
    const key = cache.page;
    const url = location.origin + key;
    const form = composer(async text => {
      const token = session();
      if (!token) return;
      const body = { page: key, url, anchor: draft.anchor, text, ...draft.details };
      const thread = await request('/threads', { method: 'POST', body });
      if (draft?.root === form.root) cancelDraft();
      if (cache.apply(thread.id, key, token, () => thread)) refresh();
    }, cancelDraft);
    draft = { root: form.root, get pending() { return form.pending; }, anchor, shape, details };
    selection.show(form.root);
    form.focus();
    placeDraft(viewport.measure());
    panels.observe(form.root, { box: 'border-box' });
  }

  function joinFromAddress() {
    const invite = takeInvite();
    if (!invite) return false;
    const run = ++joinRequest;
    request('/join', { method: 'POST', body: { token: invite }, join: true })
      .then(joined => {
        if (life.signal.aborted || run !== joinRequest) return;
        resetThreads();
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
    const changed = cache.move(pageKey());
    if (changed) {
      state.setMenu(false);
      list.address('');
      dismissThread();
      cancelDraft();
      render();
    }
    if (!joinFromAddress() && changed) refresh();
  }

  watchAddress(addressChanged, life.signal);
  watchPanelDismissal(surface, floating.control, life.signal, {
    active: () => state.menu || !list.root.hidden || Boolean(open),
    dismiss() {
      if (state.menu) {
        state.setMenu(false);
        render();
      } else if (!list.root.hidden) list.root.hidden = true;
      else if (!open?.cancelConfirmation()) dismissThread();
    },
  });
  const timer = setInterval(() => {
    if (state.marks) refresh();
  }, 30_000);

  render();
  if (!joinFromAddress()) refresh();

  return {
    /** Remove the widget, cancel its requests, and stop observing the page. */
    unmount() {
      if (life.signal.aborted) return;
      cancelDraft();
      life.abort();
      clearInterval(timer);
      cancelAnimationFrame(frame);
      marks.destroy();
      host.remove();
    },
  };
}
