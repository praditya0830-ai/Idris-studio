/* D0 of 20 Dec 2026 (Tim solver): the gearbox demos in the Library run the deterministic gearbox solver.
 * On 19 Dec both Library demos (VTOL actuator, Demo reducer) went through /chat, which since the one-door route of
 * 7 Dec sends every design brief to the AI recipe gate; each click ran a paid AI job for ~71 s and ended with
 * "Claude wrote no recipe that the worker could build" and no gearbox. A demo is a fixed sentence the gearbox reader
 * reads in full. VTOL actuator and Demo reducer open the stored solver result in demos/gearbox/ at once (variants and
 * the 3D assembly, no engine, no AI); the other chips go straight to POST /generate-variants.
 * Mock solver (page.route): /generate-variants answers a response recorded from the real solver (9eb7ca4, VTOL brief,
 * tests/fixtures/d0/vtol-generate-variants.json); /chat and /design/job are traps that count calls and must stay at 0.
 * Checks: each Library gearbox card and each chat starter calls /generate-variants once with the numbers of its sentence,
 * never /chat or /design/job; the variants are shown; the card says no AI credit is used; a typed sentence still goes
 * to /chat (rule 1 of 1 Dec is untouched). */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'api=http://127.0.0.1:59999';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const FIX = readFileSync(new URL('./fixtures/d0/vtol-generate-variants.json', import.meta.url), 'utf8');
/* 22 Dec 2026: the demos are regenerated after each solver change, so the label is checked against the manifest */
const MAN = JSON.parse(readFileSync(new URL('../demos/gearbox/manifest.json', import.meta.url), 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ': ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, tol = 0.05) => typeof a === 'number' && Math.abs(a - b) <= tol;

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const calls = { gv: [], chat: [], job: 0, asm: 0, errors };
  await page.route('**/generate-assembly**', async (route) => { calls.asm++; return route.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false}' }); });
  await page.route('**/generate-variants**', async (route) => {
    calls.gv.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: FIX });
  });
  await page.route('**/chat**', async (route) => {
    calls.chat.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ success: true, intent: 'discuss', answer: 'mock chat', actions: [], params: {} }) });
  });
  await page.route('**/design/job**', async (route) => { calls.job++; return route.fulfill({ status: 503, contentType: 'application/json', body: '{"success":false}' }); });
  await page.goto(URLX, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hidden = true; document.body.classList.remove('at-home'); });
  return { page, calls };
}
const variantsShown = (page) => page.waitForFunction(() => /Variant A/.test(document.body.innerText) && /Variant B/.test(document.body.innerText), null, { timeout: 20000 }).then(() => true, () => false);

/* 1. Library card: VTOL actuator opens the stored solver result at once, with its 3D assembly */
{
  const { page, calls } = await open();
  await page.evaluate(() => window.__idris.demos.library());
  const card = page.locator('#libdlg .lib-c', { hasText: 'VTOL actuator' }).first();
  const tag = await card.innerText();
  const t0 = Date.now();
  await card.click();
  const shown = await variantsShown(page);
  const parts = await page.waitForFunction(() => (window.__idris.viewer.parts || []).length, null, { timeout: 20000 }).then((h) => h.jsonValue(), () => 0);
  const ms = Date.now() - t0;
  const text = await page.evaluate(() => document.body.innerText);
  const set = await page.evaluate(() => ({ ...window.__idris.state.userSet }));
  check('VTOL card: label says it opens at once from a stored solver result', () => ok(/opens at once|langsung terbuka/.test(tag), tag));
  check('VTOL card: no engine call at all (/generate-variants, /generate-assembly, /chat, /design/job)', () => ok(calls.gv.length === 0 && calls.asm === 0 && calls.chat.length === 0 && calls.job === 0,
    `gv ${calls.gv.length} asm ${calls.asm} chat ${calls.chat.length} job ${calls.job}`));
  check('VTOL card: variants A and B shown', () => ok(shown, 'no variants in the page'));
  check('VTOL card: 3D assembly of 23 parts in the viewer', () => ok(parts === 23, `parts ${parts}`));
  check('VTOL card: chat names the solver version and date of the stored result', () => ok(/Stored demo|Demo tersimpan/.test(text) && text.includes(MAN.solver_version) && text.includes(MAN.made), 'label missing'));
  check('VTOL card: the requirements are the demo sentence (15 kW, 6000 rpm, 8:1, 200x200x150)', () => ok(near(set.power_kw, 15) && near(set.input_rpm, 6000) && near(set.gear_ratio, 8)
    && near(set.envelope_width, 200) && near(set.envelope_height, 200) && near(set.envelope_depth, 150), JSON.stringify(set)));
  check('VTOL card: opening a variant shows no error (bomRows name clash fixed)', () => ok(!/IDRIS AI is not available|Cannot read propert/.test(text), 'error text in chat'));
  check('VTOL card: shop files offered (BOM, drawings from the stored solver result)', () => ok(/Get the shop files|Ambil file bengkel/.test(text), 'no shop files chip'));
  check('VTOL card: opened in under 15 s', () => ok(ms < 15000, `${ms} ms`));
  /* Run again (live) recomputes on the engine */
  await page.evaluate(() => [...document.querySelectorAll('button')].reverse().find((b) => /Run again \(live\)|Jalankan ulang \(live\)/.test(b.innerText)).click());
  await page.waitForTimeout(1500);
  const b = calls.gv[0] || {};
  check('VTOL card: Run again (live) calls /generate-variants once with the same numbers', () => ok(calls.gv.length === 1 && near(b.power_kw, 15) && near(b.input_rpm, 6000) && near(b.gear_ratio, 8), JSON.stringify(b)));
  check('VTOL card: no page error', () => ok(!calls.errors.length, calls.errors.join(' | ')));
  await page.close();
}

