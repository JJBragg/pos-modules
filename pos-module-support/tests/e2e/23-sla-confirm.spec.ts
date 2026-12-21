// Board 28 decision (3 Dec 2026): saving an SLA policy does not recalculate
// open tickets, so Save asks first when open tickets use the policy, naming
// how many keep their current deadlines. Cancelling saves nothing.
import { test, expect } from '@playwright/test';
import { contextFor, desk, users } from './helpers';

test('SLA1. saving a policy that open tickets use asks first; cancelling saves nothing', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  try {
    await page.goto(desk('/support-desk/settings/sla'));
    // the default policy: every department without its own policy follows it
    await page.locator('.pos-support-sla-list tbody tr').first().locator('a[id^="settings-edit-"]').click();
    const save = page.locator('[data-support-sla-save]');
    await expect(save).toBeVisible();
    await expect(save).toHaveAttribute('data-support-confirm', /open tickets? (use|uses) it and keeps? (their|its) current deadlines/);

    let asked = '';
    // contextFor accepts every dialog; this test answers Cancel itself
    page.removeAllListeners('dialog');
    page.once('dialog', async (dialog) => { asked = dialog.message(); await dialog.dismiss(); });
    const url = page.url();
    await save.click();
    await expect.poll(() => asked).toMatch(/^Save this policy\? \d+ open ticket/);
    expect(page.url()).toBe(url);
    await expect(page.locator('body')).not.toContainText('Saved.');
  } finally {
    await context.close();
  }
});
