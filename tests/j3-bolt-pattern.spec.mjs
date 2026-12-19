/* J3 of 20 Dec 2026 (Tim solver, brief 86 follow-up): the correct bolt pattern still gets bolts.
 * E4 (#154) stopped Auto Assembly inventing bolts for unacknowledged holes (brief 86: "0 baut
 * terpasang" for a Ø25 bore). This spec proves the other side: a housing + cover, both
 * 120x80, with 4x M6 clearance Ø6.6 (ISO 273 medium) in the cover over 4x tapped M6 in the
 * housing, pattern 100x60 aligned, no shaft bore, installs exactly 4 ISO 4762 M6 bolts of the
 * smallest standard length >= grip + engagement, with measured mass > 0. Separately, a simple
 * Ø25 bore over a simple Ø25 hole still gets no bolt and no guessed M24.
 * Mock solver catalog only (page.route), same harness as e4-auto-assembly-bolts.spec.mjs:
 * /catalog/fastener answers ISO 273 clearance + ISO 4762 dims/lengths + nut/washer,
 * /catalog/bolt-check answers no findings, /catalog/hole is a trap offering M24 and must
 * never be called. No live Claude, no live solver. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

/* ---- mock catalog (same values as the E4 spec) ---- */
const calls = { fastener: [], hole: 0, boltCheck: [] };
const catalogFor = (M) => ({ size: M, pitch: 1,
  clearance: { fine: 6.4, medium: 6.6, coarse: 7.0 },
  socket_head: { dk: 10, k: 6, s: 5, lengths: [10, 12, 16, 20, 25, 30, 35, 40] },
  nut: { m: 5, s: 10 }, washer: { d1: 6.4, d2: 12, h: 1.6 } });

async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(30000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  await page.route('**/catalog/**', async (route) => {
    const url = route.request().url();
    if (url.includes('/catalog/hole')) { calls.hole++;
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ matches: [{ size: 'M24' }] }) }); }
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
/* pattern 100x60: x = ±50, y = ±30 */
const PAT = [[-50, -30], [-50, 30], [50, -30], [50, 30]];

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
        bolt: m.bolt, mass_g: m.mass_g, series: m.series, x: m.x, y: m.y, offset: m.offset })),
      findings: a.findings.map((x) => ({ level: x.level, code: x.code || null, message: x.message })),
      log: a.log, alignment: a.alignment, boltMass_g: a.boltMass_g,
      info: (a.info || []).map((x) => ({ cid: x.cid, ok: x.ok, vol: x.vol, err: x.err || null })),
      bom: (I.tools.bomRows() || { rows: [] }).rows.map((r) => ({ name: r.name, qty: r.qty, mass: r.mass, material: r.material })) }; });
}
const boltsOf = (s) => s.comps.filter((c) => c.src === 'bolt');

/* 1. correct case: housing 120x80x20, tap M6 depth 12 blind, pattern 100x60;
 *    cover 120x80x10, clear M6 Ø6.6 medium thru, same pattern, no shaft bore.
 *    grip 10 + engagement 12 = 22 -> smallest standard length 25 (ISO 4762 M6x25). */
let page = await open();
let s = await runAuto(page,
  part('Housing', [box(120, 80, 20), ...PAT.map(([x, y], i) => tapM6(x, y, 12, false, 't' + i))]),
  part('Cover', [box(120, 80, 10), ...PAT.map(([x, y], i) => clearM6(x, y, 10, 'c' + i))]));
console.log('EVIDENCE correct-case ' + JSON.stringify(s, null, 1));
check('J3: exactly 4 bolts installed for the aligned 4xM6 pattern 100x60', () =>
  ok(boltsOf(s).length === 4 && s.mates.length === 4 && s.mates.every((m) => m.bolt),
    JSON.stringify(s.comps) + JSON.stringify(s.mates)));
