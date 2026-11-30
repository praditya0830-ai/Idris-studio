/* S24 (brief 27 Nov, part 1): the assembly review gate, checked as the page ships it.
 *
 * The review functions are lifted out of index.html and called with the shapes the solver sends,
 * so the rules below are the ones the panel renders from:
 *
 *   * a part's rung is the one the solver reported, and only falls back to what the part itself
 *     says (standard / failed / code / features) when the answer has none;
 *   * every number keeps the source the answer gave it, and a number without a source is not
 *     given one here;
 *   * Assemble is locked by failed parts that were not skipped, and by nothing else;
 *   * the page asks for the review with review_gate:true, stops polling at awaiting_review, and
 *     acts through /assembly/job/<id>/review with the solver's own two actions only: `approve`
 *     (carrying `skip: [ids]`, which is how the solver records a skip) and `redesign` with
 *     `changes.dims` in the solver's size names. There is no separate skip or edit action.
 *
 *   node tests/s24-review-gate.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const a = html.indexOf('const REVIEW_RUNG = {');
const b = html.indexOf('function asmReviewPanel(', a);
if (a < 0 || b < 0) throw new Error('review gate functions not found in index.html');
const src = html.slice(a, b);
const { reviewRung, reviewNumbers, reviewAssumptions, reviewFailure, reviewUnresolved, reviewApproveLocked, reviewApproveReason } =
  new Function(`const L = (en, id) => en;\n${src}\nreturn { reviewRung, reviewNumbers, reviewAssumptions, reviewFailure, reviewUnresolved, reviewApproveLocked, reviewApproveReason };`)();

let pass = 0; const fails = [];
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } }
const ok = (c, m) => { if (!c) throw new Error(m || 'expected true'); };

check('a rung the solver reports is used as it is', () => {
  ok(reviewRung({ id: 'p1', status: 'done', rung: 'features' }) === 'features');
  ok(reviewRung({ id: 'p1', status: 'done', rung: 'CODE', cad: { code: 'x' } }) === 'code');
  ok(reviewRung({ id: 'p1', status: 'standard', rung: 'failed' }) === 'failed', 'the server rung must win over the guessed one');
  ok(reviewRung({ id: 'p1', status: 'done', rung: 'nonsense', cad: { code: 'x' } }) === 'code', 'an unknown rung falls back to the part');
});
check('without a reported rung, the part itself decides', () => {
  ok(reviewRung({ status: 'standard' }) === 'standard');
  ok(reviewRung({ status: 'failed', error: 'self-intersection' }) === 'failed');
  ok(reviewRung({ status: 'done', cad: { code: 'return 1' } }) === 'code');
  ok(reviewRung({ status: 'done', cad: { title: 'plate' } }) === 'features');
  ok(reviewRung({ status: 'designing' }) === 'failed', 'a part with no solid yet is the blocking case');
  ok(reviewRung(null) === 'failed');
});
check('numbers keep their label, unit and source exactly as sent', () => {
  const nums = reviewNumbers({ numbers: [
    { label: 'Bore', value: 20, unit: 'mm', source: 'ISO 286' },
    { k: 'web', v: 6, unit: 'mm', src: 'plan interface' },
    { label: 'no value', value: null },
  ] });
  ok(nums.length === 2, 'null numbers must not be shown as a size: ' + JSON.stringify(nums));
  ok(nums[0].label === 'Bore' && nums[0].value === 20 && nums[0].unit === 'mm' && nums[0].source === 'ISO 286');
  ok(nums[1].label === 'web' && nums[1].value === 6 && nums[1].source === 'plan interface');
});
check('a number without a source stays without one (the panel labels it, it is not invented)', () => {
  const nums = reviewNumbers({ sizes: [{ label: 'Wall', value: 3, unit: 'mm' }] });
  ok(nums.length === 1 && nums[0].source === '', 'source must be empty, not guessed');
});
check('the object form (cad.params) and a plain list of numbers both read', () => {
  const fromMap = reviewNumbers({ cad: { params: { L: { value: 100, unit: 'mm', source: 'user' }, W: 60 } } });
  ok(fromMap.length === 2 && fromMap[0].source === 'user' && fromMap[1].label === 'W' && fromMap[1].value === 60);
  const plain = reviewNumbers({ numbers: [12, '8'] });
  ok(plain.length === 2 && plain[0].value === 12);
});
check('assumptions read as strings or {what, value}, and the failure text is not lost', () => {
  ok(reviewAssumptions({ assumptions: ['load 200 N', { what: 'wall', value: '3 mm' }] }).join('|') === 'load 200 N|wall: 3 mm');
  ok(reviewAssumptions({}).length === 0);
  ok(reviewFailure({ failure: 'no closed profile' }) === 'no closed profile');
  ok(reviewFailure({ error: 'kernel refused' }) === 'kernel refused');
});
check('Assemble is locked by failed parts that are neither fixed nor skipped', () => {
  const parts = [
    { id: 'a', status: 'done', rung: 'code' },
    { id: 'b', status: 'standard', rung: 'standard' },
    { id: 'c', status: 'failed', rung: 'failed', failure: 'no solid' },
  ];
  ok(reviewApproveLocked(parts) === true);
  ok(reviewUnresolved(parts).map((x) => x.id).join(',') === 'c');
  parts[2].skipped = true;
  ok(reviewApproveLocked(parts) === false, 'a skipped failed part does not block');
  ok(reviewApproveLocked([]) === false);
  const why = reviewApproveReason([{ id: 'c', name: 'Bracket', status: 'failed' }]);
  ok(/Bracket/.test(why) && /Locked/.test(why), 'the visible reason names the part: ' + why);
  ok(reviewApproveReason([{ id: 'a', status: 'done' }]) === '');
});
check('the design call asks for the review gate', () => {
  const call = /apiJSON\('\/assembly\/design', \{ request: a\.request, plan: a\.plan, reply_language: 'en', review_gate: true \}/.exec(html);
  ok(call, 'POST /assembly/design must carry review_gate:true');
});
check('polling stops at awaiting_review, done, failed and an expired review', () => {
  const p = html.indexOf('async function asmPoll(a)');
  const loop = html.slice(p, html.indexOf('function asmOpenPart', p));
  ok(/while \(asmJob === a && a\.status === 'running'\)/.test(loop), 'the loop must be conditioned on running');
  ok(/d\.status === 'awaiting_review'\) \{ a\.status = 'awaiting_review'; break; \}/.test(loop), 'awaiting_review must break the loop');
  ok(/'done' \|\| d\.status === 'failed'/.test(loop), 'done and failed still stop it');
  ok(/a\.status = 'expired'; a\.expired = true/.test(loop), 'an expired review must stop with its own state');
  ok(!/while \(true\)|setInterval/.test(loop), 'no unbounded polling');
});
check('the review actions are the solver\u2019s two, with skip inside the approval', () => {
  ok(/apiJSON\('\/assembly\/job\/' \+ encodeURIComponent\(a\.id\) \+ '\/review', body, 30000\)/.test(html), 'review endpoint missing');
  ok(/action: 'approve', skip: \(parts \|\| \[\]\)\.filter\(\(p\) => p\.skipped\)\.map\(\(p\) => p\.id\)/.test(html), 'approve must carry the skip ids');
  ok(/action: 'redesign', part_id: pt\.id, changes: \{ dims \}/.test(html), 'redesign must send changes.dims');
  ok(!/action: 'edit'/.test(html), 'the solver has no edit action; a size change is a redesign');
  ok(!/action: 'skip'/.test(html), 'the solver has no skip action; a skip travels with approve');
  ok(/r\.status === 202/.test(html), 'a 202 must be accepted as a started action');
});
check('the panel reads the solver\u2019s row: dims with sources, failed_report, skipped list', () => {
  ok(/pt\.dims \|\| pt\.numbers/.test(html), 'dims must be read');
  ok(/const fr = pt && pt\.failed_report/.test(html), 'failed_report.error must be read');
  ok(/function asmSyncSkipped\(a, d\)/.test(html) && /d\.skipped/.test(html), 'the solver\u2019s skipped list must reach the rows');
  ok(/id: 'asmReviewStage'/.test(html) && /Stage 4 → 5/.test(html), 'the gate must mark the 4\u21925 pause');
});
check('the panel shows rung, numbers with sources, assumptions and failure, and hides Assemble while reviewing', () => {
  for (const s of ['arg-badge', 'arg-nums', 'arg-asm', 'arg-fail', 'asmApproveWhy', 'asmExpired', 'asmRestart'])
    ok(html.includes(s), `the panel is missing ${s}`);
  // S29: a paused job (rule C) is not assembling either, so the pause joins running and the review gate
  ok(/a\.status !== 'running' && a\.status !== 'paused' && a\.status !== 'awaiting_review'\) box\.append\(h\('div', \{ class: 'gen-var' \}/.test(html), 'the old Assemble row must not duplicate the review gate');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
