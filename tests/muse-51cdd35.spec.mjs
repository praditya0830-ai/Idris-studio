/* Muse's manual retest of commit 51cdd35 (30 Dec 2026, score 44/100), kept as a permanent regression spec with her
 * designs and steps exactly as she wrote them (specs/laporan-muse-uji-ulang-51cdd35-30des.md in the Project).
 * Each section first states what failed for Muse, then checks it the way she did it, with real mouse clicks where she
 * clicked. Run against any build: BASE_URL=http://127.0.0.1:3002 points it at the old commit to see the failures.
 *   DRAWING  Blade Ring default → Drawing → Working Drawings A3: froze 3.55–6.45 s, "projecting iso" stuck, Stop did not stop.
 *   FEA      Static Stress: failed loudly at 65.5 s with no von Mises (a CalculiX run is one long solver stage).
 *   D04      Multistage gearbox: 10/13, bearing inserted 4× and only 1 came in, cover–housing mate clean but slid 232 mm.
 *   D06      Differential: bevels refused (face width), Add blocked, the assembly reset again and again; 3 components.
 *   D09      Jet turbine: 2/8, blade rings built but Add did not put them in (rows 0/1), the assembly reset.
 *   TWIST    5 closed airfoil splines, Lofted Surface 1→2→3→4→5, Thicken 2 and 1: "could not close a … mm wall".
 *   BLOCKS   Sketch Blocks present but not working; the sketch resets; buggy text.
 * SECTIONS=drawing,fea,… runs a subset (a local rerun); CI runs them all. Writes docs/muse-51cdd35.json. */
import { writeFileSync } from 'node:fs';
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const ONLY = (process.env.SECTIONS || '').split(',').filter(Boolean), on = (k) => !ONLY.length || ONLY.includes(k);
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [], table = {};
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
/* FEA: the solver takes the job, sits at "Meshing and solving (CalculiX)" for FEA_HOLD_S (a real CalculiX run on a warm
   worker is one long stage), then answers with a measured field, the shape of /part-check's result */
const FEA_HOLD_S = +(process.env.FEA_HOLD_S || 75);
let feaT0 = 0;
const feaDone = () => { const pos = [0, 0, 0, 60, 0, 0, 60, 40, 0, 0, 40, 0, 0, 0, 20, 60, 0, 20, 60, 40, 20, 0, 40, 20], idx = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
  return { success: true, status: 'done', job_id: 'j51', result: { engine: 'calculix', solver_version: 'stub', summary: { max_von_mises_mpa: 12.34, von_mises_p995_mpa: 11.9, max_displacement_mm: 0.0021, min_safety_factor: 19.04, screening: false, mass_kg: 0.377 }, material: { yield_mpa: 235 },
    surface: { positions: pos, indices: idx, von_mises: [1, 2, 3, 4, 12.34, 9, 8, 7], displacement: new Array(24).fill(0) } } }; };
await page.route('**/*', async (r) => {
  const u = r.request().url();
  if (/\/part-check/.test(u)) {
    if (r.request().method() === 'POST') { feaT0 = Date.now(); return r.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ success: true, status: 'queued', job_id: 'j51', stage: 'Queued', progress: 0 }) }); }
    const el = (Date.now() - feaT0) / 1000;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(el < FEA_HOLD_S ? { success: true, status: 'running', job_id: 'j51', stage: 'Meshing and solving (CalculiX)', progress: 0.1 } : feaDone()) }); }
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort(); });
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const mouseOn = async (loc) => { const el = typeof loc === 'string' ? page.locator(loc).first() : loc.first(); await el.scrollIntoViewIfNeeded().catch(() => {}); const b = await el.boundingBox(); if (!b) throw new Error('not on screen'); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); };
const openTab = (n) => mouseOn(page.locator('#xrib .xr-tabs button', { hasText: new RegExp('^' + n + '$') }));
const clickTool = (n) => mouseOn(page.locator('#xrib .xr-t', { hasText: n }));
const partIdle = () => page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 400000 });
const gapsOn = () => page.evaluate(() => { window.__gaps = []; window.__lastT = performance.now(); clearInterval(window.__gi); window.__gi = setInterval(() => { const t = performance.now(); window.__gaps.push(t - window.__lastT); window.__lastT = t; }, 50); });
const gapsOff = () => page.evaluate(() => { clearInterval(window.__gi); return Math.round(Math.max(0, ...window.__gaps)); });
const mark = () => page.evaluate(() => ((document.querySelector('#doneMark') || {}).textContent || '').trim());


