import { choose, expect, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('a delayed close leaves a saved reply visible when background reads fail', async ({ page, service }) => {
  await join(page, service);
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Original comment');
  const id = await threadId(service, 'Original comment');
  await mark(page, id).click();
  const thread = page.getByRole('dialog', { name: 'Thread' });
  await expect(thread.getByText('Original comment')).toBeVisible();

  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(/\/feedback\/threads(?:\?|\/|$)/, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    if (!route.request().url().endsWith('/close')) return route.continue();
    const response = await route.fetch();
    held.resolve(response.status());
    await release.promise;
    await route.fulfill({ response });
  });
  await thread.getByRole('button', { name: 'Close thread', exact: true }).click();
  try {
    expect(await held.promise).toBe(200);
    await thread.getByRole('textbox').fill('Saved during close');
    await thread.getByRole('button', { name: 'Reply', exact: true }).click();
    await expect(thread.getByText('Saved during close')).toBeVisible();
  } finally { release.resolve(); }
  await expect(thread.getByRole('button', { name: 'Reopen' })).toBeEnabled();
  await expect(thread.getByText('Saved during close')).toBeVisible();
});

test('a delayed reply cannot bring back a deleted thread', async ({ page, service }) => {
  await join(page, service);
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Delete while replying');
  const id = await threadId(service, 'Delete while replying');
  await mark(page, id).click();
  const thread = page.getByRole('dialog', { name: 'Thread' });
  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(/\/feedback\/threads(?:\?|\/|$)/, async route => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
    if (!route.request().url().endsWith('/comments')) return route.continue();
    const response = await route.fetch();
    held.resolve(response.status());
    await release.promise;
    await route.fulfill({ response });
  });
  await thread.getByRole('textbox').fill('Reply before delete');
  await thread.getByRole('button', { name: 'Reply', exact: true }).click();
  const replyResponse = page.waitForResponse(response => response.url().endsWith('/comments') &&
    response.request().method() === 'POST');
  try {
    expect(await held.promise).toBe(201);
    await thread.getByRole('button', { name: 'Delete thread' }).click();
    await thread.getByRole('alertdialog', { name: 'Delete this thread?' }).getByRole('button', { name: 'Delete' }).click();
    await expect(mark(page, id)).toHaveCount(0);
  } finally { release.resolve(); }

  const reply = await replyResponse;
  expect(await reply.finished()).toBeNull();
  await choose(page, 'Threads');
  await expect(page.getByRole('dialog', { name: 'Threads' }).getByText('No threads.')).toBeVisible();
  await expect(mark(page, id)).toHaveCount(0);
});

test('orders status writes across successive views of the same thread', async ({ page, service }) => {
  await page.addInitScript(() => {
    const fetch = window.fetch;
    window.statusWrites = [];
    window.fetch = (...args) => {
      if (typeof args[0] === 'string' && /\/(close|reopen)$/.test(args[0])) {
        window.statusWrites.push(args[0].split('/').at(-1));
      }
      return fetch(...args);
    };
  });
  await join(page, service);
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Status order');
  const id = await threadId(service, 'Status order');
  await mark(page, id).click();
  const thread = page.getByRole('dialog', { name: 'Thread' });
  const held = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route('**/feedback/threads/*/close', async route => {
    const response = await route.fetch();
    held.resolve(response.status());
    await release.promise;
    await route.fulfill({ response });
  });
  await thread.getByRole('button', { name: 'Close thread', exact: true }).click();
  try {
    expect(await held.promise).toBe(200);
    await thread.getByRole('button', { name: 'Close thread view' }).click();
    await mark(page, id).click();
    const reopen = thread.getByRole('button', { name: 'Reopen' });
    await reopen.click();
    await expect(reopen).toBeDisabled();
    expect(await page.evaluate(() => window.statusWrites)).toEqual(['close']);
  } finally { release.resolve(); }
  await expect(thread.getByRole('button', { name: 'Close thread', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => window.statusWrites)).toEqual(['close', 'reopen']);
});
