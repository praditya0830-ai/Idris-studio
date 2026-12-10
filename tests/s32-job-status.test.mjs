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

check('the poll stops on needs_input and keeps the reason and the questions', () => {
  /* Bagian 1 of 10 Dec 2026: the terminal branches live in `jobApplyStatus`, which `pollJob` calls. */
  const poll = between('function jobApplyStatus(job, b)', 'async function jobFinish(');
  ok(/JOB_TERMINAL\.includes\(st\)/.test(poll) && /needs_input/.test(html), 'the poll has no needs_input branch');
  const branch = poll.slice(poll.indexOf("b.status === 'needs_input'"));
  ok(/job\.status = 'needs_input'/.test(branch), 'the job status is not carried over');
  ok(/job\.reason|job\.error = String\(b\.job_reason/.test(branch), 'the reason is not kept');
  ok(/job\.questions = Array\.isArray\(b\.questions\)/.test(branch), 'the questions are not kept');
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
