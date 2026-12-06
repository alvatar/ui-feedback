import { button, element } from './dom.mjs';

function panel(title, className = '') {
  return element('section', { class: `panel ${className}`, role: 'dialog', 'aria-label': title });
}

function dismissButton(label, attributes) {
  return button('×', { class: 'dismiss', 'aria-label': label, ...attributes });
}

/** Create the panel's close button with an accessible action label. */
export function panelDismiss(label, callback) {
  const dismiss = dismissButton(label);
  dismiss.addEventListener('click', callback);
  return dismiss;
}

function panelHeader(title, dismiss) {
  return element('header', {}, element('h2', {}, title), dismiss);
}

function showError(alert, error) {
  alert.textContent = error.message;
  alert.hidden = false;
}

async function runAction(control, alert, action) {
  if (control.disabled) return;
  control.disabled = true;
  alert.hidden = true;
  try {
    await action();
  } catch (failure) {
    showError(alert, failure);
  } finally {
    control.disabled = false;
  }
}

function textForm(label, action, callback) {
  const input = element('textarea', { 'aria-label': label, required: '', placeholder: label });
  const submit = button(action, { class: 'primary', type: 'submit' });
  const actions = element('div', { class: 'actions' }, submit);
  const error = element('p', { class: 'error', role: 'alert' });
  error.hidden = true;
  const form = element('form', {}, input, actions, error);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (!input.value.trim()) {
      showError(error, new Error('Enter a comment.'));
      return;
    }
    await runAction(submit, error, async () => {
      await callback(input.value);
      input.value = '';
    });
  });
  return { form, input };
}

/** Build the comment composer shown beside a new selection. */
export function composer(post, cancel) {
  const root = panel('Add comment', 'sheet');
  root.setAttribute('aria-modal', 'true');
  const dismiss = dismissButton('Cancel', { type: 'reset' });
  const status = element('p', { role: 'status', class: 'posting-status' });
  const draft = textForm('Comment', 'Post', async value => {
    dismiss.disabled = true;
    draft.form.setAttribute('aria-busy', 'true');
    status.textContent = 'Posting comment…';
    try {
      await post(value);
    } finally {
      dismiss.disabled = false;
      draft.form.removeAttribute('aria-busy');
      status.textContent = '';
    }
  });
  draft.form.addEventListener('reset', event => {
    event.preventDefault();
    if (!dismiss.disabled) cancel();
  });
  draft.form.prepend(panelHeader('Add comment', dismiss));
  root.append(draft.form, status);
  return {
    root,
    get pending() { return dismiss.disabled; },
    focus: () => draft.input.focus({ preventScroll: true }),
  };
}

/** Build the page and all-pages thread list. */
export function threadList(surface, actions) {
  const root = panel('Threads', 'thread-list');
  const all = element('input', { type: 'checkbox' });
  const showClosed = element('input', { type: 'checkbox', checked: '' });
  const rows = element('ul', { role: 'list' });
  const empty = element('p', {}, 'No threads.');
  const address = element('output');
  root.append(panelHeader('Threads', panelDismiss('Close panel', actions.close)),
    element('label', {}, all, 'All pages'), element('label', {}, showClosed, 'Show closed'),
    rows, empty, address);
  surface.append(root);
  root.hidden = true;
  let previous = '';

  all.addEventListener('change', () => {
    address.textContent = '';
    actions.scope(all.checked);
  });
  showClosed.addEventListener('change', () => actions.showClosed(showClosed.checked));

  return {
    root,
    get allPages() { return all.checked; },
    address(url) { address.textContent = url; },
    render(threads, page) {
      const key = JSON.stringify([threads, page]);
      if (key === previous) return;
      previous = key;
      const ordered = [...threads].sort((a, b) => Number(a.status === 'closed') - Number(b.status === 'closed'));
      rows.replaceChildren(...ordered.map(thread => {
        const text = thread.comments[0]?.text ?? '';
        const choose = button(`#${thread.id} · ${thread.status === 'open' ? 'Open' : 'Closed'} · ${text}`);
        choose.addEventListener('click', () => actions.open(thread));
        const row = element('li', {}, choose);
        if (thread.page !== page) row.append(element('div', {}, thread.page));
        return row;
      }));
      empty.hidden = ordered.length > 0;
    },
  };
}

function owned(comment, name) {
  return comment.author === name && !comment.authorIsAgent;
}

function confirmAction(label, question, callback, error) {
  const control = button(label);
  control.addEventListener('click', () => {
    if (window.confirm(question)) runAction(control, error, callback);
  });
  return control;
}

/** Build the read/reply panel and its actions for one thread. */
export function threadPanel(surface, id, actions) {
  const root = panel('Thread', 'sheet');
  const list = element('ul', { class: 'comments' });
  const reply = textForm('Reply', 'Reply', actions.reply);
  const error = element('p', { class: 'error', role: 'alert' });
  error.hidden = true;
  const status = button('Close thread');
  const remove = confirmAction('Delete thread', 'Delete this thread?', actions.deleteThread, error);
  const footer = element('div', { class: 'actions' }, status, remove);
  root.append(panelHeader(`Thread #${id}`, panelDismiss('Close thread view', actions.dismiss)),
    list, reply.form, footer, error);
  surface.append(root);

  let previous = '';
  let closed = false;
  status.addEventListener('click', () => runAction(status, error,
    () => actions.changeStatus(closed ? 'reopen' : 'close')));

  return {
    id,
    root,
    render(thread, name) {
      closed = thread.status === 'closed';
      status.textContent = closed ? 'Reopen thread' : 'Close thread';
      remove.hidden = !thread.comments.every(comment => owned(comment, name));
      const key = JSON.stringify([thread.comments, name]);
      if (key === previous) return;
      previous = key;
      list.replaceChildren(...thread.comments.map(comment => {
        const row = element('li', {},
          element('strong', {}, comment.author), ' ',
          element('time', { datetime: comment.created }, comment.created),
          element('p', {}, comment.text));
        if (owned(comment, name)) {
          row.append(confirmAction('Delete comment', 'Delete this comment?',
            () => actions.deleteComment(comment.id), error));
        }
        return row;
      }));
    },
  };
}
