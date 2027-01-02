/* Muse queue 2 Jan 2027, item 2 (drawing GD&T, full tolerancing), with the real mouse and keyboard in the drawing dialog.
 *  Old finding (28 Dec, design 69): frames sat in a block in a corner of the sheet, not on the geometry they control.
 *  TURUNAN (Muse 2 Jan, never tested by her before): plate 120 × 80 × 20, 4 × Ø6.6, Ø30; datums A bottom, B left,
 *  C front; position ⌀0.10 Ⓜ A|B|C on the 4 × Ø6.6 holes with a leader; flatness 0.05 on the top; perpendicularity
 *  ⌀0.08 A on the Ø30; Ra 3.2 on the top face; nothing lost in the SVG or the DXF.
 *  Her case asks flatness "datum A": a flatness zone has no datum (ISO 1101), so IDRIS says so and adds it without. */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, acceptDownloads: true }); page.setDefaultTimeout(120000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
await page.evaluate(async () => { const I = window.__idris; I.tools.startPart(); I.state.part.name = 'Plate 61';
  I.state.part.features.push({ id: 'b1', type: 'shape', p: { kind: 'box', L: 120, W: 80, H: 20, x: 0, y: 0, z: 0, op: 'add' } });
  for (const [x, y] of [[-45, -25], [45, -25], [45, 25], [-45, 25]]) I.state.part.features.push({ id: 'h' + x + y, type: 'hole', p: { x, y, type: 'simple', D: 6.6, depthMode: 'thru', depth: 20, pattern: 'one' } });
  I.state.part.features.push({ id: 'h30', type: 'hole', p: { x: 0, y: 0, type: 'simple', D: 30, depthMode: 'thru', depth: 20, pattern: 'one' } });
  I.tools.rebuildPart(true); });
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 1000; }, null, { timeout: 120000 });
const vol = await page.evaluate(() => window.__idris.partInfo().vol);
check(`design 61 plate 120×80×20 with 4×Ø6.6 and Ø30: ${vol.toFixed(1)} mm³`, () => ok(Math.abs(vol - (192000 - 4 * Math.PI * 3.3 * 3.3 * 20 - Math.PI * 225 * 20)) < 1, String(vol)));
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === 'Drawing').click());
await page.waitForTimeout(300);
const gbtn = page.locator('#xrib .xr-t', { hasText: /^GD&T$/ }).first(); await gbtn.click();
await page.waitForSelector('#drawdlg [data-do="gdtTol"]', { timeout: 120000 });
const msg = () => page.evaluate(() => [...document.querySelectorAll('#drawdlg .dr-addmsg')].map((x) => x.textContent).join(' | '));
const sel = async (k, v) => { await page.selectOption(`#drawdlg [data-k="${k}"]`, v); };
const typ = async (k, v) => { const el = page.locator(`#drawdlg [data-k="${k}"]`); await el.click(); await page.keyboard.press('Control+A'); await page.keyboard.type(v); };
const tick = async (k, on) => { const el = page.locator(`#drawdlg [data-k="${k}"]`); if ((await el.isChecked()) !== on) await el.click(); };
const click = async (d) => { await page.locator(`#drawdlg [data-do="${d}"]`).click(); await page.waitForTimeout(500); };
const has = await page.locator('#drawdlg [data-k="gon"]').count();
check('the tolerance frame has an "Applies to" choice (the feature it controls)', () => ok(has === 1, String(has)));
for (const [l, f] of [['A', '-Z'], ['B', '-X'], ['C', '-Y']]) { await sel('dlet', l); await sel('dface', f); await click('gdtDatum'); }
/* position ⌀0.10 Ⓜ A B C on the four Ø6.6 */
await sel('gsym', '⌖'); await typ('gval', '0.1'); await tick('gdia', true); await sel('gmod', 'Ⓜ'); await typ('gdat', 'A B C');
if (has) { const opts = await page.evaluate(() => [...document.querySelectorAll('#drawdlg [data-k="gon"] option')].map((o) => o.value + '=' + o.textContent)); console.log('GON', JSON.stringify(opts)); await sel('gon', 'h:6.6'); }
await click('gdtTol'); const m1 = await msg();
/* flatness 0.05 "datum A", as Muse wrote it: refused with the reason, then without the datum */
await sel('gsym', '▱'); await typ('gval', '0.05'); await tick('gdia', false); await sel('gmod', ''); await typ('gdat', 'A'); if (has) await sel('gon', '+Z');
await click('gdtTol'); const m2 = await msg();
await typ('gdat', ' '); await click('gdtTol'); const m3 = await msg();
/* perpendicularity ⌀0.08 A on the Ø30 */
await sel('gsym', '⊥'); await typ('gval', '0.08'); await tick('gdia', true); await typ('gdat', 'A'); if (has) await sel('gon', 'h:30');
await click('gdtTol'); const m4 = await msg();
/* Ra 3.2 on the top face */
const finHas = await page.locator('#drawdlg [data-k="gra"]').count();
if (finHas) { await typ('gra', '3.2'); await sel('gfinface', '+Z'); await click('gdtFinish'); }
const m5 = await msg();
console.log('MSGS', JSON.stringify([m1, m2, m3, m4, m5]));
await page.waitForTimeout(800);
const info = await page.evaluate(() => window.__idris.sheetInfo && window.__idris.sheetInfo());
const svg = await page.evaluate(() => { const s = document.querySelector('#drawdlg .draw-v svg'); return s ? s.outerHTML : ''; });
console.log('SHEET', JSON.stringify(info));
if (process.env.SHOT) { const el = page.locator('#drawdlg .draw-v'); await el.screenshot({ path: process.env.SHOT }).catch(() => {}); }
check('flatness with "datum A" is refused with the reason (a form tolerance takes no datum)', () => ok(/form tolerance \(flatness, circularity, cylindricity\) takes no datum/.test(m2), m2));
const att = (info && info.gdtAttached) || [];
const pos = att.find((q) => q.sym === '⌖'), fl = att.find((q) => q.sym === '▱'), pe = att.find((q) => q.sym === '⊥');
check('position ⌀0.100Ⓜ A B C is drawn next to the 4× Ø6.6 holes, with "4× Ø6.6" over it and a leader onto a hole', () => ok(pos && pos.what === '4× Ø6.6' && /4× Ø6\.6/.test(svg) && /⌀0\.100Ⓜ/.test(svg), JSON.stringify({ pos, att })));
check('flatness 0.050 is drawn on the top face with a leader', () => ok(fl && fl.on === '+Z' && /0\.050/.test(svg), JSON.stringify(fl)));
check('perpendicularity ⌀0.080 A is drawn on the Ø30 with a leader', () => ok(pe && pe.what === 'Ø30' && /⌀0\.080/.test(svg), JSON.stringify(pe)));
check('no frame is left in the corner block, and none is dropped', () => ok(info && info.block === 0 && !(info.gdtUnplaced || []).length && att.length === 3, JSON.stringify(info && { block: info.block, un: info.gdtUnplaced })));
check('every frame box is outside the views, and its leader tip is on its feature in a view', () => ok(att.length === 3 && att.every((q) => info.views.every((v) => !(q.box.x < v.x + v.w && q.box.x + q.box.w > v.x && q.box.y < v.y + v.h && q.box.y + q.box.h > v.y))
  && info.views.some((v) => q.tip[0] >= v.x - 1 && q.tip[0] <= v.x + v.w + 1 && q.tip[1] >= v.y - 1 && q.tip[1] <= v.y + v.h + 1)), JSON.stringify({ att, views: info && info.views })));
