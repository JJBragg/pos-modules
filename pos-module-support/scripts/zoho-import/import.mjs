#!/usr/bin/env node
// Imports a Zoho Desk export into a support desk instance (TASK-28).
//
//   node import.mjs --from ./zoho-export --mapping mapping.json --dry-run
//       Transforms only. Writes payload.json, expected-counts.json and
//       problems.json to --report (default ./import-report) and lists every
//       unmapped status, department or agent. Nothing is sent.
//
//   IMPORT_URL=https://<instance> IMPORT_SECRET=... \
//     node import.mjs --from ./zoho-export --mapping mapping.json [--only 15615,15080] [--limit 20]
//       Sends the tickets 10 at a time to /api/support/import/<secret>,
//       then raises the ticket number counter and compares the counts the
//       instance reports with the expected ones (reconciliation.md).
//       Safe to run again: imported tickets are resumed, not duplicated.
//
//   node import.mjs --reconcile ...   only the count check, nothing sent
//
// --from takes the export folder (export.mjs) or a single JSON file shaped
// like the Zoho connector sample.

import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { exportFromSample, transformAll } from './lib/transform.mjs';

const { values: args } = parseArgs({
  options: {
    from: { type: 'string' },
    mapping: { type: 'string', default: 'mapping.json' },
    report: { type: 'string', default: './import-report' },
    'dry-run': { type: 'boolean', default: false },
    reconcile: { type: 'boolean', default: false },
    only: { type: 'string' },
    limit: { type: 'string' },
    batch: { type: 'string', default: '10' },
    'allow-problems': { type: 'boolean', default: false },
  },
});

const log = (...m) => console.error(new Date().toISOString().slice(11, 19), ...m);
const readJson = async (p, fallback) => {
  try { return JSON.parse(await readFile(p, 'utf8')); } catch (e) { if (fallback !== undefined) return fallback; throw e; }
};

async function loadExport(from) {
  if (from.endsWith('.json')) return exportFromSample(await readJson(from));
  const tickets = [];
  for (const f of (await readdir(join(from, 'tickets'))).filter((f) => f.endsWith('.json'))) {
    tickets.push(await readJson(join(from, 'tickets', f)));
  }
  return {
    departments: await readJson(join(from, 'departments.json'), []),
    agents: await readJson(join(from, 'agents.json'), []),
    contacts: await readJson(join(from, 'contacts.json'), {}),
    accounts: await readJson(join(from, 'accounts.json'), {}),
    tickets,
  };
}

