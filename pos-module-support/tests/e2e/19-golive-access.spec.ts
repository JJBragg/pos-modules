// Go-live plan (tests/e2e/TEST-PLAN.md): onboarding and access (ONB-4 … ONB-8),
// roles and permissions (ROL-1 … ROL-4) and security (SEC-2, SEC-3, SEC-5,
// SEC-12). Throwaway people are *@e2e.example; members created here serve
// only the quiet "testfixtures" department (or none) so they never take E2E
// tickets, and they are disabled again at the end of each test.
import { test, expect, Browser, Page } from '@playwright/test';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { BASE, choose, contentOf, contextFor, createHostUser, desk, inbound, liquid, newTicket, recipients, signIn, stubBodies, ticketField, unique, users, waitForStub, waitForTicket } from './helpers';

const state = () => JSON.parse(fs.readFileSync(path.join(__dirname, '.state.json'), 'utf8'));
const HOST = new URL(BASE).host;
const NO_ACCESS = "You don't have access to Support";

// ---------- data helpers (Liquid on the instance) ----------

const departmentId = (localPart: string): string => liquid(`{% liquid
  graphql d = 'modules/support/departments/search', inbound_local_part: '${localPart}', limit: 1
  assign out = { "id": null }
  assign out.id = d.records.results.first.id
  echo out | json | html_safe
%}`).id;

const profileOf = (email: string): any => liquid(`{% liquid
  function u = 'modules/user/queries/user/find', email: '${email}', id: null, with_token: false, expires_in: null
  assign out = { "profile": null }
  if u
    function p = 'modules/user/queries/profiles/find', user_id: u.id, id: null, uuid: null, first_name: null, last_name: null
    assign out.profile = p
  endif
  echo out | json | html_safe
%}`).profile;

const userExists = (email: string): boolean => liquid(`{% liquid
  function u = 'modules/user/queries/user/find', email: '${email}', id: null, with_token: false, expires_in: null
  assign out = { "found": false }
  if u
    assign out.found = true
  endif
  echo out | json | html_safe
%}`).found;

const memberOf = (profileId: string): any => liquid(`{% liquid
  function m = 'modules/support/queries/team_members/find', profile_id: '${profileId}'
  assign out = { "m": null }
  assign out.m = m
  echo out | json | html_safe
%}`).m;

// a membership created directly (as an approved invite would leave it)
function addMember(email: string, role: string, departmentIds: string[], memberState = 'active'): any {
  const profileId = profileOf(email).id;
  liquid(`{% liquid
  assign object = { "role": "${role}", "state": "${memberState}", "source": "invite", "max_open": 1000 }
  assign object.profile_id = '${profileId}'
  assign object.department_ids = '${JSON.stringify(departmentIds)}' | parse_json
  function r = 'modules/support/commands/team_members/create', object: object
  echo '{}'
%}`);
  return memberOf(profileId);
}

function setMember(memberId: string, values: Record<string, unknown>) {
  liquid(`{% liquid
  assign values = '${JSON.stringify(values)}' | parse_json
  function props = 'modules/support/helpers/props', values: values
  graphql _ = 'modules/support/records/update', id: '${memberId}', properties: props
  function _ = 'modules/support/commands/team_members/forget'
  echo '{}'
%}`);
}

const disable = (...members: (any | null | undefined)[]) => {
  for (const m of members) if (m?.id) setMember(m.id, { state: 'disabled' });
};

// invites an address through the desk's own command, as the given admin (a
// throwaway admin, so the 50-an-hour invite limit of the real admin is not used up)
function inviteByCommand(adminEmail: string, email: string, role: string, departmentIds: string[]) {
  return liquid(`{% liquid
  function u = 'modules/user/queries/user/find', email: '${adminEmail}', id: null, with_token: false, expires_in: null
  function p = 'modules/user/queries/profiles/find', user_id: u.id, id: null, uuid: null, first_name: null, last_name: null
  function m = 'modules/support/queries/team_members/find', profile_id: p.id
  assign actor = { "id": null, "member": null }
  assign actor.id = p.id
  assign actor.member = m
  assign deps = '${JSON.stringify(departmentIds)}' | parse_json
  function r = 'modules/support/commands/team/invite', email: '${email}', role: '${role}', department_ids: deps, actor: actor
  assign out = { "valid": null, "error": null }
  assign out.valid = r.valid
  assign out.error = r.error
  echo out | json | html_safe
%}`);
}

const inviteOf = (email: string): any => liquid(`{% liquid
  graphql r = 'modules/support/team_invites/search', email: '${email}', limit: 1
  assign out = { "i": null }
  assign out.i = r.records.results.first
  echo out | json | html_safe
%}`).i;

