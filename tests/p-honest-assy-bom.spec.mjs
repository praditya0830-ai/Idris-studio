/* E8 (16 Dec 2026, Tim solver): the BOM has one row per unique part; qty only counts identical geometry.
 *
 * Briefs 85-92 showed different parts merged into one BOM line with qty = count. `bomRows()` now keys a row by
 * part name + material + geometry (features / generated code and parameters / configuration), so:
 *   1. two copies with the same name and identical geometry are one row with qty 2;
 *   2. two components with the same name but different geometry are two rows, qty 1 each;
 *   3. a differently named part with the same geometry is its own row, qty 1;
 *   4. the BOM dialog shows those rows.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-assy-bom.spec.mjs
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
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.asm, null, { timeout: 120000 });
await page.evaluate(() => {
  try { localStorage.clear(); } catch (e) { /* storage */ }
  document.body.classList.remove('at-home');
  const hm = document.querySelector('#home'); if (hm) hm.remove();
});

const box = (L) => [{ id: 'b1', type: 'shape', p: { kind: 'box', L, W: 20, H: 10, x: 0, y: 0, z: 0, op: 'add' } }];
const rows = await page.evaluate(({ featA, featB }) => {
  const I = window.__idris;
  const mk = (cid, name, features, material, t) => ({ cid, src: 'part', name, part: { name, material, features }, t, rz: 0 });
  I.state.assy2 = { id: 'a', name: 'BOM test', comps: [
    mk('c1', 'Part1', featA, 'aluminium', [0, 0, 0]),
    mk('c2', 'Part1', featB, 'aluminium', [100, 0, 0]),
    mk('c3', 'Part1', featA, 'aluminium', [200, 0, 0]),
    mk('c4', 'Cover', featA, 'aluminium', [0, 100, 0]),
    mk('c5', 'Part1', featA, 'steel', [300, 0, 0]),
  ], mates: [], findings: [], log: [], info: [
    { cid: 'c1', ok: true, vol: 8000, bounds: [[0, 0, 0], [40, 20, 10]] },
    { cid: 'c2', ok: true, vol: 10000, bounds: [[100, 0, 0], [150, 20, 10]] },
    { cid: 'c3', ok: true, vol: 8000, bounds: [[200, 0, 0], [240, 20, 10]] },
    { cid: 'c4', ok: true, vol: 8000, bounds: [[0, 100, 0], [40, 120, 10]] },
    { cid: 'c5', ok: true, vol: 8000, bounds: [[300, 0, 0], [340, 20, 10]] },
  ] };
  return I.tools.bomRows().rows.map((r) => ({ name: r.name, qty: r.qty, material: r.material }));
}, { featA: box(40), featB: box(50) });

console.log('\nBOM rows');
await check('identical copies are grouped with qty 2', () => {
  const r = rows.filter((x) => x.name === 'Part1' && x.material === 'Aluminium 6061-T6' && x.qty === 2);
  ok(r.length === 1, JSON.stringify(rows));
});
await check('same name but different geometry is a separate row with qty 1', () => {
  const p = rows.filter((x) => x.name === 'Part1' && x.material === 'Aluminium 6061-T6');
  ok(p.length === 2, JSON.stringify(rows));
  ok(p.every((x) => x.qty === 1 || x.qty === 2), JSON.stringify(p));
  ok(p.some((x) => x.qty === 1), 'no separate row for the 50 mm part: ' + JSON.stringify(p));
});
await check('a differently named part with the same geometry is its own row with qty 1', () => {
  const c = rows.filter((x) => x.name === 'Cover');
  ok(c.length === 1 && c[0].qty === 1, JSON.stringify(rows));
});
await check('a different material is not merged into the aluminium row', () => {
  const s = rows.filter((x) => x.name === 'Part1' && /steel/i.test(x.material));
  ok(s.length === 1 && s[0].qty === 1, JSON.stringify(rows));
});

/* the BOM dialog shows the same row count */
await page.evaluate(async () => {
  const I = window.__idris;
  /* the dialog is opened by the BOM tool */
  const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === 'Drawing');
  if (b) b.click();
});
await page.waitForTimeout(200);
await page.evaluate(() => { const t = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'BOM Table'); if (t) t.click(); });
await page.waitForTimeout(800);
let shown = null;
try { shown = await page.evaluate(() => { const d = document.querySelector('#bomdlg'); return d ? [...d.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => td.innerText.trim())) : null; }); } catch (e) { shown = null; }
await check('the BOM dialog lists one row per unique part with the right qty', () => {
  ok(shown && shown.length === rows.length, JSON.stringify({ shown, rows }));
  const qtyOf = (name) => shown.filter((r) => r[1] === name).map((r) => r[2]);
  ok(qtyOf('Cover').length === 1 && qtyOf('Cover')[0] === '1', JSON.stringify(shown));
  ok(qtyOf('Part1').includes('2'), JSON.stringify(shown));
});
await check('no page error at any point', () => ok(!errors.length, errors.join(' | ')));

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
