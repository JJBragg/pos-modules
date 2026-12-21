// Go-live plan (TEST-PLAN.md), email and SLA cases automated for Run 3:
// EML-3, EML-5, EML-6, EML-10, EML-11, SEC-9, SLA-3, SLA-5, TIC-17.
// Every setting, flag or policy a test changes is put back in `finally`.
import { test, expect } from '@playwright/test';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  BASE, choose, contentOf, contextFor, desk, inbound, liquid, newTicket, recipients, reply, setting, setSetting,
  stubBodies, ticketBySubject, ticketField, unique, users, waitForStub, waitForTicket,
} from './helpers';

const DOMAIN = 'support-dev.platformos.com';
const E2E_TO = `e2e@${DOMAIN}`;

// ---------------------------------------------------------------- helpers

const inboundSecret = () => process.env.E2E_INBOUND_SECRET
  || fs.readFileSync(path.join(os.homedir(), '.config/support-desk/inbound_secret'), 'utf8').trim();

// Posts a raw MIME message as SendGrid Inbound Parse does, with the
// authentication fields under the caller's control (helpers.inbound() always
// sends SPF pass for the From address).
async function postRaw(raw: string, opts: { to: string; envelopeFrom: string; spf?: string; dkim?: string }) {
  const form = new FormData();
  form.set('email', raw);
  form.set('envelope', JSON.stringify({ to: [opts.to], from: opts.envelopeFrom }));
  form.set('spam_score', '0.0');
  if (opts.spf !== undefined) form.set('SPF', opts.spf);
  if (opts.dkim !== undefined) form.set('dkim', opts.dkim);
  const response = await fetch(`${BASE}/api/support/inbound/sendgrid/${inboundSecret()}`, { method: 'POST', body: form });
  return response.status;
}

const headerBlock = (h: { from: string; to: string; subject: string; messageId?: string; extra?: string[] }) => [
  `From: E2E Customer <${h.from}>`,
  `To: ${h.to}`,
  `Subject: ${h.subject}`,
  `Message-ID: ${h.messageId || `<${unique('e2e')}@e2e.example>`}`,
  `Date: ${new Date().toUTCString()}`,
  'MIME-Version: 1.0',
  ...(h.extra || []),
];

const wrap76 = (b64: string) => b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();

type Part = { type: string; body: string; filename?: string; inline?: boolean; contentId?: string; base64?: boolean };
function multipart(headers: string[], parts: Part[]) {
  const boundary = `b-${crypto.randomBytes(8).toString('hex')}`;
  const lines = [...headers, `Content-Type: multipart/mixed; boundary="${boundary}"`, ''];
  for (const p of parts) {
    lines.push(`--${boundary}`);
    lines.push(`Content-Type: ${p.type}${p.filename ? `; name="${p.filename}"` : '; charset=UTF-8'}`);
    if (p.filename) lines.push(`Content-Disposition: ${p.inline ? 'inline' : 'attachment'}; filename="${p.filename}"`);
    if (p.contentId) lines.push(`Content-ID: <${p.contentId}>`);
    if (p.base64) lines.push('Content-Transfer-Encoding: base64');
    lines.push('', p.body);
  }
  lines.push(`--${boundary}--`, '');
  return lines.join('\r\n');
}

function profileOf(email: string): { id: string; name: string } {
  return liquid(`{% liquid
  function u = 'modules/user/queries/user/find', email: '${email}', id: null, with_token: false, expires_in: null
  function p = 'modules/user/queries/profiles/find', user_id: u.id, id: null, uuid: null, first_name: null, last_name: null
  assign out = { "id": null, "name": null }
  assign out.id = p.id
  assign out.name = p.name
  echo out | json | html_safe
%}`);
}