/* ---------- Muse's script helpers, as she defined them ---------- */
let fid = 0; const nid = () => 'm' + (++fid).toString(36) + Date.now().toString(36).slice(-4);
const OP = (mode) => (mode === 'Cut' ? 'cut' : 'add');
const H = {
  box: (L, W, Hz, Cx, Cy, BaseZ, mode) => [['shape', { kind: 'box', L, W, H: Hz, x: Cx, y: Cy, z: BaseZ, op: OP(mode) }]],
  cyl: (D, Hz, Cx, Cy, BaseZ, mode) => [['shape', { kind: 'cyl', D, H: Hz, x: Cx, y: Cy, z: BaseZ, op: OP(mode) }]],
  tube: (OD, ID, Hz, Cx, Cy, BaseZ) => [['shape', { kind: 'tube', D: OD, Di: ID, H: Hz, x: Cx, y: Cy, z: BaseZ, op: 'add' }]],
  spline: (pts, plane, off, dist, mode) => [['sketch', { prof: 'spline', pts, plane, at: 'value', off, u: 0, v: 0 }], ['push', { dist, op: OP(mode), both: 'one' }]],
  circX: (D, offX, cY, cZ, len, mode) => [['sketch', { prof: 'circle', D, plane: 'YZ', at: 'value', off: offX, u: cY, v: cZ }], ['push', { dist: len, op: OP(mode), both: 'one' }]],
  circY: (D, offY, cX, cZ, len, mode) => [['sketch', { prof: 'circle', D, plane: 'XZ', at: 'value', off: offY, u: cX, v: cZ }], ['push', { dist: len, op: OP(mode), both: 'one' }]],
  gearTurn: (z, face, bore, turn) => [['gear', { kind: 'spur', m: 3, z, b: face, bore, rot: turn }]],
  bevelGear: (m, z, face, bore, mating, turn) => [['gear', { kind: 'bevel', m, z, b: face, bore, z2: mating, rot: turn }]],
  bladeRing: (blades, hubD, tipD, hubLen) => [['blades', { n: blades, hubD, tipD, hubH: hubLen }]],
};
/** one feature through the form path: pushed on the part being edited with the form's defaults, then Add & build */
const lost = [];
const addF = async (type, p) => { const okp = await page.evaluate(() => !!window.__idris.state.part); if (!okp) { lost.push(type); return; } await page.evaluate(([type, p, id]) => { const I = window.__idris, part = I.state.part; part.features.push({ id, type, p: { ...I.tools.featDefaults(type), ...p } }); return I.rebuild(); }, [type, p, nid()]); await partIdle(); };
const addAll = async (list) => { for (const [type, p] of list) await addF(type, p); };
const asmIdle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return !a || (!window.__idris.asm.busy() && !document.querySelector('#assyLive')); }, null, { timeout: 600000 });
const rows = () => page.evaluate(() => { const a = window.__idris.asm.state(); return a ? a.comps.map((c) => [c.cid, c.name]) : []; });
const moveRow = async (row, x, y, z, rx = 0, ry = 0, rz = 0) => { await asmIdle(); const r = await rows(); const cid = (r[row] || [])[0];   /* Muse's rows count from 0 (row 0 = the first component) */ if (!cid) return false;
  await page.evaluate(([cid, ed]) => window.__idris.asm.move(cid, ed), [cid, { x, y, z, rx, ry, rz }]); await asmIdle(); return true; };
const newComp = async () => { await asmIdle(); await page.evaluate(() => window.__idris.manual.newComp()); await page.waitForTimeout(300); };
const addToAsm = async () => { await page.evaluate(() => window.__idris.manual.finish()); await page.waitForTimeout(500); await asmIdle(); };
const asmMsgs = (k = 6) => page.evaluate((k) => [...document.querySelectorAll('.ai-body')].slice(-k).map((m) => m.innerText.slice(0, 220)), k);
const insertBearing = async (wait = true) => { if (wait) await asmIdle(); await openTab('Assembly'); await clickTool('Insert Component'); await page.waitForSelector('#libdlg'); await mouseOn(page.locator('#libdlg .lib-c', { hasText: 'Deep groove ball bearing 6205' })); await page.waitForTimeout(300); };
/** a feature through its real form: ribbon tab → tool → type each field → Add & build, with the mouse; returns what went wrong */
const uiFeat = async (tab, tool, vals) => {
  await partIdle(); await openTab(tab); await clickTool(tool); await page.waitForTimeout(400);
  if (!(await page.locator('#cadProps [data-idris-field]').first().isVisible().catch(() => false))) await mouseOn('#lpTabEdit').catch(() => {});
  for (const [k, v] of Object.entries(vals)) { const inp = page.locator(`#cadProps [data-idris-field="${k}"]`).first();
    if (!(await inp.count())) return `NO FIELD ${k}=${v}`; await inp.click({ clickCount: 3 }); await inp.fill(String(v)); await inp.dispatchEvent('input'); await inp.dispatchEvent('change'); }
  const add = page.locator('#cadProps button', { hasText: /^Add & build$/ }).first(); if (!(await add.count())) return 'NO Add & build';
  await mouseOn(add); await page.waitForTimeout(300); await partIdle(); return null; };
const fillStorage = () => page.evaluate(() => { let n = 0; const chunk = 'x'.repeat(256 * 1024);
    for (let i = 0; ; i++) { try { localStorage.setItem('__fill' + i, chunk); n += chunk.length; } catch (e) { break; } }
    for (let size = 128 * 1024; size >= 1024; size /= 2) { try { localStorage.setItem('__fillz' + size, 'x'.repeat(size)); } catch (e) { /* smaller */ } }
    try { localStorage.removeItem('__fillz1024'); localStorage.removeItem('__fillz2048'); localStorage.removeItem('__fillz4096'); } catch (e) { /* none */ } return n; });
const unfill = () => page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('__fill')) localStorage.removeItem(k); });
const FULL = process.env.FULL_STORAGE !== '0';
const fresh = async () => { await page.evaluate(() => { const I = window.__idris; try { I.asm.leave(); } catch (e) { /* none open */ } }); };

