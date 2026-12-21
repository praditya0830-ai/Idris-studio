/* Manual test of 21 Dec 2026, Tim solver: Studio driven by clicks the way an engineer uses it (ribbon, form fields,
 * Add & build), against a mock solver for /dfm/part. Each check is a bug the test found and the fix keeps fixed.
 *  CNC flange C45 Ø120 × 20, bore Ø30, 6 × M8 clearance on a circle, chamfer 1 on the top edges:
 *   - DFM sends the steel family for C45 and says so (the solver refused "c45");
 *   - the drawing dimensions Ø120, Ø30, 6 × Ø9 and never the chamfer circles Ø118 / Ø32 / Ø11;
 *   - Esc closes the DFM dialog; the Work loop panel stays hidden until its chip is pressed.
 *  Sheet bracket 100 × 60 × 2 steel, edge flange 30, 2 × 2 M6 holes:
 *   - the mass uses the Base Flange's steel (94.2 g for the plate), Hole Wizard opens on a sheet part;
 *   - a hole off the plate is flagged in Checks; the flat calculator starts from the part (134.52 mm);
 *   - the part's flat DXF carries the 4 holes; DFM gets the sheet thickness, bend radius and hole-to-bend distances.
 *  Weldment frame: Corner Rectangle 800 × 600, SHS 40 × 40 × 3 with butt joints, weld bead 6 mm at (400, 300):
 *   - members run along the rectangle, the corners are closed (volume 444 mm² × 2800 mm), steel, 840/800/600/560;
 *   - the bead sits inside the frame height (Z size 40); DFM gets fillet_leg_mm 6.
 *  Molded/cast housing: Box 120 x 80 x 30, Shell 2 open top, Boss standing on the floor (Z 2), Draft after Shell:
 *   - the boss stands on the floor inside the shell (volume + π·3.5²·18 − π·1.5²·10);
 *   - a Draft after a Shell says the inside walls are not drafted and to draft before shelling. */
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

