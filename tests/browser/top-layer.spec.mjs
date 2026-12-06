import { expect, floating, join, mark, post, test, threadId } from './support.mjs';

test('top layer follows widget actions and leaves later page popovers on top', async ({ page, service }) => {
  await join(page, service);
  const control = floating(page);
  const topAtControl = () => control.evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    const hit = document.elementFromPoint(x + width / 2, y + height / 2);
    if (hit === node.getRootNode().host) return 'widget';
    return hit?.id;
  });
  async function showPagePopover(inShadow = false) {
    await page.evaluate(inShadow => {
      document.getElementById('page-popover')?.remove();
      const popover = document.createElement('div');
      popover.popover = 'manual';
      popover.style.cssText = 'position:fixed;inset:auto 0 0 auto;width:80px;height:80px;margin:0';
      popover.textContent = 'Page popover';
      const container = inShadow ? document.createElement('section') : popover;
      if (inShadow) container.attachShadow({ mode: 'open' }).append(popover);
      container.id = 'page-popover';
      document.body.append(container);
      popover.showPopover();
      return new Promise(resolve => requestAnimationFrame(() => resolve()));
    }, inShadow);
    expect(await topAtControl()).toBe('page-popover');
  }

  await showPagePopover();
  await control.press('Enter');
  const add = page.getByRole('button', { name: 'Add comment', exact: true });
  await expect(add).toBeVisible();
  await expect.poll(topAtControl).toBe('widget');

  await showPagePopover(true);
  await page.getByRole('button', { name: 'Threads', exact: true }).click();
  const threads = page.getByRole('dialog', { name: 'Threads' });
  await expect(threads).toBeVisible();
  await expect.poll(topAtControl).toBe('widget');
  await threads.getByRole('button', { name: 'Close panel' }).click();

  await control.click();
  await showPagePopover();
  await add.click();
  await expect(page.getByText('Click a point or drag an area. Esc to cancel.')).toBeVisible();
  await expect.poll(topAtControl).toBe('widget');

  await showPagePopover();
  const target = page.locator('#point-target');
  await target.scrollIntoViewIfNeeded();
  const point = await target.boundingBox();
  await page.mouse.click(point.x + point.width / 2, point.y + point.height / 2);
  await expect(page.getByRole('dialog', { name: 'Add comment' })).toBeVisible();
  await expect.poll(topAtControl).toBe('widget');
  await post(page, 'Top layer note');

  await showPagePopover();
  await mark(page, await threadId(service, 'Top layer note')).click();
  await expect(page.getByRole('dialog', { name: 'Thread' })).toBeVisible();
  await expect.poll(topAtControl).toBe('widget');
});
