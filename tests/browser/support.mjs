import { expect, test as base } from '@playwright/test';
import { admin, fixture } from '../support/service.mjs';

export { expect };
export const browserTime = '2026-03-04T05:06:07.000Z';

/** A browser test with its own API and database. */
export const test = base.extend({
  async service({}, use) {
    const cleanup = [];
    const service = await fixture({ after: callback => cleanup.unshift(callback) }, { now: () => Date.parse(browserTime) });
    service.settings.joinUrl = service.url + '/example/';
    try {
      await use(service);
    } finally {
      for (const callback of cleanup) await callback();
    }
  },
});

/** Open an invite the same way a reviewer receives it. */
export async function join(page, service, name = 'pat') {
  const invite = await service.invite(name);
  expect(invite.status).toBe(201);
  await page.goto(invite.data.link);
  await expect(floating(page)).toBeVisible();
  return invite.data.link;
}

/** Find the signed-in floating control by its accessible name. */
export function floating(page) {
  return page.getByRole('button', { name: /^Feedback \(\d+ open threads?\)$/ });
}

/** Open the control's menu and choose a command. */
export async function choose(page, command) {
  await floating(page).click();
  await page.getByRole('button', { name: command, exact: true }).click();
}

/** Mark a point at known fractions of a page element. */
export async function markPoint(page, target, x = 0.3, y = 0.4) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await choose(page, 'Add comment');
  await page.mouse.click(box.x + x * box.width, box.y + y * box.height);
}

/** Mark a rectangle at known fractions of a page element. */
export async function markRectangle(page, target) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  await choose(page, 'Add comment');
  await page.mouse.move(box.x + 0.2 * box.width, box.y + 0.25 * box.height);
  await page.mouse.down();
  await page.mouse.move(box.x + 0.65 * box.width, box.y + 0.65 * box.height, { steps: 4 });
  return () => page.mouse.up();
}

/** Post a draft thread from the comment composer. */
export async function post(page, value) {
  const composer = page.getByRole('dialog', { name: 'Add comment' });
  await composer.getByRole('textbox', { name: 'Comment' }).fill(value);
  await composer.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(composer).toHaveCount(0);
}

/** Look up the id of a thread posted through the browser. */
export async function threadId(service, text) {
  const result = await service.request('/threads', { token: admin });
  const thread = result.data.find(row => row.comments[0].text === text);
  expect(thread).toBeDefined();
  return thread.id;
}

/** Find the visible button for a numbered mark. */
export function mark(page, id) {
  return page.getByRole('button', { name: `Thread ${id}`, exact: true });
}

/** Send a complete finger gesture through Chromium's touch input. */
export async function touchDrag(page, x, y, dx, dy) {
  const client = await page.context().newCDPSession(page);
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const step of [0.25, 0.5, 0.75, 1]) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: x + dx * step, y: y + dy * step }],
      });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await client.detach(); }
}
