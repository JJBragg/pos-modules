// Board 28 (Dora, 14 Dec 2026): the "Waiting on customer" label was cut off
// in the queue's Status column. At desktop width the column fits the longest
// default label; in a narrower queue a long label ends in an ellipsis and the
// tooltip names the status.
import { test, expect } from '@playwright/test';
import { contextFor, desk, users } from './helpers';

const URL = '/support-desk?view=all_open&status_key=customer&layout=list&group=priority';

test('L1. "Waiting on customer" fits the Status column at desktop width', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(desk(URL));
  const cell = page.locator('.pos-support-row .pos-support-cell-status').first();
  test.skip(!(await cell.count()), 'no ticket in Waiting on customer on this instance');
  await expect(cell).toContainText('Waiting on customer');
  const fits = await cell.evaluate((td) => {
    const text = td.querySelector('.pos-support-badge-text') as HTMLElement;
    return td.scrollWidth <= td.clientWidth && text.scrollWidth <= text.clientWidth;
  });
  expect(fits, 'the status label is shown in full').toBe(true);
  await context.close();
});

test('L2. in a narrow queue a long status label ends in an ellipsis and the tooltip names it', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto(desk(URL));
  const cell = page.locator('.pos-support-row .pos-support-cell-status').first();
  test.skip(!(await cell.count()), 'no ticket in Waiting on customer on this instance');
  const state = await cell.evaluate((td) => {
    const text = td.querySelector('.pos-support-badge-text') as HTMLElement;
    return { overflow: td.scrollWidth > td.clientWidth, ellipsis: getComputedStyle(text).textOverflow };
  });
  expect(state.overflow, 'the badge stays inside its cell').toBe(false);
  expect(state.ellipsis).toBe('ellipsis');
  await expect(cell.locator('.pos-support-badge')).toHaveAttribute('title', /^Waiting on customer: /);
  await context.close();
});
