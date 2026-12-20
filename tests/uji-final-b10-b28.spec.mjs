/* Uji final 20 Dec 2026 (Tim solver): two GAGAL briefs, fixed.
 *  Brief 10 "A shaft Ø20 x 200 mm with a 6 x 6 mm keyway 40 mm long, 45 steel.": the keyway length 40 was read as its
 *  width, so keyway_width was a conflict 40/20 and the shaft was never built (its mass then blamed the catalog). Now
 *  the width is 6 (pass 6/20), the shaft builds, and the mass is C45 × kernel volume. A brief that names a keyway but
 *  no width gives not_checked, never a guessed width.
 *  Brief 28 "A floor plate 300 x 200 x 10 mm with a 10 mm deep, 100 x 60 mm pocket, R5 internal corners.": a Box with
 *  op Cut went into the judge's recipe as `push`, so no pocket was seen. Now it is a cut from the top: pocket_through
 *  conflict 10/10 before the kernel, and the mass row says the part is not built, not that the material is unknown. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
async function run(brief, part, wait) {
  const page = await browser.newPage(); const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && window.__idris.sanityLoaded && window.__idris.sanityLoaded().module, null, { timeout: 60000 });
  await page.evaluate((t) => window.__idris.exec.brief(t), brief);
  await page.evaluate((p) => window.__idris.tools.startPart(p), part);
  if (wait) await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0, null, { timeout: 120000 }).catch(() => {});
  else await page.waitForTimeout(6000);
  const r = await page.evaluate(() => ({ vol: (window.__idris.partInfo() || {}).vol || null, sanity: (window.__idris.exec.sanity() || []).map((x) => ({ id: x.id, state: x.state, m: x.measured, l: x.limit })),
    mass: (document.querySelector('[data-mass-check]') || {}).innerText || '' }));
  r.errors = errors; await page.close(); return r;
}
const shaft = { name: 'Shaft', material: 'C45', features: [{ id: 'c1', type: 'shape', p: { kind: 'cyl', D: 20, H: 200, x: 0, y: 0, z: 0, op: 'add' } }] };
const b10 = await run('A shaft Ø20 x 200 mm with a 6 x 6 mm keyway 40 mm long, 45 steel.', shaft, true);
const kw = b10.sanity.find((x) => x.id === 'sanity:keyway_width');
check('brief 10: keyway width read as 6 (not the 40 mm length): pass 6/20', () => ok(kw && kw.state === 'pass' && kw.m === 6 && kw.l === 20, JSON.stringify(kw)));
check('brief 10: the shaft is built and its mass is C45 × kernel volume (≈ 493 g)', () => ok(b10.vol > 0 && /49[0-9][.,]\d g · C45/.test(b10.mass), b10.mass));
const b10b = await run('A shaft Ø20 with a keyway 40 mm long, 45 steel.', shaft, true);
const kw2 = b10b.sanity.find((x) => x.id === 'sanity:keyway_width');
check('a keyway with no width written: not_checked, no guessed width', () => ok(kw2 && kw2.state === 'not_checked', JSON.stringify(kw2)));
const plate = { name: 'Plate', material: 'aluminium', features: [{ id: 'b1', type: 'shape', p: { kind: 'box', L: 300, W: 200, H: 10, x: 0, y: 0, z: 0, op: 'add' } },
  { id: 'b2', type: 'shape', p: { kind: 'box', L: 100, W: 60, H: 10, x: 0, y: 0, z: 0, op: 'cut' } }] };
const b28 = await run('A floor plate 300 x 200 x 10 mm with a 10 mm deep, 100 x 60 mm pocket, R5 internal corners.', plate, false);
const pt = b28.sanity.find((x) => x.id === 'sanity:pocket_through');
check('brief 28: Box op Cut is a pocket: pocket_through conflict 10/10 before the kernel', () => ok(pt && pt.state === 'conflict' && pt.m === 10 && pt.l === 10, JSON.stringify(pt)));
check('brief 28: the mass row says the part is not built, not that the material is missing', () => ok(/not built|belum dibangun/.test(b28.mass) && !/tidak ada di katalog/.test(b28.mass), b28.mass));
const okPocket = await run('A floor plate 300 x 200 x 10 mm with a 6 mm deep, 100 x 60 mm pocket.', { ...plate, features: [plate.features[0], { ...plate.features[1], p: { ...plate.features[1].p, H: 6, z: 4 } }] }, true);
const pt2 = okPocket.sanity.find((x) => x.id === 'sanity:pocket_through');
check('a 6 mm pocket from the top of a 10 mm plate: pass 6/10, and it builds', () => ok(pt2 && pt2.state === 'pass' && pt2.m === 6 && okPocket.vol > 0, JSON.stringify(pt2)));
check('no page error', () => ok(![b10, b10b, b28, okPocket].some((r) => r.errors.length), JSON.stringify([b10, b28].map((r) => r.errors))));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nuji-final-b10-b28: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
