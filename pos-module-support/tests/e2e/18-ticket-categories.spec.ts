// Ticket categories (UX review: pre-sort incoming work, e.g. "failed
// payment issue"): a curated list in Settings → Categories, a Category field
// in the ticket sidebar logged in the activity, a queue filter, and a chip on
// queue rows and board cards. The unit test (ticket_categories_test) covers
// the commands, validation and department scoping; these cover the pages.
import { test, expect } from '@playwright/test';
import { choose, contextFor, desk, liquid, newTicket, ticketField, unique, users } from './helpers';

const categoryByLabel = (label: string) => liquid(`{% liquid
  function c = 'modules/support/queries/ticket_categories/all'
  assign out = { "id": null, "key": null, "active": null }
  for item in c.list
    if item.label == '${label}'
      assign out.id = item.id
      assign out.key = item.key
      assign out.active = item.active
    endif
  endfor
  echo out | json | html_safe
%}`);

const deleteCategory = (id: string) => liquid(`{% liquid
  graphql _ = 'support_test_helpers/delete_record', id: '${id}', table: 'modules/support/ticket_category'
  echo '{}'
%}`);

test('the default categories are seeded and listed in Settings → Categories', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/categories'));
  await expect(page.locator('h1')).toContainText('Categories');
  for (const label of ['Billing & payments', 'Login & access', 'Bug report', 'How-to question', 'Feature request', 'Other']) {
    await expect(page.locator('.pos-support-categories-table')).toContainText(label);
  }
  await expect(page.locator('body')).not.toContainText('translation missing');
  await context.close();
});

test('an agent sets a category in the sidebar; it is logged, filterable and shown on the row and card', async ({ browser }) => {
  const t = await newTicket('Category sidebar');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${t.ticket.id}`));
  // the rich select points the label at its own button, so find the label by its text
  await expect(page.locator('label', { hasText: /^Category$/ })).toHaveCount(1);
  await expect(page.locator('#pos-support-side-category')).toHaveCount(1);
  await choose(page, '#pos-support-side-category', 'billing');
  await expect(page.locator('.pos-toast').last()).toContainText('Ticket updated.', { timeout: 30000 });
  await expect.poll(() => ticketField(t.ticket.id, 'ticket_category'), { timeout: 30000 }).toBe('billing');

  await page.reload();
  await expect(page.locator('.pos-support-activity')).toContainText('set category to Billing & payments');

  // the queue filter narrows the list; the row shows the chip
  await page.goto(desk(`/support-desk?view=all_open&layout=list&category=billing&q=${encodeURIComponent(t.subject)}`));
  const row = page.locator(`.pos-support-row:has(#pos-support-select-${t.ticket.id})`);
  await expect(row).toHaveCount(1);
  await expect(row.locator('.pos-support-category-chip')).toContainText('Billing & payments');
  await expect(page.locator('#pos-support-category-filter')).toHaveValue('billing');
  await page.goto(desk(`/support-desk?view=all_open&layout=list&category=bug&q=${encodeURIComponent(t.subject)}`));
  await expect(page.locator(`#pos-support-select-${t.ticket.id}`)).toHaveCount(0);

  // board card
  await page.goto(desk(`/support-desk/board?category=billing&q=${encodeURIComponent(t.subject)}`));
  await expect(page.locator(`.pos-support-card[data-ticket-id="${t.ticket.id}"] .pos-support-category-chip`)).toContainText('Billing & payments');

  // clearing it is logged too
  await page.goto(desk(`/support-desk/tickets/${t.ticket.id}`));
  await choose(page, '#pos-support-side-category', '');
  await expect(page.locator('.pos-toast').last()).toContainText('Ticket updated.', { timeout: 30000 });
  await expect.poll(() => ticketField(t.ticket.id, 'ticket_category') || '', { timeout: 30000 }).toBe('');
  await page.reload();
  await expect(page.locator('.pos-support-activity')).toContainText('removed category Billing & payments');
  await context.close();
});

test('an admin adds, renames and archives a category; archived ones leave the pickers', async ({ browser }) => {
  const label = unique('Failed payment');
  const { context, page } = await contextFor(browser, users.superadmin);
  let id = '';
  try {
    await page.goto(desk('/support-desk/settings/categories?new=1'));
    await page.fill('#tc-label', label);
    await page.click('form:has(#tc-label) button[type=submit]');
    await expect(page.locator('.pos-support-categories-table')).toContainText(label);
    const created = categoryByLabel(label);
    id = created.id;
    expect(created.active).toBe(true);

    // it is offered in the queue filter
    await page.goto(desk('/support-desk?view=all_open'));
    await expect(page.locator(`#pos-support-category-filter option[value="${created.key}"]`)).toHaveCount(1);

    // rename keeps the key; untick Active to archive
    const renamed = `${label} (card)`;
    await page.goto(desk(`/support-desk/settings/categories?edit=${id}`));
    await page.fill('#tc-label', renamed);
    await page.uncheck('input[name="active"]');
    await page.click('form:has(#tc-label) button[type=submit]');
    await expect(page.locator('.pos-support-categories-table tr', { hasText: renamed })).toContainText('Archived');
    const after = categoryByLabel(renamed);
    expect(after.key).toBe(created.key);
    expect(after.active).toBe(false);

    await page.goto(desk('/support-desk?view=all_open'));
    await expect(page.locator(`#pos-support-category-filter option[value="${created.key}"]`)).toHaveCount(0);
  } finally {
    if (id) deleteCategory(id);
    await context.close();
  }
});