const requestsOf = (profileId: string): any[] => liquid(`{% liquid
  graphql r = 'modules/support/access_requests/search', profile_id: '${profileId}', limit: 10
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];

const events = (eventType: string, limit = 30): any[] => liquid(`{% liquid
  graphql r = 'modules/support/ticket_events/search', event_type: '${eventType}', limit: ${limit}
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];

const ticketEvents = (ticketId: string): any[] => liquid(`{% liquid
  graphql r = 'modules/support/ticket_events/search', ticket_id: '${ticketId}', limit: 50
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];

const contact = (id: string): any => liquid(`{% liquid
  function c = 'modules/support/queries/contacts/find', id: '${id}'
  assign out = { "c": null }
  assign out.c = c
  echo out | json | html_safe
%}`).c;

const messagesOf = (ticketId: string): any[] => liquid(`{% liquid
  graphql r = 'modules/support/messages/search', ticket_id: '${ticketId}', limit: 50
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];

const attachmentsOf = (ticketId: string): any[] => liquid(`{% liquid
  graphql r = 'modules/support/attachments/search', ticket_id: '${ticketId}', limit: 20
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];

// moves a ticket to another department and unassigns it (system actor)
function moveTicket(ticketId: string, toDepartment: string) {
  liquid(`{% liquid
  assign actor = { "type": "system", "id": null, "member": null }
  function t = 'modules/support/queries/tickets/find', id: '${ticketId}', number: null, member: null
  assign fields = { "department_id": "${toDepartment}" }
  function r = 'modules/support/commands/tickets/update_fields', ticket: t, fields: fields, actor: actor
  function t = 'modules/support/queries/tickets/find', id: '${ticketId}', number: null, member: null
  function _ = 'modules/support/commands/tickets/assign', ticket: t, assignee_id: null, reason: 'e2e', actor: actor
  echo '{}'
%}`);
}

function assignTo(ticketId: string, profileId: string) {
  const r = liquid(`{% liquid
  assign actor = { "type": "system", "id": null, "member": null }
  function t = 'modules/support/queries/tickets/find', id: '${ticketId}', number: null, member: null
  function r = 'modules/support/commands/tickets/assign', ticket: t, assignee_id: '${profileId}', reason: 'e2e', actor: actor
  assign out = { "valid": null, "errors": null }
  assign out.valid = r.valid
  assign out.errors = r.errors
  echo out | json | html_safe
%}`);
  expect(r.valid, JSON.stringify(r.errors)).toBe(true);
}

// ---------- browser helpers ----------

const tokenOf = (page: Page) => page.locator('input[name=authenticity_token]').first().inputValue();

// a form post from the signed-in page, with its own valid token unless one is given
async function post(page: Page, url: string, form: Record<string, string>, token?: string) {
  const authenticity_token = token ?? (await tokenOf(page));
  return page.request.post(desk(url), { form: { authenticity_token, ...form }, maxRedirects: 0 });
}

// a raw urlencoded body, for repeated keys and array/hash names
async function postRaw(page: Page, url: string, body: string) {
  return page.request.post(desk(url), { data: body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, maxRedirects: 0 });
}

const enc = (pairs: [string, string][]) => pairs.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

async function anonymous(browser: Browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept());
  return { context, page };
}

const linkIn = (body: any, pattern: RegExp): string => {
  const match = contentOf(body).replace(/&amp;/g, '&').match(pattern);
  if (!match) throw new Error(`no link matching ${pattern} in the email`);
  return match[0];
};
const INVITE_LINK = /https?:\/\/[^\s"'<>]+\/support-desk\/invites\/[^\s"'<>]+/;
const VERIFY_LINK = /https?:\/\/[^\s"'<>]+\/support-desk\/join\/verify\?token=[^\s"'<>]+/;
const RESET_LINK = /https?:\/\/[^\s"'<>]+\/support-desk\/password\/new\?token=[^\s"'<>]+/;
const mailsTo = (email: string) => stubBodies().filter((b) => recipients(b).includes(email.toLowerCase()));

// RFC 6238 TOTP (SHA-1, 6 digits, 30 s) from a base32 secret
function totp(secret: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = secret.replace(/=+$/, '').toUpperCase().split('').map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

// turns two-factor authentication on for an account; returns its TOTP secret
function enableTotp(email: string): { secret: string; current: string } {
  return liquid(`{% liquid
  function u = 'modules/user/queries/user/find', email: '${email}', id: null, with_token: false, expires_in: null
  function p = 'modules/user/queries/profiles/find', user_id: u.id, id: null, uuid: null, first_name: null, last_name: null
  assign object = { "otp_configured": true }
  assign object.id = p.id
  function _ = 'modules/user/commands/profiles/mark_otp', object: object
  function otp = 'modules/user/queries/user/otp', email: '${email}', name: null
  assign out = { "secret": null, "current": null }
  assign out.secret = otp.otp.secret
  assign out.current = otp.otp.current_code
  echo out | json | html_safe
%}`);
}

// ---------- shared throwaway admin (actor of command-made invites) ----------

let inviter = { email: '', password: '' };
let inviterMember: any = null;
let fixtures = '';
test.beforeAll(() => {
  fixtures = departmentId('testfixtures');
  inviter = createHostUser(`${unique('inviter')}@e2e.example`, []);
  inviterMember = addMember(inviter.email, 'admin', []);
});
test.afterAll(() => disable(inviterMember));

// =====================================================================
// ONB — onboarding and access
// =====================================================================

test('ONB-4 an unconfirmed address cannot ask; one pending request per person; admins are alerted; a declined requester is emailed and still has no access', async ({ browser }) => {
  const email = `${unique('decline')}@e2e.example`;
  const name = unique('E2E Decline');
  const password = 'Decline-password-2026';
  const { context, page } = await anonymous(browser);
  await page.goto(desk('/support-desk/sign-in'));
  await page.click('a[href="/support-desk/join"]');
  await page.fill('#pos-support-join-name', name);
  await page.fill('#pos-support-join-email', email);
  await page.fill('#pos-support-join-password', password);
  await page.fill('#pos-support-join-confirm', password);
  await page.click('form[action="/support-desk/join"] button[type=submit]');
  await expect(page.locator('.pos-support-callout[role=status]')).toBeVisible();
  const confirmation = await waitForStub((b) => recipients(b).includes(email) && contentOf(b).includes('/support-desk/join/verify'));

  // signed in before confirming: no request can be sent
  await signIn(page, { email, password });
  await page.goto(desk('/support-desk'));
  await expect(page.locator('form[action="/support-desk/join/resend"]')).toBeVisible();
  await expect(page.locator('.pos-support-gate-signout-who')).toContainText(email);
  const early = await post(page, '/support-desk/request-access', { note: 'too early' });
  expect(early.status()).toBeLessThan(500);
  expect(await early.text()).toContain('Confirm your email address before asking for access.');
  const profileId = profileOf(email).id;
  expect(requestsOf(profileId)).toEqual([]);

  // confirm, then ask
  await page.goto(linkIn(confirmation, VERIFY_LINK));
  await page.fill('#ra-note', 'E2E: please decline me');
  await page.click('form[action="/support-desk/request-access"] button[type=submit]');
  await expect(page.locator('.pos-support-gate h1')).toHaveText('Request sent');
  await expect(page.locator('.pos-support-gate-signout-who')).toContainText(email);

  // the support admins get "… asks for access to Support"
  const alert = await waitForStub((b) => recipients(b).includes(users.superadmin.email.toLowerCase()) && JSON.stringify(b).includes(`${name} asks for access to Support`));
  expect(contentOf(alert)).toContain(email);

  // a second request while one waits is refused
  const again = await post(page, '/support-desk/request-access', { note: 'again' });
  expect(await again.text()).toContain('Your request is waiting for an admin.');
  expect(requestsOf(profileId).filter((r) => r.state === 'pending').length).toBe(1);

  // the admin declines it from the Access requests tab
  const admin = await contextFor(browser, users.superadmin);
  await admin.page.goto(desk(`/support-desk/settings/team?tab=requests&q=${encodeURIComponent(email)}`));
  const row = admin.page.locator('tr[data-support-request]', { hasText: email });
  await expect(row).toContainText('E2E: please decline me');
  await row.locator('button[value=decline]').click();
  await expect(admin.page.locator('tr[data-support-request]', { hasText: email })).toHaveCount(0);
  await admin.context.close();

  await expect.poll(() => requestsOf(profileId)[0]?.state, { timeout: 20000 }).toBe('declined');
  await waitForStub((b) => recipients(b).includes(email) && JSON.stringify(b).includes('was declined'));
  const response = await page.goto(desk('/support-desk'));
  expect(response!.status()).toBe(403);
  await expect(page.locator('h1')).toContainText(NO_ACCESS);
  await expect(page.locator('.pos-support-queue')).toHaveCount(0);
  expect(memberOf(profileId)).toBeNull();
  // and a new request within a day of the decline is refused
  const retry = await post(page, '/support-desk/request-access', { note: 'once more' });
  expect(await retry.text()).toContain('Your last request was declined less than a day ago.');

  // Sign out works for a non-member
  await page.goto(desk('/support-desk'));
  await page.click('.pos-support-gate-signout button');
  await expect(page).toHaveURL(/\/support-desk\/sign-in/);
  await context.close();
});

test('ONB-4 joining with an address that already has an account shows the same page and emails a reset link instead', async ({ browser }) => {
  const existing = createHostUser(`${unique('existing')}@e2e.example`, []);
  const { context, page } = await anonymous(browser);
  await page.goto(desk('/support-desk/join'));
  await page.fill('#pos-support-join-name', 'Already Here');
  await page.fill('#pos-support-join-email', existing.email.toUpperCase());
  await page.fill('#pos-support-join-password', 'Another-password-2026');
  await page.fill('#pos-support-join-confirm', 'Another-password-2026');
  await page.click('form[action="/support-desk/join"] button[type=submit]');
  await expect(page.locator('h1')).toHaveText('Check your email');
  await expect(page.locator('.pos-support-callout[role=status]')).toBeVisible();
  const mail = await waitForStub((b) => recipients(b).includes(existing.email) && contentOf(b).includes('/support-desk/password/new'));
  expect(linkIn(mail, RESET_LINK)).toBeTruthy();
  expect(mailsTo(existing.email).some((b) => contentOf(b).includes('/support-desk/join/verify'))).toBe(false);
  // the old password still signs in: nothing was changed on the account
  await signIn(page, existing);
  await expect(page.locator('h1')).toContainText(NO_ACCESS);
  await context.close();
});

test('ONB-5 Resend issues a new link and kills the old one; Revoke closes the invite and disables the membership; closed invites cannot be resent; a used link offers sign-in', async ({ browser }) => {
  const a = `${unique('invite-a')}@e2e.example`;
  const b = `${unique('invite-b')}@e2e.example`;
  expect(inviteByCommand(inviter.email, a, 'agent', [fixtures]).valid).toBe(true);
  expect(inviteByCommand(inviter.email, b, 'agent', [fixtures]).valid).toBe(true);
  const firstA = linkIn(await waitForStub((m) => recipients(m).includes(a) && INVITE_LINK.test(contentOf(m))), INVITE_LINK);
  const linkB = linkIn(await waitForStub((m) => recipients(m).includes(b) && INVITE_LINK.test(contentOf(m))), INVITE_LINK);
  const profileA = profileOf(a).id;
  const profileB = profileOf(b).id;
  try {
    const admin = await contextFor(browser, users.superadmin);
    // invited people are listed only on the Open invitations tab
    await admin.page.goto(desk(`/support-desk/settings/team?tab=members&q=${encodeURIComponent(a)}`));
    await expect(admin.page.locator('[data-support-team-list] tbody tr', { hasText: a })).toHaveCount(0);
    await admin.page.goto(desk(`/support-desk/settings/team?tab=invitations&q=${encodeURIComponent(a)}`));
    const rowA = admin.page.locator('tr[data-support-invite]', { hasText: a });
    await expect(rowA.locator('.pos-support-badge')).toContainText(/^Expires/);
    await rowA.locator('button[value=resend]').click();
    await expect(admin.page.locator('body')).toContainText('Invitation sent again.');
    const resent = await waitForStub((m) => recipients(m).includes(a) && INVITE_LINK.test(contentOf(m)) && linkIn(m, INVITE_LINK) !== firstA);
    const secondA = linkIn(resent, INVITE_LINK);

    await admin.page.goto(desk(`/support-desk/settings/team?tab=invitations&q=${encodeURIComponent(b)}`));
    const rowB = admin.page.locator('tr[data-support-invite]', { hasText: b });
    const inviteB = await rowB.getAttribute('data-support-invite');
    await rowB.locator('button[value=revoke]').click();
    await expect(admin.page.locator('body')).toContainText('Invitation revoked.');
    await expect(admin.page.locator('tr[data-support-invite]', { hasText: b })).toHaveCount(0);
    expect(inviteOf(b).revoked_at).toBeTruthy();
    expect(memberOf(profileB).state).toBe('disabled');

    // Resend on the revoked invite (a crafted post) is refused and sends nothing
    const mailsBefore = mailsTo(b).length;
    await admin.page.goto(desk('/support-desk/settings/team?tab=invitations'));
    const refused = await post(admin.page, '/support-desk/settings/team', { op: 'resend', invite_id: inviteB!, tab: 'invitations' });
    expect(refused.status()).toBe(302);
    await admin.page.goto(desk('/support-desk/settings/team?tab=invitations'));
    await expect(admin.page.locator('body')).toContainText('This invitation was already accepted or revoked.');
    expect(inviteOf(b).revoked_at).toBeTruthy();
    await new Promise((r) => setTimeout(r, 3000));
    expect(mailsTo(b).length).toBe(mailsBefore);
    await admin.context.close();

    const { context, page } = await anonymous(browser);
    // old link after Resend, revoked link, wrong token: the same generic page
    for (const link of [firstA, linkB, secondA.replace(/token=[^&]+/, 'token=wrong-token-123')]) {
      await page.goto(link);
      await expect(page.locator('#inv-title'), link).toHaveText('This invitation link is no longer valid');
      await expect(page.locator('#inv-password')).toHaveCount(0);
    }
    // the new link works: set a password, land in the desk, no host roles
    await page.goto(secondA);
    await page.fill('#inv-name', 'E2E Invitee');
    await page.fill('#inv-password', 'Invitee-password-2026');
    await Promise.all([page.waitForURL(/\/support-desk(\?|$|\/(?!invites))/), page.click('form[action^="/support-desk/invites/"] button[type=submit]')]);
    await expect(page.locator('.pos-support-queue')).toBeVisible();
    expect(profileOf(a).roles || []).toEqual([]);
    expect(memberOf(profileA).state).toBe('active');
    // a used link (right token) offers sign-in; a wrong token learns nothing
    await page.goto(secondA);
    await expect(page.locator('#inv-title')).toHaveText('This invitation has already been used');
    await page.goto(secondA.replace(/token=[^&]+/, 'token=wrong-token-123'));
    await expect(page.locator('#inv-title')).toHaveText('This invitation link is no longer valid');
    await context.close();

    // Resend on an accepted invite is refused too
    const admin2 = await contextFor(browser, users.superadmin);
    await admin2.page.goto(desk('/support-desk/settings/team?tab=invitations'));
    const before = mailsTo(a).length;
    await post(admin2.page, '/support-desk/settings/team', { op: 'resend', invite_id: inviteOf(a).id, tab: 'invitations' });
    await admin2.page.goto(desk('/support-desk/settings/team?tab=invitations'));
    await expect(admin2.page.locator('body')).toContainText('This invitation was already accepted or revoked.');
    await new Promise((r) => setTimeout(r, 3000));
    expect(mailsTo(a).length).toBe(before);
    await admin2.context.close();
  } finally {
    disable(memberOf(profileA), memberOf(profileB));
  }
});

test('ONB-5 an invite for an existing account is accepted only by its owner while signed in, and changes nothing on the account', async ({ browser }) => {
  const owner = createHostUser(`${unique('owner')}@e2e.example`, []);
  const other = createHostUser(`${unique('other')}@e2e.example`, []);
  expect(inviteByCommand(inviter.email, owner.email, 'agent', [fixtures]).valid).toBe(true);
  const link = linkIn(await waitForStub((m) => recipients(m).includes(owner.email) && INVITE_LINK.test(contentOf(m))), INVITE_LINK);
  const profileId = profileOf(owner.email).id;
  const before = profileOf(owner.email);
  try {
    expect(memberOf(profileId).state).toBe('invited');

    // signed out: the link alone cannot accept
    const anon = await anonymous(browser);
    await anon.page.goto(link);
    await expect(anon.page.locator('.pos-support-gate')).toContainText('Sign in to that account to accept it');
    await expect(anon.page.locator('form[action^="/support-desk/invites/"]')).toHaveCount(0);
    // a crafted post with a valid (signed-out) token, taken from the sign-in page
    await anon.page.goto(desk('/support-desk/sign-in'));
    const signedOutPost = await post(anon.page, new URL(link).pathname, { token: new URL(link).searchParams.get('token')! });
    expect(signedOutPost.status()).toBe(422);
    expect(memberOf(profileId).state).toBe('invited');
    await anon.context.close();

    // signed in as another account: told to switch, and a crafted post is refused
    const wrong = await contextFor(browser, other);
    await wrong.page.goto(link);
    await expect(wrong.page.locator('.pos-support-gate')).toContainText(`You're signed in as ${other.email}`);
    const wrongPost = await post(wrong.page, new URL(link).pathname, { token: new URL(link).searchParams.get('token')! });
    expect(wrongPost.status()).toBe(422);
    expect(memberOf(profileId).state).toBe('invited');
    expect(memberOf(profileOf(other.email).id)).toBeNull();
    await wrong.context.close();

    // the owner, signed in, is still only invited until they accept
    const mine = await contextFor(browser, owner);
    await mine.page.goto(desk('/support-desk'));
    await expect(mine.page.locator('.pos-support-gate')).toContainText("You've been invited.");
    await mine.page.goto(link);
    await Promise.all([mine.page.waitForURL(/\/support-desk(\?|$)/), mine.page.click('form[action^="/support-desk/invites/"] button[type=submit]')]);
    await expect(mine.page.locator('.pos-support-queue')).toBeVisible();
    expect(memberOf(profileId).state).toBe('active');
    const after = profileOf(owner.email);
    expect(after.email).toBe(before.email);
    expect(after.roles || []).toEqual(before.roles || []);
    expect(after.name).toBe(before.name);
    await mine.context.close();
  } finally {
    disable(memberOf(profileId));
  }
});

