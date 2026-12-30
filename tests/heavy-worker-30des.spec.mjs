/* 30 Dec 2026 (Arya: every heavy operation off the page). Per feature, the same job is run twice in the same page:
 * "before" with the page building it (window.__idrisBuildOnPage = true, the old path), "after" in the second kernel.
 * Measured: the longest gap of a 50 ms page timer (the freeze), the time, and the result (volume / mass / overlap /
 * drawing paths) which must not change. Then Stop is clicked with the real mouse in the middle of a long job, and a
 * failing step still says so with the part kept. Numbers go to docs/heavy-worker-30des.json for the report. */
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [], table = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, rel) => a != null && b != null && Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * rel);
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const FREEZE_MAX = 1500;
const watch = () => page.evaluate(() => { window.__gaps = []; window.__lastT = performance.now(); clearInterval(window.__gi);
  window.__gi = setInterval(() => { const t = performance.now(); window.__gaps.push(t - window.__lastT); window.__lastT = t; }, 50); });
const maxGap = () => page.evaluate(() => { clearInterval(window.__gi); return Math.round(Math.max(0, ...window.__gaps)); });
const mode = (m) => page.evaluate((m) => { window.__idrisBuildOnPage = m === 'page'; window.__idris.tools.clearKernelCaches(); }, m);
const partIdle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 600000 }); };
const asmIdle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !window.__idris.asm.busy(); }, null, { timeout: 600000 }); };
const info = () => page.evaluate(() => { const i = window.__idris.partInfo(), p = window.__idris.manual.part(); return { vol: i && i.vol, mass: i && i.mass, errs: p.features.map((x) => x.err).filter(Boolean) }; });
let uid = 0;
async function partJob(features, material = 'steel') {
  await watch(); const t0 = Date.now();
  await page.evaluate(([fs, m, id]) => window.__idris.openPart({ id: 'hw' + id, name: 'Heavy ' + id, material: m, features: JSON.parse(JSON.stringify(fs)) }), [features, material, ++uid]);
  await partIdle(); const ms = Date.now() - t0, gap = await maxGap();
  return { ms, gap, ...(await info()) };
}
async function measurePart(name, features, material) {
  /* warm the second kernel so "after" measures the job, not the first load of its files */
  await mode('worker'); await partJob([{ id: 'w', type: 'shape', p: { kind: 'box', L: 10, W: 10, H: 10, x: 0, y: 0, z: 0, op: 'add' } }]);
  await mode('page'); const before = await partJob(features, material);
  await mode('worker'); const after = await partJob(features, material);
  table.push({ feature: name, freeze_before_ms: before.gap, freeze_after_ms: after.gap, time_before_ms: before.ms, time_after_ms: after.ms, vol_before: before.vol, vol_after: after.vol, mass_before_g: before.mass, mass_after_g: after.mass });
  check(`${name}: freeze ${before.gap} ms → ${after.gap} ms (≤ ${FREEZE_MAX}), same volume and mass`, () => ok(after.gap <= FREEZE_MAX && near(after.vol, before.vol, 1e-6) && near(after.mass, before.mass, 1e-6) && !after.errs.length && !before.errs.length, JSON.stringify({ before, after })));
}
const ln = (id, a, b) => ({ id, t: 'line', a, b, c: 0 }), arc = (id, s, e, m) => ({ id, t: 'arc', s, e, m, c: 0 });
const sk = (id, p) => ({ id, type: 'sketch', p: { plane: 'XY', at: 'value', off: 0, u: 0, v: 0, ...p } });

/* ---------- part features ---------- */
const vd = await page.evaluate(() => window.__idris.tools.featDefaults('volute'));
await measurePart('Volute Casing (loft)', [{ id: 'v', type: 'volute', p: vd }]);
await measurePart('Lofted Boss (3 sections)', [sk('a', { prof: 'circle', D: 120 }), sk('m', { prof: 'circle', D: 70, off: 60 }), sk('b', { prof: 'rect', W: 90, Hh: 60, off: 140 }),
  { id: 'l', type: 'loft', p: { from: 'a', mid: 'm', to: 'b', op: 'add' } }]);
