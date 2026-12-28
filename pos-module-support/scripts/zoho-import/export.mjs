#!/usr/bin/env node
// Exports Zoho Desk tickets with their history to a folder of JSON files
// (TASK-28): every open ticket and the tickets closed in the last N months,
// each with its threads (full content), private comments and, unless
// --no-message-ids, the original Message-ID headers. Also departments,
// agents, contacts and accounts. Read-only against Zoho.
//
// Resumable: a ticket whose file exists is skipped, so run it again after
// a stop or when the daily API credit limit runs out.
//
//   ZOHO_ORG_ID=... ZOHO_CLIENT_ID=... ZOHO_CLIENT_SECRET=... ZOHO_REFRESH_TOKEN=... \
//     node export.mjs --out ./zoho-export [--closed-months 12] [--dc com]
//     [--department <id>] [--limit 50] [--no-message-ids] [--attachments]

import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ZohoDesk } from './lib/zoho.mjs';
import { parseHeaders } from './lib/transform.mjs';

const { values: args } = parseArgs({
  options: {
    out: { type: 'string', default: './zoho-export' },
    'closed-months': { type: 'string', default: '12' },
    dc: { type: 'string', default: process.env.ZOHO_DC || 'com' },
    department: { type: 'string', multiple: true },
    limit: { type: 'string' },
    'no-message-ids': { type: 'boolean', default: false },
    attachments: { type: 'boolean', default: false },
  },
});

const log = (...m) => console.error(new Date().toISOString().slice(11, 19), ...m);
const exists = (p) => access(p).then(() => true, () => false);
const save = (p, data) => writeFile(p, JSON.stringify(data, null, 1));

const zoho = new ZohoDesk({
  dc: args.dc,
  orgId: process.env.ZOHO_ORG_ID,
  clientId: process.env.ZOHO_CLIENT_ID,
  clientSecret: process.env.ZOHO_CLIENT_SECRET,
  refreshToken: process.env.ZOHO_REFRESH_TOKEN,
  accessToken: process.env.ZOHO_ACCESS_TOKEN,
  log,
});

const out = args.out;
await mkdir(join(out, 'tickets'), { recursive: true });
if (args.attachments) await mkdir(join(out, 'attachments'), { recursive: true });

const cutoff = new Date();
cutoff.setMonth(cutoff.getMonth() - Number(args['closed-months']));
const limit = args.limit ? Number(args.limit) : Infinity;

// 1. departments and agents
const departments = [];
for await (const d of zoho.list('/departments', {}, 200)) departments.push(d);
await save(join(out, 'departments.json'), departments);
const agents = [];
for await (const a of zoho.list('/agents', {}, 200)) agents.push(a);
await save(join(out, 'agents.json'), agents);
log(`${departments.length} departments, ${agents.length} agents`);

// 2. ticket list: open tickets, and closed ones closed after the cutoff
const wantedDepartments = args.department ?? departments.map((d) => d.id);
const chosen = [];
for (const departmentId of wantedDepartments) {
  for await (const t of zoho.list('/tickets', { departmentId, sortBy: 'createdTime' }, 100)) {
    const closed = (t.statusType ?? '').toLowerCase() === 'closed';
    if (closed && t.closedTime && new Date(t.closedTime) < cutoff) continue;
    chosen.push(t);
  }
}
log(`${chosen.length} tickets to export (closed since ${cutoff.toISOString().slice(0, 10)} or still open)`);
await save(join(out, 'ticket-list.json'), chosen.map((t) => ({ id: t.id, ticketNumber: t.ticketNumber, statusType: t.statusType })));

// 3. each ticket with its conversation
const contactIds = new Set();
const accountIds = new Set();
let done = 0;
for (const summary of chosen) {
  if (done >= limit) break;
  done++;
  const file = join(out, 'tickets', `${summary.ticketNumber}.json`);
  if (await exists(file)) {
    const old = JSON.parse(await readFile(file, 'utf8'));
    if (old.ticket.contactId) contactIds.add(old.ticket.contactId);
    for (const id of old.ticket.secondaryContacts ?? []) contactIds.add(id);
    if (old.ticket.accountId) accountIds.add(old.ticket.accountId);
    continue;
  }
  const ticket = await zoho.get(`/tickets/${summary.id}`);
  if (!ticket) continue;
  const conversations = [];
  for await (const c of zoho.list(`/tickets/${summary.id}/conversations`, {}, 100)) conversations.push(c);
  const threads = [];
  const comments = [];
  for (const c of conversations) {
    if (c.type === 'comment') { comments.push(c); continue; }
    const detail = (await zoho.get(`/tickets/${summary.id}/threads/${c.id}`, { include: 'plainText' })) ?? c;
    if (!args['no-message-ids'] && (detail.channel ?? '').toUpperCase() === 'EMAIL') {
      try {
        const original = await zoho.get(`/tickets/${summary.id}/threads/${c.id}/originalContent`);
        const text = typeof original === 'string' ? original : original?.content ?? '';
        detail.originalHeaders = parseHeaders(text);
      } catch (e) {
        detail.originalHeadersError = String(e.message).slice(0, 200);
      }
    }
    if (args.attachments) {
      for (const a of detail.attachments ?? []) {
        const path = join(out, 'attachments', `${a.id}-${a.name}`.replace(/[/\\]/g, '_'));
        if (await exists(path)) continue;
        const bytes = await zoho.get(new URL(a.href).pathname.replace(/^\/api\/v1/, ''), {}, { raw: true });
        if (bytes) await writeFile(path, bytes);
      }
    }
    threads.push(detail);
  }
  if (ticket.contactId) contactIds.add(ticket.contactId);
  for (const id of ticket.secondaryContacts ?? []) contactIds.add(id);
  if (ticket.accountId) accountIds.add(ticket.accountId);
  await save(file, { ticket, threads, comments });
  if (done % 25 === 0) log(`${done}/${Math.min(chosen.length, limit)} tickets, ${zoho.calls} API calls so far`);
}

// 4. contacts and accounts the tickets refer to
async function fetchAll(ids, path, name) {
  const file = join(out, `${name}.json`);
  const known = (await exists(file)) ? JSON.parse(await readFile(file, 'utf8')) : {};
  for (const id of ids) {
    if (known[id]) continue;
    known[id] = (await zoho.get(`${path}/${id}`)) ?? { id, missing: true };
  }
  await save(file, known);
  return Object.keys(known).length;
}
const contacts = await fetchAll(contactIds, '/contacts', 'contacts');
const accounts = await fetchAll(accountIds, '/accounts', 'accounts');
log(`Done: ${done} tickets, ${contacts} contacts, ${accounts} accounts, ${zoho.calls} API calls`);