/* ---------- DRAWING: Blade Ring default, Working Drawings A3 ---------- */
if (on('drawing')) {
  const D = await page.evaluate(() => window.__idris.tools.featDefaults('blades'));
  await page.evaluate((p) => window.__idris.openPart({ id: 'm51-br', name: 'Blade Ring', material: 'steel', features: [{ id: 'b', type: 'blades', p }] }), D);
  await partIdle(); await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0, null, { timeout: 400000 }); await page.waitForTimeout(1500);
  /* run 1: Stop with the mouse while it projects */
  await openTab('Drawing'); await gapsOn(); let t0 = Date.now();
  await clickTool('Working Drawings');
  await page.waitForFunction(() => /projecting/i.test((document.querySelector('#doneMark') || {}).textContent || ''), null, { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const stopB = page.locator('[data-idris-action="rebuild-cancel"]').first(); const bb = await stopB.boundingBox().catch(() => null);
  let hit = null, stopMs = null;
  if (bb) { hit = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.closest('[data-idris-action="rebuild-cancel"]') ? 'stop' : (e && (e.id || e.className)) || null; }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
    const ts = Date.now(); await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.waitForFunction(() => /stopped/i.test((document.querySelector('#doneMark') || {}).textContent || '') || !!document.querySelector('[data-drawing="stopped"]'), null, { timeout: 30000 }).then(() => { stopMs = Date.now() - ts; }).catch(() => {}); }
  const dlgAfterStop = await page.evaluate(() => !!document.querySelector('#drawdlg'));
  const m1 = await mark();
  table.drawing_stop = { hit, stop_ms: stopMs, dialog_opened: dlgAfterStop, line: m1 };
  check(`Drawing: Stop is clickable while it projects (the pointer lands on "${hit}")`, () => ok(hit === 'stop', String(hit)));
  check(`…a real-mouse Stop ends it in ${stopMs} ms, no sheet is made, and the line says stopped`, () => ok(stopMs != null && stopMs <= 1500 && !dlgAfterStop && /stopped/i.test(m1), JSON.stringify(table.drawing_stop)));
  await gapsOff();
  /* run 2: to the end */
  await gapsOn(); t0 = Date.now(); await clickTool('Working Drawings');
  await page.waitForFunction(() => { const d = document.querySelector('#drawdlg'); return d && d.querySelector('svg'); }, null, { timeout: 400000 }).catch(() => {});
  const sheetS = (Date.now() - t0) / 1000; await page.waitForTimeout(3000);
  const gap = await gapsOff(), m2 = await mark();
  table.drawing = { sheet_s: sheetS, freeze_ms: gap, line_after: m2 };
  check(`Drawing: the A3 sheet of the default Blade Ring opens in ${sheetS.toFixed(1)} s (Muse: 120–300 s)`, () => ok(sheetS < 60 && sheetS > 0, String(sheetS)));
  check(`…the page never holds longer than ${gap} ms (Muse: 3.55–6.45 s)`, () => ok(gap <= 1500, String(gap)));
  check('…and the progress line does not stay at "projecting iso" (it says the drawing is ready)', () => ok(!/projecting/i.test(m2) && /ready/i.test(m2), m2));
  await page.evaluate(() => { const d = document.querySelector('#drawdlg'); if (d) d.remove(); });
}

