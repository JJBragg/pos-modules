// Settings → SLA and hours: a list of policies with where each is used; New
// policy, Duplicate and Edit open in the side panel over the list (the policy
// editor in a wide one) with plain-language hints and an unsaved-changes note.
import { test, expect } from '@playwright/test';
import { choose, contextFor, desk, unique, users } from './helpers';

const panel = (page: import('@playwright/test').Page) => page.locator('[data-support-drawer] [role="dialog"]');

test('S1. the list shows each policy, the default and where it is used; Edit opens the editor over the list', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/sla'));
  const first = page.locator('.pos-support-sla-list tbody tr').first();
  await expect(first.locator('.pos-tag')).toHaveText(/Default/);
  await expect(first).toContainText('Fallback for any department without its own policy');
  await expect(page.locator('#settings-new')).toHaveText(/New policy/);
  await expect(page.locator('main a[href="/support-desk/settings/departments"]').last()).toBeVisible();
  await first.locator('.pos-support-cell-actions a', { hasText: 'Edit' }).click();
  await expect(page).toHaveURL(/\/support-desk\/settings\/sla\?edit=\d+$/);
  await expect(page.getByRole('dialog', { name: 'Edit SLA policy' })).toBeVisible();
  const id = page.url().match(/edit=(\d+)/)![1];
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  // old /settings/sla/<id> links open the editor in the panel
  await page.goto(desk(`/support-desk/settings/sla/${id}`));
  await expect(page).toHaveURL(new RegExp(`/support-desk/settings/sla\\?edit=${id}$`));
  await context.close();
});

test('S2. the default policy cannot be deleted, and says why', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/sla'));
  await page.locator('.pos-support-sla-list tbody tr').first().locator('.pos-support-cell-actions a', { hasText: 'Edit' }).click();
  const del = panel(page).locator('.pos-support-drawer-foot button', { hasText: 'Delete' });
  await expect(del).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('#sla-delete-why')).toContainText("can't be deleted");
  await expect(panel(page).locator('.pos-support-drawer-body > p').first()).toContainText('any department without its own policy');
  await context.close();
});

