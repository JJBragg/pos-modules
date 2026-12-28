// Settings → Saved replies edits in a side panel (UX review: "Saved replies:
// edit in a side panel"). ?edit=<id> and ?new=1 open the editor over the
// list, wherever the row is; Close/Cancel/Escape go back to the list URL and
// the focus to the link that opened it; unsaved changes are confirmed; Save
// comes back to the list with the row highlighted; search and the department
// filter are kept in every link. Works without JavaScript too.
import { test, expect, Page } from '@playwright/test';
import { contextFor, desk, liquid, unique, users } from './helpers';

const LIST = '/support-desk/settings/saved-replies';

// a reply sorted after the others (titles sort ascending), so its row is at
// the bottom of a long list
function createReply(label: string, body = 'Panel test text.'): { id: string; title: string } {
  const title = unique(`zzz ${label}`);
  const out = liquid(`{% liquid
  assign form = { "title": "${title}", "body": "${body}" }
  function r = 'modules/support/commands/settings_sections/save', section: 'saved_replies', params: form
  assign answer = { "id": r.id }
  echo answer | json | html_safe
%}`);
  return { id: String(out.id), title };
}

const deleteReply = (id: string) => liquid(`{% liquid
  graphql _ = 'modules/support/settings_sections/delete_saved_reply', id: "${id}"
  echo '{}'
%}`);

const panel = (page: Page) => page.getByRole('dialog', { name: /saved reply/i });

test('SR1. Edit opens the panel in view, marks the row and Escape returns to the list and the Edit link', async ({ browser }) => {
  const reply = createReply('panel');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(desk(LIST));
  await page.locator(`#sr-edit-${reply.id}`).click();
  await expect(page).toHaveURL(new RegExp(`[?&]edit=${reply.id}`));

  const dialog = panel(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-modal', 'true');
  await expect(dialog).toBeInViewport();
  await expect(page.locator('#sr-title')).toBeFocused();
  await expect(page.locator('#sr-title')).toHaveValue(reply.title);
  const row = page.locator(`#sr-row-${reply.id}`);
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(row).toContainText('Editing');
  // Delete is apart from Cancel and Save
  const del = dialog.getByRole('button', { name: 'Delete' });
  const cancel = dialog.getByRole('link', { name: 'Cancel' });
  const save = dialog.getByRole('button', { name: 'Save' });
  const [d, c, s] = [await del.boundingBox(), await cancel.boundingBox(), await save.boundingBox()];
  expect(d!.x + d!.width).toBeLessThan(c!.x - 24);
  expect(c!.x).toBeLessThan(s!.x);
  for (const box of [d, c, s]) expect(box!.height).toBeGreaterThanOrEqual(44);

  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('edit')).toBeNull();
  await expect(page.locator(`#sr-edit-${reply.id}`)).toBeFocused();
  await expect(row).not.toHaveAttribute('aria-current', 'true');
  await expect(row).not.toContainText('Editing');
  deleteReply(reply.id);
  await context.close();
});

test('SR2. New saved reply opens the panel; Save returns to the list with the row highlighted', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  const title = unique('zzz E2E new reply');
  await page.goto(desk(LIST));
  await page.locator('#sr-new').click();
  await expect(page).toHaveURL(/[?&]new=1/);
  await expect(panel(page)).toBeVisible();
  await expect(page.locator('#pos-support-drawer-title')).toHaveText('New saved reply');
  await page.fill('#sr-title', title);
  await page.fill('#sr-body', 'Hello {{ requester.first_name }}.');
  await page.click('#sr-form button.pos-button-primary');

  await expect(page).toHaveURL(/[?&]saved=\d+/);
  const id = new URL(page.url()).searchParams.get('saved')!;
  const row = page.locator(`#sr-row-${id}`);
  await expect(row).toContainText(title);
  await expect(row).toContainText('Saved');
  await expect(row).toBeInViewport();
  await expect(page.locator(`#sr-edit-${id}`)).toBeFocused();
  await expect(panel(page)).toHaveCount(0);
  deleteReply(id);
  await context.close();
});

