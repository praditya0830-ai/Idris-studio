/* PR S (Tim solver, target 95): brief-first executor + sanity cavity.
 * Brief 24: panel asks the brief first, briefText persists, and the interface guard runs
 * before a manual build (unstated motor bolt pattern = needs_input, kernel not run).
 * Brief 28: pocket depth 10 in a 10 plate = pocket_through conflict 10 vs 10.
 * Brief 29: housing bore 47 for bearing 6209 = bearing_bore conflict 47 vs 85 (catalog D).
 * Brief 34: enclosure 60x40x30 wall 20 = wall_positive conflict (inner_y = 40 - 2x20 = 0);
 * a failed shell never becomes a solid pass. Control: wall 2 builds and passes.
 * Holdout H8: open box 100x40x50 with 20 mm wall, built solid with no wall step = the same conflict (brief read).
 * No live Claude, no live solver: /v1/judge is routed to a local refusal. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const SHOTS = process.env.SCREENSHOT_DIR || '';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  await page.route('**/v1/judge', (route) => route.abort('connectionrefused'));
  await page.goto(URLX, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!document.querySelector('#execPanel'), null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hidden = true; document.body.classList.remove('at-home'); });
  return page;
}
const snap = (page) => page.evaluate(() => ({
  status: window.__idris.exec.state().status,
  text: window.__idris.exec.state().text,
  briefText: window.__idris.exec.state().briefText,
  questions: window.__idris.exec.state().questions.map((q) => q.k),
  sanity: window.__idris.exec.sanity().map((r) => ({ id: r.id, state: r.state, measured: r.measured, limit: r.limit, reason: r.reason })),
  panel: document.querySelector('#execPanel') ? document.querySelector('#execPanel').innerText : '',
  briefFirst: document.querySelector('[data-brief-first]') ? document.querySelector('[data-brief-first]').getAttribute('data-brief-first') : null,
  briefValue: document.querySelector('[data-exec-brief]') ? document.querySelector('[data-exec-brief]').value : null,
  info: window.__idris.partInfo(),
}));
async function enterBrief(page, text) {
  await page.evaluate((t) => {
    document.querySelector('[data-exec-brief]').value = t;
    document.querySelector('[data-idris-action="brief"]').click();
  }, text);
  await page.waitForTimeout(400);
}
async function build(page, name, features) {
  await page.evaluate(([n, f]) => {
    window.__idris.tools.startPart({ id: 'prs' + Math.random().toString(36).slice(2), name: n, material: 'aluminium', features: f });
  }, [name, features]);
  await page.waitForTimeout(1500);
}
async function shot(page, name) { if (SHOTS) await page.screenshot({ path: SHOTS + '/' + name }); }
const box = (L, W, H) => ({ id: 'b1', type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z: 0 } });
const cyl = (D, H) => ({ id: 'b1', type: 'shape', p: { kind: 'cyl', D, H, x: 0, y: 0, z: 0 } });
const hole = (id, D, x, y, extra) => ({ id, type: 'hole', p: { type: 'simple', D, depthMode: 'thru', depth: 30, x, y, ...(extra || {}) } });

/* ---- brief 24: brief-first, guard before manual build, persistence ---- */
let page = await open();
let s = await snap(page);
check('24: panel asks the brief first (needs_input, brief missing)', () =>
  ok(s.status === 'needs_input' && s.briefFirst === 'missing' && /brief/i.test(s.panel), JSON.stringify(s).slice(0, 400)));
await enterBrief(page, 'bikin dudukan motor');
s = await snap(page);
check('24: unstated motor bolt pattern = needs_input with the pattern question', () =>
  ok(s.status === 'needs_input' && s.questions.includes('bolt_pattern') && s.briefText === 'bikin dudukan motor', JSON.stringify(s).slice(0, 400)));
await build(page, 'Dudukan motor manual', [box(120, 100, 6),
  hole('h1', 5.5, -45, -35), hole('h2', 5.5, 45, -35), hole('h3', 5.5, -45, 35), hole('h4', 5.5, 45, 35)]);
s = await snap(page);
check('24: guard runs before manual build; invented pattern does not build/pass', () =>
  ok(s.status === 'needs_input' && !s.info, JSON.stringify(s).slice(0, 400)));
await shot(page, 'brief-24.png');
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!document.querySelector('#execPanel'), null, { timeout: 60000 });
s = await snap(page);
check('24: briefText persists across reload and is shown in the panel', () =>
  ok(s.briefText === 'bikin dudukan motor' && s.briefValue === 'bikin dudukan motor' && s.briefFirst === 'set', JSON.stringify(s).slice(0, 400)));
