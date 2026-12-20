/* Manual path of 20 Dec 2026 (Arya: "Studio manual mengungguli SolidCraft"), Tim solver.
 * The manual test of 20 Dec, done the way a person does it: housing 120 × 80 × 20 with 4 × tapped M6 on a 100 × 60
 * pattern, then New component, cover 120 × 80 × 10 with 4 × M6 clearance (ISO 273 medium) on the same pattern.
 * Mock solver catalog (page.route): /catalog/fastener answers the solver's own numbers (from kernel/fastener-catalog.json),
 * /catalog/bolt-check answers no findings; "down" aborts every catalog call.
 * Checks:
 *  2. with the engine unreachable, the Hole Wizard still makes the ISO 273 M6 medium hole Ø6.6 and the tap drill Ø5.0
 *     from the Studio copy of the solver catalog (volume measured by the kernel), and says which copy it used;
 *     with the engine answering a different number, the engine's number is used and the difference is recorded;
 *  1. New component keeps the cover a separate component (2 bodies, not fused), sitting on the housing (z = 20),
 *     each with its mass, and the total mass is their sum;
 *  3. Auto Assembly puts 4 × ISO 4762 M6 in (length = smallest standard ≥ grip + engagement), the total mass is more
 *     than housing + cover, and the BOM lists housing, cover and 4 bolts;
 *  4. Checks say pass for holes lined up, bolts and total mass, labelled measured (Studio kernel); a cover pattern
 *     105 × 60 fails "holes lined up", and a housing pattern moved 5 mm fails it too (the cover would have to sit
 *     5 mm off the housing outline);
 *  5. Undo reverts the last feature change; changing the cover 10 → 12 mm re-runs Auto Assembly on reopening the
 *     assembly: the cover top and the bolt length follow and the mass goes up;
 *  6. a picked top face of the housing places the cover on it, centred, with no Z typed;
 *  7. Shop files downloads the STEP, a BOM CSV with housing, cover and the bolts, and one drawing per part.
 * v2 (same day): the Hole Wizard makes a 2 × 2 grid 100 × 60 in one dialog (4 holes at ±50, ±30); without expected
 * values the Checks show sanity rows and a not_checked contract and no overall pass; with the engineer's expected values
 * (M6 × 4, 100 × 60, housing 4 × Ø5.0, cover 4 × Ø6.6) every contract row is judged on kernel-measured holes and the
 * overall is pass; the bolt length is reported with its working; each component shows its material. */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const CATALOG = JSON.parse(readFileSync(new URL('../kernel/fastener-catalog.json', import.meta.url), 'utf8'));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, t = 0.5) => typeof a === 'number' && Math.abs(a - b) <= t;

