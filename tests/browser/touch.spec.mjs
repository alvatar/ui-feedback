import { admin } from '../support/service.mjs';
import { expect, floating, join, mark, markPoint, post, test } from './support.mjs';

async function largeControls(locator) {
  for (const control of await locator.all()) {
    if (!await control.isVisible()) continue;
    const { width, height } = await control.boundingBox();
    expect(width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
  }
}

test('sizes controls and opens the composer and thread as sheets on phones', async ({ page, service }) => {
  await join(page, service);
  const width = page.viewportSize().width;
  const phone = width < 600;
  const composer = page.getByRole('dialog', { name: 'Add comment' });
  await markPoint(page, page.locator('#point-target'));
  await largeControls(composer.locator('button, textarea, input'));
  await expect(composer.getByRole('textbox')).toHaveCSS('font-size', '16px');
  if (phone) {
    await expect.poll(async () => (await composer.boundingBox()).width).toBeCloseTo(width, 0);
    await expect.poll(async () => {
      const box = await composer.boundingBox();
      return box.y + box.height;
    }).toBeCloseTo(page.viewportSize().height, 0);
  }
  await post(page, 'Sheet test');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  const pin = mark(page, thread.id);
  await largeControls(pin);
  await pin.click();
  const panel = page.getByRole('dialog', { name: 'Thread' });
  await largeControls(panel.locator('button, textarea'));
  if (phone) await expect.poll(async () => (await panel.boundingBox()).width).toBeCloseTo(width, 0);
  await panel.getByRole('button', { name: 'Close thread view' }).click();
  await floating(page).click();
  await largeControls(page.getByLabel('Feedback menu').getByRole('button'));
  await page.getByRole('button', { name: 'Threads', exact: true }).click();
  await largeControls(page.getByRole('dialog', { name: 'Threads' }).locator('button, input'));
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
  await box.getByRole('button', { name: 'Cancel' }).click();
  await assertInside(floating(page));
  await floating(page).click();
  await assertInside(page.getByLabel('Feedback menu'));
  await page.getByRole('button', { name: 'Threads', exact: true }).click();
  await assertInside(page.getByRole('dialog', { name: 'Threads' }));
});
