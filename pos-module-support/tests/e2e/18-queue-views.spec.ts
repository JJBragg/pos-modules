// UX review (Dec 2026): queue table on a narrower window, Awaiting
// confirmation explained, Closed counted like the Closed status filter, and
// the sidebar split into Queues and Status with the status filter following
// the view.
import { test, expect, Page } from '@playwright/test';
import { contextFor, desk, newTicket, users } from './helpers';

const countOf = async (page: Page) => Number((await page.locator('.pos-support-queue-head .pos-support-count-chip').first().innerText()).trim());

test('U1. at 1100px the list header covers every column and the subject keeps its room', async ({ browser }) => {
  await newTicket('E2E UX review a fairly long subject that should not be cut to three letters');
  const { context, page } = await contextFor(browser, users.superadmin, { viewport: { width: 1100, height: 800 } });
  await page.goto(desk('/support-desk?view=all_open&layout=list&group=priority'));
  const geometry = await page.evaluate(() => {
    const table = document.querySelector('.pos-support-queue .pos-support-table')!.getBoundingClientRect();
    const heads = Array.from(document.querySelectorAll('.pos-support-queue .pos-support-table thead th')).map((th) => th.getBoundingClientRect());
    const row = document.querySelector('.pos-support-queue .pos-support-row')!;
    const cells = Array.from(row.children).map((td) => td.getBoundingClientRect());
    const subject = row.querySelector('.pos-support-subject')!;
    return {
      tableRight: table.right,
      headRight: Math.max(...heads.map((r) => r.right)),
      rowRight: Math.max(...cells.map((r) => r.right)),
      subjectWidth: subject.getBoundingClientRect().width,
      subjectTitle: subject.getAttribute('title'),
    };
  });
  // the header row ends where the table and the rows end: no column without a header
  expect(Math.abs(geometry.headRight - geometry.tableRight)).toBeLessThanOrEqual(1);
  expect(Math.abs(geometry.rowRight - geometry.tableRight)).toBeLessThanOrEqual(1);
  // about 10rem at least, not two or three characters
  expect(geometry.subjectWidth).toBeGreaterThanOrEqual(150);
  expect(geometry.subjectTitle).toBeTruthy();
  await context.close();
});

test('U2. Awaiting confirmation says what it waits for; its chip has a tooltip; one status means no status filter or grouping', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk?view=awaiting_confirmation&layout=list'));
  await expect(page.locator('.pos-support-queue-head h1')).toContainText('Awaiting confirmation');
  await expect(page.locator('[data-support-view-help]')).toContainText(/asked to confirm the solution/);
  await expect(page.locator('[data-support-view-help]')).toContainText(/\d+ days?/);
  await expect(page.locator('#pos-support-status')).toHaveCount(0);
  await expect(page.locator('[data-support-group-by]')).toHaveCount(0);
  const chip = page.locator('.pos-support-row .pos-support-status').first();
  if (await chip.count()) await expect(chip).toHaveAttribute('title', /confirm/);
  await context.close();
});

test('U3. Closed counts what the Closed status filter counts', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk?view=closed&layout=list&group=priority'));
  const view = await countOf(page);
  // Closed offers no Spam: with the seeded statuses it has one status, so no filter
  await expect(page.locator('#pos-support-status option[value="spam"]')).toHaveCount(0);
  await page.goto(desk('/support-desk?view=all_open&layout=list&group=priority&status_key=closed'));
  expect(await countOf(page)).toBe(view);
  await context.close();
});

test('U4. the sidebar groups Queues and Status; Active adds up; the status filter follows a status view', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk?view=all_open&layout=list&group=priority'));
  const rail = page.locator('.pos-support-rail');
  await expect(rail.locator('ul[aria-label="Queues"] a')).toHaveText([/Active/, /My tickets/, /Needs reply/, /Unassigned/]);
  await expect(rail.locator('ul[aria-label="Status"] a')).toHaveText([/Open/, /Waiting/, /Awaiting confirmation/, /Closed/, /Spam/]);
  // department links carry the view too, so take Active from the Queues list
  await expect(rail.locator('ul[aria-label="Queues"] a').first()).toHaveAttribute('title', 'Open and waiting tickets');

  // Active = Open + Waiting, in the header split and in the sidebar
  const split = (await page.locator('[data-support-count-split]').innerText()).match(/(\d+) open \+ (\d+) waiting/)!;
  const active = await countOf(page);
  expect(Number(split[1]) + Number(split[2])).toBe(active);
  // the sidebar's own counts add up the same way (they may come from stored totals, so not compared with the header)
  const railCount = async (view: string) => Number((await rail.locator(`a[href="/support-desk?view=${view}"] .pos-support-count`).innerText()).trim());
  expect(await railCount('all_open')).toBe((await railCount('open')) + (await railCount('waiting')));

  // a status view: the filter is named after it and offers only its statuses
  await page.goto(desk('/support-desk?view=waiting&layout=list&group=priority&status_key=closed'));
  const status = page.locator('#pos-support-status');
  await expect(status.locator('option').first()).toHaveText('Waiting');
  await expect(status.locator('option[value="closed"]')).toHaveCount(0);
  await expect(status.locator('option[value="customer"]')).toHaveCount(1);
  await expect(status).toHaveValue('');
  await expect(page.locator('[data-support-group-by]')).toBeVisible();

  // a status chosen: grouping by status is not offered, and the remembered grouping comes back after
  await page.goto(desk('/support-desk?view=waiting&layout=list&group=status'));
  await page.goto(desk('/support-desk?view=waiting&layout=list&status_key=customer'));
  await expect(page.locator('[data-support-group-by]')).toHaveCount(0);
  await expect(page.locator('.pos-support-queue[data-support-group]')).toHaveAttribute('data-support-group', 'priority');
  await page.goto(desk('/support-desk?view=waiting&layout=list'));
  await expect(page.locator('[data-support-group-by] a[aria-current]')).toHaveText('Status');
  await context.close();
});
