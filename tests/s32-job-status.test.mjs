/* S32 (4 Dec 2026, Bagian 4): a job that did not finish is not drawn as a finished one.
 *
 * The solver now ends a design job as `done` (with a preview), `needs_input` (a question is open) or `failed` (it
 * produced nothing it can show). The 4 Dec nozzle test ended in 10 s with 0 previews and the panel kept polling and
 * drew a finished-looking header. This checks what index.html actually ships:
 *   * the poll stops on `needs_input` and keeps the reason and the questions;
 *   * the header names the state, with the warning/red class instead of a finished one;
 *   * the reason (and the questions) is shown, not only kept in the JSON;
 *   * neither state is routed through `jobFinish`, which is the "finished design" path.
 *
 *   node tests/s32-job-status.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

const between = (a, b) => {
  const i = html.indexOf(a);
  if (i < 0) throw new Error(a + ' not found in index.html');
  const j = html.indexOf(b, i);
  if (j < 0) throw new Error(b + ' not found after ' + a);
  return html.slice(i, j);
};

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

/* ---- the shipped `jobApplyStatus`, taken out of index.html and run in a Node sandbox */
function source(name) {
  const at = html.indexOf(`function ${name}(`);
  if (at < 0) throw new Error(`${name} is not in index.html`);
  let depth = 0;
  for (let k = html.indexOf('{', at); k < html.length; k++) {
    if (html[k] === '{') depth++;
    else if (html[k] === '}') { depth--; if (depth === 0) return html.slice(at, k + 1); }
  }
  throw new Error(`${name} has no closing brace`);
}
const ctx = {
  L: (en) => en, String, Number, Array, Object, JSON, Math, console,
  h: (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(), append(...m) { this.kids.push(...m.flat()); } }),
  document: undefined,
};
vm.createContext(ctx);
vm.runInContext([source('jobRedRows'), source('jobApplyStatus')].join('\n')
  + '\nglobalThis.__apply = jobApplyStatus;'
  /* the terminal list and the label helper the page uses around it */
  , Object.assign(ctx, { JOB_TERMINAL: ['done', 'needs_input', 'failed', 'not_finished', 'unverified', 'stopped', 'ai_timeout'] }));
const apply = (body, job = { status: 'running' }) => { ctx.__apply(job, body); return job; };

check('the poll stops on needs_input and keeps the reason and the questions', () => {
  /* Bagian 1 of 10 Dec 2026: the terminal branches live in `jobApplyStatus`, which `pollJob` calls. This check
   * RUNS that function on a needs_input body instead of reading its source (Bagian 6: a regex passes when the
   * code never runs). */
  const job = apply({ status: 'needs_input', job_reason: 'Which wall?', questions: [{ k: 'wall', text: '3 mm?' }] });
  ok(job.status === 'needs_input', 'the job status is not carried over: ' + job.status);
  ok(/Which wall/.test(job.error), 'the reason is not kept: ' + job.error);
  ok(Array.isArray(job.questions) && job.questions.length === 1, 'the questions are not kept');
  ok(apply({ status: 'needs_input' }).questions.length === 0, 'a body with no questions leaves an undefined list');
});

check('a needs_input job is not sent through the finished-design path', () => {
  /* Bagian 1 of 10 Dec 2026: the terminal branches live in `jobApplyStatus`, which `pollJob` calls. */
  const poll = between('function jobApplyStatus(job, b)', 'async function jobFinish(');
  const start = poll.indexOf("b.status === 'needs_input'");
  const branch = poll.slice(start, poll.indexOf('else if', start) < 0 ? undefined : poll.indexOf('else if', start));
  ok(!/jobFinish/.test(branch), 'needs_input calls jobFinish, the finished path');
});

check('the header names needs_input and failed, not "stopped"', () => {
  const head = between('const headText =', 'const head = h(');
  ok(/needs_input/.test(head) && /failed/.test(head), 'the header does not know the two states');
  ok(/needs a number|butuh angka/i.test(head), 'no words for needs_input');
  ok(/failed|gagal/i.test(head), 'no words for failed');
});

check('the header carries a warning class, not a finished one', () => {
  const head = between('const head = h(', 'box.append(head)');
  ok(/job-h ' \+ \(job\.status === 'failed' \? 'bad'/.test(head), 'the failed state has no red class');
  ok(/'warn'/.test(head), 'the needs_input state has no warning class');
  ok(/\.job-h\.warn b\{color:#e8b64c\}/.test(html) && /\.job-h\.bad b\{color:#ff9b9b\}/.test(html),
    'the warning/red styles are missing');
});

check('the reason and the open questions are shown, not only stored', () => {
  const block = between("if ((job.status === 'needs_input' || job.status === 'failed')", '/* rule A: the variant count');
  ok(/warnbox/.test(block), 'no visible box');
  ok(/job\.error/.test(block), 'the reason is not shown');
  ok(/job\.questions/.test(block), 'the questions are not shown');
  ok(/bad/.test(block), 'a failed job is not drawn red');
});

check('the panel no longer calls every other status "stopped"', () => {
  const head = between('const headText =', 'const head = h(');
  ok(!/job\.status === 'done' \? L\('Design job finished', 'Job desain selesai'\) : L\('Design job stopped'/.test(head),
    'the old two-way header is still there');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
