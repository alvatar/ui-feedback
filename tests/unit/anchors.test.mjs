import test from 'node:test';
import assert from 'node:assert/strict';
import { selectorFor, anchorForRect } from '../../lib/anchors.mjs';
import { toFractions, fromFractions } from '../../lib/geometry.mjs';

function box(left, top, width, height) {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

function documentWithElements() {
  const elements = [];
  const doc = {
    querySelectorAll(selector) {
      return elements.filter(element => matches(element, selector));
    },
  };
  function add(tag, parent, attributes = {}, bounds = box(0, 0, 100, 100)) {
    const element = {
      localName: tag, id: attributes.id ?? '', ownerDocument: doc, parentElement: parent,
      children: [], attributes: Object.entries(attributes).map(([name, value]) => ({ name, value })),
      getAttribute: name => attributes[name] ?? null, getBoundingClientRect: () => bounds,
    };
    parent?.children.push(element);
    elements.push(element);
    return element;
  }
  doc.body = add('body', add('html'));
  return { doc, add };
}

function matches(element, selector) {
  const [step, ...parents] = selector.split(' > ').reverse();
  if (!element) return false;
  const id = /^#(.+)$/.exec(step);
  const data = /^(\w+)\[(data-[\w-]+)="([^"]*)"\]$/.exec(step);
  const nth = /^(\w+):nth-of-type\((\d+)\)$/.exec(step);
  const own = id ? element.id === id[1] : data
    ? element.localName === data[1] && element.getAttribute(data[2]) === data[3] : nth
      ? element.localName === nth[1] &&
        (element.parentElement?.children.filter(sibling => sibling.localName === nth[1]).indexOf(element) ?? 0) + 1 === Number(nth[2])
      : element.localName === step;
  return own && (!parents.length || matches(element.parentElement, parents.reverse().join(' > ')));
}

test('selectors use unique IDs, data attributes and positions as needed', () => {
  const { doc, add } = documentWithElements();
  const region = add('main', doc.body, { id: 'preview' });
  add('main', doc.body);
  const row = add('div', region, { 'data-testid': 'track', 'data-ui-feedback': 'row' });
  add('div', region, { 'data-ui-feedback': 'row' });
  const a = add('span', row);
  const b = add('span', row);
  const byFeature = add('aside', region, { 'data-feature': 'billing' });
  const duplicate = add('div', region, { 'data-testid': 'repeat' });
  add('div', region, { 'data-testid': 'repeat' });
  assert.equal(selectorFor(region), '#preview');
  assert.match(selectorFor(b), /data-testid="track".*span:nth-of-type\(2\)/);
  assert.match(selectorFor(byFeature), /data-feature="billing"/);
  assert.match(selectorFor(duplicate), /div:nth-of-type\(3\)/);
  for (const element of [region, row, a, b, byFeature, duplicate]) {
    assert.deepEqual(doc.querySelectorAll(selectorFor(element)), [element]);
  }
});

test('selectors with IDs or unique data attributes survive sibling insertion', () => {
  const { doc, add } = documentWithElements();
  const region = add('main', doc.body, { id: 'region' });
  const row = add('div', region, { 'data-ui-feedback': 'target' });
  const selectors = [selectorFor(region), selectorFor(row)];
  doc.body.children.unshift(add('main', null));
  region.children.unshift(add('div', null));
  assert.deepEqual([selectorFor(region), selectorFor(row)], selectors);
  assert.deepEqual(doc.querySelectorAll(selectors[0]), [region]);
  assert.deepEqual(doc.querySelectorAll(selectors[1]), [row]);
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