test('S3. New policy: the panel, copy a policy, edit with hints, save, delete', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/sla'));
  const opener = page.locator('#settings-new');
  await opener.click();
  await expect(page.getByRole('dialog', { name: 'New SLA policy' })).toBeVisible();
  await expect(page.locator('#sla-new-name')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(opener).toBeFocused();

  const name = unique('E2E policy');
  await opener.click();
  await page.fill('#sla-new-name', name);
  await panel(page).locator('button[type=submit]').click();
  await expect(page).toHaveURL(/\/support-desk\/settings\/sla\?edit=\d+$/);
  const id = page.url().match(/edit=(\d+)/)![1];
  await expect(panel(page).locator('.pos-support-drawer-titles')).toContainText(name);
  await expect(panel(page)).toContainText('Not used by any department yet');
  await expect(page.locator(`#settings-row-${id}`)).toHaveAttribute('aria-current', 'true');

  // hints follow the field; the working day comes from the policy's hours
  const day = Number(await page.locator('[data-support-sla-day]').first().textContent());
  await choose(page, '#p2_hours', 'business');
  // a target is a number and a unit (board 28 #6); a day is a working day here
  await choose(page, '#p2_first_unit', 'd');
  await page.fill('#p2_first', '3');
  await expect(page.locator('#p2_first-hint')).toHaveText(day > 0 ? '= 3 working days' : '= 3 days');
  await choose(page, '#p2_first_unit', 'min');
  await page.fill('#p2_first', String(day > 0 ? day * 3 : 4320));
  await expect(page.locator('#p2_first-hint')).toHaveText(day > 0 ? '= 3 working days' : '= 3 days');
  await page.fill('#p2_first', '');
  await expect(page.locator('#p2_first-hint')).toHaveText('No target');
  await page.fill('#p2_first', '90');
  await expect(page.locator('#p2_first-hint')).toHaveText('= 1 hour 30 min');
  await expect(page.locator('[data-support-sla-dirty]')).toContainText('Unsaved changes');

  // Save goes back to the list with the policy marked; the value is kept
  await page.click('button:has-text("Save policy")');
  await expect(page).toHaveURL(new RegExp(`saved=${id}#settings-row-${id}$`));
  await expect(page.locator(`#settings-row-${id}`)).toHaveClass(/pos-support-row-saved/);
  await page.goto(desk(`/support-desk/settings/sla?edit=${id}`));
  await expect(page.locator('#p2_first')).toHaveValue('90');
  await expect(page.locator('#p2_first_unit')).toHaveValue('min');
  await expect(page.locator('[data-support-sla-dirty] > span')).toBeHidden();

  // 2 hours is stored as 120 minutes and shown again as 2 hours
  await choose(page, '#p2_first_unit', 'h');
  await page.fill('#p2_first', '2');
  await expect(page.locator('#p2_first-hint')).toHaveText('= 2 hours');
  await page.click('button:has-text("Save policy")');
  await expect(page).toHaveURL(new RegExp(`saved=${id}#settings-row-${id}$`));
  await page.goto(desk(`/support-desk/settings/sla?edit=${id}`));
  await expect(page.locator('#p2_first')).toHaveValue('2');
  await expect(page.locator('#p2_first_unit')).toHaveValue('h');

  // unused: Delete works (the confirm is accepted by contextFor)
  await panel(page).locator('.pos-support-drawer-foot button', { hasText: 'Delete' }).click();
  await expect(page).toHaveURL(/\/support-desk\/settings\/sla$/);
  await expect(page.locator('.pos-support-sla-list')).not.toContainText(name);
  await context.close();
});

test('S4. Duplicate opens the new-policy panel with the policy chosen and a name to change', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/sla'));
  const first = page.locator('.pos-support-sla-list tbody tr').first();
  const source = (await first.locator('th').innerText()).split('\n')[0].replace(/\s*Default\s*$/, '').trim();
  await first.locator('.pos-support-cell-actions a', { hasText: 'Duplicate' }).click();
  await expect(page.locator('#sla-new')).toBeVisible();
  await expect(page.locator('#sla-new-name')).toHaveValue(`Copy of ${source}`);
  expect(await page.locator('#sla-new-copy').evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text)).toBe(source);
  // Start blank turns the copy picker off
  await page.check('#sla-new input[value="blank"]');
  await expect(page.locator('#sla-new-copy')).toBeDisabled();
  await context.close();
});

test('S5. without JavaScript the new-policy panel opens over the list', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin, { javaScriptEnabled: false });
  await page.goto(desk('/support-desk/settings/sla?new=1'));
  await expect(page.locator('#sla-new')).toBeVisible();
  await expect(page.locator('#sla-new-name')).toBeVisible();
  await context.close();
});

test('S6. the page explains P0–P3 and which policy a ticket gets; target rows name the priority (board 28 #6)', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/sla'));
  const legend = page.locator('section[aria-labelledby="sla-priorities-title"]');
  await expect(legend.locator('h2')).toHaveText('Priorities');
  await expect(legend.locator('dt')).toHaveText([/P0\s+Urgent/, /P1\s+High/, /P2\s+Normal/, /P3\s+Low/]);
  await expect(legend.locator('dd').nth(2)).toContainText('The default for new tickets');
  await expect(page.locator('body')).toContainText("its organization's policy if the organization has one, otherwise its department's policy, otherwise the default");
  await page.locator('a[id^="settings-edit-"]').first().click();
  await expect(page.locator('.pos-support-sla-matrix tbody th[scope=row]')).toHaveText(['P0 · Urgent', 'P1 · High', 'P2 · Normal', 'P3 · Low']);
  await context.close();
});
