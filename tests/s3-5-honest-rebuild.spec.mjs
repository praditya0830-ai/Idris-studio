/* S3-5 of 15 Dec 2026: when a rebuild fails, the log carries the real geometry reason, no "Rebuild selesai"
 * toast appears, and the misleading "kernel could not load" message is replaced by the real exception. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3067/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(30000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URLX, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
const home = page.getByRole('button', { name: 'Open the workspace' });
if (await home.count()) { await home.first().click(); await page.waitForTimeout(700); }

/* Build a plate through the agent hand (data-idris-action / data-idris-field), not a brief template. */
await page.evaluate(() => { window.__idris.tools.startPart({ id: 's35plate', name: 'Plate', material: 'aluminium', features: [] }); });
await page.waitForTimeout(500);
await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => /Features|Fitur/i.test(x.textContent)); if (b) b.click(); });
await page.waitForTimeout(300);
if (await page.locator('[data-idris-action="shape:box"]').count()) await page.click('[data-idris-action="shape:box"]');
else await page.evaluate(() => { window.__idris.tools.partTool('shape', { kind: 'box' }); });
await page.waitForSelector('[data-idris-field="L"]', { timeout: 30000 });
await page.fill('[data-idris-field="L"]', '40');
await page.fill('[data-idris-field="W"]', '60');
await page.fill('[data-idris-field="H"]', '3');
await page.click('[data-idris-action="form-ok"]');
await page.waitForFunction(() => window.__idris.partInfo() && Math.abs(window.__idris.partInfo().size[0] - 40) < 0.01, null, { timeout: 180000 });
await page.waitForSelector('#featureSources', { timeout: 30000 });
await page.waitForTimeout(400);
await page.evaluate(() => {
  const p = window.__idris.state.part;
  p.features.push({ id: 'badh', type: 'hole', p: { type: 'simple', D: 2000, depthMode: 'thru', x: 0, y: 0 },
    origins: { type: { kind: 'assumed', why: 'test' }, D: { kind: 'given', source: 'brief' }, depthMode: { kind: 'assumed', why: 'test' }, x: { kind: 'assumed', why: 'test' }, y: { kind: 'assumed', why: 'test' } } });
  window.__idris.actionLog().length = 0;
});
await page.evaluate(() => window.__idris.rebuild());
await page.waitForFunction(() => window.__idris.actionLog().some((e) => e.action === 'rebuild' && e.result === 'fail'), null, { timeout: 30000 });
const got = await page.evaluate(() => ({
  log: window.__idris.actionLog().filter((e) => e.action === 'rebuild'),
  done: (document.querySelector('#doneMark') || {}).textContent || '',
  text: document.body.innerText,
  errs: (window.__idris.state.part.features || []).map((f) => f.err).filter(Boolean),
}));
check('rebuild failure is logged as fail with a real geometry reason', () => ok(got.log.some((e) => e.result === 'fail' && /hole|Ø|geometry|kernel|outside|cut|cannot|failed|tidak|gagal/i.test(e.detail)), JSON.stringify(got.log)));
check('no Rebuild selesai toast on failure', () => ok(!/Rebuild selesai/.test(got.done), got.done));
check('misleading kernel could not load message is gone', () => ok(!/kernel could not load|Kernel CAD tidak bisa dimuat/i.test(got.text), got.text.slice(0, 300)));
check('no page error', () => ok(!errors.length, errors.join(' | ')));
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
