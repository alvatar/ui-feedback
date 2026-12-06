import { admin } from '../support/service.mjs';
import { choose, expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('places the floating button, drags it, restores it, and clamps it on resize', async ({ page, service }) => {
  await join(page, service);
  const { width, height } = page.viewportSize();
  const button = floating(page);
  const initial = await button.boundingBox();
  expect(initial.width).toBe(initial.height);
  expect(width - initial.x - initial.width).toBeCloseTo(24, 0);
  expect(height - initial.y - initial.height).toBeCloseTo(24, 0);

  const x = initial.x + initial.width / 2;
  const y = initial.y + initial.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 100, y - 120, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toHaveCount(0);
  const dragged = await button.boundingBox();
  expect(dragged.x).toBeCloseTo(initial.x - 100, 0);
  expect(dragged.y).toBeCloseTo(initial.y - 120, 0);
  await page.reload();
  await expect(button).toBeVisible();
  expect(await button.boundingBox()).toEqual(dragged);

  await page.setViewportSize({ width: 310, height: 400 });
  await expect.poll(async () => {
    const bounds = await button.boundingBox();
    return bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 310 &&
      bounds.y + bounds.height <= 400;
  }).toBe(true);
  const resized = await button.boundingBox();
  await page.mouse.move(resized.x + 10, resized.y + 10);
  await page.mouse.down();
  await page.mouse.move(resized.x + 12, resized.y + 10);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toBeVisible();
});

test('comment mode blocks page events and escapes or cancels without posting', async ({ page, service }, info) => {
  await join(page, service);
  const action = page.getByRole('button', { name: 'Page action' });
  await action.focus();
  const target = await action.boundingBox();
  const x = target.x + target.width / 2;
  const y = target.y + target.height / 2;
  const count = page.locator('#event-count');
  await choose(page, 'Add comment');
  await expect(page.getByText('Click a point or drag an area. Esc to cancel.')).toBeVisible();
  const baseline = await count.textContent();
  const before = await page.evaluate(() => scrollY);
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 400);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('ArrowDown');
  await page.mouse.dblclick(x, y);
  await expect(count).toHaveText(baseline);
  await expect(page.getByRole('dialog', { name: 'Add comment' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Add comment' })).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(before);

  await choose(page, 'Add comment');
  const beforeDrag = await count.textContent();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 35, y + 35, { steps: 6 });
  await page.mouse.up();
  const draft = page.getByRole('dialog', { name: 'Add comment' });
  await draft.getByRole('textbox', { name: 'Comment' }).fill('Discard me');
  await draft.getByRole('button', { name: 'Cancel' }).click();
  await expect(count).toHaveText(beforeDrag);
  if (info.project.name === 'phone') {
    await choose(page, 'Add comment');
    const beforeTouch = await count.textContent();
    await page.touchscreen.tap(x, y);
    await expect(draft).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(count).toHaveText(beforeTouch);
  }
  expect((await service.request('/threads', { token: admin })).data).toEqual([]);

  await action.click();
  await expect(page.locator('#action-count')).toHaveText('1');
  await expect(count).not.toHaveText(beforeDrag);
});

test('allows an uninvited reviewer to move the button without opening a menu', async ({ page, service }) => {
  await page.goto(service.url + '/example/');
  const control = page.getByRole('button', { name: 'Not invited' });
  await expect(control).toBeVisible();
  const before = await control.boundingBox();
  await page.mouse.move(before.x + 25, before.y + 25);
  await page.mouse.down();
  await page.mouse.move(before.x - 15, before.y - 5, { steps: 4 });
  await page.mouse.up();
  const after = await control.boundingBox();
  expect(after.x).toBeCloseTo(before.x - 40, 0);
  expect(after.y).toBeCloseTo(before.y - 30, 0);
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toHaveCount(0);
});

test('joins from the invite, cleans the address, and signs out a revoked device', async ({ page, service }) => {
  const apiCalls = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/feedback/')) apiCalls.push(request.url());
  });
  await page.goto(service.url + '/example/');
  await expect(page.getByRole('button', { name: 'Not invited' })).toBeVisible();
  await page.getByRole('button', { name: 'Not invited' }).click();
  expect(apiCalls).toEqual([]);

  await join(page, service, 'jo');
  await expect(page).toHaveURL(service.url + '/example/');
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('ui-feedback:session')))).name).toBe('jo');
  await page.reload();
  await expect(floating(page)).toBeVisible();
  const people = (await service.request('/admin/people', { token: admin })).data;
  expect(people[0].devices).toHaveLength(1);
  await service.request(`/admin/devices/${people[0].devices[0].id}`, { method: 'DELETE', token: admin });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Not invited' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('ui-feedback:session'))).toBeNull();
});

test('isolates styles and runs with a self-only content security policy', async ({ page, service }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(service.url + '/example/');
  expect(response.headers()['content-security-policy']).toBe("default-src 'self'");
  await expect(page.getByRole('button', { name: 'Page action' })).toHaveCSS('background-color', 'rgb(141, 38, 156)');
  await expect(page.getByRole('button', { name: 'Page action' })).toHaveCSS('border-radius', '0px');

  await join(page, service);
  await expect(floating(page)).toHaveCSS('border-radius', '50%');
  await expect(floating(page)).toHaveCSS('background-color', 'rgb(27, 44, 75)');
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Works under CSP');
  await expect(mark(page, await threadId(service, 'Works under CSP'))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Page action' })).toHaveCSS('background-color', 'rgb(141, 38, 156)');
  expect(errors).toEqual([]);
});
