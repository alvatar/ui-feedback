import { DatabaseSync } from 'node:sqlite';
import { admin, pointAnchor } from '../support/service.mjs';
import { choose, expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('keeps focus and composer input inside comment mode and restores page focus', async ({ page, service }) => {
  await page.addInitScript(() => {
    window.earlyFeedbackTargets = [];
    window.addEventListener('keydown', event => {
      if (event.key === 'x') window.earlyFeedbackTargets.push(event.target === document.body.lastElementChild);
    }, true);
  });
  await join(page, service);
  await page.evaluate(() => {
    window.feedbackLeaks = [];
    for (const target of [window, document, document.querySelector('#page-action')]) {
      for (const type of ['keydown', 'beforeinput', 'input', 'compositionstart', 'gotpointercapture', 'lostpointercapture']) {
        target.addEventListener(type, event => {
          if (document.querySelector('div[popover]')?.shadowRoot?.querySelector('.selection:not([hidden])')) {
            window.feedbackLeaks.push(event.type);
          }
        }, true);
      }
    }
  });
  const action = page.getByRole('button', { name: 'Page action' });
  await action.focus();
  await markPoint(page, page.locator('#point-target'));
  const box = page.getByRole('textbox', { name: 'Comment' });
  await box.pressSequentially('x');
  await expect(box).toHaveValue('x');
  const input = await page.context().newCDPSession(page);
  try {
    await input.send('Input.imeSetComposition', { text: 'é', selectionStart: 1, selectionEnd: 1 });
    await input.send('Input.insertText', { text: 'é' });
    await expect(box).toHaveValue('xé');
  } finally { await input.detach(); }
  await page.keyboard.press('Escape');
  await expect(action).toBeFocused();
  expect(await page.evaluate(() => window.feedbackLeaks)).toEqual([]);
  expect(await page.evaluate(() => window.earlyFeedbackTargets)).toEqual([true]);
});

test('keeps the fixed widget above page popovers and recovers after a modal closes', async ({ page, service }) => {
  await join(page, service);
  const control = floating(page);
  const before = await control.boundingBox();
  await page.locator('body').evaluate(body => {
    body.style.transform = 'translate(70px, 60px)';
    body.style.overflow = 'clip';
    const pop = document.createElement('div');
    pop.popover = 'manual';
    pop.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;margin:0';
    pop.textContent = 'Page popover';
    body.prepend(pop);
    pop.showPopover();
  });
  await expect.poll(() => control.boundingBox()).toEqual(before);
  await control.click();
  await expect(page.getByRole('button', { name: 'Add comment' })).toBeVisible();
  await page.evaluate(() => {
    const modal = document.createElement('dialog');
    const close = document.createElement('button');
    close.textContent = 'Close page modal';
    close.addEventListener('click', () => modal.close());
    modal.append(close);
    document.querySelector('main').append(modal);
    modal.showModal();
  });
  await page.mouse.click(before.x + before.width / 2, before.y + before.height / 2);
  await expect(control).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Close page modal' }).click();
  await control.click();
  await expect(control).toHaveAttribute('aria-expanded', 'false');
  await control.click();
  await expect(page.getByRole('button', { name: 'Add comment' })).toBeVisible();
});

test('applies saved replies and deletions when follow-up reads fail', async ({ page, service }) => {
  await join(page, service);
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Original comment');
  const id = await threadId(service, 'Original comment');
  await mark(page, id).click();
  const thread = page.getByRole('dialog', { name: 'Thread' });
  await expect(thread.getByText('Original comment')).toBeVisible();
  await page.route(/\/feedback\/threads(?:\?|\/|$)/, route => route.request().method() === 'GET'
    ? route.fulfill({ status: 503, json: { message: 'Read unavailable' } }) : route.continue());
  const field = thread.getByRole('textbox', { name: 'Reply' });
  await field.fill('Saved reply');
  await thread.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(field).toBeEmpty();
  await expect(thread.getByText('Saved reply')).toBeVisible();
  await expect(thread.getByRole('alert')).toHaveCount(0);
  const confirm = thread.getByRole('alertdialog', { name: 'Delete this comment?' }).getByRole('button', { name: 'Delete' });
  await thread.getByRole('listitem').filter({ hasText: 'Saved reply' }).getByRole('button', { name: 'Delete comment' }).click();
  await confirm.click();
  await expect(thread.getByText('Saved reply')).toHaveCount(0);
  await expect(thread.getByText('Original comment')).toBeVisible();
  await thread.getByRole('button', { name: 'Delete comment' }).click();
  await confirm.click();
  await expect(mark(page, id)).toHaveCount(0);
});

for (const success of [false, true]) {
  test(`keeps Post pending until the service ${success ? 'saves it' : 'rejects it'}`, async ({ page, service }) => {
    await join(page, service);
    const requested = Promise.withResolvers();
    const release = Promise.withResolvers();
    await page.route('**/feedback/threads', async route => {
      requested.resolve();
      await release.promise;
      if (success) await route.continue();
      else await route.fulfill({ status: 503, json: { message: 'Try again' } });
    });
    await markPoint(page, page.locator('#point-target'));
    const dialog = page.getByRole('dialog', { name: 'Add comment' });
    await dialog.getByRole('textbox').fill('Pending draft');
    await dialog.getByRole('button', { name: 'Post' }).click();
    await requested.promise;
    try {
      await page.keyboard.press('Escape');
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      await expect(dialog.getByRole('status')).toContainText('Posting');
    } finally { release.resolve(); }
    if (success) {
      await expect(dialog).toHaveCount(0);
      await expect(mark(page, await threadId(service, 'Pending draft'))).toBeVisible();
    } else {
      await expect(dialog.getByRole('alert')).toHaveText('Try again');
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeEnabled();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      expect((await service.request('/threads', { token: admin })).data).toEqual([]);
    }
  });
}

test('uses the release to finish a floating drag', async ({ page, service }) => {
  await join(page, service);
  const before = await floating(page).boundingBox();
  const client = await page.context().newCDPSession(page);
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x - 4, y, button: 'left', clickCount: 1 });
  await expect.poll(async () => (await floating(page).boundingBox()).x).toBeCloseTo(before.x - 4, 1);
  await expect(page.getByRole('button', { name: 'Add comment' })).toHaveCount(0);
});

