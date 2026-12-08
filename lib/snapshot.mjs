import { composedParent } from './anchors.mjs';
import { snapshotLimit } from './thread-details.mjs';

const marker = 'data-ui-feedback-anchor';
const encoder = new TextEncoder();
const size = value => encoder.encode(value).length;
const omitted = new Set(['script', 'style', 'template']);

/** List an element's children in composed order, including open shadow DOM. */
export function composedChildren(node) {
  if (node.shadowRoot) return node.shadowRoot.childNodes;
  if (node.localName === 'slot') {
    const assigned = node.assignedNodes();
    if (assigned.length) return assigned;
  }
  return node.childNodes;
}

function takeText(value, budget, scratch) {
  const escaped = length => {
    scratch.textContent = value.slice(0, length).replace(/[\uD800-\uDBFF]$/, '');
    return scratch.innerHTML;
  };
  let high = Math.min(value.length, budget);
  let html = escaped(high);
  if (size(html) <= budget) return html;
  let low = 0;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    html = escaped(middle);
    if (size(html) <= budget) low = middle;
    else high = middle - 1;
  }
  return escaped(low);
}

/** Copy a bounded HTML fragment around an anchor, preserving its marked element. */
export function surroundingHTML(region, anchor, widget) {
  const inert = anchor.ownerDocument.implementation.createHTMLDocument();
  const scratch = inert.createElement('span');

  function shell(node, budget, marked = false) {
    const copy = inert.importNode(node, false);
    const attributes = Array.from(copy.attributes);
    for (const attr of attributes) copy.removeAttributeNode(attr);
    if (marked) copy.setAttribute(marker, '');
    if (size(copy.outerHTML) > budget) return ['', ''];
    for (const attr of attributes) {
      if (attr.name === marker || attr.name.length + attr.value.length + 4 > budget) continue;
      copy.setAttributeNodeNS(attr);
      if (size(copy.outerHTML) > budget) copy.removeAttributeNode(attr);
    }
    const html = copy.outerHTML;
    const closing = html.lastIndexOf('</');
    return closing === -1 ? [html, ''] : [html.slice(0, closing), html.slice(closing)];
  }

  function contents(nodes, budget) {
    let html = '';
    for (const child of nodes) {
      if (budget <= 0) break;
      const fragment = serialize(child, budget);
      html += fragment;
      budget -= size(fragment);
    }
    return html;
  }

  function serialize(node, budget) {
    if (node === widget) return '';
    if (node.nodeType === 3) return takeText(node.nodeValue, budget, scratch);
    if (node.nodeType !== 1 || omitted.has(node.localName)) return '';
    const [start, end] = shell(node, Math.min(512, budget));
    if (!end) return start;
    return start + contents(composedChildren(node), budget - size(start + end)) + end;
  }

  const path = [anchor];
  for (let node = anchor; node !== region;) {
    node = composedParent(node);
    if (!node) break;
    path.push(node);
  }
  if (path.at(-1) !== region) path.length = 1;

  let reserved = 0;
  const wrappers = path.map((node, index) => {
    const remaining = Math.max(0, 2048 - reserved);
    const budget = node === region || node === anchor ? 512 : Math.min(512, remaining);
    const pair = shell(node, budget, index === 0);
    reserved += size(pair.join(''));
    return pair;
  });

  // Even an unusually long custom-element name leaves a marked anchor in the excerpt.
  let [start, end] = wrappers[0];
  if (!start) [start, end] = ['<div data-ui-feedback-anchor="">', '</div>'];
  let budget = snapshotLimit - reserved - (wrappers[0][0] ? 0 : size(start + end));
  const inside = end && !omitted.has(anchor.localName)
    ? contents(composedChildren(anchor), path.length === 1 ? budget : Math.floor(budget / 2)) : '';
  let html = start + inside + end;
  budget -= size(inside);

  for (let index = 1; index < path.length; index++) {
    const siblings = Array.from(composedChildren(path[index]));
    const childIndex = siblings.indexOf(path[index - 1]);
    const before = [];
    const after = [];
    for (let offset = 1; childIndex >= 0 && budget > 0 &&
        (childIndex - offset >= 0 || childIndex + offset < siblings.length); offset++) {
      for (const [position, side] of [[childIndex - offset, before], [childIndex + offset, after]]) {
        if (position < 0 || position >= siblings.length) continue;
        const fragment = serialize(siblings[position], Math.ceil(budget / 2));
        if (fragment) side.push(fragment);
        budget -= size(fragment);
      }
    }
    [start, end] = wrappers[index];
    html = start + before.reverse().join('') + html + after.join('') + end;
  }
  return html;
}
