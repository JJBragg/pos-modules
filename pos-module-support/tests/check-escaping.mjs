// Static check run by tests/ci-static.sh (CX-65 F1): every {{ }} output in the
// module's views must be safe whatever the host's
// `escape_output_instead_of_sanitize` flag is.
//
// With the flag on, platformOS HTML-escapes plain {{ }} output; with it off,
// output is only sanitised, so quotes break out of attributes and <b>, <a>,
// <img> render. `| escape` and `| t_escape` are not a fix: with the flag on
// `escape` is escaped twice, with it off the sanitiser decodes its &quot;
// again and `t_escape` does not escape its arguments at all.
// `| raw_escape_string` as the LAST filter escapes exactly once in both modes.
//
// An output passes when it ends with a filter whose result is safe
// (raw_escape_string, sanitize, a translation without arguments, url_encode,
// a number or date filter, `json | html_safe` for JSON responses), or when it
// is a literal or a value that can only be an id, a number or a token.
// Anything else (a name, an email, a subject, a label, a translation with
// arguments, a URL) must end in `| raw_escape_string`.
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const VIEWS = path.join(ROOT, 'modules/support/public/views');

const SAFE_LAST_FILTER = new RegExp('\\|\\s*(' + [
  'raw_escape_string',
  'sanitize(\\s*:.*)?',
  't', // translation without arguments: module-owned text
  'url_encode',
  'asset_url', 'asset_path',
  'plus\\s*:.*', 'minus\\s*:.*', 'times\\s*:.*', 'divided_by\\s*:.*', 'modulo\\s*:.*',
  'round(\\s*:.*)?', 'ceil', 'floor', 'abs', 'size',
  'l(\\s*:.*)?', 'date\\s*:.*', 'to_time(\\s*:.*)?',
  'json\\s*\\|\\s*html_safe',
].join('|') + ')\\s*$', 's');

// Values that are ids, numbers, flags or tokens, never free text.
const SAFE_VALUE = new RegExp('^(' + [
  "'[^']*'", '"[^"]*"', '-?\\d+(\\.\\d+)?',
  'context\\.authenticity_token',
  '[a-z_][a-z0-9_.\\[\\]]*(\\.id|_id|\\.number|_number)',
  'forloop\\.(index0?|rindex0?|length|first|last)',
].join('|') + ')$');

// Markup that is HTML on purpose and already safe for output: the rendered
// page body and the host's head scripts (core headscripts hook).
const INTENDED_HTML = new Set([
  'modules/support/public/views/partials/shell.liquid {{ content }}',
  'modules/support/public/views/layouts/support.liquid {{ host_head }}',
  'modules/support/public/views/layouts/portal.liquid {{ host_head }}',
  'modules/support/public/views/layouts/portal.liquid {{ content_for_layout }}',
]);

const files = [];
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith('.liquid')) files.push(full);
  }
})(VIEWS);

const problems = [];
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const rel = path.relative(ROOT, file);
  const lineOf = (index) => src.slice(0, index).split('\n').length;
  // {% raw %} blocks and {% comment %} / {% doc %} bodies are not output
  // and neither are `# …` comment lines inside {% liquid %} or {% # … %}
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  const stripped = src
    .replace(/\{%-?\s*(raw|comment|doc)\s*-?%\}[\s\S]*?\{%-?\s*end\1\s*-?%\}/g, blank)
    .replace(/\{%-?\s*#[\s\S]*?%\}/g, blank)
    .replace(/^\s*#.*$/gm, blank);
  for (const m of stripped.matchAll(/\{\{-?([\s\S]*?)-?\}\}/g)) {
    const expr = m[1].trim();
    const at = `${rel}:${lineOf(m.index)}: {{ ${expr} }}`;
    if (/\|\s*(escape|escape_once|t_escape)\b/.test(expr) || /\|\s*html_safe\b/.test(expr.replace(/\|\s*json\s*\|\s*html_safe\s*$/, ''))) {
      problems.push(`${at} (escape, t_escape and html_safe depend on the host flag: use | raw_escape_string as the last filter)`);
      continue;
    }
    if (SAFE_VALUE.test(expr) || SAFE_LAST_FILTER.test(expr)) continue;
    if (INTENDED_HTML.has(`${rel} {{ ${expr} }}`)) continue;
    problems.push(at);
  }
  // t_escape is not safe with the flag off, also when assigned and printed later
  for (const m of stripped.matchAll(/\|\s*t_escape\b/g)) {
    problems.push(`${rel}:${lineOf(m.index)}: | t_escape (use | t and | raw_escape_string on output)`);
  }
}

if (problems.length) {
  console.log('check-escaping: outputs that are not escaped in both escaping modes:');
  for (const p of problems) console.log('  ' + p);
  process.exit(1);
}
console.log('check-escaping: ok');
