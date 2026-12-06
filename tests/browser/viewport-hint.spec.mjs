import { choose, expect, join, test } from './support.mjs';

test('centers the selection hint inside the panned visual viewport', async ({ page, service }) => {
  await join(page, service);
  await choose(page, 'Add comment');
  const width = page.viewportSize().width - 100;
  await page.evaluate(width => {
    for (const [name, value] of Object.entries({ offsetLeft: 85, offsetTop: 140, width, height: 200 })) {
      Object.defineProperty(visualViewport, name, { value, configurable: true });
    }
    visualViewport.dispatchEvent(new Event('resize'));
    visualViewport.dispatchEvent(new Event('scroll'));
  }, width);
  const hint = page.getByText('Click a point or drag an area. Esc to cancel.');
  await expect.poll(async () => (await hint.boundingBox()).y).toBeCloseTo(152, 0);
  const box = await hint.boundingBox();
  expect(box.x + box.width / 2).toBeCloseTo(85 + width / 2, 0);
  expect(box.x).toBeGreaterThanOrEqual(85);
  expect(box.x + box.width).toBeLessThanOrEqual(85 + width);
  await page.mouse.click(100, 250);
  await expect(page.getByRole('dialog', { name: 'Add comment' })).toBeVisible();
});