test('ONB-6 a disabled agent is refused on the next request, their open ticket goes to another agent, and invites cannot bring them back', async ({ browser }) => {
  const agent = createHostUser(`${unique('leaver')}@e2e.example`, []);
  const department = state().department_id;
  const member = addMember(agent.email, 'agent', [department]);
  const { ticket } = await newTicket('E2E offboard');
  const leaverId = member.profile_id;
  const invitedEmail = `${unique('invited-leaver')}@e2e.example`;
  let invited: any = null;
  try {
    assignTo(ticket.id, leaverId);
    expect(ticketField(ticket.id, 'assignee_id')).toBe(leaverId);

    const leaver = await contextFor(browser, agent);
    await leaver.page.goto(desk('/support-desk'));
    await expect(leaver.page.locator('.pos-support-queue')).toBeVisible();

    const admin = await contextFor(browser, users.superadmin);
    await admin.page.goto(desk(`/support-desk/settings/team?tab=members&edit=${member.id}#tm-edit-section`));
    await choose(admin.page, '#tm-state', 'disabled');
    await admin.page.click('#tm-edit-section button[type=submit]');
    await expect.poll(() => memberOf(leaverId).state, { timeout: 20000 }).toBe('disabled');

    // the agent's next request is refused, and the ticket is no longer shown
    const response = await leaver.page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    expect(response!.status()).toBe(403);
    await expect(leaver.page.locator('.pos-support-gate')).toContainText('Your access to Support has been turned off.');
    await expect(leaver.page.locator('body')).not.toContainText(ticket.subject);

    // their open ticket is re-assigned least-loaded in the background
    await expect.poll(() => ticketField(ticket.id, 'assignee_id'), { timeout: 120000, intervals: [3000] }).not.toBe(leaverId);
    expect(ticketField(ticket.id, 'assignee_id')).toBeTruthy();
    expect(JSON.stringify(ticketEvents(ticket.id))).toContain('previous assignee disabled');

    // Team: on the Disabled tab; audit row written
    await admin.page.goto(desk(`/support-desk/settings/team?tab=disabled&q=${encodeURIComponent(agent.email)}`));
    await expect(admin.page.locator('[data-support-team-list] tbody')).toContainText(agent.email);
    expect(events('team_disabled').some((e) => e.to_value === leaverId)).toBe(true);

    // an invited member disabled before accepting: the invite is revoked and the link no longer works
    expect(inviteByCommand(inviter.email, invitedEmail, 'agent', [fixtures]).valid).toBe(true);
    const link = linkIn(await waitForStub((m) => recipients(m).includes(invitedEmail) && INVITE_LINK.test(contentOf(m))), INVITE_LINK);
    invited = memberOf(profileOf(invitedEmail).id);
    await admin.page.goto(desk(`/support-desk/settings/team?tab=invitations&edit=${invited.id}#tm-edit-section`));
    await choose(admin.page, '#tm-state', 'disabled');
    await admin.page.click('#tm-edit-section button[type=submit]');
    await expect.poll(() => memberOf(invited.profile_id).state, { timeout: 20000 }).toBe('disabled');
    expect(inviteOf(invitedEmail).revoked_at).toBeTruthy();
    await admin.context.close();
    const anon = await anonymous(browser);
    await anon.page.goto(link);
    await expect(anon.page.locator('#inv-title')).toHaveText('This invitation link is no longer valid');
    await anon.context.close();
    expect(memberOf(invited.profile_id).state).toBe('disabled');
    await leaver.context.close();
  } finally {
    disable(memberOf(leaverId), invited);
  }
});

