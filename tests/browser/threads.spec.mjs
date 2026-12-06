import { admin, pointAnchor } from '../support/service.mjs';
import { browserTime, choose, expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

async function confirmClick(page, button, message, action) {
  const confirmation = page.waitForEvent('dialog', { timeout: 3000 }).then(async dialog => {
    const question = dialog.message();
    await dialog[action]();
    expect(question).toBe(message);
  });
  await Promise.all([confirmation, button.click()]);
}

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
  const firstRow = thread.getByRole('listitem').filter({ hasText: 'First comment' });
  await expect(firstRow.locator('time')).toBeVisible();
  await expect(firstRow.locator('time')).toHaveText(browserTime);
  await expect(firstRow.locator('time')).toHaveAttribute('datetime', browserTime);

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
    const own = otherThread.getByRole('listitem').filter({ hasText: 'kim reply' });
    const foreign = otherThread.getByRole('listitem').filter({ hasText: 'First comment' });
    await expect(own.getByRole('button', { name: 'Delete comment' })).toBeVisible();
    await expect(foreign.getByRole('button', { name: 'Delete comment' })).toHaveCount(0);

    await otherThread.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(otherThread.getByRole('button', { name: 'Reopen', exact: true })).toBeVisible();
    await expect(mark(second, id)).toHaveCSS('opacity', '0.5');
    await otherThread.getByRole('button', { name: 'Reopen', exact: true }).click();
    await expect(mark(second, id)).toHaveCSS('opacity', '1');

    await page.reload();
    await pin.click();
    await expect(thread.getByText('kim reply')).toBeVisible();
    await expect(firstRow.getByRole('button', { name: 'Delete comment' })).toBeVisible();
    await expect(thread.getByRole('listitem').filter({ hasText: 'kim reply' })
      .getByRole('button', { name: 'Delete comment' })).toHaveCount(0);
    await expect(thread.getByRole('button', { name: 'Delete thread', exact: true })).toHaveCount(0);
    const removeReply = own.getByRole('button', { name: 'Delete comment', exact: true });
    await confirmClick(second, removeReply, 'Delete this comment?', 'dismiss');
    await expect(otherThread.getByText('kim reply')).toBeVisible();
    await confirmClick(second, removeReply, 'Delete this comment?', 'accept');
    await expect(otherThread.getByText('kim reply')).toHaveCount(0);

    await page.reload();
    await pin.click();
    const removeThread = thread.getByRole('button', { name: 'Delete thread', exact: true });
    await confirmClick(page, removeThread, 'Delete this thread?', 'dismiss');
    await expect(pin).toBeVisible();
    expect((await service.request(`/threads/${id}`, { token: admin })).status).toBe(200);
    await confirmClick(page, removeThread, 'Delete this thread?', 'accept');
    await expect(pin).toHaveCount(0);
    await expect(thread).toHaveCount(0);
    expect((await service.request(`/threads/${id}`, { token: admin })).status).toBe(404);

    await markPoint(page, page.locator('#point-target'));
    await post(page, 'Last comment');
    const last = mark(page, await threadId(service, 'Last comment'));
    await last.click();
    await confirmClick(page, thread.getByRole('button', { name: 'Delete comment', exact: true }),
      'Delete this comment?', 'accept');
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

  await panel.getByRole('button', { name: 'Close panel' }).click();
  await page.getByRole('button', { name: 'Open another view' }).click();
  await expect(page).toHaveURL(service.url + '/example/?view=other');
  await expect(mark(page, other)).toBeVisible();
  await expect(mark(page, open)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(service.url + '/example/');
  await expect(mark(page, open)).toBeVisible();
  await page.getByRole('button', { name: 'Replace this view' }).click();
  await expect(page).toHaveURL(service.url + '/example/?view=other');
  await expect(mark(page, other)).toBeVisible();
  await expect(mark(page, open)).toHaveCount(0);
});

test('refreshes shown marks after 30 seconds', async ({ page, service }) => {
  const time = Date.parse(browserTime);
  await page.clock.install({ time });
  await page.clock.pauseAt(time + 1000);
  const isPageFetch = url => url.pathname === '/feedback/threads' && url.searchParams.get('page') === '/example/';
  const fetches = [];
  page.on('request', request => {
    if (request.method() === 'GET' && isPageFetch(new URL(request.url()))) fetches.push(request.url());
  });
  const first = page.waitForResponse(response => isPageFetch(new URL(response.url())));
  await join(page, service);
  expect(await (await first).json()).toEqual([]);
  const id = await seed(service, '/example/', 'New since loading');
  await page.clock.fastForward(29_999);
  expect(fetches).toHaveLength(1);
  await expect(mark(page, id)).toHaveCount(0);

  const poll = page.waitForResponse(response => isPageFetch(new URL(response.url())));
  await page.clock.runFor(1);
  expect((await (await poll).json())[0].id).toBe(id);
  await expect(floating(page)).toHaveAccessibleName('Feedback (1 open thread)');
  await page.clock.runFor(32);
  await expect(mark(page, id)).toBeVisible();
  expect(fetches).toHaveLength(2);

  const menuFetch = page.waitForResponse(response => isPageFetch(new URL(response.url())));
  await choose(page, 'Hide comments');
  await menuFetch;
  await expect(mark(page, id)).toHaveCount(0);
  await page.clock.fastForward(30_000);
  expect(fetches).toHaveLength(3);
});