test('records the native role and label of an input button', async ({ page, service }) => {
  await join(page, service);
  await page.locator('#point-target').evaluate(target => {
    const button = document.createElement('input');
    button.id = 'native-action';
    button.type = 'button';
    button.value = 'Confirm selection';
    target.append(button);
  });
  await markPoint(page, page.getByRole('button', { name: 'Confirm selection' }), 0.5, 0.5);
  await post(page, 'Native control');
  const thread = (await service.request('/threads', { token: admin })).data[0];
  expect(thread.anchor.context).toMatchObject({ role: 'button', name: 'Confirm selection' });
});

test('skips invalid stored mark geometry and draws the next thread', async ({ page, service }) => {
  const create = text => service.request('/threads', { method: 'POST', token: admin, body: {
    page: '/example/', url: service.url + '/example/', text,
    anchor: pointAnchor('#point-target', { id: 'point-target', name: 'Point target' }),
  } });
  const bad = (await create('Bad stored mark')).data.id;
  const good = (await create('Good stored mark')).data.id;
  const db = new DatabaseSync(service.settings.database);
  try { db.prepare('UPDATE thread SET anchor = ? WHERE id = ?').run('null', bad); }
  finally { db.close(); }
  await join(page, service);
  await expect(mark(page, good)).toBeVisible();
  await expect(mark(page, bad)).toHaveCount(0);
});

test('detaches a positional match with different context and accepts the original on return', async ({ page, service }) => {
  await join(page, service);
  const region = page.locator('#point-target');
  await region.evaluate(container => {
    for (const text of ['Original', 'Different sibling']) {
      const row = document.createElement('span');
      row.textContent = text;
      container.append(row);
    }
  });
  await markPoint(page, region.getByText('Original', { exact: true }), 0.5, 0.5);
  await post(page, 'Positional pin');
  const pin = mark(page, await threadId(service, 'Positional pin'));
  await expect(pin).toHaveCSS('border-top-style', 'solid');
  await region.evaluate(container => {
    window.originalMark = container.querySelector('span');
    window.originalMark.remove();
  });
  await expect(pin).toHaveCSS('border-top-style', 'dashed');
  await region.evaluate(container => container.prepend(window.originalMark));
  await expect(pin).toHaveCSS('border-top-style', 'solid');
});

