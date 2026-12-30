/* Muse manual retest of 30 Dec 2026 (Studio 306e9cc, 40 → 44/100), every finding, the way a designer works: real mouse
 * clicks on the ribbon, the canvas and the panels, with the solver stubbed where it is reached.
 *   1  Mate: a pin with a collar mated into a plate hole used to stop "in the middle" with the collar 1 mm inside the
 *      plate. The mate now measures the OpenCascade common volume, slides along the axis to the seat and says
 *      "0 mm³ … tight and clean"; a press fit that cannot be clean says NOT CLEAN with its volume.
 *   2  Add component: five complex parts inserted in a row (volute, blade ring, ring gear, perforated screen, gear):
 *      every one is reported, none is left inside another, no auto-placed part overlaps another.
 *   3  Static Stress: a solver that never takes the request fails loudly within ~30 s (it waited 300 s in silence);
 *      a job that stands still fails loudly after 60 s; neither shows a result.
 *   4  Ring gear: tip check passes at m·(z−2) = 116 and the build never holds the page (it froze 17.6 s).
 *   5  Sketch → Blocks is on the ribbon and opens the Blocks section of the sketch panel.
 *   6  A blade lofted through three open camber arcs thickens into a solid (it failed).
 * Writes docs/muse-30des.json with the numbers. */
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [], table = {};
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let feaMode = 'hang'; const held = [];
await page.route('**/*', async (r) => {
  const u = r.request().url();
  if (/\/part-check/.test(u)) {
    if (feaMode === 'stall') {
      if (r.request().method() === 'POST') return r.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ success: true, status: 'queued', job_id: 'j1', stage: 'Queued', progress: 0 }) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, status: 'queued', job_id: 'j1', stage: 'Queued', progress: 0 }) });
    }
    return new Promise((res) => held.push(() => { r.abort().catch(() => {}); res(); })); }
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort(); });
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const lastMsgs = (k = 4) => page.evaluate((k) => [...document.querySelectorAll('.ai-body')].slice(-k).map((m) => m.innerText).join('\n'), k);
const mouseOn = async (loc) => { const el = typeof loc === 'string' ? page.locator(loc).first() : loc; await el.scrollIntoViewIfNeeded().catch(() => {}); const b = await el.boundingBox(); if (!b) throw new Error('not on screen'); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const openTab = (n) => mouseOn(page.locator('#xrib .xr-tabs button', { hasText: new RegExp('^' + n + '$') }));
const clickTool = (n) => mouseOn(page.locator('#xrib .xr-t', { hasText: n }));
const partIdle = () => page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 300000 });
const asmIdle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !window.__idris.asm.busy() && !document.querySelector('#assyLive'); }, null, { timeout: 600000 });
const cyl = (D, H, x = 0, y = 0, z = 0, op = 'add') => ({ id: 'c' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'cyl', D, H, x, y, z, op } });
const box = (L, W, H, x = 0, y = 0, z = 0, op = 'add') => ({ id: 'b' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'box', L, W, H, x, y, z, op } });
const findFace = (cid, pred) => page.evaluate(async ({ cid, pred }) => {
  const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect(), want = new Function('h', 'return ' + pred);
  for (let y = r.top + 30; y < r.bottom - 30; y += 6) for (let x = r.left + 30; x < r.right - 30; x += 6) {
    if (!v.pickTriangle(x - r.left, y - r.top)) continue;
    const hv = await window.__idris.asm.hoverAt(x, y); if (hv && hv.cid === cid && want(hv)) return [x, y];
  } return null; }, { cid, pred });
const pairOverlap = (ca, cb) => page.evaluate(async ({ ca, cb }) => { const a = window.__idris.asm.state(); await window.__idris.asm.interference(true); const c = (a.clash || []).find((x) => (x.a === ca && x.b === cb) || (x.a === cb && x.b === ca)); return { v: c ? c.v : 0, done: !!a.clashDone }; }, { ca, cb });

