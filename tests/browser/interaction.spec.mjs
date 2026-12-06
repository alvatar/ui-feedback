import { admin, pointAnchor } from '../support/service.mjs';
import { choose, expect, floating, join, mark, markPoint, post, test, threadId, touchDrag } from './support.mjs';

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
  await expect.poll(() => button.boundingBox()).toEqual(dragged);

  await page.setViewportSize({ width: 310, height: 400 });
  await expect.poll(async () => {
    const bounds = await button.boundingBox();
    return bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= 310 &&
      bounds.y + bounds.height <= 400;
  }).toBe(true);
  const resized = await button.boundingBox();
  const rx = resized.x + resized.width / 2;
  const ry = resized.y + resized.height / 2;
  await page.mouse.move(rx, ry);
  await page.mouse.down();
  await page.mouse.move(rx - 4, ry, { steps: 2 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toHaveCount(0);
  await expect.poll(async () => (await button.boundingBox()).x).toBeCloseTo(resized.x - 4, 1);
  const boundary = await button.boundingBox();
  await page.mouse.move(rx - 4, ry);
  await page.mouse.down();
  await page.mouse.move(rx - 7, ry);
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Add comment', exact: true })).toBeVisible();
  expect(await button.boundingBox()).toEqual(boundary);
});

test('comment mode blocks page events and escapes or cancels without posting', async ({ page, service, hasTouch }) => {
  await join(page, service);
  const action = page.getByRole('button', { name: 'Page action' });
  await action.focus();
  const events = page.locator('#event-count');
  const log = async () => JSON.parse(await events.getAttribute('data-counts'));
  const box = await action.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const dialog = page.getByRole('dialog', { name: 'Add comment' });

  await choose(page, 'Add comment');
  await expect(page.getByText('Click a point or drag an area. Esc to cancel.')).toBeVisible();
  const baseline = await log();
  const before = await page.evaluate(() => scrollY);
  await page.mouse.move(x, y);
  expect(await log()).toEqual(baseline);
  await page.mouse.wheel(0, 400);
  expect(await log()).toEqual(baseline);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('ArrowDown');
  expect(await log()).toEqual(baseline);
  await page.mouse.dblclick(x, y);
  await expect(dialog).toBeVisible();
  expect(await log()).toEqual(baseline);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(action).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(before);

  await choose(page, 'Add comment');
  const beforeClick = await log();
  await page.mouse.click(x, y);
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole('textbox');
  await field.pressSequentially('Discard me');
  await expect(field).toHaveValue('Discard me');
  expect(await log()).toEqual(beforeClick);
  // Capture through the Cancel click, before the exposed page can receive hover events.
  await action.evaluate(button => {
    button.addEventListener('focus', () => {
      const counter = document.querySelector('#event-count');
      counter.dataset.countsAtFocus = counter.dataset.counts;
    }, { once: true });
  });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(action).toBeFocused();
  expect(JSON.parse(await events.getAttribute('data-counts-at-focus'))).toEqual(beforeClick);

  const nested = page.locator('#inner-scroll');
  const area = page.locator('#area-target');
  await area.scrollIntoViewIfNeeded();
  const nestedBox = await area.boundingBox();
  const nx = Math.round(nestedBox.x + nestedBox.width / 3);
  const ny = Math.round(nestedBox.y + nestedBox.height / 3);
  const scrolls = () => page.evaluate(() => [scrollY, document.querySelector('#outer-scroll').scrollTop,
    document.querySelector('#inner-scroll').scrollTop]);
  await choose(page, 'Add comment');
  const offsets = await scrolls();
  const beforeDrag = await log();
  await page.mouse.move(nx, ny);
  await page.mouse.wheel(0, 100);
  await page.mouse.down();
  await page.mouse.move(nx + 35, ny + 35, { steps: 6 });
  await page.mouse.up();
  await expect(dialog).toBeVisible();
  expect(await log()).toEqual(beforeDrag);
  expect(await scrolls()).toEqual(offsets);
  await page.keyboard.press('Escape');
  if (hasTouch) {
    await choose(page, 'Add comment');
    const beforeTouch = await log();
    await touchDrag(page, nx, ny, 30, -30);
    await expect(dialog).toBeVisible();
    expect(await log()).toEqual(beforeTouch);
    expect(await scrolls()).toEqual(offsets);
    await page.keyboard.press('Escape');
  }
  expect((await service.request('/threads', { token: admin })).data).toEqual([]);

  const beforeAction = await log();
  await action.click();
  await expect(page.locator('#action-count')).toHaveText('1');
  const after = await log();
  for (const scope of ['window', 'document', 'target']) {
    expect(after[scope].click).toBe((beforeAction[scope].click ?? 0) + 1);
  }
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
  const seeded = await service.request('/threads', { method: 'POST', token: admin, body: {
    page: '/example/', url: service.url + '/example/', text: 'Already on page',
    anchor: pointAnchor('#point-target'),
  } });
  const pin = mark(page, seeded.data.id);
  const apiCalls = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/feedback/')) apiCalls.push(request.url());
  });
  await page.clock.install();
  await page.goto(service.url + '/example/');
  await expect(page.getByRole('button', { name: 'Not invited' })).toBeVisible();
  await page.getByRole('button', { name: 'Not invited' }).click();
  await page.clock.fastForward(30_000);
  expect(apiCalls).toEqual([]);
  await expect(pin).toHaveCount(0);

  await join(page, service, 'jo');
  await expect(page).toHaveURL(service.url + '/example/');
  expect((await page.evaluate(() => JSON.parse(localStorage.getItem('ui-feedback:session')))).name).toBe('jo');
  await page.locator('#point-target').scrollIntoViewIfNeeded();
  await expect(pin).toBeVisible();
  const people = (await service.request('/admin/people', { token: admin })).data;
  expect(people[0].devices).toHaveLength(1);
  await service.request(`/admin/devices/${people[0].devices[0].id}`, { method: 'DELETE', token: admin });
  await floating(page).click();
  await expect(page.getByRole('button', { name: 'Not invited' })).toBeVisible();
  await expect(pin).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('ui-feedback:session'))).toBeNull();
});

test('isolates styles and runs with a self-only content security policy', async ({ page, service }) => {
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(service.url + '/example/?feedback=off');
  const notes = page.getByRole('textbox', { name: 'Page notes' });
  const readStyle = () => notes.evaluate(node => {
    const css = getComputedStyle(node);
    return [css.position, css.backgroundColor, css.borderRadius, css.minHeight, css.fontFamily];
  });
  const baseline = await readStyle();
  await expect(page.getByRole('button', { name: 'Not invited' })).toHaveCount(0);
  expect(response.headers()['content-security-policy']).toBe("default-src 'self'");
  await expect(page.getByRole('button', { name: 'Page action' })).toHaveCSS('background-color', 'rgb(141, 38, 156)');
  await expect(page.getByRole('button', { name: 'Page action' })).toHaveCSS('border-radius', '0px');

  await join(page, service);
  await expect(floating(page)).toHaveCSS('border-radius', '50%');
  await expect(floating(page)).toHaveCSS('background-color', 'rgb(255, 45, 149)');
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Works under CSP');
  await expect(mark(page, await threadId(service, 'Works under CSP'))).toBeVisible();
  await expect(page.getByRole('button', { name: 'Page action' })).toHaveCSS('background-color', 'rgb(141, 38, 156)');
  expect(await readStyle()).toEqual(baseline);
  expect(errors).toEqual([]);
});
