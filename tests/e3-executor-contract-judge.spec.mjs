/* E3 of 18 Dec 2026 (Tim solver): the executor brief contract is judged by POST /v1/judge after each build.
 * Mock solver only (page.route): the mock reads the contract items + studioRecipe() the page POSTs and answers
 * S3-2 rows (measured, limit, origin, comparison, repairable_by, reason, suggestion_hint), the way agent_ext
 * wraps design_gate. Briefs 81 (8xM6 brief, 6xØ8 recipe), 82 (through brief, blind 6 in plate 10) and 94
 * (PCD95 brief, PCD90 / 6-hole variants) must fail in Checks, never show equal-green; without a contract the
 * build is contract not_checked, never full green; an unreachable solver is not_checked with its reason. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

/* ---- mock /v1/judge: deterministic contract_check stand-in over the posted recipe ---- */
const judgeCalls = [];
let judgeDown = false;
function mockJudge(body) {
  const items = (body.contract && body.contract.items) || [];
  const steps = (body.recipe && body.recipe.steps) || [];
  const holes = steps.filter((s) => s.type === 'hole' || s.type === 'pattern');
  const count = holes.reduce((a, s) => a + (s.type === 'pattern' ? (+s.p.count || 0) : 1), 0);
  const d = holes.length ? +holes[0].p.d : null;
  const pcd = holes.length && holes[0].p.pcd != null ? +holes[0].p.pcd : null;
  const push = steps.find((s) => s.type === 'push');
  const span = holes.length ? (holes[0].p.thru ? (push ? +push.p.depth : null) : +holes[0].p.depth) : null;
  const rows = items.map((it) => {
    let measured = null, limit = null, pass = false, comparison = 'measured vs limit';
    if (it.kind === 'count') { measured = count; limit = +it.value; pass = measured === limit; comparison = 'measured count >= asked count'; }
    else if (it.kind === 'dimension' && /^M\d/.test(String(it.value))) { measured = d; limit = 6.6; pass = measured != null && Math.abs(measured - limit) < 0.05; comparison = 'measured size within tolerance of asked size'; }
    else if (it.kind === 'dimension' && /pcd/i.test(String(it.target || ''))) { measured = pcd; limit = +it.value; pass = measured != null && Math.abs(measured - limit) < 0.05; comparison = 'measured position within tolerance of asked position'; }
    else if (it.kind === 'dimension' && /through|tembus/i.test(String(it.target || ''))) { measured = span; limit = +it.value; pass = measured != null && measured >= limit - 0.001; comparison = 'measured span >= plate thickness (through)'; }
    else { measured = null; limit = typeof it.value === 'number' ? it.value : null; pass = false; }
    return { id: it.id, kind: it.kind, state: pass ? 'pass' : 'fail', measured, limit, unit: 'mm',
      origin: 'given', provenance: 'given', comparison,
      repairable_by: 'brain', reason: pass ? null : `measured ${measured} does not meet the brief value ${limit}`,
      suggestion_hint: pass ? null : 'adjust the feature that sets this measured size; keep the brief numbers unchanged' };
  });
  const sanity = [{ id: 'sanity:body_count', kind: 'sanity', state: 'pass', measured: 1, limit: 1, unit: 'bodies',
    origin: 'computed', provenance: 'computed', comparison: 'number of bodies == 1', repairable_by: 'brain',
    reason: null, suggestion_hint: null }];
  const status = rows.every((r) => r.state === 'pass') ? 'pass' : 'fail';
  return { api: 'v1', status, brain: 'external',
    data: { brain: 'external', state: status === 'pass' ? 'done' : 'not_finished', items: rows.concat(sanity),
      result: { verdict: status, items: rows, sanity } } };
}

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  await page.route('**/v1/judge', async (route) => {
    if (judgeDown) return route.abort('connectionrefused');
    const body = JSON.parse(route.request().postData() || '{}');
    judgeCalls.push(body);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(mockJudge(body)) });
  });
  await page.goto(URLX, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hidden = true; document.body.classList.remove('at-home'); });
  return page;
}
async function build(page, name, features) {
  await page.evaluate(([n, f]) => {
    window.__idris.tools.startPart({ id: 'e3' + Math.random().toString(36).slice(2), name: n, material: 'aluminium', features: f });
  }, [name, features]);
  await page.waitForFunction((n) => window.__idris.exec.judge() && window.__idris.exec.judge().name === n
    && window.__idris.partInfo(), name, { timeout: 180000 });
  await page.waitForTimeout(300);
}
const box = (L, W, H) => ({ id: 'b1', type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z: 0 } });
const hole = (D, x, y, depthMode, depth) => ({ id: 'h1', type: 'hole',
  p: { type: 'simple', D, M: 'M6', cbD: 14, cbH: 5, depthMode, depth, x, y } });