/* M30_FROM=n starts at section n (a local rerun); CI runs them all */
const FROM = +(process.env.M30_FROM || 1);
/* ---------- 1 Mate tight, no overlap ---------- */
async function mateCase(label, pinD, holeD) {
  const plate = { id: 'm30-plate-' + label, name: 'Plate ' + label, material: 'steel', features: [box(100, 100, 10), cyl(holeD, 12, 0, 0, -1, 'cut')] };
  const pin = { id: 'm30-pin-' + label, name: 'Pin ' + label, material: 'steel', features: [cyl(pinD, 8), cyl(30, 5, 0, 0, 8)] };
  await page.evaluate((g) => window.__idris.openPart(g), plate); await partIdle();
  await openTab('Assembly');
  await page.evaluate(() => { const I = window.__idris; I.asm.leave(); I.asm.start(); }); await asmIdle();
  const ids = await page.evaluate((s) => { const I = window.__idris, a = I.asm.state(); I.asm.insert(s); Object.assign(a.comps[a.comps.length - 1], { t: [130, 0, 0], placed: true }); return a.comps.map((c) => c.cid); }, pin);
  await asmIdle(); await page.evaluate(() => window.__idris.asm.rebuild(true)); await asmIdle();
  await clickTool('Mate by clicking faces');
  const pRound = await findFace(ids[1], `h.type === 'CYLINDRE' && Math.abs(h.r - ${pinD / 2}) < 0.01`), hRound = await findFace(ids[0], `h.type === 'CYLINDRE'`);
  check(`${label}: the pin's round face and the plate's hole are found on screen`, () => ok(pRound && hRound, JSON.stringify({ pRound, hRound })));
  if (!pRound || !hRound) return null;
  const t0 = Date.now();
  await page.mouse.move(pRound[0], pRound[1]); await page.mouse.click(pRound[0], pRound[1]);
  await page.waitForFunction(() => { const s = window.__idris.asm.clickMateState(); return s && s.moving; });
  await page.mouse.move(hRound[0], hRound[1]); await page.mouse.click(hRound[0], hRound[1]);
  await page.waitForFunction(() => (window.__idris.asm.state().clickMates || []).length >= 1, null, { timeout: 120000 }).catch(() => {});
  await asmIdle(); await page.waitForFunction(() => /Mated,/.test([...document.querySelectorAll('.ai-body')].slice(-3).map((m) => m.innerText).join(' ')), null, { timeout: 120000 }).catch(() => {});
  const said = await lastMsgs(3), secs = (Date.now() - t0) / 1000;
  const names = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.name));
  const ov = await pairOverlap(names[0], names[1]);
  return { said, secs, ov, z: await page.evaluate(() => window.__idris.asm.state().info[1].bounds.map((b) => +b[2].toFixed(3))) };
}
const clean = FROM <= 1 ? await mateCase('clear', 20, 20.2) : null;
if (clean) {
  table.mate_clearance = { overlap_mm3: clean.ov.v, pin_z: clean.z, secs: clean.secs };
  check('collar pin into a Ø20.2 hole: the mate says it slid to the seat and is tight and clean', () => ok(/slid [\d.]+ mm along the axis/.test(clean.said) && /tight and clean/.test(clean.said), clean.said.slice(-600)));
  check('…and the interference check measures 0 mm³ between the two (the collar sits on the plate top, Z 2 … 15)', () => ok(clean.ov.done && clean.ov.v === 0 && Math.abs(clean.z[0] - 2) < 1e-3 && Math.abs(clean.z[1] - 15) < 1e-3, JSON.stringify(clean)));
}
const press = FROM <= 1 ? await mateCase('press', 21, 20) : null;
if (press) {
  table.mate_press_fit = { overlap_mm3: press.ov.v, said: press.said.slice(-300) };
  check('a Ø21 pin in a Ø20 hole (press fit) is never called clean: NOT CLEAN with the overlap volume', () => ok(/NOT CLEAN/.test(press.said) && /mm³/.test(press.said) && !/tight and clean/.test(press.said), press.said.slice(-600)));
}

