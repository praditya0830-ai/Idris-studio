/* F32: lost FEA face picks are cleared, Reset FEA setup empties the picks, and the panel shows E/nu/yield.
 *
 * A steel block is built through the page, the Static stress (FEA) panel is opened from the ribbon,
 * picks are seeded on the part, Reset is clicked, then a support and a load whose faces no longer
 * exist are seeded with a stale setup key and Run static FEA is clicked: no /part-check request
 * may be sent, the lost picks must be cleared, and the panel must name how many were lost.
 *
 *   BASE_URL=http://127.0.0.1:3051/index.html VP='{"width":1366,"height":768}' node tests/f32-fea-face-reset.spec.mjs
 */
import { chromium } from '/tmp/pw2/node_modules/playwright/index.mjs';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3051/index.html';
const VP = process.env.VP ? JSON.parse(process.env.VP) : { width: 1366, height: 768 };
let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/tmp/c1187/chrome-linux/chrome',
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: VP, acceptDownloads: true });
page.setDefaultTimeout(60000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

let partCheck = 0;
await page.route('**/part-check**', async (route) => {
  partCheck++;
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
});

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hide ? h.hide() : h.remove(); document.body.classList.remove('at-home'); });
await page.waitForTimeout(800);

/* a 60x40x20 steel block, built through the page */
await page.evaluate(() => {
  const I = window.__idris;
  I.tools.startPart();
  I.state.part.material = 'steel';
  I.state.part.features.push({ id: 'blk', type: 'shape', p: { kind: 'box', L: 60, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } });
  I.tools.rebuildPart(true);
});
await page.waitForFunction(() => { const I = window.__idris.partInfo(); return I && I.vol > 40000; }, null, { timeout: 120000 });

/* open Part Stress (FEA) from whichever ribbon tab holds it */
const opened = await page.evaluate(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; ; i++) { const tabs = [...document.querySelectorAll('#xrib .xr-tabs button')]; if (i >= tabs.length) break; const t = tabs[i];
    t.click(); await sleep(250);
    const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.includes('Part Stress (FEA)'));
    if (b) { b.click(); return true; }
  }
  return false;
});
check('the Part Stress (FEA) panel opens from the ribbon', () => ok(opened, 'no Part Stress (FEA) ribbon tool found'));
await page.waitForFunction(() => ((document.querySelector('#cadProps') || {}).textContent || '').includes('Static stress (FEA)'), null, { timeout: 30000 });
const panelText = () => page.evaluate(() => (document.querySelector('#cadProps') || {}).textContent || '');
const pickCounts = () => page.evaluate(() => { const s = window.__idris.state.part.fea || { supports: [], loads: [] }; return { supports: s.supports.length, loads: s.loads.length }; });
const clickPanel = (label) => page.evaluate((x) => {
  const b = [...document.querySelectorAll('#cadProps button')].find((n) => n.textContent.trim() === x);
  if (!b) throw new Error('no panel button ' + x);
  b.click();
}, label);

const tx0 = await panelText();
check('the panel shows E from the material table, with its source', () => {
  ok(/Material E = 210,000 MPa/.test(tx0), 'no steel E in the panel: ' + tx0.slice(0, 400));
  ok(/source:/.test(tx0), 'no E source in the panel: ' + tx0.slice(0, 400));
});
check('nu and yield are shown as not available, not invented', () => {
  ok(/yield = not available/.test(tx0), 'yield is not marked not available: ' + tx0.slice(0, 400));
  ok(/= not available/.test(tx0), 'nu is not marked not available: ' + tx0.slice(0, 400));
});

/* seed one support and one load, then Reset FEA setup must clear both */
await page.evaluate(() => {
  const s = window.__idris.state.part.fea;
  s.supports.push({ face: 0, desc: { area: 2400, c: [0, 0, 0], n: [0, 0, -1], planar: true } });
  s.loads.push({ face: 1, desc: { area: 2400, c: [0, 0, 20], n: [0, 0, 1], planar: true }, fx: 0, fy: 0, fz: -100 });
});
const before = await pickCounts();
check('the seeded picks are on the setup', () => ok(before.supports === 1 && before.loads === 1, JSON.stringify(before)));
await clickPanel('Reset FEA setup');
await page.waitForTimeout(400);
const afterReset = await pickCounts();
check('Reset FEA setup clears all supports and loads', () => ok(afterReset.supports === 0 && afterReset.loads === 0, JSON.stringify(afterReset)));

/* a support and a load whose faces are gone, with a stale setup key: Run must send nothing */
await page.evaluate(() => {
  const s = window.__idris.state.part.fea;
  s.supports.push({ face: 0, desc: { area: 10, c: [999, 999, 999], n: [0, 0, 1], planar: true } });
  s.loads.push({ face: 1, desc: { area: 10, c: [888, 888, 888], n: [0, 0, 1], planar: true }, fx: 0, fy: 0, fz: -100 });
  s.key = 'stale-key-from-before-the-part-changed';
});
await clickPanel('Run static FEA');
await page.waitForTimeout(800);
const tx1 = await panelText();
const afterRun = await pickCounts();
check('Run with lost picks sends no request to the server', () => ok(partCheck === 0, partCheck + ' /part-check request(s) were sent'));
check('the lost picks are cleared, not kept silently', () => ok(afterRun.supports === 0 && afterRun.loads === 0, JSON.stringify(afterRun)));
check('the panel names how many picks were lost', () => ok(/1 support and 1 load were lost/.test(tx1), 'no lost-pick message in the panel: ' + tx1.slice(0, 500)));

check('no page errors', () => ok(errors.length === 0, errors.join(' | ')));

console.log('\n' + pass + ' passed, ' + fails.length + ' failed (' + VP.width + 'x' + VP.height + ')');
await browser.close();
process.exit(fails.length ? 1 : 0);
