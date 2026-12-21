/* CAD features added 21 Dec 2026 (Arya: "tambahkan fitur CAD yang belum ada"), Tim solver.
 *  1. Boss: box 60 x 40 x 3 + boss Ø8 x 10 with a Ø4 x 8 pilot hole; kernel volume = 7200 + π·4²·10 − π·2²·8;
 *     the note quotes the molding guideline with its numbers; a hole as big as the boss is refused by name.
 *  2. Snap-fit: arm 1.5 x 6 x 15 with a 1 x 6 x 2 hook; volume 7200 + 135 + 12; root strain 1.5·t·y/L² = 1.00 %;
 *     not judged without a permissible strain, pass at 2 %, fail at 0.5 %.
 *  3. DFM: Injection molding and Metal 3D print (LPBF) are processes; Check sends process "mold" to /dfm/part and
 *     shows the solver's molding rows with their numbers.
 *  4. Tolerance Stack-up sends the typed loop to /solve/tolerance_stack and shows nominal, worst case and RSS, with
 *     the worst-case check deciding (fixture = the solver's own answer for the same loop).
 * Solver calls are page.route mocks; no live network. */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const TOL = JSON.parse(readFileSync(new URL('./fixtures/tolerance-stack-solver-21des.json', import.meta.url), 'utf8'));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(60000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
let dfmBody = null, tolBody = null;
/* registered first: Playwright tries the newest route first, so the solver mocks below win over this catch-all */
await page.route('**/*', (route) => { const u = route.request().url(); return /127\.0\.0\.1|localhost/.test(u) ? route.continue() : route.abort(); });
await page.route('**/dfm/part', async (route) => {
  dfmBody = JSON.parse(route.request().postData() || '{}');
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, verdict: 'OK_WITH_WARNINGS', outputs: {
    findings: [{ id: 'max_wall', check: 'nominal wall against the molding maximum', status: 'pass', value: 3, limit: 3.556, unit: 'mm', message: 'nominal (median) wall 3 mm is within the 3.556 mm upper guideline for abs', source: 'Protolabs', source_status: 'guideline, source not verified' },
      { id: 'draft', check: 'draft on walls parallel to the pull', status: 'warn', value: 0.0943, unit: 'fraction', message: '9.4 % of the surface needs draft', source: 'Protolabs: at least 0.5 deg', source_status: 'guideline, source not verified' }],
    verdict_warnings: ['draft on walls parallel to the pull: 9.4 % of the surface needs draft'], wall: {} } }) });
});
await page.route('**/solve/tolerance_stack', async (route) => {
  tolBody = JSON.parse(route.request().postData() || '{}');
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(TOL) });
});
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });

const plate = { id: 'b1', type: 'shape', p: { kind: 'box', L: 60, W: 40, H: 3, x: 0, y: 0, z: 0, op: 'add' } };
async function build(features) {
  await page.evaluate((f) => window.__idris.tools.startPart({ id: 'g' + Math.random().toString(36).slice(2), name: 'Cad gaps', material: 'abs', features: f }), features);
  await page.waitForTimeout(400);
  await page.waitForFunction(() => { const i = window.__idris.partInfo(); const p = window.__idris.manual.part(); return (i && i.vol > 0) || (p && p.features.some((x) => x.err)); }, null, { timeout: 120000 });
  return page.evaluate(() => ({ info: window.__idris.partInfo(), feats: window.__idris.manual.part().features.map((x) => ({ type: x.type, note: x.note || '', err: x.err || '', check: x.check || null })) }));
}

/* 1. boss */
let r = await build([plate, { id: 'k1', type: 'boss', p: { D: 8, d: 4, H: 10, hd: 8, x: 0, y: 0, wall: 3 } }]);
const vBoss = 7200 + Math.PI * 16 * 10 - Math.PI * 4 * 8;
check(`boss: kernel volume ${r.info && r.info.vol} = 7200 + π·4²·10 − π·2²·8 = ${vBoss.toFixed(2)} (±0.1 %)`, () => ok(r.info && rel(r.info.vol, vBoss) < 1e-3, JSON.stringify(r)));
const boss = r.feats.find((x) => x.type === 'boss');
check('boss: note quotes OD/hole 2 and boss wall 2 mm = 67 % of the 3 mm wall as a guideline', () =>
  ok(boss && /OD\/hole 2(\.00)?/.test(boss.note) && /67 %/.test(boss.note) && /guideline/.test(boss.note) && boss.check.boss_wall_mm === 2, JSON.stringify(boss)));
r = await page.evaluate(async (f) => { window.__idris.tools.startPart({ id: 'g2', name: 'Bad boss', material: 'abs', features: f }); await new Promise((res) => setTimeout(res, 2500));
  return window.__idris.manual.part().features.map((x) => x.err || ''); }, [plate, { id: 'k2', type: 'boss', p: { D: 6, d: 6, H: 10, hd: 8, x: 0, y: 0 } }]);
