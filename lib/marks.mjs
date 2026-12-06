import { hasMovingAnimations, watchAnimationStarts } from './animations.mjs';
import { composedParent } from './anchors.mjs';
import { matchesAnchorContext } from './context.mjs';
import { anchorBox } from './clipping.mjs';
import { button, element, moveTo } from './dom.mjs';
import { fromFractions } from './geometry.mjs';

const layoutEvents = [
  'load', 'error', 'slotchange', 'fullscreenchange', 'toggle',
  'transitionrun', 'transitionend', 'transitioncancel', 'animationstart', 'animationend', 'animationcancel',
];

function resolve(anchor, roots) {
  if (typeof anchor?.selector !== 'string') return null;
  try {
    let root = document;
    if (anchor.shadowHosts !== undefined && !Array.isArray(anchor.shadowHosts)) return null;
    for (const selector of anchor.shadowHosts ?? []) {
      root = root.querySelector(selector)?.shadowRoot;
      if (!root) return null;
      roots?.add(root);
    }
    const node = root.querySelector(anchor.selector);
    if (!node || !anchor.context) return node;
    return matchesAnchorContext(node, anchor.context) ? node : null;
  } catch {
    return null;
  }
}

function shapeValid(shape, rectangle) {
  return shape && Number.isFinite(shape.x) && Number.isFinite(shape.y) &&
    (rectangle ? Number.isFinite(shape.w) && shape.w >= 0 && Number.isFinite(shape.h) && shape.h >= 0
      : !('w' in shape) && !('h' in shape));
}

function geometryValid(anchor) {
  if (!anchor || typeof anchor.selector !== 'string' || !anchor.selector.trim()) return false;
  const rect = Object.hasOwn(anchor, 'rect');
  return rect !== Object.hasOwn(anchor, 'point') && shapeValid(rect ? anchor.rect : anchor.point, rect);
}

function geometry(anchor, node, viewport) {
  if (!geometryValid(anchor)) return null;
  if (node) {
    const position = anchorBox(node, viewport);
    if (!position) return null;
    return { ...position, shape: fromFractions(anchor.rect ?? anchor.point, position.box), detached: false };
  }
  if (!shapeValid(anchor.fallback, Boolean(anchor.rect))) return null;
  return {
    shape: { ...anchor.fallback, x: anchor.fallback.x - scrollX, y: anchor.fallback.y - scrollY },
    bounds: viewport, boundaries: [], detached: true,
  };
}

function clipMark(entry, boundaries) {
  let parent = entry.frame;
  let left = 0;
  let top = 0;
  boundaries.forEach((clip, index) => {
    let layer = entry.clips[index];
    if (!layer) {
      layer = element('div', { class: 'mark-clip' });
      entry.clips.push(layer);
      parent.append(layer);
    }
    moveTo(layer, clip.left - left, clip.top - top);
    layer.style.width = `${clip.width}px`;
    layer.style.height = `${clip.height}px`;
    layer.style.borderRadius = clip.radius ?? '';
    layer.style.clipPath = clip.path ?? '';
    layer.style.overflow = clip.radius ? 'clip' : 'visible';
    parent = layer;
    left = clip.left;
    top = clip.top;
  });
  if (entry.mark.parentNode !== parent) parent.append(entry.mark);
  for (const layer of entry.clips.splice(boundaries.length)) layer.remove();
  return { left, top };
}

