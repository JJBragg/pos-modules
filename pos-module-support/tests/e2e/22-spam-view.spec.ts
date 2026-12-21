// Board 28 decision (3 Dec 2026): Spam tickets get their own sidebar view.
// Closed leaves Spam out, so before this view a ticket marked as spam could
// be reached only through the Spam status filter, the ticket page or the
// blocklist.
import { test, expect } from '@playwright/test';
import { contextFor, desk, newTicket, users } from './helpers';

test('S1. a ticket marked as spam is listed under Spam in the sidebar, not under Closed', async ({ browser }) => {
  const { ticket } = await newTicket('E2E spam view');
  const { context, page } = await contextFor(browser, users.superadmin);
  try {
    await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    await page.click('.pos-support-spam-form button[type=submit]');
    await expect(page.locator('#pos-support-side-status')).toHaveValue('spam');

    await page.goto(desk('/support-desk?view=closed&layout=list'));
    const spamLink = page.locator('.pos-support-rail a', { hasText: /^\s*Spam\s*$/ }).first();
    await expect(spamLink).toBeVisible();
    await expect(page.locator('main')).not.toContainText(ticket.subject);

    await spamLink.click();
    await expect(page).toHaveURL(/view=spam/);
    await expect(spamLink).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main')).toContainText(ticket.subject);
  } finally {
    // undo, so the requester's address is not left on the blocklist
    await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    if ((await page.locator('#pos-support-side-status').inputValue()) === 'spam') {
      await page.click('.pos-support-spam-form button[type=submit]');
    }
    await context.close();
  }
});