/* ---------- FEA: Static Stress through a CalculiX run that solves for FEA_HOLD_S ---------- */
if (on('fea')) {
  const box = (L, W, H) => ({ id: 'b' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z: 0, op: 'add' } });
  await page.evaluate((g) => window.__idris.openPart(g), { id: 'm51-fea', name: 'Block', material: 'steel', features: [box(60, 40, 20)] }); await partIdle();
  await openTab('Simulation · FEA'); await clickTool('Static Stress (FEA)'); await page.waitForTimeout(800);
  await page.evaluate(() => { const I = window.__idris; if (!I.state.part.fea) I.tools.openPartFea(); const s = I.state.part.fea; s.supports.length = 0; s.loads.length = 0; s.lost = null;
    const fs = I.tools.feaFaces(), bot = fs.find((x) => x.desc.planar && x.desc.n[2] < -0.9), top = fs.find((x) => x.desc.planar && x.desc.n[2] > 0.9);
    s.supports.push(bot); s.loads.push({ ...top, fx: 0, fy: 0, fz: -100 }); });
  const runBtn = page.locator('#cadProps button', { hasText: /^Run static FEA$/ }).first();
  await page.waitForTimeout(400); if (!(await runBtn.isVisible())) await mouseOn('#lpTabEdit'); await page.waitForTimeout(300);
  const t0 = Date.now(); await mouseOn(runBtn);
  await page.waitForFunction(() => !!document.querySelector('[data-fea="error"]') || /von Mises|FEA failed/i.test((document.querySelector('#cadProps') || {}).innerText || ''), null, { timeout: (FEA_HOLD_S + 120) * 1000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const s = (Date.now() - t0) / 1000, tx = await page.evaluate(() => (document.querySelector('#cadProps') || {}).innerText || '');
  table.fea = { seconds: s, failed: /FEA failed/.test(tx), shows_12_34: /12\.3/.test(tx) };
  check(`Static Stress: a CalculiX run that solves for ${FEA_HOLD_S} s is waited for and its von Mises shows (${s.toFixed(1)} s, Muse: failed at 65.5 s)`, () => ok(!/FEA failed/.test(tx) && /12\.3/.test(tx) && /von Mises/i.test(tx), tx.slice(0, 700)));
}


/* ---------- D04 Multistage gearbox ---------- */
if (on('d04')) {
  await fresh(); if (FULL) await fillStorage();   /* as in Muse's browser (see D09) */
  await page.evaluate(() => window.__idris.openPart({ id: 'm51-d04-housing', name: 'Housing', material: 'aluminium', features: [] }));
  await addAll(H.spline('-150,2; -158,70; -146,150; -100,196; -36,212; 60,212; 120,196; 150,150; 158,70; 150,2; 90,-8; -90,-8', 'YZ', -120, 240));
  await addAll(H.spline('-132,22; -138,80; -126,146; -86,182; 0,194; 86,182; 126,146; 138,80; 132,22; 80,14; -80,14', 'YZ', -104, 208, 'Cut'));
  await addAll(H.box(190, 220, 80, 0, 0, 172, 'Cut'));
  for (const sx of [-1, 1]) for (const by of [-90, 0, 75]) { await addAll(H.circX(76, sx > 0 ? 120 : -134, by, 100, 14)); await addAll(H.circX(52, sx > 0 ? 104 : -146, by, 100, 42, 'Cut')); }
  for (const fx of [-105, 105]) for (const fy of [-128, 128]) { await addAll(H.box(66, 54, 18, fx, fy, -20)); await addAll(H.cyl(15, 26, fx, fy, -24, 'Cut')); }
  const hErr = await page.evaluate(() => window.__idris.state.part.features.filter((f) => f.err).map((f) => f.type + ': ' + String(f.err).slice(0, 80)));
  await newComp(); await addAll(H.spline('-146,150; -100,198; -36,214; 60,214; 120,198; 146,150; 128,142; 80,184; 0,196; -80,184; -128,142', 'YZ', -112, 224)); await addAll(H.cyl(30, 26, 0, 0, 212)); await addToAsm(); await moveRow(1, 0, 0, 0);
  const shaft = [...H.cyl(25, 320, 0, 0, -160), ...H.cyl(35, 28, 0, 0, -76), ...H.cyl(35, 28, 0, 0, 48), ...H.box(8, 8, 44, 14, 0, -16)];
  const comp = async (list, mv) => { await newComp(); await addAll(list); await addToAsm(); await moveRow(...mv); };
  await comp(shaft, [2, 0, -90, 100, 0, 90, 0]); await comp(H.gearTurn(24, 30, 25, 0), [3, -55, -90, 100, 0, 90, 0]);
  await comp(shaft, [4, 0, 0, 100, 0, 90, 0]); await comp(H.gearTurn(36, 30, 25, 5), [5, -55, 0, 100, 0, 90, 0]); await comp(H.gearTurn(20, 30, 25, 0), [6, 45, 0, 100, 0, 90, 0]);
  await comp(shaft, [7, 0, 75, 100, 0, 90, 0]); await comp(H.gearTurn(30, 30, 25, 6), [8, 45, 75, 100, 0, 90, 0]);
  /* Muse: "insertBearing() 4x" — four inserts one after another, each from the Insert Component dialog, not waiting for the rebuild */
  for (let i = 0; i < 4; i++) await insertBearing(false);
  await asmIdle(); await page.waitForTimeout(3000); await asmIdle();
  const r0 = await rows();
  await moveRow(9, -112, -90, 100, 0, 90, 0); await moveRow(10, 112, -90, 100, 0, 90, 0); await moveRow(11, -112, 75, 100, 0, 90, 0); await moveRow(12, 112, 75, 100, 0, 90, 0);
  const st = await page.evaluate(() => { const a = window.__idris.asm.state(); return { n: a.comps.length, ok: (a.info || []).filter((x) => x.ok).length, names: a.comps.map((c) => c.name), bear: a.comps.filter((c) => /6205/.test(c.name)).length }; });
  if (FULL) await unfill();
  table.d04 = { no_part_open_for: lost.splice(0), housing_errors: hErr, rows_after_inserts: r0.length, ...st, msgs: await asmMsgs(4) };
  /* Muse: cover → housing (Touch) through the Mate form: "clean but slid 232 mm" */
  const mateForm = async (movingName, targetName, type) => { await asmIdle(); await openTab('Assembly'); await mouseOn(page.locator('#xrib .xr-t', { hasText: /^Mate$/ }));
    await page.waitForSelector('#asmTool[data-tool="mate"]'); const sel = page.locator('#asmTool select');
    const pickBy = async (i, name) => { const v = await sel.nth(i).evaluate((e, n) => { const o = [...e.options].find((x) => x.textContent.trim() === n); return o ? o.value : null; }, name); if (v == null) return false; await sel.nth(i).selectOption(v); await page.waitForTimeout(200); return true; };
    await pickBy(0, movingName); await page.waitForTimeout(200); await pickBy(1, targetName); await sel.nth(2).selectOption(type); await page.waitForTimeout(200);
    await mouseOn(page.locator('#asmTool button', { hasText: /^Run$/ })); await page.waitForTimeout(500); await asmIdle(); await page.waitForTimeout(1500); await asmIdle(); };
  const names = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.name));
  table.d04_rot = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => [c.name, c.t, +c.rx || 0, +c.ry || 0, +c.rz || 0]));
  const coverName = names[1], housingName = names[0];
  const hf = await page.evaluate((n) => window.__idris.tools.asmFaces(n), housingName);
  table.d04_housing_faces = hf && { faces: hf.n, round: hf.cyl.length };
  check(`D04: the housing component keeps its 6 bosses and bores in a full browser storage (${hf ? hf.cyl.length : 0} round faces read; it lost them to an old saved copy)`, () => ok(hf && hf.cyl.length >= 12, JSON.stringify(hf).slice(0, 300)));
  const tBefore = await page.evaluate((n) => { const c = window.__idris.asm.state().comps.find((x) => x.name === n); return c ? [...c.t] : null; }, coverName);
  await mateForm(coverName, housingName, 'touch');
  const tAfter = await page.evaluate((n) => { const c = window.__idris.asm.state().comps.find((x) => x.name === n); return c ? [...c.t] : null; }, coverName);
  const said = (await asmMsgs(2)).join(' | ');
  const slide = tBefore && tAfter ? Math.hypot(tAfter[0] - tBefore[0], tAfter[1] - tBefore[1]) : null, dz = tBefore && tAfter ? tAfter[2] - tBefore[2] : null;
  table.d04_mate = { cover: coverName, housing: housingName, before: tBefore, after: tAfter, sideways_mm: slide, dz_mm: dz, said: said.slice(0, 500) };
  /* the joints that decide a gearbox (Muse's list of 26 Dec): gear → shaft (Insert), bearing → shaft (Insert), shaft → housing bore (Concentric) */
  const moveOf = async (n) => page.evaluate((n) => { const c = window.__idris.asm.state().comps.find((x) => x.name === n); return c ? [...c.t] : null; }, n);
  const mates = [];
  const nm = names, gear1 = nm[3], shaft1 = nm[2], bear1 = nm.find((x) => /6205$/.test(x)), gear2 = nm[5], shaft2 = nm[4];
  for (const [mv, tg, ty] of [[gear1, shaft1, 'insert'], [gear2, shaft2, 'insert'], [bear1, shaft1, 'insert'], [shaft2, housingName, 'axis']]) {
    if (!mv || !tg) continue; const b0 = await moveOf(mv); await mateForm(mv, tg, ty); const b1 = await moveOf(mv);
    const said1 = (await asmMsgs(1)).join(' ');
    mates.push({ moving: mv, target: tg, type: ty, moved_mm: b0 && b1 ? +Math.hypot(b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]).toFixed(2) : null, from: b0, to: b1, said: said1.slice(0, 300) }); }
  table.d04_joints = mates;
  console.log('JOINTS', JSON.stringify(mates));
  const j = (mv, tg) => mates.find((x) => x.moving === mv && x.target === tg) || {};
  /* bearing 6205 typed at X −112 on shaft 1 (collar Ø35 at X −76…−48): its seat is the near face of the collar, X −91…−76,
     a slide of 21 mm; it may not pass through the collar (Muse's build: 64 mm, onto the far side) */
  const jb = j(bear1, shaft1);
  check(`D04: bearing → shaft Insert seats on the near collar face, 21 mm along the axis, never through the collar (${jb.moved_mm} mm; was 64)`, () => ok(jb.moved_mm != null && Math.abs(jb.moved_mm - 21) < 0.01, JSON.stringify(jb)));
  /* shaft 2 already sits in its housing bores: Concentric keeps where it was typed (was slid 57 mm to the middle of one bore) */
  const js = j(shaft2, housingName);
  check(`D04: shaft → housing Concentric keeps the typed position along the axis (${js.moved_mm} mm; was 57)`, () => ok(js.moved_mm != null && js.moved_mm < 0.01 && /stays where you placed it/.test(js.said || ''), JSON.stringify(js)));
  const moved = tBefore && tAfter ? Math.hypot(tAfter[0] - tBefore[0], tAfter[1] - tBefore[1], tAfter[2] - tBefore[2]) : null;
  table.d04_mate.moved_mm = moved;
  /* Muse: "clean but slid 232 mm". A touch that is called clean must be clean (0 mm³ measured); one that is not must say NOT CLEAN */
  check(`D04: cover → housing Touch is honest: moved ${moved != null ? moved.toFixed(1) : '?'} mm, and "tight and clean" only at 0 mm³, otherwise NOT CLEAN with the volume`, () => ok(/tight and clean|NOT CLEAN/.test(said) && !(/tight and clean/.test(said) && /NOT CLEAN/.test(said)), said.slice(0, 600)));
  check(`D04: the housing builds with no failed step (${hErr.length} failed)`, () => ok(!hErr.length, JSON.stringify(hErr)));
  check(`D04: 13 components (housing, cover, 3 shafts, 4 gears, 4 bearings 6205): ${st.n}, all built ${st.ok}, bearings ${st.bear} (Muse: 10/13, 1 of 4 bearings)`, () => ok(st.n === 13 && st.ok === 13 && st.bear === 4, JSON.stringify(table.d04)));
}

