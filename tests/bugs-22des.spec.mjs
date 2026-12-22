/* Bugs of 22 Dec 2026 (Arya: "keluarin yang belum di merge sama bug"), Tim solver:
 *  - Hole Wizard places a bolt circle in one dialog: 6 × M8 clearance on PCD 95 = six steps at 60°, volume as hand calc;
 *  - a Weld Bead left at corner 0, 0 (not a corner of an 800 × 600 rectangle) uses the first sketch corner and says so;
 *  - a bushing brief "OD 40 ID 25" shows its wall 7.5 mm as a sanity row (holdout H4). */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(60000);
  page.__errors = []; page.on('pageerror', (e) => page.__errors.push(e.message));
  page.__dfm = [];
  await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
  await page.route('**/dfm/part', async (route) => { page.__dfm.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, verdict: 'OK', outputs: { findings: [{ id: 'min_wall', check: 'minimum wall (measured)', status: 'pass', value: 2, limit: 0.5, unit: 'mm', message: 'ok' }], verdict_warnings: [], wall: {} } }) }); });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 60000 });
  await page.getByText('Open the workspace', { exact: true }).locator('visible=true').first().click();
  await page.waitForTimeout(500);
  return page;
}
const tab = async (page, n) => { await page.locator('[role=tab]:visible', { hasText: new RegExp('^' + n + '$') }).first().click(); await page.waitForTimeout(400); };
const tool = async (page, n) => { await page.locator('button:visible', { hasText: n }).first().click(); await page.waitForTimeout(700); };
async function field(page, label, value) {
  const ctl = page.locator('.pform label:visible').filter({ has: page.locator(`span:text-is("${label}")`) }).first().locator('input, select').first();
  if ((await ctl.evaluate((e) => e.tagName)) === 'SELECT') await ctl.selectOption({ label: String(value) }); else await ctl.fill(String(value));
}
const build = async (page) => { await page.getByText('Add & build', { exact: true }).locator('visible=true').first().click(); await page.waitForTimeout(1200);
  await page.waitForFunction(() => { const p = window.__idris.manual.part(); return p && !document.body.classList.contains('busy'); }, null, { timeout: 120000 }); await page.waitForTimeout(1500); };
const info = (page) => page.evaluate(() => window.__idris.partInfo());
const feats = (page) => page.evaluate(() => window.__idris.manual.part().features.map((x) => ({ type: x.type, note: x.note || '', err: x.err || '', miss: !!x.miss })));
async function runDfm(page, proc) {
  await tab(page, 'Evaluate'); await tool(page, 'Design for');
  await page.selectOption('#dfmdlg select', proc); const n = page.__dfm.length;
  await page.click('#dfmdlg .chip.primary');
  await page.waitForFunction((k) => true, n); await page.waitForTimeout(1500);   /* the mock answers at once */
  return page.__dfm[page.__dfm.length - 1];
}


let page = await open();
await tool(page, 'Cylinder'); await field(page, 'Diameter', 120); await field(page, 'Height Z', 20); await build(page);
await tool(page, 'Hole Wizard'); await field(page, 'Type', 'Clearance for a bolt (ISO 273)'); await field(page, 'Bolt', 'M8');
await field(page, 'Pattern', 'Bolt circle (count on a PCD, centred on X, Y)'); await field(page, 'Holes on the circle', 6); await field(page, 'PCD (bolt circle Ø)', 95); await build(page);
let I = await info(page); let F = await feats(page);
const vPcd = Math.PI * 60 ** 2 * 20 - 6 * Math.PI * 4.5 ** 2 * 20;
check(`bolt circle: 6 hole steps, volume ${I && I.vol} = ${vPcd.toFixed(1)}`, () => ok(F.filter((x) => x.type === 'hole').length === 6 && I && rel(I.vol, vPcd) < 1e-6, JSON.stringify({ n: F.length, I })));
const pts = await page.evaluate(() => window.__idris.manual.part().features.filter((x) => x.type === 'hole').map((x) => [x.p.x, x.p.y]));
check('bolt circle: every hole 47.5 mm from the centre, 60° apart, the first on +X', () => ok(pts.every(([x, y]) => Math.abs(Math.hypot(x, y) - 47.5) < 1e-3) && Math.abs(pts[0][0] - 47.5) < 1e-3 && Math.abs(pts[0][1]) < 1e-3
  && Math.abs(Math.atan2(pts[1][1], pts[1][0]) * 180 / Math.PI - 60) < 1e-3, JSON.stringify(pts)));
check('no page error (bolt circle)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

page = await open();
await tab(page, 'Sketch'); await tool(page, 'Corner Rectangle'); await field(page, 'Width', 800); await field(page, 'Height', 600); await build(page);
await tab(page, 'Weldments'); await tool(page, 'Structural Member'); await build(page);
await tool(page, 'Weld Bead'); await build(page);
F = await feats(page);
const bead = F.find((x) => x.type === 'weld');
check('a Weld Bead left at 0, 0 uses the first sketch corner and says which', () => ok(bead && !bead.err && /Corner not typed: the first corner of the sketch, \(-400\.0, -300\.0\)/.test(bead.note), JSON.stringify(bead)));
check('no page error (bead)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

const S = await import(new URL('../kernel/sanity.mjs', import.meta.url).href);
const tw = S.sanityPre({ steps: [] }, { brief: 'bushing OD 40 ID 25 length 30, bronze CuSn8' }).find((r) => r.id === 'sanity:tube_wall');
check('H4: the bushing wall (40 − 25) / 2 = 7.5 mm is a sanity row', () => ok(tw && tw.state === 'pass' && tw.measured === 7.5, JSON.stringify(tw)));

await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nbugs-22des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
