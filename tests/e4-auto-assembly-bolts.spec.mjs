/* E4 of 18 Dec 2026 (Tim solver): Auto Assembly bolts only acknowledged bolt holes.
 * Mock solver catalog only (page.route): /catalog/fastener answers ISO 273 clearance + ISO 4762
 * dims/lengths + nut/washer, /catalog/bolt-check answers no findings, and /catalog/hole is a trap
 * that would offer M24 for a big bore (the old guessing path) — it must never be called.
 * Brief 86-like: a simple Ø25 bore over a simple Ø25 hole gets no M24 bolt, only a needs_input
 * finding. Brief 91-like: clear M6 over tapped M6 with a thin grip gets the smallest standard
 * length covering grip + thread depth (never M6x0), and with no standard length long enough no
 * bolt at all. Brief 100-like: a hole pattern 5 mm wider per side than the pattern below leaves
 * holes not lined up with their offsets, and no "lined up" claim is made. A clear-over-clear
 * joint gets nut + washer, grip + nut/washer engagement, a weighed bolt (kernel volume x PMAT
 * steel density) in state and BOM, and the lined-up claim with its 0.2 mm tolerance. With the
 * catalog unreachable a declared clear+series hole is accepted but reported not_checked. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

/* ---- mock catalog ---- */
const calls = { fastener: [], hole: 0, boltCheck: [] };
let catalogDown = false, lengthsOverride = null;
const catalogFor = (M) => ({ size: M, pitch: 1,
  clearance: { fine: 6.4, medium: 6.6, coarse: 7.0 },
  socket_head: { dk: 10, k: 6, s: 5, lengths: lengthsOverride || [10, 12, 16, 20, 25, 30, 35, 40] },
  nut: { m: 5, s: 10 }, washer: { d1: 6.4, d2: 12, h: 1.6 } });

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  /* manual path (20 Dec): "catalog down" also takes away the Studio copy of the solver catalog
     (kernel/fastener-catalog.json), so case 6 keeps testing the no-catalog-at-all path */
  if (catalogDown) await page.route('**/kernel/fastener-catalog.json', (route) => route.fulfill({ status: 404, body: 'gone' }));
  await page.route('**/catalog/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/catalog/hole')) { calls.hole++;
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ matches: [{ size: 'M24' }] }) }); }
    if (catalogDown) return route.abort('connectionrefused');
    if (url.includes('/catalog/fastener')) {
      const M = decodeURIComponent((url.match(/size=([^&]+)/) || [])[1] || 'M6');
      calls.fastener.push(M);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(catalogFor(M)) });
    }
    if (url.includes('/catalog/bolt-check')) {
      calls.boltCheck.push(JSON.parse(route.request().postData() || '{}'));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ findings: [] }) });
    }
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
  });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
  return page;
}

const box = (L, W, H) => ({ id: 'b1', type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z: 0, op: 'add' } });
const simple = (D, x, y, H, id) => ({ id: id || 'h1', type: 'hole', p: { x, y, type: 'simple', D, depthMode: 'thru', depth: H } });
const clearM6 = (x, y, H, id) => ({ id: id || 'h1', type: 'hole',
  p: { x, y, type: 'clear', M: 'M6', series: 'medium', Dcat: 6.6, DcatKey: 'M6/medium', depthMode: 'thru', depth: H } });
const tapM6 = (x, y, depth, thru, id) => ({ id: id || 'h1', type: 'hole',
  p: { x, y, type: 'tap', M: 'M6', depthMode: thru ? 'thru' : 'blind', depth } });
const part = (name, features) => ({ name, material: 'aluminium', features });

