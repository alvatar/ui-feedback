import { admin } from '../support/service.mjs';
import { choose, expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

async function largeControls(locator) {
  for (const control of await locator.all()) {
    if (!await control.isVisible()) continue;
    const { width, height } = await control.boundingBox();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
}

test('sizes touch targets and opens the composer and thread as sheets on phones', async ({ page, service, hasTouch }) => {
  await join(page, service);
  await largeControls(floating(page));
  const width = page.viewportSize().width;
  const phone = width < 600;
  const bottomSheet = async locator => {
    await expect.poll(async () => {
      const box = await locator.boundingBox();
      return Math.max(Math.abs(box.width - width), Math.abs(box.y + box.height - page.viewportSize().height));
    }).toBeLessThan(1);
  };
  const composer = page.getByRole('dialog', { name: 'Add comment' });
  await markPoint(page, page.locator('#point-target'));
  if (hasTouch) await largeControls(composer.locator('button, textarea'));
  await expect(composer.getByRole('textbox')).toHaveCSS('font-size', '16px');
  if (phone) await bottomSheet(composer);
  await post(page, 'Sheet test');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  const pin = mark(page, thread.id);
  await pin.click();
  const panel = page.getByRole('dialog', { name: 'Thread' });
  if (hasTouch) await largeControls(panel.locator('button, textarea'));
  if (phone) await bottomSheet(panel);
  await panel.getByRole('button', { name: 'Close thread view' }).click();

  const target = page.locator('#point-target');
  await target.scrollIntoViewIfNeeded();
  const rect = await target.boundingBox();
  const x = rect.x + rect.width * 0.6;
  const y = rect.y + rect.height * 0.4;
  await choose(page, 'Add comment');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y + 10);
  await page.mouse.up();
  await post(page, 'Small rectangle');
  const area = mark(page, await threadId(service, 'Small rectangle'));
  await expect(area).toBeVisible();
  if (hasTouch) await largeControls(area);
  await area.click({ position: { x: 3, y: 3 } });
  await expect(panel.getByText('Small rectangle')).toBeVisible();
  await panel.getByRole('button', { name: 'Close thread view' }).click();

  await floating(page).click();
  if (hasTouch) await largeControls(page.getByLabel('Feedback menu').getByRole('button'));
  await page.getByRole('button', { name: 'Threads', exact: true }).click();
  if (hasTouch) await largeControls(page.getByRole('dialog', { name: 'Threads' }).locator('button, label'));
});

test('keeps controls inside a panned visual viewport and the field above a simulated keyboard', async ({ page, service }) => {
  await page.addInitScript(() => {
    const viewport = window.visualViewport;
    const simulator = { width: null, height: null, offsetLeft: 0, offsetTop: 0 };
    for (const name of Object.keys(simulator)) {
      const original = Object.getOwnPropertyDescriptor(VisualViewport.prototype, name).get;
      Object.defineProperty(viewport, name, { get: () => simulator[name] ?? original.call(viewport) });
    }
    window.simulateKeyboard = (width, height) => {
      Object.assign(simulator, { width, height, offsetLeft: 20, offsetTop: 30 });
      viewport.dispatchEvent(new Event('resize'));
      viewport.dispatchEvent(new Event('scroll'));
    };
  });
  await join(page, service);
  const width = page.viewportSize().width - 40;
  const height = 120;
  const assertInside = async locator => {
    await expect.poll(async () => {
      const box = await locator.boundingBox();
      return !!box && box.x >= 20 && box.y >= 30 && box.x + box.width <= width + 20.25 &&
        box.y + box.height <= height + 30.25;
    }).toBe(true);
  };
  await markPoint(page, page.locator('#point-target'));
  const box = page.getByRole('dialog', { name: 'Add comment' });
  const field = box.getByRole('textbox');
  await expect(field).toBeFocused();
  await page.evaluate(([w, h]) => window.simulateKeyboard(w, h), [width, height]);
  await assertInside(box);
  await assertInside(field);
  await expect.poll(() => field.evaluate(node => {
    const field = node.getBoundingClientRect();
    const panel = node.closest('[role="dialog"]');
    const bounds = panel.getBoundingClientRect();
    const { offsetTop, height, offsetLeft, width } = visualViewport;
    const top = bounds.top + panel.clientTop;
    const left = bounds.left + panel.clientLeft;
    return field.top >= Math.max(top, offsetTop) - 0.5 &&
      field.bottom <= Math.min(top + panel.clientHeight, offsetTop + height) + 0.5 &&
      field.left >= Math.max(left, offsetLeft) - 0.5 &&
      field.right <= Math.min(left + panel.clientWidth, offsetLeft + width) + 0.5;
  })).toBe(true);
  await box.getByRole('button', { name: 'Cancel' }).click();
  await assertInside(floating(page));
  await floating(page).click();
  await assertInside(page.getByLabel('Feedback menu'));
  await page.getByRole('button', { name: 'Threads', exact: true }).click();
  await assertInside(page.getByRole('dialog', { name: 'Threads' }));
});