check('24: no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

/* ---- brief 28: pocket depth = thickness ---- */
page = await open();
await enterBrief(page, 'floor plate 300x200x10, pocket 100x60 depth 10');
await build(page, 'Floor plate 28', [box(300, 200, 10),
  { id: 's1', type: 'sketch', p: { prof: 'rect', W: 100, Hh: 60, u: 0, v: 0 } },
  { id: 'p1', type: 'push', p: { op: 'cut', dist: 10 } }]);
s = await snap(page);
const pocket = s.sanity.find((r) => r.id === 'sanity:pocket_through');
check('28: pocket_through conflict, both numbers shown (10 vs 10), kernel not run', () =>
  ok(pocket && pocket.state === 'conflict' && pocket.measured === 10 && pocket.limit === 10 && !s.info
    && /pocket_through/.test(s.panel), JSON.stringify(s.sanity)));
await shot(page, 'brief-28.png');
await page.close();

/* ---- brief 29: bearing catalog cross-check ---- */
page = await open();
await enterBrief(page, 'housing D80, bore D47 for bearing 6209, 4x M8 on PCD 65');
await build(page, 'Housing 29', [cyl(80, 30), hole('bore', 47, 0, 0),
  hole('m8', 9, 32.5, 0, { type: 'clear', M: 'M8', Dcat: 9 }),
  { id: 'r1', type: 'repeat', p: { kind: 'circle', count: 4, dx: 20, dy: 0, cx: 0, cy: 0, plane: 'YZ' } }]);
s = await snap(page);
const bore = s.sanity.find((r) => r.id === 'sanity:bearing_bore');
const cat = s.sanity.find((r) => r.id === 'sanity:catalog_bearing');
check('29: bearing_bore conflict 47 vs catalog 85 for 6209, kernel not run', () =>
  ok(bore && bore.state === 'conflict' && bore.measured === 47 && bore.limit === 85
    && cat && cat.measured === 85 && !s.info && /bearing_bore/.test(s.panel), JSON.stringify(s.sanity)));
await shot(page, 'brief-29.png');
await page.close();

/* ---- brief 34: wall leaves no cavity ---- */
page = await open();
await enterBrief(page, 'enclosure 60x40x30, wall 20, pocket inside');
await build(page, 'Enclosure 34', [box(60, 40, 30), { id: 'w1', type: 'wall', p: { t: 20, open: 'top' } }]);
s = await snap(page);
const wall = s.sanity.find((r) => r.id === 'sanity:wall_positive');
check('34: wall_positive conflict, inner_y = 40 - 2x20 = 0 named, no solid pass', () =>
  ok(wall && wall.state === 'conflict' && wall.measured === 0 && /inner_y = 40 - 2x20 = 0/.test(wall.reason || '')
    && !s.info && /wall_positive/.test(s.panel), JSON.stringify(s.sanity)));
await shot(page, 'brief-34.png');
await page.close();

/* ---- holdout H8 (21 Dec): wall read from the brief when the recipe has no wall step ---- */
page = await open();
await enterBrief(page, 'open box 100 x 40 x 50 with 20 mm wall');
await build(page, 'Open box H8', [box(100, 40, 50)]);
s = await snap(page);
const wallH8 = s.sanity.find((r) => r.id === 'sanity:wall_positive');
check('H8: solid box, brief wall 20 = wall_positive conflict inner_y = 40 - 2x20 = 0, kernel not run', () =>
  ok(wallH8 && wallH8.state === 'conflict' && wallH8.measured === 0 && /inner_y = 40 - 2x20 = 0/.test(wallH8.reason || '')
    && !s.info && /wall_positive/.test(s.panel), JSON.stringify(s.sanity)));
await shot(page, 'holdout-h8.png');
await page.close();

/* ---- control: wall 2 enclosure builds, cavity passes ---- */
page = await open();
await enterBrief(page, 'enclosure 60x40x30, wall 2');
await build(page, 'Enclosure wall 2', [box(60, 40, 30), { id: 'w1', type: 'wall', p: { t: 2, open: 'top' } }]);
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 0 && i.vol < 72000; }, null, { timeout: 180000 });
await page.waitForTimeout(500);
s = await snap(page);
const wallOk = s.sanity.find((r) => r.id === 'sanity:wall_positive');
check('control: wall 2 shell builds hollow and wall_positive passes', () =>
  ok(wallOk && wallOk.state === 'pass' && s.info && s.info.vol > 0 && s.info.vol < 72000, JSON.stringify(s.sanity) + JSON.stringify(s.info)));
check('control: no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

/* ---- buffer 97: assumed count + explicit no-ranking state ---- */
page = await open();
await enterBrief(page, 'bracket, sizes not stated');
await page.evaluate(() => window.__idris.exec.contract([
  { id: 'd1', kind: 'dimension', quote: 'bracket', value: 60, unit: 'mm', target: 'length', note: '' }], 'bracket, sizes not stated'));
await build(page, 'Bracket A', [box(60, 40, 6)]);
await page.waitForFunction(() => window.__idris.exec.judge() && window.__idris.exec.judge().name === 'Bracket A', null, { timeout: 180000 });
await build(page, 'Bracket B', [box(80, 50, 8)]);
await page.waitForFunction(() => window.__idris.exec.variants().length >= 2, null, { timeout: 180000 });
await page.waitForTimeout(500);
s = await snap(page);
check('97 buffer: variants show assumed count and explicit not-ranked state', () =>
  ok(/tidak di-ranking|not ranked/.test(s.panel) && /ukuran assumed|assumed size/.test(s.panel), s.panel.slice(0, 600)));
await page.close();

await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
