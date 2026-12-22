/* Solver #208 (22 Dec 2026): the use (aerospace/industrial) sets the default AGMA Q_v; the Studio has to send it.
 * Mock solver: /generate-variants answers the recorded VTOL fixture with the Q_v fields the new solver adds. */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'api=http://127.0.0.1:59999';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const FIX = readFileSync(new URL('./fixtures/d0/vtol-generate-variants.json', import.meta.url), 'utf8');
const FIXQ = (() => { const d = JSON.parse(FIX); d.requirements = { ...(d.requirements || {}), application: 'aerospace', gear_quality_qv: 10,
  gear_quality_basis: 'aerospace default: ground gears, AGMA Q_v 10 (costs more than hobbed gears; state gear_quality_qv to change it)' }; return JSON.stringify(d); })();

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
    return route.fulfill({ status: 200, contentType: 'application/json', body: FIXQ });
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


/* 1. a sentence that names a VTOL sends application aerospace; the answer's Q_v and its basis are shown */
{
  const { page, calls } = await open();
  await page.evaluate(() => window.__idris.demos.starter('VTOL rotor gearbox 30 kW, 8000 rpm input, ratio 5:1, envelope 250 x 250 x 200 mm'));
  await variantsShown(page);
  const b = calls.gv[0] || {}, text = await page.evaluate(() => document.body.innerText);
  check('VTOL sentence: /generate-variants gets application aerospace', () => ok(b.application === 'aerospace' && near(b.power_kw, 30) && near(b.input_rpm, 8000), JSON.stringify(b)));
  check('VTOL sentence: no Q_v typed, so none is sent (the solver picks its labelled default)', () => ok(b.gear_quality_qv == null, JSON.stringify(b)));
  check('the answer shows the Q_v the gears were rated at and why', () => ok(/Gears rated at AGMA Q_v 10: aerospace default: ground gears/.test(text), text.slice(0, 400)));
  check('no page error', () => ok(!calls.errors.length, calls.errors.join(' | ')));
  await page.close();
}
/* 2. an industrial sentence sends no application; a stated Q_v is sent as typed */
{
  const { page, calls } = await open();
  await page.evaluate(() => window.__idris.demos.starter('conveyor gearbox 3 kW, 3000 rpm input, ratio 5:1, envelope 200 x 150 x 150 mm, Qv 9'));
  await variantsShown(page);
  const b = calls.gv[0] || {};
  check('conveyor sentence: no application sent (industrial is the solver default)', () => ok(b.application == null && near(b.power_kw, 3), JSON.stringify(b)));
  check('"Qv 9" is sent as gear_quality_qv 9', () => ok(b.gear_quality_qv === 9, JSON.stringify(b)));
  await page.close();
}
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\ngear-application-22des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
