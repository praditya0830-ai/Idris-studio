/* S2-1: origin + native units + sources panel in executor mode. No live call: the executor brief layer
 * handles the brief locally and the UI fields are driven through the stable data-idris labels. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3066/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(30000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

await page.goto(URLX, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
const home = page.getByRole('button', { name: 'Open the workspace' });
if (await home.count()) { await home.first().click(); await page.waitForTimeout(700); }

check('executor mode is active', () => ok(page.url().includes('mode=executor'), 'url has no mode=executor'));

/* 1. braket: the agent opens Shape via data-idris-action and fills L/W/H without data-idris-origin -> assumed */
await page.evaluate(() => { window.__idris.tools.startPart({ id: 's2bracket', name: 'Bracket', material: 'aluminium', features: [] }); });
await page.waitForTimeout(500);
await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => /Features|Fitur/i.test(x.textContent)); if (b) b.click(); });
await page.waitForTimeout(300);
if (await page.locator('[data-idris-action="shape:box"]').count()) await page.click('[data-idris-action="shape:box"]');
else await page.evaluate(() => { window.__idris.tools.partTool('shape', { kind: 'box' }); });
await page.waitForSelector('[data-idris-field="L"]', { timeout: 30000 });
await page.fill('[data-idris-field="L"]', '80');
await page.fill('[data-idris-field="W"]', '60');
await page.fill('[data-idris-field="H"]', '5');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[0] - 80) < 0.01, null, { timeout: 180000 });
await page.waitForSelector('#featureSources', { timeout: 30000 });
await page.waitForTimeout(400);
const br = await page.evaluate(() => ({
  panel: document.querySelector('#featureSources') ? document.querySelector('#featureSources').innerText : '',
  origins: [...document.querySelectorAll('#featureSources tr[data-size]')].map((r) => [r.getAttribute('data-size'), r.getAttribute('data-origin'), r.innerText]),
  fOrigins: window.__idris.state.part.features[0].origins,
  brief: window.__idris.exec.brief('bracket 120×80 tebal 8 baja, 4 lubang M8'),
  size: window.__idris.partInfo().size,
  status: window.__idris.exec.state().status,
}));
check('bracket panel is shown in executor mode', () => ok(!!br.panel && /Sizes and their sources/i.test(br.panel), 'no sources panel: ' + br.panel.slice(0, 120)));
check('every bracket size is assumed', () => ok(br.origins.length >= 3 && br.origins.every((r) => r[1] === 'assumed'), JSON.stringify(br.origins)));
check('assumed rows carry a reason', () => ok(br.origins.every((r) => /assumed/i.test(r[2])), JSON.stringify(br.origins)));
check('no given/user label is invented for the bracket', () => ok(!/\bgiven\b/i.test(br.panel) && !/\buser\b/i.test(br.panel), br.panel.slice(0, 300)));
check('brief keyword does not build a part', () => ok(br.brief === null && Math.abs(br.size[0] - 80) < 0.01, JSON.stringify({ brief: br.brief, size: br.size })));