test('tracks anchor motion with unchanged observed sizes', async ({ page, service }) => {
  await join(page, service);
  const target = page.locator('#point-target');
  await markPoint(page, target);
  await post(page, 'Moving without resize');
  const pin = mark(page, await threadId(service, 'Moving without resize'));
  const before = await pin.boundingBox();
  await target.evaluate(node => node.animate([
    { transform: 'translateX(0)' }, { transform: 'translateX(34px)' },
  ], { duration: 100, fill: 'forwards' }).finished.then(() => undefined));
  expect((await target.boundingBox()).width).toBeGreaterThan(0);
  await expect.poll(async () => (await pin.boundingBox()).x).toBeCloseTo(before.x + 34, 1);
});

test('draws rendered visibility overrides and hides a transparent ancestor', async ({ page, service }) => {
  await join(page, service);
  const target = page.locator('#point-target');
  await markPoint(page, target);
  await post(page, 'Visibility test');
  const pin = mark(page, await threadId(service, 'Visibility test'));
  await target.evaluate(node => {
    node.style.visibility = 'visible';
    node.parentElement.style.visibility = 'hidden';
  });
  await expect(pin).toBeVisible();
  await target.evaluate(node => { node.parentElement.style.opacity = '0'; });
  await expect(pin).toBeHidden();
  await choose(page, 'Threads');
  await expect(page.getByRole('dialog', { name: 'Threads' }).getByText('Visibility test')).toBeVisible();
});

test('does not clip an absolute anchor at overflow it escapes', async ({ page, service }) => {
  await join(page, service);
  const target = page.locator('#point-target');
  await target.evaluate(node => {
    const container = node.parentElement;
    container.style.position = 'relative';
    const overflow = document.createElement('div');
    overflow.style.cssText = 'height:20px;overflow:hidden';
    node.before(overflow);
    overflow.append(node);
    node.style.cssText = 'position:absolute;top:50px;left:25px;width:175px;height:60px';
  });
  await markPoint(page, target, 0.5, 0.5);
  await post(page, 'Escapes overflow');
  await expect(mark(page, await threadId(service, 'Escapes overflow'))).toBeVisible();
});

for (const [name, style, x, y] of [
  ['rounded overflow', 'overflow:hidden;border-radius:65px', 0.15, 0.15],
  ['clip-path', 'clip-path:circle(58px at 50% 50%)', 0.8, 0.5],
  ['paint containment', 'contain:paint', 0.95, 0.5],
]) {
  test(`clips the marker and hit target at ${name}`, async ({ page, service }) => {
    await join(page, service);
    const target = page.locator('#point-target');
    await target.evaluate((node, styles) => {
      const holder = document.createElement('div');
      holder.style.cssText = 'width:140px;height:140px;' + styles;
      node.before(holder);
      holder.append(node);
      node.style.cssText = 'height:140px;width:140px';
    }, style);
    await markPoint(page, target, x, y);
    await post(page, name);
    const pin = mark(page, await threadId(service, name));
    const box = await pin.boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const offset = name === 'rounded overflow' ? [-13, -13] : [20, 0];
    const dialog = page.getByRole('dialog', { name: 'Thread' });
    await page.mouse.click(cx + offset[0], cy + offset[1]);
    await expect(dialog).toHaveCount(0);
    await page.mouse.click(cx, cy);
    await expect(dialog).toBeVisible();
  });
}

test('keeps the feedback host above a popover in an open page shadow root', async ({ page, service }) => {
  await join(page, service);
  const control = floating(page);
  await page.evaluate(() => {
    const component = document.createElement('section');
    const shadow = component.attachShadow({ mode: 'open' });
    const pop = document.createElement('div');
    pop.popover = 'manual';
    pop.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;margin:0';
    pop.textContent = 'Component popover';
    shadow.append(pop);
    document.querySelector('main').append(component);
    pop.showPopover();
  });
  await expect.poll(() => control.evaluate(node => {
    const bounds = node.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    return hit === node.getRootNode().host;
  })).toBe(true);
  await control.click();
  await expect(page.getByRole('button', { name: 'Add comment' })).toBeVisible();
});
