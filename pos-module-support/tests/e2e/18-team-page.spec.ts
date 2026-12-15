// Settings → Team redesign (UX review 13 + 14): tabs with counts, a banner
// while access requests wait, the requests table, paging, the "Add or invite"
// side panel, and nothing centre-aligned.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { choose, contextFor, createHostUser, desk, liquid, unique, users } from './helpers';

const profileOf = (email: string) => liquid(`{% liquid
  graphql p = 'modules/support/team/profiles_by_roles', email: '${email}', limit: 1
  assign out = { "id": null }
  assign out.id = p.records.results.first.id
  echo out | json | html_safe
%}`).id;

const createRequest = (profileId: string, note: string) => liquid(`{% liquid
  assign values = { "state": "pending" }
  assign values.profile_id = '${profileId}'
  assign values.note = '${note}'
  function props = 'modules/support/helpers/props', values: values
  graphql r = 'modules/support/records/create_one', table: 'modules/support/access_request', properties: props
  assign out = { "id": null }
  assign out.id = r.record.id
  echo out | json | html_safe
%}`).id;

const closeRequest = (id: string) => liquid(`{% liquid
  assign values = { "state": "declined" }
  function props = 'modules/support/helpers/props', values: values
  graphql r = 'modules/support/records/update', id: '${id}', properties: props
  assign out = { "ok": true }
  echo out | json | html_safe
%}`);

test.describe.serial('team page', () => {
  let host = { email: '', password: '' };
  let requestId = '';

  test.beforeAll(() => {
    host = createHostUser(`${unique('joiner')}@e2e.example`, ['editor']);
    requestId = createRequest(profileOf(host.email), 'E2E team page');
  });
  test.afterAll(() => {
    if (requestId) closeRequest(requestId);
  });

  test('T1. tabs with counts; pending requests get a banner on the other tabs and a marked badge', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team'));
    const tabs = page.getByRole('navigation', { name: 'Team lists' }).getByRole('link');
    await expect(tabs).toHaveText([/^\s*Members\s*\d+/, /^\s*Access requests\s*\d+/, /^\s*Open invitations\s*\d+/, /^\s*Disabled\s*\d+/, /^\s*Without account\s*\d+/]);
    await expect(tabs.first()).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.pos-support-team-count-alert')).toHaveCount(1);
    await expect(tabs.nth(1)).toContainText('waiting for review');
    const banner = page.locator('.pos-support-team-banner');
    await expect(banner).toContainText(/asking to join the team/);
    await banner.getByRole('link', { name: 'Review requests' }).click();
    await expect(page).toHaveURL(/tab=requests/);
    await expect(tabs.nth(1)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.pos-support-team-banner')).toHaveCount(0);
    await context.close();
  });

  test('T2. a request row: Approve waits for a department, the departments hide for an admin; nothing is centre-aligned', async ({ browser }) => {
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk/settings/team?tab=requests'));
    const row = page.locator('tr[data-support-request]', { hasText: host.email });
    await expect(row).toContainText('E2E team page');
    const approve = row.locator('button[value=approve]');
    await expect(approve).toBeDisabled();
    await expect(row.locator('[data-support-needs-department-hint]')).toBeVisible();
    await row.locator('input[name="department_ids[]"]').first().check();
    await expect(approve).toBeEnabled();
    await row.locator('input[name="department_ids[]"]').first().uncheck();
    await choose(page, row.locator('select[name=role]'), 'admin');
    await expect(row.locator('[data-support-departments]')).toBeHidden();
    await expect(row.locator('[data-support-admin-note]')).toBeVisible();
    await expect(approve).toBeEnabled();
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
