import { expect, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('stops resolving static anchors and follows active CSS and Web Animations', async ({ page, service }) => {
  await page.addInitScript(() => {
    const query = document.querySelector;
    window.anchorQueries = 0;
    document.querySelector = function (selector) {
      if (selector === '#point-target') window.anchorQueries++;
      return query.call(this, selector);
    };
  });
  await join(page, service);
  const target = page.locator('#point-target');
  await markPoint(page, target, 0.5, 0.5);
  await post(page, 'Moving pin');
  const pin = mark(page, await threadId(service, 'Moving pin'));
  await expect(pin).toBeVisible();
  const queriesOverFrames = () => page.evaluate(async () => {
    const before = window.anchorQueries;
    for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
    return window.anchorQueries - before;
  });
  await expect.poll(queriesOverFrames).toBe(0);
  const start = (await pin.boundingBox()).x;

  await target.evaluate(node => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('@keyframes move-anchor { to { transform: translateX(40px); } }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    node.parentElement.style.animation = 'move-anchor 400ms linear forwards';
  });
  await expect.poll(async () => {
    const x = (await pin.boundingBox()).x;
    return x > start + 3 && x < start + 37;
  }, { intervals: [20] }).toBe(true);
  await expect.poll(async () => (await pin.boundingBox()).x).toBeCloseTo(start + 40, 0);
  await expect.poll(queriesOverFrames).toBe(0);

  await target.evaluate(node => node.animate([
    { transform: 'translateX(0)' }, { transform: 'translateX(30px)' },
  ], { duration: 400, fill: 'forwards' }).finished.then(() => undefined));
  await expect.poll(async () => (await pin.boundingBox()).x).toBeCloseTo(start + 70, 0);
  await expect.poll(queriesOverFrames).toBe(0);
});
