/* 3D FEA tab in a real browser, against the worker responses captured in tests/fixtures/fea3d/.
 *
 * The fixtures are real: they came through the engine's /fea3d/* routes from the worker running
 * CalculiX 2.20 + gmsh 4.8.4 with the benchmark gate on, so the numbers below are the worker's,
 * not invented here. The spec intercepts the three routes and serves those files, which is the
 * only way to run this without a deployed worker.
 *
 * The panel solves the mesh of an open design variant (state.stl for the selected variant), not a
 * hand-built part, so the seam is one design-variant mesh: a 60 × 40 × 20 mm box — the geometry the
 * static and thermal fixtures were solved on. Everything after that seam is the real panel, the
 * real renderer and the real cards.
 *
 *   1. the panel names the worker, ccx and gmsh versions from capabilities;
 *   2. both analyses are available and their benchmark gate results are listed;
 *   3. a static solve prints the worker's numbers (1.44 MPa, 0.000283 mm, SF 162.99);
 *   4. a thermal solve prints its own numbers (80.0 / 79.3 / 0.7 °C);
 *   5. what is not built is listed with its reason;
 *   6. no page error or console error;
 *   7. screenshots at 1366 × 768 and 1280 × 800.
 *
 *   BASE_URL=http://127.0.0.1:3031 node tests/fea3d.spec.mjs
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3031';
const OUT = process.env.OUT || 'docs';
const root = fileURLToPath(new URL('..', import.meta.url));
const fixture = (n) => JSON.parse(readFileSync(root + 'tests/fixtures/fea3d/' + n, 'utf8'));
const CAP = fixture('capabilities.json'), STAT = fixture('static.json'), THERM = fixture('thermal.json');

const errors = [];
let pass = 0; const fails = [];
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 180)); });

/* Read the panel as rendered: innerText drops collapsed <details> (the benchmark tables live there) and
 * applies text-transform, so walk the text nodes and normalise the whitespace instead. */
const PANEL_TEXT = `(() => {
  const out = [];
  const walk = (n) => { for (const c of n.childNodes) {
    if (c.nodeType === 3) out.push(c.nodeValue);
    else if (c.nodeType === 1) { if (/^(DIV|P|LI|TR|BR|SUMMARY|TD|TH|H1|H2|H3|B|SPAN|LABEL)$/.test(c.tagName)) out.push(' '); walk(c); out.push(' '); }
  } };
  walk(document.querySelector('#fea3dBody'));
  return out.join('').replace(/\\s+/g, ' ').trim();
})()`;
const panelText = () => page.evaluate(PANEL_TEXT);
/* the dock is 300 px tall, so the cards land below the fold: scroll the panel to them for the shot. The contour
 * itself is not visible here — this page has no variant model in the viewer for the field to sit on. */
const showResults = async () => {
  await page.evaluate(() => { const b = document.querySelector('#fea3dBody'); b.scrollTop = b.scrollHeight; });
  await page.waitForTimeout(400);
};

await page.route('**/fea3d/**', (route) => {
  const u = route.request().url();
  const body = u.includes('/capabilities') ? CAP : u.includes('/static') ? STAT : u.includes('/thermal') ? THERM : null;
  if (!body) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not found"}' });
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});

await page.goto(BASE + '/index.html?ws', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* storage */ } });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.state, null, { timeout: 90000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.style.display = 'none'; document.body.classList.remove('at-home'); });

/* the one seam: a design-variant mesh, so the panel has the model the fixtures were solved on */
await page.evaluate(() => {
  const I = window.__idris, L = 60, W = 40, H = 20;
  const v = [[0, 0, 0], [L, 0, 0], [L, W, 0], [0, W, 0], [0, 0, H], [L, 0, H], [L, W, H], [0, W, H]];
  const f = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2]];
  const b = new ArrayBuffer(84 + 50 * f.length), dv = new DataView(b);
  dv.setUint32(80, f.length, true);
  f.forEach((t, i) => { const o = 84 + i * 50; t.forEach((idx, k) => { dv.setFloat32(o + 12 + k * 12, v[idx][0], true); dv.setFloat32(o + 16 + k * 12, v[idx][1], true); dv.setFloat32(o + 20 + k * 12, v[idx][2], true); }); });
  I.state.sel = 0;
  I.state.stl[I.state.runId + ':0'] = { mode: 'assembly', parts: [{ name: 'Box 60×40×20', buf: b }] };
  document.querySelector('[data-dtab="fea3d"]').click();
});