check('J3: every bolt is ISO 4762 M6x25 (grip 10 + engagement 12 = 22, smallest standard >= 22)', () =>
  ok(s.mates.every((m) => m.M === 'M6' && m.grip === 10 && m.engagement === 12
    && m.required === 22 && m.L === 25 && m.series === 'medium')
    && boltsOf(s).every((c) => c.name === 'ISO 4762 M6×25'),
    JSON.stringify(s.mates) + JSON.stringify(s.comps)));
check('J3: bolt positions are the 100x60 pattern corners, offsets within 0.2 mm', () =>
  ok(PAT.every(([x, y]) => s.mates.some((m) => Math.abs(m.x - x) < 1e-6 && Math.abs(m.y - y) < 1e-6))
    && s.mates.every((m) => m.offset == null || m.offset < 0.2),
    JSON.stringify(s.mates.map((m) => [m.x, m.y, m.offset]))));
check('J3: bolt mass measured > 0 per bolt, total is the sum, BOM bolt row > 0, never 0 g', () =>
  ok(s.mates.every((m) => m.mass_g > 0) && boltsOf(s).every((c) => c.mass_g > 0)
    && s.boltMass_g > 0 && Math.abs(s.boltMass_g - s.mates.reduce((t, m) => t + m.mass_g, 0)) < 1e-9
    && s.bom.some((r) => /ISO 4762 M6×25/.test(r.name) && r.mass > 0)
    && !s.bom.some((r) => r.mass === 0),
    JSON.stringify(s.bom) + ' boltMass_g=' + s.boltMass_g + ' mates=' + JSON.stringify(s.mates)));
check('J3: alignment claimed honestly: 4 aligned, 0 not aligned, tolerance 0.2 mm in the log', () =>
  ok(s.alignment && s.alignment.aligned === 4 && s.alignment.notAligned === 0
    && s.alignment.claimed === true && s.alignment.tolerance === 0.2
    && s.log.some((t) => /4 (hole\(s\) lined up|lubang sejajar dalam toleransi)/.test(t) && /0\.2 mm/.test(t)),
    JSON.stringify(s.alignment) + ' ' + JSON.stringify(s.log)));
check('J3: no error / needs_input finding on the correct pattern', () =>
  ok(!s.findings.some((x) => /error|fail|bad/i.test(x.level || '') || x.code === 'needs_input'),
    JSON.stringify(s.findings)));
check('J3: bolt-check asked per bolt with clamp 10, bolt_length 25, series medium', () => {
  const qs = calls.boltCheck.slice(-4);
  ok(qs.length === 4 && qs.every((q) => q.clamp_mm === 10 && q.bolt_length_mm === 25 && q.series === 'medium'),
    JSON.stringify(qs));
});
await page.close();

/* 2. brief 86 separately: simple Ø25 bore over simple Ø25 hole (120x80 plates) -> no bolt */
page = await open();
s = await runAuto(page,
  part('Housing bore', [box(120, 80, 20), simple(25, 0, 0, 20)]),
  part('Cover bore', [box(120, 80, 10), simple(25, 0, 0, 10)]));
console.log('EVIDENCE bore-case ' + JSON.stringify(s, null, 1));
check('J3/86: no bolt is placed in a simple Ø25 bore', () =>
  ok(boltsOf(s).length === 0 && s.mates.length === 0, JSON.stringify(s.comps)));
check('J3/86: needs_input finding names Ø25 and asks to declare clearance/tap', () =>
  ok(s.findings.some((x) => x.code === 'needs_input' && /Ø25/.test(x.message)
    && /(clearance|tapped|ulir)/.test(x.message)), JSON.stringify(s.findings)));
check('J3/86: no M24 anywhere and the hole-guessing catalog route was never called', () =>
  ok(!/M24/.test(JSON.stringify([s.comps, s.mates, s.findings, s.log])) && calls.hole === 0,
    'hole calls=' + calls.hole + ' ' + JSON.stringify(s.log)));
check('no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
await page.close();

await browser.close();
const failed = results.filter((r) => !r[0]);
console.log('\n' + (results.length - failed.length) + '/' + results.length + ' passed');
process.exit(failed.length ? 1 : 0);
