import { admin, pointAnchor } from '../support/service.mjs';
import { choose, expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('shows plain-text replies, changes status, and enforces both deletion rights', async ({ browser, page, service }) => {
  await join(page, service, 'pat');
  await markPoint(page, page.locator('#point-target'));
  await post(page, '<strong>First comment</strong>');
  const id = await threadId(service, '<strong>First comment</strong>');
  const pin = mark(page, id);
  await pin.click();
  const thread = page.getByRole('dialog', { name: 'Thread' });
  await expect(thread.getByText('<strong>First comment</strong>', { exact: true })).toBeVisible();
  await expect(thread.getByText('pat', { exact: true })).toBeVisible();
  await expect(thread.locator('time')).toBeVisible();

  const context = await browser.newContext({ viewport: page.viewportSize() });
  try {
    const second = await context.newPage();
    await join(second, service, 'kim');
    await mark(second, id).click();
    const otherThread = second.getByRole('dialog', { name: 'Thread' });
    await expect(otherThread.getByRole('button', { name: 'Delete comment', exact: true })).toHaveCount(0);
    await expect(otherThread.getByRole('button', { name: 'Delete thread', exact: true })).toHaveCount(0);
    await otherThread.getByRole('textbox', { name: 'Reply' }).fill('kim reply');
    await otherThread.getByRole('button', { name: 'Reply', exact: true }).click();
    await expect(otherThread.getByText('kim reply', { exact: true })).toBeVisible();
    await expect(otherThread.getByRole('button', { name: 'Delete comment', exact: true })).toHaveCount(1);

    await otherThread.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(otherThread.getByRole('button', { name: 'Reopen', exact: true })).toBeVisible();
    await expect(mark(second, id)).toHaveCSS('opacity', '0.5');
    await otherThread.getByRole('button', { name: 'Reopen', exact: true }).click();
    await expect(mark(second, id)).toHaveCSS('opacity', '1');

    await page.reload();
    await pin.click();
    await expect(thread.getByText('kim reply')).toBeVisible();
    await expect(thread.getByRole('button', { name: 'Delete comment', exact: true })).toHaveCount(1);
    await expect(thread.getByRole('button', { name: 'Delete thread', exact: true })).toHaveCount(0);
    second.once('dialog', dialog => dialog.dismiss());
    await otherThread.getByRole('button', { name: 'Delete comment', exact: true }).click();
    await expect(otherThread.getByText('kim reply')).toBeVisible();
    second.once('dialog', dialog => dialog.accept());
    await otherThread.getByRole('button', { name: 'Delete comment', exact: true }).click();
    await expect(otherThread.getByText('kim reply')).toHaveCount(0);

    await page.reload();
    await pin.click();
    page.once('dialog', dialog => dialog.accept());
    await thread.getByRole('button', { name: 'Delete thread', exact: true }).click();
    await expect(pin).toHaveCount(0);
    await expect(thread).toHaveCount(0);
    expect((await service.request(`/threads/${id}`, { token: admin })).status).toBe(404);

    await markPoint(page, page.locator('#point-target'));
    await post(page, 'Last comment');
    const last = mark(page, await threadId(service, 'Last comment'));
    await last.click();
    page.once('dialog', dialog => dialog.accept());
    await thread.getByRole('button', { name: 'Delete comment', exact: true }).click();
    await expect(last).toHaveCount(0);
  } finally { await context.close(); }
});

async function seed(service, page, text, closed = false) {
  const response = await service.request('/threads', { method: 'POST', token: admin, body: {
    page, url: service.url + page, text,
    anchor: { ...pointAnchor('#point-target', { id: 'point-target', name: 'Point target' }), point: { x: 0.5, y: 0.5 } },
  } });
  if (closed) await service.request(`/threads/${response.data.id}/close`, { method: 'POST', token: admin });
  return response.data.id;
}

test('shows and hides marks, lists threads, and follows history navigation', async ({ page, service }) => {
  const closed = await seed(service, '/example/', 'Closed first in storage', true);
  const open = await seed(service, '/example/', 'Open feedback');
  const other = await seed(service, '/example/?view=other', 'Another page');
  await join(page, service);
  await page.locator('#point-target').scrollIntoViewIfNeeded();
  await expect(floating(page)).toHaveAccessibleName('Feedback (1 open thread)');
  await expect(mark(page, open)).toBeVisible();
  await expect(mark(page, closed)).toBeVisible();
  await choose(page, 'Hide comments');
  await expect(mark(page, open)).toHaveCount(0);
  await page.reload();
  await expect(floating(page)).toHaveAccessibleName('Feedback (1 open thread)');
  await expect(mark(page, open)).toHaveCount(0);
  await choose(page, 'Show comments');
  await page.locator('#point-target').scrollIntoViewIfNeeded();
  await expect(mark(page, open)).toBeVisible();

  await choose(page, 'Threads');
  const panel = page.getByRole('dialog', { name: 'Threads' });
  const rows = panel.getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Open feedback');
  await expect(rows.nth(1)).toContainText('Closed first in storage');
  await panel.getByRole('checkbox', { name: 'Show closed' }).uncheck();
  await expect(mark(page, closed)).toHaveCount(0);
  await expect(rows.nth(1)).toContainText('Closed first in storage');
  await panel.getByRole('checkbox', { name: 'All pages' }).check();
  await expect(rows).toHaveCount(3);
  await panel.getByRole('button', { name: /Another page/ }).click();
  await expect(panel.getByText(service.url + '/example/?view=other', { exact: true })).toBeVisible();

  await page.evaluate(() => history.pushState(null, '', '?view=other'));
  await expect(mark(page, other)).toBeVisible();
  await expect(mark(page, open)).toHaveCount(0);
  await page.goBack();
  await expect(mark(page, open)).toBeVisible();
  await page.evaluate(() => history.replaceState(null, '', '?view=other'));
  await expect(mark(page, other)).toBeVisible();
});

test('refreshes shown marks after 30 seconds', async ({ page, service }) => {
  await page.clock.install();
  await join(page, service);
  await page.locator('#point-target').scrollIntoViewIfNeeded();
  await expect(floating(page)).toHaveAccessibleName('Feedback (0 open threads)');
  const id = await seed(service, '/example/', 'New since loading');
  await page.clock.fastForward(30_000);
  await expect(mark(page, id)).toBeVisible();
  await expect(floating(page)).toHaveAccessibleName('Feedback (1 open thread)');
});
