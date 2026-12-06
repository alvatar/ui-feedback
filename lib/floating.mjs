import { button, clamp, element, moveTo, placeNear } from './dom.mjs';
import { readStored, writeStored } from './state.mjs';

const key = 'ui-feedback:button';

function position(button, saved) {
  const { width, height } = button.getBoundingClientRect();
  return {
    x: clamp(saved?.x ?? innerWidth - width - 24, 0, innerWidth - width),
    y: clamp(saved?.y ?? innerHeight - height - 24, 0, innerHeight - height),
  };
}

/** Mount and manage the draggable floating button and its menu. */
export function createFloating(surface, storage, state, actions) {
  const control = button('Not invited', { class: 'floating signed-out' });
  const visibility = button('Hide comments');
  const add = button('Add comment');
  const threads = button('Threads');
  const menu = element('div', { class: 'panel menu', 'aria-label': 'Feedback menu' }, visibility, add, threads);
  menu.hidden = true;
  surface.append(control, menu);

  let saved = readStored(storage, key);
  if (!Number.isFinite(saved?.x) || !Number.isFinite(saved?.y)) saved = null;
  let pointer = null;
  let wasDrag = false;

  function layout() {
    const { x, y } = position(control, saved);
    moveTo(control, x, y);
    if (!menu.hidden) placeNear(menu, control.getBoundingClientRect(), true);
  }

  control.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: position(control, saved) };
    wasDrag = false;
    control.setPointerCapture(event.pointerId);
  });
  control.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!wasDrag && Math.hypot(dx, dy) < 4) return;
    wasDrag = true;
    saved = position(control, { x: pointer.origin.x + dx, y: pointer.origin.y + dy });
    layout();
  });
  function stop(event) {
    if (pointer?.id !== event.pointerId) return;
    if (wasDrag) writeStored(storage, key, saved);
    pointer = null;
  }
  control.addEventListener('pointerup', stop);
  control.addEventListener('pointercancel', stop);
  control.addEventListener('click', event => {
    if (state.session && (event.detail === 0 || !wasDrag)) actions.menu();
    wasDrag = false;
  });
  visibility.addEventListener('click', actions.visibility);
  add.addEventListener('click', actions.add);
  threads.addEventListener('click', actions.threads);

  return {
    layout,
    reference: () => control.getBoundingClientRect(),
    update(open) {
      const signedIn = Boolean(state.session);
      control.textContent = signedIn ? String(open) : 'Not invited';
      control.classList.toggle('signed-out', !signedIn);
      control.setAttribute('aria-label', signedIn ? `Feedback (${open} open thread${open === 1 ? '' : 's'})` : 'Not invited');
      if (signedIn) control.setAttribute('aria-expanded', String(state.menu));
      else control.removeAttribute('aria-expanded');
      menu.hidden = !state.menu;
      visibility.textContent = state.marks ? 'Hide comments' : 'Show comments';
      layout();
    },
  };
}
