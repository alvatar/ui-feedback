import { admin, pointAnchor } from '../support/service.mjs';
import { expect, floating, join, mark, test, touchDrag } from './support.mjs';

const press = (control, hasTouch) => hasTouch ? control.tap() : control.click();
const pressAt = (page, hasTouch, x, y) => hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

async function closeWithX(panel, hasTouch) {
  const close = panel.getByRole('button').filter({ hasText: /^×$/ });
  await expect(close).toBeVisible();
  await expect(panel.getByRole('button').filter({ hasText: /^(Close|Cancel)$/ })).toHaveCount(0);
  await expect.poll(async () => {
    const [box, bounds] = await Promise.all([close.boundingBox(), panel.boundingBox()]);
    return Math.max(Math.abs(bounds.x + bounds.width - box.x - box.width), Math.abs(box.y - bounds.y));
  }).toBeLessThan(20);
  if (hasTouch) {
    const box = await close.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  await press(close, hasTouch);
  await expect(panel).toBeHidden();
}

test('panels close and consume presses outside the menu, list and thread', async ({ page, service, hasTouch }) => {
  const { data: thread } = await service.request('/threads', { method: 'POST', token: admin, body: {
    page: '/example/', url: service.url + '/example/', text: 'Panel test thread',
    anchor: { ...pointAnchor('#point-target', { id: 'point-target', name: 'Point target' }),
      point: { x: 0.75, y: 0.5 } },
  } });
  await join(page, service);
  const button = floating(page);
  const menu = page.getByLabel('Feedback menu');
  const list = page.getByRole('dialog', { name: 'Threads' });
  const box = page.getByRole('dialog', { name: 'Thread' });
  const pageButton = page.getByRole('button', { name: 'Page action' });
  const actionCount = page.locator('#action-count');
  const action = await pageButton.boundingBox();
  const x = action.x + action.width / 2;
  const y = action.y + action.height / 2;
  const documentPresses = () => page.locator('#event-count').evaluate(node => {
    const counts = JSON.parse(node.dataset.counts ?? '{}').document ?? {};
    return ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click']
      .map(type => counts[type] ?? 0);
  });
  const openMenu = () => press(button, hasTouch);
  const openList = async () => {
    await openMenu();
    await press(menu.getByRole('button', { name: 'Threads', exact: true }), hasTouch);
  };

  for (const [panel, open] of [[menu, openMenu], [list, openList], [box, () => press(mark(page, thread.id), hasTouch)]]) {
    if (panel === box && hasTouch && page.viewportSize().width < 600) {
      const { x, y, width, height } = await button.boundingBox();
      // Keep the floating button above the thread's bottom sheet.
      await page.mouse.move(x + width / 2, y + height / 2);
      await page.mouse.down();
      await page.mouse.move(24 + width / 2, (y + height) / 2);
      await page.mouse.up();
      await expect.poll(async () => (await button.boundingBox()).x).toBeCloseTo(24, 0);
    }
    await open();
    await expect(panel).toBeVisible();
    await expect.poll(async () => {
      const bounds = await panel.boundingBox();
      return x < bounds.x || x > bounds.x + bounds.width || y < bounds.y || y > bounds.y + bounds.height;
    }).toBe(true);
    const before = await documentPresses();
    await pressAt(page, hasTouch, x, y);
    await expect(panel).toBeHidden();
    await expect(actionCount).toHaveText('0');
    expect(await documentPresses()).toEqual(before);

    await open();
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();

    await open();
    await expect(panel).toBeVisible();
    await press(button, hasTouch);
    await expect(panel).toBeHidden();
    await expect(menu).toBeHidden();

    await open();
    await closeWithX(panel, hasTouch);
  }

  await press(pageButton, hasTouch);
  await expect(actionCount).toHaveText('1');
  await press(mark(page, thread.id), hasTouch);
  await press(box.getByRole('button', { name: 'Close thread', exact: true }), hasTouch);
  await expect(box.getByRole('button', { name: 'Reopen thread', exact: true })).toBeVisible();
});

test('the comment box keeps its draft while the mark moves', async ({ page, service, hasTouch }) => {
  await join(page, service);
  const button = floating(page);
  const start = await page.getByRole('button', { name: 'Page action' }).boundingBox();
  const target = await page.locator('#point-target').boundingBox();
  const x = Math.round(target.x + target.width * 0.75);
  const y = Math.round(target.y + target.height * 0.75);
  const box = page.getByRole('dialog', { name: 'Add comment' });
  const field = box.getByRole('textbox');
  const point = page.getByRole('img', { name: 'Selected point' });
  const area = page.getByRole('img', { name: 'Selected area' });
  const startDraft = async () => {
    await press(button, hasTouch);
    await press(page.getByRole('button', { name: 'Add comment', exact: true }), hasTouch);
    await pressAt(page, hasTouch, start.x + start.width / 2, start.y + start.height / 2);
    await field.fill('Keep this draft');
  };

  await startDraft();
  await pressAt(page, hasTouch, x, y);
  await expect(field).toHaveValue('Keep this draft');
  const moved = await point.boundingBox();
  expect(moved.x + moved.width / 2).toBeCloseTo(x, 0);
  expect(moved.y + moved.height / 2).toBeCloseTo(y, 0);

  if (hasTouch) await touchDrag(page, x, y, -30, -30);
  else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 30, y - 30, { steps: 3 });
    await page.mouse.up();
  }
  await expect(area).toBeVisible();
  expect(await area.boundingBox()).toEqual({ x: x - 30, y: y - 30, width: 30, height: 30 });
  await expect(field).toHaveValue('Keep this draft');
  await closeWithX(box, hasTouch);
  await expect(area).toBeHidden();

  await startDraft();
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await expect(point).toBeHidden();
  expect((await service.request('/threads', { token: admin })).data).toEqual([]);

  await startDraft();
  await pressAt(page, hasTouch, x, y);
  await press(box.getByRole('button', { name: 'Post', exact: true }), hasTouch);
  await expect(box).toBeHidden();
  const { data: [thread] } = await service.request('/threads', { token: admin });
  expect(thread.comments[0].text).toBe('Keep this draft');
  expect(thread.anchor.selector).toBe('#point-target');
});
