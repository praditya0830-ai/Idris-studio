/* S32 (6 Dec 2026, Part 6): the job panel's contract table.
 *
 * The one rule this file guards: "All checks pass" is printed only when every item really passed. One
 * `not_checked`, `missing`, `conflict` or `changed_from_given` and the panel must say so instead. The rows also
 * carry the brief's own quote and the kernel's measured number, and a changed value offers Revert with the given
 * value to go back to.
 *
 *   node tests/s32-contract-panel.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

let pass = 0; const fails = [];
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } }
const ok = (c, m) => { if (!c) throw new Error(m || 'expected true'); };

const a = html.indexOf('function jobContractRows');
const b = html.indexOf('function jobRevert');
ok(a > 0 && b > a, 'the contract functions are in the page');
const { jobContractRows, jobAllPass, jobRoundsRows } = new Function(`${html.slice(a, b)}\nreturn { jobContractRows, jobAllPass, jobRoundsRows };`)();

const contract = {
  items: [
    { id: 'd1', kind: 'dimension', quote: 'panjang 120 mm', value: 120, unit: 'mm', value_mm: 120 },
    { id: 'd2', kind: 'dimension', quote: 'lebar 2 in', value: 2, unit: 'in', value_mm: 50.8 },
    { id: 'f1', kind: 'feature', quote: '2 x M8', value: 2, unit: null },
  ],
  check: { items: [
    { id: 'd1', state: 'pass', observed: { value: 120.0 } },
    { id: 'd2', state: 'pass', observed: { value: 50.8 } },
    { id: 'f1', state: 'not_checked', reason: 'no hole pattern was measured' },
  ] },
};
const job = { result: { concepts: [{ contract }] } };

check('every item comes back with its quote, its unit and its status', () => {
  const rows = jobContractRows(job);
  ok(rows.length === 3, 'rows: ' + rows.length);
  ok(rows[1].unit === 'in' && rows[1].value_mm === 50.8, 'the inch item keeps its unit and its mm');
  ok(rows[2].state === 'not_checked' && rows[0].state === 'pass');
});

check('one unchecked item is not "All checks pass"', () => {
  ok(jobAllPass(jobContractRows(job)) === false, 'the panel would claim every check passed');
});

check('all pass is true only when every row passed', () => {
  const rows = jobContractRows(job).map((r) => ({ ...r, state: 'pass' }));
  ok(jobAllPass(rows) === true);
  ok(jobAllPass([]) === false, 'an empty contract must not print a green line');
  ok(jobAllPass(rows.map((r, i) => (i === 0 ? { ...r, state: 'conflict' } : r))) === false);
});

check('an item without a check row is not checked, never a pass', () => {
  const rows = jobContractRows({ result: { concepts: [{ contract: { items: contract.items, check: { items: [] } } }] } });
  ok(rows.every((r) => r.state === 'not_checked'), JSON.stringify(rows.map((r) => r.state)));
});

check('a changed value keeps the given number it can revert to', () => {
  const c = { items: [{ id: 'd3', kind: 'dimension', quote: 'tebal 3 mm', value: 3, unit: 'mm', value_mm: 3,
    changed_from_given: { field: 't', old: 3, new: 3.5, revert_to: 3, label: 'changed from given' } }],
  check: { items: [{ id: 'd3', state: 'changed_from_given', observed: { value: 3.5 } }] } };
  const rows = jobContractRows({ result: { concepts: [{ contract: c }] } });
  ok(rows[0].state === 'changed_from_given' && rows[0].changed_from_given.revert_to === 3);
  ok(jobAllPass(rows) === false, 'a changed given is not a pass');
});

check('the rounds feed says the round, the failed items and the new way', () => {
  const rows = jobRoundsRows({ result: { concepts: [{ work_loop: { history: [
    { n: 1, failed: [{ id: 'f1' }], remedy: { what: 'two clearance holes Ø9 instead of one Ø6' } },
    { n: 2, failed: [], remedy: { what: 'leg height from the brief' } }] } }] } });
  ok(rows.length === 2 && rows[0].round === 1 && rows[0].failed[0] === 'f1');
  ok(/Ø9/.test(rows[0].idea), 'the new way is lost: ' + rows[0].idea);
});

check('the panel is drawn in the job panel, and the green line is guarded by jobAllPass', () => {
  const at = html.indexOf('const ck = jobContractBox(job)');
  ok(at > 0, 'the contract box is never appended to the job panel');
  ok(/jobAllPass\(rows\) \? h\('span', \{ class: 'ck-pass-all' \}/.test(html),
    'the "All checks pass" line is not guarded');
  ok(html.includes("class: 'ck ' + r.state"), 'the status is not shown per item');
  ok(html.includes('jobRevert(job, r.id)'), 'no Revert button for a changed given');
});
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