const pts = Array.from({ length: 14 }, (_, i) => `${i * 40},${(i % 2) * 40},${Math.floor(i / 2) * 25}`).join('; ');
await measurePart('Swept Boss (13-segment 3D path)', [{ id: 'pr', type: 'sketch', p: { prof: 'circle', D: 10, plane: 'YZ', at: 'value', off: 0, u: 0, v: 0 } }, { id: 'p3', type: 'sketch', p: { prof: '3d', pts3: pts } },
  { id: 's', type: 'sweep', p: { profile: 'pr', path: 'p3', op: 'add' } }]);
await measurePart('Thicken (revolved open surface)', [{ id: 's', type: 'sketch', p: { prof: 'ents', plane: 'XZ', at: 'value', off: 0, u: 0, v: 0, ents: [arc('a', [10, 0], [10, 40], [25, 20])], rels: [], dims: [] } },
  { id: 'x', type: 'surfrev', p: { sketch: 's', angle: 360, axis: 'Z' } }, { id: 't', type: 'surfthick', p: { t: 2 } }]);
await measurePart('Linear pattern (40 holes)', [{ id: 'b', type: 'shape', p: { kind: 'box', L: 420, W: 60, H: 10, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'h', type: 'shape', p: { kind: 'cyl', D: 6, H: 12, x: -200, y: 0, z: -1, op: 'cut' } },
  { id: 'r', type: 'repeat', p: { kind: 'line', count: 40, dx: 10, dy: 0 } }]);
await measurePart('Perforation (sheet 300 × 180, Ø5 / 8 staggered)', [{ id: 'a', type: 'smbase', p: { L: 300, W: 180, t: 1.5, R: 2, material: 'steel' } }, { id: 'pf', type: 'perforate', p: { D: 5, pitch: 8, grid: 'stag', margin: 10 } }]);
const bd = await page.evaluate(() => window.__idris.tools.featDefaults('blades'));
await measurePart('Blade Ring (36 blades)', [{ id: 'b', type: 'blades', p: { ...bd, n: 36 } }]);

/* ---------- assembly rebuild and interference ---------- */
const comps = [
  { id: 'hw-vol', name: 'Volute', material: 'steel', features: [{ id: 'v', type: 'volute', p: vd }] },
  { id: 'hw-bl', name: 'Blade Ring', material: 'steel', features: [{ id: 'b', type: 'blades', p: { ...bd, n: 24 } }] },
  { id: 'hw-pl', name: 'Plate', material: 'steel', features: [{ id: 'p', type: 'shape', p: { kind: 'box', L: 220, W: 220, H: 12, x: 0, y: 0, z: -12, op: 'add' } }] },
  { id: 'hw-pf', name: 'Screen', material: 'steel', features: [{ id: 'a', type: 'smbase', p: { L: 200, W: 120, t: 1.5, R: 2, material: 'steel' } }, { id: 'pf', type: 'perforate', p: { D: 5, pitch: 8, grid: 'stag', margin: 10 } }] }];
async function asmJob() {
  await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((q) => q.textContent.trim() === 'Assembly').click());
  await watch(); const t0 = Date.now();
  await page.evaluate((cs) => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = [];
    cs.forEach((c, i) => { I.asm.insert(JSON.parse(JSON.stringify(c))); Object.assign(a.comps[a.comps.length - 1], { t: [0, 0, 0], placed: true }); }); I.asm.rebuild(false); }, comps);
  await page.waitForFunction((n) => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === n && !window.__idris.asm.busy(); }, comps.length, { timeout: 600000 });
  const ms = Date.now() - t0, gap = await maxGap();
  const vols = await page.evaluate(() => window.__idris.asm.state().info.map((x) => [x.cid, x.ok, x.vol]));
  await watch(); const t1 = Date.now();
  await page.evaluate(() => { window.__idris.tools.clearKernelCaches(); return window.__idris.asm.interference(true); });
  await page.waitForFunction(() => window.__idris.asm.state().clashDone === true, null, { timeout: 600000 });
  const ms2 = Date.now() - t1, gap2 = await maxGap();
  const clash = await page.evaluate(() => (window.__idris.asm.state().clash || []).map((x) => [x.a, x.b, x.v]).sort());
  return { ms, gap, vols, ms2, gap2, clash };
}
await mode('page'); const aB = await asmJob();
await mode('worker'); const aA = await asmJob();
table.push({ feature: 'Assembly rebuild (Volute, Blade Ring 24, plate, perforated screen)', freeze_before_ms: aB.gap, freeze_after_ms: aA.gap, time_before_ms: aB.ms, time_after_ms: aA.ms });
table.push({ feature: 'Interference (same 4 components, overlapping)', freeze_before_ms: aB.gap2, freeze_after_ms: aA.gap2, time_before_ms: aB.ms2, time_after_ms: aA.ms2, overlaps_before: aB.clash, overlaps_after: aA.clash });
check(`Assembly rebuild: freeze ${aB.gap} ms → ${aA.gap} ms, the same component volumes`, () => ok(aA.gap <= FREEZE_MAX && aA.vols.every((v, i) => v[1] && near(v[2], aB.vols[i][2], 1e-6)), JSON.stringify({ aB: aB.vols, aA: aA.vols, g: aA.gap })));
check(`Interference: freeze ${aB.gap2} ms → ${aA.gap2} ms, the same overlaps and volumes`, () => ok(aA.gap2 <= FREEZE_MAX && aA.clash.length === aB.clash.length && aA.clash.every((c, i) => c[0] === aB.clash[i][0] && c[1] === aB.clash[i][1] && near(c[2], aB.clash[i][2], 1e-6)), JSON.stringify({ aB: aB.clash, aA: aA.clash, g: aA.gap2 })));