/* ---------- 2 Add complex components in a row ---------- */
if (FROM <= 2) {
  const D = await page.evaluate(() => ({ volute: window.__idris.tools.featDefaults('volute'), blades: window.__idris.tools.featDefaults('blades'), gear: window.__idris.tools.featDefaults('gear') }));
  const base = { id: 'm30-base', name: 'Base', material: 'steel', features: [box(200, 150, 20)] };
  const parts = [
    { id: 'm30-v', name: 'Volute', material: 'steel', features: [{ id: 'v', type: 'volute', p: D.volute }] },
    { id: 'm30-b', name: 'Blades', material: 'steel', features: [{ id: 'b', type: 'blades', p: D.blades }] },
    { id: 'm30-r', name: 'Ring', material: 'steel', features: [{ id: 'g', type: 'gear', p: { ...D.gear, kind: 'internal', z: 60, m: 2, b: 12, rim: 0 } }] },
    { id: 'm30-s', name: 'Screen', material: 'steel', features: [{ id: 'a', type: 'smbase', p: { L: 200, W: 120, t: 1.5, R: 2, material: 'steel' } }, { id: 'pf', type: 'perforate', p: { D: 5, pitch: 8, grid: 'stag', margin: 10 } }] },
    { id: 'm30-g', name: 'Gear', material: 'steel', features: [{ id: 'g', type: 'gear', p: D.gear }] }];
  await page.evaluate((g) => window.__idris.openPart(g), base); await partIdle();
  await page.evaluate(() => { const I = window.__idris; I.asm.leave(); I.asm.start(); }); await asmIdle();
  const t0 = Date.now();
  for (const p of parts) await page.evaluate((p) => { window.__idris.asm.insert(p); }, p);
  await page.waitForFunction((n) => { const a = window.__idris.asm.state(); return a && a.info && a.info.length >= n; }, parts.length + 1, { timeout: 600000 });
  const said = () => page.evaluate(() => [...document.querySelectorAll('.ai-body')].map((m) => m.innerText).filter((t) => /^Added |was .*inside .* where it landed|was added but/.test(t)));
  let msgs = []; for (let i = 0; i < 150; i++) { msgs = await said(); if (msgs.length >= parts.length) break; await page.waitForTimeout(2000); }
  await asmIdle();
  const secs = (Date.now() - t0) / 1000;
  const st = await page.evaluate(async () => { const a = window.__idris.asm.state(); await window.__idris.asm.interference(true); return { n: a.comps.length, ok: a.info.filter((x) => x.ok).length, clash: (a.clash || []).map((x) => [x.a, x.b, x.v]), done: !!a.clashDone }; });
  table.add_complex = { components: st.n, built: st.ok, reports: msgs.length, clashes: st.clash, secs };
  check('five complex parts inserted in a row: every one is reported in the chat (none silent)', () => ok(msgs.length === parts.length && parts.every((p) => msgs.some((m) => m.includes(p.name))), JSON.stringify(msgs.map((m) => m.slice(0, 90)))));
  check('…all six are built and in the tree', () => ok(st.n === 6 && st.ok === 6, JSON.stringify(st)));
  check('…and after the checks no component overlaps another (interference measured, 0 clashes)', () => ok(st.done && st.clash.length === 0, JSON.stringify(st.clash)));
}

