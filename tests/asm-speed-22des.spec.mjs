/* Assembly of hundreds of parts (22 Dec 2026, Tim solver). A 10 × 10 grid: housing with 100 × tapped M6, cover with
 * 100 × M6 clearance (ISO 273 medium) on the same 40 mm pitch, then Auto Assembly. Before the fix the stack search
 * scored every shift against every hole pair (hole count to the fourth power) and each part was built again at
 * every stage: 300 bolts took about 14 minutes. Checks:
 *  - all 100 bolts placed, all 100 holes lined up, total component count 102 (correctness first);
 *  - the bolt mass and the total mass are the same as building it all from scratch (the cached solids are the
 *    same solids): the second Auto Assembly gives the identical total;
 *  - the whole Auto Assembly finishes within 90 s on the CI runner (it took about 25 s locally, 2 cores).
 * Mock solver catalog as in manual-asm: /catalog/fastener answers kernel/fastener-catalog.json, bolt-check no findings. */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const CAT = JSON.parse(readFileSync(new URL('../kernel/fastener-catalog.json', import.meta.url), 'utf8'));
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('http://127.0.0.1') || u.startsWith('http://localhost')) return route.continue(); return route.fulfill({ status: 404, body: '{}' }); });
await page.route('**/catalog/**', async (route) => { const url = route.request().url();
  if (url.includes('/catalog/fastener')) { const Mz = decodeURIComponent((url.match(/size=([^&]+)/) || [])[1]); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, ...CAT.sizes[Mz] }) }); }
  if (url.includes('bolt-check')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"findings":[]}' });
  return route.fulfill({ status: 404, body: '{}' }); });
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.manual, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const N = 10, pitch = 40, S = N * pitch + 40;
const holes = (type) => { const out = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) out.push({ id: `h${i}_${j}`, type: 'hole', p: type === 'tap'
  ? { type: 'tap', M: 'M6', depthMode: 'value', depth: 12, x: (i - (N - 1) / 2) * pitch, y: (j - (N - 1) / 2) * pitch }
  : { type: 'clear', M: 'M6', series: 'medium', depthMode: 'thru', depth: 10, x: (i - (N - 1) / 2) * pitch, y: (j - (N - 1) / 2) * pitch } }); return out; };
const box = (H) => ({ id: 'b1', type: 'shape', p: { kind: 'box', L: S, W: S, H, x: 0, y: 0, z: 0, op: 'add' } });
await page.evaluate((f) => window.__idris.tools.startPart({ name: 'Base', material: 'aluminium', features: f }), [box(20), ...holes('tap')]);
await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0);
await page.click('#newCompBtn');
await page.evaluate((f) => { const p = window.__idris.manual.part(); p.name = 'Cover'; p.features = f; return window.__idris.rebuild(); }, [box(10), ...holes('clear')]);
await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0);
await page.click('#finishCompBtn');
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === 2 && a.info.every((x) => x.ok); });
const runAuto = async () => { const t0 = Date.now();
  for (let i = 0; i < 60; i++) { await page.evaluate(() => window.__idris.asm.auto()); if (await page.evaluate(() => !!window.__idris.asm.state().alignment)) break; await page.waitForTimeout(500); }
  await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.alignment && a.info.every((x) => x.ok) && a.info.length === a.comps.length; });
  const r = await page.evaluate(() => { const a = window.__idris.asm.state(); return { comps: a.comps.length, bolts: a.comps.filter((c) => c.src === 'bolt').length, aligned: a.alignment.aligned, total: a.alignment.total,
    mass: window.__idris.manual.mass().total, boltMass: a.boltMass_g, clash: (a.clash || []).filter((x) => !x.thread).length }; });
  return { ...r, ms: Date.now() - t0 }; };
const r1 = await runAuto();
console.log('  first Auto Assembly', JSON.stringify(r1));
check('100 bolts placed, 102 components', () => ok(r1.bolts === 100 && r1.comps === 102, JSON.stringify(r1)));
check('all 100 holes lined up', () => ok(r1.aligned === 100, JSON.stringify(r1)));
check('no real interference (bolts only meet their tapped holes)', () => ok(r1.clash === 0, JSON.stringify(r1)));
check(`Auto Assembly of 102 components within 90 s (took ${(r1.ms / 1000).toFixed(1)} s)`, () => ok(r1.ms < 90000, String(r1.ms)));
await page.evaluate(() => { window.__idris.asm.state().alignment = null; });
const r2 = await runAuto();
console.log('  second Auto Assembly', JSON.stringify(r2));
check('a second Auto Assembly gives the same bolts, the same bolt mass and the same total mass', () => ok(r2.bolts === 100 && Math.abs(r2.boltMass - r1.boltMass) < 1e-6 && Math.abs(r2.mass - r1.mass) < 1e-6, JSON.stringify([r1, r2])));
/* 22 Dec 2026: the interference check cuts a part with many partners into tiles; the answer must not change.
   Every bolt meets its tapped hole (thread not modelled: 100 thread overlaps), and moving the cover 1 mm sideways
   makes every bolt shank (Ø6) hit its Ø6.6 clearance hole: 100 real clashes, all found. */
const th = await page.evaluate(() => (window.__idris.asm.state().clash || []).filter((x) => x.thread).length);
check('interference: 100 bolt-in-tapped-hole overlaps found (tiled big parts)', () => ok(th === 100, String(th)));
await page.evaluate(async () => { const a = window.__idris.asm.state(); const cov = a.comps.find((c) => c.name === 'Cover'); cov.t[0] += 1; await window.__idris.asm.rebuild(false); });
const real = await page.evaluate(async () => { await window.__idris.asm.interference(true); return (window.__idris.asm.state().clash || []).filter((x) => !x.thread && /Cover/.test(x.a + x.b)).length; });
check('a cover moved 1 mm: all 100 bolt shanks clash with its clearance holes', () => ok(real === 100, String(real)));
check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nasm-speed-22des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
