import { admin } from '../support/service.mjs';
import { expect, join, mark, markPoint, post, test, touchDrag } from './support.mjs';

async function component(page) {
  await page.locator('#point-target').evaluate(node => {
    const host = document.createElement('div');
    host.id = 'shadow-outer';
    const outer = host.attachShadow({ mode: 'open' });
    const nested = document.createElement('div');
    nested.id = 'shadow-inner';
    const root = nested.attachShadow({ mode: 'open' });
    root.innerHTML = '<div id="shadow-scroll"><div id="area"><div class="left">Left</div><div class="right">Right</div></div></div>';
    const styles = new CSSStyleSheet();
    styles.replaceSync(`
      #shadow-scroll { width: 220px; height: 110px; overflow: auto; }
      #area { width: 200px; height: 380px; display: flex; padding-top: 20px; }
      .left, .right { width: 100px; height: 72px; background: lightblue; }
    `);
    root.adoptedStyleSheets = [styles];
    outer.append(nested);
    node.append(host);
  });
}

test('follows a point within nested open roots and clips it inside a shadow scrollport', async ({ page, service }, info) => {
  await join(page, service);
  await component(page);
  const leaf = page.getByText('Left', { exact: true });
  await leaf.evaluate(node => { node.id = 'shadow-leaf'; });
  await markPoint(page, leaf, 0.5, 0.5);
  await post(page, 'Shadow point');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  expect(thread.anchor).toMatchObject({
    selector: '#shadow-leaf', shadowHosts: ['#shadow-outer', '#shadow-inner'],
    context: { name: 'Left', id: 'shadow-leaf' },
  });
  const pin = mark(page, thread.id);
  await expect(pin).toBeVisible();
  await leaf.evaluate(node => { node.style.transform = 'translateX(15px)'; });
  await expect.poll(async () => {
    const [target, marker] = await Promise.all([leaf.boundingBox(), pin.boundingBox()]);
    return Math.abs(target.x + target.width / 2 - marker.x - marker.width / 2);
  }).toBeLessThan(1);

  const scrollport = page.locator('#shadow-scroll');
  const box = await scrollport.boundingBox();
  const x = box.x + box.width - 15;
  const y = box.y + box.height - 10;
  if (info.project.name === 'desktop') {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 170);
  } else {
    await touchDrag(page, x, y, 0, -95);
  }
  await expect.poll(() => scrollport.evaluate(node => node.scrollTop)).toBeGreaterThan(80);
  await expect(pin).toBeHidden();
});

test('anchors a rectangle spanning two shadow children to their common element', async ({ page, service }) => {
  await join(page, service);
  await component(page);
  const target = page.locator('#shadow-scroll');
  const box = await target.boundingBox();
  await page.getByRole('button', { name: 'Feedback (0 open threads)' }).click();
  await page.getByRole('button', { name: 'Add comment' }).click();
  await page.mouse.move(box.x + 30, box.y + 35);
  await page.mouse.down();
  await page.mouse.move(box.x + 170, box.y + 75);
  await page.mouse.up();
  await post(page, 'Shadow rectangle');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  expect(thread.anchor).toMatchObject({
    selector: '#area', shadowHosts: ['#shadow-outer', '#shadow-inner'],
    rect: { x: 0.15, w: 0.7 },
  });
});

for (const path of ['leaf', 'shadow host']) {
  test(`restricts an anonymous ${path} path to its shadow root children`, async ({ page, service }) => {
    await join(page, service);
    await page.locator('#point-target').evaluate((node, path) => {
      const host = document.createElement('div');
      host.id = 'anonymous-paths';
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = '<div><div></div><div></div></div><div></div>';
      const decoy = root.firstElementChild.lastElementChild;
      const target = root.lastElementChild;
      for (const wrapper of [decoy, target]) {
        const container = path === 'shadow host' ? wrapper.attachShadow({ mode: 'open' }) : wrapper;
        const button = document.createElement('button');
        button.textContent = 'Same action';
        button.style.height = '50px';
        container.append(button);
      }
      node.append(host);
    }, path);
    const target = page.getByRole('button', { name: 'Same action' }).last();
    await markPoint(page, target, 0.5, 0.5);
    await post(page, 'Second action');
    const { data: [thread] } = await service.request('/threads', { token: admin });
    const matches = await page.locator('#anonymous-paths').evaluate((host, { selector, shadowHosts }) =>
      host.shadowRoot.querySelectorAll(shadowHosts[1] ?? selector).length, thread.anchor);
    expect.soft(matches).toBe(1);

    const pin = mark(page, thread.id);
    await expect(pin).toBeVisible();
    const [button, marker] = await Promise.all([target.boundingBox(), pin.boundingBox()]);
    expect(Math.abs(button.y + button.height / 2 - marker.y - marker.height / 2)).toBeLessThan(1);
  });
}
