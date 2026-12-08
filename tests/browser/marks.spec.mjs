import { admin } from '../support/service.mjs';
import { choose, expect, join, mark, markPoint, markRectangle, post, test, threadId } from './support.mjs';

async function withinOne(read) {
  await expect.poll(read).toBeLessThanOrEqual(1);
}

async function assertPoint(pin, target, x = 0.3, y = 0.4) {
  await withinOne(async () => {
    const [bounds, element] = await Promise.all([pin.boundingBox(), target.boundingBox()]);
    if (!bounds || !element) return Infinity;
    return Math.max(Math.abs(bounds.x + bounds.width / 2 - element.x - x * element.width),
      Math.abs(bounds.y + bounds.height / 2 - element.y - y * element.height));
  });
}

async function assertRect(outline, target) {
  await withinOne(async () => {
    const [bounds, element] = await Promise.all([outline.boundingBox(), target.boundingBox()]);
    if (!bounds || !element) return Infinity;
    return Math.max(Math.abs(bounds.x - element.x - 0.2 * element.width),
      Math.abs(bounds.y - element.y - 0.25 * element.height),
      Math.abs(bounds.width - 0.45 * element.width), Math.abs(bounds.height - 0.4 * element.height));
  });
}

test('posts and draws a point and a rectangle, including the drag preview', async ({ page, service }) => {
  await join(page, service);
  const pointTarget = page.locator('#point-target');
  await markPoint(page, pointTarget);
  await post(page, 'Point feedback');
  const pin = mark(page, await threadId(service, 'Point feedback'));
  await assertPoint(pin, pointTarget);
  await expect(pin.locator('.mark-number')).toHaveText('1');
  await expect(pin.locator('.mark-number')).toBeVisible();
  await expect(pin).toHaveCSS('border-radius', '50%');
  const areaTarget = page.locator('#area-target');
  const release = await markRectangle(page, areaTarget);
  const preview = page.getByRole('img', { name: 'Selected area' });
  await assertRect(preview, areaTarget);
  await release();
  await post(page, 'Rectangle feedback');
  const outline = mark(page, await threadId(service, 'Rectangle feedback'));
  await assertRect(outline, areaTarget);
  await expect(outline.locator('.mark-number')).toHaveText('2');
  await expect(outline.locator('.mark-number')).toBeVisible();
  await expect(outline.locator('.mark-outline')).toHaveCSS('border-top-style', 'solid');

  const { data: threads } = await service.request('/threads', { token: admin });
  const [point, area] = threads.map(thread => thread.anchor);
  expect(point.selector).toBe('#point-target');
  expect(point.point.x).toBeCloseTo(0.3, 2);
  expect(point.point.y).toBeCloseTo(0.4, 2);
  expect(point.fallback.viewport).toEqual(page.viewportSize());
  expect(point.context.name).toBe('Point target');
  expect(point.context.outerHTML).toContain('id="point-target"');
  expect(point.viewport.devicePixelRatio).toBeGreaterThanOrEqual(1);
  expect(point.userAgent).toBe(await page.evaluate(() => navigator.userAgent));
  expect(area.selector).toBe('#area-target');
  expect(area.rect.w).toBeCloseTo(0.45, 2);
  expect(area.rect.h).toBeCloseTo(0.4, 2);
});