function draw(entry, { shape, bounds, boundaries, detached }) {
  const { mark, outline, thread } = entry;
  const rectangle = 'w' in shape;
  const width = rectangle ? Math.max(44, shape.w) : 44;
  const height = rectangle ? Math.max(44, shape.h) : 44;
  const x = rectangle ? (width - shape.w) / 2 : width / 2;
  const y = rectangle ? (height - shape.h) / 2 : height / 2;
  const left = shape.x - x;
  const top = shape.y - y;
  const right = left + width;
  const bottom = top + height;
  const visible = Math.min(bounds.right, right) > Math.max(bounds.left, left) &&
    Math.min(bounds.bottom, bottom) > Math.max(bounds.top, top);
  mark.hidden = !visible;
  if (!visible) return;

  const offset = clipMark(entry, boundaries);
  moveTo(mark, left - offset.left, top - offset.top);
  mark.classList.toggle('detached', detached);
  mark.classList.toggle('closed', thread.status === 'closed');
  if (rectangle) {
    mark.style.width = `${width}px`;
    mark.style.height = `${height}px`;
    moveTo(outline, x, y);
    outline.style.width = `${Math.max(1, shape.w)}px`;
    outline.style.height = `${Math.max(1, shape.h)}px`;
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
  let roots = new Set();
  const resizes = new ResizeObserver(schedule);
  const mutations = new MutationObserver(schedule);
  const changes = { childList: true, subtree: true, attributes: true, characterData: true };
  mutations.observe(document.body, changes);
  const capture = { capture: true, passive: true, signal };
  window.addEventListener('scroll', schedule, capture);
  window.addEventListener('resize', schedule, { signal });
  for (const type of layoutEvents) document.addEventListener(type, schedule, capture);
  document.fonts?.addEventListener('loadingdone', schedule, { signal });
  document.fonts?.addEventListener('loadingerror', schedule, { signal });
  watchAnimationStarts(signal, () => { if (seen.size) schedule(); });
  let viewport;

  function watchRoots(next) {
    if (roots.size === next.size && [...roots].every(root => next.has(root))) return;
    mutations.disconnect();
    mutations.observe(document.body, changes);
    for (const root of roots) {
      if (!next.has(root)) {
        for (const type of ['scroll', ...layoutEvents]) root.removeEventListener(type, schedule, true);
      }
    }
    for (const root of next) {
      mutations.observe(root, changes);
      if (!roots.has(root)) {
        for (const type of ['scroll', ...layoutEvents]) root.addEventListener(type, schedule, capture);
      }
    }
    roots = next;
  }

  return {
    setThreads(threads) {
      const valid = threads.filter(thread => geometryValid(thread.anchor));
      const current = new Set(valid.map(thread => thread.id));
      for (const [id, entry] of seen) {
        if (current.has(id)) continue;
        entry.frame.remove();
        seen.delete(id);
      }
      for (const thread of valid) {
        let entry = seen.get(thread.id);
        if (!entry) {
          const mark = button('', {
            class: `mark ${thread.anchor.rect ? 'rect' : 'point'}`, 'aria-label': `Thread ${thread.id}`,
          });
          const label = element('span', { class: 'mark-number' }, String(thread.id));
          const outline = thread.anchor.rect ? element('span', { class: 'mark-outline' }, label) : null;
          mark.replaceChildren(outline ?? label);
          mark.hidden = true;
          mark.addEventListener('click', () => open(thread.id));
          const frame = element('div', { class: 'mark-frame' }, mark);
          entry = { mark, thread, outline, frame, clips: [] };
          seen.set(thread.id, entry);
          layer.append(frame);
        }
        entry.thread = thread;
      }
      schedule();
    },
    layout(bounds) {
      viewport = bounds;
      const next = new Set();
      const nextRoots = new Set();
      const ancestors = new Set();
      for (const entry of seen.values()) {
        const node = resolve(entry.thread.anchor, nextRoots);
        if (node) {
          next.add(node);
          for (let ancestor = node; ancestor; ancestor = composedParent(ancestor)) {
            ancestors.add(ancestor);
            const root = ancestor.getRootNode();
            if (root instanceof ShadowRoot) nextRoots.add(root);
          }
        }
        const current = geometry(entry.thread.anchor, node, viewport);
        if (current) draw(entry, current);
        else entry.mark.hidden = true;
      }
      for (const node of watched) {
        if (next.has(node)) continue;
        watched.delete(node);
        resizes.unobserve(node);
      }
      for (const node of next) {
        if (watched.has(node)) continue;
        watched.add(node);
        resizes.observe(node, { box: 'border-box' });
      }
      watchRoots(nextRoots);
      if (next.size && hasMovingAnimations(ancestors, nextRoots)) schedule();
    },
    position(thread) {
      if (!viewport) return null;
      return geometry(thread.anchor, resolve(thread.anchor), viewport)?.shape;
    },
    scrollTo(thread) {
      const node = resolve(thread.anchor);
      if (node) node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      else if (shapeValid(thread.anchor?.fallback, Boolean(thread.anchor?.rect))) {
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
