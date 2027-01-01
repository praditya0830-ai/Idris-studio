/* Muse's manual retest of commit 4169199 (30 Dec 2026, score 47/100), kept as a permanent regression spec with her
 * design 04 (multistage gearbox) exactly as she built it, and her steps, with real mouse clicks where she clicked.
 * BASE_URL=http://127.0.0.1:3002 points it at the old commit to see the failures.
 *   CLICKMATE  Mate by clicking faces moved seats that were already right: bearing slid 110.5 mm along the axis
 *              ("clean"); cover → housing slid 232 mm (Component 2 extrusion surface → Part1 flat +X); Undo did not
 *              put it back.
 *   ADD04      10/13: bearing inserted 4×, 1 came in, the repeated inserts said nothing.
 *   ADDBUSY    Add to assembly clicked while the kernel was still building: the component vanished into saved parts.
 *   FEA        CalculiX live gave no answer in 120 s; the von Mises shown at 129.9 s came from voxel screening.
 * SECTIONS=… runs a subset. Writes docs/muse-4169199.json. */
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
let FEA_HOLD_S = +(process.env.FEA_HOLD_S || 8), feaResult = null;
let feaT0 = 0;
const feaDone = () => { const pos = [0, 0, 0, 60, 0, 0, 60, 40, 0, 0, 40, 0, 0, 0, 20, 60, 0, 20, 60, 40, 20, 0, 40, 20], idx = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 1, 5, 6, 1, 6, 2, 2, 6, 7, 2, 7, 3, 3, 7, 4, 3, 4, 0];
  return { success: true, status: 'done', job_id: 'j51', result: { engine: 'calculix', solver_version: 'stub', summary: { max_von_mises_mpa: 12.34, von_mises_p995_mpa: 11.9, max_displacement_mm: 0.0021, min_safety_factor: 19.04, screening: false, mass_kg: 0.377 }, material: { yield_mpa: 235 },
    surface: { positions: pos, indices: idx, von_mises: [1, 2, 3, 4, 12.34, 9, 8, 7], displacement: new Array(24).fill(0) } } }; };
let workerCaps = { deployed: true, worker: 'idris-fea', version: '0.5.0', gate: { state: 'running', started_s_ago: 12, done: [] }, analyses: { static_linear: { available: true, validated: false } } };
await page.route('**/*', async (r) => {
  const u = r.request().url();
  if (/\/fea3d\/capabilities/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workerCaps) });
  if (/\/fea3d\/wake/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  if (/\/part-check/.test(u)) {
    if (r.request().method() === 'POST') { feaT0 = Date.now(); return r.fulfill({ status: 202, contentType: 'application/json', body: JSON.stringify({ success: true, status: 'queued', job_id: 'j51', stage: 'Queued', progress: 0 }) }); }
    const el = (Date.now() - feaT0) / 1000;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(el < FEA_HOLD_S ? { success: true, status: 'running', job_id: 'j51', stage: 'Meshing and solving (CalculiX)', progress: 0.1 } : (feaResult ? feaResult() : feaDone())) }); }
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
const FAST = process.env.MUSE_FAST === '1';
const moveRow = async (row, x, y, z, rx = 0, ry = 0, rz = 0) => { if (FAST) await page.waitForTimeout(200); else await asmIdle(); const r = await rows(); const cid = (r[row] || [])[0];   /* Muse's rows count from 0 (row 0 = the first component) */ if (!cid) return false;
  await page.evaluate(([cid, ed]) => window.__idris.asm.move(cid, ed), [cid, { x, y, z, rx, ry, rz }]); if (!FAST) await asmIdle(); return true; };
const newComp = async () => { await asmIdle(); await page.evaluate(() => window.__idris.manual.newComp()); await page.waitForTimeout(300); };
const addToAsm = async () => { await page.evaluate(() => window.__idris.manual.finish()); await page.waitForTimeout(500); await asmIdle(); };
const asmMsgs = (k = 6) => page.evaluate((k) => [...document.querySelectorAll('.ai-body')].slice(-k).map((m) => m.innerText.slice(0, 220)), k);
/* Muse's own way (31 Dec, 4edc493 retest): her tool finds the button by its name on the page, then clicks its centre
   with the mouse. Once a bearing is in the assembly, the first button named "Deep groove ball bearing 6205" on the
   page is its tree row, under the dialog, not the card in it. */
const insertBearingMuse = async () => { await openTab('Assembly'); await clickTool('Insert Component'); await page.waitForSelector('#libdlg'); await page.waitForTimeout(200);
  const el = page.getByRole('button', { name: /Deep groove ball bearing 6205/ }).first(); const bb = await el.boundingBox().catch(() => null);
  const what = await el.evaluate((e) => (e.closest('#libdlg') ? 'card' : (e.className || e.tagName))).catch(() => 'none');
  if (bb) await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.waitForTimeout(300); return what; };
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
const clickFinish = async () => {   /* the real "Add to assembly" button, clicked as soon as it is on screen (Muse did not wait for the build) */
  const b = page.locator('#finishCompBtn').first(); await b.waitFor({ state: 'attached', timeout: 60000 }).catch(() => {});
  await b.scrollIntoViewIfNeeded().catch(() => {}); const bb = await b.boundingBox().catch(() => null); if (!bb) return 'no button';
  const dis = await b.isDisabled().catch(() => null);
  const at = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.closest('#finishCompBtn') ? 'button' : (e.id || e.className || e.tagName)) : null; }, [bb.x + bb.width / 2, bb.y + bb.height / 2]);
  if (at !== 'button') console.log('finish click lands on', at);
  await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); return dis ? 'disabled' : 'enabled'; };
const hoverTip = () => page.evaluate(() => ((document.querySelector('#asmHoverTip') || {}).textContent || ''));
/** a point on screen where the hover tip names `re` (a component and its face), found with the real mouse */
const findFace = async (name, re, near) => {
  const pts = await page.evaluate(([nm, near]) => { const I = window.__idris, a = I.asm.state(), v = I.asm.viewer(), i = a.comps.findIndex((c) => c.name === nm), vi = a.viewCids.indexOf((a.comps[i] || {}).cid), p = v.parts && v.parts[vi];
    if (!p || !p.tris) return []; const T = p.tris, n = T.length / 9, r = v.canvas.getBoundingClientRect(), c0 = v.center || [0, 0, 0], out = [], step = Math.max(1, Math.floor(n / 1500));
    for (let t = 0; t < n; t += step) { const o = t * 9, c = [0, 1, 2].map((k) => (T[o + k] + T[o + 3 + k] + T[o + 6 + k]) / 3), q = v.project(c);
      const w = [c[0] + c0[0], -(c[2] + c0[2]), c[1] + c0[1]], d = near ? Math.hypot(w[0] - near[0], w[1] - near[1], w[2] - near[2]) : 0;
      if (q && q[0] > 5 && q[1] > 5 && q[0] < r.width - 5 && q[1] < r.height - 5) out.push([r.left + q[0], r.top + q[1], d]); }
    out.sort((x, y) => x[2] - y[2]); return out.slice(0, 160); }, [name, near || null]);
  const seen = new Set();
  for (const [x, y] of pts) { await page.mouse.move(x, y); await page.waitForTimeout(110); const t = await hoverTip(); if (t) seen.add(t.split(' · click')[0]); if (t.startsWith(name + ' ·') && re.test(t)) return [x, y, t]; }
  console.log('findFace', name, String(re), 'saw', JSON.stringify([...seen].slice(0, 12)));
  return null; };
const posOf = (n) => page.evaluate((n) => { const c = window.__idris.asm.state().comps.find((x) => x.name === n); return c ? [...c.t] : null; }, n);
const dist = (p, q) => (p && q ? +Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]).toFixed(3) : null);