test('SR3. unsaved changes are confirmed before the panel closes', async ({ browser }) => {
  const reply = createReply('unsaved');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`${LIST}?edit=${reply.id}`));
  await page.fill('#sr-body', 'Changed but not saved.');
  page.removeAllListeners('dialog');
  const messages: string[] = [];
  page.once('dialog', (dialog) => { messages.push(dialog.message()); dialog.dismiss(); });
  await panel(page).getByRole('link', { name: 'Cancel' }).click();
  expect(messages[0]).toContain('unsaved changes');
  await expect(panel(page)).toBeVisible();

  page.once('dialog', (dialog) => dialog.accept());
  await panel(page).getByRole('link', { name: 'Close' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator(`#sr-edit-${reply.id}`)).toBeFocused();
  // nothing was saved
  await page.goto(desk(`${LIST}?edit=${reply.id}`));
  await expect(page.locator('#sr-body')).toHaveValue('Panel test text.');
  deleteReply(reply.id);
  await context.close();
});

test('SR4. search and department filter narrow the list and stay in the edit, close and save links', async ({ browser }) => {
  const reply = createReply('search', 'Unique words for the search.');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(LIST));
  await page.fill('#sr-q', reply.title);
  await page.getByRole('button', { name: 'Filter' }).click();
  await expect(page).toHaveURL(/[?&]q=/);
  await expect(page.locator('.pos-support-saved-replies tbody tr')).toHaveCount(1);
  await expect(page.locator('.pos-support-steps p[role="status"]')).toContainText('1 of');

  const edit = page.locator(`#sr-edit-${reply.id}`);
  await expect(edit).toHaveAttribute('href', new RegExp(`edit=${reply.id}&q=`));
  await edit.click();
  await page.fill('#sr-body', 'Edited in the filtered list.');
  await page.click('#sr-form button.pos-button-primary');
  await expect(page).toHaveURL(new RegExp(`saved=${reply.id}&q=`));
  await expect(page.locator('.pos-support-saved-replies tbody tr')).toHaveCount(1);

  // a reply for all departments shows under "All departments" and under every department (#19)
  await page.goto(desk(`${LIST}?q=${encodeURIComponent(reply.title)}&department=shared`));
  await expect(page.locator(`#sr-row-${reply.id}`)).toBeVisible();
  // and the list labels it "All departments", not the first department
  await expect(page.locator(`#sr-row-${reply.id} td`).nth(1)).toHaveText('All departments');
  const departments = await page.locator('#sr-filter-department option').evaluateAll((options) => options.map((o) => (o as HTMLOptionElement).value).filter((v) => v && v !== 'shared'));
  if (departments.length) {
    await page.goto(desk(`${LIST}?q=${encodeURIComponent(reply.title)}&department=${departments[0]}`));
    await expect(page.locator(`#sr-row-${reply.id}`)).toBeVisible();
  }
  // a search that matches nothing: the empty state offers to clear the filters
  await page.goto(desk(`${LIST}?q=zz-no-such-reply-zz`));
  await expect(page.locator('.pos-support-empty')).toContainText('No saved replies match');
  deleteReply(reply.id);
  await context.close();
});

test('SR5. Delete in the panel asks first and removes the reply', async ({ browser }) => {
  const reply = createReply('delete');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`${LIST}?edit=${reply.id}`));
  page.removeAllListeners('dialog');
  page.once('dialog', (dialog) => dialog.dismiss());
  await panel(page).getByRole('button', { name: 'Delete' }).click();
  await expect(panel(page)).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await panel(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator(`#sr-row-${reply.id}`)).toHaveCount(0);
  await expect(panel(page)).toHaveCount(0);
  await context.close();
});

test('SR6. without JavaScript the panel is rendered by the server and Cancel goes back to the list', async ({ browser }) => {
  const reply = createReply('nojs');
  const { context, page } = await contextFor(browser, users.superadmin, { javaScriptEnabled: false });
  await page.goto(desk(`${LIST}?edit=${reply.id}`));
  await expect(page.locator('#sr-title')).toHaveValue(reply.title);
  await expect(page.locator('.pos-support-drawer')).toBeInViewport();
  await page.locator('.pos-support-drawer').getByRole('link', { name: 'Cancel' }).click();
  expect(new URL(page.url()).searchParams.get('edit')).toBeNull();
  await expect(page.locator('.pos-support-drawer')).toHaveCount(0);
  deleteReply(reply.id);
  await context.close();
});
