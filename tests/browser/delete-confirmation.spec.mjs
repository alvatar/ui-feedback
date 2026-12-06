import { expect, floating, join, mark, markPoint, post, test, threadId } from './support.mjs';

test('confirms comment and thread deletes inside the thread box', async ({ page, service, hasTouch }) => {
  const press = control => hasTouch ? control.tap() : control.click();
  await page.addInitScript(() => {
    window.confirmCalls = [];
    window.confirm = question => {
      window.confirmCalls.push(question);
      return false;
    };
  });
  await join(page, service);
  await markPoint(page, page.locator('#point-target'));
  await post(page, 'Keep this comment');
  const pin = mark(page, await threadId(service, 'Keep this comment'));
  await press(pin);
  const thread = page.getByRole('dialog', { name: 'Thread' });
  await thread.getByRole('textbox', { name: 'Reply' }).fill('Delete this reply');
  await press(thread.getByRole('button', { name: 'Reply', exact: true }));
  const reply = thread.getByRole('listitem').filter({ hasText: 'Delete this reply' });
  const removeComment = reply.getByRole('button', { name: 'Delete comment' });
  const removeThread = thread.getByRole('button', { name: 'Delete thread' });

  async function openConfirmation(control, question) {
    await press(control);
    expect(await page.evaluate(() => window.confirmCalls)).toEqual([]);
    const confirmation = thread.getByRole('alertdialog', { name: question });
    await expect(confirmation.getByText(question, { exact: true })).toBeVisible();
    return confirmation;
  }

  const commentConfirm = await openConfirmation(removeComment, 'Delete this comment?');
  await press(commentConfirm.getByRole('button', { name: 'Cancel' }));
  await expect(commentConfirm).toBeHidden();
  await expect(reply).toBeVisible();
  await expect(removeComment).toBeFocused();
  await openConfirmation(removeComment, 'Delete this comment?');
  await press(commentConfirm.getByRole('button', { name: 'Delete', exact: true }));
  await expect(commentConfirm).toBeHidden();
  await expect(reply).toHaveCount(0);
  await expect(thread.getByText('Keep this comment')).toBeVisible();

  const threadConfirm = await openConfirmation(removeThread, 'Delete this thread?');
  await press(threadConfirm.getByRole('button', { name: 'Cancel' }));
  await expect(threadConfirm).toBeHidden();
  await expect(pin).toBeVisible();
  await openConfirmation(removeThread, 'Delete this thread?');
  await page.keyboard.press('Escape');
  await expect(threadConfirm).toBeHidden();
  await expect(thread).toBeVisible();

  await openConfirmation(removeThread, 'Delete this thread?');
  const { x, y } = await thread.boundingBox();
  if (hasTouch) await page.touchscreen.tap(x + 4, y + 4);
  else await page.mouse.click(x + 4, y + 4);
  await expect(threadConfirm).toBeHidden();
  await expect(thread).toBeVisible();

  await openConfirmation(removeThread, 'Delete this thread?');
  const button = floating(page);
  const { x: bx, y: by, width, height } = await button.boundingBox();
  const threadBox = await thread.boundingBox();
  const outsideY = Math.min(by + height / 2, threadBox.y - 8);
  if (hasTouch) await page.touchscreen.tap(bx + width / 2, outsideY);
  else await page.mouse.click(bx + width / 2, outsideY);
  await expect(threadConfirm).toBeHidden();
  await expect(thread).toBeVisible();

  await openConfirmation(removeThread, 'Delete this thread?');
  await press(threadConfirm.getByRole('button', { name: 'Delete', exact: true }));
  await expect(thread).toHaveCount(0);
  await expect(pin).toHaveCount(0);
});
