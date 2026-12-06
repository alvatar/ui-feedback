import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('mount leaves built-in methods intact', async ({ page, service }) => {
  await page.addInitScript(() => {
    const builtIns = [Element, Animation, CSSStyleSheet, Document, ShadowRoot, History];
    const methods = builtIns.flatMap(({ name, prototype }) =>
      Object.entries(Object.getOwnPropertyDescriptors(prototype))
        .filter(([, descriptor]) => typeof descriptor.value === 'function')
        .map(([method, { value }]) => [`${name}.prototype.${method}`, prototype, method, value]));
    for (const method of ['pushState', 'replaceState']) {
      methods.push([`history.${method}`, history, method, history[method]]);
    }
    window.changedMethods = () => methods.filter(([, object, method, value]) => object[method] !== value)
      .map(([name]) => name);
  });
  await join(page, service);
  expect(await page.evaluate(() => window.changedMethods())).toEqual([]);
});

test('uses a cross-origin service and restores the page on unmount', async ({ page, service }) => {
  const script = `
    import { mount } from '/lib/ui-feedback.mjs';
    const pushState = history.pushState;
    const replaceState = history.replaceState;
    const ownership = ['pushState', 'replaceState'].map(method => Object.hasOwn(history, method));
    const feedback = mount({ endpoint: ${JSON.stringify(service.url + '/feedback')} });
    const control = document.createElement('button');
    control.textContent = 'Unmount feedback';
    control.addEventListener('click', () => {
      feedback.unmount();
      if (pushState === history.pushState && replaceState === history.replaceState &&
          ['pushState', 'replaceState'].every((method, index) => Object.hasOwn(history, method) === ownership[index])) {
        control.textContent = 'Feedback unmounted';
      }
    });
    document.querySelector('header').append(control);
  `;
  let connect = false;
  const site = createServer(async (request, response) => {
    if (request.url === '/example/example.mjs') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' }).end(script);
      return;
    }
    const original = await fetch(service.url + request.url);
    const headers = Object.fromEntries(original.headers);
    if (connect && request.url === '/example/') {
      headers['content-security-policy'] = `default-src 'self'; connect-src 'self' ${service.url}`;
    }
    response.writeHead(original.status, headers)
      .end(Buffer.from(await original.arrayBuffer()));
  });
  site.listen(0, '127.0.0.1');
  await once(site, 'listening');
  const origin = `http://127.0.0.1:${site.address().port}`;
  service.settings.origins.push(origin);
  service.settings.joinUrl = origin + '/example/';

  try {
    const invite = await service.invite('pat');
    const blocked = page.waitForEvent('console', message =>
      message.type() === 'error' && /Content Security Policy/i.test(message.text()) &&
      message.text().includes(service.url + '/feedback/join'));
    await page.goto(invite.data.link);
    await blocked;
    await expect(page.getByRole('button', { name: 'Not invited' })).toBeVisible();
    connect = true;
    await page.goto('about:blank');
    await join(page, service);
    await markPoint(page, page.locator('#point-target'));
    await post(page, 'Feedback sent to the other origin');
    const pin = mark(page, await threadId(service, 'Feedback sent to the other origin'));
    await expect(pin).toBeVisible();

    await page.getByRole('button', { name: 'Unmount feedback' }).click();
    await expect(floating(page)).toHaveCount(0);
    await expect(pin).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Feedback unmounted' })).toBeVisible();
  } finally {
    await new Promise(resolve => site.close(resolve));
  }
});
