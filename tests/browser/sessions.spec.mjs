import { admin } from '../support/service.mjs';
import { expect, floating, join, test } from './support.mjs';

test('a refused session in one tab preserves the new session from another tab', async ({ context, page, service }) => {
  await join(page, service, 'pat');
  const { data: [person] } = await service.request('/admin/people', { token: admin });
  const revoked = await service.request(`/admin/devices/${person.devices[0].id}`, { method: 'DELETE', token: admin });
  expect(revoked.status).toBe(200);
  const second = await context.newPage();
  const joined = second.waitForResponse(response => response.url().endsWith('/feedback/join') && response.ok());
  await join(second, service, 'pat');
  const { session } = await (await joined).json();
  await expect.poll(() => second.evaluate(() => JSON.parse(localStorage.getItem('ui-feedback:session'))?.session))
    .toBe(session);
  await floating(page).click();
  await expect(page.getByRole('button', { name: 'Not invited' })).toBeVisible();
  await second.reload();
  await expect(floating(second)).toBeVisible();
});
