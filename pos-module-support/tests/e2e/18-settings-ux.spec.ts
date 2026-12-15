// UX review, Settings points: spelled-out Assignment labels with help lines
// (8), roomier Branding preview (11), Save at the bottom-left of every
// settings card (12) and the Blocklist paged 25 at a time with a search (15).
import { test, expect, Locator } from '@playwright/test';
import { contextFor, desk, liquid, unique, users } from './helpers';

test('S1. Assignment: every field has a spelled-out label and a help line tied to it', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/assignment'));
  await expect(page.getByLabel('Alert managers when a P0 ticket is unassigned for (minutes)')).toHaveAttribute('name', 'unassigned_alert_minutes_p0');
  await expect(page.locator('body')).not.toContainText('Same for P0');
  for (const id of ['as-alert', 'as-alert-p0', 'as-escalate', 'as-spam']) {
    const input = page.locator(`#${id}`);
    await expect(input).toHaveAttribute('aria-describedby', `${id}-help`);
    await expect(page.locator(`#${id}-help`)).not.toBeEmpty();
  }
  await expect(page.locator('#as-spam-help')).toContainText('spam score');
  await context.close();
});

test('S2. Branding preview: the sample controls have room between them and around the group', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/branding'));
  const samples = page.locator('.pos-support-brand-preview-samples');
  const gap = await samples.evaluate((el) => parseFloat(getComputedStyle(el).columnGap));
  expect(gap).toBeGreaterThanOrEqual(16);
  const body = page.locator('.pos-support-brand-preview-body');
  const padding = await body.evaluate((el) => parseFloat(getComputedStyle(el).paddingTop));
  expect(padding).toBeGreaterThanOrEqual(20);
  // the button, the link and the chip do not touch
  const boxes = await samples.evaluate((el) => Array.from(el.children).map((c) => c.getBoundingClientRect().toJSON()));
  for (let i = 1; i < boxes.length; i++) {
    if (Math.abs(boxes[i].top - boxes[i - 1].top) < 4) expect(boxes[i].left - boxes[i - 1].right).toBeGreaterThanOrEqual(12);
  }
  const dark = page.locator('.pos-support-brand-preview-dark');
  if (await dark.count()) {
    const darkPadding = await dark.evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
    expect(darkPadding).toBeGreaterThanOrEqual(20);
  }
  await context.close();
});

// Save (or the card's main submit) sits at the bottom-left of its card: it is
// the form's last element, starts at the form's left content edge and nothing
// in the form sits below it.
async function saveAtBottomLeft(form: Locator) {
  const placement = await form.evaluate((el) => {
    const last = el.lastElementChild as HTMLElement;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    const b = last.getBoundingClientRect();
    const lowest = Math.max(...Array.from(el.children).map((c) => c.getBoundingClientRect().bottom));
    return {
      isSubmit: last.matches('button[type=submit]'),
      leftOffset: b.left - (box.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth)),
      belowIt: lowest - b.bottom,
    };
  });
  expect(placement.isSubmit).toBe(true);
  expect(Math.abs(placement.leftOffset)).toBeLessThanOrEqual(2);
  expect(placement.belowIt).toBeLessThanOrEqual(1);
}

test('S3. Save is at the bottom-left of its card on every settings page, Appearance included (row editors use the side panel, 18-settings-consistency)', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk/settings/branding'));
  const appearance = page.locator('form:has([data-support-appearance-save])');
  await saveAtBottomLeft(appearance);
  const segmented = appearance.locator('.pos-support-segmented');
  const [s, b] = await Promise.all([segmented.boundingBox(), page.locator('[data-support-appearance-save]').boundingBox()]);
  expect(b!.y).toBeGreaterThanOrEqual(s!.y + s!.height);

  const pages: [string, string][] = [
    ['/support-desk/settings/assignment', 'form:has([name=unassigned_alert_minutes])'],
    ['/support-desk/settings/branding', 'form:has(#br-use-host)'],
    ['/support-desk/settings/statuses', 'form:has([name=confirmation_mode])'],
    ['/support-desk/settings/integrations', 'form:has([name=base_url])'],
  ];
  for (const [path, selector] of pages) {
    await page.goto(desk(path));
    const form = page.locator(selector).first();
    await expect(form, `${path}: ${selector}`).toHaveCount(1);
    await saveAtBottomLeft(form);
  }
  await context.close();
});

test('S4. Blocklist: 25 per page, a search, and Unblock returns to the same page', async ({ browser }) => {
  const tag = unique('e2epg');
  const created = liquid(`{% liquid
    assign ids = []
    for i in (1..27)
      assign d = '${tag}-' | append: i | append: '.example'
      function r = 'modules/support/commands/blocklist/add', pattern: d, reason: 'E2E paging', source: 'manual', ticket_id: null, actor_id: null, confirm_free_mail: false
      assign ids << r.record.id
    endfor
    assign out = { "ids": null }
    assign out.ids = ids
    echo out | json | html_safe
  %}`);
  expect(created.ids).toHaveLength(27);
  const { context, page } = await contextFor(browser, users.superadmin);
  try {
    await page.goto(desk('/support-desk/settings/blocklist'));
    await page.fill('#bl-search', tag.toUpperCase());
    await page.click('[data-support-blocklist-search] button[type=submit]');
    await expect(page).toHaveURL(/[?&]q=/);
    await expect(page.locator('[data-support-blocklist-showing]')).toHaveText('Showing 1–25 of 27');
    await expect(page.locator('table tbody tr')).toHaveCount(25);
    const nav = page.getByRole('navigation', { name: 'Blocklist pages' });
    await expect(nav.locator('[aria-current=page]')).toContainText('1');

    await nav.getByRole('link', { name: 'Next' }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.locator('[data-support-blocklist-showing]')).toHaveText('Showing 26–27 of 27');
    await expect(page.locator('table tbody tr')).toHaveCount(2);
    await expect(page.locator('#bl-search')).toHaveValue(tag.toUpperCase());

    // Unblock keeps the page and the search
    await page.locator('table tbody tr').first().getByRole('button', { name: /Unblock/ }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page).toHaveURL(/q=/);
    await expect(page.locator('[data-support-blocklist-showing]')).toHaveText('Showing 26–26 of 26');

    // the last row of the last page: back on the page before it
    await page.locator('table tbody tr').first().getByRole('button', { name: /Unblock/ }).click();
    await expect(page.locator('[data-support-blocklist-showing]')).toHaveText('Showing 1–25 of 25');
    await expect(nav).toHaveCount(0);

    // a search with no match says so and offers to clear it
    await page.goto(desk(`/support-desk/settings/blocklist?q=${tag}-nothing`));
    await expect(page.locator('.pos-support-empty')).toContainText('No blocked sender contains');
    await page.getByRole('link', { name: 'Clear search' }).last().click();
    await expect(page).toHaveURL(/\/support-desk\/settings\/blocklist$/);
  } finally {
    liquid(`{% liquid
      graphql r = 'modules/support/blocked_senders/search', q: '${tag}', limit: 100
      for row in r.records.results
        function _ = 'modules/support/commands/blocklist/remove', id: row.id
      endfor
      assign out = { "ok": true }
      echo out | json | html_safe
    %}`);
    await context.close();
  }
});
