/* J2 of 20 Dec 2026 (Tim solver): after each build Studio sends the kernel's measured geometry
 * in the `measured` field of POST /v1/judge, in the shape contract_check reads in the chat path
 * (bounds, volume, solids/solid_count, planes, cylinders kind/diameter/center/axis/length,
 * bolt_circles, hole_counts). Mock solver only (page.route): the mock judges ONLY from
 * body.measured, the way contract_check does, and answers S3-2 rows labelled
 * measured_source "measured (Studio kernel)". Briefs 81 (8xM6 brief, 6xØ8 built), 82 (through
 * Ø10 in plate 10, blind 6 built) and 94 (PCD95 brief, PCD90 / 6-hole / PCD95 variants) must
 * fail/pass on the measured numbers in Checks. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

/* ---- mock /v1/judge: contract_check stand-in over body.measured only ---- */
const judgeCalls = [];
function mockJudge(body) {
  const items = (body.contract && body.contract.items) || [];
  const m = body.measured || null;
  const holes = m ? (m.cylinders || []).filter((c) => c.kind === 'hole') : [];
  const ext = m && m.bounds ? [0, 1, 2].map((i) => m.bounds[1][i] - m.bounds[0][i]) : null;
  const rows = items.map((it) => {
    let measured = null, limit = null, pass = false, comparison = 'measured vs limit', reason = null;
    if (!m) { reason = 'no bounding box was measured'; }
    else if (it.kind === 'count') {
      const d = 6.6; /* M6 -> ISO 273 medium clearance, as read_contract states it */
      const got = holes.filter((h) => Math.abs(h.diameter - d) <= 0.1);
      measured = got.length; limit = +it.value; pass = measured === limit;
      comparison = 'measured count >= asked count';
      if (!pass) reason = `the brief states ${limit} hole(s) of Ø${d}; the kernel found ${got.length} (it measured ${holes.length} hole(s) of Ø${holes.length ? holes[0].diameter : '-'})`;
    } else if (it.kind === 'dimension' && /^M\d/.test(String(it.value))) {
      measured = holes.length ? holes[0].diameter : null; limit = 6.6;
      pass = measured != null && Math.abs(measured - limit) <= 0.3;
      comparison = 'measured size within tolerance of asked size';
      if (!pass) reason = `no measured size is 6.6 mm; the measured holes are Ø${measured}`;
    } else if (it.kind === 'dimension' && /pcd/i.test(String(it.target || ''))) {
      const bc = (m.bolt_circles || [])[0];
      measured = bc ? bc.pcd : null; limit = +it.value;
      pass = measured != null && Math.abs(measured - limit) <= 1;
      comparison = 'measured position within tolerance of asked position';
      if (!pass) reason = `no bolt circle of Ø${limit} mm was measured (measured PCD ${measured})`;
    } else if (it.kind === 'feature' && /through/i.test(String(it.value || '') + String(it.quote || ''))) {
      const h = holes[0], thick = ext ? ext[2] : null;
      measured = h ? h.length : null; limit = thick;
      pass = !!(h && thick && h.length >= thick - 0.6);
      comparison = "the hole's cylinder spans the part's whole thickness on its axis";
      if (!pass) reason = `the hole stops inside the part: it spans ${measured} mm of a ${thick} mm part, so it is blind, not through`;
    } else { measured = null; limit = typeof it.value === 'number' ? it.value : null; pass = false; reason = 'not measured by this mock'; }
    return { id: it.id, kind: it.kind, state: !m ? 'not_checked' : pass ? 'pass' : 'fail',
      measured, limit, unit: 'mm', origin: 'given', provenance: 'given', comparison,
      measured_source: 'measured (Studio kernel)', repairable_by: 'brain',
      reason: pass ? null : reason,
      suggestion_hint: pass ? null : 'adjust the feature that sets this measured size; keep the brief numbers unchanged' };
  });
  const sanity = [{ id: 'sanity:body_count', kind: 'sanity', state: m && m.solid_count === 1 ? 'pass' : 'not_checked',
    measured: m ? m.solid_count : null, limit: 1, unit: 'bodies', origin: 'computed', provenance: 'computed',
    comparison: 'number of bodies == 1', measured_source: 'measured (Studio kernel)', repairable_by: 'brain',
    reason: null, suggestion_hint: null }];
  const status = rows.every((r) => r.state === 'pass') ? 'pass' : rows.some((r) => r.state === 'fail') ? 'fail' : 'not_checked';
  return { api: 'v1', status, brain: 'external',
    data: { brain: 'external', state: status === 'pass' ? 'done' : 'not_finished',
      measured_source: 'measured (Studio kernel)', items: rows.concat(sanity),
      result: { verdict: status, items: rows, sanity } } };
}

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  await page.route('**/v1/judge', async (route) => {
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
    window.__idris.tools.startPart({ id: 'j2' + Math.random().toString(36).slice(2), name: n, material: 'aluminium', features: f });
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
}));
const lastBody = () => judgeCalls[judgeCalls.length - 1];
const holesOf = (b) => (b.measured.cylinders || []).filter((c) => c.kind === 'hole');