async function open(mode = 'up', override = null) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  page.setDefaultTimeout(60000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  const calls = { fastener: 0, boltCheck: 0 }; page.__calls = calls;
  await page.route('**/catalog/**', async (route) => {
    const url = route.request().url();
    if (mode === 'down') return route.abort('connectionrefused');
    if (url.includes('/catalog/fastener')) { calls.fastener++;
      const M = decodeURIComponent((url.match(/size=([^&]+)/) || [])[1] || 'M6'), body = JSON.parse(JSON.stringify(CATALOG.sizes[M] || {}));
      if (override) override(body);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, ...body }) }); }
    if (url.includes('/catalog/bolt-check')) { calls.boltCheck++; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ findings: [] }) }); }
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!window.__idris.manual, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
  return page;
}
const box = (L, W, H) => ({ id: 'b1', type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z: 0, op: 'add' } });
const pattern = (make, px, py, dx = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy], i) => make(dx + sx * px / 2, sy * py / 2, 'h' + (i + 1)));
const tapM6 = (x, y, id) => ({ id, type: 'hole', p: { x, y, type: 'tap', M: 'M6', depthMode: 'blind', depth: 12 } });
const clearM6 = (x, y, id) => ({ id, type: 'hole', p: { x, y, type: 'clear', M: 'M6', series: 'medium', depthMode: 'thru', depth: 10 } });
const waitPart = (page) => page.waitForFunction(() => { const i = window.__idris.partInfo(); const p = window.__idris.manual.part(); return i && i.vol > 0 && p && !p.features.some((f) => f.err); }, null, { timeout: 120000 });
const waitAsm = (page, n) => page.waitForFunction((k) => { const a = window.__idris.asm.state(); return a && a.info && a.info.length >= k && a.info.every((x) => x.ok); }, n, { timeout: 120000 });
async function buildPart(page, name, features) {
  await page.evaluate(([nm, fs]) => window.__idris.tools.startPart({ name: nm, material: 'aluminium', features: fs }), [name, features]);
  await waitPart(page);
}
async function auto(page) {
  for (let i = 0; i < 60; i++) {
    await page.evaluate(() => window.__idris.asm.auto());
    if (await page.evaluate(() => { const a = window.__idris.asm.state(); return !!(a && a.alignment); })) break;
    await page.waitForTimeout(500);
  }
  await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.alignment && a.info && a.info.every((x) => x.ok); }, null, { timeout: 120000 });
}
/* the manual flow: housing, New component (button), cover, Add to assembly (button), Auto Assembly */
async function housingAndCover(page, housingHoles, coverHoles) {
  await buildPart(page, 'Housing', [box(120, 80, 20), ...housingHoles]);
  await page.click('#newCompBtn');
  await page.waitForFunction(() => { const p = window.__idris.manual.part(); return p && p.forAssy && !p.features.length; });
  await page.evaluate((fs) => { const p = window.__idris.manual.part(); p.name = 'Cover'; p.material = 'aluminium'; p.features = fs; return window.__idris.rebuild(); }, [box(120, 80, 10), ...coverHoles]);
  await waitPart(page);
  await page.click('#finishCompBtn');
  await waitAsm(page, 2);
}
const volBox = (L, W, H) => L * W * H, cyl = (d, h) => Math.PI * d * d / 4 * h;