test('ONB-6 a host superadmin whose membership is disabled is not given a new one on sign-in', async ({ browser }) => {
  const boss = createHostUser(`${unique('superadmin-off')}@e2e.example`, ['superadmin']);
  const first = await contextFor(browser, boss);
  await first.page.goto(desk('/support-desk'));
  await expect(first.page.locator('.pos-support-queue')).toBeVisible();
  await first.context.close();
  const profileId = profileOf(boss.email).id;
  const member = memberOf(profileId);
  expect(member.source).toBe('superadmin');
  setMember(member.id, { state: 'disabled' });

  const again = await contextFor(browser, boss);
  const response = await again.page.goto(desk('/support-desk'));
  expect(response!.status()).toBe(403);
  await expect(again.page.locator('.pos-support-gate')).toContainText('Your access to Support has been turned off.');
  expect(memberOf(profileId).id).toBe(member.id);
  expect(memberOf(profileId).state).toBe('disabled');
  await again.context.close();
});

test('ONB-7 an impersonated session gets no desk access, even when the impersonated person is a support admin', async ({ browser }) => {
  const target = createHostUser(`${unique('impersonated')}@e2e.example`, []);
  const member = addMember(target.email, 'admin', []);
  try {
    // the target can use the desk themselves
    const own = await contextFor(browser, target);
    await own.page.goto(desk('/support-desk/settings/team'));
    await expect(own.page.locator('h1')).not.toContainText(NO_ACCESS);
    await own.context.close();

    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk('/support-desk'));
    const userId = profileOf(target.email).user_id;
    const started = await post(page, '/sessions/impersonations', { user_id: String(userId) });
    expect(started.status(), await started.text()).toBeLessThan(400);
    for (const p of ['/support-desk', '/support-desk/settings/team']) {
      const response = await page.goto(desk(p));
      expect(response!.status(), p).toBe(403);
      await expect(page.locator('.pos-support-gate')).toContainText("You're impersonating another user.");
      await expect(page.locator('.pos-support-queue')).toHaveCount(0);
    }
    // stop impersonating: the real admin is back in the desk
    await page.click('form[action="/sessions/impersonations"] button[type=submit]');
    await page.goto(desk('/support-desk'));
    await expect(page.locator('.pos-support-queue')).toBeVisible();
    await context.close();
  } finally {
    disable(member);
  }
});

test('ONB-7 a member with two-factor authentication gets the 2FA step at the desk sign-in, and a valid code reaches the queue', async ({ browser }) => {
  const person = createHostUser(`${unique('totp')}@e2e.example`, []);
  const member = addMember(person.email, 'agent', [fixtures]);
  try {
    const otp = enableTotp(person.email);
    expect(otp.secret, 'the user module exposes a TOTP secret').toBeTruthy();
    // sanity check of the generator against the server's own current code
    expect([totp(otp.secret, Date.now() - 30000), totp(otp.secret), totp(otp.secret, Date.now() + 30000)]).toContain(otp.current);

    const { context, page } = await anonymous(browser);
    await page.goto(desk('/support-desk/sign-in'));
    await page.fill('#pos-support-email', person.email);
    await page.fill('#pos-support-password', person.password);
    await page.click('button[type=submit]');
    await expect(page.locator('#otp_code')).toBeVisible();
    // no session yet
    const probe = await page.request.get(desk('/support-desk'), { maxRedirects: 0 });
    expect(probe.headers()['location'] || '').toContain('/support-desk/sign-in');
    await page.fill('#otp_code', totp(otp.secret));
    await Promise.all([page.waitForURL((u) => u.pathname === '/support-desk'), page.click('.pos-user-2fa button[type=submit]')]);
    await expect(page.locator('.pos-support-queue')).toBeVisible();
    await context.close();
  } finally {
    disable(member);
  }
});