test('keeps marks within 1 px across window scroll, nested scroll, resize and insertion', async ({ page, service }) => {
  await join(page, service);
  const area = page.locator('#area-target');
  const scroller = page.locator('#inner-scroll');
  await scroller.evaluate(node => {
    document.documentElement.style.overflowAnchor = 'none';
    node.style.overflowAnchor = 'none';
    node.parentElement.style.overflowAnchor = 'none';
  });
  await markPoint(page, area);
  await post(page, 'Moving point');
  const pin = mark(page, await threadId(service, 'Moving point'));
  const release = await markRectangle(page, area);
  await release();
  await post(page, 'Moving rectangle');
  const outline = mark(page, await threadId(service, 'Moving rectangle'));
  const settled = async () => {
    await assertRect(outline, area);
    await assertPoint(pin, area);
    return area.boundingBox();
  };

  let baseline = await settled();
  const windowY = await page.evaluate(() => scrollY);
  await page.mouse.move(5, 120);
  await page.mouse.wheel(0, 25);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(windowY);
  expect((await settled()).y).not.toBe(baseline.y);

  for (const [selector, x] of [['#inner-scroll', 16], ['#outer-scroll', 4]]) {
    const scroller = page.locator(selector);
    baseline = await settled();
    const before = await scroller.evaluate(node => node.scrollTop);
    const box = await scroller.boundingBox();
    await page.mouse.move(box.x + x, baseline.y + 55);
    await page.mouse.wheel(0, 10);
    await expect.poll(() => scroller.evaluate(node => node.scrollTop)).toBeGreaterThan(before);
    expect((await settled()).y).not.toBe(baseline.y);
  }

  baseline = await settled();
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: Math.min(viewport.width - 80, 650), height: viewport.height });
  expect((await settled()).width).not.toBe(baseline.width);

  baseline = await settled();
  await area.evaluate(node => {
    const inserted = document.createElement('div');
    inserted.style.height = '18px';
    node.before(inserted);
  });
  expect((await settled()).y).toBeCloseTo(baseline.y + 18, 0);
});

test('draws fallback marks for hidden and gone anchors and clips scrolling marks', async ({ page, service }) => {
  await join(page, service);
  const target = page.locator('#point-target');
  await target.scrollIntoViewIfNeeded();
  const origin = await target.boundingBox();
  const initialScroll = await page.evaluate(() => scrollY);
  const docX = origin.x + origin.width * 0.3;
  const docY = origin.y + origin.height * 0.4 + initialScroll;
  await markPoint(page, target);
  await post(page, 'May detach');
  const id = await threadId(service, 'May detach');
  const pin = mark(page, id);
  await target.evaluate(element => { element.parentElement.hidden = true; });
  await expect(pin).toHaveAccessibleDescription('Hidden element');
  await expect(pin).toHaveCSS('border-top-style', 'dashed');
  await expect(pin.locator('.mark-cross')).toBeHidden();
  await pin.click();
  await expect(page.getByRole('dialog', { name: 'Thread' }).getByText('May detach')).toBeVisible();
  await page.getByRole('button', { name: 'Close thread view' }).click();
  await choose(page, 'Threads');
  await expect(page.getByRole('dialog', { name: 'Threads' }).getByText('May detach')).toBeVisible();
  await page.getByRole('button', { name: 'Close panel' }).click();
  await target.evaluate(element => { element.parentElement.hidden = false; });
  await expect(pin).toHaveAccessibleDescription('Visible element');
  await expect(pin).toHaveCSS('border-top-style', 'solid');
  await pin.click();
  await expect(page.getByRole('dialog', { name: 'Thread' }).getByText('May detach')).toBeVisible();
  await page.getByRole('button', { name: 'Close thread view' }).click();
  await target.evaluate(element => element.remove());
  await page.mouse.move(5, 120);
  await page.mouse.wheel(0, 45);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(initialScroll);
  const actualScroll = await page.evaluate(() => scrollY);
  await expect(pin).toHaveAccessibleDescription('Element not on the page');
  await expect(pin).toHaveCSS('border-top-style', 'dashed');
  const cross = pin.locator('.mark-cross');
  await expect(cross).toBeVisible();
  await expect.poll(async () => (await cross.boundingBox()).y - (await pin.boundingBox()).y).toBeGreaterThan(28);
  await withinOne(async () => {
    const box = await pin.boundingBox();
    return box ? Math.max(Math.abs(box.x + box.width / 2 - docX),
      Math.abs(box.y + box.height / 2 + actualScroll - docY)) : Infinity;
  });

  await pin.click();
  await expect(page.getByRole('dialog', { name: 'Thread' }).getByText('May detach')).toBeVisible();
  await page.getByRole('button', { name: 'Close thread view' }).click();

  const area = page.locator('#area-target');
  const release = await markRectangle(page, area);
  await release();
  await post(page, 'Inside a scroller');
  const outline = mark(page, await threadId(service, 'Inside a scroller'));
  await expect(outline).toBeVisible();
  const scroller = page.locator('#inner-scroll');
  const scrollport = await scroller.boundingBox();
  const position = await outline.boundingBox();
  const outer = await page.locator('#outer-scroll').boundingBox();
  const inside = Math.max(scrollport.y, outer.y, 0) + 10;
  const scroll = () => scroller.evaluate(node => node.scrollTop);
  const before = await scroll();
  const delta = Math.round(position.y - scrollport.y + 20);
  await page.mouse.move(scrollport.x + 12, inside);
  await page.mouse.wheel(0, delta);
  await withinOne(async () => Math.abs(await scroll() - before - delta));
  await expect(outline).toBeVisible();
  await withinOne(async () => Math.abs((await outline.boundingBox()).y - scrollport.y + 20));
  const clipped = await outline.boundingBox();
  const x = clipped.x + clipped.width / 2;
  expect(inside).toBeLessThan(clipped.y + clipped.height);
  await page.mouse.click(x, scrollport.y - 5);
  await expect(page.getByRole('dialog', { name: 'Thread' })).toHaveCount(0);
  await page.mouse.click(x, inside);
  await expect(page.getByRole('dialog', { name: 'Thread' })).toBeVisible();
  await page.getByRole('button', { name: 'Close thread view' }).click();
  const partial = await scroll();
  await page.mouse.move(scrollport.x + 12, inside);
  await page.mouse.wheel(0, 350);
  await expect.poll(scroll).toBeGreaterThan(partial + position.height);
  await expect(outline).toBeHidden();
  await choose(page, 'Threads');
  await page.getByRole('button', { name: /Inside a scroller/ }).click();
  await expect(outline).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Thread' })).toBeVisible();
});

