import { element } from './dom.mjs';
import { pageModal } from './top-layer.mjs';

const pressEvents = [
  'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture',
  'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'mousedown', 'mousemove', 'mouseup', 'click', 'auxclick', 'contextmenu',
];

/** Consume outside presses and Escape while a panel is open. */
export function watchPanelDismissal(surface, control, signal, { active, dismiss }) {
  const outside = element('div', { class: 'panel-outside' });
  surface.prepend(outside);
  const capture = { signal, capture: true, passive: false };
  let pressedControl = false;

  for (const type of pressEvents) {
    window.addEventListener(type, event => {
      const path = event.composedPath();
      const onControl = path.includes(control);
      const down = type === 'pointerdown' && event.isPrimary && event.button === 0;
      // The touch that opens the menu can make it visible before its click fires.
      if (down) pressedControl = onControl && active();
      const keyboardClick = type === 'click' && event.detail === 0 && active();
      if (!path.includes(outside) && !(onControl && (pressedControl || keyboardClick))) return;
      event.stopImmediatePropagation();
      if (down) path[0].setPointerCapture(event.pointerId);
      if (type === 'pointercancel') pressedControl = false;
      if (type === 'mousedown' || type === 'contextmenu' || type === 'click') event.preventDefault();
      if (type === 'click') {
        pressedControl = false;
        dismiss();
      }
    }, capture);
  }

  let escapeHeld = false;
  function escape(event) {
    if (event.key !== 'Escape' || pageModal(event)) return;
    const down = event.type === 'keydown';
    if (!escapeHeld && !(down && active())) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (down && !escapeHeld) dismiss();
    escapeHeld = down;
  }
  window.addEventListener('keydown', escape, capture);
  window.addEventListener('keyup', escape, capture);
}
