// Turns a Zoho Desk export (export.mjs folder, or the connector-shaped
// sample file) into the support module's import payload: one object per
// ticket for commands/tickets/import. Pure functions, no I/O.

import { unwrap } from './zoho.mjs';

// ---------- small parsers ----------

// "\"Name\"<a@b.com>,<c@d.com>, e@f.com," -> ['a@b.com','c@d.com','e@f.com']
export function parseAddresses(value) {
  if (!value) return [];
  const found = String(value).match(/[^\s<>",;:()]+@[^\s<>",;:()]+\.[^\s<>",;:()]+/g) ?? [];
  return [...new Set(found.map((a) => a.toLowerCase()))];
}

export function parseName(value) {
  const m = String(value ?? '').match(/^\s*"?([^"<]*?)"?\s*</);
  return m && m[1].trim() ? m[1].trim() : null;
}

// Header block of a raw RFC 822 message -> { message_id, in_reply_to, references }
export function parseHeaders(raw) {
  const text = String(raw ?? '');
  const end = text.search(/\r?\n\r?\n/);
  const head = (end >= 0 ? text.slice(0, end) : text).replace(/\r?\n[ \t]+/g, ' ');
  const get = (name) => {
    const m = head.match(new RegExp(`^${name}:\\s*(.*)$`, 'im'));
    return m ? m[1].trim() : null;
  };
  const ids = (v) => (v ? v.match(/<[^<>\s]+>/g) ?? [] : []);
  return {
    message_id: ids(get('Message-ID'))[0] ?? null,
    in_reply_to: ids(get('In-Reply-To'))[0] ?? null,
    references: ids(get('References')),
  };
}

export function htmlToText(html) {
  return String(html ?? '')
    .replace(/<(br|\/p|\/div|\/li|\/tr)[^>]*>/gi, '\n')
    .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const iso = (v) => (v ? new Date(v).toISOString() : null);

// ---------- loading ----------

// The sample file JJ exported through the Zoho connector:
// { departments, tickets: { num: {data} }, threads: { num: {data:{data:[]}} },
//   thread_detail: { "num/threadId (...)": {data} }, conversations: { "num (...)": {data:{data:[]}} } }
export function exportFromSample(sample) {
  const departments = unwrap(sample.departments)?.data ?? [];
  const details = {};
  for (const [key, v] of Object.entries(sample.thread_detail ?? {})) {
    const d = unwrap(v);
    details[key.split(' ')[0].split('/')[1] ?? d.id] = d;
  }
  const conversationsByNumber = {};
  for (const [key, v] of Object.entries(sample.conversations ?? {})) {
    conversationsByNumber[key.split(' ')[0]] = unwrap(v)?.data ?? [];
  }
  const tickets = [];
  for (const [number, v] of Object.entries(sample.tickets ?? {})) {
    const ticket = unwrap(v);
    const conv = conversationsByNumber[number];
    let threads = unwrap(sample.threads?.[number])?.data ?? [];
    let comments = [];
    if (conv) {
      threads = conv.filter((c) => c.type !== 'comment');
      comments = conv.filter((c) => c.type === 'comment');
    }
    threads = threads.map((t) => ({ ...t, ...(details[t.id] ?? {}) }));
    tickets.push({ ticket, threads, comments });
  }
  return { departments, agents: [], contacts: {}, accounts: {}, tickets };
}

// ---------- mapping ----------

export function mapStatus(ticket, mapping) {
  return mapping.statuses?.[ticket.status] ?? mapping.statusTypes?.[ticket.statusType] ?? null;
}

export function mapPriority(ticket, mapping) {
  const fromField = ticket.priority ? mapping.priorities?.[ticket.priority] : null;
  if (fromField) return fromField;
  // Zoho priorities like "P1 (high)" carry the level themselves
  const inField = String(ticket.priority ?? '').match(/\bP([0-3])\b/i);
  if (inField) return `p${inField[1]}`;
  if (mapping.prioritySubjectPrefix !== false) {
    const m = String(ticket.subject ?? '').match(/^\W*P([0-3])\b/i);
    if (m) return `p${m[1]}`;
  }
  return mapping.defaultPriority ?? 'p2';
}

// ---------- one ticket ----------

export function transformTicket({ ticket, threads = [], comments = [] }, ctx) {
  const { mapping, departments = [], agents = [], contacts = {} } = ctx;
  const problems = [];
  const deskAddresses = (mapping.ignoreAddresses ?? []).map((a) => a.toLowerCase());
  const isDeskAddress = (email) =>
    deskAddresses.some((p) => (p.startsWith('@') ? email.endsWith(p) : email === p));
  // agents seen in this ticket's threads and comments, for when the agents
  // export lacks someone (or there is none, as in the connector sample)
  const seenAgents = {};
  for (const t of threads) if ((t.author?.type ?? '').toUpperCase() === 'AGENT' && t.author.email) seenAgents[t.author.id] = t.author.email;
  for (const c of comments) if (c.commenter?.email) seenAgents[c.commenter.id ?? c.commenterId] = c.commenter.email;
  const agentEmails = new Set([...agents.map((a) => a.emailId ?? a.email), ...Object.values(seenAgents)].filter(Boolean).map((e) => e.toLowerCase()));
  const agentEmail = (id) => {
    const a = agents.find((x) => x.id === id);
    const email = a?.emailId ?? a?.email ?? seenAgents[id] ?? null;
    return email ? (mapping.agents?.[email.toLowerCase()] ?? email.toLowerCase()) : null;
  };
  const mapAgentEmail = (email) => (email ? (mapping.agents?.[email.toLowerCase()] ?? email.toLowerCase()) : null);

  const status = mapStatus(ticket, mapping);
  if (!status) problems.push(`no status mapping for "${ticket.status}" (${ticket.statusType})`);

  const zohoDepartment = departments.find((d) => d.id === ticket.departmentId);
  const department = mapping.departments?.[ticket.departmentId] ?? mapping.departments?.[zohoDepartment?.name] ?? null;
  if (!department) problems.push(`no department mapping for ${zohoDepartment?.name ?? ticket.departmentId}`);

  const contact = contacts[ticket.contactId];
  const requesterEmail = (contact?.email ?? ticket.email ?? '').toLowerCase() || null;
  const requesterName = contact
    ? [contact.firstName, contact.lastName].filter(Boolean).join(' ') || null
    : null;
  if (!requesterEmail) problems.push('no requester email');

  let assigneeEmail = ticket.assigneeId ? agentEmail(ticket.assigneeId) : null;
  if (ticket.assigneeId && !assigneeEmail) {
    assigneeEmail = mapping.agentIds?.[ticket.assigneeId] ?? null;
    if (!assigneeEmail) problems.push(`assignee ${ticket.assigneeId} not in agents export or mapping.agentIds`);
  }

  const messages = [];
  const cc = new Set();
  for (const t of threads) {
    const direction = (t.direction ?? '').toLowerCase();
    const authorType = (t.author?.type ?? '').toUpperCase();
    let author_type = 'customer';
    if (direction === 'out') author_type = t.author ? 'agent' : 'system';
    else if (authorType === 'AGENT') author_type = 'agent';
    const from = parseAddresses(t.fromEmailAddress)[0] ?? t.author?.email?.toLowerCase() ?? null;
    const to = parseAddresses(t.to);
    const ccs = parseAddresses(t.cc);
    for (const e of [...to, ...ccs]) if (!isDeskAddress(e) && e !== requesterEmail && !agentEmails.has(e)) cc.add(e);
    const html = t.content && !String(t.content).startsWith('[REDACTED') ? t.content : null;
    const plain = t.plainText ?? (html ? htmlToText(html) : null);
    const headers = t.originalHeaders ?? {};
    messages.push({
      legacy_id: `zoho-thread-${t.id}`,
      kind: 'message',
      author_type,
      author_email: author_type === 'agent' ? mapAgentEmail(t.author?.email ?? from) : (t.author?.email ?? from)?.toLowerCase() ?? null,
      author_name: t.author?.name ?? parseName(t.fromEmailAddress),
      visibility: t.visibility === 'private' ? 'internal' : 'public',
      from_email: from,
      to_emails: to,
      cc_emails: ccs,
      subject: ticket.subject,
      body_html: html,
      body_text: plain ?? (t.summary && !String(t.summary).startsWith('[REDACTED') ? t.summary : null),
      email_message_id: headers.message_id ?? null,
      in_reply_to: headers.in_reply_to ?? null,
      reference_ids: headers.references ?? [],
      attachment_names: (t.attachments ?? []).map((a) => a.name),
      created_at: iso(t.createdTime ?? t.sendDateTime),
    });
  }
  for (const c of comments) {
    messages.push({
      legacy_id: `zoho-comment-${c.id}`,
      kind: 'note',
      author_type: 'agent',
      author_email: mapAgentEmail(c.commenter?.email),
      author_name: c.commenter?.name ?? null,
      visibility: 'internal',
      from_email: c.commenter?.email?.toLowerCase() ?? null,
      to_emails: [],
      cc_emails: [],
      subject: null,
      body_html: c.content && !String(c.content).startsWith('[REDACTED') ? c.content : null,
      body_text: c.content && !String(c.content).startsWith('[REDACTED') ? htmlToText(c.content) : null,
      email_message_id: null,
      in_reply_to: null,
      reference_ids: [],
      attachment_names: (c.attachments ?? []).map((a) => a.name),
      created_at: iso(c.commentedTime ?? c.modifiedTime),
    });
  }
  for (const m of messages) {
    if (!m.body_html && !m.body_text) m.body_text = '(no message content in the Zoho export)';
  }
  messages.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const expectedThreads = Number(ticket.threadCount ?? threads.length);
  if (threads.length < expectedThreads) problems.push(`has ${threads.length} of ${expectedThreads} threads`);

  return {
    payload: {
      legacy_number: String(ticket.ticketNumber),
      source: 'Zoho Desk',
      subject: ticket.subject,
      status,
      priority: mapPriority(ticket, mapping),
      channel: mapping.channels?.[ticket.channel] ?? 'email',
      department,
      requester: { email: requesterEmail, name: requesterName },
      assignee_email: assigneeEmail,
      cc: [...cc],
      tags: [],
      created_at: iso(ticket.createdTime),
      updated_at: iso(ticket.modifiedTime),
      closed_at: iso(ticket.closedTime),
      messages,
    },
    problems,
  };
}

// ---------- whole export ----------

export function transformAll(exp, mapping) {
  const ctx = { mapping, departments: exp.departments, agents: exp.agents, contacts: exp.contacts };
  const payloads = [];
  const problems = {};
  const expected = { tickets: 0, messages: 0, by_status: {}, by_department: {} };
  for (const item of exp.tickets) {
    if (item.ticket.isSpam && mapping.skipSpam !== false) continue;
    const { payload, problems: p } = transformTicket(item, ctx);
    if (p.length) problems[payload.legacy_number] = p;
    payloads.push(payload);
    expected.tickets++;
    expected.messages += payload.messages.length;
    const s = payload.status ?? 'unmapped';
    expected.by_status[s] = (expected.by_status[s] ?? 0) + 1;
    const d = (payload.department ?? 'unmapped').toLowerCase();
    expected.by_department[d] = (expected.by_department[d] ?? 0) + 1;
  }
  payloads.sort((a, b) => Number(a.legacy_number) - Number(b.legacy_number));
  return { payloads, problems, expected };
}
