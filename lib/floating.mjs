import { button, clamp, element, moveTo, placeNear } from './dom.mjs';
import { panelDismiss } from './panels.mjs';
import { readStored, writeStored } from './state.mjs';

const key = 'ui-feedback:button';

function position(button, saved, { left, top, right, bottom }) {
  const { width, height } = button.getBoundingClientRect();
  return {
    x: clamp(saved?.x ?? right - width - 24, left, right - width),
    y: clamp(saved?.y ?? bottom - height - 24, top, bottom - height),
  };
}

/** Mount and manage the draggable floating button and its menu. */
export function createFloating(surface, storage, state, viewport, actions) {
  const control = button('Not invited', { class: 'floating signed-out' });
  const visibility = button('Hide comments');
  const add = button('Add comment');
  const threads = button('Threads');
  const dismiss = panelDismiss('Close menu', actions.menu);
  const menu = element('div', { class: 'panel menu', 'aria-label': 'Feedback menu' }, dismiss, visibility, add, threads);
  menu.hidden = true;
  surface.append(control, menu);

  let saved = readStored(storage, key);
  if (!Number.isFinite(saved?.x) || !Number.isFinite(saved?.y)) saved = null;
  let pointer = null;
  let wasDrag = false;
  let handledTouch = false;

  function layout(bounds = viewport.measure()) {
    const { x, y } = position(control, saved, bounds);
    moveTo(control, x, y);
    if (!menu.hidden) placeNear(menu, control.getBoundingClientRect(), bounds, true);
  }

  control.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, origin: position(control, saved, viewport.measure()) };
    wasDrag = false;
    handledTouch = false;
    control.setPointerCapture(event.pointerId);
  });
  function drag(event) {
    if (pointer?.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!wasDrag && Math.hypot(dx, dy) < 4) return;
    wasDrag = true;
    const bounds = viewport.measure();
    saved = position(control, { x: pointer.origin.x + dx, y: pointer.origin.y + dy }, bounds);
    layout(bounds);
  }
  control.addEventListener('pointermove', drag);
  function stop(event) {
    if (pointer?.id !== event.pointerId) return;
    if (wasDrag) writeStored(storage, key, saved);
    pointer = null;
  }
  control.addEventListener('pointerup', event => {
    if (pointer?.id !== event.pointerId) return;
    drag(event);
    stop(event);
    if (event.pointerType === 'touch' && !wasDrag && state.session) {
      handledTouch = true;
      actions.menu();
    }
  });
  control.addEventListener('pointercancel', stop);
  control.addEventListener('lostpointercapture', stop);
  control.addEventListener('click', event => {
    if (state.session && (event.detail === 0 || (!wasDrag && !handledTouch))) actions.menu();
    wasDrag = false;
  });
  visibility.addEventListener('click', actions.visibility);
  add.addEventListener('click', actions.add);
  threads.addEventListener('click', actions.threads);

  return {
    control,
    layout,
    reference: () => control.getBoundingClientRect(),
    update(open) {
      const signedIn = Boolean(state.session);
      control.textContent = signedIn ? String(open) : 'Not invited';
      control.classList.toggle('signed-out', !signedIn);
      control.classList.toggle('hollow', signedIn && !state.marks);
      control.setAttribute('aria-label', signedIn ? `Feedback (${open} open thread${open === 1 ? '' : 's'})` : 'Not invited');
      if (signedIn) control.setAttribute('aria-expanded', String(state.menu));
      else control.removeAttribute('aria-expanded');
      menu.hidden = !state.menu;
      visibility.textContent = state.marks ? 'Hide comments' : 'Show comments';
      layout();
    },
  };
}
