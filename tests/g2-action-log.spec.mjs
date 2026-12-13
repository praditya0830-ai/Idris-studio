/* G2 action log: building a part and exporting STEP must leave a rebuild entry and a .step download entry in window.__idris.actionLog(), and #doneMark must show 'Rebuild selesai'. */
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const { chromium } = await import('playwright');
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
page.setDefaultTimeout(30000);
const errors = []; page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (cond, what) => { if (!cond) throw new Error(what); };
const tab = async (name) => { await page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n); if (b) b.click(); }, name); await page.waitForTimeout(400); };
const tool = async (name) => { await page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.replace(/\s+/g, ' ').trim() === n); if (b) b.click(); }, name); await page.waitForTimeout(400); };

await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });

const home = page.getByRole('button', { name: 'Open the workspace' });
if (await home.count()) { await home.first().click(); await page.waitForTimeout(900); }
await page.evaluate(() => { const b = document.querySelector('#lpTabLib'); if (b) b.click(); });
await page.waitForTimeout(300);
const newPart = page.locator('#tree').getByRole('button', { name: 'New part' }).first();
if (!(await newPart.isVisible().catch(() => false))) { await page.locator('#cTree').click().catch(() => {}); await page.waitForTimeout(500); }
await newPart.click({ timeout: 20000 });
await page.waitForSelector('#cadProps .pform', { timeout: 20000 });
await page.getByRole('button', { name: /Add|Build/ }).first().click({ timeout: 20000 });
await page.waitForSelector('#cadLeft .pfn', { timeout: 120000 });
await page.waitForTimeout(800);

await tab('Manage');
const dlPromise = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
await tool('Export STEP');
const dl = await dlPromise;
await page.waitForTimeout(500);

const log = await page.evaluate(() => window.__idris.actionLog());
const done = await page.evaluate(() => (document.querySelector('#doneMark') || {}).textContent || '');
console.log('  actionLog entries: ' + log.length + '; doneMark: ' + done);
check('STEP download happened', () => ok(!!dl, 'no download event from Export STEP'));
check('actionLog has a rebuild entry', () => ok(log.some((e) => e.action === 'rebuild' && e.result === 'ok'), 'no rebuild entry in ' + JSON.stringify(log.slice(-5))));
check('actionLog has a .step download entry', () => ok(log.some((e) => e.action === 'download' && /\.step/i.test(e.detail)), 'no .step download entry in ' + JSON.stringify(log.slice(-5))));
check('#doneMark contains Rebuild selesai', () => ok(done.includes('Rebuild selesai'), 'doneMark is: ' + done));
const panel = await page.evaluate(() => { const b = document.querySelector('#bLog'); if (b) b.click(); const p = document.querySelector('#logPanel'); return p ? { hidden: p.hidden, text: p.textContent } : null; });
check('Log button opens panel with Salin', () => ok(panel && !panel.hidden && panel.text.includes('Salin'), 'panel: ' + JSON.stringify(panel)));
check('no page error', () => ok(!errors.length, errors.join(' | ')));

await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
