import { composedParent } from './anchors.mjs';
import { renderedBox } from './clipping.mjs';
import { headingName, regionName, roleOf } from './context.mjs';
import { composedChildren, surroundingHTML } from './snapshot.mjs';
import { stateLimit } from './thread-details.mjs';

const landmarks = new Set([
  'alertdialog', 'banner', 'complementary', 'contentinfo', 'dialog', 'form', 'main', 'navigation', 'region', 'search',
]);
const containers = {
  aside: 'complementary', dialog: 'dialog', form: 'form', header: 'generic',
  main: 'main', nav: 'navigation', section: 'region',
};

function nearestRegion(anchor) {
  const body = anchor.ownerDocument.body;
  for (let node = anchor; node && node !== body; node = composedParent(node)) {
    const role = roleOf(node);
    if (!landmarks.has(role) && !Object.hasOwn(containers, node.localName)) continue;
    const name = regionName(node);
    const containerRole = role ?? containers[node.localName];
    if ((containerRole === 'region' || (node.localName === 'section' && !landmarks.has(role))) && !name) continue;
    return { region: node, role: containerRole, name };
  }
  return { region: body };
}

function precedingHeading(region, anchor, widget) {
  const children = (node, hidden) => ({ nodes: composedChildren(node)[Symbol.iterator](), hidden });
  const stack = [children(region, region.getAttribute('aria-hidden') === 'true')];
  let heading;
  while (stack.length) {
    const parent = stack.at(-1);
    const { value: node, done } = parent.nodes.next();
    if (done) {
      stack.pop();
      continue;
    }
    if (node === anchor) return heading;
    if (node.nodeType !== 1 || node === widget) continue;
    const hidden = parent.hidden || node.getAttribute('aria-hidden') === 'true';
    if (!hidden && roleOf(node) === 'heading' && renderedBox(node)) heading = headingName(node) || heading;
    stack.push(children(node, hidden));
  }
}

/** Sample the optional host callback and bound the returned label. */
export function readPageState(callback) {
  try {
    const value = typeof callback === 'function' && callback();
    return typeof value === 'string'
      ? Array.from(value.trim()).slice(0, stateLimit).join('').trimEnd() || undefined
      : undefined;
  } catch {
    return undefined;
  }
}

/** Capture the region, nearby heading and surrounding HTML when a mark is chosen. */
export function captureContext(anchor, widget) {
  const { region, role, name } = nearestRegion(anchor);
  const heading = region === anchor ? undefined : precedingHeading(region, anchor, widget);
  const location = { ...(role && { role }), ...(name && { name }), ...(heading && { heading }) };
  return {
    ...(Object.keys(location).length && { location }),
    snapshot: surroundingHTML(region, anchor, widget),
  };
}