check('boss: a pilot hole as big as the boss is refused by name', () => ok(r.some((e) => /smaller than the boss/.test(e)), JSON.stringify(r)));

/* 2. snap-fit */
const snap = (eps) => [plate, { id: 's1', type: 'snapfit', p: { L: 15, t: 1.5, b: 6, yh: 1, lh: 2, x: 0, y: 0, dir: '+X', eps } }];
r = await build(snap(0));
let sf = r.feats.find((x) => x.type === 'snapfit');
check(`snap-fit: kernel volume ${r.info && r.info.vol} = 7200 + 1.5·6·15 + 1·6·2 = 7347 (±0.1 %)`, () => ok(r.info && rel(r.info.vol, 7347) < 1e-3, JSON.stringify(r.info)));
check('snap-fit: root strain 1.5·1.5·1/15² = 1.00 %, not judged without a permissible strain', () =>
  ok(sf && sf.check.strain_pct === 1 && sf.check.state === 'not_checked' && /1\.00 %/.test(sf.note) && /not judged/.test(sf.note), JSON.stringify(sf)));
r = await build(snap(2)); sf = r.feats.find((x) => x.type === 'snapfit');
check('snap-fit: 1.00 % ≤ permissible 2 % (given) = pass', () => ok(sf.check.state === 'pass' && /pass/.test(sf.note), JSON.stringify(sf)));
r = await build(snap(0.5)); sf = r.feats.find((x) => x.type === 'snapfit');
check('snap-fit: 1.00 % > permissible 0.5 % (given) = FAIL with the fix named', () => ok(sf.check.state === 'fail' && /FAIL/.test(sf.note), JSON.stringify(sf)));

/* 3. DFM injection molding */
await build([plate]);
await page.evaluate(() => window.__idris.tools.dfmPart());
await page.waitForSelector('#dfmdlg select');
const procs = await page.$$eval('#dfmdlg select option', (o) => o.map((x) => x.value));
check('DFM: Injection molding and Metal 3D print (LPBF) are processes', () => ok(procs.includes('mold') && procs.includes('lpbf'), procs.join(',')));
await page.selectOption('#dfmdlg select', 'mold');
await page.click('#dfmdlg .chip.primary');
await page.waitForFunction(() => !!document.querySelector('#dfmVerdict'));
const dfmText = await page.$eval('#dfmdlg', (e) => e.innerText);
check('DFM: Check sends process "mold" and shows the molding rows with their numbers, warnings not a pass', () =>
  ok(dfmBody && dfmBody.process === 'mold' && /molding maximum/.test(dfmText) && /3\.556/.test(dfmText) && /not a pass/.test(dfmText), JSON.stringify(dfmBody && dfmBody.process) + dfmText.slice(0, 400)));
await page.keyboard.press('Escape');

/* 4. tolerance stack-up */
await page.evaluate(() => window.__idris.tools.tolStackTool());
await page.waitForSelector('#toldlg #tolAdd');
await page.click('#tolAdd'); await page.click('#tolAdd');
const loop = [['housing bore length', 50, 0.1, 0, '1'], ['bearing width', 15, 0, -0.12, '-1'], ['spacer', 20, 0.05, -0.05, '-1'], ['bearing width', 15, 0, -0.12, '-1']];
const rowsEl = await page.$$('#toldlg [data-tol-row]');
for (let i = 0; i < loop.length; i++) {
  const ins = await rowsEl[i].$$('input'); const sel = await rowsEl[i].$('select');
  await ins[0].fill(loop[i][0]); await ins[1].fill(String(loop[i][1])); await ins[2].fill(String(loop[i][2])); await ins[3].fill(String(loop[i][3]));
  await sel.selectOption(loop[i][4]);
}
await page.fill('#toldlg .visov input >> nth=0', '0');
await page.click('#tolRun');
await page.waitForSelector('#tolTable');
const tolText = await page.$eval('#tolOut', (e) => e.innerText);
check('tolerance: the typed loop is sent as signed deviations and directions', () =>
  ok(tolBody && tolBody.dimensions.length === 4 && tolBody.dimensions[1].lower === -0.12 && tolBody.dimensions[1].direction === -1 && tolBody.required_min_gap === 0, JSON.stringify(tolBody)));
check('tolerance: nominal 0, worst case −0.05 … 0.39, RSS shown as an estimate, worst case FAILs the 0 mm gap', () =>
  ok(/-0\.05|−0\.05/.test(tolText) && /0\.39/.test(tolText) && /statistical/.test(tolText) && /worst-case minimum gap.*FAIL/.test(tolText), tolText));

check('no page error', () => ok(!errors.length, errors.join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\ncad-gaps-21des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
