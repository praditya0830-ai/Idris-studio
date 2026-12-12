/* F31 (F2 of 12 Dec 2026): the 3D FEA tab while the worker boots.
 *
 * An idle Cloud Run container takes ~12.6 s to answer, so the engine now says `state: "waking"` instead of
 * `deployed: false`. The panel must say the worker is starting, keep Solve grey, ask again by itself, and enable
 * Solve when the worker is up. "Not deployed" belongs to `not_configured` only, and a refused token says so.
 *
 * The backend here is a three-answer stub: waking, waking, then the capabilities the worker really answered with
 * (tests/fixtures/fea3d/capabilities.json). Polling is 5 s, so the panel must reach Solve inside ~15 s.
 *
 *   python3 -m http.server 3031 &   # in this folder
 *   BASE_URL=http://127.0.0.1:3031 node tests/f31-fea-waking.spec.mjs
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3031';
const OUT = process.env.OUT || 'docs';
const root = fileURLToPath(new URL('..', import.meta.url));
const CAP = JSON.parse(readFileSync(root + 'tests/fixtures/fea3d/capabilities.json', 'utf8'));

let pass = 0; const fails = []; const errors = [];
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what); };
const WAKING = { deployed: true, state: 'waking', reason: 'the FEA worker is starting (cold start); retry in a few seconds' };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 180)); });

let mode = 'waking';            // 'waking' | 'configured away'
let capsCalls = 0, wakeCalls = 0;
await page.route('**/fea3d/**', (route) => {
  const u = route.request().url();
  const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  if (u.includes('/wake')) { wakeCalls++; return json({ deployed: true, state: 'ok' }); }
  if (u.includes('/capabilities')) {
    capsCalls++;
    if (mode === 'configured away') {
      return json({ deployed: false, state: 'not_configured', reason: 'the FEA worker is not configured: set FEA_WORKER_URL and FEA_WORKER_TOKEN' });
    }
    return json(capsCalls <= 2 ? WAKING : CAP);
  }
  return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not found"}' });
});

const open = async () => {
  await page.goto(BASE + '/index.html?ws', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!window.__idris.state, null, { timeout: 90000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.style.display = 'none'; document.body.classList.remove('at-home'); });
  await page.evaluate(() => {
    const I = window.__idris, L = 60, W = 40, H = 20;
    /* a design-variant mesh (the box the FEA fixtures were solved on): Solve needs a model on screen */
    const v = [[0, 0, 0], [L, 0, 0], [L, W, 0], [0, W, 0], [0, 0, H], [L, 0, H], [L, W, H], [0, W, H]];
    const f = [[0, 3, 2], [0, 2, 1], [4, 5, 6], [4, 6, 7], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2]];
    const b = new ArrayBuffer(84 + 50 * f.length), dv = new DataView(b);
    dv.setUint32(80, f.length, true);
    f.forEach((t, i) => { const o = 84 + i * 50; t.forEach((idx, k) => { dv.setFloat32(o + 12 + k * 12, v[idx][0], true); dv.setFloat32(o + 16 + k * 12, v[idx][1], true); dv.setFloat32(o + 20 + k * 12, v[idx][2], true); }); });
    I.state.sel = 0;
    I.state.stl[I.state.runId + ':0'] = { mode: 'assembly', parts: [{ name: 'Box 60×40×20', buf: b }] };
    document.body.classList.add('hide-tree', 'hide-chat');
    document.querySelector('[data-dtab="fea3d"]').click();
  });
};
/* The app hides the results dock while no design run is open. Text is read with textContent, so the checks below
 * do not need the dock; only the shots do, and openDock() runs once before each of them. A MutationObserver that
 * kept re-opening it here turned into a mutation loop that wedged the page's main thread on CI. */
const openDock = () => page.evaluate(() => {
  const c = document.querySelector('#center');
  if (c) c.classList.remove('dock-hidden', 'dock-closed');
});
const solveEnabled = () => page.evaluate(() => {
  const b = document.querySelector('#f3goStat');
  return !!(b && !b.disabled);
});