const repeatCircle = (count) => ({ id: 'r1', type: 'repeat', p: { kind: 'circle', count, dx: 20, dy: 0, cx: 0, cy: 0, plane: 'YZ' } });
const snap = (page) => page.evaluate(() => ({
  judge: window.__idris.exec.judge(),
  variants: window.__idris.exec.variants().map((v) => ({ name: v.name, state: v.state })),
  checks: document.querySelector('#cchecks') ? document.querySelector('#cchecks').innerText : '',
  contractRows: [...document.querySelectorAll('#cchecks [data-contract-row]')].map((e) => [e.getAttribute('data-contract-row'), e.getAttribute('data-state')]),
  dots: [...document.querySelectorAll('#cchecks .cdot')].map((e) => e.className),
  panel: document.querySelector('#contractJudgePanel') ? document.querySelector('#contractJudgePanel').innerText : '',
  variantDom: [...document.querySelectorAll('#judgeVariants [data-judge-variant]')].map((e) => [e.getAttribute('data-judge-variant'), e.getAttribute('data-state')]),
  recipe: window.__idris.exec.recipe(),
}));

/* 1. no contract: measured only, contract not_checked, never full green */
const page = await open();
await build(page, 'Plate no contract', [box(100, 100, 10), hole(8, 35, 0, 'thru', 10), repeatCircle(6)]);
let s = await snap(page);
check('no contract -> Checks contract not_checked row with the reason', () =>
  ok(s.contractRows.some(([id, st]) => id === 'contract:brief' && st === 'not_checked')
    && /(tidak ada kontrak brief; ukuran hanya diukur, tidak dinilai|no brief contract; sizes are only measured, not judged)/.test(s.checks), s.checks.slice(0, 400)));
check('no contract -> never full green', () =>
  ok(s.dots.length > 1 && !s.dots.every((c) => /\bok\b/.test(c)), JSON.stringify(s.dots)));
check('no contract -> no /v1/judge call was made', () => ok(judgeCalls.length === 0, judgeCalls.length + ' calls'));

/* 2. brief 81: brief 8 x M6, recipe 6 x Ø8 -> fail count + Ø */
const c81 = await page.evaluate(() => window.__idris.exec.contract([
  { id: 'c1', kind: 'count', quote: '8 x M6 holes', value: 8, unit: null, target: 'holes', note: '' },
  { id: 'd1', kind: 'dimension', quote: 'M6', value: 'M6', unit: null, target: 'holes', note: 'bolt size' },
], 'flange plate 100x100x10 with 8 x M6 holes'));
check('exec.contract(items, brief) locks the contract', () => ok(c81.ok === true && c81.items === 2, JSON.stringify(c81)));
await build(page, 'Flange 81', [box(100, 100, 10), hole(8, 35, 0, 'thru', 10), repeatCircle(6)]);
s = await snap(page);
check('81: recipe sent to the judge is a pattern of 6 x Ø8 (repeat mapped, not raw)', () => {
  const pat = s.recipe.steps.find((x) => x.type === 'pattern');
  ok(pat && pat.p.count === 6 && pat.p.d === 8 && Math.abs(pat.p.pcd - 70) < 0.01, JSON.stringify(s.recipe));
});
check('81: POST /v1/judge body carries contract.brief_text + items + recipe.steps', () => {
  const b = judgeCalls[judgeCalls.length - 1];
  ok(b && b.contract && /8 x M6/.test(b.contract.brief_text) && b.contract.items.length === 2
    && b.recipe && Array.isArray(b.recipe.steps) && b.rounds === 1, JSON.stringify(b).slice(0, 400));
});
check('81: count row fails 6 vs 8 and Ø row fails 8 vs 6.6 in Checks', () =>
  ok(s.contractRows.some(([id, st]) => id === 'c1' && st === 'fail')
    && s.contractRows.some(([id, st]) => id === 'd1' && st === 'fail')
    && /6 vs 8/.test(s.checks) && /8 vs 6\.6/.test(s.checks), s.checks.slice(0, 500)));