const page = await open();

/* 1. brief 81: 8 x M6 brief, 6 x Ø8 built -> measured payload carries 6 holes Ø8, rows fail */
await page.evaluate(() => window.__idris.exec.contract([
  { id: 'c1', kind: 'count', quote: '8 x M6 holes', value: 8, unit: null, target: 'holes', note: '' },
  { id: 'd1', kind: 'dimension', quote: 'M6', value: 'M6', unit: null, target: 'holes', note: 'bolt size' },
], 'flange plate 100x100x10 with 8 x M6 holes'));
await build(page, 'Flange 81', [box(100, 100, 10), hole(8, 35, 0, 'thru', 10), repeatCircle(6)]);
let s = await snap(page), b = lastBody();
check('81: POST /v1/judge body carries measured (bounds/volume/solids/planes/cylinders)', () =>
  ok(b.measured && Array.isArray(b.measured.bounds) && b.measured.volume > 0
    && b.measured.solid_count === 1 && Array.isArray(b.measured.solids)
    && b.measured.planes.length >= 2 && Array.isArray(b.measured.cylinders)
    && Array.isArray(b.measured.bolt_circles) && Array.isArray(b.measured.hole_counts),
    JSON.stringify(b.measured).slice(0, 400)));
check('81: measured bounds are the built 100x100x10 plate', () => {
  const e = [0, 1, 2].map((i) => b.measured.bounds[1][i] - b.measured.bounds[0][i]);
  ok(Math.abs(e[0] - 100) < 0.01 && Math.abs(e[1] - 100) < 0.01 && Math.abs(e[2] - 10) < 0.01, JSON.stringify(e));
});
check('81: measured holes are 6 x Ø8 through (kernel, not recipe)', () => {
  const hs = holesOf(b);
  ok(hs.length === 6 && hs.every((h) => Math.abs(h.diameter - 8) < 0.01 && h.axis === 'z'
    && Math.abs(h.length - 10) < 0.01 && h.center.length === 3), JSON.stringify(hs).slice(0, 400));
});
check('81: measured bolt circle PCD 70 count 6, hole_counts Ø8x6', () =>
  ok(b.measured.bolt_circles.some((c) => c.count === 6 && Math.abs(c.pcd - 70) < 0.01)
    && b.measured.hole_counts.some((c) => c.count === 6 && Math.abs(c.diameter - 8) < 0.01),
    JSON.stringify([b.measured.bolt_circles, b.measured.hole_counts])));
check('81: count + Ø rows fail in Checks from measured', () =>
  ok(s.judge.state === 'fail'
    && s.contractRows.some(([id, st]) => id === 'c1' && st === 'fail')
    && s.contractRows.some(([id, st]) => id === 'd1' && st === 'fail'), s.checks.slice(0, 500)));

/* 2. brief 81 correct variant: 8 x Ø6.6 built -> measured 8 holes, rows pass */
await build(page, 'Flange 81 benar', [box(100, 100, 10), hole(6.6, 35, 0, 'thru', 10), repeatCircle(8)]);
s = await snap(page); b = lastBody();
check('81 correct: measured 8 x Ø6.6 and judge passes', () =>
  ok(holesOf(b).length === 8 && holesOf(b).every((h) => Math.abs(h.diameter - 6.6) < 0.01)
    && s.judge.state === 'pass', JSON.stringify(holesOf(b).map((h) => h.diameter)) + ' ' + s.judge.state));