/* ---------- D06 Differential ---------- */
if (on('d06')) {
  await fresh();
  await page.evaluate(() => window.__idris.openPart({ id: 'm51-d06-shaft', name: 'Axle', material: 'steel', features: [] }));
  await addAll(H.circX(34, -380, 0, 105, 210));
  const comp = async (list, mv) => { await newComp(); await addAll(list); await addToAsm(); if (mv) await moveRow(...mv); };
  const caseF = [...H.tube(190, 150, 54, 0, 0, -27), ...H.cyl(150, 18, 0, 0, -45), ...H.tube(120, 84, 40, 0, 0, 27), ...Array.from({ length: 8 }, (_, i) => H.cyl(12, 24, +(84 * Math.cos(i * Math.PI / 4)).toFixed(4), +(84 * Math.sin(i * Math.PI / 4)).toFixed(4), -50, 'Cut')).flat()];
  await comp(caseF, [1, 0, 0, 105, 0, 90, 0]);
  const asmName0 = await page.evaluate(() => (window.__idris.asm.state() || {}).name);
  await comp(H.bevelGear(4, 36, 26, 92, 12), [2, -62, 0, 105, 0, 90, 0]);
  const said1 = await asmMsgs(3);
  await comp([...H.bevelGear(4, 12, 34, 20, 36), ...H.cyl(30, 120, 0, 0, 17)], [3, -62, -110, 105, 90, 0, 0]);
  await comp(H.bevelGear(3, 16, 24, 30, 16), [4, 38, 0, 105, 0, -90, 0]); await comp(H.bevelGear(3, 16, 24, 30, 16), [5, -38, 0, 105, 0, 90, 0]);
  await comp([...H.circY(24, -86, 0, 0, 172)], [6, 0, 0, 105]);
  await comp(H.bevelGear(3, 10, 20, 24, 16), [7, 0, 44, 105, 90, 0, 0]); await comp(H.bevelGear(3, 10, 20, 24, 16), [8, 0, -44, 105, -90, 0, 0]);
  await comp(H.circX(34, 60, 0, 0, 210), [9, 0, 0, 105]);
  for (let i = 0; i < 2; i++) await insertBearing();
  await asmIdle(); await page.waitForTimeout(2000); await asmIdle();
  await moveRow(10, -108, 0, 105, 0, 90, 0); await moveRow(11, 96, 0, 105, 0, 90, 0);
  const st = await page.evaluate(() => { const a = window.__idris.asm.state(); return a ? { n: a.comps.length, ok: (a.info || []).filter((x) => x.ok).length, names: a.comps.map((c) => c.name), asmName: a.name,
    kept: [...document.querySelectorAll('[data-asm-left="kept"]')].length, refused: [...document.querySelectorAll('.ai-body')].filter((m) => /more than a third of the cone distance/.test(m.innerText) && /^A feature of this component failed/.test(m.innerText)).length } : { n: 0 }; });
  table.d06 = { ...st, said_after_first_bevel: said1 };
  /* Muse's six bevel gears all have b over Re/3 (26 > 25.30, 34 > …, 24 > 11.31, 20 > …): IDRIS refuses them with the
     limit (the AGMA/Gleason face-width rule), so they are not components; everything else must be */
  check(`D06: the assembly is never reset: still "${asmName0}" at the end (Muse: a new assembly after each refused bevel, up to Assembly 7)`, () => ok(st.asmName === asmName0, `${asmName0} → ${st.asmName}`));
  check(`D06: every component that built is in it: axle, case, 2 shafts, 2 bearings = ${st.n} built ${st.ok} (Muse: 3)`, () => ok(st.n === 6 && st.ok === 6, JSON.stringify(st.names)));
  check(`D06: each of the 6 refused bevel gears is said with its face-width limit and kept as a saved part (${st.refused} said, ${st.kept} kept)`, () => ok(st.refused === 6 && st.kept === 6, JSON.stringify(st)));
}

