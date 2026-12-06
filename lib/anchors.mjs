import { toFractions } from './geometry.mjs';

function quoted(value) {
  return `"${value.replace(/["\\\x00-\x1f\x7f]/g, character =>
    `\\${character.codePointAt(0).toString(16)} `)}"`;
}

function idSelector(id) {
  return /^-?[a-zA-Z_][\w-]*$/.test(id) ? `#${id}` : `[id=${quoted(id)}]`;
}

function stableAttribute(element, siblings) {
  const preferred = ['data-testid', 'data-ui-feedback'];
  const names = [...preferred, ...Array.from(element.attributes, attribute => attribute.name)
    .filter(name => /^data-[a-zA-Z0-9_-]+$/.test(name) && !preferred.includes(name))];
  for (const name of names) {
    const value = element.getAttribute(name);
    if (value !== null && !siblings.some(sibling => sibling !== element && sibling.getAttribute(name) === value)) {
      return `[${name}=${quoted(value)}]`;
    }
  }
  return '';
}

/** Build a document-unique selector, favoring stable identifiers. */
export function selectorFor(element) {
  const steps = [];
  for (let current = element; current; current = current.parentElement) {
    if (current.id) {
      const selector = idSelector(current.id);
      if (current.ownerDocument.querySelectorAll(selector).length === 1) {
        steps.unshift(selector);
        break;
      }
    }
    const tag = current.localName;
    const siblings = Array.from(current.parentElement?.children ?? [current]);
    const attribute = stableAttribute(current, siblings);
    const step = attribute || `:nth-of-type(${siblings.filter(sibling => sibling.localName === tag).indexOf(current) + 1})`;
    steps.unshift(tag + step);
  }
  return steps.join(' > ');
}

/** Get the deepest page element hit by a point. */
export function anchorForPoint(document, { x, y }) {
  return document.elementsFromPoint(x, y)[0] ?? document.body;
}

/** Get the nearest common ancestor of the hits at all four corners that contains the rectangle. */
export function anchorForRect(document, { x, y, w, h }) {
  const corners = [
    { x, y }, { x: x + w, y }, { x, y: y + h }, { x: x + w, y: y + h },
  ].map(point => anchorForPoint(document, point));
  const ancestors = corners.map(element => {
    const chain = [];
    for (let node = element; node; node = node.parentElement) chain.push(node);
    return chain;
  });
  for (const element of ancestors[0]) {
    const box = element.getBoundingClientRect();
    if (box.left <= x && box.top <= y && box.right >= x + w && box.bottom >= y + h &&
        ancestors.every(chain => chain.includes(element))) return element;
  }
  return document.body;
}

function elementName(element) {
  const labelledBy = (element.getAttribute('aria-labelledby') ?? '').trim().split(/\s+/)
    .map(id => element.ownerDocument.getElementById(id)?.textContent?.trim()).filter(Boolean).join(' ');
  const labels = Array.from(element.labels ?? [], label => label.textContent.trim()).join(' ');
  const name = labelledBy || element.getAttribute('aria-label') || labels ||
    element.getAttribute('alt') || element.innerText || element.textContent ||
    element.getAttribute('title') || '';
  return name.trim().slice(0, 200);
}

/** Record the anchor, its context, and its document-coordinate fallback. */
export function describeAnchor(element, shape, window) {
  const { innerWidth: width, innerHeight: height, devicePixelRatio, scrollX, scrollY } = window;
  return {
    selector: selectorFor(element),
    ['w' in shape ? 'rect' : 'point']: toFractions(shape, element.getBoundingClientRect()),
    fallback: { ...shape, x: shape.x + scrollX, y: shape.y + scrollY, viewport: { width, height } },
    context: {
      tag: element.localName, id: element.id, role: element.getAttribute('role'),
      name: elementName(element), outerHTML: element.outerHTML.slice(0, 1000),
    },
    viewport: { width, height, devicePixelRatio },
    userAgent: window.navigator.userAgent,
  };
}
