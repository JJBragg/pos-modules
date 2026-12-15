// Go-live plan (tests/e2e/TEST-PLAN.md), the "E2E NEW" items of DES-8,
// SET-1, SET-9, SET-11, TIC-4, TIC-5, TIC-6, TIC-10, TIC-15, SEC-10, A11Y-1
// and PERF-2. Every setting, branding or department changed here is put back.
import { test, expect, Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'fs';
import path from 'path';
import {
  BASE, choose, contentOf, contextFor, createHostUser, desk, inbound, liquid, newTicket, recipients,
  setting, signIn, ticketBySubject, ticketField, unique, users, waitForStub, waitForTicket,
} from './helpers';

const state = () => JSON.parse(fs.readFileSync(path.join(__dirname, '.state.json'), 'utf8'));
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const tr = (key: string): string => liquid(`{% liquid
  assign out = { "t": null }
  assign out.t = '${key}' | t
  echo out | json | html_safe
%}`).t;

const messages = (ticketId: string) => liquid(`{% liquid
  graphql r = 'modules/support/messages/search', ticket_id: '${ticketId}', limit: 100
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list as any[];

const profileOf = (email: string): string => liquid(`{% liquid
  graphql p = 'modules/support/team/profiles_by_roles', email: '${email}', limit: 1
  assign out = { "id": null }
  assign out.id = p.records.results.first.id
  echo out | json | html_safe
%}`).id;

const departments = (): any[] => liquid(`{% liquid
  graphql r = 'modules/support/departments/search', limit: 100
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list;

const contact = (id: string) => liquid(`{% liquid
  function c = 'modules/support/queries/contacts/find', id: '${id}'
  assign out = { "c": null }
  assign out.c = c
  echo out | json | html_safe
%}`).c;

const brandingOverride = () => liquid(`{% liquid
  function s = 'modules/support/helpers/settings'
  assign out = { "v": null }
  assign out.v = s.branding_override
  echo out | json | html_safe
%}`).v;

// puts the stored branding override back exactly as it was (base64 keeps quotes out of the Liquid)
const restoreBrandingOverride = (value: any) => {
  const encoded = Buffer.from(JSON.stringify(value ?? null)).toString('base64');
  liquid(`{% liquid
  assign value = '${encoded}' | base64_decode | parse_json
  function _ = 'modules/support/commands/settings/set', key: 'branding_override', value: value
  echo '{}'
%}`);
};

const unassign = (ticketId: string) => liquid(`{% liquid
  function t = 'modules/support/queries/tickets/find', id: '${ticketId}', number: null, member: null
  assign actor = { "type": "system", "id": null, "member": null }
  function r = 'modules/support/commands/tickets/assign', ticket: t, assignee_id: null, reason: 'manual', actor: actor
  assign out = { "valid": null }
  assign out.valid = r.valid
  echo out | json | html_safe
%}`).valid;

// waits until the page's live channel has confirmed a subscription
async function liveReady(page: Page, url: string) {
  // the live script can reconnect once while the page loads, so wait for the
  // personal room (profile-…, which carries the bulk result and assignment
  // toasts) on the newest connection
  let sockets = 0;
  let ready = 0;
  page.on('websocket', (ws) => {
    const n = ++sockets;
    ws.on('framereceived', (f) => { const p = String(f.payload); if (p.includes('confirm_subscription') && p.includes('profile-')) ready = n; });
  });
  await page.goto(desk(url));
  await page.waitForLoadState('networkidle');
  await expect.poll(() => ready > 0 && ready === sockets, { timeout: 20000 }).toBe(true);
}

// ---------------------------------------------------------------- DES-8

test('DES-8 password reset and team invite emails are branded: brand bar, fallback link, expiry, reason, text part; customer and agent emails carry the brand', async ({ browser, page }) => {
  const brand = liquid(`{% liquid
  function b = 'modules/support/helpers/branding'
  echo b | json | html_safe
%}`);
  const framed = (mail: any, linkPath: RegExp, expiry: string) => {
    const html = (mail.content || []).find((c: any) => c.type === 'text/html')?.value || '';
    const text = (mail.content || []).find((c: any) => c.type === 'text/plain')?.value || '';
    expect(html, 'table layout for Gmail/Outlook').toContain('role="presentation"');
    expect(html, 'brand bar with the brand name').toContain(String(brand.app_name).replace(/&/g, '&amp;'));
    expect(html, 'fallback link').toMatch(new RegExp(`word-break:break-all;">https://[^<]+${linkPath.source}`));
    expect(html, 'expiry').toContain(expiry);
    expect(html, 'reason footer').toContain(brand.app_name);
    expect(text, 'a plain-text part').not.toBe('');
    expect(text, 'the text part is not HTML').not.toMatch(/<table|<td|&amp;|&#39;/);
    expect(text).toMatch(new RegExp(linkPath.source));
    expect(text).toContain(expiry);
  };

  // password reset for a known account
  const resetEmail = `${unique('reset')}@e2e.example`;
  createHostUser(resetEmail, []);
  await page.goto(desk('/support-desk/password'));
  await page.fill('#pos-support-password-email', resetEmail);
  await page.click('button[type=submit]');
  const reset = await waitForStub((b) => recipients(b).includes(resetEmail));
  framed(reset, /\/support-desk\/password\/new\?token=/, tr('modules/support/password.email_expiry'));

  // team invite from Settings → Team
  const inviteEmail = `${unique('invitee')}@e2e.example`;
  const { context, page: admin } = await contextFor(browser, users.superadmin);
  await admin.goto(desk('/support-desk/settings/team'));
  await admin.locator('#tm-add-open').click();
  await admin.fill('#tm-email', inviteEmail);
  const dialog = admin.locator('#tm-add-panel');
  const e2e = dialog.locator(`input[type=checkbox][value="${state().department_id}"]`);
  if (await e2e.count()) await e2e.check();
  await dialog.locator('button.pos-button-primary[type=submit]').click();
  const invite = await waitForStub((b) => recipients(b).includes(inviteEmail));
  framed(invite, /\/support-desk\/invites\/\d+\?token=/, tr('modules/support/team.emails.invite_expiry'));
  // the open invitation is withdrawn again
  liquid(`{% liquid
  graphql r = 'modules/support/team_invites/search', email: '${inviteEmail}', limit: 5
  assign values = { "revoked_at": null }
  assign values.revoked_at = 'now' | to_time | strftime: '%Y-%m-%dT%H:%M:%SZ'
  function props = 'modules/support/helpers/props', values: values
  for i in r.records.results
    graphql _ = 'modules/support/records/update', id: i.id, properties: props
  endfor
  echo '{}'
%}`);
  await context.close();

  // customer (acknowledgement) and agent (assigned alert) emails: the sender name from branding
  const department = departments().find((d) => d.id === state().department_id);
  const { ticket, customer } = await newTicket('E2E DES-8 brand');
  const ack = await waitForStub((b) => recipients(b).includes(customer) && contentOf(b).includes(String(ticket.number)), 90000);
  expect(ack.from.name).toContain(department?.from_name || brand.support_email_name);
  expect(contentOf(ack)).toContain(brand.app_name);
  const alert = await waitForStub((b) => recipients(b).includes(users.agent.email.toLowerCase()) && contentOf(b).includes(`#${ticket.number}`), 90000);
  expect(alert.from.name).toBe(brand.support_email_name);
  expect(contentOf(alert)).toContain(brand.app_name);
});

// ---------------------------------------------------------------- SET-1

test('SET-1 departments: duplicate name, taken or malformed inbound name and an off-domain From address are refused with the desk messages; a signature with & and < survives saving', async ({ browser }) => {
  const { context, page } = await contextFor(browser, users.superadmin);
  const before = departments();
  const e2e = before.find((d) => d.id === state().department_id);
  const sendingDomain = setting('sending_domain');
  const rows = () => page.locator('.pos-support-table tbody tr');
  const fillNew = async (name: string, local: string, from = '') => {
    await page.goto(desk('/support-desk/settings/departments'));
    await page.fill('#dep-name', name);
    await page.fill('#dep-local', local);
    if (from) await page.fill('#dep-from', from);
    await page.click('form:has([name=section][value=departments]) button[type=submit]');
  };
  await page.goto(desk(`/support-desk/settings/departments?edit=${e2e.id}`));
  const originalSignature = await page.locator('#dep-signature').inputValue();
  try {
    // duplicate name (other case), unique inbound name
    await fillNew(e2e.name.toLowerCase(), unique('e2edup').toLowerCase());
    await expect(page.locator('body')).toContainText('Another department already has that name.');
    await expect(rows()).toHaveCount(before.length);

    // taken inbound name
    await fillNew(unique('E2E Dept'), e2e.inbound_local_part);
    await expect(page.locator('body')).toContainText('Another department already uses that inbound address.');
    await expect(rows()).toHaveCount(before.length);

    // malformed inbound name: the browser stops it with the desk's own message under the field
    await page.goto(desk('/support-desk/settings/departments'));
    await page.fill('#dep-name', unique('E2E Dept'));
    await page.fill('#dep-local', 'Bad Name!');
    await page.click('form:has([name=section][value=departments]) button[type=submit]');
    await expect(page.locator('#dep-local-error')).toBeVisible();
    await expect(page.locator('#dep-local')).toHaveAttribute('aria-invalid', 'true');
    expect(new URL(page.url()).pathname).toBe('/support-desk/settings/departments');
    // …and the server refuses it too when posted directly
    const token = await page.getAttribute('form:has([name=section][value=departments]) input[name=authenticity_token]', 'value');
    const direct = await page.request.post(desk('/support-desk/settings/save'), { form: { authenticity_token: String(token), section: 'departments', name: unique('E2E Dept'), inbound_local_part: 'Bad Name!' }, maxRedirects: 0 });
    expect(direct.status()).toBe(302);
    await page.goto(desk('/support-desk/settings/departments'));
    await expect(page.locator('body')).toContainText('Enter a name and an inbound address name');
    await expect(rows()).toHaveCount(before.length);

    // From address off the sending domain
    expect(sendingDomain, 'support-dev has a sending domain').toBeTruthy();
    await fillNew(unique('E2E Dept'), unique('e2eoff').toLowerCase(), `desk@not-${sendingDomain}`);
    await expect(page.locator('body')).toContainText('The sender address must be on your authenticated sending domain.');
    await expect(rows()).toHaveCount(before.length);
    expect(departments().length).toBe(before.length);

    // signature with & and <: saved as typed, twice, with no entity growth
    const signature = `Harbor & Co <support> ${unique('sig')}`;
    for (let i = 0; i < 2; i++) {
      await page.goto(desk(`/support-desk/settings/departments?edit=${e2e.id}`));
      if (i === 0) await page.fill('#dep-signature', signature);
      else await expect(page.locator('#dep-signature')).toHaveValue(signature);
      await page.click('form:has(#dep-signature) button[type=submit]');
      await expect(page.locator('body')).toContainText('Saved.');
    }
    await page.goto(desk(`/support-desk/settings/departments?edit=${e2e.id}`));
    await expect(page.locator('#dep-signature')).toHaveValue(signature);
    // read url-encoded: the JSON round trip through pos-cli would hide the entities
    const stored = decodeURIComponent(liquid(`{% liquid
  graphql d = 'modules/support/departments/search', id: '${e2e.id}', limit: 1
  assign out = { "s": null }
  assign out.s = d.records.results.first.signature_html | url_encode
  echo out | json | html_safe
%}`).s.replace(/\+/g, ' '));
    expect(stored).toContain('Harbor &amp; Co &lt;support&gt;');
    expect(stored).not.toContain('&amp;amp;');
    expect(stored).not.toContain('&amp;lt;');
  } finally {
    await page.goto(desk(`/support-desk/settings/departments?edit=${e2e.id}`));
    await page.fill('#dep-signature', originalSignature);
    await page.click('form:has(#dep-signature) button[type=submit]');
    await expect(page.locator('body')).toContainText('Saved.');
    await context.close();
  }
});

// ---------------------------------------------------------------- SET-9

test('SET-9 Integrations: Restart writes sweep_started_at and a new sweep run follows (heartbeat advances)', async ({ browser }) => {
  test.setTimeout(480_000);
  const { context, page } = await contextFor(browser, users.superadmin);
  const sweep = () => liquid(`{% liquid
  function s = 'modules/support/helpers/settings'
  assign out = { "started": null, "chain": null, "heartbeat": null }
  assign out.started = s.sweep_started_at
  assign out.chain = s.sweep_chain
  assign out.heartbeat = s.sweep_heartbeat
  echo out | json | html_safe
%}`);
  const heartbeatAt = (s: any) => {
    const h = typeof s.heartbeat === 'string' ? JSON.parse(s.heartbeat) : s.heartbeat;
    return h?.at ? Date.parse(h.at) : 0;
  };
  const before = sweep();
  await page.goto(desk('/support-desk/settings/integrations'));
  await expect(page.locator('body')).not.toContainText(/Last run: \d{4}-\d{2}-\d{2}T/);
  // started_at has one-second precision: make sure the restart lands in a later second
  await page.waitForTimeout(1500);
  const clicked = Date.now();
  await page.locator('form:not(.pos-support-settings-form):has(input[name=section][value=integrations]) button[type=submit]').click();
  await expect(page.locator('body')).toContainText(tr('modules/support/settings.sweep_restarted'));
  const after = sweep();
  expect(after.started).not.toBe(before.started);
  expect(after.chain).not.toBe(before.chain);
  expect(Date.parse(after.started)).toBeGreaterThanOrEqual(clicked - 60000);
  // the new chain's first run is queued with a 6 s delay; heartbeats every 5 minutes after that
  await expect.poll(() => heartbeatAt(sweep()), { timeout: 360000, intervals: [10000] }).toBeGreaterThan(clicked - 5000);
  // the sweep is left running: the page does not call it stale
  await page.reload();
  await expect(page.locator('body')).not.toContainText(tr('modules/support/settings.sweep_stale'));
  await context.close();
});

// ---------------------------------------------------------------- SET-11

test('SET-11 every Settings page and the pages built since 28 Oct: no missing translations, labels above fields, desk validation messages', async ({ browser }) => {
  const ids = liquid(`{% liquid
  graphql p = 'modules/support/sla_policies/search', limit: 50
  assign default_id = null
  for policy in p.records.results
    if policy.is_default
      assign default_id = policy.id
    endif
  endfor
  graphql o = 'modules/support/organizations/search', limit: 1
  assign out = { "sla": null, "org": null }
  assign out.sla = default_id | default: p.records.results.first.id
  assign out.org = o.records.results.first.id
  echo out | json | html_safe
%}`);
  expect(ids.sla, 'a default SLA policy').toBeTruthy();
  expect(ids.org, 'an organization exists').toBeTruthy();
  const agentId = state().agent_profile_id;
  const settingsPages = ['departments', 'statuses', 'categories', 'sla', 'saved-replies', 'assignment', 'team', 'blocklist', 'email', 'branding', 'integrations'].map((p) => `/support-desk/settings/${p}`);
  const teamTabs = ['members', 'requests', 'invitations', 'disabled', 'noaccount'].map((t) => `/support-desk/settings/team?tab=${t}`);
  const extra = [`/support-desk/settings/sla/${ids.sla}`, `/support-desk/settings/agents/${agentId}`, `/support-desk/organizations/${ids.org}`, '/support-desk/settings/saved-replies?new=1'];
  const { context, page } = await contextFor(browser, users.superadmin);
  const problems: string[] = [];
  for (const url of [...settingsPages, ...teamTabs, ...extra]) {
    const response = await page.goto(desk(url));
    if (response!.status() !== 200) problems.push(`${url}: HTTP ${response!.status()}`);
    if ((await page.locator('body').innerText()).includes('translation missing')) problems.push(`${url}: translation missing`);
    // labels above their fields
    const beside = await page.evaluate(() => Array.from(document.querySelectorAll('main label[for]')).flatMap((label) => {
      const field = document.getElementById(label.getAttribute('for') || '') as HTMLElement | null;
      if (!field || !field.matches('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), textarea, select')) return [];
      const shown = field.matches('select') && field.hidden ? document.getElementById(`${field.id}-combobox`) : field;
      if (!shown || (shown as HTMLElement).offsetParent === null || (label as HTMLElement).offsetParent === null) return [];
      if (label.closest('dialog:not([open])')) return [];
      // one-line rows by design (search bars, the SLA holiday row): label beside the field
      if (label.closest('.pos-support-inline-form')) return [];
      const l = label.getBoundingClientRect();
      const f = shown.getBoundingClientRect();
      if (l.width === 0 || f.width === 0) return [];
      return l.bottom <= f.top + 2 ? [] : [`#${field.id}`];
    }));
    if (beside.length) problems.push(`${url}: label not above ${beside.join(', ')}`);
  }
  // the desk's own message, not the browser bubble
  await page.goto(desk('/support-desk/settings/departments'));
  expect(await page.locator('form:has([name=section][value=departments])').evaluate((f: HTMLFormElement) => f.noValidate)).toBe(true);
  await page.click('form:has([name=section][value=departments]) button[type=submit]');
  await expect(page.locator('#dep-name-error')).toBeVisible();
  await expect(page.locator('#dep-name')).toBeFocused();
  await context.close();

  // signed-out pages, and an invite link that does not work (the generic page)
  const anonymous = await browser.newContext();
  const anon = await anonymous.newPage();
  for (const url of ['/support-desk/join', '/support-desk/password', '/support-desk/sign-in', '/support-desk/invites/1?token=nope']) {
    const response = await anon.goto(desk(url));
    if (response!.status() >= 500) problems.push(`${url}: HTTP ${response!.status()}`);
    if ((await anon.locator('body').innerText()).includes('translation missing')) problems.push(`${url}: translation missing`);
  }
  await anonymous.close();
  expect(problems, problems.join('\n')).toEqual([]);
});

// ---------------------------------------------------------------- TIC-4

test('TIC-4 bulk: 201 ids are refused with 422 and nothing changes; an agent assigning to someone else is refused with the ticket named', async ({ browser }) => {
  const created = liquid(fs.readFileSync(path.join(__dirname, 'liquid', 'p0_bulk_tickets.liquid'), 'utf8')
    .split('TICKET_COUNT').join('1').split('OFFSET').join('0').split('LABEL_SUFFIX').join(unique('tic4').replace(/[^a-z0-9]/gi, '').toLowerCase()));
  const first = created.ids[0] as string;
  const priorityBefore = ticketField(first, 'priority');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk'));
  const token = String(await page.getAttribute('input[name=authenticity_token]', 'value'));
  const form = new URLSearchParams();
  form.set('authenticity_token', token);
  form.set('respond', 'json');
  form.append('ids[]', first);
  // 200 more distinct numeric ids
  for (let i = 1; i <= 200; i++) form.append('ids[]', String(900000000 + i));
  form.set('bulk_priority', priorityBefore === 'p0' ? 'p1' : 'p0');
  const response = await page.request.post(desk('/support-desk/tickets/bulk'), { data: form.toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' }, maxRedirects: 0 });
  expect(response.status()).toBe(422);
  const body = await response.json();
  expect(body.ok).toBe(false);
  expect(body.error).toBe('Select at most 200 tickets at a time.');
  await page.waitForTimeout(5000);
  expect(ticketField(first, 'priority'), 'the ticket at position 1 is unchanged').toBe(priorityBefore);
  await context.close();

  // an agent bulk-assigning their ticket to someone else
  const { ticket } = await newTicket('E2E TIC-4 agent');
  expect(ticket.assignee_id).toBe(state().agent_profile_id);
  const adminProfile = profileOf(users.superadmin.email);
  const agent = await contextFor(browser, users.agent);
  await liveReady(agent.page, `/support-desk?view=all_open&layout=list&q=${encodeURIComponent(ticket.subject)}`);
  const agentToken = String(await agent.page.getAttribute('input[name=authenticity_token]', 'value'));
  const status = await agent.page.evaluate(async ({ id, token, assignee }) => {
    const data = new FormData();
    data.set('authenticity_token', token);
    data.set('respond', 'json');
    data.append('ids[]', id);
    data.set('bulk_assignee', assignee);
    const r = await fetch('/support-desk/tickets/bulk', { method: 'POST', body: data, credentials: 'same-origin' });
    return r.status;
  }, { id: ticket.id, token: agentToken, assignee: adminProfile });
  expect(status).toBe(200);
  await expect(agent.page.locator('.pos-toast').filter({ hasText: `could not be changed: #${ticket.number}` })).toBeVisible({ timeout: 60000 });
  expect(ticketField(ticket.id, 'assignee_id')).toBe(state().agent_profile_id);
  await agent.context.close();
});

// ---------------------------------------------------------------- TIC-5

test('TIC-5 queue keyboard: k moves the row focus up, x ticks the row, / focuses the search', async ({ browser }) => {
  await newTicket('E2E TIC-5 one');
  await newTicket('E2E TIC-5 two');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk?view=all_open&layout=list&q=E2E+TIC-5'));
  const rows = page.locator('.pos-support-row:not([hidden])');
  await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(2);
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('j');
  await page.keyboard.press('j');
  await expect(rows.nth(1)).toHaveClass(/pos-support-row-focused/);
  await page.keyboard.press('k');
  await expect(rows.nth(0)).toHaveClass(/pos-support-row-focused/);
  await expect(rows.nth(1)).not.toHaveClass(/pos-support-row-focused/);
  expect(await rows.nth(0).evaluate((row) => row.contains(document.activeElement))).toBe(true);
  await page.keyboard.press('x');
  await expect(rows.nth(0).locator('.pos-support-select')).toBeChecked();
  await expect(rows.nth(1).locator('.pos-support-select')).not.toBeChecked();
  await page.keyboard.press('/');
  await expect(page.locator('[data-support-search]')).toBeFocused();
  // typing "/" in the search does not leave a stray character
  await expect(page.locator('[data-support-search]')).toHaveValue('E2E TIC-5');
  await context.close();
});

// ---------------------------------------------------------------- TIC-6

test('TIC-6 with the Unassigned view open, a ticket assigned from another browser leaves the list without a reload', async ({ browser }) => {
  const { ticket, subject } = await newTicket('E2E TIC-6 live');
  expect(unassign(ticket.id)).toBe(true);
  await expect.poll(() => ticketField(ticket.id, 'assignee_id') || null).toBeNull();
  const admin = await contextFor(browser, users.superadmin);
  await liveReady(admin.page, `/support-desk?view=unassigned&layout=list&q=${encodeURIComponent(subject)}`);
  const row = admin.page.locator('.pos-support-row', { hasText: subject });
  await expect(row).toBeVisible();
  const marker = await admin.page.evaluate(() => { (window as any).__notReloaded = true; return true; });

  const agent = await contextFor(browser, users.agent);
  await agent.page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await choose(agent.page, '#pos-support-side-assignee', state().agent_profile_id);
  await expect.poll(() => ticketField(ticket.id, 'assignee_id'), { timeout: 30000 }).toBe(state().agent_profile_id);

  await expect(row).toHaveCount(0, { timeout: 30000 });
  expect(marker && (await admin.page.evaluate(() => (window as any).__notReloaded === true)), 'the list changed without a reload').toBe(true);
  await agent.context.close();
  await admin.context.close();
});

// ---------------------------------------------------------------- TIC-10

test('TIC-10 a reply written before a newer customer message is refused by the server and not stored, then accepted with acknowledged=1', async ({ browser }) => {
  const { ticket, customer, subject } = await newTicket('E2E TIC-10 guard');
  const ack = await waitForStub((b) => recipients(b).includes(customer) && contentOf(b).includes(String(ticket.number)), 90000);
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  const composer = page.locator('[data-support-composer]');
  const token = String(await composer.locator('input[name=authenticity_token]').getAttribute('value'));
  const seen = String(await composer.locator('input[name=seen_message_id]').getAttribute('value'));
  expect(seen, 'the page records the newest customer message it showed').toBeTruthy();

  const customerCount = () => messages(ticket.id).filter((m) => m.author_type === 'customer').length;
  const countBefore = customerCount();
  await inbound({ from: customer, to: ack.reply_to.email, subject: `Re: ${subject}`, body: `One more thing ${unique('newer')}` });
  await expect.poll(customerCount, { timeout: 90000, intervals: [3000] }).toBe(countBefore + 1);

  const marker = unique('stale-reply');
  const post = (extra: Record<string, string>) => page.request.post(desk(`/support-desk/tickets/${ticket.id}/messages`), {
    form: { authenticity_token: token, body: `Answer ${marker}`, seen_message_id: seen, ...extra },
    maxRedirects: 0,
  });
  const refused = await post({});
  expect(refused.status()).toBe(302);
  await page.waitForTimeout(3000);
  expect(messages(ticket.id).some((m) => String(m.body_text || m.body_html || '').includes(marker)), 'the refused reply is not stored').toBe(false);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await expect(page.locator('body')).toContainText(tr('modules/support/ticket.newer_message_refused'));
  await expect(page.locator('#pos-support-body'), 'the text is kept in the composer').toHaveValue(new RegExp(marker));

  const accepted = await post({ acknowledged: '1' });
  expect(accepted.status()).toBe(302);
  await expect.poll(() => messages(ticket.id).some((m) => String(m.body_text || m.body_html || '').includes(marker)), { timeout: 30000, intervals: [2000] }).toBe(true);
  await waitForStub((b) => contentOf(b).includes(marker));
  await context.close();
});

// ---------------------------------------------------------------- TIC-15

test('TIC-15 organisations and contacts: same domain joins one organisation, free mail none; policy and new domain on the organisation page; merge moves the tickets', async ({ browser }) => {
  const domain = `${unique('acme').toLowerCase()}.example`;
  const domain2 = `${unique('acme2').toLowerCase()}.example`;
  const send = async (from: string, label: string) => {
    const subject = unique(label);
    await inbound({ from, to: 'e2e@support-dev.platformos.com', subject, body: `Hello from ${from}` });
    return waitForTicket(subject);
  };
  const a = await send(`ann@${domain}`, 'E2E TIC-15 a');
  const b = await send(`bob@${domain}`, 'E2E TIC-15 b');
  const free = await send(`${unique('free')}@gmail.com`, 'E2E TIC-15 free');
  await expect.poll(() => contact(a.requester_id)?.organization_id || null, { timeout: 30000 }).not.toBeNull();
  const orgId = contact(a.requester_id).organization_id;
  expect(contact(b.requester_id).organization_id, 'same domain, same organisation').toBe(orgId);
  expect(contact(free.requester_id).organization_id || null, 'free mail creates no organisation').toBeNull();

  const policies = liquid(`{% liquid
  graphql p = 'modules/support/sla_policies/search', limit: 50
  graphql d = 'modules/support/departments/search', inbound_local_part: 'e2e', limit: 1
  assign out = { "policies": null, "department_policy": null }
  assign out.policies = p.records.results
  assign out.department_policy = d.records.results.first.sla_policy_id
  echo out | json | html_safe
%}`);
  const departmentPolicy = policies.department_policy || policies.policies.find((p: any) => p.is_default)?.id;
  const policy = policies.policies.find((p: any) => p.id !== departmentPolicy) || policies.policies[0];

  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/organizations/${orgId}`));
  await expect(page.locator('body')).toContainText(a.subject);
  await expect(page.locator('body')).toContainText(b.subject);
  await page.fill('#org-domains', `${domain}, ${domain2}`);
  await choose(page, '#org-policy', policy.id);
  await page.click('form:has(#org-domains) button[type=submit]');
  await expect(page.locator('body')).toContainText('Saved.');
  await page.reload();
  await expect(page.locator('#org-policy')).toHaveValue(policy.id);
  await expect(page.locator('#org-domains')).toHaveValue(`${domain}, ${domain2}`);

  // a new contact on the added domain joins the organisation and its ticket takes the organisation's policy
  const c = await send(`cy@${domain2}`, 'E2E TIC-15 c');
  await expect.poll(() => contact(c.requester_id)?.organization_id || null, { timeout: 30000 }).toBe(orgId);
  if (policy.id !== departmentPolicy) {
    await expect.poll(() => ticketField(c.id, 'sla_policy_id'), { timeout: 30000 }).toBe(policy.id);
  }

  // merge Ann into Bob from Ann's contact page
  await page.goto(desk(`/support-desk/contacts/${a.requester_id}`));
  await page.fill('#ct-target', `bob@${domain}`);
  await page.click('form:has(#ct-target) button[type=submit]');
  await expect.poll(() => ticketBySubject(a.subject).ticket.requester_id, { timeout: 30000 }).toBe(b.requester_id);
  expect(ticketBySubject(b.subject).ticket.requester_id).toBe(b.requester_id);
  expect(contact(a.requester_id), 'the merged contact is removed').toBeNull();
  await page.goto(desk(`/support-desk/contacts/${b.requester_id}`));
  await expect(page.locator('body')).toContainText(a.subject);
  await expect(page.locator('body')).toContainText(b.subject);
  await context.close();
});

// ---------------------------------------------------------------- SEC-10

const SVG_NS = 'xmlns="http://www.w3.org/2000/svg"';
const unsafeSvgs: [string, string, boolean][] = [
  ['event-handler.svg', `<svg ${SVG_NS} width="10" height="10"><rect width="10" height="10" onload="alert(1)"/></svg>`, false],
  ['namespaced-script.svg', `<svg ${SVG_NS} xmlns:h="http://www.w3.org/1999/xhtml"><h:script>alert(1)</h:script></svg>`, false],
  ['encoded-javascript.svg', `<svg ${SVG_NS} xmlns:xlink="http://www.w3.org/1999/xlink"><a xlink:href="&#106;avascript:alert(1)"><rect width="10" height="10"/></a></svg>`, false],
  ['protocol-relative.svg', `<svg ${SVG_NS}><image href="//evil.example/x.png" width="10" height="10"/></svg>`, false],
  ['import.svg', `<svg ${SVG_NS}><style>@import url(https://evil.example/x.css);</style><rect width="10" height="10"/></svg>`, false],
  // the four files of the open defect
  ['non-ascii-prefix.svg', `<svg ${SVG_NS} xmlns:é="http://www.w3.org/1999/xhtml"><é:script>alert(1)</é:script></svg>`, true],
  ['css-escaped-import.svg', `<svg ${SVG_NS}><style>@\\69mport "https://evil.example/x.css";</style><rect width="10" height="10"/></svg>`, true],
  ['css-escaped-url.svg', `<svg ${SVG_NS}><rect width="10" height="10" style="fill: u\\72l(https://evil.example/x.svg#a)"/></svg>`, true],
  ['image-set.svg', `<svg ${SVG_NS}><style>svg { background-image: image-set('https://evil.example/x.png' 1x); }</style><rect width="10" height="10"/></svg>`, true],
];
const safeSvg = `<svg ${SVG_NS} width="64" height="16" viewBox="0 0 64 16"><defs><linearGradient id="g"><stop offset="0" stop-color="#1d4f91"/><stop offset="1" stop-color="#3b82f6"/></linearGradient><rect id="r" width="64" height="16"/></defs><use href="#r" fill="url(#g)"/><text x="2" y="12" font-size="10">A &amp; B</text></svg>`;

test('SEC-10 branding SVG uploads: scripts, handlers, encoded links and external loads are refused through the upload form; a plain SVG is accepted', async ({ browser }) => {
  test.setTimeout(420_000);
  const original = brandingOverride();
  const { context, page } = await contextFor(browser, users.superadmin);
  const unsafeMessage = 'This SVG contains scripts, event handlers or external links, which are not allowed.';
  const upload = async (name: string, svg: string) => {
    await page.goto(desk('/support-desk/settings/branding'));
    await page.setInputFiles('#br-logo-file', { name, mimeType: 'image/svg+xml', buffer: Buffer.from(svg, 'utf8') });
    await expect(page.locator('[data-support-brand-chosen="logo_url"]')).toContainText(name);
    await page.locator('form:has(#br-use-host) button[type=submit]').click();
    // the form posts and comes back to this page with the desk's answer
    await expect(page.locator('body')).toContainText(new RegExp(`${unsafeMessage.slice(0, 30)}|Saved\\.|That file type`), { timeout: 60000 });
    return page.locator('body');
  };
  const accepted: string[] = [];
  try {
    for (const [name, svg, defect] of unsafeSvgs) {
      const body = await upload(name, svg);
      const refused = (await body.innerText()).includes(unsafeMessage);
      const stored = brandingOverride()?.logo_url || '';
      if (!refused || stored !== (original?.logo_url || '')) {
        accepted.push(`${name}${defect ? ' (open defect)' : ''}`);
        restoreBrandingOverride(original);
      }
    }
    const body = await upload('plain.svg', safeSvg);
    await expect(body).toContainText('Saved.');
    await expect(page.locator('#br-logo')).toHaveValue(/^https:\/\/\S+logo\.svg$/);
  } finally {
    restoreBrandingOverride(original);
    await context.close();
  }
  // DEFECT: (open, Project 28) the SVG check still accepts a script with a non-ASCII
  // namespace prefix and CSS-escaped or image-set() external loads.
  expect(accepted, `accepted unsafe SVGs:\n${accepted.join('\n')}`).toEqual([]);
});

// ---------------------------------------------------------------- A11Y-1

for (const scheme of ['light', 'dark'] as const) {
  test(`A11Y-1 pages built after the last axe pass have no serious or critical violations (${scheme})`, async ({ browser }) => {
    test.setTimeout(360_000);
    const { ticket } = await newTicket('E2E A11Y-1');
    const problems: string[] = [];
    const audit = async (page: Page, label: string, include?: string) => {
      let builder = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
      if (include) builder = builder.include(include);
      const results = await builder.analyze();
      for (const v of results.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical')) {
        problems.push(`${label}: ${v.id} (${v.impact}) × ${v.nodes.length}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
      }
    };
    const sla = liquid(`{% liquid
  graphql p = 'modules/support/sla_policies/search', limit: 1
  assign out = { "id": null }
  assign out.id = p.records.results.first.id
  echo out | json | html_safe
%}`).id;

    const { context, page } = await contextFor(browser, users.superadmin, { colorScheme: scheme });
    for (const url of ['/support-desk/settings/categories', `/support-desk/settings/sla/${sla}`, ...['members', 'requests', 'invitations', 'disabled', 'noaccount'].map((t) => `/support-desk/settings/team?tab=${t}`), '/support-desk/settings/saved-replies?new=1']) {
      await page.goto(desk(url));
      await audit(page, url);
    }
    await page.goto(desk('/support-desk/settings/sla'));
    await page.locator('a.pos-button-primary[data-support-sla-new]').click();
    await expect(page.locator('#sla-new')).toBeVisible();
    await audit(page, 'New policy dialog');
    await page.goto(desk('/support-desk/settings/team'));
    await page.locator('#tm-add-open').click();
    await expect(page.locator('#tm-add-panel')).toBeVisible();
    await audit(page, 'Add or invite panel');
    await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    const addNote = page.locator('[data-support-part-add="note"]');
    if (await addNote.isVisible()) await addNote.click();
    await expect(page.locator('#pos-support-note')).toBeVisible();
    await expect(page.locator('#pos-support-body')).toBeVisible();
    await audit(page, 'composer with reply and note');
    await context.close();

    // signed out: join; signed-in non-member: the request-sent page
    const anonymous = await browser.newContext({ colorScheme: scheme });
    const anon = await anonymous.newPage();
    await anon.goto(desk('/support-desk/join'));
    await audit(anon, '/support-desk/join');
    await anonymous.close();

    const email = `${unique('asker')}@e2e.example`;
    const outsider = createHostUser(email, []);
    const profileId = profileOf(email);
    liquid(`{% liquid
  assign at = 'now' | to_time | strftime: '%Y-%m-%dT%H:%M:%SZ'
  graphql _ = 'modules/user/profiles/mark_email_verified', id: '${profileId}', email_verified_at: at
  echo '{}'
%}`);
    const asker = await browser.newContext({ colorScheme: scheme });
    const askerPage = await asker.newPage();
    try {
      await signIn(askerPage, outsider);
      await askerPage.goto(desk('/support-desk'));
      await askerPage.fill('#ra-note', 'E2E A11Y-1 request');
      await askerPage.locator('form[action="/support-desk/request-access"] button[type=submit]').click();
      await expect(askerPage).toHaveURL(/\/support-desk\/request-access$/);
      await audit(askerPage, 'request sent page');
    } finally {
      liquid(`{% liquid
  graphql r = 'modules/support/access_requests/search', profile_id: '${profileId}', limit: 5
  assign values = { "state": "declined" }
  function props = 'modules/support/helpers/props', values: values
  for row in r.records.results
    graphql _ = 'modules/support/records/update', id: row.id, properties: props
  endfor
  echo '{}'
%}`);
      await asker.close();
    }
    expect(problems, problems.join('\n')).toEqual([]);
  });
}

// ---------------------------------------------------------------- PERF-2

test('PERF-2 server render times: queue list and board, a 30+ message ticket and Settings → Team under 0.5 s median x-runtime; redirects stay light', async ({ browser }) => {
  test.setTimeout(420_000);
  // one long thread, reused across runs
  const label = 'E2E PERF-2 long thread';
  let long = ticketBySubject(label).ticket;
  if (!long) {
    await inbound({ from: `${unique('customer')}@e2e.example`, to: 'e2e@support-dev.platformos.com', subject: label, body: 'A long conversation.' });
    long = await waitForTicket(label);
  }
  while (messages(long.id).length < 32) {
    liquid(`{% liquid
  function t = 'modules/support/queries/tickets/find', id: '${long.id}', number: null, member: null
  assign actor = { "type": "system", "id": null, "member": null }
  assign none = []
  for i in (1..10)
    assign body = '<p>PERF-2 note ' | append: i | append: '</p>'
    function _ = 'modules/support/commands/messages/create_note', ticket: t, body_html: body, mentioned_ids: none, actor: actor, sent_with_id: null
  endfor
  echo '{}'
%}`);
  }
  const attachment = liquid(`{% liquid
  graphql r = 'modules/support/attachments/search', limit: 1
  assign out = { "id": null }
  assign out.id = r.records.results.first.id
  echo out | json | html_safe
%}`).id;

  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk('/support-desk?view=all_open&layout=list'));
  const token = String(await page.getAttribute('input[name=authenticity_token]', 'value'));
  const runtime = async (url: string, opts: { post?: Record<string, string> } = {}) => {
    const response = opts.post
      ? await page.request.post(desk(url), { form: { authenticity_token: token, ...opts.post }, maxRedirects: 0 })
      : await page.request.get(desk(url), { maxRedirects: 0 });
    return { status: response.status(), seconds: Number(response.headers()['x-runtime']) };
  };
  const targets: [string, string, { post?: Record<string, string> }, number][] = [
    ['queue (list)', '/support-desk?view=all_open&layout=list', {}, 200],
    ['queue (board)', '/support-desk/board', {}, 200],
    [`ticket with ${messages(long.id).length} messages`, `/support-desk/tickets/${long.id}`, {}, 200],
    ['Settings → Team', '/support-desk/settings/team', {}, 200],
    ['rail toggle (redirect)', '/support-desk/rail', { post: { rail: 'expanded', redirect_to: '/support-desk' } }, 302],
  ];
  if (attachment) targets.push(['attachment (redirect)', `/support-desk/attachments/${attachment}`, {}, 302]);
  const report: string[] = [];
  const slow: string[] = [];
  for (const [name, url, opts, status] of targets) {
    const samples: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await runtime(url, opts);
      expect(r.status, `${name} status`).toBe(status);
      expect(Number.isFinite(r.seconds), `${name} has x-runtime`).toBe(true);
      samples.push(r.seconds);
    }
    const m = median(samples);
    report.push(`${name}: median ${m.toFixed(3)} s [${samples.map((s) => s.toFixed(3)).join(', ')}]`);
    if (m >= 0.5) slow.push(`${name}: ${m.toFixed(3)} s`);
  }
  console.log(`PERF-2 x-runtime\n${report.join('\n')}`);
  await context.close();
  // DEFECT: on support-dev (7 Dec 2026) the queue list (~0.66 s), board (~0.80 s), a 32-message
  // ticket (~0.57 s) and Settings → Team (~0.71 s) render over the plan's 0.5 s; redirects are ~0.1 s.
  expect(slow, `median x-runtime at or over 0.5 s:\n${slow.join('\n')}`).toEqual([]);
});