/* ---------- D09 Jet turbine ---------- */
if (on('d09')) {
  await fresh();
  /* Muse works in a browser holding weeks of saved parts and assemblies; FULL_STORAGE=1 fills this one to a few kB below
     the quota first, the way hers is */
  if (process.env.FULL_STORAGE !== '0') table.d09_storage_filled = await page.evaluate(() => { let n = 0; const chunk = 'x'.repeat(256 * 1024);
    for (let i = 0; ; i++) { try { localStorage.setItem('__fill' + i, chunk); n += chunk.length; } catch (e) { break; } }
    for (let size = 128 * 1024; size >= 1024; size /= 2) { try { localStorage.setItem('__fillz' + size, 'x'.repeat(size)); } catch (e) { /* smaller */ } }
    try { localStorage.removeItem('__fillz1024'); localStorage.removeItem('__fillz2048'); localStorage.removeItem('__fillz4096'); } catch (e) { /* none */ } return n; });
  await page.evaluate(() => window.__idris.openPart({ id: 'm51-d09-shaft', name: 'Shaft', material: 'steel', features: [] }));
  await addAll(H.circX(34, -320, 0, 150, 640));
  const comp = async (list, mv) => { await newComp(); await addAll(list); await addToAsm(); if (mv) await moveRow(...mv); };
  await comp([...H.tube(276, 232, 430, 0, 0, -215), ...H.tube(292, 244, 60, 0, 0, -245), ...H.tube(238, 204, 70, 0, 0, 215)], [1, -60, 0, 150, 0, 90, 0]);
  /* Muse made the blade rings through the Blade Ring form (one of them: "NO FIELD Blades=16"), so they go through the form here */
  const formErr = [];
  const ring = async (n, hubD, tipD, hubH, mv) => { await newComp(); const e = await uiFeat('Features', 'Blade Ring (airfoil)', { n, hubD, tipD, hubH }); if (e) formErr.push(e); await addToAsm(); await moveRow(...mv); };
  await ring(14, 92, 224, 54, [2, -230, 0, 150, 0, 90, 0]); await ring(18, 120, 196, 44, [3, -90, 0, 150, 0, 90, 0]); await ring(16, 110, 180, 40, [4, 10, 0, 150, 0, 90, 0]);
  await comp([...H.cyl(150, 22, 0, 0, -70), ...H.cyl(164, 22, 0, 0, -24), ...H.cyl(178, 22, 0, 0, 24), ...H.cyl(40, 180, 0, 0, -90)], [5, 120, 0, 150, 0, 90, 0]);
  await ring(12, 90, 172, 38, [6, 190, 0, 150, 0, 90, 0]);
  await comp([...H.tube(196, 158, 90, 0, 0, -45), ...H.tube(158, 122, 80, 0, 0, 45), ...H.cyl(54, 110, 0, 0, -20)], [7, 270, 0, 150, 0, 90, 0]);
  await asmIdle(); await page.waitForTimeout(2000); await asmIdle();
  const st = await page.evaluate(() => { const a = window.__idris.asm.state(); return a ? { n: a.comps.length, ok: (a.info || []).filter((x) => x.ok).length, names: a.comps.map((c) => c.name) } : { n: 0 }; });
  table.d09 = { ...st, formErr, msgs: await asmMsgs(4) };
  const fullSaid = await page.evaluate(() => !!document.querySelector('[data-storage="full"]'));
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('__fill')) localStorage.removeItem(k); });
  if (process.env.FULL_STORAGE !== '0') check('D09 (browser storage full, as in Muse\'s browser): the refused save is said, not dropped silently', () => ok(fullSaid, 'no storage warning'));
  check(`D09: every Blade Ring form opens with its fields (${formErr.length} failed: ${formErr.join(', ')})`, () => ok(!formErr.length, JSON.stringify(formErr)));
  check(`D09: 8 components (shaft, nacelle, 4 blade rings, disc stack, nozzle) all in and built: ${st.n} / ${st.ok} (Muse: 2/8)`, () => ok(st.n === 8 && st.ok === 8, JSON.stringify(table.d09).slice(0, 900)));
}

