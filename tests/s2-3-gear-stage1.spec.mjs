/* S2-3 tahap 1: a gear request in executor mode stops as needs_feature in the panel and log with the reason;
 * no silent empty design and no pass claim. */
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

await page.evaluate(() => window.__idris.chat('bikin gear modul 2 gigi 20'));
await page.waitForFunction(() => window.__idris.exec.state().status === 'needs_feature', null, { timeout: 15000 });
const g = await page.evaluate(() => ({ status: window.__idris.exec.state().status, panel: document.querySelector('#execPanel') ? document.querySelector('#execPanel').innerText : '', ds: document.querySelector('#execPanel') ? document.querySelector('#execPanel').getAttribute('data-status') : '', log: window.__idris.actionLog().slice(-3), part: window.__idris.state.part }));
check('panel shows needs_feature', () => ok(g.ds === 'needs_feature' && /needs_feature/.test(g.panel), g.panel.slice(0, 200)));
check('reason says the gear action is not in the executor yet', () => ok(/gear action is not in the executor|aksi gear belum ada di eksekutor/i.test(g.panel), g.panel.slice(0, 240)));
check('log records needs_feature with the reason', () => ok(g.log.some((e) => e.result === 'needs_feature' && /gear/i.test(e.detail)), JSON.stringify(g.log)));
check('no empty design and no pass claim', () => ok(!g.part && !/\b(checks? passed|verdict\s*[:=]?\s*(ok|pass)|status\s*[:=]?\s*ok)\b/i.test(g.panel), g.panel.slice(0, 200)));
check('no page error', () => ok(!errors.length, errors.join(' | ')));
await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
