import { admin } from '../support/service.mjs';
import { expect, join, mark, markPoint, post, test } from './support.mjs';

test('keeps the identity of a hidden anchor whose text contains repeated whitespace', async ({ page, service }) => {
  await join(page, service);
  const target = page.locator('#point-target');
  await target.evaluate(node => {
    node.textContent = 'Text with   repeated spaces';
    node.removeAttribute('aria-label');
    node.style.display = 'block';
    const wrapper = document.createElement('div');
    node.replaceWith(wrapper);
    wrapper.append(node);
  });
  await markPoint(page, target);
  await post(page, 'Whitespace');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  expect(thread.anchor.context.name).toBe('Text with repeated spaces');
  const pin = mark(page, thread.id);
  await expect(pin).toBeVisible();
  await expect(pin).toHaveCSS('border-top-style', 'solid');
  await target.evaluate(node => { node.parentElement.style.display = 'none'; });
  await expect(pin).toHaveAccessibleDescription('Hidden element');
  await target.evaluate(node => { node.parentElement.style.display = ''; });
  await expect(pin).toBeVisible();
  await expect(pin).toHaveCSS('border-top-style', 'solid');
});

test('distinguishes textbox replacements by their placeholder names', async ({ page, service }) => {
  await join(page, service);
  await page.locator('#point-target').evaluate(node => {
    node.insertAdjacentHTML('beforeend', '<input id="contact" placeholder="Email">');
  });
  const input = page.locator('#contact');
  await markPoint(page, input, 0.5, 0.5);
  await post(page, 'Email field');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  expect(thread.anchor.context).toMatchObject({ name: 'Email', role: 'textbox' });
  const pin = mark(page, thread.id);
  await input.evaluate(node => {
    const replacement = node.cloneNode();
    replacement.placeholder = 'Phone';
    node.replaceWith(replacement);
  });
  await expect(pin).toHaveCSS('border-top-style', 'dashed');
  await input.evaluate(node => { node.placeholder = 'Email'; });
  await expect(pin).toHaveCSS('border-top-style', 'solid');
});

test('includes image alternatives in control and label names', async ({ page, service }) => {
  await join(page, service);
  await page.locator('#point-target').evaluate(node => {
    node.insertAdjacentHTML('beforeend', `
      <button id="image-action"><img alt="Archive"> items</button>
      <span id="image-label"><img alt="Contact"> address</span>
      <input id="labelled-input" aria-labelledby="image-label" aria-label="Other" placeholder="Email">
    `);
    node.querySelector('#image-action').style.padding = '20px';
  });
  await markPoint(page, page.locator('#image-action'), 0.5, 0.2);
  await post(page, 'Button name');
  await markPoint(page, page.locator('#labelled-input'), 0.5, 0.5);
  await post(page, 'Input name');
  const { data: threads } = await service.request('/threads', { token: admin });
  expect(threads.map(thread => thread.anchor.context.name)).toEqual(['Archive items', 'Contact address']);
});

test('keeps a mark attached when the name limit lands on a space', async ({ page, service }) => {
  await join(page, service);
  const target = page.locator('#point-target');
  const name = 'x'.repeat(199);
  await target.evaluate((node, name) => node.setAttribute('aria-label', name + ' continued'), name);
  await markPoint(page, target);
  await post(page, 'Truncated name');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  const pin = mark(page, thread.id);
  await expect(pin).toHaveCSS('border-top-style', 'solid');
  expect(thread.anchor.context.name).toBe(name);
});

test('keeps a mark attached when CSS-hidden button text changes', async ({ page, service }) => {
  await join(page, service);
  await page.locator('#point-target').evaluate(node => {
    node.insertAdjacentHTML('beforeend', '<button id="save"><span>Draft</span>Save<span> later</span></button>');
    const [draft, later] = node.querySelectorAll('#save span');
    draft.style.display = 'none';
    later.style.visibility = 'hidden';
  });
  const target = page.locator('#save');
  await expect(target).toHaveAccessibleName('Save');
  await markPoint(page, target, 0.2, 0.5);
  await post(page, 'Save action');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  expect.soft(thread.anchor.context.name).toBe('Save');
  await target.locator('span').first().evaluate(node => { node.textContent = 'Published'; });
  await expect(target).toHaveAccessibleName('Save');
  await expect(mark(page, thread.id)).toHaveCSS('border-top-style', 'solid', { timeout: 1000 });
});

test('uses hidden descendants of a directly referenced hidden label', async ({ page, service }) => {
  await join(page, service);
  await page.locator('#point-target').evaluate(node => {
    node.insertAdjacentHTML('beforeend', `
      <span id="save-label" hidden><span hidden>Save draft</span></span>
      <button id="save" aria-labelledby="save-label">Save</button>
    `);
  });
  const target = page.locator('#save');
  await expect(target).toHaveAccessibleName('Save draft');
  await markPoint(page, target, 0.5, 0.5);
  await post(page, 'Labelled save action');
  const { data: [thread] } = await service.request('/threads', { token: admin });
  expect(thread.anchor.context.name).toBe('Save draft');
});