/* ---------- D04 Multistage gearbox, built as Muse built it; Add to assembly with the real button ---------- */
let D04 = null;
const buildD04 = async (finishByMouse) => {
  await fresh(); if (FULL) await fillStorage();   /* as in Muse's browser (see D09) */
  await page.evaluate(() => window.__idris.openPart({ id: 'm41-d04-housing', name: 'Housing', material: 'aluminium', features: [] }));
  await addAll(H.spline('-150,2; -158,70; -146,150; -100,196; -36,212; 60,212; 120,196; 150,150; 158,70; 150,2; 90,-8; -90,-8', 'YZ', -120, 240));
  await addAll(H.spline('-132,22; -138,80; -126,146; -86,182; 0,194; 86,182; 126,146; 138,80; 132,22; 80,14; -80,14', 'YZ', -104, 208, 'Cut'));
  await addAll(H.box(190, 220, 80, 0, 0, 172, 'Cut'));
  for (const sx of [-1, 1]) for (const by of [-90, 0, 75]) { await addAll(H.circX(76, sx > 0 ? 120 : -134, by, 100, 14)); await addAll(H.circX(52, sx > 0 ? 104 : -146, by, 100, 42, 'Cut')); }
  for (const fx of [-105, 105]) for (const fy of [-128, 128]) { await addAll(H.box(66, 54, 18, fx, fy, -20)); await addAll(H.cyl(15, 26, fx, fy, -24, 'Cut')); }
  const hErr = await page.evaluate(() => window.__idris.state.part.features.filter((f) => f.err).map((f) => f.type + ': ' + String(f.err).slice(0, 80)));
  await newComp(); await addAll(H.spline('-146,150; -100,198; -36,214; 60,214; 120,198; 146,150; 128,142; 80,184; 0,196; -80,184; -128,142', 'YZ', -112, 224)); await addAll(H.cyl(30, 26, 0, 0, 212)); await addToAsm(); await moveRow(1, 0, 0, 0);
  const shaft = [...H.cyl(25, 320, 0, 0, -160), ...H.cyl(35, 28, 0, 0, -76), ...H.cyl(35, 28, 0, 0, 48), ...H.box(8, 8, 44, 14, 0, -16)];
  const addToA = async () => { if (!finishByMouse) return addToAsm(); const s = await clickFinish(); await page.waitForTimeout(500); await asmIdle(); return s; };
  const comp = async (list, mv) => { await newComp(); await addAll(list); await addToA(); await moveRow(...mv); };
  await comp(shaft, [2, 0, -90, 100, 0, 90, 0]); await comp(H.gearTurn(24, 30, 25, 0), [3, -55, -90, 100, 0, 90, 0]);
  await comp(shaft, [4, 0, 0, 100, 0, 90, 0]); await comp(H.gearTurn(36, 30, 25, 5), [5, -55, 0, 100, 0, 90, 0]); await comp(H.gearTurn(20, 30, 25, 0), [6, 45, 0, 100, 0, 90, 0]);
  await comp(shaft, [7, 0, 75, 100, 0, 90, 0]); await comp(H.gearTurn(30, 30, 25, 6), [8, 45, 75, 100, 0, 90, 0]);
  return hErr; };

