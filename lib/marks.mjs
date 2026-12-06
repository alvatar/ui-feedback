import { button, element, moveTo } from './dom.mjs';
import { fromFractions } from './geometry.mjs';

const clips = value => value !== 'visible';

function resolve(selector) {
  if (typeof selector !== 'string') return null;
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
}

function pageBox(node) {
  if (!node.getClientRects().length) return null;
  const box = node.getBoundingClientRect();
  if (!box.width || !box.height) return null;
  const bounds = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };

  for (let ancestor = node; ancestor; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    if (style.visibility !== 'visible' || style.display === 'none' || style.contentVisibility === 'hidden') {
      return null;
    }
    if (ancestor === node || ancestor === document.documentElement ||
        (!clips(style.overflowX) && !clips(style.overflowY))) continue;
    const rect = ancestor.getBoundingClientRect();
    const scaleX = rect.width / (ancestor.offsetWidth || rect.width || 1);
    const scaleY = rect.height / (ancestor.offsetHeight || rect.height || 1);
    const left = rect.left + ancestor.clientLeft * scaleX;
    const top = rect.top + ancestor.clientTop * scaleY;
    if (clips(style.overflowX)) {
      bounds.left = Math.max(bounds.left, left);
      bounds.right = Math.min(bounds.right, left + ancestor.clientWidth * scaleX);
    }
    if (clips(style.overflowY)) {
      bounds.top = Math.max(bounds.top, top);
      bounds.bottom = Math.min(bounds.bottom, top + ancestor.clientHeight * scaleY);
    }
  }
  return { box, bounds };
}

function geometry(anchor, node) {
  const shape = anchor.rect ?? anchor.point;
  if (!shape) return null;
  if (node) {
    const position = pageBox(node);
    if (!position) return null;
    return { shape: fromFractions(shape, position.box), bounds: position.bounds, detached: false };
  }
  if (!anchor.fallback) return null;
  return {
    shape: { ...anchor.fallback, x: anchor.fallback.x - scrollX, y: anchor.fallback.y - scrollY },
    bounds: { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
    detached: true,
  };
}

function draw(mark, { shape, bounds, detached }, closed) {
  const rectangle = 'w' in shape;
  const width = rectangle ? Math.max(1, shape.w) : 28;
  const height = rectangle ? Math.max(1, shape.h) : 28;
  const left = rectangle ? shape.x : shape.x - width / 2;
  const top = rectangle ? shape.y : shape.y - height / 2;
  const right = left + width;
  const bottom = top + height;
  const visible = Math.min(bounds.right, right) > Math.max(bounds.left, left) &&
    Math.min(bounds.bottom, bottom) > Math.max(bounds.top, top);
  mark.hidden = !visible;
  if (!visible) return;

  moveTo(mark, left, top);
  mark.classList.toggle('detached', detached);
  mark.classList.toggle('closed', closed);
  if (rectangle) {
    mark.style.width = `${width}px`;
    mark.style.height = `${height}px`;
  }
  const insets = [bounds.top - top, right - bounds.right, bottom - bounds.bottom, bounds.left - left]
    .map(inset => Math.max(0, inset));
  mark.style.clipPath = insets.some(Boolean) ? `inset(${insets.map(inset => `${inset}px`).join(' ')})` : '';
}

/** Draw anchored marks and track DOM and layout changes affecting them. */
export function createMarks(surface, signal, schedule, open) {
  const layer = element('div');
  surface.prepend(layer);
  const seen = new Map();
  const watched = new Set();
  const resizes = new ResizeObserver(schedule);
  const mutations = new MutationObserver(schedule);
  mutations.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
  resizes.observe(document.body);
  window.addEventListener('scroll', schedule, { capture: true, passive: true, signal });
  window.addEventListener('resize', schedule, { signal });

  return {
    setThreads(threads) {
      const current = new Set(threads.map(thread => thread.id));
      for (const [id, entry] of seen) {
        if (current.has(id)) continue;
        entry.mark.remove();
        seen.delete(id);
      }
      for (const thread of threads) {
        let entry = seen.get(thread.id);
        if (!entry) {
          const mark = button('', {
            class: `mark ${thread.anchor.rect ? 'rect' : 'point'}`, 'aria-label': `Thread ${thread.id}`,
          });
          mark.replaceChildren(element('span', {}, String(thread.id)));
          mark.hidden = true;
          mark.addEventListener('click', () => open(thread.id));
          entry = { mark, thread };
          seen.set(thread.id, entry);
          layer.append(mark);
        }
        entry.thread = thread;
      }
      schedule();
    },
    layout() {
      const next = new Set();
      for (const { mark, thread } of seen.values()) {
        const node = resolve(thread.anchor.selector);
        if (node && node !== document.body) next.add(node);
        const current = geometry(thread.anchor, node);
        if (current) draw(mark, current, thread.status === 'closed');
        else mark.hidden = true;
      }
      for (const node of watched) {
        if (next.has(node)) continue;
        watched.delete(node);
        resizes.unobserve(node);
      }
      for (const node of next) {
        if (watched.has(node)) continue;
        watched.add(node);
        resizes.observe(node);
      }
    },
    position(thread) {
      return geometry(thread.anchor, resolve(thread.anchor.selector))?.shape;
    },
    scrollTo(thread) {
      const node = resolve(thread.anchor.selector);
      if (node) node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      else if (thread.anchor.fallback) {
        const { x, y } = thread.anchor.fallback;
        window.scrollTo({ left: x - innerWidth / 2, top: y - innerHeight / 2, behavior: 'instant' });
      }
    },
    destroy() {
      resizes.disconnect();
      mutations.disconnect();
    },
  };
}