/* ---- 2. local catalog ---- */
{
  console.log('\n2. Hole Wizard with the engine unreachable');
  const page = await open('down');
  await buildPart(page, 'Plate', [box(120, 80, 10), clearM6(0, 0, 'h1')]);
  const r = await page.evaluate(() => ({ vol: window.__idris.partInfo().vol, note: window.__idris.manual.part().features[1].note, src: window.__idris.manual.catSrc('M6') }));
  check('ISO 273 M6 medium = Ø6.6 with no engine (kernel volume)', () => ok(near(r.vol, volBox(120, 80, 10) - cyl(6.6, 10), 1), `vol ${r.vol} vs ${volBox(120, 80, 10) - cyl(6.6, 10)}`));
  check('the hole says it used the Studio copy of the solver catalog', () => ok(r.src === 'studio' && /Studio copy|salinan katalog solver/.test(r.note), JSON.stringify(r)));
  await buildPart(page, 'Tapped', [box(120, 80, 10), { id: 'h1', type: 'hole', p: { x: 0, y: 0, type: 'tap', M: 'M6', depthMode: 'thru', depth: 10 } }]);
  const t = await page.evaluate(() => window.__idris.partInfo().vol);
  check('tap M6 drill = Ø5.0', () => ok(near(t, volBox(120, 80, 10) - cyl(5.0, 10), 1), `vol ${t}`));
  check('no page error (offline)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
  await page.close();
  const p2 = await open('up', (b) => { b.clearance.medium = 6.7; });
  await buildPart(p2, 'Plate', [box(120, 80, 10), clearM6(0, 0, 'h1')]);
  const r2 = await p2.evaluate(() => ({ vol: window.__idris.partInfo().vol, src: window.__idris.manual.catSrc('M6'), diff: window.__idris.manual.catDiff('M6'), chat: document.body.innerText }));
  check('engine answers 6.7: the engine number is used (Ø6.7 in the kernel)', () => ok(r2.src === 'solver' && near(r2.vol, volBox(120, 80, 10) - cyl(6.7, 10), 1), JSON.stringify({ vol: r2.vol, src: r2.src })));
  check('the difference is recorded and said, not overwritten silently', () => ok(r2.diff && r2.diff.some((d) => d.key === 'clearance.medium' && d.solver === 6.7 && d.studio === 6.6) && /differ|berbeda/.test(r2.chat), JSON.stringify(r2.diff)));
  await p2.close();
  console.log('\n2b. Hole Wizard grid in one dialog');
  const p3 = await open('down');
  await buildPart(p3, 'Housing', [box(120, 80, 20)]);
  await p3.locator('button', { hasText: 'Hole Wizard' }).first().click();
  await p3.selectOption('[data-k="type"]', 'tap');
  await p3.selectOption('[data-k="M"]', 'M6');
  await p3.selectOption('[data-k="depthMode"]', 'value');
  await p3.fill('[data-k="depth"]', '12');
  await p3.selectOption('[data-k="pattern"]', 'grid');
  for (const [k, v] of [['nx', '2'], ['ny', '2'], ['px', '100'], ['py', '60'], ['x', '0'], ['y', '0']]) await p3.fill(`[data-k="${k}"]`, v);
  await p3.locator('button', { hasText: /Add & build|Tambah & bangun/ }).first().click();
  await p3.waitForFunction(() => window.__idris.manual.part().features.length === 5);
  await waitPart(p3);
  const g = await p3.evaluate(() => ({ holes: window.__idris.manual.part().features.filter((f) => f.type === 'hole').map((f) => [f.p.x, f.p.y, f.p.type, f.p.M, f.p.pattern]), vol: window.__idris.partInfo().vol }));
  check('one dialog, grid 2 × 2 pitch 100 × 60 → 4 hole steps at (±50, ±30)', () => ok(g.holes.length === 4 && [[-50, -30], [50, -30], [-50, 30], [50, 30]].every(([x, y]) => g.holes.some((q) => q[0] === x && q[1] === y && q[2] === 'tap' && q[3] === 'M6' && q[4] === undefined)), JSON.stringify(g.holes)));
  check('the 4 tap drills are Ø5.0 × 12 in the kernel volume', () => ok(near(g.vol, volBox(120, 80, 20) - 4 * cyl(5.0, 12), 2), `vol ${g.vol}`));
  await p3.close();
}

/* ---- 1, 3, 4, 6, 7: the manual test ---- */
{
  console.log('\n1/3/4/6/7. Housing + cover, New component, Auto Assembly');
  const page = await open('up');
  await housingAndCover(page, pattern(tapM6, 100, 60), pattern(clearM6, 100, 60));
  const s1 = await page.evaluate(() => { const a = window.__idris.asm.state(), m = window.__idris.manual.mass();
    return { comps: a.comps.map((c) => ({ name: c.name, src: c.src, z: c.t[2] })), info: a.info.length, mass: m && m.rows.map((r) => ({ n: r.c.name, g: r.g })), total: m && m.total }; });
  check('two separate components, not one fused body', () => ok(s1.comps.filter((c) => c.src === 'part').length === 2 && s1.info === 2, JSON.stringify(s1.comps)));
  check('the cover sits on the housing (z = 20, no Z typed)', () => ok(near(s1.comps[1].z, 20, 0.01), JSON.stringify(s1.comps)));
  const hm = (2.70 / 1000) * (volBox(120, 80, 20) - 4 * cyl(5.0, 12)), cm = (2.70 / 1000) * (volBox(120, 80, 10) - 4 * cyl(6.6, 10));
  check('each component has its mass and the total is their sum', () => ok(s1.mass.length === 2 && s1.mass.every((r) => r.g > 0) && near(s1.total, s1.mass[0].g + s1.mass[1].g, 0.01), JSON.stringify(s1.mass)));
  check(`masses match the kernel volumes × aluminium density (housing ≈ ${hm.toFixed(1)} g, cover ≈ ${cm.toFixed(1)} g)`, () => ok(near(s1.mass[0].g, hm, 2) && near(s1.mass[1].g, cm, 2), JSON.stringify(s1.mass)));
  await auto(page);
  const s2 = await page.evaluate(() => { const I = window.__idris, a = I.asm.state(), m = I.manual.mass();
    return { bolts: a.comps.filter((c) => c.src === 'bolt').map((c) => c.name), mates: a.mates.map((x) => ({ L: x.L, grip: x.grip, eng: x.engagement })), total: m.total,
      checks: I.manual.checks(), ck: [...document.querySelectorAll('[data-manual-check]')].map((li) => [li.dataset.manualCheck, li.dataset.state, li.title]) }; });
  check('4 × ISO 4762 M6 placed', () => ok(s2.bolts.length === 4 && s2.bolts.every((n) => /ISO 4762 M6×\d+/.test(n)), JSON.stringify(s2.bolts)));
  check('bolt length = smallest standard ≥ grip + engagement (10 + 12 = 22 → 25)', () => ok(s2.mates.every((x) => x.L === 25 && near(x.grip + x.eng, 22, 0.01)), JSON.stringify(s2.mates)));
  check('total mass > housing + cover', () => ok(s2.total > s1.total + 1, `${s2.total} vs ${s1.total}`));
  check('Checks: holes lined up, bolts and total mass pass, measured (Studio kernel)', () => ok(['align', 'bolts', 'mass'].every((k) => s2.ck.some(([id, st, src]) => id === k && st === 'pass' && /measured \(Studio kernel\)/.test(src))), JSON.stringify(s2.ck)));
  const v2a = await page.evaluate(() => ({ all: window.__idris.manual.all(), log: window.__idris.asm.state().log, mats: [...document.querySelectorAll('[data-comp-material]')].map((e) => e.textContent) }));
  check('no expected values: contract not_checked and no overall pass', () => ok(v2a.all.rows.some((r) => r.kind === 'contract' && r.state === 'not_checked') && v2a.all.overall.state === 'not_checked', JSON.stringify(v2a.all.overall)));
  check('bolt length reported with its working (grip 10 + engagement 12 = 22 → M6×25)', () => ok(v2a.log.some((t) => /4 × M6.*grip 10(\.0+)? mm.*engagement 12(\.0+)? mm.*= 22(\.0+)? mm.*M6×25/.test(t)), JSON.stringify(v2a.log)));
  check('each component shows its material', () => ok(v2a.mats.length >= 2 && v2a.mats.slice(0, 2).every((t) => /alumin|6061/i.test(t)), JSON.stringify(v2a.mats)));
  await page.evaluate(() => { const a = window.__idris.asm.state(), hc = a.comps.find((c) => c.name === 'Housing').cid, cc = a.comps.find((c) => c.name === 'Cover').cid;
    return window.__idris.manual.setExpect({ M: 'M6', bolts: 4, px: 100, py: 60, parts: { [hc]: { count: 4, d: 5 }, [cc]: { count: 4, d: 6.6 } } }); });
  const v2b = await page.evaluate(() => ({ all: window.__idris.manual.all(), dom: [...document.querySelectorAll('[data-manual-check]')].map((li) => [li.dataset.manualCheck, li.dataset.state]) }));
  check('expected values entered: holes, pattern and bolts judged on kernel-measured geometry, all pass', () => ok(v2b.all.rows.filter((r) => r.kind === 'contract').length === 5 && v2b.all.rows.filter((r) => r.kind === 'contract').every((r) => r.state === 'pass' && /measured \(Studio kernel\) vs given/.test(r.source)), JSON.stringify(v2b.all.rows)));
  check('overall pass only now, and it is in the Checks bar', () => ok(v2b.all.overall.state === 'pass' && v2b.dom.some(([id, st]) => id === 'overall' && st === 'pass'), JSON.stringify(v2b.dom)));
  /* 6: pick the top face of the housing, move the cover away, place it back */
  const placed = await page.evaluate(async () => {
    const I = window.__idris, a = I.asm.state(), v = I.viewer, cover = a.comps.find((c) => c.name === 'Cover'), hi = a.viewCids.indexOf(a.comps[0].cid), T = v.parts[hi].tris;
    let top = -Infinity; for (let o = 1; o < T.length; o += 3) top = Math.max(top, T[o]);
    let tri = -1; for (let t = 0; t < T.length / 9 && tri < 0; t++) { const o = t * 9; if ([1, 4, 7].every((k) => Math.abs(T[o + k] - top) < 1e-4)) tri = t; }
    cover.t = [30, -15, 55]; await I.asm.rebuild(false);
    v.setFaceSel(hi, tri);
    await I.manual.placeOnFace(cover.cid);
    return cover.t; });
  check('a picked top face places the cover on it, centred (0, 0, 20), no Z typed', () => ok(near(placed[0], 0, 0.01) && near(placed[1], 0, 0.01) && near(placed[2], 20, 0.01), JSON.stringify(placed)));
  /* 7: shop files */
  await auto(page);
  const dl = [];
  page.on('download', (d) => dl.push(d));
  await page.click('#assyShop');
  await page.waitForTimeout(9000);
  const names = dl.map((d) => d.suggestedFilename());
  const csvD = dl.find((d) => /_bom\.csv$/.test(d.suggestedFilename())), csv = csvD ? readFileSync(await csvD.path(), 'utf8') : '';
  const stepD = dl.find((d) => /\.step$/.test(d.suggestedFilename())), step = stepD ? readFileSync(await stepD.path(), 'utf8') : '';
  check('Shop files: STEP and BOM CSV downloaded in one click', () => ok(stepD && csvD, JSON.stringify(names)));
  const dws = dl.filter((d) => /_drawing\.svg$/.test(d.suggestedFilename()));
  const svg0 = dws[0] ? readFileSync(await dws[0].path(), 'utf8') : '';
  check('and one drawing per part (Housing, Cover) in the same click', () => ok(dws.length === 2 && /<svg/.test(svg0), JSON.stringify(names)));
  check('BOM CSV lists Housing, Cover and 4 × ISO 4762 M6', () => ok(/Housing/.test(csv) && /Cover/.test(csv) && /ISO 4762 M6×25",4/.test(csv), csv));
  check('STEP holds the two components and the bolts', () => ok(/Housing/.test(step) && /Cover/.test(step) && (step.match(/ISO 4762 M6/g) || []).length >= 1, `${step.length} bytes`));
  check('no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));

  /* 5: undo, then a thicker cover re-runs Auto Assembly */
  const asmId = await page.evaluate(() => window.__idris.asm.state().id);
  const coverId = await page.evaluate(() => window.__idris.asm.state().comps.find((c) => c.name === 'Cover').link);
  const before = await page.evaluate(() => ({ mass: window.__idris.manual.mass().total, L: window.__idris.asm.state().mates[0].L }));
  await page.evaluate((id) => { const sp = JSON.parse(localStorage.getItem('idris-parts')).find((x) => x.id === id); window.__idris.tools.startPart(sp); }, coverId);
  await waitPart(page);
  const v10 = await page.evaluate(() => window.__idris.partInfo().vol);
  await page.evaluate(() => { window.__idris.manual.part().features[0].p.H = 12; return window.__idris.rebuild(); });
  await waitPart(page);
  const v12 = await page.evaluate(() => window.__idris.partInfo().vol);
  const canUndo = await page.evaluate(() => window.__idris.manual.canUndo() && !document.getElementById('partUndoBtn').disabled);
  check('Undo is offered after the change (button enabled)', () => ok(canUndo, 'undo button disabled'));
  await page.click('#partUndoBtn');
  await page.waitForFunction(() => window.__idris.manual.part().features[0].p.H === 10);
  await waitPart(page);
  const vu = await page.evaluate(() => window.__idris.partInfo().vol);
  check('Undo puts the cover back to 10 mm (volume back)', () => ok(near(vu, v10, 1) && v12 > v10 + 1000, `10: ${v10}, 12: ${v12}, undo: ${vu}`));
  await page.evaluate(() => { window.__idris.manual.part().features[0].p.H = 12; return window.__idris.rebuild(); });
  await waitPart(page);
  await page.evaluate(() => window.__idris.manual.leavePart());
  await page.evaluate((id) => window.__idris.manual.openAssy(id), asmId);
  await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.mates.length === 4 && a.mates.every((m) => m.L) && a.alignment && a.info.every((x) => x.ok) && Math.abs(a.mates[0].grip - 12) < 0.01; }, null, { timeout: 120000 });
  const after = await page.evaluate(() => ({ mass: window.__idris.manual.mass().total, L: window.__idris.asm.state().mates[0].L, grip: window.__idris.asm.state().mates[0].grip, top: window.__idris.asm.state().mates[0].z }));
  check('cover 10 → 12: Auto Assembly ran again, grip 12, bolt 12 + 12 = 24 → M6×25, bolt head on the new top (z = 32)', () => ok(near(after.grip, 12, 0.01) && after.L === 25 && near(after.top, 32, 0.01), JSON.stringify(after)));
  check('cover 10 → 12: total mass goes up', () => ok(after.mass > before.mass + 10, `${before.mass} → ${after.mass}`));
  await page.close();
}

/* ---- 3 offline: bolts from the Studio copy, but the solver bolt check did not answer, so Bolts is not green ---- */
{
  console.log('\n3. Auto Assembly with the engine unreachable');
  const page = await open('down');
  await housingAndCover(page, pattern(tapM6, 100, 60), pattern(clearM6, 100, 60));
  await auto(page);
  const s = await page.evaluate(() => ({ bolts: window.__idris.asm.state().comps.filter((c) => c.src === 'bolt').length, checks: window.__idris.manual.checks(), src: window.__idris.manual.catSrc('M6') }));
  check('engine down: 4 bolts from the Studio copy of the solver catalog', () => ok(s.bolts === 4 && s.src === 'studio', JSON.stringify(s)));
  check('engine down: Bolts is not_checked (the solver bolt check did not answer), never pass', () => ok(s.checks.find((r) => r.id === 'bolts').state === 'not_checked', JSON.stringify(s.checks)));
  check('no page error (offline assembly)', () => ok(!page.__errors.length, page.__errors.join(' | ')));
  await page.close();
}

/* ---- 4: patterns that do not match fail "holes lined up" ---- */
{
  console.log('\n4. Hole patterns that do not match');
  const page = await open('up');
  await housingAndCover(page, pattern(tapM6, 100, 60), pattern(clearM6, 105, 60));
  await auto(page);
  const c1 = await page.evaluate(() => window.__idris.manual.checks());
  check('cover pattern 105 × 60 over 100 × 60: holes lined up = fail, not green', () => ok(c1.find((r) => r.id === 'align').state === 'fail', JSON.stringify(c1)));
  await page.evaluate(() => { const a = window.__idris.asm.state(), cc = a.comps.find((c) => c.name === 'Cover').cid; return window.__idris.manual.setExpect({ M: 'M6', bolts: 4, px: 100, py: 60, parts: { [cc]: { count: 4, d: 6.6 } } }); });
  const c1b = await page.evaluate(() => window.__idris.manual.all());
  check('…and with expected 100 × 60 the cover pattern row fails (measured 105 × 60), overall fail', () => ok(c1b.rows.some((r) => /^pattern:/.test(r.id) && r.state === 'fail' && /105/.test(r.text)) && c1b.overall.state === 'fail', JSON.stringify(c1b)));
  await page.close();
  const p2 = await open('up');
  await housingAndCover(p2, pattern(tapM6, 100, 60, 5), pattern(clearM6, 100, 60));
  await auto(p2);
  const c2 = await p2.evaluate(() => ({ checks: window.__idris.manual.checks(), cover: window.__idris.asm.state().comps.find((c) => c.name === 'Cover').t }));
  await p2.evaluate(() => { const a = window.__idris.asm.state(), hc = a.comps.find((c) => c.name === 'Housing').cid, cc = a.comps.find((c) => c.name === 'Cover').cid; return window.__idris.manual.setExpect({ M: 'M6', bolts: 4, px: 100, py: 60, parts: { [hc]: { count: 4, d: 5 }, [cc]: { count: 4, d: 6.6 } } }); });
  const c2b = await p2.evaluate(() => window.__idris.manual.all());
  check('moved 5 mm with expected values met hole by hole: overall still fail (sanity: not lined up with the outline)', () => ok(c2b.overall.state === 'fail', JSON.stringify(c2b.overall)));
  check('housing pattern moved 5 mm: holes line up only with the cover 5 mm off the outline → fail', () => ok(c2.checks.find((r) => r.id === 'align').state === 'fail' && /5(\.0+)? mm/.test(c2.checks.find((r) => r.id === 'align').text), JSON.stringify(c2)));
  await p2.close();
}

await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nmanual-asm: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