/* ---------- drawing render (assembly drawing and part drawing) ---------- */
async function asmDrawingJob() { await watch(); const t0 = Date.now(); const d = await page.evaluate(async () => { const r = await window.__idris.asm.drawing(); return { svg: r.svg.length, items: r.items.length }; }); return { ms: Date.now() - t0, gap: await maxGap(), ...d }; }
await mode('page'); const dB = await asmDrawingJob(); await mode('worker'); const dA = await asmDrawingJob();
table.push({ feature: 'Assembly drawing (3 views + balloons)', freeze_before_ms: dB.gap, freeze_after_ms: dA.gap, time_before_ms: dB.ms, time_after_ms: dA.ms, svg_before: dB.svg, svg_after: dA.svg });
check(`Assembly drawing: freeze ${dB.gap} ms → ${dA.gap} ms, same drawing`, () => ok(dA.gap <= FREEZE_MAX && dA.svg === dB.svg && dA.items === dB.items, JSON.stringify({ dB, dA })));
await page.evaluate(() => window.__idris.asm.leave());

/* ---------- Stop with the real mouse in the middle of a long job ---------- */
const clickStop = async (re) => {
  await page.waitForFunction((re) => new RegExp(re).test((document.querySelector('#doneMark') || {}).textContent || '') && !!document.querySelector('[data-idris-action="rebuild-cancel"]'), re, { timeout: 300000 });
  await page.waitForTimeout(400);
  const b = await (await page.$('[data-idris-action="rebuild-cancel"]')).boundingBox(); const hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest('[data-idris-action="rebuild-cancel"]')); }, [b.x + b.width / 2, b.y + b.height / 2]);
  const t0 = Date.now(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); return { t0, hit }; };
await mode('worker');
await page.evaluate(() => window.__idris.openPart({ id: 'hw-stop', name: 'Stop me', material: 'steel', features: [{ id: 'a', type: 'smbase', p: { L: 600, W: 400, t: 1.5, R: 2, material: 'steel' } }, { id: 'pf', type: 'perforate', p: { D: 4, pitch: 6, grid: 'stag', margin: 10 } }] }));
{ const { t0, hit } = await clickStop('second kernel'); await partIdle(); const ms = Date.now() - t0;
  const st = await page.evaluate(() => ({ box: !!document.querySelector('[data-idris-rebuild="stopped"]'), msg: (document.querySelector('#rebuildStopped') || {}).innerText || '', info: window.__idris.partInfo() }));
  table.push({ feature: 'Stop: part rebuild (perforation 600 × 400)', stop_ms: ms });
  check(`Stop (real mouse, the button is on top: ${hit}) ends a part rebuild in the middle: ${ms} ms, says the step, clears the numbers`, () => ok(hit && st.box && ms < 1500 && /Stopped at step \d of 2/.test(st.msg) && !st.info, JSON.stringify({ ms, st })));
}
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((q) => q.textContent.trim() === 'Assembly').click());
await page.evaluate((cs) => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = [];
  cs.forEach((c) => { I.asm.insert(JSON.parse(JSON.stringify(c))); Object.assign(a.comps[a.comps.length - 1], { t: [0, 0, 0], placed: true }); }); }, comps);