await open();

await check('the tab wakes the worker before it asks for capabilities', async () => {
  await page.waitForFunction(() => window.__fea3d && window.__fea3d.caps, null, { timeout: 30000 });
  ok(wakeCalls >= 1, 'GET /fea3d/wake was not called (wakes: ' + wakeCalls + ')');
});

await check('a waking worker says it is starting, about 15 seconds', async () => {
  await page.waitForFunction(() => /FEA worker is starting/.test(document.querySelector('#fea3dBody').textContent),
    null, { timeout: 20000 });
  const txt = await page.evaluate(() => document.querySelector('#fea3dBody').textContent);
  ok(/FEA worker is starting, about 15 seconds/.test(txt), txt.slice(0, 300));
  ok(!/not deployed/i.test(txt), 'a waking worker must never read "not deployed": ' + txt.slice(0, 300));
});

await check('Solve stays grey while the worker boots', async () => {
  ok(!(await solveEnabled()), 'Solve static is enabled while the worker is waking');
});

await check('the panel asks again by itself and enables Solve when the worker answers', async () => {
  await page.waitForFunction(() => {
    const b = document.querySelector('#f3goStat');
    return !!(b && !b.disabled);
  }, null, { timeout: 40000 });
  const caps = await page.evaluate(() => window.__fea3d.caps);
  /* the fixture is the worker's own answer, which carries no `state`: the engine adds that, and a deployed payload
   * without one is `ok`. What matters here is that the panel left `waking` and reads the worker as up. */
  ok(caps && caps.deployed === true, 'the panel is not on the deployed payload: ' + JSON.stringify(caps).slice(0, 200));
  ok(caps.state === undefined || caps.state === 'ok', 'still ' + caps.state);
  ok(/worker online/.test(await page.evaluate(() => document.querySelector('#fea3dBody').textContent)), 'no worker line');
  ok(capsCalls >= 3, 'the panel did not retry (capabilities calls: ' + capsCalls + ')');
});

await check('the screenshot shows the deployed panel after waking', async () => {
  await openDock();
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + '/f31-fea-waking-1366.png' });
});

/* ---- a worker that is not configured at all: that one is "not deployed", with no retry loop ---- */
mode = 'configured away'; capsCalls = 0; wakeCalls = 0;
await open();

await check('not configured is the only state that says "not deployed"', async () => {
  await page.waitForSelector('#f3notdeployed', { state: 'attached', timeout: 20000 });
  const txt = await page.evaluate(() => document.querySelector('#fea3dBody').textContent);
  ok(/not deployed/i.test(txt), txt.slice(0, 300));
  ok(!/is starting/i.test(txt), 'a worker with no configuration is not starting: ' + txt.slice(0, 300));
  ok(!(await solveEnabled()), 'Solve is enabled with no worker configured');
  await openDock();
  await page.waitForTimeout(400);
  await page.screenshot({ path: OUT + '/f31-fea-not-configured-1366.png' });
});

/* ---- a refused token is its own sentence ---- */
mode = 'rejected'; capsCalls = 0; wakeCalls = 0;
await page.unroute('**/fea3d/**');
await page.route('**/fea3d/**', (route) => {
  const u = route.request().url();
  const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  if (u.includes('/wake')) return json({ deployed: true, state: 'ok' });
  if (u.includes('/capabilities')) return json({ deployed: false, state: 'rejected', reason: 'the FEA worker rejected the token (401) - check FEA_WORKER_TOKEN' });
  return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not found"}' });
});
await open();

await check('a rejected token says the worker rejected the server token', async () => {
  await page.waitForSelector('#f3rejected', { state: 'attached', timeout: 20000 });
  const txt = await page.evaluate(() => document.querySelector('#fea3dBody').textContent);
  ok(/rejected the server's token/i.test(txt), txt.slice(0, 300));
  ok(!/not deployed/i.test(txt), txt.slice(0, 300));
});

await check('no page error and no console error', async () => {
  ok(errors.length === 0, errors.join(' | '));
});

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exitCode = 1;