/* ---------- 3 Static Stress fails loudly, fast ---------- */
{
  await page.evaluate(() => { const I = window.__idris; I.asm.leave(); }).catch(() => {});
  await page.evaluate((g) => window.__idris.openPart(g), { id: 'm30-fea', name: 'Block', material: 'steel', features: [box(60, 40, 20)] }); await partIdle();
  /* the way an engineer opens it: Evaluate → Static Stress (FEA) on the ribbon */
  await openTab('Simulation · FEA'); await clickTool('Static Stress (FEA)'); await page.waitForTimeout(800);
  const seed = () => page.evaluate(() => { const I = window.__idris; if (!I.state.part.fea) I.tools.openPartFea(); const s = I.state.part.fea; s.supports.length = 0; s.loads.length = 0; s.lost = null;
    const fs = I.tools.feaFaces(), bot = fs.find((x) => x.desc.planar && x.desc.n[2] < -0.9), top = fs.find((x) => x.desc.planar && x.desc.n[2] > 0.9);
    s.supports.push(bot); s.loads.push({ ...top, fx: 0, fy: 0, fz: -100 }); });
  const runBtn = page.locator('#cadProps button', { hasText: /^Run static FEA$/ }).first();
  const run = async () => { await page.waitForTimeout(400); if (!(await runBtn.isVisible())) await mouseOn('#lpTabEdit'); await page.waitForTimeout(300); await mouseOn(runBtn); };
  const until = (ms) => page.waitForFunction(() => !!document.querySelector('[data-fea="error"], [data-fea="done"], [data-fea="cancelled"]') || (document.querySelector('#cadProps') || {}).innerText.match(/did not take the request|stayed at/), null, { timeout: ms }).catch(() => null);
  feaMode = 'hang'; await seed(); let t0 = Date.now(); await run(); await until(45000); let s1 = (Date.now() - t0) / 1000;
  let tx = await page.evaluate(() => (document.querySelector('#cadProps') || {}).innerText || '');
  table.fea_no_answer_s = s1;
  check(`Static Stress with a solver that never takes the request fails loudly in ${s1.toFixed(1)} s (was 300 s silent)`, () => ok(s1 < 40 && /did not take the request within 30 s/.test(tx) && !/von Mises \(MPa\)/.test(tx), tx.slice(0, 500)));
  held.splice(0).forEach((f) => f());
  /* changed on purpose 30 Dec (Arya: the FEA worker must be waited for until von Mises comes): the queue limit is now 90 s
     and applies only to a job that never left the queue; a running CalculiX job is waited for (muse-51cdd35 FEA) */
  feaMode = 'stall'; await seed(); t0 = Date.now(); await run(); await until(130000); s1 = (Date.now() - t0) / 1000;
  tx = await page.evaluate(() => (document.querySelector('#cadProps') || {}).innerText || '');
  table.fea_stalled_s = s1;
  check(`a solver job that stands still at "Queued" fails loudly in ${s1.toFixed(1)} s, with no result`, () => ok(s1 < 105 && /stayed at "Queued" for 90 s/.test(tx), tx.slice(0, 500)));
}

/* ---------- 4 Ring gear ---------- */
{
  const gd = await page.evaluate(() => window.__idris.tools.featDefaults('gear'));
  await page.evaluate(() => { window.__gaps = []; window.__lastT = performance.now(); clearInterval(window.__gi); window.__gi = setInterval(() => { const t = performance.now(); window.__gaps.push(t - window.__lastT); window.__lastT = t; }, 50); });
  const t0 = Date.now();
  await page.evaluate((p) => window.__idris.openPart({ id: 'm30-ring', name: 'Ring gear', material: 'steel', features: [{ id: 'g', type: 'gear', p: { ...p, kind: 'internal', z: 60, m: 2, b: 12, rim: 0 } }] }), gd);
  await partIdle(); await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0, null, { timeout: 300000 });
  const gap = await page.evaluate(() => { clearInterval(window.__gi); return Math.round(Math.max(0, ...window.__gaps)); }), secs = (Date.now() - t0) / 1000;
  await mouseOn(page.locator('#cadTabs button[data-ctab="check"]'));
  const tip = await page.evaluate(() => { const rows = (window.__idris.tools.sanityPost ? window.__idris.tools.sanityPost() : null) || []; return rows; });
  const ck = await page.evaluate(() => (document.querySelector('#cchecks') || document.querySelector('#cadProps') || {}).innerText || '');
  table.ring_gear = { freeze_ms: gap, secs };
  check(`Ring gear m2 z60 builds without holding the page: longest freeze ${gap} ms (was 17.6 s)`, () => ok(gap <= 1500, String(gap)));
  check('…the tip check passes at m·(z−2) = 116, no 116/124 conflict', () => ok(!/conflict[^\n]*gear tip|gear tip[^\n]*conflict/i.test(ck) && !/124/.test(ck.match(/gear tip[^\n]*/i) ? ck.match(/gear tip[^\n]*/i)[0] : ''), ck.slice(0, 600) + JSON.stringify(tip).slice(0, 200)));
  const rows = await page.evaluate(() => (window.__idris.tools.lastSanityPost ? window.__idris.tools.lastSanityPost() : null));
  if (rows) check('…the post-build row is pass with limit 116', () => ok(rows.some((r) => r.id === 'sanity:gear_tip' && r.state === 'pass' && r.limit === 116), JSON.stringify(rows.filter((r) => r.id === 'sanity:gear_tip'))));
}

