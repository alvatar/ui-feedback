import { admin } from '../support/service.mjs';
import { choose, expect, join, mark, markPoint, post, test, threadId } from './support.mjs';

async function mountWithState(page, service) {
  await join(page, service);
  await page.goto(service.url + '/example/?feedback=off');
  await page.evaluate(async () => {
    const { mount } = await import('/lib/ui-feedback.mjs');
    mount({ endpoint: '/feedback', state: () => document.body.dataset.view });
  });
}

test('posts the state, heading and bounded snapshot of the final selection', async ({ page, service }) => {
  await mountWithState(page, service);
  const target = page.locator('#point-target');
  await target.evaluate(node => {
    document.body.dataset.view = 'First draft';
    node.parentElement.insertAdjacentHTML('beforeend', `
      <div role="dialog" aria-label="Review editor">
        <h2>Shipping details</h2><div hidden></div>
        <div id="review-target">Deliver</div>
      </div>`);
    node.parentElement.querySelector('[hidden]').textContent = '🦊'.repeat(12_000);
    node.parentElement.querySelector('#review-target').style.height = '60px';
  });
  await markPoint(page, target);
  await page.getByRole('textbox', { name: 'Comment' }).fill('Final selection');
  const review = page.locator('#review-target');
  await review.evaluate(node => {
    node.scrollIntoView({ block: 'center', behavior: 'instant' });
    document.body.dataset.view = '  Draft ' + '🦊'.repeat(210) + '  ';
  });
  const box = await review.boundingBox();
  await page.mouse.click(box.x + 25, box.y + 35);
  await review.evaluate(node => {
    document.body.dataset.view = 'Posted view';
    node.previousElementSibling.previousElementSibling.textContent = 'Changed after selection';
  });
  const composer = page.getByRole('dialog', { name: 'Add comment' });
  await expect(composer.getByRole('textbox', { name: 'Comment' })).toHaveValue('Final selection');
  await composer.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(composer).toHaveCount(0);

  const id = await threadId(service, 'Final selection');
  const { data: thread } = await service.request('/threads/' + id, { token: admin });
  const savedState = 'Draft ' + '🦊'.repeat(194);
  expect(thread.state).toBe(savedState);
  expect(thread.location).toEqual({ role: 'dialog', name: 'Review editor', heading: 'Shipping details' });
  expect(Buffer.byteLength(thread.snapshot)).toBeLessThanOrEqual(8192);
  expect(await page.evaluate(html => {
    const copied = new DOMParser().parseFromString(html, 'text/html');
    const region = copied.querySelector('[role="dialog"]');
    const anchor = region?.querySelector('[data-ui-feedback-anchor]');
    return [region?.getAttribute('aria-label'), region?.querySelector('h2')?.textContent,
      anchor?.id, anchor?.textContent, document.querySelectorAll('[data-ui-feedback-anchor]').length];
  }, thread.snapshot)).toEqual(['Review editor', 'Shipping details', 'review-target', 'Deliver', 0]);

  await mark(page, id).click();
  const panel = page.getByRole('dialog', { name: 'Thread', exact: true });
  await expect(panel.getByText('Page state: ' + savedState)).toBeVisible();
  await expect(panel.getByText('Location: Review editor (dialog) › Shipping details')).toBeVisible();
});

test('reports initial, hidden, gone and reattached marks only while enabled', async ({ page, service }) => {
  await mountWithState(page, service);
  const target = page.locator('#point-target');
  await target.evaluate(node => {
    node.removeAttribute('aria-label');
    node.replaceChildren(Object.assign(document.createElement('span'), { textContent: 'Point target' }));
    document.body.dataset.view = 'Editing';
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('#point-target { visibility: visible }');
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  });
  const reports = [];
  page.on('request', request => {
    if (request.url().endsWith('/presence')) reports.push(...request.postDataJSON().reports);
  });
  await markPoint(page, target, 0.3, 0.6);
  await post(page, 'Watch presence');
  const id = await threadId(service, 'Watch presence');
  const pin = mark(page, id);
  const read = async () => (await service.request('/threads/' + id, { token: admin })).data.presence;
  const reported = async (mark, state) => {
    await expect.poll(read).toEqual({ mark, at: expect.stringMatching(/^\d{4}-.*\.\d{3}Z$/), state });
  };
  await expect(pin).toHaveAccessibleDescription('Visible element');
  await reported('visible', 'Editing');

  await target.evaluate(node => {
    document.body.dataset.view = 'Collapsed';
    document.adoptedStyleSheets.at(-1).cssRules[0].style.visibility = 'hidden';
  });
  await expect(pin).toHaveAccessibleDescription('Hidden element');
  await reported('hidden', 'Collapsed');
  await target.evaluate(node => {
    document.body.dataset.view = 'Removed';
    window.restorePoint = () => document.querySelector('[aria-labelledby="point-title"]').append(node);
    node.remove();
  });
  await expect(pin).toHaveAccessibleDescription('Element not on the page');
  await reported('gone', 'Removed');

  await choose(page, 'Hide comments');
  await expect(pin).toHaveCount(0);
  await page.evaluate(() => {
    document.body.dataset.view = 'Restored';
    document.adoptedStyleSheets.at(-1).cssRules[0].style.visibility = 'visible';
    window.restorePoint();
  });
  expect((await read()).mark).toBe('gone');
  await choose(page, 'Show comments');
  await expect(pin).toHaveAccessibleDescription('Visible element');
  await reported('visible', 'Restored');
  expect(reports.map(({ mark, state }) => [mark, state])).toEqual([
    ['visible', 'Editing'], ['hidden', 'Collapsed'], ['gone', 'Removed'], ['visible', 'Restored'],
  ]);
});