/* 2. shaft 2 in x 10 in through the UI fields: native inch kept, mm computed, kernel exact */
await page.evaluate(() => { window.__idris.tools.startPart({ id: 's2shaft', name: 'Shaft', material: 'Steel4140', features: [] }); });
await page.waitForTimeout(500);
await page.evaluate(() => { window.__idris.tools.partTool('shape', { kind: 'cyl' }); });
await page.waitForSelector('[data-idris-field="D"]', { timeout: 30000 });
await page.fill('[data-idris-field="D"]', '2 in');
await page.fill('[data-idris-field="H"]', '10 in');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[2] - 254) < 0.01, null, { timeout: 180000 });
await page.waitForSelector('#featureSources', { timeout: 30000 });
await page.waitForTimeout(500);
const sh = await page.evaluate(() => ({
  text: document.querySelector('#featureSources') ? document.querySelector('#featureSources').innerText : '',
  props: document.querySelector('.lpprops') ? document.querySelector('.lpprops').innerText : '',
  size: window.__idris.partInfo().size,
  origins: window.__idris.state.part.features[0].origins,
}));
check('surface panel shows 50.8 mm (2 in, computed)', () => ok(sh.text.includes('50.8 mm (2 in, computed)'), sh.text));
check('surface panel shows 254 mm (10 in, computed)', () => ok(sh.text.includes('254 mm (10 in, computed)'), sh.text));
check('kernel keeps Ø50.8 x 254 exactly', () => ok(Math.abs(sh.size[0] - 50.8) < 1e-6 && Math.abs(sh.size[1] - 50.8) < 1e-6 && Math.abs(sh.size[2] - 254) < 1e-6, JSON.stringify(sh.size)));
check('Properties shows the native inch and computed source', () => ok(sh.props.includes('50.8 mm (2 in, computed)') && sh.props.includes('254 mm (10 in, computed)'), sh.props.slice(0, 300)));
/* 3. optional data-idris-origin is accepted; without it an executor field is assumed */
await page.evaluate(() => { window.__idris.tools.startPart({ id: 's2box', name: 'Box', material: 'aluminium', features: [] }); });
await page.waitForTimeout(400);
await page.evaluate(() => { window.__idris.tools.partTool('shape', { kind: 'box' }); });
await page.waitForSelector('[data-idris-field="L"]', { timeout: 30000 });
await page.evaluate(() => { const i = document.querySelector('[data-idris-field="L"]'); i.setAttribute('data-idris-origin', 'given'); i.setAttribute('data-idris-origin-why', 'stated in the test brief'); });
await page.fill('[data-idris-field="L"]', '60');
await page.fill('[data-idris-field="W"]', '40');
await page.fill('[data-idris-field="H"]', '20');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[0] - 60) < 0.01, null, { timeout: 180000 });
await page.waitForSelector('#featureSources', { timeout: 30000 });
const bo = await page.evaluate(() => window.__idris.state.part.features[0].origins);
check('stated data-idris-origin is kept (given)', () => ok(bo.L && bo.L.kind === 'given', JSON.stringify(bo.L)));
check('executor field without data-idris-origin is assumed', () => ok(bo.W && bo.W.kind === 'assumed' && !!bo.W.why, JSON.stringify(bo.W)));
/* 4. S2-5: Checks and Properties use the same precision as Measure (9.525 and 6.35 are not rounded to 1 or 2 dp) */
await page.evaluate(() => { window.__idris.tools.startPart({ id: 's25cyl', name: 'Pin', material: 'Steel4140', features: [] }); });
await page.waitForTimeout(400);
await page.evaluate(() => { window.__idris.tools.partTool('shape', { kind: 'cyl' }); });
await page.waitForSelector('[data-idris-field="D"]', { timeout: 30000 });
await page.fill('[data-idris-field="D"]', '9.525');
await page.fill('[data-idris-field="H"]', '6.35');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[2] - 6.35) < 0.01, null, { timeout: 180000 });
await page.evaluate(() => { window.__idris.tools.partTool('measure'); });
await page.waitForFunction(() => /9\.525/.test(document.querySelector('#cadProps') ? document.querySelector('#cadProps').innerText : ''), null, { timeout: 30000 });
const p25 = await page.evaluate(() => ({ checks: document.querySelector('#cchecks') ? document.querySelector('#cchecks').innerText : '', props: document.querySelector('#cadProps') ? document.querySelector('#cadProps').innerText : '', side: document.querySelector('.lpprops') ? document.querySelector('.lpprops').innerText : '' }));
check('Checks shows 9.525 and 6.35, same as Measure', () => ok(p25.checks.includes('9.525') && p25.checks.includes('6.35'), p25.checks));
check('Measure/Properties shows 9.525 and 6.35', () => ok(p25.props.includes('9.525') && p25.props.includes('6.35') && p25.side.includes('9.525') && p25.side.includes('6.35'), p25.props.slice(0, 200) + ' | ' + p25.side.slice(0, 200)));
check('no page error', () => ok(!errors.length, errors.join(' | ')));
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
