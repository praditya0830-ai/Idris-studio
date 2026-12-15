/* S3-4 of 15 Dec 2026: sanity rows are shown in Checks and the contract panel in executor and normal mode.
 * Brief with bigger multi-body (31) and bearing 6209 wrong bore (34) stops as conflict in executor mode. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3067/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
async function open(url) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  return page;
}

const page = await open(URLX);
await page.evaluate(() => window.__idris.chat('bikin bearing housing untuk bearing 6209, bore \u00d847 mm'));
await page.waitForFunction(() => window.__idris.exec.state().status === 'conflict', null, { timeout: 15000 });
const b34 = await page.evaluate(() => ({
  status: window.__idris.exec.state().status,
  panel: document.querySelector('#execPanel') ? document.querySelector('#execPanel').innerText : '',
  checks: document.querySelector('#cchecks') ? document.querySelector('#cchecks').innerText : '',
  sanity: window.__idris.exec.sanity(),
}));
check('brief 34 in executor -> conflict', () => ok(b34.status === 'conflict', JSON.stringify(b34)));
check('brief 34 shows bearing_bore conflict in contract panel', () => ok(/bearing_bore/.test(b34.panel) && /conflict/.test(b34.panel), b34.panel.slice(0, 300)));
check('brief 34 shows sanity row in Checks', () => ok(/bearing_bore/.test(b34.checks) && /conflict/.test(b34.checks), b34.checks.slice(0, 300)));
check('brief 34 row measured 47 vs limit 85', () => ok(b34.sanity.some((r) => r.id === 'sanity:bearing_bore' && r.measured === 47 && r.limit === 85 && r.state === 'conflict'), JSON.stringify(b34.sanity)));

await page.evaluate(() => window.__idris.chat('bikin bracket dari dua body terpisah'));
await page.waitForFunction(() => window.__idris.exec.state().status === 'conflict' && window.__idris.exec.sanity().some((r) => r.id === 'sanity:body_count'), null, { timeout: 15000 });
const b31 = await page.evaluate(() => ({
  status: window.__idris.exec.state().status,
  panel: document.querySelector('#execPanel').innerText,
  checks: document.querySelector('#cchecks').innerText,
  sanity: window.__idris.exec.sanity(),
  log: window.__idris.actionLog().slice(-3),
}));
check('brief 31 in executor -> conflict', () => ok(b31.status === 'conflict' && b31.log.some((e) => e.result === 'conflict'), JSON.stringify(b31.log)));
check('brief 31 shows body_count conflict in panel and Checks', () => ok(/body_count/.test(b31.panel) && /body_count/.test(b31.checks), b31.panel.slice(0, 300)));
check('brief 31 row measured 2 vs limit 1', () => ok(b31.sanity.some((r) => r.id === 'sanity:body_count' && r.measured === 2 && r.limit === 1), JSON.stringify(b31.sanity)));
await page.close();

/* normal mode: the same sanity rows are shown in Checks and the contract/sources panel */
const page2 = await open(BASE);
await page2.evaluate(() => {
  window.__idris.exec.setSanity([
    { id: 'sanity:bearing_bore', kind: 'sanity', check: 'housing bore accepts bearing 6209', state: 'conflict', measured: 47, limit: 85, unit: 'mm', comparison: 'housing bore == D', origin: 'catalog:bearing 6209', repairable_by: 'engineer', reason: 'housing bore does not match bearing 6209 outer diameter D', suggestion_hint: 'ask the engineer which given value is right' },
    { id: 'sanity:body_count', kind: 'sanity', check: 'part is one body', state: 'pass', measured: 1, limit: 1, unit: 'bodies', comparison: 'number of bodies == 1', origin: 'computed', repairable_by: 'brain', reason: null, suggestion_hint: null },
  ]);
});
await page2.waitForTimeout(300);
const nm = await page2.evaluate(() => ({
  checks: document.querySelector('#cchecks').innerText,
  panel: (document.querySelector('#featureSources') || document.querySelector('#sanityPanel') || {}).innerText || '',
  sanity: window.__idris.exec.sanity(),
}));
check('normal mode shows sanity rows in Checks', () => ok(/bearing_bore/.test(nm.checks) && /body_count/.test(nm.checks), nm.checks.slice(0, 300)));
check('normal mode shows sanity rows in contract panel', () => ok(/bearing_bore/.test(nm.panel) && /body_count/.test(nm.panel), nm.panel.slice(0, 300)));
await page2.close();
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
