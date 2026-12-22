/* "My shop" in the DFM dialog (22 Dec 2026, Tim solver; UI of solver #214 IDRIS Shopfloor).
 * Mock solver for /dfm/part: with a shop_profile it answers the min-wall row as FAIL naming the shop (source_status
 * 'shop'), without one as the general guideline warning - the shape the real solver gives (tests/test_dfm_shopfloor.py).
 * Checks: unticked sends no shop_profile; ticked sends exactly the typed fields (blank ones left out, travel as
 * [x, y, z], drills as a list, decimal commas read); a bad number is refused in the dialog with the field's name and
 * nothing is sent; the profile is kept in this browser and comes back when the dialog opens again; the row shows the
 * shop as its source. */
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
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify((() => { const b = JSON.parse(route.request().postData() || '{}'); const sp = b.shop_profile;
      return { ok: true, verdict: sp ? 'FAIL' : 'OK_WITH_WARNINGS', outputs: { verdict_warnings: [], wall: {}, findings: [sp
        ? { id: 'min_wall', check: 'minimum wall (measured)', status: 'fail', value: 2, limit: sp.min_wall_mm, unit: 'mm', message: `thinner than ${sp.name} makes`, source: sp.name, source_status: 'shop' }
        : { id: 'min_wall', check: 'minimum wall (measured)', status: 'warning', value: 2, limit: 0.5, unit: 'mm', message: 'general guideline', source: 'workshop guideline', source_status: 'guideline' }] } }; })()) }); });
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


const page = await open();
await tool(page, 'Box'); await build(page);
await tab(page, 'Evaluate'); await tool(page, 'Design for');
await page.waitForTimeout(1500);
const first = page.__dfm[page.__dfm.length - 1] || {};
check('unticked (first open): no shop_profile is sent', () => ok(first && !('shop_profile' in first), JSON.stringify(Object.keys(first))));
await page.click('#shopBox summary');
await page.check('#shopOn');
const put = (k, v) => page.fill(`#shopBox [data-shop="${k}"]`, v);
await put('name', 'Kowalski CNC'); await put('min_wall_mm', '2,5'); await put('machine_travel_mm', '600 x 400 x 300'); await put('drill_sizes_mm', '3.3 4,2 5 6.8');
await page.selectOption('#shopBox [data-shop="axes"]', '3');
let n = page.__dfm.length; await page.click('#dfmdlg .gen-var .chip.primary'); await page.waitForTimeout(1500);
const b = page.__dfm[page.__dfm.length - 1] || {}, sp = b.shop_profile || {};
check('ticked: shop_profile has the typed fields only', () => ok(page.__dfm.length === n + 1 && sp.name === 'Kowalski CNC' && sp.min_wall_mm === 2.5 && sp.axes === 3
  && JSON.stringify(sp.machine_travel_mm) === '[600,400,300]' && JSON.stringify(sp.drill_sizes_mm) === '[3.3,4.2,5,6.8]'
  && !('min_tool_diameter_mm' in sp) && !('max_reach_ratio' in sp) && !('achievable_tolerance_mm' in sp), JSON.stringify(sp)));
const txt = await page.evaluate(() => document.querySelector('#dfmdlg').innerText);
check('the row names the shop as its source, and the verdict is not OK', () => ok(/Kowalski CNC \[shop\]/.test(txt) && /Not OK/.test(txt), txt.slice(0, 600)));
await put('machine_travel_mm', '600 x 400');
n = page.__dfm.length; await page.click('#dfmdlg .gen-var .chip.primary'); await page.waitForTimeout(800);
const err = await page.evaluate(() => (document.querySelector('#shopErr') || {}).innerText || '');
check('a travel with two numbers is refused by name and nothing is sent', () => ok(page.__dfm.length === n && /Machine travel must be three positive numbers/.test(err), `${page.__dfm.length - n} sent · ${err}`));
await put('machine_travel_mm', '600 x 400 x 300');
await page.click('#dfmdlg .gen-var .chip.primary'); await page.waitForTimeout(800);
await page.keyboard.press('Escape'); await page.waitForTimeout(400);
await tool(page, 'Design for'); await page.waitForTimeout(1500);
const again = page.__dfm[page.__dfm.length - 1] || {};
check('the profile is kept in this browser: reopening sends it again', () => ok(again.shop_profile && again.shop_profile.name === 'Kowalski CNC' && again.shop_profile.min_wall_mm === 2.5, JSON.stringify(again.shop_profile)));
check('no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nshopfloor-22des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
