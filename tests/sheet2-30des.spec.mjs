/* 30 Dec 2026 retest, designs 67 (flat pattern) and 68 (weldment cut list): Sheet 2 opened with an empty or meaningless
 * broken-out view on top ("removed 0.0 mm³ … 0.0 mm²"), overflowed to the right, and the mouse wheel did not scroll it.
 * Proven here through the drawing workspace and its Sheet 2 button, with the real mouse wheel:
 *   - no broken-out view on a flat-pattern or cut-list sheet; the flat pattern / cut list is the content;
 *   - fitted: the whole sheet is inside the window (bottom of the title block visible), nothing wider than the dialog;
 *   - 1:1: the wheel over the sheet scrolls the dialog down until the bottom of the sheet is visible;
 *   - a plain block still gets its broken-out section (it removes material and meets a cut face). */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const idle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 300000 }); };

async function sheet2(name, features) {
  await page.evaluate(([n, fs]) => window.__idris.openPart({ id: 's2-' + n, name: n, material: 'steel', features: fs }), [name, features]); await idle();
  await page.evaluate(() => { document.querySelectorAll('.libdlg').forEach((d) => d.remove()); });
  await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((q) => q.textContent.trim() === 'Drawing').click());
  await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-t')].find((q) => q.textContent.trim().startsWith('Working Drawings')).click());
  await page.waitForFunction(() => { const x = document.querySelector('[data-do="sheet2"]'); return x && !x.disabled; }, null, { timeout: 120000 });
  await page.click('[data-do="sheet2"]');
  await page.waitForFunction(() => !!document.querySelector('#occtDrawing svg[data-sheet2]'), null, { timeout: 120000 });
  await page.waitForTimeout(300);
  return page.evaluate(() => {
    const d = document.querySelector('#occtDrawing'), sv = d.querySelector('svg'), dlg = d.closest('.lib-in'), r = sv.getBoundingClientRect(), dr = dlg.getBoundingClientRect();
    return { broken: !!sv.querySelector('[data-view="broken"]'), flat: !!sv.querySelector('[data-flat]'), cut: !!sv.querySelector('[data-cutlist]'), text: sv.textContent,
      fitBottom: r.bottom, fitRight: r.right, dlgBottom: dr.bottom, dlgRight: dr.right, vh: innerHeight, vw: innerWidth, dlgW: dlg.scrollWidth, dlgCW: dlg.clientWidth };
  });
}
async function wheelToBottom() {
  await page.click('[data-do="dwg-fit"]'); await page.waitForTimeout(200);       // 1:1
  const sv = await page.$('#occtDrawing svg'), b = await sv.boundingBox();
  const before = await page.evaluate(() => document.querySelector('#occtDrawing').closest('.lib-in').scrollTop);
  await page.mouse.move(Math.min(b.x + 200, 1300), Math.min(b.y + 200, 700));
  for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, 550); await page.waitForTimeout(80); }
  return page.evaluate((before) => { const dlg = document.querySelector('#occtDrawing').closest('.lib-in'), sv = dlg.querySelector('#occtDrawing svg'), r = sv.getBoundingClientRect();
    return { before, after: dlg.scrollTop, atEnd: dlg.scrollTop + dlg.clientHeight >= dlg.scrollHeight - 2, svgBottomVisible: r.bottom <= innerHeight + 1 && r.bottom > 0 }; }, before);
}

/* design 67: a sheet-metal part, flat pattern */
const sm = await page.evaluate(() => window.__idris.tools.featDefaults('smbase'));
const s67 = await sheet2('Flat67', [{ id: 'sm', type: 'smbase', p: sm }, { id: 'e1', type: 'smedge', p: { ...(await page.evaluate(() => window.__idris.tools.featDefaults('smedge'))), edge: 'x+', angle: '90' } }]);
check('flat-pattern sheet: no broken-out view and no "removed 0.0 mm³" text', () => ok(!s67.broken && !/removed 0\.0 mm/.test(s67.text), JSON.stringify({ broken: s67.broken, t: s67.text.slice(0, 200) })));
check('…the flat pattern is the content of the sheet', () => ok(s67.flat && /FLAT PATTERN/.test(s67.text), s67.text.slice(0, 200)));
check('…fitted: the bottom of the sheet is inside the window and nothing overflows the dialog to the right', () => ok(s67.fitBottom <= s67.vh && s67.fitRight <= s67.dlgRight + 1 && s67.dlgW <= s67.dlgCW + 1, JSON.stringify(s67)));
const w67 = await wheelToBottom();
check('…1:1: the real mouse wheel scrolls the dialog down to the bottom of the sheet', () => ok(w67.after > w67.before && w67.atEnd && w67.svgBottomVisible, JSON.stringify(w67)));

/* design 68: a weldment frame, cut list */
const ln = (id, a, b) => ({ id, t: 'line', a, b, c: 0 });
const s68 = await sheet2('Frame68', [{ id: 'fr', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 0, u: 0, v: 0, ents: [ln('b', [0, 0], [500, 0]), ln('r', [500, 0], [500, 300]), ln('t', [500, 300], [0, 300]), ln('l', [0, 300], [0, 0])], rels: [], dims: [] } },
  { id: 'm', type: 'member', p: { profile: 'SHS 40x40x3', trim: 'miter', op: 'add' } }]);
check('cut-list sheet: no broken-out view and no "removed … mm³; hatch … 0.0 mm²" text above the table', () => ok(!s68.broken && !/kernel removed/.test(s68.text), JSON.stringify({ broken: s68.broken, t: s68.text.slice(0, 200) })));
check('…the CUT LIST table is the content, with both lengths', () => ok(s68.cut && /CUT LIST/.test(s68.text) && /SHS 40x40x3/.test(s68.text), s68.text.slice(0, 300)));
check('…fitted: inside the window, no overflow to the right', () => ok(s68.fitBottom <= s68.vh && s68.fitRight <= s68.dlgRight + 1 && s68.dlgW <= s68.dlgCW + 1, JSON.stringify(s68)));
const w68 = await wheelToBottom();
check('…1:1: the real mouse wheel scrolls the dialog to the bottom of the sheet', () => ok(w68.after > w68.before && w68.atEnd && w68.svgBottomVisible, JSON.stringify(w68)));

/* a plain block keeps its broken-out section */
const sb = await sheet2('Block', [{ id: 'b', type: 'shape', p: { kind: 'box', L: 80, W: 60, H: 40, x: 0, y: 0, z: 0, op: 'add' } }]);
check('a solid block still gets its broken-out section (material removed, cut face met)', () => ok(sb.broken && /kernel removed [1-9]/.test(sb.text), sb.text.slice(0, 300)));

check('no page errors', () => ok(errs.length === 0, errs.slice(0, 3).join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`sheet2-30des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