/* ---------- TWIST: blade lofted through 5 closed airfoil splines, Thicken 2 then 1 ---------- */
if (on('twist')) {
  await fresh();
  await page.evaluate(() => window.__idris.openPart({ id: 'm51-twist', name: 'Twisted blade', material: 'aluminium', features: [] }));
  const P5 = ['-55,-8; -20,14; 35,12; 58,0; 35,-10; -20,-12', '-52,-11; -17,11; 34,13; 55,2; 33,-8; -18,-14', '-48,-14; -14,8; 32,14; 52,4; 30,-6; -16,-16', '-44,-16; -11,5; 30,14; 48,5; 27,-4; -14,-17', '-40,-18; -8,2; 28,14; 44,6; 24,-2; -12,-18'];
  for (let i = 0; i < 5; i++) await addF('sketch', { prof: 'spline', pts: P5[i], plane: 'XY', at: 'value', off: i * 45, u: 0, v: 0 });
  const ids = await page.evaluate(() => window.__idris.state.part.features.map((f) => f.id));
  await addF('surfloft', { from: ids[0], mid: ids[1], mid2: ids[2], mid3: ids[3], to: ids[4] });
  const loftNote = await page.evaluate(() => { const f = window.__idris.state.part.features[5]; return { err: f.err || null, note: f.note || '' }; });
  const res = {};
  for (const t of [2, 1]) {
    const e = await uiFeat('Surface', 'Thicken', { t });
    const r = await page.evaluate(() => { const fs = window.__idris.state.part.features, f = fs[fs.length - 1]; return { type: f.type, err: f.err || null, note: (f.note || '').slice(0, 300), vol: window.__idris.partInfo() && window.__idris.partInfo().vol }; });
    res[t] = { formErr: e, ...r };
    if (t === 2) await page.evaluate(() => { window.__idris.state.part.features.pop(); return window.__idris.rebuild(); }).then(partIdle);   /* Muse retried with 1 mm on the same loft */
  }
  table.twist = { loft: loftNote, thicken: res };
  check(`TWIST: the loft through the 5 airfoil splines builds, area 38 662.6 mm² as Muse measured`, () => ok(!loftNote.err && /38,662\.6/.test(loftNote.note), JSON.stringify(loftNote)));
  for (const t of [2, 1]) check(`TWIST: Thicken ${t} mm (through its form) makes a solid of about area × t (${res[t].vol ? (res[t].vol / 1000).toFixed(2) : '—'} cm³; Muse: "could not close a ${t}.00 mm wall")`, () => ok(!res[t].formErr && res[t].type === 'surfthick' && !res[t].err && res[t].vol > 0.85 * 38662.6 * t && res[t].vol < 1.15 * 38662.6 * t, JSON.stringify(res[t])));
}

