/* P4 (14 Dec 2026, Tim solver): Mass Properties and Check show a panel in the CAD layout, and the log is only `ok`
 * when the panel is really on screen.
 *
 * Muse's 14 Dec test clicked Mass Properties on a desktop (1920) in the CAD layout and saw nothing: the values were
 * drawn into the Edit page of the left panel while another page was on screen, and the action log wrote `mass ok`
 * before anything was drawn.
 *
 *   1. a steel box 40 x 40 x 20 (kernel volume 32 000 mm3 -> mass 251.2 g at 7.85 g/cm3);
 *   2. Mass Properties -> the Properties panel is inside the left panel's visible box, shows the heading and the
 *      kernel mass, and the last `mass` log entry is `ok`;
 *   3. Check -> the Measure panel is visible the same way and the last `check` entry is `ok`;
 *   4. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-mass-check-panel.spec.mjs
 */
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);

const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const CHROME = process.env.CHROME || null;
let pass = 0; const fails = [];
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch(CHROME
  ? { executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }
  : { args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });

await check('a 40 x 40 x 20 steel box is built by the kernel', async () => {
  await page.evaluate(async () => {
    const I = window.__idris;
    I.state.part = { name: 'p4 box', material: 'steel', features: [
      { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] };
    await I.tools.rebuildPart(true);
  });
  await page.waitForFunction(() => { const i = window.__idris.partInfo(); return !!i && Math.abs(i.vol - 32000) < 1; },
    null, { timeout: 120000 });
  await page.evaluate(() => { const b = document.querySelector('#laySeg button[data-lay=cad]'); if (b) b.click(); });
  await page.waitForTimeout(500);
  const v = await page.evaluate(() => ({ cad: document.body.classList.contains('cad'), mass: window.__idris.partInfo().mass }));
  ok(v.cad, 'the CAD layout is not active');
  ok(Math.abs(v.mass - 251.2) < 0.5, 'the kernel mass is ' + v.mass);
});

/* the panel counts as shown only when it is inside the visible box of the left panel */
const panel = () => page.evaluate(() => {
  const pr = document.querySelector('#cadProps');
  if (!pr) return { shown: false, text: '' };
  const box = (document.querySelector('#lpScroll') || pr).getBoundingClientRect(), r = pr.getBoundingClientRect();
  const shown = r.width > 0 && r.height > 0 && r.right > box.left + 2 && r.left < box.right - 2;
  return { shown, text: (pr.innerText || '').replace(/\s+/g, ' ').trim(), edit: (document.querySelector('#lppEdit') || {}).id || null };
});
const lastLog = (action) => page.evaluate((a) => {
  const rows = window.__idris.actionLog().filter((e) => e.action === a);
  return rows.length ? rows[rows.length - 1] : null;
}, action);

console.log('\nMass Properties in the CAD layout at 1920');
await check('the tool opens a visible panel with the kernel mass', async () => {
  const tab = await page.evaluate(() => (window.__idris.ribbon().find((t) => t.n === 'Mass Properties') || {}).tab);
  ok(tab, 'no Mass Properties tool in the ribbon');
  await page.evaluate((t) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === t); if (b) b.click(); }, tab);
  await page.waitForTimeout(300);
  const hit = await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'Mass Properties'); if (!b) return false; b.click(); return true; });
  ok(hit, 'the Mass Properties button could not be clicked');
  await page.waitForTimeout(600);
  const p = await panel();
  ok(p.shown, 'the Properties panel is not on screen after Mass Properties: ' + p.text.slice(0, 120));
  ok(/Mass Properties|Properti Massa/i.test(p.text), 'the panel is not the Mass Properties panel: ' + p.text.slice(0, 160));
  ok(/251\.2\s*g/.test(p.text), 'the mass the kernel computed is not shown: ' + p.text.slice(0, 200));
});
await check('the log entry is ok only because the panel is shown', async () => {
  const e = await lastLog('mass');
  ok(e, 'no mass entry in the action log');
  ok(e.result === 'ok', 'the mass entry is ' + e.result + ': ' + e.detail);
});

console.log('\nCheck in the CAD layout at 1920');
await check('Check opens the Measure panel', async () => {
  await page.evaluate(() => document.querySelector('#cadTabs [data-ctab=check]').click());
  await page.waitForTimeout(600);
  const p = await panel();
  ok(p.shown, 'the panel is not on screen after Check: ' + p.text.slice(0, 120));
  ok(/Measure|Ukur/i.test(p.text), 'the panel is not the Measure panel: ' + p.text.slice(0, 160));
});
await check('the check log entry is ok only because the panel is shown', async () => {
  const e = await lastLog('check');
  ok(e, 'no check entry in the action log');
  ok(e.result === 'ok', 'the check entry is ' + e.result + ': ' + e.detail);
});
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
