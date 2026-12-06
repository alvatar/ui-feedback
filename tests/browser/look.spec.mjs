import { choose, expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('keeps the checkbox native-sized and makes its label tappable on touch', async ({ page, service, hasTouch }) => {
  await join(page, service);
  await choose(page, 'Threads');
  const panel = page.getByRole('dialog', { name: 'Threads' });
  const checkbox = panel.getByRole('checkbox', { name: 'Show closed' });
  await expect(checkbox).toBeChecked();
  const size = await checkbox.boundingBox();
  expect(size.width).toBeLessThan(24);
  expect(size.height).toBeLessThan(24);

  const row = panel.locator('label').filter({ has: page.getByRole('checkbox', { name: 'Show closed' }) });
  const height = await row.evaluate(label => label.getBoundingClientRect().height);
  if (hasTouch) {
    const target = await row.boundingBox();
    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(height).toBeGreaterThanOrEqual(44);
    await row.tap({ position: { x: target.width - 3, y: height - 3 } });
    await expect(checkbox).not.toBeChecked();
  } else {
    expect(height).toBeLessThan(44);
  }
});

test('draws a 28 px pin with the pink accent and keeps its touch area', async ({ page, service, hasTouch }) => {
  await join(page, service);
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Pink pin');
  const pin = mark(page, await threadId(service, 'Pink pin'));
  await expect(pin).toHaveCSS('background-color', 'rgb(255, 45, 149)');
  await expect(pin).toHaveCSS('width', '28px');
  await expect(pin).toHaveCSS('height', '28px');
  if (hasTouch) {
    const { x, y, width, height } = await pin.boundingBox();
    await page.touchscreen.tap(x + width + 6, y + height / 2);
    await expect(page.getByRole('dialog', { name: 'Thread' })).toBeVisible();
  }
});

test('fills the button while comments are shown and hollows it while they are hidden', async ({ page, service }) => {
  await join(page, service);
  const button = floating(page);
  await expect(button).toHaveCSS('background-color', 'rgb(255, 45, 149)');
  await choose(page, 'Hide comments');
  await expect(button).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(button).toHaveCSS('border-top-color', 'rgb(255, 45, 149)');
  await expect(button).toHaveCSS('color', 'rgb(255, 45, 149)');
  await choose(page, 'Show comments');
  await expect(button).toHaveCSS('background-color', 'rgb(255, 45, 149)');
});