test('stable ID and data selectors uniquely match escaped values across sibling insertion', async ({ page, service }) => {
  await join(page, service);
  const region = page.locator('#point-target');
  await region.evaluate(region => {
    region.replaceChildren();
    region.style.display = 'block';
    const values = ['1:"quoted"\\name', 'signed "data"\\value\nnext'];
    values.forEach((value, i) => {
      const node = document.createElement('div');
      node.setAttribute(i === 0 ? 'id' : 'data-testid', value);
      node.textContent = i === 0 ? 'Escaped ID' : 'Escaped data';
      node.style.height = '50px';
      region.append(node);
    });
  });
  for (const label of ['Escaped ID', 'Escaped data']) {
    await markPoint(page, region.getByText(label, { exact: true }));
    await post(page, label);
  }
  const { data: threads } = await service.request('/threads', { token: admin });
  for (const thread of threads) {
    const target = region.getByText(thread.comments[0].text, { exact: true });
    const pin = mark(page, thread.id);
    const matches = () => target.evaluate((node, selector) => {
      const hits = document.querySelectorAll(selector);
      return hits.length === 1 && hits[0] === node;
    }, thread.anchor.selector);
    expect(await matches()).toBe(true);
    await assertPoint(pin, target);
    const before = await target.boundingBox();
    await target.evaluate(node => {
      const sibling = document.createElement('div');
      sibling.style.height = '16px';
      node.before(sibling);
    });
    expect((await target.boundingBox()).y - before.y).toBeCloseTo(16, 0);
    expect(await matches()).toBe(true);
    await assertPoint(pin, target);
    await expect(pin).toHaveCSS('border-top-style', 'solid');
  }
});
