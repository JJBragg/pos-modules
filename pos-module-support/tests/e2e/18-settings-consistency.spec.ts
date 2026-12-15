// UX review 2 (Dec 2026): every Settings table has the same row actions (small
// buttons at the end of the row) and adds or edits a row in the same side
// panel, with the row being edited highlighted.
import { test, expect, Page } from '@playwright/test';
import { contextFor, desk, unique, users } from './helpers';

const TABLES = [
  '/support-desk/settings/departments',
  '/support-desk/settings/statuses',
  '/support-desk/settings/categories',
  '/support-desk/settings/saved-replies',
  '/support-desk/settings/sla',
  '/support-desk/settings/blocklist',
  '/support-desk/settings/team?tab=members',
  '/support-desk/settings/team?tab=invitations',
];

const drawer = (page: Page) => page.locator('[data-support-drawer] [role="dialog"]');

test('C1. every Settings table ends each row with small action buttons, and nothing else in the row is an Edit link', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  for (const url of TABLES) {
    await page.goto(desk(url));
    const rows = page.locator('.pos-support-table tbody tr');
    if (!(await rows.count())) continue;
    const report = await page.evaluate(() => {
      const out: string[] = [];
      document.querySelectorAll('.pos-support-table tbody tr').forEach((row) => {
        const actions = row.querySelector('td.pos-support-cell-actions');
        if (!actions) { out.push('row without an actions cell'); return; }
        if (actions !== row.lastElementChild) out.push('actions cell is not the last cell');
        actions.querySelectorAll('a, button').forEach((control) => {
          if (!control.classList.contains('pos-button') || !control.classList.contains('pos-button-small')) out.push(`not a small button: ${control.textContent!.trim()}`);
        });
        row.querySelectorAll('td:not(.pos-support-cell-actions) a, th a').forEach((link) => {
          if (/^Edit\b/.test(link.textContent!.trim()) || /[?&]edit=/.test(link.getAttribute('href') || '')) out.push(`edit link outside the actions: ${link.textContent!.trim()}`);
        });
      });
      return Array.from(new Set(out));
    });
    expect(report, url).toEqual([]);
  }
  await context.close();
});

test('C2. Departments, Statuses, Categories and Blocklist have no form open on the page; Add opens the side panel', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  const pages: [string, string][] = [
    ['/support-desk/settings/departments', 'Add department'],
    ['/support-desk/settings/statuses', 'Add status'],
    ['/support-desk/settings/categories', 'Add category'],
    ['/support-desk/settings/blocklist', 'Block a sender'],
  ];
  for (const [url, label] of pages) {
    await page.goto(desk(url));
    await expect(drawer(page), url).toHaveCount(0);
    // no add/edit form on the list itself
    await expect(page.locator('#bl-pattern, #st-label, #dep-name, #tc-label'), url).toHaveCount(0);
    await page.locator('#settings-new').click();
    await expect(drawer(page), url).toBeVisible();
    await expect(page.locator('#pos-support-drawer-title'), url).toHaveText(label);
    // the first field has the focus
    expect(await page.evaluate(() => document.querySelector('[data-support-drawer]')!.contains(document.activeElement) && document.activeElement!.matches('input, select, textarea, [role="combobox"]')), url).toBe(true);
    await page.keyboard.press('Escape');
    await expect(drawer(page), url).toHaveCount(0);
    await expect(page.locator('#settings-new'), url).toBeFocused();
  }
  await context.close();
});