function messagesOf(ticketId: string): any[] {
  return liquid(`{% liquid
  graphql r = 'modules/support/messages/search', ticket_id: '${ticketId}', limit: 50
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];
}

function eventsOf(ticketId: string, type: string): any[] {
  return liquid(`{% liquid
  graphql r = 'modules/support/ticket_events/search', ticket_id: '${ticketId}', event_type: '${type}', actor_id: null, limit: 20
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];
}

// inbound_email rows stored for one sender (the loop rule's own lookup)
function inboundOf(sender: string): { total: number; states: string[]; reasons: string[] } {
  return liquid(`{% liquid
  assign key = '"sender":"${sender.toLowerCase()}"'
  graphql r = 'modules/support/inbound_emails/search', sender: key, limit: 100
  assign out = { "total": 0, "states": null, "reasons": null }
  assign out.total = r.records.total_entries
  assign out.states = r.records.results | map: 'state'
  assign out.reasons = r.records.results | map: 'ignored_reason'
  echo out | json | html_safe
%}`);
}

function attachmentsOf(ticketId: string): any[] {
  return liquid(`{% liquid
  graphql r = 'modules/support/attachments/search', ticket_id: '${ticketId}', limit: 20
  assign out = { "list": null }
  assign out.list = r.records.results
  echo out | json | html_safe
%}`).list || [];
}

function departmentOf(localPart: string): any {
  return liquid(`{% liquid
  graphql d = 'modules/support/departments/search', inbound_local_part: '${localPart}', limit: 1
  assign out = { "d": null }
  assign out.d = d.records.results.first
  echo out | json | html_safe
%}`).d;
}

function defaultDepartment(): any {
  return liquid(`{% liquid
  graphql d = 'modules/support/records/find_by', table: 'modules/support/department', name: 'is_default', value: 'true'
  assign out = { "id": null, "name": null }
  assign out.id = d.records.results.first.id
  assign out.name = d.records.results.first.properties.name
  echo out | json | html_safe
%}`);
}

function memberOf(profileId: string): any {
  return liquid(`{% liquid
  function m = 'modules/support/queries/team_members/find', profile_id: '${profileId}'
  assign out = { "m": null }
  assign out.m = m
  echo out | json | html_safe
%}`).m;
}

function updateRecord(id: string, values: Record<string, any>) {
  const json = JSON.stringify(values).replace(/'/g, "\\'");
  liquid(`{% liquid
  assign values = '${json}' | parse_json
  function props = 'modules/support/helpers/props', values: values
  graphql _ = 'modules/support/records/update', id: '${id}', properties: props
  function _ = 'modules/support/commands/team_members/forget'
  echo '{}'
%}`);
}

// The agent changes their own availability (writes availability_changed).
function setAvailability(profileId: string, value: string) {
  const r = liquid(`{% liquid
  function m = 'modules/support/queries/team_members/find', profile_id: '${profileId}'
  assign actor = { "id": null, "member": null }
  assign actor.id = m.profile_id
  assign actor.member = m
  assign params = { "value": "${value}" }
  function r = 'modules/support/commands/team_members/update_own', member: m, actor: actor, change: 'availability', params: params
  assign out = { "valid": null }
  assign out.valid = r.valid
  echo out | json | html_safe
%}`);
  expect(r.valid, `availability ${value}`).toBe(true);
}

function unassign(ticketId: string) {
  const r = liquid(`{% liquid
  function t = 'modules/support/queries/tickets/find', id: '${ticketId}', number: null, member: null
  assign actor = { "type": "system", "id": null, "member": null }
  function r = 'modules/support/commands/tickets/assign', ticket: t, assignee_id: null, reason: null, actor: actor
  assign out = { "valid": null }
  assign out.valid = r.valid
  echo out | json | html_safe
%}`);
  expect(r.valid).toBe(true);
}

const lower = (s: string) => s.toLowerCase();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- EML-3

test.describe('EML-3 loops, auto-replies, duplicates', () => {
  // Mail goes to the inactive + quiet "testfixtures" department: it keeps its
  // mail and alerts nobody, so the only desk emails are the loop alerts.
  const QUIET_TO = `testfixtures@${DOMAIN}`;

  const loopAlerts = (domain: string) => stubBodies().filter((b) => String(b.subject || '').includes('Mail loop detected') && contentOf(b).includes(domain));
  const perRecipient = (bodies: any[]) => bodies.flatMap(recipients).reduce((acc: Record<string, number>, r) => ({ ...acc, [r]: (acc[r] || 0) + 1 }), {});

  test('EML-3 an auto-reply opening a ticket alerts nobody and is not assigned; one Message-ID posted twice at once is one message', async () => {
    const robot = `${unique('robot')}@e2e.example`;
    const subject = unique('EML-3 auto reply');
    await inbound({ from: robot, to: E2E_TO, subject, body: 'I am out of the office.', headers: ['Auto-Submitted: auto-replied'] });
    const auto = await waitForTicket(subject);
    // a normal ticket posted after it: once its new-ticket alert is in the stub,
    // the auto-reply's alert would have been too
    const control = await newTicket('EML-3 control');
    await waitForStub((b) => String(b.subject).includes('New ticket') && contentOf(b).includes(`#${control.ticket.number}`), 90000);
    expect(ticketField(auto.id, 'assignee_id'), 'auto-reply ticket is not auto-assigned').toBeFalsy();
    const aboutAuto = stubBodies().filter((b) => contentOf(b).includes(`#${auto.number}`) || recipients(b).includes(robot));
    expect(aboutAuto.map((b) => b.subject), 'no alert and no acknowledgement for the auto-reply').toEqual([]);

    // the same Message-ID delivered twice in parallel
    // DEFECT (intermittent, 1 of 2 runs on 7 Dec): both deliveries are processed and make two tickets with one
    // message each: inbound/process writes message_id_header and then looks for
    // an earlier delivery, so two jobs running at the same moment miss each other.
    const from = `${unique('customer')}@e2e.example`;
    const dupSubject = unique('EML-3 duplicate');
    const id = `<${unique('dup')}@e2e.example>`;
    await Promise.all([
      inbound({ from, to: E2E_TO, subject: dupSubject, body: 'twice at once', messageId: id }),
      inbound({ from, to: E2E_TO, subject: dupSubject, body: 'twice at once', messageId: id }),
    ]);
    const dup = await waitForTicket(dupSubject);
    await expect.poll(() => inboundOf(from).states.filter((s) => s === 'received').length, { timeout: 90000, intervals: [2000] }).toBe(0);
    const rows = inboundOf(from);
    expect(rows.total).toBe(2);
    expect(rows.reasons).toContain('duplicate');
    expect(messagesOf(dup.id).filter((m) => m.author_type === 'customer').length).toBe(1);
    expect(ticketBySubject(dupSubject).count).toBe(1);
  });

  test('EML-3 the 21st email from one sender in an hour is a loop; managers are alerted once, naming the domain', async () => {
    test.setTimeout(8 * 60_000);
    const domain = `${unique('loop')}.e2e.example`;
    const sender = `robot@${domain}`;
    const subject = unique('EML-3 sequential loop');
    const first = `<${unique('loop-first')}@e2e.example>`;
    for (let i = 1; i <= 21; i++) {
      // one ticket: every email after the first threads to it by In-Reply-To
      const extra = i === 1 ? [] : [`In-Reply-To: ${first}`, `References: ${first}`];
      const raw = [...headerBlock({ from: sender, to: QUIET_TO, subject: i === 1 ? subject : `Re: ${subject}`, messageId: i === 1 ? first : undefined, extra }), 'Content-Type: text/plain; charset=UTF-8', '', `Message ${i}`].join('\r\n');
      expect(await postRaw(raw, { to: QUIET_TO, envelopeFrom: sender, spf: 'pass' })).toBe(200);
      // one at a time: wait until this one is processed before the next
      await expect.poll(() => { const r = inboundOf(sender); return r.total === i && !r.states.includes('received'); }, { timeout: 60000, intervals: [1000] }).toBe(true);
    }
    const rows = inboundOf(sender);
    expect(rows.states.filter((s) => s === 'processed').length, 'the first 20 are processed').toBe(20);
    expect(rows.reasons.filter((r) => r === 'loop').length, 'the 21st is set aside as a loop').toBe(1);

    await waitForStub((b) => String(b.subject).includes('Mail loop detected') && contentOf(b).includes(domain), 90000);
    // a 22nd email is set aside too, without a second alert
    const raw = [...headerBlock({ from: sender, to: QUIET_TO, subject: `Re: ${subject}`, extra: [`In-Reply-To: ${first}`] }), 'Content-Type: text/plain; charset=UTF-8', '', 'Message 22'].join('\r\n');
    expect(await postRaw(raw, { to: QUIET_TO, envelopeFrom: sender, spf: 'pass' })).toBe(200);
    await expect.poll(() => { const r = inboundOf(sender); return r.total === 22 && !r.states.includes('received'); }, { timeout: 60000, intervals: [1000] }).toBe(true);
    await sleep(20000);
    const alerts = loopAlerts(domain);
    const counts = perRecipient(alerts);
    expect(Object.keys(counts).length, 'managers and admins are alerted').toBeGreaterThan(0);
    for (const [to, n] of Object.entries(counts)) expect(n, `alerts to ${to}`).toBe(1);
    // the alert names the domain, never the address
    for (const b of alerts) expect(contentOf(b)).not.toContain(sender);
  });

  test('EML-3 24 emails from one sender in a burst raise one mail-loop alert', async () => {
    // Fixed 21 Dec 2026 ("No mail-loop alert when the looping emails arrive in a
    // burst"): the alert used to need a count of exactly 21, which a burst skips.
    // Now the first email set aside in the hour queues it, and alert_mail_loop
    // sends at most once an hour per sender.
    test.setTimeout(6 * 60_000);
    const domain = `${unique('burst')}.e2e.example`;
    const sender = `robot@${domain}`;
    for (let batch = 0; batch < 6; batch++) {
      const statuses = await Promise.all([0, 1, 2, 3].map((k) => {
        const raw = [...headerBlock({ from: sender, to: QUIET_TO, subject: unique(`EML-3 burst ${batch * 4 + k + 1}`) }), 'Content-Type: text/plain; charset=UTF-8', '', 'burst'].join('\r\n');
        return postRaw(raw, { to: QUIET_TO, envelopeFrom: sender, spf: 'pass' });
      }));
      expect(statuses).toEqual([200, 200, 200, 200]);
    }
    await expect.poll(() => { const r = inboundOf(sender); return r.total === 24 && !r.states.includes('received'); }, { timeout: 180000, intervals: [3000] }).toBe(true);
    const rows = inboundOf(sender);
    expect(rows.reasons.filter((r) => r === 'loop').length, 'emails over the limit are set aside').toBeGreaterThanOrEqual(4);
    await expect.poll(() => loopAlerts(domain).length, { timeout: 90000, intervals: [3000], message: 'a mail-loop alert for the burst' }).toBeGreaterThan(0);
    await sleep(15000);
    const counts = perRecipient(loopAlerts(domain));
    for (const [to, n] of Object.entries(counts)) expect(n, `alerts to ${to}`).toBe(1);
  });
});

// ---------------------------------------------------------------- EML-5

test.describe('EML-5 inbound attachments and size', () => {
  test('EML-5 inline and regular attachments are stored privately with decoded sizes; cid points at the desk', async ({ request }) => {
    const customer = `${unique('customer')}@e2e.example`;
    const subject = unique('EML-5 inline');
    // 1x1 PNG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const pdf = crypto.randomBytes(5000);
    const cid = `${unique('logo')}@e2e.example`;
    const raw = multipart(headerBlock({ from: customer, to: E2E_TO, subject }), [
      { type: 'text/html', body: `<p>See the logo <img src="cid:${cid}" alt="logo"></p>` },
      { type: 'image/png', filename: 'logo.png', inline: true, contentId: cid, base64: true, body: wrap76(png.toString('base64')) },
      { type: 'application/pdf', filename: 'permit.pdf', base64: true, body: wrap76(pdf.toString('base64')) },
    ]);
    expect(await postRaw(raw, { to: E2E_TO, envelopeFrom: customer, spf: 'pass' })).toBe(200);
    const ticket = await waitForTicket(subject);
    await expect.poll(() => attachmentsOf(ticket.id).length, { timeout: 60000, intervals: [2000] }).toBe(2);
    const files = attachmentsOf(ticket.id);
    const logo = files.find((f) => f.filename === 'logo.png');
    const doc = files.find((f) => f.filename === 'permit.pdf');
    expect(logo.size).toBe(png.length);
    expect(logo.inline).toBe(true);
    expect(doc.size).toBe(pdf.length);
    expect(doc.file?.url, 'the file reached storage').toBeTruthy();
    const message = messagesOf(ticket.id).find((m) => m.author_type === 'customer');
    expect(message.body_html).toContain(`/support-desk/attachments/${logo.id}`);
    expect(message.body_html).not.toContain('cid:');
    // private: the desk URL needs a signed-in member
    const anon = await request.get(desk(`/support-desk/attachments/${doc.id}`), { maxRedirects: 0 });
    expect(anon.status(), 'anonymous download is refused').not.toBe(200);
  });

  // Large posts are made by the instance to its own webhook: from a developer
  // machine the upload of ~14 MB is slower than the platform's request limit
  // (the post is cut with 499 before the desk sees it), while SendGrid posts
  // from a fast network. Attachments are base64 "A" runs (zero bytes) of the
  // exact decoded size. wrap: 76-character lines as mail clients send them
  // (3 MiB + 7 MiB is then ~14.35 MB, over the webhook's 14,000,000-character
  // background-job limit, so it is stored inside the request; unwrapped it
  // is ~13.98 MB and goes through the background job).
  function postLargeFromInstance(o: { subject: string; from: string; sizes: Record<string, number>; wrap: boolean }) {
    const b64 = (n: number) => ({ chars: 4 * Math.floor(n / 3), tail: ['', 'AA==', 'AAA='][n % 3] });
    const max = Math.max(...Object.values(o.sizes).map((n) => b64(n).chars + 4));
    const doublings = Math.ceil(Math.log2(max / 16));
    const parts = Object.entries(o.sizes).map(([name, n]) => {
      const { chars, tail } = b64(n);
      return `
  assign body = a | slice: 0, ${chars} | append: '${tail}'
  ${o.wrap ? "assign body = body | replace_regex: '(.{76})', repl" : ''}
  assign p = '--bnd' | append: crlf | append: 'Content-Type: application/octet-stream; name="${name}"' | append: crlf | append: 'Content-Disposition: attachment; filename="${name}"' | append: crlf | append: 'Content-Transfer-Encoding: base64' | append: crlf | append: crlf | append: body | append: crlf
  assign raw = raw | append: p`;
    }).join('\n');
    return liquid(`{% liquid
  assign a = 'AAAAAAAAAAAAAAAA'
  for i in (1..${doublings})
    assign a = a | append: a
  endfor
  assign crlf = '%0D%0A' | url_decode
  assign repl = '\\1' | append: crlf
  assign raw = 'From: E2E Customer <${o.from}>' | append: crlf | append: 'To: ${E2E_TO}' | append: crlf | append: 'Subject: ${o.subject}' | append: crlf | append: 'Message-ID: <${unique('big')}@e2e.example>' | append: crlf | append: 'MIME-Version: 1.0' | append: crlf | append: 'Content-Type: multipart/mixed; boundary="bnd"' | append: crlf | append: crlf
  assign raw = raw | append: '--bnd' | append: crlf | append: 'Content-Type: text/plain; charset=UTF-8' | append: crlf | append: crlf | append: 'Large files attached.' | append: crlf
  ${parts}
  assign raw = raw | append: '--bnd--' | append: crlf
  assign envelope = { "to": ["${E2E_TO}"], "from": "${o.from}" }
  assign form = []
  assign part = { "name": "email" }
  assign part.value = raw
  assign form << part
  assign part = { "name": "envelope" }
  assign part.value = envelope | json
  assign form << part
  assign part = { "name": "SPF", "value": "pass" }
  assign form << part
  assign url = 'https://' | append: context.location.host | append: '/api/support/inbound/sendgrid/' | append: context.constants['modules/support/INBOUND_SECRET']
  graphql r = 'modules/support/uploads/send', url: url, form_data: form
  assign out = { "status": null, "size": null }
  assign out.status = r.api_call_send.response.status
  assign out.size = raw.size
  echo out | json | html_safe
%}`);
  }

  for (const wrap of [false, true]) {
    test(`EML-5 a 3 MB and a 7 MB attachment (${wrap ? '76-column lines, stored in the request' : 'one line, background job'}) are accepted (200), one ticket, both stored with decoded sizes`, async () => {
      test.setTimeout(5 * 60_000);
      const customer = `${unique('customer')}@e2e.example`;
      const subject = unique('EML-5 large');
      const sizes = { 'three.bin': 3 * 1024 * 1024, 'seven.bin': 7 * 1024 * 1024 };
      const posted = postLargeFromInstance({ subject, from: customer, sizes, wrap });
      test.info().annotations.push({ type: 'raw post size', description: String(posted.size) });
      expect(posted.size).toBeGreaterThan(wrap ? 14_000_000 : 13_000_000);
      expect(posted.status).toBe(200);
      const ticket = await waitForTicket(subject, 180000);
      await expect.poll(() => attachmentsOf(ticket.id).length, { timeout: 120000, intervals: [3000] }).toBe(2);
      expect(ticketBySubject(subject).count).toBe(1);
      const files = attachmentsOf(ticket.id);
      for (const [name, size] of Object.entries(sizes)) {
        const f = files.find((x) => x.filename === name);
        expect(f?.size, name).toBe(size);
        expect(f?.file?.url, `${name} stored`).toBeTruthy();
      }
    });
  }

  test('EML-5 an email over 16 MB never reaches the desk', async () => {
    test.setTimeout(4 * 60_000);
    const customer = `${unique('customer')}@e2e.example`;
    const subject = unique('EML-5 too large');
    const posted = postLargeFromInstance({ subject, from: customer, sizes: { 'huge.bin': 13 * 1024 * 1024 }, wrap: true });
    test.info().annotations.push({ type: 'webhook answer for the large post', description: JSON.stringify(posted) });
    expect(posted.size).toBeGreaterThan(16 * 1024 * 1024);
    await sleep(60000);
    expect(ticketBySubject(subject).count).toBe(0);
  });
});

// ---------------------------------------------------------------- EML-6

test('EML-6 mail to an inactive department goes to the default department with "routed from"; a quiet department alerts nobody', async ({ browser }) => {
  const inactive = departmentOf('testinactive');
  expect(inactive.active, 'testinactive is inactive').toBe(false);
  expect(inactive.quiet, 'testinactive is not quiet').not.toBe(true);
  const fallback = defaultDepartment();

  const customer = `${unique('customer')}@e2e.example`;
  const subject = unique('EML-6 inactive');
  await inbound({ from: customer, to: `testinactive@${DOMAIN}`, subject, body: 'Sent to an old address.' });
  const ticket = await waitForTicket(subject);
  expect(ticket.department_id).toBe(fallback.id);
  await expect.poll(() => eventsOf(ticket.id, 'routed_from_inactive').length, { timeout: 30000, intervals: [2000] }).toBe(1);
  // normal alerts: the acknowledgement and the new-ticket alert
  await waitForStub((b) => recipients(b).includes(customer) && contentOf(b).includes(String(ticket.number)), 90000);
  await waitForStub((b) => String(b.subject).includes('New ticket') && contentOf(b).includes(`#${ticket.number}`), 90000);
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await expect(page.locator('.pos-support-activity')).toContainText(`routed this ticket to ${fallback.name}: it was sent to ${inactive.name}, which is inactive`);
  await context.close();

  // quiet: kept in its own department, nobody hears about it
  const quiet = departmentOf('testfixtures');
  expect(quiet.quiet).toBe(true);
  const quietCustomer = `${unique('customer')}@e2e.example`;
  const quietSubject = unique('EML-6 quiet');
  await inbound({ from: quietCustomer, to: `testfixtures@${DOMAIN}`, subject: quietSubject, body: 'To the quiet department.' });
  const quietTicket = await waitForTicket(quietSubject);
  expect(quietTicket.department_id).toBe(quiet.id);
  // a control ticket after it: once its alerts arrive, the quiet ticket's would have
  const control = await newTicket('EML-6 control');
  await waitForStub((b) => recipients(b).includes(control.customer), 90000);
  await waitForStub((b) => String(b.subject).includes('New ticket') && contentOf(b).includes(`#${control.ticket.number}`), 90000);
  const leaked = stubBodies().filter((b) => recipients(b).includes(quietCustomer) || contentOf(b).includes(`#${quietTicket.number}`));
  expect(leaked.map((b) => b.subject)).toEqual([]);
});

// ---------------------------------------------------------------- EML-10

test('EML-10 non-production guard: redirect replaces recipients, allow_external keeps them, neither refuses; setup test and inbound check always go out', async ({ browser }) => {
  const savedRedirect = setting('email_redirect_to');
  const savedAllow = setting('email_allow_external');
  const { customer, ticket } = await newTicket('EML-10 guard');
  const { context, page } = await contextFor(browser, users.agent);
  const redirectTo = `${unique('redirect')}@e2e.example`;
  try {
    // 1. redirect: every recipient replaced, CC dropped, real ones in the subject and header
    setSetting('email_redirect_to', JSON.stringify(redirectTo));
    setSetting('email_allow_external', 'false');
    const cc = `${unique('cc')}@e2e.example`;
    const marker = unique('redirected');
    await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    await page.fill('#pos-support-body', `Answer ${marker}`);
    const addCc = page.locator('[data-support-add-cc]');
    if (await addCc.isVisible()) await addCc.click();
    await page.fill('#pos-support-cc', cc);
    await page.click('[data-support-composer] button[type=submit]');
    const redirected = await waitForStub((b) => contentOf(b).includes(marker));
    expect(recipients(redirected)).toEqual([redirectTo]);
    expect((redirected.personalizations || []).flatMap((p: any) => p.cc || [])).toEqual([]);
    expect(redirected.headers?.['X-Support-Original-To']).toContain(customer);
    expect(redirected.headers?.['X-Support-Original-To']).toContain(cc);
    expect(redirected.subject).toContain(`[test to ${customer}`);

    // 2. allow_external: the real recipient
    setSetting('email_redirect_to', '""');
    setSetting('email_allow_external', 'true');
    const real = await reply(page, ticket.id, `Answer ${unique('external')}`);
    expect(recipients(real)).toContain(customer);
    expect(real.headers?.['X-Support-Original-To']).toBeUndefined();

    // 3. neither: refused with the reason shown on the message
    setSetting('email_allow_external', 'false');
    const blocked = unique('blocked');
    await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    await page.fill('#pos-support-body', `Answer ${blocked}`);
    await page.click('[data-support-composer] button[type=submit]');
    await expect.poll(() => {
      const m = messagesOf(ticket.id).find((x) => String(x.body_text || '').includes(blocked));
      return m ? `${m.delivery_state}:${m.delivery_error}` : null;
    }, { timeout: 60000, intervals: [2000] }).toBe('failed:non_production_recipient_blocked');
    expect(stubBodies().some((b) => contentOf(b).includes(blocked))).toBe(false);
    await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    await expect(page.locator('.pos-support-thread')).toContainText('This is not a production instance');

    // the setup's test email to the admin, and mail to the desk's own inbound domain, still go out
    const inboundDomain = String(setting('inbound_domain') || '').trim().toLowerCase();
    const send = (to: string, setupTest: boolean, mark: string) => liquid(`{% liquid
  assign to = []
  assign r = { "email": "${to}", "name": null }
  assign to << r
  assign message = { "from": { "email": "e2e@${DOMAIN}", "name": "E2E" }, "subject": "EML-10 ${mark}", "text": "${mark}", "html": "<p>${mark}</p>" }
  assign message.to = to
  function res = 'modules/support/commands/email/send', message: message, setup_test: ${setupTest}
  echo res | json | html_safe
%}`);
    const setupMark = unique('setup-test');
    const setupResult = send(users.superadmin.email, true, setupMark);
    expect(setupResult.error).toBeNull();
    await waitForStub((b) => contentOf(b).includes(setupMark) && recipients(b).includes(lower(users.superadmin.email)));
    const refused = send(`${unique('someone')}@e2e.example`, false, unique('not-setup'));
    expect(refused.error).toBe('non_production_recipient_blocked');
    expect(inboundDomain, 'Settings → Email has an inbound domain').not.toBe('');
    const checkMark = unique('inbound-check');
    const checkResult = send(`check-${unique('tok')}@${inboundDomain}`, false, checkMark);
    expect(checkResult.error).toBeNull();
    await waitForStub((b) => contentOf(b).includes(checkMark));
  } finally {
    setSetting('email_redirect_to', JSON.stringify(savedRedirect ?? ''));
    setSetting('email_allow_external', JSON.stringify(savedAllow ?? true));
    await context.close();
  }
});

// ---------------------------------------------------------------- EML-11

test('EML-11 a note mentioning the agent emails them "You were mentioned in a note" with an Open ticket link and the settings footer', async ({ browser }) => {
  const { ticket } = await newTicket('EML-11 mention');
  const agent = profileOf(users.agent.email);
  expect(agent.name).toBeTruthy();
  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await page.getByRole('button', { name: 'Remove email reply' }).click();
  await page.getByRole('button', { name: /Add an internal note/ }).click();
  const marker = unique('mention');
  await page.fill('#pos-support-note', `@${agent.name} please check ${marker}`);
  await page.keyboard.press('Escape');
  await page.click('[data-support-composer] button[type=submit]');
  await expect(page.locator('.pos-support-thread')).toContainText(marker);
  const mail = await waitForStub((b) => String(b.subject).includes('You were mentioned in a note') && recipients(b).includes(lower(users.agent.email)) && contentOf(b).includes(`#${ticket.number}`), 90000);
  const html = (mail.content || []).find((c: any) => c.type === 'text/html')?.value || '';
  expect(html).toContain(`/support-desk/tickets/${ticket.id}`);
  expect(html).toContain('Open ticket');
  expect(html).toContain('You get this because of your support desk notification settings.');
  expect(mail.headers?.['Auto-Submitted']).toBe('auto-generated');
  // the writer is not told about their own note
  const self = stubBodies().filter((b) => String(b.subject).includes('You were mentioned') && contentOf(b).includes(`#${ticket.number}`) && recipients(b).includes(lower(users.superadmin.email)));
  expect(self).toHaveLength(0);
  await context.close();
});

// ---------------------------------------------------------------- SEC-9

test('SEC-9 a reply threaded by References from an unverified sender is kept, logged, and badged "Unverified sender"', async ({ browser }) => {
  // DEFECT: "The 'Unverified sender' badge doesn't appear on the ticket page"
  // (graphql/tickets/page.graphql does not fetch auth_results).
  const { customer, subject, ticket } = await newTicket('SEC-9 spoof');
  // the acknowledgement's Message-ID, as a forger who saw that email would have it
  await expect.poll(() => messagesOf(ticket.id).find((m) => m.author_type === 'system' && m.email_message_id)?.email_message_id || null, { timeout: 90000, intervals: [3000] }).not.toBeNull();
  const ack = messagesOf(ticket.id).find((m) => m.author_type === 'system' && m.email_message_id).email_message_id;
  const marker = unique('spoofed');
  const raw = [...headerBlock({ from: customer, to: E2E_TO, subject: `Re: ${subject}`, extra: [`References: ${ack}`] }), 'Content-Type: text/plain; charset=UTF-8', '', `Please change my bank details ${marker}`].join('\r\n');
  // SPF passes, but for the forger's own envelope domain; no DKIM
  expect(await postRaw(raw, { to: E2E_TO, envelopeFrom: `bounce@${unique('forger')}.example`, spf: 'pass' })).toBe(200);
  await expect.poll(() => messagesOf(ticket.id).find((m) => String(m.body_text || '').includes(marker))?.auth_results?.verified, { timeout: 90000, intervals: [3000] }).toBe(false);
  const spoofed = messagesOf(ticket.id).find((m) => String(m.body_text || '').includes(marker));
  expect(spoofed.match_reason).toBe('header');
  expect(ticketBySubject(subject).count, 'threaded, not a new ticket').toBe(1);
  expect(eventsOf(ticket.id, 'unverified_sender').length).toBe(1);

  const { context, page } = await contextFor(browser, users.agent);
  await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
  await expect(page.locator('.pos-support-activity')).toContainText('failed the sender checks');
  const card = page.locator('.pos-support-message', { hasText: marker }).last();
  await expect(card).toBeVisible();
  await expect(page.locator('.pos-support-unverified', { hasText: 'Unverified sender' })).toHaveCount(1);
  await context.close();
});

// ---------------------------------------------------------------- SLA-3

test('SLA-3 a 2-minute calendar first-reply target: due soon and breach emails to the assignee, the row shows Overdue, stale timers exit', async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const e2e = departmentOf('e2e');
  const savedPolicy = e2e.sla_policy_id;
  let policyId: string | null = null;
  const { context, page } = await contextFor(browser, users.superadmin);
  try {
    // the policy, through the editor
    await page.goto(desk('/support-desk/settings/sla'));
    await page.locator('a.pos-button-primary[data-support-sla-new]').click();
    await page.fill('#sla-new-name', unique('SLA-3 two minutes'));
    await page.check('#sla-new input[value="blank"]');
    await page.locator('#sla-new button[type=submit]').click();
    await expect(page).toHaveURL(/\/support-desk\/settings\/sla\/\d+$/);
    policyId = page.url().split('/').pop()!;
    await choose(page, '#p2_hours', 'calendar');
    await page.fill('#p2_first', '2');
    await page.click('button:has-text("Save policy")');
    await expect(page.locator('#p2_first')).toHaveValue('2');

    // assigned to the E2E department
    await page.goto(desk(`/support-desk/settings/departments?edit=${e2e.id}`));
    await choose(page, '#dep-policy', policyId);
    await page.click('form:has(#dep-policy) button[type=submit]');
    await expect.poll(() => departmentOf('e2e').sla_policy_id, { timeout: 30000 }).toBe(policyId);

    const { ticket } = await newTicket('SLA-3 breach');
    expect(ticket.priority).toBe('p2');
    const agentEmail = lower(users.agent.email);
    await expect.poll(() => ticketField(ticket.id, 'sla_state'), { timeout: 5 * 60_000, intervals: [5000] }).toBe('overdue');
    const breach = await waitForStub((b) => String(b.subject).includes('SLA breached') && contentOf(b).includes(`#${ticket.number}`) && recipients(b).includes(agentEmail), 90000);
    expect(breach).toBeTruthy();
    const dueSoon = stubBodies().filter((b) => String(b.subject).includes('SLA due soon') && contentOf(b).includes(`#${ticket.number}`));
    expect(dueSoon.flatMap(recipients), 'due-soon email to the assignee before the breach').toContain(agentEmail);
    expect(eventsOf(ticket.id, 'sla_breached').length).toBe(1);

    await page.goto(desk(`/support-desk?view=all_open&q=${encodeURIComponent(ticket.subject)}`));
    const row = page.locator('.pos-support-row', { hasText: ticket.subject });
    await expect(row.locator('.pos-support-sla-overdue')).toBeVisible();

    // a timer scheduled for an older sla_version exits without writing anything
    const version = Number(ticketField(ticket.id, 'sla_version'));
    const stale = liquid(`{% liquid
  function r = 'modules/support/commands/sla/check', ticket_id: '${ticket.id}', version: ${version - 1}, deadline: 'first_reply', kind: 'breach'
  assign out = { "r": "x" }
  assign out.r = r
  echo out | json | html_safe
%}`).r;
    expect(stale).toBeNull();
    expect(eventsOf(ticket.id, 'sla_breached').length).toBe(1);
  } finally {
    updateRecord(e2e.id, { sla_policy_id: savedPolicy });
    if (policyId) {
      const deleted = liquid(`{% liquid
  function r = 'modules/support/commands/sla_policies/delete', id: '${policyId}'
  echo r | json | html_safe
%}`);
      expect(deleted.valid, `delete policy ${policyId}`).toBe(true);
    }
    await context.close();
  }
});

// ---------------------------------------------------------------- SLA-5

test('SLA-5 the sweep keeps running every 5 minutes and ends a snooze; the watchdog restarts a stopped sweep', async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const { subject, ticket } = await newTicket('SLA-5 snooze');
  const before = setting('sweep_heartbeat');
  const until = new Date(Date.now() + 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const snoozed = liquid(`{% liquid
  function t = 'modules/support/queries/tickets/find', id: '${ticket.id}', number: null, member: null
  assign actor = { "type": "system", "id": null, "member": null }
  function r = 'modules/support/commands/tickets/snooze', ticket: t, until: '${until}', actor: actor
  assign out = { "valid": null }
  assign out.valid = r.valid
  echo out | json | html_safe
%}`);
  expect(snoozed.valid).toBe(true);
  expect(ticketField(ticket.id, 'snooze_until')).toBeTruthy();
  await sleep(60_000);
  // the next sweep run (at most 5 minutes away) ends it
  await expect.poll(() => ticketField(ticket.id, 'snooze_until'), { timeout: 6 * 60_000, intervals: [10000] }).toBeFalsy();
  const after = setting('sweep_heartbeat');
  expect(after.at > (before?.at || ''), 'the sweep wrote a new heartbeat').toBe(true);
  expect(eventsOf(ticket.id, 'unsnoozed').length).toBeGreaterThanOrEqual(1);

  const { context, page } = await contextFor(browser, users.superadmin);
  await page.goto(desk(`/support-desk?view=all_open&q=${encodeURIComponent(subject)}`));
  const row = page.locator('.pos-support-row', { hasText: subject });
  await expect(row).toBeVisible();
  await expect(row.locator('.pos-tag[title="Snoozed"]')).toHaveCount(0);
  await page.goto(desk('/support-desk/settings/integrations'));
  await expect(page.locator('p:has-text("Last run:") time')).toHaveCount(1);
  await context.close();

  // watchdog: a fresh heartbeat leaves the chain alone; a heartbeat older than
  // 15 minutes (as after a lost run) starts a new chain that runs at once
  const chain = setting('sweep_chain');
  const fresh = liquid(`{% liquid
  function settings = 'modules/support/helpers/settings'
  function r = 'modules/support/commands/maintenance/watchdog', settings: settings
  assign out = { "r": null }
  assign out.r = r
  echo out | json | html_safe
%}`).r;
  expect(fresh).toBe(false);
  expect(setting('sweep_chain')).toBe(chain);
  const restarted = liquid(`{% liquid
  assign stale = { "sweep_heartbeat": { "at": "2000-01-01T00:00:00Z" }, "sweep_started_at": "2000-01-01T00:00:00Z" }
  function r = 'modules/support/commands/maintenance/watchdog', settings: stale
  assign out = { "r": null }
  assign out.r = r
  echo out | json | html_safe
%}`).r;
  expect(restarted).toBe(true);
  const newChain = setting('sweep_chain');
  expect(newChain).not.toBe(chain);
  const restartedAt = setting('sweep_started_at');
  await expect.poll(() => setting('sweep_heartbeat')?.at >= restartedAt, { timeout: 120000, intervals: [5000], message: 'the restarted chain runs' }).toBe(true);
});

// ---------------------------------------------------------------- TIC-17

test('TIC-17 an unassigned ticket: managers get "Ticket waiting for an agent", then it goes to the on-duty manager', async ({ browser }) => {
  const admin = profileOf(users.superadmin.email);
  const member = memberOf(admin.id);
  expect(member.role).not.toBe('agent');
  const savedOnDuty = member.on_duty_manager ?? null;
  const { ticket } = await newTicket('TIC-17 escalate');
  try {
    updateRecord(member.id, { on_duty_manager: true });
    unassign(ticket.id);
    expect(ticketField(ticket.id, 'assignee_id')).toBeFalsy();
    const escalate = (stage: string) => liquid(`{% liquid
  function r = 'modules/support/commands/assignment/escalate', ticket_id: '${ticket.id}', stage: '${stage}'
  assign out = { "r": null }
  assign out.r = r
  echo out | json | html_safe
%}`).r;
    expect(escalate('alert')).toBe('alerted');
    await waitForStub((b) => String(b.subject).includes('Ticket waiting for an agent') && contentOf(b).includes(`#${ticket.number}`) && recipients(b).includes(lower(users.superadmin.email)), 90000);
    expect(escalate('assign_on_duty')).toBe('assigned');
    expect(ticketField(ticket.id, 'assignee_id')).toBe(admin.id);
    // a ticket that has an assignee is left alone
    expect(escalate('assign_on_duty')).toBeNull();
    const { context, page } = await contextFor(browser, users.superadmin);
    await page.goto(desk(`/support-desk/tickets/${ticket.id}`));
    await expect(page.locator('.pos-support-activity')).toContainText('escalated: on-duty manager');
    await context.close();
  } finally {
    updateRecord(member.id, { on_duty_manager: savedOnDuty });
  }
});

test('TIC-17 Off for more than one business day re-assigns and tells the previous assignee; Off for less, and Away, keep the ticket', async () => {
  const agent = profileOf(users.agent.email);
  const savedAvailability = memberOf(agent.id).availability;
  const offTicket = await newTicket('TIC-17 off');
  const awayTicket = await newTicket('TIC-17 away');
  expect(offTicket.ticket.assignee_id).toBe(agent.id);
  expect(awayTicket.ticket.assignee_id).toBe(agent.id);
  const reassign = (ticketId: string, at: number | null) => liquid(`{% liquid
  function r = 'modules/support/commands/assignment/reassign_if_off', ticket_id: '${ticketId}', at: ${at ?? 'null'}
  assign out = { "r": null }
  assign out.r = r
  echo out | json | html_safe
%}`).r;
  const inAWeek = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
  try {
    setAvailability(agent.id, 'away');
    expect(reassign(awayTicket.ticket.id, inAWeek), 'Away keeps the ticket').toBe(false);
    expect(ticketField(awayTicket.ticket.id, 'assignee_id')).toBe(agent.id);

    setAvailability(agent.id, 'off');
    expect(reassign(offTicket.ticket.id, null), 'Off for less than a business day keeps it').toBe(false);
    expect(ticketField(offTicket.ticket.id, 'assignee_id')).toBe(agent.id);
    expect(reassign(offTicket.ticket.id, inAWeek), 'Off for more than a business day re-assigns').toBe(true);
    expect(ticketField(offTicket.ticket.id, 'assignee_id')).not.toBe(agent.id);
    await waitForStub((b) => String(b.subject).includes('Ticket re-assigned while you were away') && contentOf(b).includes(`#${offTicket.ticket.number}`) && recipients(b).includes(lower(users.agent.email)), 90000);
  } finally {
    setAvailability(agent.id, savedAvailability || 'available');
  }
});
