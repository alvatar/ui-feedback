import { choose, expect, join, markPoint, test } from './support.mjs';

test('isolates the feedback backdrop from page styles', async ({ page, service }) => {
  await join(page, service);
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`::backdrop {
      background: red !important; pointer-events: auto !important; backdrop-filter: blur(8px) !important;
    }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  const backdrop = await page.locator('div[popover]:popover-open').evaluate(host => {
    const style = getComputedStyle(host, '::backdrop');
    return [style.backgroundColor, style.pointerEvents, style.display];
  });
  expect(backdrop).toEqual(['rgba(0, 0, 0, 0)', 'none', 'none']);
});

test('reclaims delayed page focus during selection and composition', async ({ page, service }) => {
  await page.addInitScript(() => {
    window.keyTargets = [];
    window.addEventListener('keydown', event => {
      if (event.key === 'x') window.keyTargets.push(Boolean(event.target.shadowRoot));
    }, true);
  });
  await join(page, service);
  const action = page.getByRole('button', { name: 'Page action' });
  await action.focus();
  await page.locator('#point-target').evaluate(target => {
    const input = document.createElement('input');
    input.id = 'late-focus';
    target.append(input);
  });
  const stealFocus = () => page.locator('#late-focus').evaluate(input =>
    new Promise(resolve => requestAnimationFrame(() => { input.focus(); resolve(); })));
  await choose(page, 'Add comment');
  await stealFocus();
  await page.keyboard.press('x');
  await page.keyboard.press('Escape');
  await expect(action).toBeFocused();

  await markPoint(page, page.locator('#point-target'));
  const field = page.getByRole('textbox', { name: 'Comment' });
  await expect(field).toBeFocused();
  await stealFocus();
  await page.keyboard.press('x');
  expect(await page.evaluate(() => window.keyTargets)).toEqual([true, true]);
  await expect(field).toHaveValue('x');
  await page.keyboard.press('Escape');
  await expect(action).toBeFocused();
});