/* ---------- ADDBUSY: Add to assembly clicked with the real mouse while the kernel is still building ---------- */
if (on('addbusy')) {
  await fresh();
  await page.evaluate(() => window.__idris.openPart({ id: 'm41-ab-base', name: 'Base', material: 'steel', features: [{ id: 'b0', type: 'shape', p: { kind: 'box', L: 120, W: 80, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] }));
  await partIdle(); await newComp();
  const n0 = await page.evaluate(() => (window.__idris.asm.state() || { comps: [] }).comps.length);
  /* a heavy component (Muse's housing shell): every feature pushed at once, the build not waited for */
  const heavy = [...H.spline('-150,2; -158,70; -146,150; -100,196; -36,212; 60,212; 120,196; 150,150; 158,70; 150,2; 90,-8; -90,-8', 'YZ', -120, 240),
    ...H.spline('-132,22; -138,80; -126,146; -86,182; 0,194; 86,182; 126,146; 138,80; 132,22; 80,14; -80,14', 'YZ', -104, 208, 'Cut'), ...H.box(190, 220, 80, 0, 0, 172, 'Cut')];
  await page.evaluate(([list, ids]) => { const I = window.__idris, part = I.state.part; part.name = 'Shell';
    list.forEach(([type, p], k) => part.features.push({ id: ids[k], type, p: { ...I.tools.featDefaults(type), ...p } })); return void I.rebuild(); }, [heavy, heavy.map(() => nid())]);
  await page.waitForFunction(() => window.__idris.tools.partBusy(), null, { timeout: 20000 }).catch(() => {});
  const busyAtClick = await page.evaluate(() => !!window.__idris.tools.partBusy());
  const how = await clickFinish();
  const said0 = (await asmMsgs(1)).join(' ');
  await partIdle(); await page.waitForTimeout(1500); await asmIdle(); await page.waitForTimeout(1000);
  let st = await page.evaluate(() => { const I = window.__idris, a = I.asm.state(); return { open: a ? 'assembly' : (I.state.part ? 'part ' + I.state.part.name : 'none'), names: a ? a.comps.map((c) => c.name) : [] }; });
  /* Muse's next step: the next component */
  if (st.open !== 'assembly') { await newComp(); await page.waitForTimeout(800); await asmIdle(); }
  const st2 = await page.evaluate(() => { const I = window.__idris, a = I.asm.state(); return { names: a ? a.comps.map((c) => c.name) : (I.state.part && I.state.part.forAssy ? ['(part open)'] : []), kept: !!document.querySelector('[data-asm-left="kept"]') }; });
  if (await page.evaluate(() => !window.__idris.asm.state() && window.__idris.state.part && window.__idris.state.part.forAssy)) await addToAsm();
  const names3 = await page.evaluate(() => (window.__idris.asm.state() || { comps: [] }).comps.map((c) => c.name));
  table.addbusy = { busy_at_click: busyAtClick, button: how, said_at_click: said0.slice(0, 300), after_build: st, after_next_step: st2, n_before: n0, names_end: names3, msgs: await asmMsgs(3) };
  console.log('ADDBUSY', JSON.stringify(table.addbusy));
  check(`ADDBUSY: the Add click during the build (button ${how}, building ${busyAtClick}) says at once that it waits for the build`, () => ok(/as soon as (its|the) build|waits for the build|goes into the assembly when/i.test(said0), said0));
  check(`…and the component is in the assembly once its build ends (${JSON.stringify(st.names)}), not left as a saved part`, () => ok(st.open === 'assembly' && st.names.includes('Shell') && !st2.kept, JSON.stringify(table.addbusy)));
}

/* ---------- D04 + CLICKMATE + ADD04 ---------- */
if (on('d04') || on('clickmate') || on('add04') || on('interf')) {
  const hErr = await buildD04(true);
  /* Muse: "insertBearing() 4x", right after the last Add, each from the Insert Component dialog with the mouse */
  const insSaid = [];
  for (let i = 0; i < 4; i++) { const m0 = await page.evaluate(() => document.querySelectorAll('[data-asm-add]').length); await insertBearingMuse();
    insSaid.push(await page.evaluate((m0) => { const all = [...document.querySelectorAll('[data-asm-add]')].slice(m0); return all.map((x) => x.dataset.asmAdd + ': ' + x.textContent.slice(0, 120)).join(' | '); }, m0)); if (FAST) await moveRow(9 + i, i % 2 ? 112 : -112, i < 2 ? -90 : 75, 100, 0, 90, 0); }
  await asmIdle(); await page.waitForTimeout(3000); await asmIdle();
  const r0 = await rows();
  const bearRows = r0.map((r, i) => [i, r[1]]).filter((x) => /6205/.test(x[1]));
  table.add04 = { rows: r0.map((r) => r[1]), bearings: bearRows.length, msgs: await asmMsgs(6), housing_errors: hErr, no_part_open_for: lost.splice(0) };
  for (const [k, [i]] of bearRows.slice(0, 4).entries()) await moveRow(i, k % 2 ? 112 : -112, k < 2 ? -90 : 75, 100, 0, 90, 0);
  const st = await page.evaluate(() => { const a = window.__idris.asm.state(); return { n: a.comps.length, ok: (a.info || []).filter((x) => x.ok).length, names: a.comps.map((c) => c.name) }; });
  Object.assign(table.add04, st);
  console.log('ADD04', JSON.stringify(table.add04).slice(0, 1500));
  const addSaid = table.add04.msgs.join(' | ');
  check(`ADD04: 13 components with 4 bearings 6205 (${st.n} / ${bearRows.length}; Muse: 10/13, 1 of 4)`, () => ok(st.n === 13 && bearRows.length === 4 && st.ok === 13, JSON.stringify(table.add04).slice(0, 900)));
  const exact = st.names.filter((n) => n === 'Deep groove ball bearing 6205').length;
  check(`…the four identical bearings carry one name, "Deep groove ball bearing 6205" × ${exact} (7af814d: 1, then "6205 2/3/4")`, () => ok(exact === 4, JSON.stringify(st.names)));
  check(`…every one of the 4 bearing clicks answers at once ("Inserting … n × Deep groove ball bearing 6205")`, () => ok(insSaid.length === 4 && insSaid.every((t, k) => new RegExp('inserting: Inserting Deep groove ball bearing 6205 .* ' + (k + 1) + ' × Deep groove ball bearing 6205').test(t)), JSON.stringify(insSaid)));
  check('…each bearing insert is said in the chat ("Added … 6205" or where it was put)', () => ok((addSaid.match(/6205/g) || []).length >= 1, addSaid.slice(0, 600)));
  if (FULL) await unfill();
  D04 = st.names;
}
if (on('clickmate') && D04) {
  const housing = D04[0], cover = D04[1], bear = D04.find((x) => /6205/.test(x));
  await openTab('Assembly'); await clickTool('Mate by clicking faces'); await page.waitForSelector('#asmClickMate');
  const mates = [];
  const clickMate = async (mvName, mvRe, tgName, tgRe, view, near) => {
    await page.evaluate((v) => window.__idris.asm.viewer().setView(v), view); await page.waitForTimeout(900);
    const nearP = near || (await posOf(mvName));
    const p1 = await findFace(mvName, mvRe, nearP); if (!p1) return { error: 'no ' + mvRe + ' on ' + mvName };
    const before = await posOf(mvName); await page.mouse.click(p1[0], p1[1]); await page.waitForTimeout(400);
    const p2 = await findFace(tgName, tgRe, nearP); if (!p2) return { error: 'no ' + tgRe + ' on ' + tgName, moving: p1[2] };
    await page.mouse.click(p2[0], p2[1]); await page.waitForTimeout(800); await asmIdle(); await page.waitForTimeout(800); await asmIdle();
    const after = await posOf(mvName); return { moving: p1[2], target: p2[2], before, after, moved_mm: dist(before, after), said: (await asmMsgs(1)).join(' ').slice(0, 500) }; };
  /* 1. the bearing already sits in its housing bore (typed X −112, Y −90, Z 100): its face onto the bore */
  const m1 = await clickMate(bear, /face/, housing, /round face Ø 52/, 'left'); mates.push(['bearing→bore', m1]);
  /* 2. the bearing onto its shaft (it already sits on the shaft, Ø25) */
  const shaft1 = D04[2];
  const m2 = await clickMate(bear, /face/, shaft1, /round face Ø 25/, 'left'); mates.push(['bearing→shaft', m2]);
  /* 3. the cover already sits on the housing: its curved extrusion surface onto the housing flat +X */
  const m3 = await clickMate(cover, /extrusion|bspline|b-spline|surface|bezier/i, housing, /flat face \(\+X\)/, 'iso', [130, 0, 190]); mates.push(['cover→housing', m3]);
  /* Muse: "Undo does not put it back". Undo placement on the ribbon after the cover mate */
  if (m3 && m3.moved_mm > 1) { await openTab('Assembly'); await clickTool('Undo placement'); await page.waitForTimeout(800); await asmIdle();
    m3.after_undo = await posOf(cover); m3.undo_back_mm = dist(m3.before, m3.after_undo); await clickTool('Mate by clicking faces').catch(() => {}); }
  table.clickmate = mates; console.log('CLICKMATE', JSON.stringify(mates));
  for (const [nm, m] of mates.filter(([n]) => n !== 'cover→housing')) check(`CLICKMATE ${nm}: a seat that is already right does not move (${m.moved_mm} mm; Muse: bearing 110.5), and the reply says why`, () => ok(!m.error && m.moved_mm != null && m.moved_mm < 0.01 && /already|stays|not moved|tidak/i.test(m.said), JSON.stringify(m)));
  /* intentional change (Muse, da4b8cb retest, 31 Dec): the cover was never seated right (655 430 mm³ inside the housing);
     it is no longer refused but rests on the housing: moved only along +Z, 0 mm³, never the 232 mm along X of 4169199 */
  { const m = (mates.find(([n]) => n === 'cover→housing') || [])[1] || {}; const d = m.before && m.after ? m.after.map((x, k) => x - m.before[k]) : null;
    check(`CLICKMATE cover→housing: the cover rests on the housing (moved ${d ? d.map((x) => x.toFixed(2)).join(', ') : '?'} mm, only along Z) with 0 mm³, not 232 mm along X`, () => ok(!m.error && d && Math.abs(d[0]) < 0.01 && Math.abs(d[1]) < 0.01 && d[2] > 0 && /rests on/.test(m.said) && /0\.000 mm³/.test(m.said), JSON.stringify(m))); }
  /* 4. Undo: a mate that does move (gear 1 lifted 40 mm off its shaft, then mated back), then Undo placement on the ribbon */
  const gear1 = D04[3]; const g0 = await posOf(gear1);
  await page.evaluate(([n, t]) => { const a = window.__idris.asm.state(), c = a.comps.find((x) => x.name === n); return window.__idris.asm.move(c.cid, { x: t[0], y: t[1], z: t[2] + 40, rx: 0, ry: 90, rz: 0 }); }, [gear1, g0]); await asmIdle();
  const gUp = await posOf(gear1);
  if (!(await page.locator('#asmClickMate').count())) { await openTab('Assembly'); await clickTool('Mate by clicking faces'); }
  const m4 = await clickMate(gear1, /face/, shaft1, /round face Ø (25|35)/, 'left');
  const gMated = await posOf(gear1);
  await openTab('Assembly'); await clickTool('Undo placement'); await page.waitForTimeout(800); await asmIdle();
  const gUndo = await posOf(gear1);
  /* the same mate undone with the panel's "Undo last mate", then with Ctrl+Z, then mated twice and undone twice */
  if (!(await page.locator('#asmClickMate').count())) { await openTab('Assembly'); await clickTool('Mate by clicking faces'); }
  await clickMate(gear1, /face/, shaft1, /round face Ø (25|35)/, 'left', gUp);
  await mouseOn('#asmClickMate [data-cm-undo]').catch(() => {}); await page.waitForTimeout(800); await asmIdle(); const gPanel = await posOf(gear1);
  await clickMate(gear1, /face/, shaft1, /round face Ø (25|35)/, 'left', gUp);
  await page.evaluate(() => document.activeElement && document.activeElement.blur()); await page.keyboard.press('Control+z'); await page.waitForTimeout(800); await asmIdle(); const gCtrl = await posOf(gear1);
  table.undo = { gear: gear1, up: gUp, mated: gMated, after_undo: gUndo, after_panel_undo: gPanel, after_ctrl_z: gCtrl, mate: m4 };
  check(`UNDO: the panel's "Undo last mate" and Ctrl+Z put it back exactly too (${dist(gUp, gPanel)} / ${dist(gUp, gCtrl)} mm off)`, () => ok(dist(gUp, gPanel) < 0.001 && dist(gUp, gCtrl) < 0.001, JSON.stringify(table.undo)));
  console.log('UNDO', JSON.stringify(table.undo));
  check(`UNDO: Undo placement after a click mate puts the component back exactly (${dist(gUp, gUndo)} mm off; mate moved it ${dist(gUp, gMated)} mm)`, () => ok(dist(gUp, gMated) > 1 && dist(gUp, gUndo) < 0.001, JSON.stringify(table.undo)));
  /* leave design 04 as Muse built it for the sections after this one: gear 1 back where she typed it */
  await page.evaluate(([n, t]) => { const a = window.__idris.asm.state(), c = a.comps.find((x) => x.name === n); return window.__idris.asm.move(c.cid, { x: t[0], y: t[1], z: t[2], rx: 0, ry: 90, rz: 0 }); }, [gear1, g0]); await asmIdle();
  /* 5. Undo the cover mate of step 3 with the panel's own "Undo last mate" leaves it where it was too */
}
/* ---------- INTERF (da4b8cb retest): Interference Detection on Muse's finished design 04 ---------- */
if (on('interf') && D04) {
  /* Muse's browser: every part component of 04 is linked to its saved part (her keyway edit in Library → Saved parts
     reached both gears). In this run the parts were built in a filled storage, so link them the same way first. */
  if ((process.env.EDIT_PATH || 'button') === 'library') console.log('LINKED', JSON.stringify(await page.evaluate(() => { const a = window.__idris.asm.state(), l = JSON.parse(localStorage.getItem('idris-parts') || '[]'), out = [];
    for (const c of a.comps) { if (c.src !== 'part' || !c.part) continue; if (c.link && l.some((x) => x.id === c.link)) { out.push([c.name, 'linked']); continue; }
      const id = 'mu' + Math.random().toString(36).slice(2, 8), t = Date.now(); l.unshift({ ...JSON.parse(JSON.stringify(c.part)), id, name: c.name, t }); c.link = id; c.linkT = t; out.push([c.name, 'linked now']); }
    try { localStorage.setItem('idris-parts', JSON.stringify(l)); } catch (e) { out.push(['storage', String(e)]); } return out; })));
  console.log('INTERF state', JSON.stringify(await page.evaluate(() => ({ asm: !!window.__idris.asm.state(), part: !!window.__idris.state.part, xrib: (() => { const r = document.querySelector('#xrib'); return r ? r.getBoundingClientRect().height : null; })(), dlg: [...document.querySelectorAll('[role=dialog]')].map((d) => d.id), inert: document.querySelectorAll('[inert]').length }))));
  await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(300);
  await openTab('Assembly'); await clickTool('Interference Detection'); await page.waitForTimeout(1500); await asmIdle();
  await page.waitForFunction(() => window.__idris.asm.state().clashDone, null, { timeout: 300000 }).catch(() => {});
  const cl = await page.evaluate(() => { const a = window.__idris.asm.state(); return (a.clash || []).map((x) => ({ a: x.a, b: x.b, v: x.vol != null ? +(+x.vol).toFixed(1) : x.v, thread: !!x.thread })); });
  table.interf = cl; console.log('INTERF', JSON.stringify(cl));
  /* Muse: "mate rapat benar tanpa overlap": each gear mated onto its shaft and the cover onto the housing, by clicking faces */
  if (!(await page.locator('#asmClickMate').count())) { await openTab('Assembly'); await clickTool('Mate by clicking faces'); await page.waitForSelector('#asmClickMate'); }
  const cm = async (mvName, mvRe, tgName, tgRe, view, near, tgNear) => {
    const views = [view, 'iso', 'front', 'top', 'right'];
    const nearP = near || (await posOf(mvName)); let p1 = null, p2 = null;
    for (const v of views) { await page.evaluate((v) => window.__idris.asm.viewer().setView(v), v); await page.waitForTimeout(700); p1 = await findFace(mvName, mvRe, nearP); if (p1) break; }
    if (!p1) return { error: 'no ' + mvRe + ' on ' + mvName };
    const before = await posOf(mvName); await page.mouse.click(p1[0], p1[1]); await page.waitForTimeout(400);
    p2 = await findFace(tgName, tgRe, tgNear || nearP);
    for (const v of views) { if (p2) break; await page.evaluate((v) => window.__idris.asm.viewer().setView(v), v); await page.waitForTimeout(700); p2 = await findFace(tgName, tgRe, tgNear || nearP); }
    if (!p2) { await mouseOn('#asmClickMate [data-cm-reset]').catch(() => {}); return { error: 'no ' + tgRe + ' on ' + tgName, moving: p1[2] }; }
    await page.mouse.click(p2[0], p2[1]); await page.waitForTimeout(800); await asmIdle(); await page.waitForTimeout(800); await asmIdle();
    await page.waitForTimeout(1500); return { moving: p1[2], target: p2[2], moved_mm: dist(before, await posOf(mvName)), said: (await asmMsgs(3)).filter((t) => /Mated|Not mated|Interference .* by feature/.test(t)).join(' | ').slice(0, 900) }; };
  const N = D04, mates = [];
  /* the shaft is found where it sticks out of the housing (its ends at X ±150), the gear where it is */
  /* Muse's order (147aea5 retest): the cover mate first, then Interference: 5 pairs */
  const coverMate = await cm(N[1], /extrusion|bspline|surface/i, N[0], /face/, 'iso', [0, 0, 200]);
  await openTab('Assembly'); await clickTool('Interference Detection'); await page.waitForTimeout(1500); await asmIdle();
  await page.waitForFunction(() => window.__idris.asm.state().clashDone, null, { timeout: 300000 }).catch(() => {});
  const cl1 = await page.evaluate(() => (window.__idris.asm.state().clash || []).filter((x) => !x.thread).map((x) => ({ a: x.a, b: x.b, v: +(+x.v).toFixed(1) })));
  table.interf_after_cover = cl1; console.log('INTERF_AFTER_COVER', JSON.stringify(cl1));
  /* the gear pair: "Mesh the teeth" on its row, with the mouse */
  const gearRow = cl1.find((x) => [x.a, x.b].every((n) => [N[6], N[8]].includes(n)));
  let meshSaid = '';
  if (gearRow) { await mouseOn(page.locator(`[data-clash="${gearRow.a}|${gearRow.b}"] [data-idris-action="mesh-teeth"]`)).catch((e) => { meshSaid = 'no button: ' + e.message; });
    await page.waitForFunction(() => /Meshed:|No turn of/.test([...document.querySelectorAll('.ai-body')].slice(-3).map((x) => x.textContent).join(' ')), null, { timeout: 300000 }).catch(() => {});
    await asmIdle(); meshSaid = meshSaid || (await asmMsgs(2)).join(' ').slice(0, 400); }
  table.mesh = meshSaid; console.log('MESH', meshSaid);
  /* Muse's order (2551c34 retest): after Mesh, the 4 gear/shaft rows; each gets "Seat clean" with the mouse */
  await page.waitForFunction(() => window.__idris.asm.state().clashDone, null, { timeout: 300000 }).catch(() => {});
  const seatSaid = [];
  for (let k = 0; k < 4; k++) {
    const rows = await page.evaluate(() => [...document.querySelectorAll('.clash-row')].filter((r) => r.querySelector('[data-idris-action="seat-clean"]')).map((r) => r.dataset.clash));
    const todo = rows.find((r) => !seatSaid.some(([d]) => d === r)); if (!todo) break;
    const m0 = await page.evaluate(() => document.querySelectorAll('[data-seat]').length);
    await mouseOn(page.locator(`[data-clash="${todo}"] [data-idris-action="seat-clean"]`));
    await page.waitForFunction((m0) => document.querySelectorAll('[data-seat]').length > m0, m0, { timeout: 300000 }).catch(() => {});
    await asmIdle(); await page.waitForFunction(() => window.__idris.asm.state().clashDone, null, { timeout: 300000 }).catch(() => {});
    seatSaid.push([todo, await page.evaluate(() => { const e = [...document.querySelectorAll('[data-seat]')].pop(); return e ? e.dataset.seat + ': ' + e.textContent.slice(0, 400) : ''; })]); }
  const clS = await page.evaluate(() => (window.__idris.asm.state().clash || []).filter((x) => !x.thread).map((x) => ({ a: x.a, b: x.b, v: +(+x.v).toFixed(1) })));
  table.seat = { said: seatSaid, left: clS }; console.log('SEAT', JSON.stringify(table.seat).slice(0, 2500));
  check(`SEAT: after Mesh, "Seat clean" on each gear/shaft row clears the gears that have a clean seat within their width; the rest stay with the distance said (left: ${clS.map((x) => x.a + '/' + x.b + ' ' + x.v).join('; ') || 'none'})`, () => ok(seatSaid.length >= 2 && seatSaid.every(([, t]) => /^clean: .*0\.000 mm³|^not: .*(more than its own length|NOT CLEAN)/.test(t)) && clS.length < 4, JSON.stringify(table.seat)));
  if (!(await page.locator('#asmClickMate').count())) { await openTab('Assembly'); await clickTool('Mate by clicking faces'); await page.waitForSelector('#asmClickMate'); }
  for (const [g, sh, y] of [[3, 2, -90], [5, 4, 0], [6, 4, 0], [8, 7, 75]]) mates.push([N[g] + '→' + N[sh], await cm(N[g], /face/, N[sh], /round face Ø (25|35)/, 'left', null, [-155, y, 100])]);
  mates.push([N[1] + '→' + N[0], coverMate]);
  table.resolve = mates; console.log('RESOLVE', JSON.stringify(mates).slice(0, 2500));
  await openTab('Assembly'); await clickTool('Interference Detection'); await page.waitForTimeout(1500); await asmIdle();
  await page.waitForFunction(() => window.__idris.asm.state().clashDone, null, { timeout: 300000 }).catch(() => {});
  const cl2 = await page.evaluate(() => (window.__idris.asm.state().clash || []).filter((x) => !x.thread).map((x) => ({ a: x.a, b: x.b, v: +(+x.v).toFixed(1) })));
  table.interf_after = cl2; console.log('INTERF_AFTER', JSON.stringify(cl2));
  const pairLeft = (nm) => cl2.find((x) => nm === x.b + '→' + x.a || nm === x.a + '→' + x.b);
  check(`RESOLVE: every mate either leaves its pair clean or says NOT CLEAN with the volume and why (left: ${cl2.map((x) => x.a + '/' + x.b + ' ' + x.v).join('; ') || 'none'})`, () => ok(mates.every(([nm, m]) => !m.error && (!pairLeft(nm) || (/NOT CLEAN/.test(m.said) && new RegExp(String(Math.round(pairLeft(nm).v)).slice(0, 2)).test(m.said.replace(/,/g, ''))))), JSON.stringify({ cl2, mates })));
  const slides = mates.slice(0, 4).map(([n, m]) => [n, +(((m.said || '').match(/slid ([\d.,]+) mm along the axis/) || [0, '0'])[1].replace(/,/g, ''))]);
  check(`…no mate slides a gear along its shaft further than its own 30 mm width (${slides.map(([n, v]) => n + ' ' + v).join('; ')}; Muse 30 Dec: 80–352 mm)`, () => ok(slides.every(([, v]) => v <= 30.01), JSON.stringify(slides)));
  check(`INTERF after the cover mate (Muse's order): the cover pair is gone (${cl1.length} pairs left: ${cl1.map((x) => x.a + '/' + x.b + ' ' + x.v).join('; ')})`, () => ok(!cl1.some((x) => [x.a, x.b].includes(N[0]) && [x.a, x.b].includes(N[1])), JSON.stringify(cl1)));
  check(`MESH: "Mesh the teeth" on gear 20 / gear 30 finds the phase and the pair is gone ("${meshSaid.slice(0, 140)}")`, () => ok(/Meshed: .* 0 mm³/.test(meshSaid) && !cl2.some((x) => [x.a, x.b].every((n) => [N[6], N[8]].includes(n))), JSON.stringify({ meshSaid, cl2 })));
  check('…the cover mate forms (not refused) and says it rests on the housing with 0 mm³', () => { const m = mates[mates.length - 1][1]; ok(!m.error && /Mated/.test(m.said) && /0 mm³|0\.000 mm³/.test(m.said), JSON.stringify(m)); });
  check(`INTERF: as Muse placed design 04 (typed positions, no mates) the overlaps are reported with their volumes (${cl.filter((x) => !x.thread).length} pairs)`, () => ok(cl.every((x) => x.v > 0 && x.a && x.b), JSON.stringify(cl)));
}
/* ---------- REDESIGN (965f7f8 retest): the design change for the 2 pairs no placement can clear, proven by the kernel ----------
   Design 04 as typed: gears 20 and 30 at X 45 span X 45…75; the shafts' collar Ø35 spans X 48…76 (12 723.5 mm³ = 27 mm of
   the Ø35/Ø25 annulus), the key 8×8 spans X −16…28 at radius 10…18, the bearings start at X 104.5. Free length on the
   shaft: 28…48 = 20 mm and 76…104.5 = 28.5 mm, both shorter than the 30 mm gear, so no X clears them as modelled.
   The design-correct change: the two gears sit on the key (that is what the key is for): X = −14 (span −14…16, inside the
   key's −16…28), each with a keyway cut through its bore for the 8×8 key (+0.1 mm each side), 2 mm clear of gear 36 /
   gear 24 (X −48…−18 after Seat clean). Mesh phase stays (it does not depend on X). */
if (on('interf') && D04) {
  const N = D04;
  const keyway = (gid) => ({ id: gid, type: 'shape', p: { kind: 'box', L: 8.2, W: 8.2, H: 32, x: 14, y: 0, z: -1, op: 'cut' } });
  const before = await page.evaluate(() => (window.__idris.asm.state().clash || []).filter((x) => !x.thread).map((x) => [x.a, x.b, +(+x.v).toFixed(1)]));
  /* the keyway in each gear part, the way Muse did it (EDIT_PATH=library: Library → Saved parts → open, add, back to the
     assembly) or with the new button (default: click the gear, Edit this part, add, Back to the assembly) */
  const EDIT_PATH = process.env.EDIT_PATH || 'button';
  if (await page.locator('#asmClickMate').count()) await mouseOn(page.locator('#asmClickMate button', { hasText: /^Done$/ })).catch(() => {});
  const editPath = [];
  for (const [row, kid] of [[6, 'kw20'], [8, 'kw30']]) {
    const nm = N[row];
    if (EDIT_PATH === 'library') {
      const aid = await page.evaluate(() => window.__idris.asm.state().id);
      await page.evaluate((nm) => { const I = window.__idris, a = I.asm.state(), c = a.comps.find((x) => x.name === nm); const sp = JSON.parse(localStorage.getItem('idris-parts') || '[]').find((x) => x.id === c.link) || null; window.__kwSaved = sp ? { id: sp.id, rot: (sp.features.find((f) => f.type === 'gear') || { p: {} }).p.rot } : null; return I.openPart(sp); }, nm);
      await addAll([['shape', keyway(kid).p]]);
      await page.evaluate((aid) => window.__idris.manual.openAssy(aid), aid); await asmIdle(); await page.waitForTimeout(1200); await asmIdle();
      editPath.push([nm, 'library', await page.evaluate(() => window.__kwSaved)]);
    } else {
      /* the engineer clicks the component's row in the assembly tree (left panel) */
      const rowBtn = page.locator('#cadLeft .pft li button.pfn', { hasText: nm }).first(); const p1 = (await rowBtn.count()) ? [0, 0, 'tree row'] : null;
      if (p1) { await mouseOn(rowBtn); await page.waitForTimeout(600); }
      const btn = page.locator('[data-assy-row-edit]'); const has = await btn.count();
      const step = async (k, fn) => { console.log('EDITSTEP', nm, k); await Promise.race([fn(), new Promise((_, r) => setTimeout(() => r(new Error('step ' + k + ' over 120 s')), 120000))]); };
      if (has) { await step('edit', () => mouseOn(btn.first())); await step('partIdle', () => partIdle()); console.log('EDITSTEP part', JSON.stringify(await page.evaluate(() => { const p = window.__idris.state.part; return p && { name: p.name, n: p.features.length, editOf: p.editOf, back: !!document.querySelector('#backAsmBtn') }; })));
        await step('add', () => addAll([['shape', keyway(kid).p]])); await step('back', () => mouseOn('#backAsmBtn')); await page.waitForTimeout(800); await step('asmIdle', () => asmIdle()); await page.waitForTimeout(1200); await asmIdle(); }
      editPath.push([nm, 'button', has ? 'edited' : 'no Edit this part button', p1 && p1[2]]);
    }
  }
  console.log('REDESIGN edit', JSON.stringify(editPath));
  const rots = await page.evaluate(([a, b]) => window.__idris.asm.state().comps.filter((c) => c.name === a || c.name === b).map((c) => [c.name, (c.part.features.find((f) => f.type === 'gear') || { p: {} }).p.rot, c.part.features.length]), [N[6], N[8]]);
  console.log('REDESIGN rots', JSON.stringify(rots));
  /* then the two gears moved onto the key: X −14, their Y and Z as typed */
  /* their concentric mates hold them where they were ("Not moved: … placed by a mate"): Release the mate and move */
  const moveSaid = [];
  for (const [row, y] of [[6, 0], [8, 75]]) { await moveRow(row, -14, y, 100, 0, 90, 0);
    const chip = page.locator('button', { hasText: /^Release the mate and move$/ }).last(); const hasChip = await chip.count();
    if (hasChip) { await mouseOn(chip); await page.waitForTimeout(800); await asmIdle(); }
    moveSaid.push([N[row], hasChip ? 'chip' : 'no chip', (await asmMsgs(2)).join(' | ').slice(-260)]); }
  /* with its mate released (or in Muse's path, with no mate at all) a move is free and says so */
  await moveRow(6, -14, 0, 100, 0, 90, 0); moveSaid.push([N[6], 'again', (await asmMsgs(1)).join(' | ').slice(-260)]);
  console.log('REDESIGN moves', JSON.stringify(moveSaid));
  check('REDESIGN: a move with no mate holding it says "No mate holds it, so it moved freely"', () => ok(/No mate holds it/.test(moveSaid[moveSaid.length - 1][2]), JSON.stringify(moveSaid)));
  check('REDESIGN: each move either offers Release the mate and move (a mate holds it) or says no mate holds it', () => ok(moveSaid.every(([, c, t]) => c === 'chip' || /No mate holds it/.test(t)), JSON.stringify(moveSaid)));
  await asmIdle(); await page.waitForTimeout(1500); await asmIdle();
  const pos = await page.evaluate(([a, b]) => window.__idris.asm.state().comps.filter((c) => c.name === a || c.name === b).map((c) => [c.name, c.t]), [N[6], N[8]]);
  console.log('REDESIGN pos', JSON.stringify(pos));
  await openTab('Assembly'); await clickTool('Interference Detection'); await page.waitForTimeout(1500); await asmIdle();
  await page.waitForFunction(() => window.__idris.asm.state().clashDone, null, { timeout: 300000 }).catch(() => {});
  const after = await page.evaluate(() => { const a = window.__idris.asm.state(); return { clash: (a.clash || []).filter((x) => !x.thread).map((x) => [x.a, x.b, +(+x.v).toFixed(1)]), built: (a.info || []).filter((x) => x.ok).length, n: a.comps.length, vol: (a.info || []).map((x) => [x.name, x.vol != null ? +(+x.vol).toFixed(1) : null]) }; });
  table.redesign = { before, after }; console.log('REDESIGN', JSON.stringify(table.redesign).slice(0, 2000));
  check(`REDESIGN (${EDIT_PATH}): after the edits gear 30 keeps the meshed phase (${JSON.stringify(rots)})`, () => ok(rots.every(([, , n]) => n >= 2) && rots.filter(([nm]) => nm === N[8]).every(([, r]) => { const m = ((+r % 12) + 12) % 12; return m < 0.01 || m > 11.99; }), JSON.stringify({ rots, editPath })));
  check(`REDESIGN: gears 20 and 30 at X −14 on the key with a keyway 8.2 × 8.2: Interference ${after.clash.length} pairs (before: ${before.map((x) => x.join('/')).join('; ')}); all ${after.n} built`, () => ok(after.clash.length === 0 && after.built === after.n, JSON.stringify(table.redesign)));
}

/* ---------- CONCENTRIC (7af814d retest): a bearing inserted beside its shaft, then Mate by clicking faces with the default
   option; then Done, the panel opened again: Undo and the mate count ---------- */
if (on('concentric')) {
  await fresh();
  await page.evaluate(() => window.__idris.openPart({ id: 'm41-cc-shaft', name: 'Shaft', material: 'steel', features: [] }));
  await addAll(H.circX(25, -160, 0, 0, 320));
  await insertBearing(true); await asmIdle(); await page.waitForTimeout(1000); await asmIdle();
  const names = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.name)); const shaftN = names[0], bearN = names.find((n) => /6205/.test(n));
  await page.evaluate((n) => { const a = window.__idris.asm.state(), c = a.comps.find((x) => x.name === n); return window.__idris.asm.move(c.cid, { x: -120, y: 0, z: 80, rx: 0, ry: 90, rz: 0 }); }, bearN); await asmIdle();
  const b0 = await posOf(bearN);
  await openTab('Assembly'); await clickTool('Mate by clicking faces'); await page.waitForSelector('#asmClickMate');
  const optDefault = await page.evaluate(() => (document.querySelector('#asmClickMate [data-cm-axial]') || {}).value);
  await page.evaluate(() => window.__idris.asm.viewer().setView('front')); await page.waitForTimeout(900);
  const p1 = await findFace(bearN, /face/, b0); if (p1) { await page.mouse.click(p1[0], p1[1]); await page.waitForTimeout(400); }
  const p2 = await findFace(shaftN, /round face Ø 25/, [b0[0], 0, 0]); if (p2) { await page.mouse.click(p2[0], p2[1]); await page.waitForTimeout(800); await asmIdle(); await page.waitForTimeout(600); await asmIdle(); }
  const b1 = await posOf(bearN), said = (await asmMsgs(1)).join(' ').slice(0, 400);
  await mouseOn(page.locator('#asmClickMate button', { hasText: /^Done$/ })); await page.waitForTimeout(400);
  await openTab('Assembly'); await clickTool('Mate by clicking faces'); await page.waitForSelector('#asmClickMate');
  const undoVisible = await page.locator('#asmClickMate [data-cm-undo]').isVisible().catch(() => false);
  const count = await page.evaluate(() => (document.querySelector('#asmClickMate [data-cm-count]') || {}).textContent || '');
  if (undoVisible) { await mouseOn('#asmClickMate [data-cm-undo]'); await page.waitForTimeout(800); await asmIdle(); }
  const b2 = await posOf(bearN);
  /* Muse (700e68c): with mates = 0 a second Undo still read "Undo last mate" and undid the bearing's first Move */
  await page.waitForTimeout(500);
  const second = await page.evaluate(() => { const b = document.querySelector('#asmClickMate [data-cm-undo]'), c = document.querySelector('#asmClickMate [data-cm-count]'); return { text: b ? b.textContent : null, kind: b ? b.dataset.cmUndo : null, count: c ? c.textContent : '' }; });
  table.undo_second = second;
  check(`UNDO with 0 mates names the step it would undo, not "last mate" ("${second.text}"; ${second.count.trim()})`, () => ok(/: 0$/.test(second.count.trim()) && (second.text == null || (second.kind === 'other' && /not a mate/.test(second.text) && /move of/.test(second.text))), JSON.stringify(second)));
  table.concentric = { default_option: optDefault, picks: [p1 && p1[2], p2 && p2[2]], before: b0, mated: b1, axial_mm: b0 && b1 ? +Math.abs(b1[0] - b0[0]).toFixed(3) : null, lateral_mm: b0 && b1 ? +Math.hypot(b1[1] - b0[1], b1[2] - b0[2]).toFixed(3) : null, said, undo_after_reopen: undoVisible, count, after_undo: b2 };
  console.log('CONCENTRIC', JSON.stringify(table.concentric));
  check(`CONCENTRIC: default "Concentric only" lines the bearing up with the shaft without sliding along it (axial ${table.concentric.axial_mm} mm, sideways ${table.concentric.lateral_mm} mm; 7af814d slid it to the middle)`, () => ok(optDefault === 'keep' && p1 && p2 && table.concentric.axial_mm < 0.01 && table.concentric.lateral_mm > 1, JSON.stringify(table.concentric)));
  check(`UNDO after Done and reopening the panel is there and works (${undoVisible}, ${dist(b0, b2)} mm off); the mate count is a number ("${count}")`, () => ok(undoVisible && dist(b0, b2) < 0.001 && /: \d+$/.test(count.trim()), JSON.stringify(table.concentric)));
}

