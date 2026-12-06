import { expect, join, markPoint, test } from './support.mjs';

test('keeps the composer inside the viewport after a validation error', async ({ page, service }) => {
  await page.setViewportSize({ width: 600, height: 600 });
  await join(page, service);
  const target = page.locator('#point-target');
  await target.evaluate(node => {
    node.style.cssText = 'position:fixed;left:8px;top:500px;width:50px;height:60px;z-index:10';
  });
  await markPoint(page, target);
  const composer = page.getByRole('dialog', { name: 'Add comment' });
  await composer.getByRole('textbox').fill(' ');
  await composer.getByRole('button', { name: 'Post' }).click();
  await expect(composer.getByRole('alert')).toHaveText('Enter a comment.');
  await expect.poll(async () => {
    const box = await composer.boundingBox();
    return box.y + box.height;
  }).toBeLessThanOrEqual(600);
});

test('reveals the focused field within a short, panned visual viewport', async ({ page, service }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await join(page, service);
  await markPoint(page, page.locator('#point-target'));
  const composer = page.getByRole('dialog', { name: 'Add comment' });
  const field = composer.getByRole('textbox');
  await expect(field).toBeFocused();
  for (const [top, height] of [[30, 90], [70, 80]]) {
    await page.evaluate(([offsetTop, height]) => {
      for (const [name, value] of Object.entries({ offsetLeft: 20, offsetTop, height, width: 350 })) {
        Object.defineProperty(visualViewport, name, { value, configurable: true });
      }
      visualViewport.dispatchEvent(new Event('resize'));
      visualViewport.dispatchEvent(new Event('scroll'));
    }, [top, height]);
    await expect.poll(async () => {
      const panel = await composer.boundingBox();
      const box = await field.boundingBox();
      const visibleTop = Math.max(top, panel.y + 1, box.y);
      const visibleBottom = Math.min(top + height, panel.y + panel.height - 1, box.y + box.height);
      return visibleBottom - visibleTop;
    }).toBeCloseTo((await field.boundingBox()).height, 0);
    await expect(field).toBeFocused();
  }
});