test('ONB-7 accepting an invite never skips two-factor authentication', async ({ browser }) => {
  const email = `${unique('invite-2fa')}@e2e.example`;
  expect(inviteByCommand(inviter.email, email, 'agent', [fixtures]).valid).toBe(true);
  const link = linkIn(await waitForStub((m) => recipients(m).includes(email) && INVITE_LINK.test(contentOf(m))), INVITE_LINK);
  const profileId = profileOf(email).id;
  try {
    const otp = enableTotp(email);
    const { context, page } = await anonymous(browser);
    await page.goto(link);
    await page.fill('#inv-name', 'E2E Two Factor');
    await page.fill('#inv-password', 'Two-factor-password-2026');
    await page.click('form[action^="/support-desk/invites/"] button[type=submit]');
    // the membership is accepted, but no session is opened: sign in as usual, with the code
    await expect(page).toHaveURL(/\/support-desk\/sign-in/);
    await expect.poll(() => memberOf(profileId).state).toBe('active');
    await page.goto(desk('/support-desk'));
    await expect(page).toHaveURL(/\/support-desk\/sign-in/);
    await page.fill('#pos-support-email', email);
    await page.fill('#pos-support-password', 'Two-factor-password-2026');
    await page.click('button[type=submit]');
    await expect(page.locator('#otp_code')).toBeVisible();
    await page.fill('#otp_code', totp(otp.secret));
    await Promise.all([page.waitForURL((u) => u.pathname === '/support-desk'), page.click('.pos-user-2fa button[type=submit]')]);
    await expect(page.locator('.pos-support-queue')).toBeVisible();
    await context.close();
  } finally {
    disable(memberOf(profileId));
  }
});

// DEFECT: the host sign-in (POST /sessions) answers 500 when return_to holds a backslash or a
// control character (/\evil.example, /<TAB>/evil.example): the vendored pos-module-core
// helpers/redirect_to only refuses "//" and passes the value to redirect_to. pos-module-core #151
// is not deployed on support-dev. The Log out cases (pos-module-user #148) pass.
test('ONB-8 desk Sign out lands on the desk sign-in; host Log out and sign-in never redirect off-site', async ({ browser }) => {
  // desk Sign out (member shell)
  const agent = await contextFor(browser, users.agent);
  await agent.page.goto(desk('/support-desk'));
  await Promise.all([agent.page.waitForURL(/\/support-desk\/sign-in/), agent.page.locator('form.pos-support-signout').evaluate((f: HTMLFormElement) => f.requestSubmit())]);
  expect(new URL(agent.page.url()).pathname).toBe('/support-desk/sign-in');
  await agent.context.close();

  const person = createHostUser(`${unique('signout')}@e2e.example`, []);
  const offsite = (location: string) => {
    const cleaned = location.replace(/[\t\n\r]/g, '');
    return new URL(cleaned, BASE).host !== HOST;
  };

  // host Log out (DELETE /sessions) with a redirect_to from the request (pos-module-user #148)
  const problems: string[] = [];
  for (const target of ['https://evil.example', '//evil.example', '/\\evil.example', '/support-desk/sign-in']) {
    const { context, page } = await anonymous(browser);
    await signIn(page, person);
    const response = await post(page, '/sessions', { _method: 'delete', redirect_to: target });
    const location = response.headers()['location'] || '';
    if (response.status() >= 500) problems.push(`Log out redirect_to=${target}: ${response.status()}`);
    else if (offsite(location)) problems.push(`Log out redirect_to=${target} → Location ${location}`);
    else if (target.startsWith('/support') && new URL(location, BASE).pathname !== target) problems.push(`Log out redirect_to=${target} → Location ${location} (local path not kept)`);
    else if (!target.startsWith('/support') && new URL(location, BASE).pathname !== '/') problems.push(`Log out redirect_to=${target} → Location ${location} (expected /)`);
    await context.close();
  }

  // host sign-in (POST /sessions) with a backslash or control-character return_to (pos-module-core #151)
  for (const target of ['/\\evil.example', '/\t/evil.example', '//evil.example']) {
    const { context, page } = await anonymous(browser);
    await page.goto(desk('/sessions/new'));
    const token = await tokenOf(page);
    const response = await page.request.post(desk('/sessions'), { form: { authenticity_token: token, email: person.email, password: person.password, return_to: target }, maxRedirects: 0 });
    const location = response.headers()['location'] || '';
    if (response.status() >= 500) problems.push(`sign-in return_to=${JSON.stringify(target)}: ${response.status()}`);
    else if (offsite(location)) problems.push(`sign-in return_to=${JSON.stringify(target)} → Location ${JSON.stringify(location)}`);
    await context.close();
  }

  // desk sign-in with return_to=/\evil.example stays on the site
  const { context, page } = await anonymous(browser);
  await page.goto(desk('/support-desk/sign-in?return_to=%2F%5Cevil.example'));
  await page.fill('#pos-support-email', person.email);
  await page.fill('#pos-support-password', person.password);
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith('/sign-in')), page.click('button[type=submit]')]);
  expect(new URL(page.url()).host).toBe(HOST);
  await context.close();

  expect(problems, problems.join('\n')).toEqual([]);
});

// =====================================================================
// ROL — roles and permissions
// =====================================================================

test('ROL-1 an agent: no Settings content, may reply, give up their own ticket and close a colleague\'s, but cannot assign others or merge', async ({ browser }) => {
  const manager = createHostUser(`${unique('manager')}@e2e.example`, []);
  const managerMember = addMember(manager.email, 'manager', [fixtures]);
  const mine = await newTicket('E2E agent own');
  const colleague = await newTicket('E2E agent colleague');
  const agentId = state().agent_profile_id;
  try {
    const { context, page } = await contextFor(browser, users.agent);
    for (const p of ['departments', 'team', 'email']) {
      const response = await page.goto(desk(`/support-desk/settings/${p}`));
      expect(response!.status(), p).toBe(403);
      await expect(page.locator('form[action^="/support-desk/settings"]'), p).toHaveCount(0);
      await expect(page.locator('h1')).toHaveText("You can't open this page");
    }

    // assigning someone else is refused
    assignTo(mine.ticket.id, agentId);
    await page.goto(desk(`/support-desk/tickets/${mine.ticket.id}`));
    await post(page, `/support-desk/tickets/${mine.ticket.id}/update`, { change: 'properties', assignee_id: managerMember.profile_id });
    expect(ticketField(mine.ticket.id, 'assignee_id')).toBe(agentId);
    // reply works
    const note = unique('agent note');
    await post(page, `/support-desk/tickets/${mine.ticket.id}/messages`, { mode: 'note', body: note });
    await expect.poll(() => messagesOf(mine.ticket.id).some((m) => String(m.body_text || m.body_html || '').includes(note)), { timeout: 20000 }).toBe(true);
    // giving up their own ticket (Unassign me) works
    await post(page, `/support-desk/tickets/${mine.ticket.id}/update`, { change: 'properties', assignee_id: '' });
    expect(ticketField(mine.ticket.id, 'assignee_id') || null).toBeNull();

    // a ticket assigned to someone else: the agent may close it, not merge it
    assignTo(colleague.ticket.id, managerMember.profile_id);
    await page.goto(desk(`/support-desk/tickets/${colleague.ticket.id}`));
    await expect(page.locator('#pos-support-merge-target')).toHaveCount(0);
    await post(page, `/support-desk/tickets/${colleague.ticket.id}/update`, { change: 'merge', target_number: String(mine.ticket.number) });
    expect(ticketField(colleague.ticket.id, 'merged_into_id') || null).toBeNull();
    await post(page, `/support-desk/tickets/${colleague.ticket.id}/update`, { change: 'properties', status_key: 'closed' });
    await expect.poll(() => ticketField(colleague.ticket.id, 'category'), { timeout: 20000 }).toBe('closed');
    await context.close();
  } finally {
    disable(managerMember);
  }
});