/* 2. Library card: Demo reducer (15 hp, ratio 8, 20x20x15 cm) */
{
  const { page, calls } = await open();
  await page.evaluate(() => window.__idris.demos.library());
  await page.locator('#libdlg .lib-c', { hasText: 'Demo reducer' }).first().click();
  const shown = await variantsShown(page);
  const parts = await page.waitForFunction(() => (window.__idris.viewer.parts || []).length, null, { timeout: 20000 }).then((h) => h.jsonValue(), () => 0);
  const set = await page.evaluate(() => ({ ...window.__idris.state.userSet }));
  check('Demo reducer card: no engine call, variants and 23-part assembly shown', () => ok(calls.gv.length === 0 && calls.asm === 0 && calls.chat.length === 0 && shown && parts === 23,
    `gv ${calls.gv.length} asm ${calls.asm} chat ${calls.chat.length} shown ${shown} parts ${parts}`));
  check('Demo reducer card: 15 hp read as 11.186 kW, ratio 8, 200x200x150 mm', () => ok(near(set.power_kw, 11.186, 0.002) && near(set.gear_ratio, 8)
    && near(set.envelope_width, 200) && near(set.envelope_height, 200) && near(set.envelope_depth, 150), JSON.stringify(set)));
  await page.close();
}

/* 2b. stored copy missing: the demo is computed live, never a blank */
{
  const { page, calls } = await open();
  await page.route('**/demos/gearbox/**', (route) => route.fulfill({ status: 404, body: 'gone' }));
  await page.evaluate(() => window.__idris.demos.library());
  await page.locator('#libdlg .lib-c', { hasText: 'VTOL actuator' }).first().click();
  const shown = await variantsShown(page);
  check('missing stored copy: falls back to the live gearbox solver (/generate-variants once, no /chat)', () => ok(calls.gv.length === 1 && calls.chat.length === 0 && shown,
    `gv ${calls.gv.length} chat ${calls.chat.length} shown ${shown}`));
  await page.close();
}

/* 3. chat starter chips go the same way, and a second demo starts fresh */
{
  const { page, calls } = await open();
  const n = await page.evaluate(() => { const el = window.__idris.demos.starterCards(); document.body.append(el); return el.querySelectorAll('.starter').length; });
  const clickChip = (name) => page.evaluate((nm) => [...document.querySelectorAll('.starters .starter')].reverse().find((b) => b.innerText.includes(nm)).click(), name);
  await clickChip('Small conveyor');
  await variantsShown(page);
  await clickChip('E-motorbike drive');
  await page.waitForFunction(() => true);
  await page.waitForTimeout(1500);
  const b1 = calls.gv[0] || {}, b2 = calls.gv[1] || {};
  check('starters: 4 chips', () => ok(n === 4, `chips ${n}`));
  check('starters: two clicks, two /generate-variants, no /chat, no job', () => ok(calls.gv.length === 2 && calls.chat.length === 0 && calls.job === 0,
    `gv ${calls.gv.length} chat ${calls.chat.length} job ${calls.job}`));
  check('starters: conveyor 3 kW 3000 rpm 5:1', () => ok(near(b1.power_kw, 3) && near(b1.input_rpm, 3000) && near(b1.gear_ratio, 5), JSON.stringify(b1)));
  check('starters: second demo starts fresh (11 kW 6000 rpm 6:1 220x200x160, nothing carried over)', () => ok(near(b2.power_kw, 11) && near(b2.input_rpm, 6000)
    && near(b2.gear_ratio, 6) && near(b2.envelope_width, 220) && near(b2.envelope_height, 200) && near(b2.envelope_depth, 160), JSON.stringify(b2)));
  await page.close();
}

/* 4. rule 1 untouched: a typed sentence still goes to /chat */
{
  const { page, calls } = await open();
  await page.evaluate(() => window.__idris.demos.text('gearbox 15 kW, 6000 rpm input, ratio 8:1, envelope 200 x 200 x 150 mm'));
  await page.waitForTimeout(1500);
  check('typed sentence: sent to /chat (the starter path is only for the fixed demos)', () => ok(calls.chat.length === 1, `chat ${calls.chat.length}`));
  await page.close();
}

await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nd0-demo-gearbox: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
