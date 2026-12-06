import { admin } from '../support/service.mjs';
import { expect, floating, join, mark, post, test, touchDrag } from './support.mjs';

test('finger gestures mark points and areas, move the button and leave the page swipeable', async (
  { page, service },
) => {
  await join(page, service);
  const control = floating(page);
  const before = await control.boundingBox();
  await touchDrag(page, before.x + before.width / 2, before.y + before.height / 2, -70, -80);
  await expect.poll(async () => (await control.boundingBox()).x).toBeCloseTo(before.x - 70, 0);
  await expect.poll(async () => (await control.boundingBox()).y).toBeCloseTo(before.y - 80, 0);
  await expect(page.getByRole('button', { name: 'Add comment' })).toHaveCount(0);

  const target = page.locator('#point-target');
  const box = await target.boundingBox();
  const x = box.x + box.width * 0.3;
  const y = box.y + box.height * 0.35;
  const menu = page.getByRole('button', { name: 'Add comment', exact: true });
  const start = await page.evaluate(() => scrollY);
  for (const [dx, dy, text] of [
    [0, 0, 'Touch tap'], [7, 0, 'Touch point'], [9, 0, 'Touch boundary rectangle'], [55, 55, 'Touch rectangle'],
  ]) {
    await control.tap();
    await menu.tap();
    if (dx) await touchDrag(page, x, y, dx, dy);
    else await page.touchscreen.tap(x, y);
    await post(page, text);
    expect(await page.evaluate(() => scrollY)).toBe(start);
  }
  const { data: threads } = await service.request('/threads', { token: admin });
  expect(threads.map(thread => Object.hasOwn(thread.anchor, 'point'))).toEqual([true, true, false, false]);
  for (const [index, dx] of [[0, 0], [1, 7]]) {
    const { anchor } = threads[index];
    expect(anchor.selector).toBe('#point-target');
    expect(Math.abs(box.x + anchor.point.x * box.width - (x + dx))).toBeLessThan(1);
    expect(Math.abs(box.y + anchor.point.y * box.height - y)).toBeLessThan(1);
  }
  expect(threads[2].anchor.rect.w * box.width).toBeCloseTo(9, 0);
  expect(threads[3].anchor.rect.w * box.width).toBeCloseTo(55, 0);
  expect(threads[3].anchor.rect.h * box.height).toBeCloseTo(55, 0);
  await expect(mark(page, threads[0].id)).toBeVisible();
  expect(await mark(page, threads[2].id).evaluate(node => getComputedStyle(node).touchAction)).toBe('none');

  await touchDrag(page, x, y + 100, 0, -180);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(start);
});

