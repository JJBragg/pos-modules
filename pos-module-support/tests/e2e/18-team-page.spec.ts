// Settings → Team redesign (UX review 13 + 14): tabs with counts, paging,
// the "Add or invite" side panel, and nothing centre-aligned.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { choose, contextFor, desk, users } from './helpers';

test.describe.serial('team page', () => {
  test('T1. tabs with counts; there is no Access requests tab, banner or alert badge (#12: invitations only)', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team'));
    const tabs = page.getByRole('navigation', { name: 'Team lists' }).getByRole('link');
    await expect(tabs).toHaveText([/^\s*Members\s*\d+/, /^\s*Open invitations\s*\d+/, /^\s*Disabled\s*\d+/, /^\s*Without account\s*\d+/]);
    await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.pos-support-team-count-alert, .pos-support-team-banner')).toHaveCount(0);
    // an old link to the requests tab opens Members
    await page.goto(desk('/support-desk/settings/team?tab=requests'));
    await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
    await context.close();
  });

  test('T2. nothing on the Team page is centre-aligned', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team'));
    const centred = await page.locator('.pos-support-team *').evaluateAll((els) => els.filter((el) => getComputedStyle(el).textAlign === 'center' && (el as HTMLElement).innerText?.trim()).map((el) => el.outerHTML.slice(0, 80)));
    expect(centred).toEqual([]);
    await context.close();
  });

  test('T3. paging footer and search; rows per page is kept in the page links', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team?tab=members&per=10'));
    await expect(page.locator('[data-support-team-range]')).toHaveText(/Showing \d+–\d+ of \d+|Showing 0–0 of 0/);
    await choose(page, '#tm-per', '25');
    await expect(page).toHaveURL(/per=25/);
    const next = page.locator('.pos-support-team-pages a[rel=next]');
    if (await next.count()) await expect(next).toHaveAttribute('href', /per=25&page=2/);
    await page.fill('#tm-q', 'zz-no-such-person-zz');
    await page.press('#tm-q', 'Enter');
    await expect(page.locator('[data-support-team-empty]')).toHaveText('Nothing matches this search or filter.');
    await context.close();
  });

  test('T4. "Add or invite" opens a side panel with focus inside; Escape closes it and focus returns', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team'));
    const opener = page.locator('#tm-add-open');
    await opener.click();
    const panel = page.getByRole('dialog', { name: 'Add a team member' });
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('People who already have an account are added at once');
    expect(await page.evaluate(() => document.getElementById('tm-add-panel')!.contains(document.activeElement))).toBe(true);
    await choose(page, '#tm-new-role', 'admin');
    await expect(panel.locator('[data-support-departments]')).toBeHidden();
    await expect(panel.locator('[data-support-admin-note]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(opener).toBeFocused();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter((v) => v.impact === 'critical').map((v) => v.id)).toEqual([]);
    await context.close();
  });

  test('T6. a manager with no department is refused on the form itself, keeping what was typed (#17)', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team'));
    await page.click('#tm-add-open');
    const email = `t6-manager-${Date.now()}@e2e.example`;
    await page.fill('#tm-email', email);
    await choose(page, '#tm-new-role', 'manager');
    await page.click('form:has(#tm-email) button[type=submit]');
    await expect(page).toHaveURL(/add=1/);
    await expect(page.locator('#tm-add-error')).toContainText('Choose at least one department');
    await expect(page.locator('#tm-email')).toHaveValue(email);
    await expect(page.locator('#tm-new-role')).toHaveValue('manager');
    // once only: a reload shows the empty form, and the toast does not come back
    await page.goto(desk('/support-desk/settings/team?add=1'));
    await expect(page.locator('#tm-add-error')).toHaveCount(0);
    await page.goto(desk('/support-desk/settings/saved-replies'));
    await expect(page.locator('.pos-toast', { hasText: 'Choose at least one department' })).toHaveCount(0);

    // the edit form: a member made manager with every department unticked
    await page.goto(desk('/support-desk/settings/team?role=agent'));
    await page.locator('a[href*="&edit="]').first().click();
    await choose(page, '#tm-role', 'manager');
    // re-query each time: the list of ticked boxes shrinks with every click
    const ticked = page.locator('#tm-edit-section input[name="department_ids[]"]:checked');
    while (await ticked.count()) await ticked.first().uncheck();
    await page.click('#tm-edit-section button[type=submit]');
    await expect(page).toHaveURL(/[?&]edit=[^&#]+/);
    await expect(page.locator('#tm-edit-error')).toContainText('Choose at least one department');
    await expect(page.locator('#tm-role')).toHaveValue('manager');
    await expect(page.locator('#tm-edit-section input[name="department_ids[]"]:checked')).toHaveCount(0);
    await context.close();
  });

  test('T5. open invitations: status pills in words, and the All / Pending / Expired filter', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team?tab=invitations'));
    const filter = page.getByRole('group', { name: 'Invitation status' });
    await expect(filter.getByRole('link')).toHaveText([/^All · \d+$/, /^Pending · \d+$/, /^Expired · \d+$/]);
    await filter.getByRole('link', { name: /^Expired/ }).click();
    await expect(page).toHaveURL(/status=expired/);
    const pills = page.locator('[data-support-team-list="invitations"] .pos-support-badge');
    for (const text of await pills.allInnerTexts()) expect(text).toMatch(/^Expired/);
    await context.close();
  });
});