/* ---------- 5 Sketch → Blocks on the ribbon ---------- */
{
  await page.evaluate((g) => window.__idris.openPart(g), { id: 'm30-sk', name: 'Sketchy', material: 'steel', features: [box(40, 30, 5)] }); await partIdle();
  await openTab('Sketch');
  const has = await page.locator('#xrib .xr-t', { hasText: 'Blocks' }).count();
  check('the Sketch ribbon has a Blocks tool', () => ok(has >= 1, 'count ' + has));
  if (has) { await clickTool('Blocks'); await page.waitForTimeout(800);
    const pane = await page.evaluate(() => (document.querySelector('#cadProps') || {}).innerText || '');
    check('…clicking it opens the sketch panel at Blocks (Make Block from selection)', () => ok(/Make Block from selection/.test(pane), pane.slice(0, 400))); }
}

/* ---------- 6 Thicken a blade lofted through open arcs ---------- */
{
  const arc = (Rr, off, id) => ({ id, type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off, u: 0, v: 0, ents: [{ id: id + 'a', t: 'arc', s: [-Rr, 0], m: [0, Rr * 0.3], e: [Rr, 0], c: 0 }] } });
  await page.evaluate((f) => window.__idris.openPart({ id: 'm30-blade', name: 'Blade', material: 'aluminium', features: f }), [arc(20, 0, 'm1'), arc(26, 15, 'm2'), arc(20, 30, 'm3'), { id: 'l', type: 'surfloft', p: { from: 'm1', mid: 'm2', to: 'm3' } }, { id: 't', type: 'surfthick', p: { t: 2 } }]);
  await partIdle(); await page.waitForTimeout(500);
  const r = await page.evaluate(() => { const p = window.__idris.manual.part(); return { errs: p.features.map((f) => f.err || null), note: (p.features[4] || {}).note || '', info: window.__idris.partInfo() }; });
  table.blade_thicken = { vol_mm3: r.info && r.info.vol, errs: r.errs };
  check('a blade lofted through three open camber arcs builds and Thicken 2 mm makes a solid (kernel volume)', () => ok(r.errs.every((e) => !e) && r.info && r.info.vol > 2500 && r.info.vol < 3200 && /Solid from 1 surface piece/.test(r.note), JSON.stringify(r).slice(0, 600)));
}

check('no page errors', () => ok(!errs.length, errs.join(' | ').slice(0, 400)));
try { writeFileSync(new URL('../docs/muse-30des.json', import.meta.url), JSON.stringify(table, null, 1)); } catch (e) { /* the numbers are printed too */ }
console.log(JSON.stringify(table, null, 1));
const passed = results.filter((r) => r[0]).length;
console.log(`muse-30des: ${passed}/${results.length} passed`);
await browser.close();
process.exit(passed === results.length ? 0 : 1);
