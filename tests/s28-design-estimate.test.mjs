/* S28: the estimate before a design is a range, and it is not a limit.
 *
 * Arya's rules of 29 Nov 2026 (rule 8): a design has no time limit, so the number shown before it starts is
 * information. `estText` is lifted out of index.html and evaluated as it ships:
 *   * a class range (20-60 minutes for a very complex design) is shown as a range;
 *   * an old single estimate still renders, as a single number of minutes;
 *   * nothing is shown when there is no estimate;
 *   * the text says it is not a limit, and the job header and the assembly plan both use it.
 *
 *   node tests/s28-design-estimate.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

const a = html.indexOf('function estText(est)');
const b = html.indexOf('\n}\n', a) + 3;
if (a < 0 || b < 3) throw new Error('estText not found in index.html');
const estText = new Function('L', 'f', html.slice(a, b) + '\nreturn estText;')(
  (en) => en,
  (v, d) => Number(v).toFixed(d),
);

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

check('a class estimate is shown as its range, and says it is not a limit', () => {
  const t = estText({ class: 'very complex', minutes_low: 20, minutes_high: 60 });
  ok(t.includes('20-60'), 'range missing: ' + t);
  ok(/not a limit/i.test(t), 'the limit sentence is missing: ' + t);
});

check('a measured estimate is a single number of minutes', () => {
  const t = estText({ minutes_low: 2, minutes_high: 2 });
  ok(t.includes('2 min'), 'minutes missing: ' + t);
  ok(!t.includes('2-2'), 'a measured value is not a range: ' + t);
});

check('an older estimate in seconds still renders', () => {
  const t = estText({ estimate_s: 300 });
  ok(t.includes('5'), 'seconds were not converted: ' + t);
});

check('no estimate shows nothing', () => {
  ok(estText(null) === '', 'null rendered text');
  ok(estText({}) === '', 'an empty estimate rendered text');
});

check('the job header and the assembly plan both use the range', () => {
  ok(html.includes('estText(job.estimate)'), 'job header does not use estText');
  const plan = html.slice(html.indexOf('const parts = plan.parts || [], est = a.estimate || {};'));
  ok(/minutes_low/.test(plan.slice(0, 900)), 'assembly plan does not use the range');
  ok(/not a limit/.test(plan.slice(0, 900)), 'assembly plan does not say it is not a limit');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