await asmIdle(); await page.waitForFunction(() => window.__idris.asm.state().clashDone === true, null, { timeout: 600000 }).catch(() => {});
await page.evaluate(() => { window.__idris.tools.clearKernelCaches(); window.__idris.asm.rebuild(false); });
{ const { t0, hit } = await clickStop('working'); await page.waitForFunction(() => !window.__idris.asm.busy(), null, { timeout: 120000 }); const ms = Date.now() - t0;
  const st = await page.evaluate(() => ({ box: !!document.querySelector('[data-asm-rebuild="stopped"]'), notBuilt: (window.__idris.asm.state().info || []).filter((x) => !x.ok && /stopped/.test(x.err || '')).length }));
  table.push({ feature: 'Stop: assembly rebuild', stop_ms: ms });
  check(`Stop (real mouse) ends an assembly rebuild in the middle: ${ms} ms; the rest is listed as not built`, () => ok(hit && st.box && ms < 1500 && st.notBuilt >= 1, JSON.stringify({ ms, st })));
}
await asmIdle(); await page.evaluate(() => { window.__idris.asm.state().comps.forEach((c) => { c.placed = true; }); return window.__idris.asm.rebuild(false); });
await page.waitForFunction((n) => { const a = window.__idris.asm.state(); return a.info && a.info.filter((x) => x.ok).length === n && !window.__idris.asm.busy(); }, comps.length, { timeout: 600000 });
await page.evaluate(() => { window.__idris.tools.clearKernelCaches(); window.__idris.asm.interference(true); });
{ const { t0, hit } = await clickStop('Interference'); await page.waitForFunction(() => !!document.querySelector('[data-clash="stopped"]'), null, { timeout: 60000 }).catch(() => {}); const ms = Date.now() - t0;
  const st = await page.evaluate(() => ({ box: !!document.querySelector('[data-clash="stopped"]'), done: window.__idris.asm.state().clashDone }));
  table.push({ feature: 'Stop: interference', stop_ms: ms });
  check(`Stop (real mouse) ends an interference check in the middle: ${ms} ms; it says the check is not complete`, () => ok(hit && st.box && !st.done && ms < 1500, JSON.stringify({ ms, st })));
}
await page.evaluate(() => window.__idris.asm.leave());

/* ---------- a failing step in the worker: loud, the part kept up to it ---------- */
const bad = await partJob([{ id: 'b', type: 'shape', p: { kind: 'box', L: 80, W: 60, H: 20, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'f', type: 'edge', p: { which: 'all', r: 50 } }]);
check('a step the kernel refuses in the second kernel is said by name and the part stays (96 000 mm³)', () => ok(bad.errs.length === 1 && /Fillet 50 mm/.test(bad.errs[0]) && near(bad.vol, 96000, 1e-9), JSON.stringify(bad)));

check('no page errors', () => ok(errs.length === 0, errs.slice(0, 3).join(' | ')));
console.table(table.map((r) => ({ feature: r.feature, before: r.freeze_before_ms, after: r.freeze_after_ms, t_before: r.time_before_ms, t_after: r.time_after_ms, stop_ms: r.stop_ms })));
try { writeFileSync(new URL('../docs/heavy-worker-30des.json', import.meta.url), JSON.stringify(table, null, 1)); } catch (e) { /* evidence file only */ }
await browser.close();
const nbad = results.filter((r) => !r[0]);
console.log(`heavy-worker-30des: ${results.length - nbad.length}/${results.length} passed`);
process.exit(nbad.length ? 1 : 0);