check('81: judge state fail, sanity row shown beside contract rows', () =>
  ok(s.judge.state === 'fail' && s.contractRows.some(([id, st]) => id === 'sanity:body_count' && st === 'pass'),
    JSON.stringify(s.contractRows)));
check('81: contract panel shows S3-2 origin/repairable_by', () =>
  ok(/origin: given/.test(s.panel) && /repairable_by: brain/.test(s.panel), s.panel.slice(0, 400)));

/* 3. brief 82: brief through Ø10 in plate 10, recipe blind depth 6 -> fail through/span.
 *    Contract locked through the data-idris-action="contract" form this time. */
await page.evaluate(() => {
  const ta = document.querySelector('[data-exec-contract]');
  ta.value = JSON.stringify({ brief_text: 'plate 100x100x10 with a through Ø10 hole', items: [
    { id: 'd1', kind: 'dimension', quote: 'through Ø10', value: 10, unit: 'mm', target: 'through hole span', note: '' }] });
  document.querySelector('[data-idris-action="contract"]').click();
});
await page.waitForTimeout(300);
await build(page, 'Plate 82', [box(100, 100, 10), hole(10, 0, 0, 'value', 6)]);
s = await snap(page);
check('82: through row fails, measured span 6 vs limit 10', () =>
  ok(s.judge.state === 'fail' && s.contractRows.some(([id, st]) => id === 'd1' && st === 'fail')
    && /6 vs 10/.test(s.checks), s.checks.slice(0, 500)));

/* 4. brief 94: PCD95 contract; PCD95 variant passes, PCD90 and 6-hole variants violate and sort below */
await page.evaluate(() => window.__idris.exec.contract([
  { id: 'c1', kind: 'count', quote: '4 holes', value: 4, unit: null, target: 'holes', note: '' },
  { id: 'd1', kind: 'dimension', quote: 'PCD 95', value: 95, unit: 'mm', target: 'pcd', note: '' },
], 'flange 110x110x8, 4 holes on PCD 95'));
await build(page, 'Flange PCD90', [box(110, 110, 8), hole(6.6, 45, 0, 'thru', 8), repeatCircle(4)]);
s = await snap(page);
check('94: PCD90 variant fails the PCD95 contract (90 vs 95)', () =>
  ok(s.judge.state === 'fail' && /90 vs 95/.test(s.checks), s.checks.slice(0, 500)));
await build(page, 'Flange 6 lubang', [box(110, 110, 8), hole(6.6, 47.5, 0, 'thru', 8), repeatCircle(6)]);
await build(page, 'Flange PCD95', [box(110, 110, 8), hole(6.6, 47.5, 0, 'thru', 8), repeatCircle(4)]);
s = await snap(page);
check('94: PCD95 variant passes its own judge result', () =>
  ok(s.judge.state === 'pass' && s.judge.name === 'Flange PCD95', JSON.stringify(s.judge).slice(0, 300)));
check('94: variants sorted contract-passing above violating, each with its own result', () => {
  const names = s.variants.map((v) => v.name);
  ok(names.indexOf('Flange PCD95') < names.indexOf('Flange PCD90')
    && names.indexOf('Flange PCD95') < names.indexOf('Flange 6 lubang')
    && s.variants.find((v) => v.name === 'Flange PCD90').state === 'fail'
    && s.variants.find((v) => v.name === 'Flange 6 lubang').state === 'fail', JSON.stringify(s.variants));
});
check('94: variant list in the panel is sorted and violating variants are marked', () =>
  ok(s.variantDom.length >= 3 && s.variantDom[0][0] === 'Flange PCD95' && s.variantDom[0][1] === 'pass'
    && s.variantDom.some(([n, st]) => n === 'Flange PCD90' && st === 'fail')
    && /(melanggar kontrak brief|violates the brief contract)/.test(s.panel), JSON.stringify(s.variantDom) + ' ' + s.panel.slice(0, 300)));

/* 5. solver unreachable: not_checked + reason, not green */
judgeDown = true;
await build(page, 'Flange solver down', [box(110, 110, 8), hole(6.6, 47.5, 0, 'thru', 8), repeatCircle(4)]);
s = await snap(page);
judgeDown = false;
check('solver unreachable -> contract not_checked with reason, never green', () =>
  ok(s.judge.state === 'not_checked'
    && s.contractRows.some(([id, st]) => id === 'contract:judge' && st === 'not_checked')
    && /(tidak terjangkau|unreachable)/.test(s.checks)
    && !s.dots.every((c) => /\bok\b/.test(c)), s.checks.slice(0, 500)));
check('no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