/* ---------------- 1. CNC flange ---------------- */
let page = await open();
const wl = await page.evaluate(() => { const e = document.querySelector('#wlPanel'); return e ? getComputedStyle(e).display : 'none'; });
check('Work loop panel does not sit open over the tree and the forms', () => ok(wl === 'none', wl));
await tool(page, 'Cylinder'); await field(page, 'Diameter', 120); await field(page, 'Height Z', 20); await build(page);
await tool(page, 'Hole Wizard'); await field(page, 'Diameter', 30); await build(page);
await tool(page, 'Hole Wizard'); await field(page, 'Type', 'Clearance for a bolt (ISO 273)'); await field(page, 'Bolt', 'M8'); await field(page, 'Position X', 47.5); await build(page);
await tool(page, 'Circular Pattern'); await field(page, 'Count (incl. the first)', 6); await build(page);
await tool(page, 'Chamfer'); await field(page, 'Size', 1); await field(page, 'Which edges', 'Top edges'); await build(page);
const c45 = (await page.$$eval('.cmat select option', (o) => o.map((x) => x.textContent))).find((t) => /C45/.test(t));
await page.locator('.cmat select').first().selectOption({ label: c45 }); await page.waitForTimeout(2500);
let I = await info(page);
const vFl = Math.PI * 60 ** 2 * 20 - Math.PI * 15 ** 2 * 20 - 6 * Math.PI * 4.5 ** 2 * 20 - Math.PI * (59 + 2 / 3) - Math.PI * (15 + 1 / 3) - 6 * Math.PI * (4.5 + 1 / 3);
check(`flange volume ${I && I.vol} = hand calculation ${vFl.toFixed(1)} (chamfers as 1 × 1 rings), C45 7.85`, () => ok(I && rel(I.vol, vFl) < 1e-4 && I.rho === 7.85, JSON.stringify(I)));
let body = await runDfm(page, 'cnc');
const dfmText = await page.$eval('#dfmdlg', (e) => e.innerText);
check('DFM sends C45 as the steel family and says so', () => ok(body && body.material === 'steel' && /steel rules/.test(dfmText), JSON.stringify(body && body.material)));
await page.keyboard.press('Escape'); await page.waitForTimeout(300);
const closed = !(await page.$('#dfmdlg'));
check('the DFM dialog is gone after Esc', () => ok(closed, 'still open'));
await tab(page, 'Drawing'); await tool(page, 'Working Drawings'); await page.waitForTimeout(6000);
const svg = await page.evaluate(() => { const d = document.querySelector('#drawdlg'); return d ? d.innerHTML : ''; });
check('drawing: Ø120, Ø30 and 6× Ø9 are dimensioned', () => ok(/Ø120/.test(svg) && /Ø30\b/.test(svg) && /6× Ø9\b/.test(svg), (svg.match(/[0-9]+× Ø[0-9.]+|Ø[0-9.]+/g) || []).join(' ')));
check('drawing: the chamfer circles Ø118, Ø32, Ø11 are not dimensioned', () => ok(!/Ø118|Ø32\b|Ø11\b/.test(svg), (svg.match(/Ø[0-9.]+/g) || []).join(' ')));
check('no page error (flange)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

/* ---------------- 2. sheet bracket ---------------- */
page = await open();
await tab(page, 'Sheet Metal'); await tool(page, 'Base Flange'); await build(page);
I = await info(page);
check(`Base Flange "Steel" weighs as steel: ${I && I.mass} g = 12000 mm³ × 7.85`, () => ok(I && Math.abs(I.mass - 94.2) < 0.05 && I.rho === 7.85, JSON.stringify(I)));
await tool(page, 'Edge Flange'); await field(page, 'Flange length', 30); await build(page);
await tab(page, 'Features'); await tool(page, 'Hole Wizard');
const hwFields = await page.$$eval('.pform label', (ls) => ls.filter((l) => l.offsetParent).map((l) => (l.querySelector('span') || l).innerText.trim()));
check('Hole Wizard opens on a sheet-metal part (not "needs a body first")', () => ok(hwFields.includes('Type'), hwFields.join(',')));
await field(page, 'Type', 'Clearance for a bolt (ISO 273)'); await field(page, 'Bolt', 'M6'); await field(page, 'Pattern', 'Grid (columns × rows, centred on X, Y)');
await field(page, 'Pitch X', 60); await field(page, 'Pitch Y', 30); await field(page, 'Position X', -10); await field(page, 'Position Y', 0); await build(page);   /* typed: a new hole now starts at the plate centre */
let F = await feats(page);
const missChk = await page.$('#chkHoleMiss');
check('holes off the plate are flagged in the tree note and in Checks', () => ok(F.filter((x) => x.type === 'hole' && x.miss && /misses the body/.test(x.note)).length === 3 && !!missChk, JSON.stringify(F.filter((x) => x.type === 'hole'))));
/* undo the misplaced grid the way an engineer does: delete the four steps, place it on the plate */
for (let i = 0; i < 4; i++) { await page.locator('.pft li').last().locator('button[aria-label="Delete step"]').click(); await page.waitForTimeout(1500); }
await tool(page, 'Hole Wizard'); await field(page, 'Type', 'Clearance for a bolt (ISO 273)'); await field(page, 'Bolt', 'M6'); await field(page, 'Pattern', 'Grid (columns × rows, centred on X, Y)');
await field(page, 'Pitch X', 60); await field(page, 'Pitch Y', 30); await field(page, 'Position X', 40); await field(page, 'Position Y', 30); await build(page);
I = await info(page);
const vSheet = 12000 + Math.PI / 4 * (16 - 4) * 60 + 30 * 2 * 60 - 4 * Math.PI * 3.3 ** 2 * 2;
check(`bracket volume ${I && I.vol} = plate + bend + leg − 4 × Ø6.6 (${vSheet.toFixed(1)})`, () => ok(I && rel(I.vol, vSheet) < 1e-4, JSON.stringify(I)));
await tab(page, 'Sheet Metal'); await tool(page, 'Flat Pattern'); await page.waitForTimeout(1200);
const flat = await page.evaluate(() => ({ calc: (document.querySelector('.sm-f[data-flat]') || {}).dataset?.flat, origin: (document.querySelector('#smCalcOrigin') || {}).innerText || '', holes: (document.querySelector('#smHolesNote') || {}).innerText || '' }));
check('the flat calculator starts from the open part: 134.52 mm', () => ok(flat.calc === '134.52' && /open part/.test(flat.origin), JSON.stringify(flat)));
const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#sm-chain-dxf')]);
const dxf = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
check('the part flat DXF carries the 4 holes (layer HOLES, r 3.3)', () => ok((dxf.match(/\nCIRCLE\n/g) || []).length === 4 && /\nHOLES\n/.test(dxf) && /\n40\n3\.3\n/.test(dxf), dxf.slice(0, 300)));
await page.keyboard.press('Escape');
body = await runDfm(page, 'sheet');
check('DFM gets the sheet thickness, bend radius and each hole-to-bend distance', () => ok(body && body.process === 'sheet' && body.sheet && body.sheet.thickness_mm === 2 && body.sheet.bend_radius_mm === 2
  && body.holes.length === 4 && body.holes.every((x) => x.d === 6.6 && (x.center_to_bend_mm === 30 || x.center_to_bend_mm === 90)), JSON.stringify(body && { s: body.sheet, h: body.holes })));
check('no page error (sheet)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

/* ---------------- 3. weldment frame ---------------- */
page = await open();
await tab(page, 'Sketch'); await tool(page, 'Corner Rectangle'); await field(page, 'Width', 800); await field(page, 'Height', 600); await build(page);
await tab(page, 'Weldments'); await tool(page, 'Structural Member'); await field(page, 'Ends', 'Butt joints at shared corners (closed corners)'); await build(page);
I = await info(page);
check(`members along the rectangle, closed corners: ${I && I.vol} = 444 mm² × 2800 mm, steel`, () => ok(I && rel(I.vol, 444 * 2800) < 1e-6 && I.rho === 7.85 && I.size[0] === 840, JSON.stringify(I)));
await tool(page, 'Weld Bead'); await field(page, 'Corner X', 400); await field(page, 'Corner Y', 300); await build(page);
I = await info(page);
check(`the weld bead sits in the frame height: Z size ${I && I.size[2]} = 40, volume + ½·6²·40`, () => ok(I && Math.abs(I.size[2] - 40) < 1e-6 && rel(I.vol, 444 * 2800 + 720) < 1e-6, JSON.stringify(I)));
await tool(page, 'Cut List'); await page.waitForTimeout(1200);
const chat = await page.evaluate(() => document.body.innerText);
check('cut list: 840, 800, 600, 560 mm', () => ok(/840\.0 mm/.test(chat) && /800\.0 mm/.test(chat) && /600\.0 mm/.test(chat) && /560\.0 mm/.test(chat), 'cut list not found'));
body = await runDfm(page, 'weld');
check('DFM gets the fillet leg of the Weld Bead step (6 mm)', () => ok(body && body.fillet_leg_mm === 6 && body.material === 'steel', JSON.stringify(body && { leg: body.fillet_leg_mm, m: body.material })));
check('no page error (frame)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

/* ---------------- 4. molded housing ---------------- */
page = await open();
await tool(page, 'Box'); await field(page, 'Length X', 120); await field(page, 'Width Y', 80); await field(page, 'Height Z', 30); await build(page);
await tool(page, 'Shell'); await build(page);
await page.locator('button:visible').filter({ hasText: /^\s*Boss\s*$/ }).first().click(); await page.waitForTimeout(700);
await field(page, 'Boss outer diameter', 7); await field(page, 'Pilot hole diameter (0 = none)', 3); await field(page, 'Boss height', 18); await field(page, 'Hole depth', 10);
await field(page, 'Position X', 50); await field(page, 'Position Y', 30); await field(page, 'Stands on', 'A Z level (e.g. the floor inside a shell)'); await field(page, 'Z level', 2); await build(page);
I = await info(page);
const vShell = 120 * 80 * 30 - 116 * 76 * 28, vBoss = Math.PI * 3.5 ** 2 * 18 - Math.PI * 1.5 ** 2 * 10;
check(`a boss stands on the floor inside the shell: ${I && I.vol} = ${(vShell + vBoss).toFixed(1)}, height stays 30`, () => ok(I && rel(I.vol, vShell + vBoss) < 1e-4 && Math.abs(I.size[2] - 30) < 1e-6, JSON.stringify(I)));
await tool(page, 'Draft'); await field(page, 'Draft angle', 1); await build(page);
F = await feats(page);
check('a Draft after a Shell says the inside walls are not drafted', () => ok(F.some((x) => x.type === 'draft' && /inside walls of the earlier Shell are NOT drafted/.test(x.note)), JSON.stringify(F.map((x) => x.note))));
check('no page error (housing)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nmanual-test-21des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