test('ROL-1 a manager sees every department, reassigns and merges, and gets 403 on Settings; an admin opens Team and Settings', async ({ browser }) => {
  const manager = createHostUser(`${unique('manager')}@e2e.example`, []);
  const managerMember = addMember(manager.email, 'manager', [fixtures]);
  const a = await newTicket('E2E manager merge source');
  const b = await newTicket('E2E manager merge target');
  try {
    const { context, page } = await contextFor(browser, manager);
    for (const p of ['departments', 'team', 'statuses']) {
      const response = await page.goto(desk(`/support-desk/settings/${p}`));
      expect(response!.status(), p).toBe(403);
      await expect(page.locator('form[action^="/support-desk/settings"]'), p).toHaveCount(0);
    }
    // an E2E ticket opens although the manager serves only testfixtures
    await page.goto(desk(`/support-desk/tickets/${a.ticket.id}`));
    await expect(page.locator('h1')).toContainText(a.subject);
    // reassign to themselves
    await post(page, `/support-desk/tickets/${a.ticket.id}/update`, { change: 'properties', assignee_id: managerMember.profile_id });
    expect(ticketField(a.ticket.id, 'assignee_id')).toBe(managerMember.profile_id);
    // merge from the ticket page
    await page.goto(desk(`/support-desk/tickets/${a.ticket.id}`));
    await page.fill('#pos-support-merge-target', `#${b.ticket.number}`);
    await page.click('form:has(#pos-support-merge-target) button[type=submit]');
    await expect(page).toHaveURL(new RegExp(`/support-desk/tickets/${b.ticket.id}`));
    expect(ticketField(a.ticket.id, 'merged_into_id')).toBe(b.ticket.id);
    await context.close();

    const admin = await contextFor(browser, users.superadmin);
    for (const p of ['team', 'departments', 'email', 'assignment']) {
      const response = await admin.page.goto(desk(`/support-desk/settings/${p}`));
      expect(response!.status(), p).toBe(200);
    }
    await admin.context.close();
  } finally {
    disable(managerMember);
  }
});

test('ROL-2 an agent never sees a ticket of another department: not by #number, not in Other tickets, not on the contact page', async ({ browser }) => {
  const customer = `${unique('customer')}@e2e.example`;
  const inScope = unique('E2E scope visible');
  const foreign = unique('E2E scope hidden');
  await inbound({ from: customer, to: 'e2e@support-dev.platformos.com', subject: foreign, body: 'Hidden one.' });
  const hidden = await waitForTicket(foreign);
  await expect.poll(() => ticketField(hidden.id, 'assignee_id'), { timeout: 90000, intervals: [3000] }).not.toBeNull();
  moveTicket(hidden.id, departmentId('testscope'));
  expect(ticketField(hidden.id, 'department_id')).toBe(departmentId('testscope'));
  await inbound({ from: customer, to: 'e2e@support-dev.platformos.com', subject: inScope, body: 'Visible one.' });
  const visible = await waitForTicket(inScope);
  expect(visible.requester_id).toBe(hidden.requester_id);

  const { context, page } = await contextFor(browser, users.agent);
  const leaks: string[] = [];
  const check = async (where: string) => {
    const text = await page.locator('body').innerText();
    if (text.includes(foreign)) leaks.push(`${where}: subject`);
    if (await page.locator(`a[href$="/support-desk/tickets/${hidden.id}"]`).count()) leaks.push(`${where}: link`);
    if (new RegExp(`#${hidden.number}\\b`).test(text)) leaks.push(`${where}: #${hidden.number}`);
  };
  await page.goto(desk(`/support-desk?view=all_open&q=%23${hidden.number}`));
  await expect(page.locator('.pos-support-row', { hasText: foreign })).toHaveCount(0);
  await check('queue search by #number');
  await page.goto(desk(`/support-desk?view=all_open&q=${encodeURIComponent(customer)}`));
  await check('queue search by email');
  await page.goto(desk(`/support-desk/tickets/${visible.id}`));
  await expect(page.locator('h1')).toContainText(inScope);
  await check('ticket page (Other tickets)');
  const contactPage = await page.goto(desk(`/support-desk/contacts/${visible.requester_id}`));
  expect(contactPage!.status()).toBe(200);
  await expect(page.locator('body')).toContainText(inScope);
  await check('contact page');
  const direct = await page.goto(desk(`/support-desk/tickets/${hidden.id}`));
  expect(direct!.status()).toBe(404);
  await check('ticket by id');
  expect(leaks, leaks.join('\n')).toEqual([]);
  await context.close();
});

test('ROL-3 contact identity: an agent is not offered the controls and a direct post is refused; a manager adds an address', async ({ browser }) => {
  const { ticket } = await newTicket('E2E contact identity');
  const contactId = ticket.requester_id;
  const before = contact(contactId);
  const extra = `${unique('Extra')}@E2E.example`;

  const { context, page } = await contextFor(browser, users.agent);
  await page.goto(desk(`/support-desk/contacts/${contactId}`));
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('form:has(input[name=change][value=add_email])')).toHaveCount(0);
  await expect(page.locator('form:has(input[name=change][value=merge])')).toHaveCount(0);
  const refused = await post(page, `/support-desk/contacts/${contactId}`, { change: 'add_email', email: extra });
  expect(refused.status()).toBeLessThan(500);
  await page.goto(desk(`/support-desk/contacts/${contactId}`));
  await expect(page.locator('body')).toContainText("Only a manager can change a contact's email addresses or organization.");
  expect(contact(contactId).emails).toEqual(before.emails);
  await post(page, `/support-desk/contacts/${contactId}`, { change: 'merge', target_email: users.agent.email });
  expect(contact(contactId)?.id).toBe(contactId);
  await context.close();

  const manager = createHostUser(`${unique('manager')}@e2e.example`, []);
  const managerMember = addMember(manager.email, 'manager', [fixtures]);
  try {
    const m = await contextFor(browser, manager);
    await m.page.goto(desk(`/support-desk/contacts/${contactId}`));
    await m.page.fill('#ct-email', extra);
    await m.page.click('form:has(#ct-email) button[type=submit]');
    await expect.poll(() => contact(contactId).emails, { timeout: 20000 }).toContain(extra.toLowerCase());
    // the same address again is refused
    await m.page.fill('#ct-email', extra.toUpperCase());
    await m.page.click('form:has(#ct-email) button[type=submit]');
    await expect(m.page.locator('body')).toContainText('That address already belongs to a contact.');
    expect(contact(contactId).emails.filter((e: string) => e === extra.toLowerCase()).length).toBe(1);
    await m.context.close();
  } finally {
    disable(managerMember);
  }
});

