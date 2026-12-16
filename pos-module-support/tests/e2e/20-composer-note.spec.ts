// pos-modules-issues #101 and #102 (Rafał, 9 Dec 2026): with the email reply
// part open but empty, an internal note on its own must not change the
// ticket's status or say an email goes out, and files chosen for that empty
// reply must be refused with a message instead of being dropped.
import { test, expect } from '@playwright/test';
import { choose, contextFor, desk, newTicket, ticketField, users } from './helpers';

test('N1. a note with the email reply left empty saves only the note and keeps the status (#101)', async ({ browser }) => {
  const { ticket } = await newTicket('E2E note keeps status');
  const before = ticketField(ticket.id, 'status_id');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  const send = page.locator('[data-support-send-label]');
  const then = page.locator('select[name="then_status"]');
  await expect(page.locator('#pos-support-body')).toBeVisible();
  await expect(then).toHaveValue('progress');

  await page.getByRole('button', { name: /Add an internal note/ }).click();
  await page.fill('#pos-support-note', 'E2E N1 team only');
  // the empty reply is not part of the submit: the label and the status say so
  await expect(send).toHaveText('Save internal note');
  await expect(then).toHaveValue('');

  // typing the reply brings both back; clearing it again takes them away
  await page.fill('#pos-support-body', 'An answer');
  await expect(send).toHaveText('Send email and save note');
  await expect(then).toHaveValue('progress');
  await page.fill('#pos-support-body', '');
  await expect(send).toHaveText('Save internal note');
  await expect(then).toHaveValue('');

  await page.locator('[data-support-composer] button[type=submit]').click();
  await expect(page.locator('body')).toContainText('Note saved.');
  expect(ticketField(ticket.id, 'status_id')).toBe(before);
  await context.close();
});

test('N2. a status the agent picks for a note on its own is applied (#101)', async ({ browser }) => {
  const { ticket } = await newTicket('E2E note picked status');
  const before = ticketField(ticket.id, 'status_id');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await page.getByRole('button', { name: /Add an internal note/ }).click();
  await page.fill('#pos-support-note', 'E2E N2 moving it on');
  await choose(page, '#pos-support-then', 'progress');
  await expect(page.locator('select[name="then_status"]')).toHaveValue('progress');
  await page.locator('[data-support-composer] button[type=submit]').click();
  await expect(page.locator('body')).toContainText('Note saved.');
  expect(ticketField(ticket.id, 'status_id')).not.toBe(before);
  await context.close();
});

test('N3. files chosen for an empty email reply are refused with a message, never dropped (#102)', async ({ browser }) => {
  const { ticket } = await newTicket('E2E files need reply');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await page.setInputFiles('#pos-support-files', { name: 'log.txt', mimeType: 'text/plain', buffer: Buffer.from('log') });
  await expect(page.locator('[data-support-files-list]')).toContainText('log.txt');
  await page.getByRole('button', { name: /Add an internal note/ }).click();
  await page.fill('#pos-support-note', 'E2E N3 see the attached log');
  const url = page.url();
  await page.locator('[data-support-composer] button[type=submit]').click();
  await expect(page.locator('.pos-support-field-error')).toContainText('Files are sent with the email reply');
  // nothing was posted: same page, the note and the file are still there
  expect(page.url()).toBe(url);
  await expect(page.locator('#pos-support-note')).toHaveValue('E2E N3 see the attached log');
  await expect(page.locator('[data-support-files-list]')).toContainText('log.txt');

  // writing the reply sends the file with it
  await page.fill('#pos-support-body', 'The log is attached.');
  await page.locator('[data-support-composer] button[type=submit]').click();
  await expect(page.locator('body')).toContainText('Email sent and note saved.');
  await expect(page.locator('.pos-support-timeline, main').first()).toContainText('log.txt');
  await context.close();
});

test('N4. without JavaScript, a note on its own keeps the preselected status (#101)', async ({ browser }) => {
  const { ticket } = await newTicket('E2E note nojs');
  const before = ticketField(ticket.id, 'status_id');
  const { context, page } = await contextFor(browser, users.superadmin, { javaScriptEnabled: false });
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await page.fill('#pos-support-note', 'E2E N4 no script');
  await Promise.all([page.waitForNavigation(), page.locator('[data-support-composer] button[type=submit]').click()]);
  // the flash is shown by the script, so check the timeline: the note is there
  await expect(page.locator('main')).toContainText('E2E N4 no script');
  expect(ticketField(ticket.id, 'status_id')).toBe(before);
  await context.close();
});