async function call(body) {
  const base = process.env.IMPORT_URL?.replace(/\/$/, '');
  const secret = process.env.IMPORT_SECRET;
  if (!base || !secret) throw new Error('Set IMPORT_URL and IMPORT_SECRET');
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await fetch(`${base}/api/support/import/${encodeURIComponent(secret)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 404) throw new Error('Import endpoint answered 404: is modules/support/IMPORT_SECRET set and the module deployed?');
    const text = await res.text();
    if (res.ok) return JSON.parse(text);
    log(`Instance answered ${res.status} (attempt ${attempt}): ${text.slice(0, 300)}`);
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
  throw new Error('Instance kept failing');
}

function compare(expected, actual) {
  const rows = [];
  let ok = true;
  const line = (group, key, e, a) => {
    const match = e === a;
    if (!match) ok = false;
    rows.push(`| ${group} | ${key} | ${e} | ${a} | ${match ? 'ok' : 'MISMATCH'} |`);
  };
  line('total', 'tickets', expected.tickets, actual.tickets);
  const lower = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
  for (const [group, e, a] of [
    ['status', expected.by_status, actual.by_status],
    ['department', lower(expected.by_department), lower(actual.by_department)],
  ]) {
    for (const key of new Set([...Object.keys(e), ...Object.keys(a ?? {})])) line(group, key, e[key] ?? 0, a?.[key] ?? 0);
  }
  return { ok, table: ['| group | key | expected | on instance | |', '|---|---|---|---|---|', ...rows].join('\n') };
}

// ---------- main ----------

if (!args.from) { console.error('--from <export folder or sample .json> is required'); process.exit(2); }
const mapping = await readJson(args.mapping);
const exp = await loadExport(args.from);
let { payloads, problems, expected } = transformAll(exp, mapping);

if (args.only) {
  const only = new Set(args.only.split(',').map((s) => s.trim()));
  payloads = payloads.filter((p) => only.has(p.legacy_number));
}
if (args.limit) payloads = payloads.slice(0, Number(args.limit));
if (args.only || args.limit) {
  // counts for the subset actually sent
  expected = { tickets: 0, messages: 0, by_status: {}, by_department: {} };
  for (const p of payloads) {
    expected.tickets++;
    expected.messages += p.messages.length;
    expected.by_status[p.status ?? 'unmapped'] = (expected.by_status[p.status ?? 'unmapped'] ?? 0) + 1;
    const d = (p.department ?? 'unmapped').toLowerCase();
    expected.by_department[d] = (expected.by_department[d] ?? 0) + 1;
  }
}

await mkdir(args.report, { recursive: true });
await writeFile(join(args.report, 'expected-counts.json'), JSON.stringify(expected, null, 1));
await writeFile(join(args.report, 'problems.json'), JSON.stringify(problems, null, 1));
const problemCount = Object.keys(problems).length;
log(`${payloads.length} tickets, ${expected.messages} messages; ${problemCount} tickets with problems`);
for (const [n, p] of Object.entries(problems).slice(0, 20)) log(`  #${n}: ${p.join('; ')}`);

if (args['dry-run']) {
  await writeFile(join(args.report, 'payload.json'), JSON.stringify(payloads, null, 1));
  log(`Dry run: wrote ${args.report}/payload.json, expected-counts.json, problems.json`);
  process.exit(problemCount ? 1 : 0);
}

if (!args.reconcile) {
  const blocking = payloads.filter((p) => !p.status || !p.department || !p.requester.email);
  if (blocking.length && !args['allow-problems']) {
    log(`${blocking.length} tickets have no status, department or requester. Fix mapping.json or pass --allow-problems to skip them.`);
    process.exit(1);
  }
  const sendable = payloads.filter((p) => p.status && p.department && p.requester.email);
  const results = [];
  const size = Number(args.batch);
  for (let i = 0; i < sendable.length; i += size) {
    const batch = sendable.slice(i, i + size);
    const answer = await call({ action: 'tickets', tickets: batch });
    for (const r of answer.results) {
      const sent = batch.find((p) => p.legacy_number === r.legacy_number);
      r.expected_messages = sent?.messages.length;
      results.push(r);
      if (!r.valid) log(`  #${r.legacy_number} refused: ${JSON.stringify(r.errors)}`);
      for (const w of r.warnings ?? []) log(`  #${r.legacy_number}: ${w}`);
    }
    log(`${Math.min(i + size, sendable.length)}/${sendable.length} sent`);
  }
  await writeFile(join(args.report, 'results.json'), JSON.stringify(results, null, 1));
  const finish = await call({ action: 'finish' });
  log(`Ticket number counter is now ${finish.finish?.counter}`);
}

const { counts } = await call({ action: 'counts' });
const results = await readJson(join(args.report, 'results.json'), []);
const refused = results.filter((r) => !r.valid);
const short = results.filter((r) => r.valid && r.messages_created + r.messages_skipped < r.expected_messages);
const datesLost = results.filter((r) => r.valid && r.dates_kept === false);
const { ok, table } = compare(expected, counts);
const md = [
  '# Zoho import reconciliation',
  '',
  `Instance: ${process.env.IMPORT_URL}  `,
  `Run: ${new Date().toISOString()}`,
  '',
  `Counts ${ok ? 'match' : 'DO NOT match'}. ${expected.messages} messages expected.`,
  args.only || args.limit ? '\nThis run sent a subset (--only/--limit), so the instance totals include any tickets imported earlier.\n' : '',
  table,
  '',
  `- Tickets refused: ${refused.length}${refused.length ? ' (' + refused.map((r) => r.legacy_number).join(', ') + ')' : ''}`,
  `- Tickets with fewer messages than exported: ${short.length}${short.length ? ' (' + short.map((r) => r.legacy_number).join(', ') + ')' : ''}`,
  `- Original created dates kept: ${counts.dates_kept} of ${counts.dates_checked} imported tickets${datesLost.length ? `; ${datesLost.length} tickets in this run got the import date instead` : ''}`,
  `- Tickets with mapping problems: ${problemCount} (see problems.json)`,
].join('\n');
await writeFile(join(args.report, 'reconciliation.md'), md);
console.log(md);
process.exit(ok && !refused.length && !short.length ? 0 : 1);
