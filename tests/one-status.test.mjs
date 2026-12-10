/* One status, and a timeout that is shown (Parts 2 and 3, 10 Dec 2026).
 *
 * Evidence (Manus session A): the API said `done` next to `one_status: not_finished` and "0 of 5 variants were built
 * and measured". Brief #7 spun for ever because a design call had no total limit.
 *
 * This checks what index.html actually ships:
 *   * the poll reads `one_status` and does not call a job done when the one status says otherwise;
 *   * `ai_timeout` (and `not_finished`) are states the panel names, with their reason, not a spinner;
 *   * only `done` from the one status goes through `jobFinish`, the finished-design path.
 *
 *   node tests/one-status.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

const between = (a, b) => {
  const i = html.indexOf(a);
  if (i < 0) throw new Error(a + ' not found in index.html');
  const j = html.indexOf(b, i);
  return html.slice(i, j < 0 ? undefined : j);
};

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

const poll = between('function jobApplyStatus(job, b)', '/* ---- rule 5: a variant that carries a feature tree');

check('the poll reads the one status before it calls a job done', () => {
  ok(/b\.one_status/.test(poll), 'the poll never reads b.one_status');
  ok(/oneState === 'done'/.test(poll) && /return 'finish'/.test(poll),
    'a done job is not checked against the one status before it is finished');
  ok(/JOB_TERMINAL\.includes\(oneState\)/.test(poll),
    'the one status is not what the job status becomes');
});

check('only a done one status goes through jobFinish', () => {
  const poll_ = between('async function pollJob(job)', '/* ---- rule 5: a variant that carries a feature tree');
  ok(/jobApplyStatus\(job, b\)/.test(poll_), 'the poll does not use the one terminal function');
  ok(/verdict === 'finish'[)\s]*await jobFinish/.test(poll_), 'jobFinish is not guarded by the finish verdict');
  const apply = between('function jobApplyStatus(job, b)', 'async function pollJob(job)');
  const finishAt = apply.indexOf("return 'finish'");
  const oneAt = apply.indexOf("oneState === 'done'");
  ok(oneAt > 0 && oneAt < finishAt, 'the finish verdict comes before the one status is read');
  ok((apply.match(/return 'finish'/g) || []).length === 1, 'more than one path returns finish');
});

check('ai_timeout is a state the panel names, with its reason', () => {
  ok(/JOB_TERMINAL = \['done', 'needs_input', 'failed', 'not_finished', 'unverified', 'not_checked', 'stopped', 'ai_timeout'\]/
    .test(html), 'the terminal list has no ai_timeout or not_checked');
  ok(/st === 'ai_timeout'/.test(poll), 'the timeout has no words of its own');
  const head = between('const headText =', 'const head = h(');
  ok(/ai_timeout/.test(head), 'the header does not know ai_timeout');
  ok(/did not answer in time|tidak menjawab tepat waktu/i.test(head), 'no words for ai_timeout');
  ok(/not_finished/.test(head), 'the header does not know not_finished');
  ok(/unverified/.test(head), 'the header does not know unverified');
  ok(/AI timeout|Batas waktu AI/i.test(html), 'the reason box has no label for a timeout');
});

check('the timeout and unfinished states are not drawn as a finished design', () => {
  ok(/job\.status === 'ai_timeout' \? ' bad'/.test(html), 'ai_timeout has no red class');
  ok(/job\.status === 'not_finished' \|\| job\.status === 'not_checked' \|\| job\.status === 'unverified' \? ' warn'/
    .test(html), 'not_finished and unverified have no warning class');
  ok(/\|\| job\.status === 'not_finished' \|\| job\.status === 'not_checked' \|\| job\.status === 'unverified'\)/
    .test(html), 'the reason box does not cover the three states');
});

if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
