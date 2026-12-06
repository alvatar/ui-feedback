import { expect, join, mark, markPoint, post, test, threadId } from './support.mjs';

async function countAnchorQueries(page) {
  await page.addInitScript(() => {
    const query = document.querySelector;
    window.anchorQueries = 0;
    document.querySelector = function (selector) {
      if (selector === '#point-target') window.anchorQueries++;
      return query.call(this, selector);
    };
  });
}

const queriesOverFrames = page => page.evaluate(async () => {
  const before = window.anchorQueries;
  for (let frame = 0; frame < 8; frame++) await new Promise(requestAnimationFrame);
  return window.anchorQueries - before;
});

test('stops resolving static anchors and follows active CSS and Web Animations', async ({ page, service }) => {
  await countAnchorQueries(page);
  await join(page, service);
  const target = page.locator('#point-target');
  await markPoint(page, target, 0.5, 0.5);
  await post(page, 'Moving pin');
  const pin = mark(page, await threadId(service, 'Moving pin'));
  await expect(pin).toBeVisible();
  await expect.poll(() => queriesOverFrames(page)).toBe(0);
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
  await expect.poll(() => queriesOverFrames(page)).toBe(0);

  await target.evaluate(node => node.animate([
    { transform: 'translateX(0)' }, { transform: 'translateX(30px)' },
  ], { duration: 400, fill: 'forwards' }).finished.then(() => undefined));
  await expect.poll(async () => (await pin.boundingBox()).x).toBeCloseTo(start + 70, 0);
  await expect.poll(() => queriesOverFrames(page)).toBe(0);
});

for (const change of ['html class toggle', 'adopted stylesheet', 'finished animation cancellation']) {
  test(`follows an anchor within one polling interval after ${change}`, async ({ page, service }) => {
    await countAnchorQueries(page);
    await join(page, service);
    const target = page.locator('#point-target');
    await target.evaluate(node => {
      node.style.cssText = 'position: fixed; left: 20px; top: 60px; width: 120px; height: 60px';
      const sheet = new CSSStyleSheet();
      sheet.replaceSync('html.move #point-target { transform: translateX(120px) }');
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });
    await markPoint(page, target, 0.5, 0.5);
    await post(page, 'Fixed pin');
    const pin = mark(page, await threadId(service, 'Fixed pin'));
    await expect(pin).toBeVisible();
    const start = (await pin.boundingBox()).x;
    if (change === 'finished animation cancellation') {
      await target.evaluate(node => node.animate([
        { transform: 'none' }, { transform: 'translateX(120px)' },
      ], { duration: 80, fill: 'forwards' }).finished.then(() => undefined));
      await expect.poll(async () => (await pin.boundingBox()).x).toBeCloseTo(start + 120, 0);
    }
    await expect.poll(() => queriesOverFrames(page)).toBe(0);

    const followed = await pin.evaluate(async (pin, change) => {
      const target = document.getElementById('point-target');
      const left = target.getBoundingClientRect().left;
      if (change === 'html class toggle') document.documentElement.classList.toggle('move');
      if (change === 'adopted stylesheet') {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('#point-target { transform: translateX(120px) }');
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
      }
      if (change === 'finished animation cancellation') target.getAnimations()[0].cancel();

      const box = target.getBoundingClientRect();
      if (Math.abs(box.left - left) !== 120) throw new Error('The anchor did not move 120 px');
      const deadline = performance.now() + 250;
      const aligned = () => {
        const marker = pin.getBoundingClientRect();
        return Math.abs(marker.left + marker.width / 2 - (box.left + box.width / 2)) < 1;
      };
      while (performance.now() < deadline) {
        if (aligned()) return true;
        await new Promise(requestAnimationFrame);
      }
      // Let the last timer tick's scheduled layout finish.
      await new Promise(requestAnimationFrame);
      return aligned();
    }, change);
    expect(followed).toBe(true);
  });
}

test('leaves idle selectors alone during an unrelated infinite background animation', async ({ page, service }) => {
  await countAnchorQueries(page);
  await join(page, service);
  await markPoint(page, page.locator('#point-target'), 0.5, 0.5);
  await post(page, 'Idle pin');
  await expect(mark(page, await threadId(service, 'Idle pin'))).toBeVisible();
  await page.locator('main > header').evaluate(header => {
    header.style.backgroundImage = 'linear-gradient(90deg, red, blue)';
    return header.animate([{ backgroundPosition: '0px' }, { backgroundPosition: '120px' }],
      { duration: 1000, iterations: Infinity }).ready.then(() => undefined);
  });
  await expect.poll(() => queriesOverFrames(page), { timeout: 1000 }).toBe(0);
});