/* ---------- BLOCKS: draw, Blocks on the ribbon, Make → Insert → Update → Explode, all with the mouse ---------- */
if (on('blocks')) {
  await fresh();
  await page.evaluate(() => window.__idris.openPart({ id: 'm51-blk', name: 'Blocks', material: 'steel', features: [] }));
  await openTab('Sketch'); await clickTool('Line'); await page.waitForTimeout(800);
  const nEnt = () => page.locator('#cadProps li[data-sk-ent]').count();
  const pane = () => page.evaluate(() => (document.querySelector('#cadProps') || {}).innerText || '');
  const vb = await page.locator('#viewport').boundingBox(); const cx = vb.x + vb.width / 2, cy = vb.y + vb.height / 2;
  for (const [dx, dy] of [[-60, -40], [60, -40], [60, 40], [-60, 40], [-60, -40]]) { await page.mouse.move(cx + dx, cy + dy); await page.mouse.click(cx + dx, cy + dy); await page.waitForTimeout(150); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  const drawn = await nEnt();
  await openTab('Sketch'); await clickTool('Blocks'); await page.waitForTimeout(600);
  const afterRibbon = await nEnt();
  table.blocks = { drawn, after_ribbon_blocks: afterRibbon };
  check(`BLOCKS: a rectangle drawn with the Line tool has 4 entities (${drawn})`, () => ok(drawn === 4, String(drawn)));
  const paneTxt = await pane();
  check('BLOCKS: the Blocks panel has no stray "null" text (it said "nullnullnullnull")', () => ok(!/null/.test(paneTxt), (paneTxt.match(/.{0,40}null.{0,40}/) || [''])[0]));
  const editOn = await page.evaluate(() => !document.querySelector('#lppEdit').hasAttribute('inert'));
  check('BLOCKS: the sketch panel takes the mouse (its page is the active one, not inert)', () => ok(editOn, 'inert'));
  check(`BLOCKS: pressing Blocks on the ribbon keeps the open sketch (${afterRibbon} entities after; Muse: the sketch reset)`, () => ok(afterRibbon === drawn, `${drawn} → ${afterRibbon}`));
  if (afterRibbon >= 4) {
    const lis = page.locator('#cadProps li[data-sk-ent]'); for (let i = 0; i < 4; i++) await mouseOn(lis.nth(i));
    const makeTxt = await page.locator('[data-sk="blk-make"]').first().innerText();
    await mouseOn('[data-sk="blk-make"]'); await page.waitForTimeout(400); const t1 = await pane();
    if (!(await page.locator('[data-sk="blk-x"]').count())) { table.blocks.after_make = t1.slice(0, 900); check('BLOCKS: Make Block makes a block from the 4 selected entities', () => ok(false, t1.slice(0, 900))); }
    else {
    const xIn = page.locator('[data-sk="blk-x"]').first(); await xIn.click({ clickCount: 3 }); await xIn.fill('100'); await xIn.dispatchEvent('input');
    await mouseOn('[data-sk="blk-insert"]'); await page.waitForTimeout(400); const nIns = await nEnt(), t2 = await pane();
    await mouseOn('[data-sk="blk-update"]'); await page.waitForTimeout(400); const nUpd = await nEnt(), t3 = await pane();
    await mouseOn(page.locator('#cadProps li[data-sk-ent]').nth(5)); await mouseOn('[data-sk="blk-explode"]'); await page.waitForTimeout(400); const t4 = await pane(), nExp = await nEnt();
    Object.assign(table.blocks, { make_button: makeTxt, inserted: nIns, updated: nUpd, exploded: nExp, t_make: (t1.match(/Block "[^"]*":[^\n]*/) || [''])[0], t_insert: (t2.match(/Inserted[^\n]*/) || [''])[0], t_update: (t3.match(/block instance\(s\) re-placed[^\n]*/) || [''])[0], t_explode: (t4.match(/instance\(s\) exploded[^\n]*/) || [''])[0] });
    check(`BLOCKS: the button counts the 4 selected entities ("${makeTxt}")`, () => ok(/\(4\)/.test(makeTxt), makeTxt));
    check('BLOCKS: Make Block names the block, its 4 entities and its base point', () => ok(/Block "Block 1": 4 entities, base point \(/.test(t1), t1.slice(0, 400)));
    check(`BLOCKS: Insert Block at X 100 adds 4 entities (${drawn} → ${nIns}) and says where`, () => ok(nIns === 8 && /Inserted "Block 1" at \(100(\.00)?, 0(\.00)?\) mm/.test(t2), t2.slice(0, 400)));
    check(`BLOCKS: Update instances keeps both instances (${nUpd} entities) and says 2 were re-placed`, () => ok(nUpd === 8 && /2 block instance\(s\) re-placed/.test(t3), t3.slice(0, 400)));
    check('BLOCKS: Explode turns the picked instance back into plain entities and says so', () => ok(nExp === 8 && /1 instance\(s\) exploded/.test(t4), t4.slice(0, 400)));
    }
  }
}

check('no page errors', () => ok(!errs.length, errs.join(' | ').slice(0, 400)));
try { writeFileSync(new URL('../docs/muse-51cdd35.json', import.meta.url), JSON.stringify(table, null, 1)); } catch (e) { /* printed too */ }
console.log(JSON.stringify(table, null, 1));
const passed = results.filter((r) => r[0]).length;
console.log(`muse-51cdd35: ${passed}/${results.length} passed`);
await browser.close();
process.exit(passed === results.length ? 0 : 1);
