import { mount } from '../lib/ui-feedback.mjs';

if (new URLSearchParams(location.search).get('feedback') !== 'off') mount({ endpoint: '/feedback' });

const eventCount = document.querySelector('#event-count');
const actionCount = document.querySelector('#action-count');
const action = document.querySelector('#page-action');
const counts = { window: {}, document: {}, target: {} };
let events = 0;
let actions = 0;

const input = ['pointerover', 'pointerout', 'pointerenter', 'pointerleave', 'pointerdown',
  'pointermove', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture',
  'mouseover', 'mouseout', 'mouseenter', 'mouseleave', 'mousedown', 'mousemove', 'mouseup',
  'click', 'dblclick', 'auxclick', 'contextmenu', 'dragstart', 'drag', 'dragenter', 'dragover',
  'dragleave', 'drop', 'dragend', 'wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'keydown', 'keypress', 'keyup', 'beforeinput', 'input', 'compositionstart',
  'compositionupdate', 'compositionend', 'scroll'];

for (const [label, target] of [['window', window], ['document', document], ['target', action]]) {
  for (const type of input) {
    target.addEventListener(type, () => {
      counts[label][type] = (counts[label][type] ?? 0) + 1;
      eventCount.textContent = String(++events);
      eventCount.dataset.counts = JSON.stringify(counts);
    }, { capture: true, passive: true });
  }
}
action.addEventListener('click', () => {
  actionCount.textContent = String(++actions);
});
document.querySelector('#push-view').addEventListener('click', () => history.pushState(null, '', '?view=other'));
document.querySelector('#replace-view').addEventListener('click', () => history.replaceState(null, '', '?view=other'));