/* 3. brief 82: through Ø10 in plate 10, blind depth 6 built -> measured length 6, through fails */
await page.evaluate(() => window.__idris.exec.contract([
  { id: 'f1', kind: 'feature', quote: 'through Ø10 hole', value: 'through hole', unit: null, target: 'hole', note: '' },
], 'plate 100x100x10 with a through Ø10 hole'));
await build(page, 'Plate 82 blind', [box(100, 100, 10), hole(10, 0, 0, 'value', 6)]);
s = await snap(page); b = lastBody();
check('82 blind: measured hole Ø10 length 6 (blind depth from kernel)', () => {
  const hs = holesOf(b);
  ok(hs.length === 1 && Math.abs(hs[0].diameter - 10) < 0.01 && Math.abs(hs[0].length - 6) < 0.01,
    JSON.stringify(hs));
});
check('82 blind: through row fails in Checks', () =>
  ok(s.judge.state === 'fail' && s.contractRows.some(([id, st]) => id === 'f1' && st === 'fail'),
    s.checks.slice(0, 500)));
await build(page, 'Plate 82 through', [box(100, 100, 10), hole(10, 0, 0, 'thru', 10)]);
s = await snap(page); b = lastBody();
check('82 through: measured length 10 and judge passes', () =>
  ok(holesOf(b).length === 1 && Math.abs(holesOf(b)[0].length - 10) < 0.01 && s.judge.state === 'pass',
    JSON.stringify(holesOf(b)) + ' ' + s.judge.state));

/* 4. brief 94: PCD95 contract; PCD90 fails, 6 holes fail count, PCD95 passes */
await page.evaluate(() => window.__idris.exec.contract([
  { id: 'c1', kind: 'count', quote: '8 x M6 holes', value: 8, unit: null, target: 'holes', note: '' },
  { id: 'p1', kind: 'dimension', quote: 'PCD 95', value: 95, unit: 'mm', target: 'pcd', note: '' },
], 'flange 110x110x8, 8 x M6 holes on PCD 95'));
await build(page, 'Flange PCD90', [box(110, 110, 8), hole(6.6, 45, 0, 'thru', 8), repeatCircle(8)]);
s = await snap(page); b = lastBody();
check('94 PCD90: measured bolt circle PCD 90 and PCD row fails', () =>
  ok(b.measured.bolt_circles.some((c) => Math.abs(c.pcd - 90) < 0.01 && c.count === 8)
    && s.judge.state === 'fail' && s.contractRows.some(([id, st]) => id === 'p1' && st === 'fail'),
    JSON.stringify(b.measured.bolt_circles) + ' ' + s.checks.slice(0, 300)));
await build(page, 'Flange 6 lubang', [box(110, 110, 8), hole(6.6, 47.5, 0, 'thru', 8), repeatCircle(6)]);
s = await snap(page); b = lastBody();
check('94 6 holes: measured 6 holes PCD95, count row fails', () =>
  ok(holesOf(b).length === 6 && b.measured.bolt_circles.some((c) => Math.abs(c.pcd - 95) < 0.01)
    && s.judge.state === 'fail' && s.contractRows.some(([id, st]) => id === 'c1' && st === 'fail'),
    JSON.stringify(b.measured.bolt_circles)));
await build(page, 'Flange PCD95', [box(110, 110, 8), hole(6.6, 47.5, 0, 'thru', 8), repeatCircle(8)]);
s = await snap(page); b = lastBody();
check('94 PCD95: measured PCD 95, judge passes, variant sorted first', () =>
  ok(b.measured.bolt_circles.some((c) => Math.abs(c.pcd - 95) < 0.01 && c.count === 8)
    && s.judge.state === 'pass' && s.variants[0].name === 'Flange PCD95',
    JSON.stringify(b.measured.bolt_circles) + ' ' + JSON.stringify(s.variants)));
check('every judge call carried measured', () =>
  ok(judgeCalls.length >= 7 && judgeCalls.every((x) => x.measured && x.measured.bounds),
    judgeCalls.length + ' calls'));
check('no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