/* The app hides the results dock while no design run is open (syncGearboxPanels) and re-hides it on later
 * renders; this page has no design run. So the spec opens the dock and collapses the two side panes with the
 * page's own classes (what the edge toggles do). That is layout only: every number below still comes from the
 * worker fixtures and the real panel. */
await page.waitForSelector('#f3goStat', { state: 'attached', timeout: 30000 });
await page.evaluate(() => {
  const c = document.querySelector('#center');
  const open = () => { if (c.classList.contains('dock-hidden') || c.classList.contains('dock-closed')) c.classList.remove('dock-hidden', 'dock-closed'); };
  open(); new MutationObserver(open).observe(c, { attributes: true, attributeFilter: ['class'] });
  document.body.classList.add('hide-tree', 'hide-chat');
});
await page.waitForSelector('#f3goStat', { timeout: 30000 });

await check('the panel names the worker and the binaries behind it', async () => {
  const t = await panelText();
  ok(/worker online/.test(t), 'no worker line');
  ok(/ccx 2\.20/.test(t), 'ccx version missing');
  ok(/gmsh 4\.8\.4/.test(t), 'gmsh version missing');
  ok(/Model: Box 60×40×20 · 12 triangles · 60 × 40 × 20 mm/.test(t), 'model missing');
});

await check('both analyses are offered, with their benchmark gate results', async () => {
  ok(!(await page.locator('#f3goStat').isDisabled()), 'Static is disabled');
  ok(!(await page.locator('#f3goTherm').isDisabled()), 'Thermal is disabled');
  const t = await panelText();
  ok(/validated/.test(t), 'no validated badge');
  ok(/Benchmarks behind this badge \(3\/3 passed\)/.test(t), 'static gate count');
  ok(/cantilever_tip_deflection/.test(t) && /nafems_le10/.test(t), 'static benchmarks missing');
  ok(/Benchmarks behind this badge \(5\/5 passed\)/.test(t), 'thermal gate count');
  ok(/wall_two_films/.test(t) && /fin_rod_tip_temperature/.test(t), 'thermal benchmarks missing');
  ok(/pass/.test(t), 'no gate verdict');
});

await check('a static solve prints the worker’s own numbers', async () => {
  await page.click('#f3goStat');
  await page.waitForFunction((src) => /Max von Mises/.test(eval(src)), PANEL_TEXT, { timeout: 30000 });
  const t = await panelText();
  ok(/Max von Mises 1\.44 MPa/.test(t), 'max von Mises');
  ok(/Max displacement 0\.000283 mm/.test(t), 'displacement, not a rounded zero');
  ok(/Safety factor 162\.99/.test(t), 'safety factor');
  ok(/Equilibrium: reactions vs load, error 0\.000 % pass/.test(t), 'equilibrium');
  ok(/2041 C3D10 elements at 5\.00 mm/.test(t), 'mesh line');
  ok(/does not cover/.test(t) && /fatigue/.test(t) && /contact/.test(t), 'limitations list');
  await showResults();
  await page.screenshot({ path: OUT + '/s30-fea3d-static-1366.png' });
});

await check('a thermal solve prints its own numbers', async () => {
  await page.click('#f3goTherm');
  await page.waitForFunction((src) => /Hot spot/.test(eval(src)), PANEL_TEXT, { timeout: 30000 });
  const t = await panelText();
  ok(/Hot spot 80\.0 °C/.test(t), 'hot spot');
  ok(/Cold spot 79\.3 °C/.test(t), 'cold spot');
  ok(/ΔT 0\.7 °C/.test(t), 'delta T');
  ok(/Energy balance: error 0\.000 % pass/.test(t), 'energy balance');
  await showResults();
  await page.screenshot({ path: OUT + '/s30-fea3d-thermal-1366.png' });
});

await check('the analyses that are not built are listed with their reason', async () => {
  const t = await panelText();
  ok(/modal: unavailable/.test(t) && /topology: unavailable/.test(t) && /drop test: unavailable/.test(t) && /cfd 3D: unavailable/.test(t), 'disabled list');
});

await check('1280 × 800 still renders the panel', async () => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(600);
  ok(await page.locator('#fea3dBody').isVisible(), 'panel hidden at 1280');
  await page.screenshot({ path: OUT + '/s30-fea3d-static-1280.png' });
});

await check('no page or console error', async () => { ok(errors.length === 0, errors.join(' | ')); });

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exitCode = 1;
