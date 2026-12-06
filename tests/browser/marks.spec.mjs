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
  const areaTarget = page.locator('#area-target');
  const release = await markRectangle(page, areaTarget);
  await expect(page.getByRole('img', { name: 'Selected area' })).toBeVisible();
  await release();
  await post(page, 'Rectangle feedback');
  const outline = mark(page, await threadId(service, 'Rectangle feedback'));
  await assertRect(outline, areaTarget);

  const { data: threads } = await service.request('/threads', { token: admin });
  const [point, area] = threads.map(thread => thread.anchor);
  expect(point.selector).toBe('#point-target');
  expect(point.point.x).toBeCloseTo(0.3, 2);
  expect(point.point.y).toBeCloseTo(0.4, 2);
  expect(point.fallback.viewport).toEqual(page.viewportSize());
  expect(point.context.name).toBe('Point target');
  expect(point.context.outerHTML).toContain('id="point-target"');
  expect(point.viewport.devicePixelRatio).toBeGreaterThanOrEqual(1);
  expect(point.userAgent).toMatch(/Chrome/);
  expect(area.selector).toBe('#area-target');
  expect(area.rect.w).toBeCloseTo(0.45, 2);
  expect(area.rect.h).toBeCloseTo(0.4, 2);
});

test('keeps marks within 1 px across window scroll, nested scroll, resize and insertion', async ({ page, service }) => {
  await join(page, service);
  const point = page.locator('#point-target');
  const area = page.locator('#area-target');
  await markPoint(page, point);
  await post(page, 'Moving point');
  const pin = mark(page, await threadId(service, 'Moving point'));
  const release = await markRectangle(page, area);
  await release();
  await post(page, 'Moving rectangle');
  const outline = mark(page, await threadId(service, 'Moving rectangle'));
  await area.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => scrollBy(0, 15));
  await assertRect(outline, area);
  await point.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.evaluate(() => scrollBy(0, 18));
  await assertPoint(pin, point);

  await area.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.locator('#inner-scroll').evaluate(element => { element.scrollTop += 12; });
  await assertRect(outline, area);
  await page.locator('#outer-scroll').evaluate(element => { element.scrollTop += 10; });
  await assertRect(outline, area);

  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width + 90, height: viewport.height - 55 });
  await assertRect(outline, area);
  await point.evaluate(element => element.scrollIntoView({ block: 'center' }));
  await assertPoint(pin, point);

  await page.locator('#point-target').evaluate(element => {
    const content = document.createElement('p');
    content.textContent = 'Inserted before the point target';
    element.before(content);
  });
  await assertPoint(pin, point);
  await area.evaluate(element => {
    element.scrollIntoView({ block: 'center' });
    const content = document.createElement('p');
    content.textContent = 'Inserted before the area target';
    element.before(content);
  });
  await assertRect(outline, area);
});

test('detaches removed anchors, hides hidden anchors, and clips scrolling marks', async ({ page, service }) => {
  await join(page, service);
  const target = page.locator('#point-target');
  await markPoint(page, target);
  await post(page, 'May detach');
  const id = await threadId(service, 'May detach');
  const pin = mark(page, id);
  const before = await pin.boundingBox();
  await target.evaluate(element => { element.parentElement.hidden = true; });
  await expect(pin).toBeHidden();
  await choose(page, 'Threads');
  await expect(page.getByRole('dialog', { name: 'Threads' }).getByText('May detach')).toBeVisible();
  await page.getByRole('button', { name: 'Close panel' }).click();
  await target.evaluate(element => { element.parentElement.hidden = false; });
  await expect(pin).toBeVisible();
  await target.evaluate(element => element.remove());
  await expect(pin).toHaveCSS('border-top-style', 'dashed');
  await withinOne(async () => {
    const box = await pin.boundingBox();
    return box ? Math.max(Math.abs(box.x - before.x), Math.abs(box.y - before.y)) : Infinity;
  });

  const area = page.locator('#area-target');
  const release = await markRectangle(page, area);
  await release();
  await post(page, 'Inside a scroller');
  const outline = mark(page, await threadId(service, 'Inside a scroller'));
  await expect(outline).toBeVisible();
  await page.locator('#inner-scroll').evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(outline).toBeHidden();
  await choose(page, 'Threads');
  await page.getByRole('button', { name: /Inside a scroller/ }).click();
  await expect(outline).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Thread' })).toBeVisible();
});