async function runAuto(page, lower, upper) {
  await page.evaluate((lo) => { window.__idris.tools.startPart(JSON.parse(JSON.stringify(lo))); }, lower);
  await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 0; }, null, { timeout: 120000 });
  await page.evaluate((up) => { const I = window.__idris; I.asm.start(); I.asm.insert(JSON.parse(JSON.stringify(up))); }, upper);
  await page.waitForFunction(() => { const a = window.__idris.asm.state();
    return a && a.info && a.info.length === 2 && a.info.every((x) => x.ok); }, null, { timeout: 120000 });
  /* assyAuto refuses while a rebuild is busy; retry until its log exists */
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => window.__idris.asm.auto());
    const done = await page.evaluate(() => { const a = window.__idris.asm.state(); return !!(a && a.log && a.log.length); });
    if (done) break;
    await page.waitForTimeout(500);
  }
  return page.evaluate(() => { const I = window.__idris, a = I.asm.state();
    return { comps: a.comps.map((c) => ({ name: c.name, src: c.src, mass_g: c.mass_g != null ? c.mass_g : null })),
      mates: a.mates.map((m) => ({ M: m.M, L: m.L, grip: m.grip, engagement: m.engagement, required: m.required,
        bolt: m.bolt, mass_g: m.mass_g, series: m.series })),
      findings: a.findings.map((x) => ({ level: x.level, code: x.code || null, message: x.message })),
      log: a.log, alignment: a.alignment, boltMass_g: a.boltMass_g,
      info: (a.info||[]).map((x)=>({cid:x.cid,ok:x.ok,vol:x.vol,err:x.err||null})),
      bom: (I.tools.bomRows() || { rows: [] }).rows.map((r) => ({ name: r.name, qty: r.qty, mass: r.mass, material: r.material })) }; });
}
const boltsOf = (s) => s.comps.filter((c) => c.src === 'bolt');
const claimRe = /\d+ (hole\(s\) lined up|lubang sejajar dalam toleransi)/;

/* 1. brief 86-like: simple Ø25 bore over simple Ø25 hole -> no bolt, no M24 guess */
let page = await open();
let s = await runAuto(page,
  part('Base bore', [box(80, 80, 10), simple(25, 0, 0, 10)]),
  part('Top bore', [box(60, 60, 10), simple(25, 0, 0, 10)]));
check('86: no bolt is placed in a simple Ø25 bore', () =>
  ok(boltsOf(s).length === 0 && s.mates.length === 0, JSON.stringify(s.comps)));
check('86: needs_input finding names Ø25 and asks to declare clearance/tap', () =>
  ok(s.findings.some((x) => x.code === 'needs_input' && /Ø25/.test(x.message)
    && /(clearance|tapped|ulir)/.test(x.message)), JSON.stringify(s.findings)));
check('86: no M24 anywhere and the hole-guessing catalog route was never called', () =>
  ok(!/M24/.test(JSON.stringify([s.comps, s.mates, s.findings, s.log])) && calls.hole === 0,
    'hole calls=' + calls.hole + ' ' + JSON.stringify(s.log)));
await page.close();

/* 2. brief 91-like: clear M6 over tapped M6, thin grip 2 + thread depth 6 -> standard L10, weighed */
page = await open();
s = await runAuto(page,
  part('Base tap', [box(60, 60, 10), tapM6(0, 0, 6, false)]),
  part('Thin top', [box(50, 50, 2), clearM6(0, 0, 2)]));
check('91: bolt length is the smallest standard length >= grip+engagement (2+6 -> 10), never 0', () =>
  ok(s.mates.length === 1 && s.mates[0].grip === 2 && s.mates[0].engagement === 6
    && s.mates[0].L === 10 && boltsOf(s)[0].name === 'ISO 4762 M6×10', JSON.stringify(s.mates) + JSON.stringify(s.comps)));
check('91: bolt-check was asked with clamp 2 and bolt_length 10', () => {
  const q = calls.boltCheck[calls.boltCheck.length - 1];
  ok(q && q.clamp_mm === 2 && q.bolt_length_mm === 10 && q.series === 'medium', JSON.stringify(q));
});
check('91: bolt mass is measured (mate, total and BOM row all > 0 g, never 0 g)', () =>
  ok(s.mates[0].mass_g > 0 && s.boltMass_g > 0 && boltsOf(s)[0].mass_g > 0
    && s.bom.some((r) => /ISO 4762 M6×10/.test(r.name) && r.mass > 0)
    && !s.bom.some((r) => r.mass === 0), JSON.stringify(s.bom) + ' mate=' + JSON.stringify(s.mates)));
check('91: lined-up claim carries the 0.2 mm tolerance', () =>
  ok(s.alignment && s.alignment.claimed === true && s.alignment.tolerance === 0.2
    && s.log.some((t) => claimRe.test(t) && /0\.2 mm/.test(t)), JSON.stringify(s.log)));
await page.close();