test('C3. editing a category: the row is highlighted while the panel is open; Escape clears it and focus returns to its Edit button', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/categories'));
  const edit = page.locator('.pos-support-cell-actions a[id^="settings-edit-"]').first();
  const id = (await edit.getAttribute('id'))!.replace('settings-edit-', '');
  const row = page.locator(`#settings-row-${id}`);
  await edit.click();
  await expect(drawer(page)).toBeVisible();
  await expect(page.locator('#pos-support-drawer-title')).toHaveText('Edit category');
  await expect(row).toHaveAttribute('aria-current', 'true');
  await expect(row).toHaveClass(/pos-support-row-editing/);
  await expect(row.locator('.pos-support-badge-editing')).toHaveText('Editing');
  // tinted, with an accent bar on the first cell
  const look = await row.evaluate((tr) => ({ bg: getComputedStyle(tr.firstElementChild!).backgroundColor, bar: getComputedStyle(tr.firstElementChild!).boxShadow }));
  expect(look.bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(look.bar).toContain('inset');
  await expect(page.locator('#tc-label')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toHaveCount(0);
  await expect(row).not.toHaveAttribute('aria-current', 'true');
  await expect(row.locator('.pos-support-badge-editing')).toHaveCount(0);
  await expect(page.locator(`#settings-edit-${id}`)).toBeFocused();
  expect(page.url()).not.toContain('edit=');
  await context.close();
});

test('C4. saving from the panel marks the saved row and focuses it; a refused save opens the panel again', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  const label = unique('E2E cat').slice(0, 38);
  await page.goto(desk('/support-desk/settings/categories?new=1'));
  await page.fill('#tc-label', label);
  await drawer(page).locator('button[type=submit]').click();
  await expect(page).toHaveURL(/[?&]saved=\d+#settings-row-\d+$/);
  const id = page.url().match(/saved=(\d+)/)![1];
  const row = page.locator(`#settings-row-${id}`);
  await expect(row).toHaveClass(/pos-support-row-saved/);
  await expect(row).toContainText(label);
  await expect(row.locator('.pos-support-badge-saved')).toContainText('Saved');
  await expect(page.locator(`#settings-edit-${id}`)).toBeFocused();
  // the same name again is refused: the panel comes back for a new category
  await page.goto(desk('/support-desk/settings/categories?new=1'));
  await page.fill('#tc-label', label);
  await drawer(page).locator('button[type=submit]').click();
  await expect(page).toHaveURL(/[?&]new=1/);
  await expect(drawer(page)).toBeVisible();
  // archive the test category again
  await page.goto(desk(`/support-desk/settings/categories?edit=${id}`));
  await drawer(page).locator('input[name="active"]').uncheck();
  await drawer(page).locator('button[type=submit]').click();
  await expect(page).toHaveURL(new RegExp(`saved=${id}`));
  await context.close();
});

test('C5. Team: Edit opens the side panel and keeps the search; saving comes back to the same list with the member marked', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  const q = encodeURIComponent(users.agent.email);
  await page.goto(desk(`/support-desk/settings/team?tab=members&q=${q}`));
  const edit = page.locator('.pos-support-cell-actions a[id^="tm-edit-"]').first();
  const id = (await edit.getAttribute('id'))!.replace('tm-edit-', '');
  await edit.click();
  await expect(page.getByRole('dialog', { name: 'Edit team member' })).toBeVisible();
  await expect(page.locator(`#tm-row-${id}`)).toHaveAttribute('aria-current', 'true');
  await drawer(page).locator('button[type=submit]').click();
  await expect(page).toHaveURL(new RegExp(`q=${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*saved=${id}#tm-row-${id}$`));
  await expect(page.locator(`#tm-row-${id}`)).toHaveClass(/pos-support-row-saved/);
  await context.close();
});

test('C6. SLA: an old policy link opens the policy in the wide side panel; Duplicate opens the new-policy panel with the copy named', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/sla'));
  const edit = page.locator('.pos-support-cell-actions a[id^="settings-edit-"]').first();
  const id = (await edit.getAttribute('id'))!.replace('settings-edit-', '');
  const name = (await page.locator(`#settings-row-${id} th`).innerText()).split('\n')[0].replace(/\s*Default\s*$/, '').trim();
  await page.goto(desk(`/support-desk/settings/sla/${id}`));
  await expect(page).toHaveURL(new RegExp(`/support-desk/settings/sla\\?edit=${id}`));
  await expect(page.getByRole('dialog', { name: 'Edit SLA policy' })).toBeVisible();
  await expect(page.locator('#sla-editor')).toHaveClass(/pos-support-drawer-wide/);
  await expect(page.locator(`#settings-row-${id}`)).toHaveAttribute('aria-current', 'true');
  await page.keyboard.press('Escape');
  await page.locator(`#settings-row-${id} .pos-support-cell-actions a`, { hasText: 'Duplicate' }).click();
  await expect(page.getByRole('dialog', { name: 'New SLA policy' })).toBeVisible();
  await expect(page.locator('#sla-new-name')).toHaveValue(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await context.close();
});

test('C7. Blocklist: a refused "Block a sender" opens the panel again', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/blocklist?new=1'));
  await page.fill('#bl-pattern', 'not a valid sender');
  await drawer(page).locator('button[type=submit]').click();
  await expect(page).toHaveURL(/[?&]new=1/);
  await expect(drawer(page)).toBeVisible();
  await context.close();
});
