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

const poll = between('async function pollJob(job)', '/* ---- rule 5: a variant that carries a feature tree');

check('the poll reads the one status before it calls a job done', () => {
  ok(/b\.one_status/.test(poll), 'the poll never reads b.one_status');
  ok(/oneState !== 'done'/.test(poll), 'a done job is not checked against the one status');
  ok(/job\.status = oneState === 'not_finished' \? 'not_finished' : oneState/.test(poll),
    'the one status is not what the job status becomes');
});

check('only a done one status goes through jobFinish', () => {
  const start = poll.indexOf("b.status === 'done'");
  const branch = poll.slice(start, poll.indexOf("b.status === 'ai_timeout'", start));
  const finish = branch.indexOf('jobFinish(job)');
  ok(finish > 0, 'the done branch never finishes the design');
  ok(branch.indexOf("oneState !== 'done'") < finish, 'jobFinish is reached before the one status is read');
  const guard = branch.slice(0, branch.indexOf('} else'));
  ok(!/jobFinish/.test(guard), 'a job whose one status is not done still calls jobFinish');
});

check('ai_timeout is a state the panel names, with its reason', () => {
  ok(/b\.status === 'ai_timeout'/.test(poll), 'the poll has no ai_timeout branch');
  ok(/job\.status = 'ai_timeout'/.test(poll), 'the timeout is not carried to the job');
  const head = between('const headText =', 'const head = h(');
  ok(/ai_timeout/.test(head), 'the header does not know ai_timeout');
  ok(/did not answer in time|tidak menjawab tepat waktu/i.test(head), 'no words for ai_timeout');
  ok(/not_finished/.test(head), 'the header does not know not_finished');
  ok(/AI timeout|Batas waktu AI/i.test(html), 'the reason box has no label for a timeout');
});

check('the timeout and unfinished states are not drawn as a finished design', () => {
  ok(/job\.status === 'ai_timeout' \? ' bad'/.test(html), 'ai_timeout has no red class');
  ok(/job\.status === 'not_finished' \|\| job\.status === 'not_checked' \? ' warn'/.test(html),
    'not_finished has no warning class');
  ok(/job\.status === 'ai_timeout'\s*\n?\s*\|\| job\.status === 'not_finished'/.test(html),
    'the reason box does not cover the two states');
});

if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
