const eventCount = document.querySelector('#event-count');
const actionCount = document.querySelector('#action-count');
let events = 0;
let actions = 0;

for (const type of ['pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointerdown',
  'pointermove', 'pointerup', 'mouseover', 'mouseout', 'mousedown', 'mousemove', 'mouseup',
  'click', 'dblclick', 'contextmenu', 'dragstart', 'drag', 'drop', 'wheel', 'touchstart',
  'touchmove', 'touchend', 'keydown', 'keypress', 'keyup', 'scroll']) {
  document.addEventListener(type, () => { eventCount.textContent = String(++events); }, true);
}
document.querySelector('#page-action').addEventListener('click', () => {
  actionCount.textContent = String(++actions);
});

import { mount } from '../lib/ui-feedback.mjs';

mount({ endpoint: '/feedback' });
