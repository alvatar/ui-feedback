import { anchorForPoint, anchorForRect, describeAnchor } from './anchors.mjs';
import { element, moveTo } from './dom.mjs';
import { between } from './geometry.mjs';
import { pageModal } from './top-layer.mjs';

const coordinates = event => ({ x: event.clientX, y: event.clientY });
const inputEvents = [
  'pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointerdown', 'pointermove',
  'pointerup', 'pointercancel', 'pointerrawupdate', 'gotpointercapture', 'lostpointercapture', 'mouseover', 'mouseout', 'mouseenter',
  'mouseleave', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu',
  'dragstart', 'drag', 'dragenter', 'dragleave', 'dragover', 'drop', 'dragend', 'wheel',
  'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown', 'keypress', 'keyup',
  'beforeinput', 'input', 'compositionstart', 'compositionupdate', 'compositionend',
  'copy', 'cut', 'paste',
];

/** Manage the viewport input layer and resolve selections against the page beneath it. */
export function createSelection(surface, shadow, signal, { canStart, chosen, cancel }) {
  const target = element('div', { class: 'selection-target', tabindex: '-1' });
  const hint = element('p', { class: 'selection-hint' }, 'Click a point or drag an area. Esc to cancel.');
  const preview = element('div', { class: 'preview', role: 'img', 'aria-label': 'Selected area' });
  const layer = element('div', { class: 'selection' }, target, hint, preview);
  layer.hidden = true;
  preview.hidden = true;
  surface.append(layer);

  let pointer = null;
  let selected = null;
  let composer = null;
  let escapeHeld = false;
  let pageFocus = document.activeElement;
  while (pageFocus?.shadowRoot?.activeElement) pageFocus = pageFocus.shadowRoot.activeElement;
  let restoreFocus = null;
  let lastFocus = target;
  shadow.addEventListener('focusin', event => {
    if (!layer.hidden) lastFocus = event.target;
  }, { signal });
  window.addEventListener('focusin', event => {
    const path = event.composedPath();
    if (path.includes(shadow.host)) return;
    if (layer.hidden) {
      pageFocus = path[0];
    } else if (!pageModal(event)) {
      if (lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
      if (!shadow.activeElement) target.focus({ preventScroll: true });
    }
  }, { signal, capture: true });

  function draw(shape) {
    preview.hidden = false;
    preview.classList.toggle('point', !('w' in shape));
    preview.setAttribute('aria-label', 'w' in shape ? 'Selected area' : 'Selected point');
    moveTo(preview, shape.x, shape.y);
    preview.style.width = 'w' in shape ? `${Math.max(1, shape.w)}px` : '';
    preview.style.height = 'h' in shape ? `${Math.max(1, shape.h)}px` : '';
  }

  function startGesture(event) {
    if (!event.isPrimary || event.button !== 0 || !canStart()) return;
    pointer = { id: event.pointerId, start: coordinates(event), limit: event.pointerType === 'touch' ? 8 : 4 };
    target.setPointerCapture(event.pointerId);
  }

  function moveGesture(event) {
    if (pointer?.id !== event.pointerId) return;
    const end = coordinates(event);
    const shape = between(pointer.start, end);
    if (Math.hypot(shape.w, shape.h) > pointer.limit || pointer.dragging) {
      pointer.dragging = true;
      draw(shape);
    }
  }

  function finishGesture(event) {
    if (pointer?.id !== event.pointerId) return;
    const end = coordinates(event);
    const rect = between(pointer.start, end);
    const shape = Math.hypot(rect.w, rect.h) <= pointer.limit ? end : rect;
    pointer = null;
    selected = shape;
    draw(selected);
    surface.classList.add('probing');
    let targetElement;
    try {
      targetElement = 'w' in shape ? anchorForRect(document, shape) : anchorForPoint(document, shape);
    } finally {
      surface.classList.remove('probing');
    }
    chosen(describeAnchor(targetElement, shape, window), shape, targetElement);
  }

  function cancelGesture(event) {
    if (pointer?.id !== event.pointerId) return;
    pointer = null;
    if (selected) draw(selected);
    else preview.hidden = true;
  }

  const gestures = {
    pointerdown: startGesture,
    pointermove: moveGesture,
    pointerup: finishGesture,
    pointercancel: cancelGesture,
    lostpointercapture: cancelGesture,
  };

  function block(event) {
    if (event.cancelable) event.preventDefault();
    event.stopImmediatePropagation();
  }

  function contain(event) {
    if (!layer.hidden && pageModal(event)) return;
    const isKey = event.type.startsWith('key');
    if (isKey && event.key === 'Escape' && (!layer.hidden || escapeHeld)) {
      block(event);
      if (event.type === 'keydown') {
        escapeHeld = true;
        if (!layer.hidden) cancel();
      } else if (event.type === 'keyup') {
        escapeHeld = false;
      }
      return;
    }
    if (layer.hidden) return;
    const path = event.composedPath();
    if (isKey && event.key === 'Tab' && event.type === 'keydown' && composer) {
      const controls = Array.from(composer.querySelectorAll('textarea, button:not([disabled])'));
      const focused = controls.indexOf(shadow.activeElement);
      const next = focused < 0 ? (event.shiftKey ? controls.length - 1 : 0)
        : (focused + (event.shiftKey ? -1 : 1) + controls.length) % controls.length;
      block(event);
      controls[next]?.focus({ preventScroll: true });
    } else if (path.includes(target)) {
      gestures[event.type]?.(event);
      block(event);
    } else if (composer && path.includes(composer) &&
        event.type !== 'contextmenu' && !event.type.startsWith('drag')) {
      // Preserve native form controls while keeping input events inside feedback mode.
      event.stopImmediatePropagation();
    } else {
      block(event);
    }
  }

  for (const type of inputEvents) {
    window.addEventListener(type, contain, { signal, capture: true, passive: false });
    shadow.addEventListener(type, event => event.stopPropagation(), { signal });
  }

  return {
    get active() { return !layer.hidden; },
    start() {
      restoreFocus = pageFocus;
      lastFocus = target;
      layer.hidden = false;
      target.focus({ preventScroll: true });
    },
    show(panel) {
      composer = panel;
      layer.append(panel);
      hint.hidden = true;
    },
    stop() {
      layer.hidden = true;
      hint.hidden = false;
      preview.hidden = true;
      selected = null;
      if (pointer && target.hasPointerCapture(pointer.id)) target.releasePointerCapture(pointer.id);
      pointer = null;
      composer?.remove();
      composer = null;
      if (restoreFocus?.isConnected) restoreFocus.focus({ preventScroll: true });
      restoreFocus = null;
    },
  };
}