/* ---------- ADD04MUSE: four bearings inserted the way Muse's tool does it (find the button by name, click its centre) ---------- */
if (on('add04muse')) {
  await fresh();
  await page.evaluate(() => window.__idris.openPart({ id: 'm41-am-base', name: 'Base', material: 'steel', features: [{ id: 'b0', type: 'shape', p: { kind: 'box', L: 120, W: 80, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] }));
  await partIdle();
  const hit = [], rowsAfter = [], said = [];
  for (let i = 0; i < 4; i++) { const m0 = await page.evaluate(() => document.querySelectorAll('.ai-body').length);
    hit.push(await insertBearingMuse()); await page.waitForTimeout(1500); await asmIdle();
    rowsAfter.push(await page.evaluate(() => (window.__idris.asm.state() || { comps: [] }).comps.length));
    said.push(await page.evaluate((m0) => [...document.querySelectorAll('.ai-body')].slice(m0).map((x) => x.textContent.slice(0, 110)).join(' | '), m0)); }
  table.add04muse = { clicked: hit, rows_after_each: rowsAfter, said };
  console.log('ADD04MUSE', JSON.stringify(table.add04muse).slice(0, 1600));
  check(`ADD04MUSE: four bearings by name + mouse: rows ${rowsAfter.join(' → ')} (4edc493: stays at the first), each click lands on the card in the dialog (${hit.join(', ')})`, () => ok(rowsAfter.join() === '2,3,4,5' && hit.every((h) => h === 'card'), JSON.stringify(table.add04muse)));
}

/* ---------- KWPROBE: one shaft + gear 20 of design 04, the keyway change measured on its own ---------- */
if (on('kwprobe')) {
  await fresh();
  const shaft = [...H.cyl(25, 320, 0, 0, -160), ...H.cyl(35, 28, 0, 0, -76), ...H.cyl(35, 28, 0, 0, 48), ...H.box(8, 8, 44, 14, 0, -16)];
  await page.evaluate(() => window.__idris.openPart({ id: 'kw-shaft', name: 'Shaft', material: 'steel', features: [] })); await addAll(shaft);
  await newComp(); await addAll(H.gearTurn(20, 30, 25, 0)); await addToAsm();
  await moveRow(0, 0, 0, 100, 0, 90, 0); await moveRow(1, 45, 0, 100, 0, 90, 0);
  const run = async () => { await page.evaluate(() => window.__idris.asm.interference(true)); await asmIdle(); await page.waitForTimeout(500);
    return page.evaluate(() => { const a = window.__idris.asm.state(); return { clash: (a.clash || []).map((x) => [x.a, x.b, +(+x.v).toFixed(1)]), t: a.comps.map((c) => [c.name, c.t]), vol: (a.info || []).map((x) => +(+x.vol).toFixed(1)), bounds: (a.info || []).map((x) => x.bounds && x.bounds.map((b) => b.map((v) => Math.round(v)))) }; }); };
  const r0 = await run();
  await page.evaluate(async () => { const I = window.__idris, a = I.asm.state(), c = a.comps[1]; c.part.features.push({ id: 'kw', type: 'shape', p: { ...I.tools.featDefaults('shape'), kind: 'box', L: 8.2, W: 8.2, H: 32, x: 14, y: 0, z: -1, op: 'cut' } }); c.linkT = Date.now() + 1e7; await I.asm.rebuild(true); });
  await asmIdle(); const r1 = await run();
  for (const X of [-14, -12, -10]) { await moveRow(1, X, 0, 100, 0, 90, 0); const r = await run(); console.log('KW X', X, JSON.stringify(r).slice(0, 600)); }
  console.log('KW0', JSON.stringify(r0).slice(0, 700)); console.log('KW1', JSON.stringify(r1).slice(0, 700));
}

/* ---------- INSERTOPEN: Insert Component pressed while a new component is still open (no Add pressed) ---------- */
if (on('insertopen')) {
  await fresh();
  await page.evaluate(() => window.__idris.openPart({ id: 'm41-io-base', name: 'Base', material: 'steel', features: [{ id: 'b0', type: 'shape', p: { kind: 'box', L: 120, W: 80, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] }));
  await partIdle(); await newComp(); await page.evaluate(() => { window.__idris.state.part.name = 'Lid'; }); await addAll(H.box(120, 80, 10, 0, 0, 0));
  const aid0 = await page.evaluate(() => window.__idris.state.part.forAssy);
  for (let i = 0; i < 2; i++) await insertBearing(false);
  await asmIdle(); await page.waitForTimeout(2000); await asmIdle();
  const st = await page.evaluate(() => { const a = window.__idris.asm.state(); return a ? { id: a.id, name: a.name, names: a.comps.map((c) => c.name) } : null; });
  table.insertopen = { assembly_of_component: aid0, now: st, msgs: await asmMsgs(4) };
  console.log('INSERTOPEN', JSON.stringify(table.insertopen).slice(0, 900));
  check(`INSERTOPEN: the open component and both bearings land in its own assembly (${st && st.names.join(', ')}), not in a new one`, () => ok(st && st.id === aid0 && st.names.some((n) => /^Base/.test(n)) && st.names.includes('Lid') && st.names.filter((n) => /6205/.test(n)).length === 2, JSON.stringify(table.insertopen)));
}

/* ---------- FEA: the CalculiX worker did not answer; the voxel screening answer is labelled as such ---------- */
if (on('fea')) {
  /* 2551c34 retest: a mesh-convergence screening from a worker older than 0.5.0 says so */
  {
    const was = workerCaps; workerCaps = { ...workerCaps, version: '0.1.0', gate: undefined };
    feaResult = () => { const d = feaDone(); d.result.engine = 'calculix'; d.result.summary.screening = true; d.result.screening = true; d.result.screening_reason = 'the two mesh sizes moved more than the limit'; return d; };
    const box0 = { id: 'bq', type: 'shape', p: { kind: 'box', L: 60, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } };
    await fresh(); await page.evaluate((g) => window.__idris.openPart(g), { id: 'm41-fea0', name: 'Block', material: 'steel', features: [box0] }); await partIdle();
    await openTab('Simulation · FEA'); await clickTool('Static Stress (FEA)'); await page.waitForTimeout(2500);
    await page.evaluate(() => { const I = window.__idris; if (!I.state.part.fea) I.tools.openPartFea(); const s = I.state.part.fea; s.supports.length = 0; s.loads.length = 0; s.lost = null;
      const fs = I.tools.feaFaces(), bot = fs.find((x) => x.desc.planar && x.desc.n[2] < -0.9), top = fs.find((x) => x.desc.planar && x.desc.n[2] > 0.9); s.supports.push(bot); s.loads.push({ ...top, fx: 0, fy: 0, fz: -100 }); });
    const rb = page.locator('#cadProps button', { hasText: /^Run static FEA$/ }).first(); await page.waitForTimeout(400); await mouseOn(rb);
    await page.waitForFunction(() => /von Mises|FEA failed/i.test((document.querySelector('#cadProps') || {}).innerText || ''), null, { timeout: (FEA_HOLD_S + 120) * 1000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const t0 = await page.evaluate(() => (document.querySelector('#cadProps') || {}).innerText || '');
    table.fea_old_worker = t0.slice(0, 900);
    check('FEA: a mesh-convergence SCREENING from a worker older than 0.5.0 says the new rule is not live yet', () => ok(/SCREENING/.test(t0) && /live FEA worker is v0\.1\.0.*not live yet/s.test(t0), t0.slice(0, 900)));
    workerCaps = was; feaResult = null;
  }
  feaResult = () => { const d = feaDone(); d.result.engine = 'voxel'; d.result.summary.screening = true; d.result.screening = true;
    d.result.screening_reason = "the CalculiX worker did not answer: the FEA worker did not finish within 120 s; these are the voxel screening engine's numbers"; return d; };
  const box = (L, W, H) => ({ id: 'b' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z: 0, op: 'add' } });
  await fresh(); await page.evaluate((g) => window.__idris.openPart(g), { id: 'm41-fea', name: 'Block', material: 'steel', features: [box(60, 40, 20)] }); await partIdle();
  await openTab('Simulation · FEA'); await clickTool('Static Stress (FEA)'); await page.waitForTimeout(800);
  await page.evaluate(() => { const I = window.__idris; if (!I.state.part.fea) I.tools.openPartFea(); const s = I.state.part.fea; s.supports.length = 0; s.loads.length = 0; s.lost = null;
    const fs = I.tools.feaFaces(), bot = fs.find((x) => x.desc.planar && x.desc.n[2] < -0.9), top = fs.find((x) => x.desc.planar && x.desc.n[2] > 0.9);
    s.supports.push(bot); s.loads.push({ ...top, fx: 0, fy: 0, fz: -100 }); });
  /* Muse (da4b8cb): the worker version must be readable where Static Stress runs */
  await page.waitForTimeout(1500);
  await mouseOn(page.locator('#feaWorkerLine button', { hasText: /Check again/ })).catch(() => {}); await page.waitForTimeout(1500);
  const wl = await page.evaluate(() => { const e = document.querySelector('#feaWorkerLine'); if (!e) return null; const r = e.getBoundingClientRect(); return { text: e.textContent, onScreen: r.width > 0 && r.top >= 0 && r.bottom <= innerHeight, rect: [r.left, r.top, r.width, r.bottom], scroll: (e.closest("[class]") || {}).scrollTop, lpTab: (document.querySelector("#lpTabEdit") || {}).className }; });
  table.fea_worker_line = wl;
  check(`FEA: the Static Stress panel says which worker answers ("${wl && wl.text.slice(0, 80)}")`, () => ok(wl && wl.onScreen && /FEA worker: online · v0\.5\.0 · benchmark gate running/.test(wl.text), JSON.stringify(wl)));
  const runBtn = page.locator('#cadProps button', { hasText: /^Run static FEA$/ }).first();
  await page.waitForTimeout(400); if (!(await runBtn.isVisible())) await mouseOn('#lpTabEdit'); await page.waitForTimeout(300);
  await mouseOn(runBtn);
  await page.waitForTimeout(2500);
  const flt = await page.evaluate(() => { const d = document.querySelector('#feaFloat'); if (!d) return null; const r = d.getBoundingClientRect(), b = d.querySelector('button').getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
    return { text: d.textContent, inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth, cancelOnTop: !!(e && e.closest('#feaFloat')) }; });
  table.fea_float = flt;
  check(`FEA: while it runs, the progress and Cancel are on screen over the model ("${flt && flt.text.slice(0, 70)}")`, () => ok(flt && flt.inView && flt.cancelOnTop && /solving \d+ s of at most 240 s/.test(flt.text), JSON.stringify(flt)));
  await page.waitForFunction(() => /von Mises|FEA failed/i.test((document.querySelector('#cadProps') || {}).innerText || ''), null, { timeout: (FEA_HOLD_S + 120) * 1000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const tx = await page.evaluate(() => (document.querySelector('#cadProps') || {}).innerText || ''), box1 = await page.evaluate(() => ((document.querySelector('[data-fea="voxel"]') || {}).innerText || ''));
  table.fea = { voxel_box: box1, text: tx.slice(0, 600) };
  check(`FEA: a von Mises from the voxel fallback says first that it is not CalculiX and why ("${box1.slice(0, 90)}")`, () => ok(/Not a CalculiX result/.test(box1) && /did not finish within 120 s/.test(box1), tx.slice(0, 600)));
  /* Cancel on the floating line, with the mouse */
  await page.waitForTimeout(500); const runB = page.locator('#cadProps button', { hasText: /^Run static FEA$/ }).first();
  if (await runB.isVisible().catch(() => false)) { await mouseOn(runB); await page.waitForSelector('#feaFloat button', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(1000);
    await mouseOn('#feaFloat button').catch(() => {}); await page.waitForTimeout(1500); }
  const cancelled = await page.evaluate(() => !!document.querySelector('[data-fea="cancelled"]') && !document.querySelector('#feaFloat'));
  check('FEA: Cancel on the floating line stops the run ("Stopped after … Nothing here is a result")', () => ok(cancelled, 'not cancelled'));
  feaResult = null;
}

try { writeFileSync(new URL('../docs/muse-4169199.json', import.meta.url), JSON.stringify(table, null, 1)); } catch (e) { /* printed too */ }
console.log(JSON.stringify(table).slice(0, 4000));
const passed = results.filter((r) => r[0]).length;
console.log(`\n${passed}/${results.length} passed` + (errs.length ? ` · page errors: ${errs.slice(0, 3).join(' | ')}` : ''));
await browser.close();
process.exit(passed === results.length ? 0 : 1);
