import test from 'node:test';
import assert from 'node:assert/strict';
import { selectorFor, anchorForRect } from '../../lib/anchors.mjs';
import { toFractions, fromFractions } from '../../lib/geometry.mjs';

function box(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function documentWithElements() {
  const ids = new Map();
  const doc = { querySelectorAll: selector => ids.get(selector) ?? [] };
  function add(tag, parent, attributes = {}, bounds = box(0, 0, 100, 100)) {
    const element = {
      localName: tag, id: attributes.id ?? '', getRootNode: () => doc, parentElement: parent,
      children: [], attributes: Object.entries(attributes).map(([name, value]) => ({ name, value })),
      getAttribute: name => attributes[name] ?? null, getBoundingClientRect: () => bounds,
    };
    parent?.children.push(element);
    return element;
  }
  doc.body = add('body', add('html'));
  return { doc, add, ids };
}

test('selectors use unique IDs, data attributes and positions as needed', () => {
  const { doc, add, ids } = documentWithElements();
  const region = add('main', doc.body, { id: 'preview' });
  ids.set('#preview', [region]);
  add('main', doc.body);
  const row = add('div', region, { 'data-testid': 'track', 'data-ui-feedback': 'row' });
  add('div', region, { 'data-ui-feedback': 'row' });
  add('span', row);
  const b = add('span', row);
  const byFeature = add('aside', region, { 'data-feature': 'billing' });
  const duplicate = add('div', region, { 'data-testid': 'repeat' });
  add('div', region, { 'data-testid': 'repeat' });
  assert.equal(selectorFor(region), '#preview');
  assert.equal(selectorFor(b), '#preview > div[data-testid="track"] > span:nth-of-type(2)');
  assert.equal(selectorFor(byFeature), '#preview > aside[data-feature="billing"]');
  assert.equal(selectorFor(duplicate), '#preview > div:nth-of-type(3)');
});

test('selectors with IDs or unique data attributes survive sibling insertion', () => {
  const { doc, add, ids } = documentWithElements();
  const region = add('main', doc.body, { id: 'region' });
  ids.set('#region', [region]);
  const row = add('div', region, { 'data-ui-feedback': 'target' });
  for (const [node, selector] of [[region, '#region'], [row, '#region > div[data-ui-feedback="target"]']]) {
    assert.equal(selectorFor(node), selector);
    const parent = node.parentElement;
    add(node.localName, parent);
    parent.children.unshift(parent.children.pop());
    assert.equal(selectorFor(node), selector);
  }
});

test('box fractions round trip points and rectangles and scale independently', () => {
  const original = box(100, 80, 320, 200);
  const point = { x: 180, y: 180 };
  const rect = { x: 180, y: 130, w: 160, h: 150 };
  assert.deepEqual(toFractions(point, original), { x: 0.25, y: 0.5 });
  assert.deepEqual(toFractions(rect, original), { x: 0.25, y: 0.25, w: 0.5, h: 0.75 });
  assert.deepEqual(fromFractions({ x: 0.25, y: 0.5 }, original), point);
  assert.deepEqual(fromFractions({ x: 0.25, y: 0.25, w: 0.5, h: 0.75 }, box(5, 10, 80, 40)),
    { x: 25, y: 20, w: 40, h: 30 });
});

test('rectangle anchors climb from corner elements until the box fits', () => {
  const { doc, add } = documentWithElements();
  const outer = add('section', doc.body, {}, box(10, 10, 90, 90));
  const common = add('main', outer, {}, box(10, 10, 30, 30));
  const upper = add('span', common, {}, box(15, 15, 70, 5));
  const lower = add('span', common, {}, box(15, 75, 70, 5));
  const calls = [];
  doc.elementsFromPoint = (x, y) => {
    calls.push([x, y]);
    return [y < 40 ? upper : lower, common, outer, doc.body];
  };
  assert.equal(anchorForRect(doc, { x: 20, y: 17, w: 60, h: 60 }), outer);
  assert.deepEqual(calls, [[20, 17], [80, 17], [20, 77], [80, 77]]);
  assert.equal(anchorForRect(doc, { x: 20, y: 17, w: 4, h: 2 }), upper);
  doc.elementsFromPoint = () => [];
  assert.equal(anchorForRect(doc, { x: 20, y: 17, w: 4, h: 2 }), doc.body);
});

test('a later corner can rule out the first hit even when its box contains the rectangle', () => {
  const { doc, add } = documentWithElements();
  const parent = add('section', doc.body);
  const under = add('div', parent, {}, box(0, 0, 100, 100));
  const over = add('div', parent, {}, box(40, 40, 40, 40));
  doc.elementsFromPoint = (x, y) => x >= 40 && y >= 40 ? [over, under, parent] : [under, parent];
  assert.equal(anchorForRect(doc, { x: 20, y: 20, w: 40, h: 40 }), parent);
});