test('ROL-4 every desk POST with a bad token is refused and changes nothing', async ({ browser }) => {
  const { ticket } = await newTicket('E2E csrf golive');
  const outsider = createHostUser(`${unique('csrf')}@e2e.example`, []);
  const target = createHostUser(`${unique('csrf-member')}@e2e.example`, []);
  const targetMember = addMember(target.email, 'agent', [fixtures]);
  const organization = liquid(`{% liquid
  graphql r = 'modules/support/organizations/search', limit: 1
  assign out = { "o": null }
  assign out.o = r.records.results.first
  echo out | json | html_safe
%}`).o;
  const blockPattern = `${unique('csrf')}.example`;
  const problems: string[] = [];
  const refused = (label: string, status: number, location = '') => {
    // refused = 4xx, or a redirect to sign-in; never 200, never 5xx
    const toSignIn = status >= 300 && status < 400 && location.includes('/sign-in');
    if (!((status >= 400 && status < 500) || toSignIn)) problems.push(`${label}: ${status} ${location}`);
  };
  try {
    const admin = await contextFor(browser, users.superadmin);
    const adminMember = memberOf(profileOf(users.superadmin.email).id);
    const contactBefore = contact(ticket.requester_id);
    const posts: [string, Record<string, string>][] = [
      ['/support-desk/profile', { change: 'availability', value: adminMember.availability === 'away' ? 'available' : 'away' }],
      ['/support-desk/settings/team', { op: 'update', member_id: targetMember.id, role: 'admin', job_title: 'csrf' }],
      [`/support-desk/contacts/${ticket.requester_id}`, { change: 'details', name: 'CSRF name' }],
      ...(organization ? [[`/support-desk/organizations/${organization.id}`, { name: 'CSRF org' }] as [string, Record<string, string>]] : []),
      ['/support-desk/settings/email', { step: 'domain', domain: 'csrf.example' }],
      ['/support-desk/settings/blocklist', { pattern: blockPattern }],
      [`/support-desk/settings/agents/${state().agent_profile_id}`, { change: 'reset' }],
      ['/support-desk/settings/save', { section: 'categories', label: 'CSRF category' }],
      ['/support-desk/settings/save', { section: 'sla', name: 'CSRF policy' }],
      [`/support-desk/tickets/${ticket.id}/update`, { change: 'properties', priority: 'p0' }],
    ];
    for (const [url, form] of posts) {
      const r = await admin.page.request.post(desk(url), { form: { authenticity_token: 'bad', ...form }, maxRedirects: 0 });
      refused(url, r.status(), r.headers()['location']);
    }
    const memberAfter = memberOf(profileOf(target.email).id);
    expect(memberAfter.role).toBe('agent');
    expect(memberAfter.job_title || '').not.toBe('csrf');
    expect(memberOf(adminMember.profile_id).availability).toBe(adminMember.availability);
    expect(contact(ticket.requester_id).name).toBe(contactBefore.name);
    if (organization) {
      const org = liquid(`{% liquid
  graphql r = 'modules/support/organizations/search', id: '${organization.id}', limit: 1
  assign out = { "o": null }
  assign out.o = r.records.results.first
  echo out | json | html_safe
%}`).o;
      expect(org.name).toBe(organization.name);
    }
    expect(JSON.stringify(liquid(`{% liquid
  graphql r = 'modules/support/blocked_senders/search', limit: 500
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list)).not.toContain(blockPattern);
    await admin.context.close();

    // request access by a signed-in non-member
    const non = await contextFor(browser, outsider);
    const ra = await non.page.request.post(desk('/support-desk/request-access'), { form: { authenticity_token: 'bad', note: 'csrf' }, maxRedirects: 0 });
    refused('/support-desk/request-access', ra.status(), ra.headers()['location']);
    expect(requestsOf(profileOf(outsider.email).id)).toEqual([]);
    await non.context.close();

    // public forms: join, invite accept, password forms, sign-in
    const anon = await anonymous(browser);
    const joiner = `${unique('csrf-join')}@e2e.example`;
    const join = await anon.page.request.post(desk('/support-desk/join'), { form: { authenticity_token: 'bad', name: 'CSRF', email: joiner, password: 'Csrf-password-2026', password_confirmation: 'Csrf-password-2026' }, maxRedirects: 0 });
    refused('/support-desk/join', join.status(), join.headers()['location']);
    expect(userExists(joiner)).toBe(false);
    const invitee = `${unique('csrf-invite')}@e2e.example`;
    expect(inviteByCommand(inviter.email, invitee, 'agent', [fixtures]).valid).toBe(true);
    const link = linkIn(await waitForStub((m) => recipients(m).includes(invitee) && INVITE_LINK.test(contentOf(m))), INVITE_LINK);
    const accept = await anon.page.request.post(desk(new URL(link).pathname), { form: { authenticity_token: 'bad', token: new URL(link).searchParams.get('token')!, name: 'CSRF', password: 'Csrf-password-2026' }, maxRedirects: 0 });
    refused('/support-desk/invites/:id', accept.status(), accept.headers()['location']);
    expect(inviteOf(invitee).accepted_at || null).toBeNull();
    disable(memberOf(profileOf(invitee).id));
    for (const [url, form] of [
      ['/support-desk/password', { email: outsider.email }],
      ['/support-desk/password/new', { token: 'x', email: outsider.email, password: 'Csrf-password-2026', password_confirmation: 'Csrf-password-2026' }],
      ['/support-desk/sign-in', { email: outsider.email, password: outsider.password }],
    ] as [string, Record<string, string>][]) {
      const r = await anon.page.request.post(desk(url), { form: { authenticity_token: 'bad', ...form }, maxRedirects: 0 });
      refused(url, r.status(), r.headers()['location']);
    }
    // the bad-token sign-in opened no session
    const probe = await anon.page.request.get(desk('/support-desk'), { maxRedirects: 0 });
    expect(probe.headers()['location'] || '').toContain('/support-desk/sign-in');
    await anon.context.close();
    expect(problems, problems.join('\n')).toEqual([]);
  } finally {
    disable(targetMember);
  }
});

// =====================================================================
// SEC — security
// =====================================================================

// Every response under /support-desk carries the desk's security headers, whatever its layout:
// helpers/security_headers is called by require_member (gated pages, their redirects and JSON
// answers), by the layout and by the ungated pages (sign-in, join, invites, sw.js, manifest).
// Fixed 21 Dec 2026; before that, redirects such as POST /support-desk/contacts/:id → 302 and the
// attachment redirect had no CSP, no Permissions-Policy and Cache-Control "no-cache".
test('SEC-2 desk pages, redirects and the attachment link carry CSP, Permissions-Policy and Cache-Control: private, no-store', async ({ browser }) => {
  const { ticket } = await newTicket('E2E headers');
  const { context, page } = await contextFor(browser, users.superadmin);
  // an attachment on the ticket
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  const marker = unique('headers-reply');
  await page.fill('#pos-support-body', marker);
  await page.setInputFiles('#pos-support-files', { name: 'headers.txt', mimeType: 'text/plain', buffer: Buffer.from('headers') });
  await page.waitForTimeout(500);
  await page.click('[data-support-composer] button[type=submit]');
  await waitForStub((b) => contentOf(b).includes(marker));
  await expect.poll(() => attachmentsOf(ticket.id).length, { timeout: 30000 }).toBeGreaterThan(0);
  const attachment = attachmentsOf(ticket.id)[0];

  const responses: [string, any][] = [];
  for (const p of ['/support-desk', `/support-desk/tickets/${ticket.id}`, '/support-desk/settings/team', `/support-desk/attachments/${attachment.id}`]) {
    responses.push([p, await page.request.get(desk(p), { maxRedirects: 0 })]);
  }
  await page.goto(desk(`/support-desk/contacts/${ticket.requester_id}`));
  responses.push(['POST /support-desk/contacts/:id (redirect)', await post(page, `/support-desk/contacts/${ticket.requester_id}`, { change: 'details', name: contact(ticket.requester_id).name || 'E2E Customer' })]);
  // JSON answers, and an ungated page redirecting a signed-in member
  responses.push(['POST /support-desk/tickets/:id/update (JSON)', await post(page, `/support-desk/tickets/${ticket.id}/update`, { change: 'properties', respond: 'json' })]);
  responses.push(['/support-desk/sign-in (signed in, redirect)', await page.request.get(desk('/support-desk/sign-in'), { maxRedirects: 0 })]);
  responses.push(['/support-desk/manifest.json', await page.request.get(desk('/support-desk/manifest.json'), { maxRedirects: 0 })]);
  responses.push(['/support-desk/sw.js', await page.request.get(desk('/support-desk/sw.js'), { maxRedirects: 0 })]);
  await context.close();
  const anon = await anonymous(browser);
  responses.push(['/support-desk/sign-in', await anon.page.request.get(desk('/support-desk/sign-in'), { maxRedirects: 0 })]);
  responses.push(['/support-desk (signed out, redirect)', await anon.page.request.get(desk('/support-desk'), { maxRedirects: 0 })]);
  await anon.context.close();

  const problems: string[] = [];
  for (const [label, r] of responses) {
    const h = r.headers();
    if (!h['content-security-policy']) problems.push(`${label} (${r.status()}): no Content-Security-Policy`);
    if (!h['permissions-policy']) problems.push(`${label} (${r.status()}): no Permissions-Policy`);
    if (!/private/.test(h['cache-control'] || '') || !/no-store/.test(h['cache-control'] || '')) problems.push(`${label} (${r.status()}): Cache-Control "${h['cache-control'] || ''}"`);
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('SEC-3 array and hash values in desk forms give no 500 and store nothing stringified; bulk over 200 ids is refused', async ({ browser }) => {
  const { ticket } = await newTicket('E2E malformed');
  const nameBefore = contact(ticket.requester_id).name;
  const tagsBefore = ticketField(ticket.id, 'tags');
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  const token = await tokenOf(page);
  const invite = await page.request.get(desk('/support-desk/settings/team?tab=invitations'));
  expect(invite.status()).toBe(200);
  const cases: [string, [string, string][]][] = [
    [`/support-desk/tickets/${ticket.id}/update`, [['change', 'properties'], ['tags[a][b]', '1'], ['assignee_id[]', '1'], ['priority[]', 'p0']]],
    [`/support-desk/tickets/${ticket.id}/update`, [['change[]', 'merge'], ['target_number[x]', '1']]],
    [`/support-desk/tickets/${ticket.id}/messages`, [['mode', 'note'], ['body[]', 'x']]],
    [`/support-desk/tickets/${ticket.id}/messages`, [['mode[a]', 'reply'], ['body', 'y'], ['cc[]', 'a@e2e.example']]],
    ['/support-desk/board/move', [['respond', 'json'], ['ticket_id[]', ticket.id], ['status_key', 'hold']]],
    ['/support-desk/tickets/bulk', [['respond', 'json'], ['ids[x]', '1'], ['bulk_priority', 'p1']]],
    [`/support-desk/contacts/${ticket.requester_id}`, [['change', 'details'], ['name[]', 'x']]],
    [`/support-desk/contacts/${ticket.requester_id}`, [['change', 'add_email'], ['email[]', 'a@e2e.example']]],
    ['/support-desk/settings/team', [['op', 'invite'], ['email[]', 'x@e2e.example'], ['role', 'agent']]],
    ['/support-desk/settings/team', [['op', 'update'], ['member_id[]', '1'], ['role[a]', 'admin']]],
    ['/support-desk/invites/1', [['token[]', 'x'], ['password[]', 'y'], ['name[]', 'z']]],
  ];
  const problems: string[] = [];
  for (const [url, pairs] of cases) {
    const r = await postRaw(page, url, enc([['authenticity_token', token], ...pairs]));
    if (r.status() >= 500) problems.push(`${url} ${pairs.map((p) => p[0]).join(',')}: ${r.status()}`);
  }
  // bulk with 201 ids is refused
  const many: [string, string][] = Array.from({ length: 201 }, (_, i) => ['ids[]', String(1000000 + i)]);
  const bulk = await postRaw(page, '/support-desk/tickets/bulk', enc([['authenticity_token', token], ['respond', 'json'], ['bulk_priority', 'p1'], ...many]));
  expect(bulk.status()).toBe(422);
  expect((await bulk.json()).error).toBe('Select at most 200 tickets at a time.');
  await context.close();

  // the sign-in form, signed out
  const anon = await anonymous(browser);
  await anon.page.goto(desk('/support-desk/sign-in'));
  const anonToken = await tokenOf(anon.page);
  for (const pairs of [[['email[]', 'a'], ['password', 'x']], [['email[a]', 'a'], ['password[]', 'x']]] as [string, string][][]) {
    const r = await postRaw(anon.page, '/support-desk/sign-in', enc([['authenticity_token', anonToken], ...pairs]));
    if (r.status() >= 500) problems.push(`/support-desk/sign-in ${pairs.map((p) => p[0]).join(',')}: ${r.status()}`);
  }
  await anon.context.close();

  expect(problems, problems.join('\n')).toEqual([]);
  expect(contact(ticket.requester_id).name).toBe(nameBefore);
  expect(JSON.stringify(ticketField(ticket.id, 'tags'))).toBe(JSON.stringify(tagsBefore));
  expect(messagesOf(ticket.id).some((m) => /\["x"\]|\{"/.test(String(m.body_text || '') + String(m.body_html || '')))).toBe(false);
});

// Saving the Edit form of an invited membership must not make it active before the invitation is
// accepted: the State control shows Invited for such a row (partials/team/edit_form.liquid), and
// update_member refuses Active until an invitation was accepted (fixed 21 Dec 2026, SEC-5).
test('SEC-5 saving Edit on an invited membership keeps it invited and the invite unaccepted', async ({ browser }) => {
  const email = `${unique('sec5')}@e2e.example`;
  expect(inviteByCommand(inviter.email, email, 'agent', [fixtures]).valid).toBe(true);
  const profileId = profileOf(email).id;
  const member = memberOf(profileId);
  try {
    expect(member.state).toBe('invited');
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk(`/support-desk/settings/team?tab=invitations&edit=${member.id}#tm-edit-section`));
    await expect(page.locator('#tm-edit-section')).toBeVisible();
    // the State control must not offer Active for an invited membership
    expect.soft(await page.locator('#tm-state option[value=active]').count(), 'State offers Active for an invited membership').toBe(0);
    await page.fill('#tm-title', 'E2E title');
    await page.click('#tm-edit-section button[type=submit]');
    await expect.poll(() => memberOf(profileId).job_title, { timeout: 20000 }).toBe('E2E title');
    expect(memberOf(profileId).state).toBe('invited');
    expect(inviteOf(email).accepted_at || null).toBeNull();
    await context.close();
  } finally {
    disable(memberOf(profileId));
  }
});

test('SEC-12 an attachment link redirects to the file only for members who can see the ticket', async ({ browser }) => {
  const { ticket } = await newTicket('E2E private attachment');
  const admin = await contextFor(browser, users.superadmin);
  await admin.page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  const marker = unique('private-file');
  await admin.page.fill('#pos-support-body', marker);
  await admin.page.setInputFiles('#pos-support-files', { name: 'private.txt', mimeType: 'text/plain', buffer: Buffer.from('private') });
  await admin.page.waitForTimeout(500);
  await admin.page.click('[data-support-composer] button[type=submit]');
  await waitForStub((b) => contentOf(b).includes(marker));
  await expect.poll(() => attachmentsOf(ticket.id).length, { timeout: 30000 }).toBeGreaterThan(0);
  await admin.context.close();
  const url = `/support-desk/attachments/${attachmentsOf(ticket.id)[0].id}`;
  const isFile = (location: string) => !!location && !new URL(location, BASE).pathname.startsWith('/support-desk');

  // signed out: to the sign-in page
  const anon = await anonymous(browser);
  const a = await anon.page.request.get(desk(url), { maxRedirects: 0 });
  expect(a.headers()['location'] || '').toContain('/support-desk/sign-in');
  expect(isFile(a.headers()['location'] || '')).toBe(false);
  await anon.context.close();

  // an agent of another department: 404, no redirect
  const outsider = createHostUser(`${unique('outsider')}@e2e.example`, []);
  const outsiderMember = addMember(outsider.email, 'agent', [fixtures]);
  try {
    const o = await contextFor(browser, outsider);
    const r = await o.page.request.get(desk(url), { maxRedirects: 0 });
    expect(r.status()).toBe(404);
    expect(isFile(r.headers()['location'] || '')).toBe(false);
    await o.context.close();
  } finally {
    disable(outsiderMember);
  }

  // an agent of the department: redirected to the file
  const agent = await contextFor(browser, users.agent);
  const ok = await agent.page.request.get(desk(url), { maxRedirects: 0 });
  expect(ok.status()).toBe(302);
  expect(isFile(ok.headers()['location'] || '')).toBe(true);
  await agent.context.close();
});
