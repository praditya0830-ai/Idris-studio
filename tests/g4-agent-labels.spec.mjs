// G4 agent labels: build a part using only [data-idris-action] and
// [data-idris-field] selectors, then click Mass Properties by label and
// assert the G2 action log grows with an ok entry.
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
let pageErr = null;
page.on('pageerror', (e) => { pageErr = e.message; console.log('  pageerror:', e.message); });

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { console.log((cond ? '  ok   ' : '  FAIL ') + name + (extra ? '  ' + extra : '')); cond ? pass++ : fail++; };
const tab = async (name) => {
  await page.evaluate((n) => {
    const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n);
    if (!b) throw new Error('ribbon tab not found: ' + n);
    b.click();
  }, name);
  await page.waitForTimeout(400);
};

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__idris && window.__idris.actionLog, null, { timeout: 60000 });
await page.waitForTimeout(1500);
const homeGo = page.locator('#homeGo');
if (await homeGo.count()) { await homeGo.first().click(); await page.waitForTimeout(1500); }

const lib = page.locator('#lpTabLib'); if (await lib.count()) { await lib.first().click(); await page.waitForTimeout(1000); } await tab('Features');
console.log('  actions:', await page.evaluate(() => [...document.querySelectorAll('[data-idris-action]')].map((e) => e.getAttribute('data-idris-action')).join(',')));
await page.click('[data-idris-action="shape:box"]');
await page.waitForSelector('[data-idris-field="L"]', { timeout: 30000 });
console.log('  fields:', await page.evaluate(() => [...document.querySelectorAll('[data-idris-field]')].map((e) => e.getAttribute('data-idris-field')).join(',')));
await page.fill('[data-idris-field="L"]', '60');
await page.fill('[data-idris-field="W"]', '40');
await page.fill('[data-idris-field="H"]', '20');
await page.click('[data-idris-action="form-ok"]');
await page.waitForSelector('#cadLeft .pfn', { timeout: 120000 });
await page.waitForFunction(() => (document.querySelector('#doneMark') || {}).textContent?.includes('Rebuild selesai'), null, { timeout: 120000 });
check('part built via data-idris labels only', true);

const before = await page.evaluate(() => window.__idris.actionLog().length);
await tab('Evaluate');
await page.click('[data-idris-action="mass"]');
await page.waitForFunction((n) => window.__idris.actionLog().length > n, before, { timeout: 30000 });
const added = await page.evaluate((n) => window.__idris.actionLog().slice(n), before);
console.log('  added:', JSON.stringify(added));
check('actionLog grows after mass click', added.length > 0);
check('new entry has result ok', added.some((e) => e.result === 'ok'));
check('no page error', !pageErr, pageErr || '');

console.log(`g4-agent-labels: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
