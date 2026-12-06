import { expect, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('draws a mark on a popover outside its parent overflow clip', async ({ page, service }) => {
  await join(page, service);
  await page.locator('#point-target').evaluate(node => {
    node.insertAdjacentHTML('beforeend', `
      <div><div popover="manual" id="clipped-popover">Escaped popover</div></div>
    `);
    const popover = node.querySelector('#clipped-popover');
    popover.parentElement.style.cssText = 'width: 10px; height: 10px; overflow: hidden; transform: translateX(1px)';
    popover.style.cssText = 'position: fixed; inset: 100px auto auto 50px; margin: 0; width: 200px; height: 180px';
    popover.showPopover();
  });
  const popover = page.locator('#clipped-popover');
  await markPoint(page, popover, 0.75, 0.7);
  await post(page, 'Popover mark');
  const pin = mark(page, await threadId(service, 'Popover mark'));
  await expect(pin).toBeVisible();
  const box = await popover.boundingBox();
  const drawn = await pin.boundingBox();
  expect(drawn.x + drawn.width / 2).toBeCloseTo(box.x + box.width * 0.75, 0);
  expect(drawn.y + drawn.height / 2).toBeCloseTo(box.y + box.height * 0.7, 0);
});
