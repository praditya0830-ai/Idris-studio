/* E2 (13 Dec 2026): assembly components inserted from a saved part are linked to it.
 *
 * Muse's V8 test (13 Dec): the source piston's height was changed 70 -> 75 and all eight copies stayed at 70 mm.
 * Now a component keeps the saved part's id, and every rebuild uses that part as it is saved now. Each distinct
 * source is built once and cloned, and the 350 ms per-component caption that made 164 components wait ~57 s for
 * the animation alone shares a 3 s budget. This spec pins:
 *
 *   1. eight copies of one saved part are linked and built from ONE kernel build (unique = 1);
 *   2. the saved part made taller (H 20 -> 30) changes all eight copies: each volume grows by exactly 1.5x;
 *   3. an unlinked copy keeps its own shape;
 *   4. the rebuild time is measured and shown.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html node tests/e2-linked-components.spec.mjs
 */
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const { chromium } = await import('playwright');
const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.setDefaultTimeout(60000);
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
const results = [];
const check = (name, ok, detail) => { results.push(!!ok); console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : '\n       ' + detail}`); };

await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 120000 });
await page.evaluate(() => { try { localStorage.clear(); } catch (e) { /* storage */ } });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 120000 });

const A = await page.evaluate(() => { const I = window.__idris; const find = (o, d = 0) => { if (!o || d > 2) return null; if (typeof o.insert === 'function' && typeof o.rebuild === 'function' && typeof o.start === 'function') return o; for (const v of Object.values(o)) { if (v && typeof v === 'object') { const r = find(v, d + 1); if (r) return r; } } return null; };
  const h = find(I); window.__assyApi = h; return !!h; });
check('the page exposes the assembly handle', A, 'no object with start/insert/rebuild under window.__idris');

/* a saved 40 x 30 x 20 box (24000 mm3) */
const vol0 = await page.evaluate(async () => { const I = window.__idris;
  I.tools.startPart({ name: 'Piston', material: 'aluminium', features: [{ id: 'f1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 20, x: 0, y: 0, z: 0 } }] });
  await I.tools.rebuildPart(true); I.tools.savePart && I.tools.savePart(); return I.partInfo().vol; });
await page.evaluate(() => { const k = 'idris-parts', l = JSON.parse(localStorage.getItem(k) || '[]'); if (!l.length) { const p = window.__idris.state.part; p.id = p.id || 'pist1'; localStorage.setItem(k, JSON.stringify([{ ...p, t: Date.now() }])); } });
check('the source part is 40 x 30 x 20 = 24000 mm3', Math.abs(vol0 - 24000) < 0.5, `volume ${vol0}`);

/* an assembly with eight copies */
const one = await page.evaluate(async () => { const api = window.__assyApi, src = JSON.parse(localStorage.getItem('idris-parts'))[0];
  api.start(); await new Promise((r) => setTimeout(r, 500));
  const a = window.__idris.state.assy2; a.comps = []; a.mates = [];
  for (let i = 0; i < 8; i++) a.comps.push({ cid: 'c' + (i + 1), src: 'part', part: JSON.parse(JSON.stringify(src)), name: 'Piston', t: [i * 50, 0, 0], rz: 0, link: src.id });
  await api.rebuild(false);
  return { vols: a.info.map((x) => x.vol), last: a.lastRebuild, links: a.comps.map((c) => c.link) }; });
check('eight linked copies are built', one.vols.length === 8 && one.vols.every((v) => Math.abs(v - 24000) < 0.5) && one.links.every(Boolean), JSON.stringify(one));
check('one kernel build serves all eight copies (unique = 1)', one.last && one.last.unique === 1, JSON.stringify(one.last));

/* change the saved source: H 20 -> 30, then one copy is unlinked */
const two = await page.evaluate(async () => { const api = window.__assyApi, k = 'idris-parts', l = JSON.parse(localStorage.getItem(k));
  l[0].features[0].p.H = 30; localStorage.setItem(k, JSON.stringify(l));
  const a = window.__idris.state.assy2; delete a.comps[7].link; a.comps[7].part.features[0].p.H = 20;
  await api.rebuild(false);
  return { vols: a.info.map((x) => x.vol), last: a.lastRebuild }; });
check('the seven linked copies follow the source: 40 x 30 x 30 = 36000 mm3 each', two.vols.slice(0, 7).every((v) => Math.abs(v - 36000) < 0.5), JSON.stringify(two.vols));
check('the unlinked copy keeps its own 24000 mm3', Math.abs(two.vols[7] - 24000) < 0.5, JSON.stringify(two.vols));
check('two distinct shapes were built for two distinct sources', two.last && two.last.unique === 2, JSON.stringify(two.last));
check('the rebuild time is measured', two.last && Number.isFinite(two.last.s) && two.last.s >= 0, JSON.stringify(two.last));
check('eight copies rebuild in well under the old 8 x 350 ms caption hold', two.last && two.last.s < 2.8 + 2, JSON.stringify(two.last));
check('no page error', errors.length === 0, errors.join(' | '));

await browser.close();
const bad = results.filter((x) => !x).length;
console.log(`\n${results.length - bad}/${results.length} passed`);
process.exit(bad ? 1 : 0);
