/* Five UX items left from the manual test of 21 Dec 2026 (Arya: "Lah kenapa gak dikerjain?"), Tim solver:
 *  1. the command search finds "material" and takes you to the material list;
 *  2. a tree step is orange only when it warns (a plain ISO 273 note is green; a hole that misses is orange);
 *  3. the drawing gives the bolt circle (6× Ø9 EQ SP PCD Ø95) instead of a ladder of X positions, and notes the
 *     chamfer (Chamfer 1 × 45° on the top edges);
 *  4. a Base Flange says it runs from its corner at 0, 0, and a new hole on a sheet part starts at the plate centre;
 *  5. "ABS, injection molded (Terluran GP-35)" is a material: 1.04 g/cm³, and DFM sends it as the ABS family. */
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
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, verdict: 'OK', outputs: { findings: [{ id: 'min_wall', check: 'minimum wall (measured)', status: 'pass', value: 2, limit: 0.5, unit: 'mm', message: 'ok' }], verdict_warnings: [], wall: {} } }) }); });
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


/* ---------------- flange: search, dots, drawing, molded ABS ---------------- */
let page = await open();
await tool(page, 'Cylinder'); await field(page, 'Diameter', 120); await field(page, 'Height Z', 20); await build(page);
await tool(page, 'Hole Wizard'); await field(page, 'Diameter', 30); await build(page);
await tool(page, 'Hole Wizard'); await field(page, 'Type', 'Clearance for a bolt (ISO 273)'); await field(page, 'Bolt', 'M8'); await field(page, 'Position X', 47.5); await build(page);
await tool(page, 'Circular Pattern'); await field(page, 'Count (incl. the first)', 6); await build(page);
await tool(page, 'Chamfer'); await field(page, 'Size', 1); await field(page, 'Which edges', 'Top edges'); await build(page);
const dots = await page.$$eval('.pft li .pfn', (bs) => bs.map((b) => [b.querySelector('b').innerText, b.querySelector('.cdot').className]));
check('a step with a plain note (3. Hole, ISO 273) is green, not orange', () => ok(dots.find((d) => /^3\./.test(d[0]))[1].includes('ok'), JSON.stringify(dots)));
await page.click('input[placeholder^="Type a tool"]'); await page.keyboard.type('material'); await page.waitForTimeout(700);
const pal = await page.evaluate(() => document.body.innerText);
check('the command search lists "Material" for the word material', () => ok(/Material\s*\n?\s*part material:/.test(pal) || /part material:/.test(pal), pal.slice(0, 200)));
await page.locator('text=part material:').first().click(); await page.waitForTimeout(400);
const focused = await page.evaluate(() => !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('.cmat')));
check('choosing it takes you to the material list (focused)', () => ok(focused, 'not focused'));
const opts = await page.$$eval('.cmat select option', (o) => o.map((x) => x.textContent));
const molded = opts.find((t) => /injection molded/.test(t));
check('"ABS, injection molded (Terluran GP-35) · 1.04 g/cm³" is in the list', () => ok(molded && /1\.04/.test(molded), opts.join(' | ')));
await tab(page, 'Drawing'); await tool(page, 'Working Drawings'); await page.waitForTimeout(6000);
const svg = await page.evaluate(() => { const d = document.querySelector('#drawdlg'); return d ? d.innerText + d.innerHTML : ''; });
check('drawing: 6× Ø9 EQ SP PCD Ø95 and a PCD note', () => ok(/6× Ø9 EQ SP PCD Ø95/.test(svg) && /equally spaced on PCD Ø95/.test(svg), (svg.match(/[0-9]+× Ø[^<]{0,30}/g) || []).join(' ; ')));
check('drawing: the chamfer is noted (Chamfer 1 × 45° on the top edges)', () => ok(/Chamfer 1 × 45° on the top edges/.test(svg), 'no chamfer note'));
check('drawing: no ladder of X positions for the bolt circle (36.25 / 83.75)', () => ok(!/>36\.25<|>83\.75</.test(svg), 'ladder still drawn'));
await page.keyboard.press('Escape');
await page.locator('.cmat select').first().selectOption({ label: molded }); await page.waitForTimeout(2500);
const I = await info(page);
check(`molded ABS weighs 1.04 g/cm³: ${I && I.rho}`, () => ok(I && I.rho === 1.04, JSON.stringify(I)));
const body = await runDfm(page, 'mold');
check('DFM sends molded ABS as the ABS family', () => ok(body && body.material === 'abs' && body.process === 'mold', JSON.stringify(body && body.material)));
check('no page error (flange)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

/* ---------------- sheet: origin note, hole default, orange for a miss ---------------- */
page = await open();
await tab(page, 'Sheet Metal'); await tool(page, 'Base Flange'); await build(page);
let F = await feats(page);
check('Base Flange says it runs from its corner at 0, 0 (X 0…100, Y 0…60)', () => ok(/corner at 0, 0 \(X 0…100\.0, Y 0…60\.0\)/.test(F[0].note), F[0].note));
await tab(page, 'Features'); await tool(page, 'Hole Wizard');
const pos = await page.$$eval('.pform label', (ls) => Object.fromEntries(ls.filter((l) => l.offsetParent).map((l) => [(l.querySelector('span') || l).innerText.trim(), (l.querySelector('input') || {}).value])));
check(`a new hole on a sheet part starts at the plate centre: ${pos['Position X']}, ${pos['Position Y']}`, () => ok(pos['Position X'] === '50' && pos['Position Y'] === '30', JSON.stringify(pos)));
await field(page, 'Position X', -20); await build(page);
const dots2 = await page.$$eval('.pft li .pfn .cdot', (d) => d.map((x) => x.className));
check('a hole that misses the plate is orange', () => ok(dots2[dots2.length - 1].includes('warn'), JSON.stringify(dots2)));
check('no page error (sheet)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nux-five-21des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