check('frames do not overlap each other', () => ok(att.every((a, i) => att.every((b, j) => i === j || !(a.box.x < b.box.x + b.box.w && a.box.x + a.box.w > b.box.x && a.box.y < b.box.y + b.box.h && a.box.y + a.box.h > b.box.y))), JSON.stringify(att.map((q) => q.box))));
check('Ra 3.2 on the top face is drawn with its symbol and a leader', () => ok(info && (info.finAttached || []).some((q) => q.ra === 3.2 && q.face === '+Z') && /Ra 3\.2/.test(svg), JSON.stringify(info && info.finAttached)));
check('datums A, B, C are flagged', () => ok(/>A</.test(svg) && />B</.test(svg) && />C</.test(svg), 'datum letters missing'));
/* DXF keeps the values */
const dxfBtn = page.locator('#drawdlg button', { hasText: /^Download DXF$/ }).first();
let dxf = '';
if (await dxfBtn.count()) { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), dxfBtn.click()]); dxf = readFileSync(await dl.path(), 'utf8'); }
console.log('DXF texts', JSON.stringify((dxf.match(/\n1\n[^\n]*/g) || []).filter((t) => /0\.1|0\.05|0\.08|Ra|Ø6|A|B|C/.test(t)).slice(0, 30)));
check('the DXF keeps 0.100, 0.050, 0.080, "4× Ø6.6" and Ra 3.2', () => ok(/0\.100/.test(dxf) && /0\.050/.test(dxf) && /0\.080/.test(dxf) && /6\.6/.test(dxf) && /Ra 3\.2/.test(dxf), 'dxf ' + dxf.length + ' bytes'));
console.log('page errors:', errs.length ? errs.slice(0, 5) : 'none');
const failed = results.filter((r) => !r[0]).length;
console.log(`muse-2jan-item2: ${results.length - failed}/${results.length} passed`);
await browser.close(); process.exit(failed ? 1 : 0);
