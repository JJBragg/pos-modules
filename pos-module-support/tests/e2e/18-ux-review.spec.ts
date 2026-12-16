// UX review (Dec 2026): the framed account email (password reset, with its
// "What happens next" steps from #26; the join
// confirmation it was first checked on was removed in #12), "Signed in as" next to
// Sign out on the gate pages, and the Install button on My profile.
import { test, expect } from '@playwright/test';
import { contentOf, contextFor, createHostUser, desk, recipients, unique, users, waitForStub } from './helpers';

test('U1. the password reset email is framed: steps, fallback link, expiry, reason, and a text part', async ({ page }) => {
  const email = `${unique('framed')}@e2e.example`;
  createHostUser(email, []);
  await page.goto(desk('/support-desk/password'));
  await page.fill('#pos-support-password-email', email);
  await page.click('button[type=submit]');
  await expect(page.locator('.pos-support-callout[role=status]')).toBeVisible();

  const mail = await waitForStub((b) => recipients(b).includes(email));
  const html = (mail.content || []).find((c: any) => c.type === 'text/html')?.value || '';
  const text = (mail.content || []).find((c: any) => c.type === 'text/plain')?.value || '';
  expect(html).toContain('role="presentation"');
  // "What happens next" (#26)
  expect(html).toContain('What happens next');
  expect(html).toContain('Choose a new password with the button below.');
  expect(text).toMatch(/1\. Choose a new password with the button below\.\n2\. Sign in to the support desk with your new password\./);
  expect(html).toMatch(/word-break:break-all;">https:\/\/[^<]+\/support-desk\/password\/new\?token=/);
  expect(html).toContain('one hour');
  expect(html).toMatch(/If it wasn(&#39;|')t you/);
  expect(text).toMatch(/\/support-desk\/password\/new\?token=[^\s&]+&email=/);
  expect(contentOf(mail)).toContain('one hour');
});

test('U2. a signed-in non-member sees which account is signed in next to Sign out', async ({ browser }) => {
  const email = `${unique('whoami')}@e2e.example`;
  const user = createHostUser(email, []);
  const { context, page } = await contextFor(browser, user);
  await page.goto(desk('/support-desk'));
  const signout = page.locator('.pos-support-gate-signout');
  await expect(signout).toContainText('Signed in as');
  await expect(signout.locator('strong')).toHaveText(email);
  // the button is small and keeps its own width, not the full card
  const button = signout.locator('button');
  const [buttonBox, formBox] = [await button.boundingBox(), await signout.boundingBox()];
  expect(buttonBox!.width).toBeLessThan(formBox!.width * 0.6);
  await context.close();
});

test('U3. My profile: Install Support app is as wide as its label, like Send test notification', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.agent);
  await page.goto(desk('/support-desk/profile'));
  // the browser shows it only after beforeinstallprompt; show it to measure
  const install = page.locator('[data-support-install]');
  await install.evaluate((el) => { (el as HTMLElement).hidden = false; });
  const [buttonBox, cardBox] = [await install.boundingBox(), await page.locator('#device').boundingBox()];
  expect(buttonBox!.width).toBeLessThan(cardBox!.width * 0.6);
  await context.close();
});