/* 3. brief 91-like, no standard length long enough -> no bolt, needs_input */
lengthsOverride = [4, 5, 6];
page = await open();
s = await runAuto(page,
  part('Base tap', [box(60, 60, 10), tapM6(0, 0, 6, false)]),
  part('Thin top', [box(50, 50, 2), clearM6(0, 0, 2)]));
lengthsOverride = null;
check('91b: no standard length >= grip+engagement -> no bolt and no M6×0', () =>
  ok(boltsOf(s).length === 0 && s.mates.length === 1 && s.mates[0].L == null
    && !/×0\b/.test(JSON.stringify(s.comps)), JSON.stringify(s.comps) + JSON.stringify(s.mates)));
check('91b: needs_input finding states the required standard length', () =>
  ok(s.findings.some((x) => x.code === 'needs_input' && /(standard length|panjang standar)/.test(x.message)
    && /8/.test(x.message)), JSON.stringify(s.findings)));
await page.close();

/* 4. brief 100-like: upper pattern ±30, lower pattern ±35 (5 mm wider per side) -> not lined up */
page = await open();
const pat = (fn, xs, H) => xs.flatMap((x, i) => [-20, 20].map((y, j) => fn(x, y, H, 'h' + i + j)));
s = await runAuto(page,
  part('Base pattern', [box(110, 70, 10), ...pat((x, y, H, id) => tapM6(x, y, H, true, id), [-35, 35], 10)]),
  part('Top pattern', [box(100, 70, 10), ...pat(clearM6, [-30, 30], 10)]));
check('100: shifted pattern leaves 2 holes not lined up with 10 mm offsets', () =>
  ok(s.alignment && s.alignment.aligned === 2 && s.alignment.notAligned === 2
    && s.alignment.claimed === false
    && s.log.some((t) => /(2 hole\(s\) not lined up|2 lubang tidak segaris)/.test(t) && /10\.00 mm/.test(t)),
    JSON.stringify(s.alignment) + ' ' + JSON.stringify(s.log)));
check('100: no lined-up claim is made', () =>
  ok(!s.log.some((t) => claimRe.test(t)), JSON.stringify(s.log)));
check('100: only the 2 aligned clear/tap pairs got bolts', () =>
  ok(boltsOf(s).length === 2 && s.mates.filter((m) => m.bolt).length === 2, JSON.stringify(s.comps)));
await page.close();

/* 5. clear over clear: nut + washer, engagement = nut height + washer, L30 for grip 20 */
page = await open();
s = await runAuto(page,
  part('Base clear', [box(60, 60, 10), clearM6(0, 0, 10)]),
  part('Top clear', [box(50, 50, 10), clearM6(0, 0, 10)]));
check('clear/clear: grip 20 + nut 5 + washer 1.6 -> smallest standard L30, nut and washer placed', () =>
  ok(s.mates.length === 1 && Math.abs(s.mates[0].engagement - 6.6) < 1e-9 && s.mates[0].L === 30
    && s.comps.some((c) => c.src === 'nut') && s.comps.some((c) => c.src === 'washer'),
    JSON.stringify(s.mates) + JSON.stringify(s.comps)));
check('clear/clear: every BOM row mass is > 0 or unknown, never 0 g', () =>
  ok(s.bom.length >= 4 && s.bom.every((r) => r.mass == null || r.mass > 0)
    && s.bom.filter((r) => /ISO (4762|4032|7089)/.test(r.name)).every((r) => r.mass > 0),
    JSON.stringify(s.bom)+' info='+JSON.stringify(s.info)));
await page.close();

/* 6. catalog unreachable: declared clear+series accepted as not_checked, no bolt without dims */
catalogDown = true;
page = await open();
s = await runAuto(page,
  part('Base tap', [box(60, 60, 10), tapM6(0, 0, 6, false)]),
  part('Top clear', [box(50, 50, 10), clearM6(0, 0, 10)]));
catalogDown = false;
check('catalog down: ISO 273 match is not_checked and no bolt is placed', () =>
  ok(boltsOf(s).length === 0
    && s.findings.some((x) => x.code === 'not_checked' && /(not_checked|tidak terjangkau|could not be reached)/.test(x.message)),
    JSON.stringify(s.findings) + JSON.stringify(s.comps)));
check('no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
