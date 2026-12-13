/* G3 executor mode: ?mode=executor adds the executor body class and the AI panel must not open itself while the default part builds (hide-chat stays on). Display only; no calculation changes. */
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const EXECUTOR_URL = BASE_URL + (BASE_URL.includes('?') ? '&' : '?') + 'mode=executor';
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

await page.goto(EXECUTOR_URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });

const executorOnLoad = await page.evaluate(() => document.body.classList.contains('executor'));
check('body has executor class on load', () => ok(executorOnLoad === true, 'executor class missing after load'));

const home = page.getByRole('button', { name: 'Open the workspace' });
if (await home.count()) { await home.first().click(); await page.waitForTimeout(900); }
await page.evaluate(() => { const b = document.querySelector('#lpTabLib'); if (b) b.click(); });
await page.waitForTimeout(300);
const newPart = page.locator('#tree').getByRole('button', { name: 'New part' }).first();
if (!(await newPart.isVisible().catch(() => false))) { await page.locator('#cTree').click().catch(() => {}); await page.waitForTimeout(500); }
await newPart.click({ timeout: 20000 });
await page.waitForSelector('#cadProps .pform', { timeout: 5000 }).catch(async () => { await page.evaluate(() => { const b = [...document.querySelectorAll('#tree button')].find((x) => x.textContent.trim() === 'New part'); if (b) b.click(); }); await page.waitForSelector('#cadProps .pform', { timeout: 20000 }); });
await page.getByRole('button', { name: /Add|Build/ }).first().click({ timeout: 5000 }).catch(async () => { await page.evaluate(() => { const b = [...document.querySelectorAll('#cadProps button')].find((x) => /Add|Build/.test(x.textContent)); if (b) b.click(); }); });
await page.waitForSelector('#cadLeft .pfn', { timeout: 120000 });
await page.waitForTimeout(800);

const afterBuild = await page.evaluate(() => ({
  executor: document.body.classList.contains('executor'),
  hideChat: document.body.classList.contains('hide-chat'),
}));
check('body still has executor class after build', () => ok(afterBuild.executor === true, 'executor class missing after build'));
check('AI panel did not open itself during build (hide-chat still true)', () => ok(afterBuild.hideChat === true, 'hide-chat is ' + afterBuild.hideChat + ' after build'));
/* a click that asks for the chat still opens it: executor mode only stops the panel opening by itself */
await page.evaluate(() => document.querySelector('#cAi').click());
await page.waitForTimeout(400);
const afterClick = await page.evaluate(() => document.body.classList.contains('hide-chat'));
check('a click on the AI button still opens the chat', () => ok(afterClick === false, 'hide-chat still true after the click'));
check('no page error', () => ok(!errors.length, errors.join(' | ')));

await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
