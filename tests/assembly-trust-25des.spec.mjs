/* Manual test 1–10 Assembly (25 Dec 2026): "the shapes are not assembled, parts float, nothing connects".
 *   1. mates you can trust: the face under the pointer lights up and is named before the click; a piston clicked onto
 *      its bore goes concentric AND slides into the bore; the click uses exactly the face shown;
 *   2. drag with snap: a dragged component snaps onto a facing flat face or a parallel axis;
 *   3. every component moves: Part1 (selected by clicking it in the view) and standard parts (placed beside the
 *      assembly, coordinates in the tree); the XY sketch takes an offset; the form button never disappears;
 *   4. circular component pattern about any axis (planetary: 4 planets in mesh);
 *   5. ring (internal) gear, bevel gear, blade ring (airfoil loft), volute casing;
 *   6. Move refuses letters and empty fields with a message.
 * Every number is read from the page's own OpenCascade build. */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); page.setDefaultTimeout(240000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => {
  const u = r.request().url();
  if (/\/catalog\/fastener/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ M: 'M8', pitch: 1.25, socket_head: { dk: 13, k: 8, s: 6, lengths: [10, 12, 16, 20, 25, 30, 35, 40] }, nut: { m: 6.8, s: 13 }, washer: { d1: 8.4, d2: 16, h: 1.6 } }) });
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.asm.snap, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const openTab = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(300); };
const clickTool = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-t')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(400); };
const idle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !document.querySelector('#assyLive') && !document.querySelector('#cchecks .cdot.run'); }, null, { timeout: 300000 });
const lastMsg = () => page.evaluate(() => { const m = [...document.querySelectorAll('.ai-body')]; return m.length ? m[m.length - 1].innerText : ''; });
const part = (n, feats) => ({ id: 'p-' + n, name: n, material: 'steel', features: feats });
const box = (L, W, H, z = 0) => ({ id: 'b' + Math.random().toString(36).slice(2, 6), type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z, op: 'add' } });
const cyl = (D, H, z = 0, op = 'add') => ({ id: 'c' + Math.random().toString(36).slice(2, 6), type: 'shape', p: { kind: 'cyl', D, H, x: 0, y: 0, z, op } });
const newAsm = async (parts, place) => {
  await page.evaluate((ps) => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = []; ps.forEach((p) => I.asm.insert(p)); }, parts);   // an open part would otherwise come in as Part1
  await page.waitForFunction((n) => { const a = window.__idris.asm.state(); return a && a.comps.length === n && a.info && a.info.length === n; }, parts.length, { timeout: 300000 }); await idle();
  if (place) { await page.evaluate((pl) => { const a = window.__idris.asm.state(); pl.forEach((q, i) => { if (q) Object.assign(a.comps[i], q, { placed: true }); }); a.clashDone = false; return window.__idris.asm.rebuild(false); }, place); await idle(); }
  return page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.cid));
};
const clash = async () => { await page.evaluate(() => window.__idris.asm.interference(true)); await page.waitForFunction(() => window.__idris.asm.state().clashDone === true, null, { timeout: 600000 }); return page.evaluate(() => window.__idris.asm.state().clash || []); };
/* the screen point of a kernel-coordinate point */
const screenOf = (pt) => page.evaluate((p) => { const v = window.__idris.asm.viewer(), c0 = v.center || [0, 0, 0], q = v.project([p[0] - c0[0], p[2] - c0[1], -p[1] - c0[2]]), r = v.canvas.getBoundingClientRect(); return q ? [r.left + q[0], r.top + q[1]] : null; }, pt);
/* scan the view for a pixel whose face is of `type` on component `cid` */
const findFace = (cid, type, box2) => page.evaluate(async ({ cid, type }) => {
  const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect();
  for (let y = r.top + 40; y < r.bottom - 40; y += 9) for (let x = r.left + 40; x < r.right - 40; x += 9) {
    const t = v.pickTriangle(x - r.left, y - r.top); if (!t) continue;
    const hv = await window.__idris.asm.hoverAt(x, y); if (hv && hv.cid === cid && hv.type === type) return [x, y];
  } return null; }, { cid, type });

/* ---------- 1. trusted mate: piston into bore ---------- */
await openTab('Assembly');
const block = part('Block', [box(80, 80, 100), cyl(40.2, 102, -1, 'cut')]);
const piston = part('Piston', [cyl(40, 50)]);
let ids = await newAsm([block, piston], [{ t: [0, 0, 0] }, { t: [140, 30, 0] }]);
await clickTool('Mate by clicking faces');
await page.waitForSelector('#asmClickMate'); await page.selectOption('#asmClickMate [data-cm-axial]', 'centre'); /* 31 Dec (Muse retest of 7af814d, intentional behaviour change): the default became "Concentric only"; this test checks the slide-in-to-the-middle option, so it chooses it, as a user would */
const pf = await findFace(ids[1], 'CYLINDRE'), bf = await findFace(ids[0], 'CYLINDRE');
check('a point on the piston side and a point inside the bore are found on screen', () => ok(pf && bf, JSON.stringify({ pf, bf })));
await page.mouse.move(pf[0], pf[1]); await page.waitForTimeout(600);
await page.mouse.move(pf[0] + 1, pf[1]); await page.waitForTimeout(900);
const tip = await page.evaluate(() => { const t = document.getElementById('asmHoverTip'); return t ? t.textContent : ''; });
const hov = await page.evaluate(() => (() => { const v = window.__idris.asm.viewer(); return !!(v.hovFace && v.hovFace.n > 3); })());
check('hovering the piston lights its round face and names it before the click', () => ok(hov && /Piston/.test(tip) && /round face Ø 40/.test(tip), tip));
await page.mouse.click(pf[0] + 1, pf[1]); await page.waitForTimeout(600);
const step = await page.evaluate(() => { const n = document.querySelector('#asmClickMate'); return n ? n.dataset.step + ' ' + n.innerText : ''; });
check('the first click takes exactly the shown face (step 2 names Piston, round face Ø 40)', () => ok(/^2/.test(step) && /Piston/.test(step) && /Ø 40/.test(step), step));
await page.mouse.move(bf[0], bf[1]); await page.waitForTimeout(900);
await page.mouse.click(bf[0], bf[1]); await idle(); await page.waitForTimeout(400);
const pin = await page.evaluate(() => { const a = window.__idris.asm.state(), b = a.info[1].bounds; return { cx: (b[0][0] + b[1][0]) / 2, cy: (b[0][1] + b[1][1]) / 2, z0: b[0][2], z1: b[1][2], clash: a.clash, done: a.clashDone }; });
const pinMsg = await lastMsg();
check('round on round: the piston is on the bore axis and slid into the middle of the bore (Z 25 … 75)', () => ok(Math.abs(pin.cx) < 1e-3 && Math.abs(pin.cy) < 1e-3 && Math.abs(pin.z0 - 25) < 1e-3 && Math.abs(pin.z1 - 75) < 1e-3, JSON.stringify(pin)));
check('the mate reports the clearance on diameter and no interference', () => ok(/clearance 0\.2/.test(pinMsg) && /Interference: none/.test(pinMsg), pinMsg));
await page.screenshot({ path: '/tmp/trust-piston.png' });

/* ---------- 2. drag with snap ---------- */
/* 26 Dec 2026 (manual test v2, asked by Arya): a component placed by a mate is no longer dragged, so the piston's mate is
   released first (as the Release button does) before it is put back up and dragged */
await page.evaluate(() => { const a = window.__idris.asm.state(); a.clickMates = []; a.comps[1].t = [140, 0, 102]; return window.__idris.asm.rebuild(false); }); await idle();
/* the piston's bottom is 2 mm above the block's top: with no motion the snap closes the gap */
const sn = await page.evaluate((cid) => window.__idris.asm.snap(cid, [-140, 0, 0]), ids[1]);
check('a drag that brings the piston over the block snaps it down onto the top face and onto the bore axis', () => ok(Math.abs(sn.corr[2] + 2) < 1e-6 && /axis/.test(sn.text) && /touching/.test(sn.text), JSON.stringify(sn)));
await clickTool('Drag with snap');
const p0 = await page.evaluate(() => window.__idris.asm.state().comps[1].t.slice());
const pp = await findFace(ids[1], 'PLANE');
await page.mouse.move(pp[0], pp[1]); await page.mouse.down(); await page.mouse.move(pp[0] - 60, pp[1], { steps: 8 }); await page.waitForTimeout(300); await page.mouse.up(); await idle(); await page.waitForTimeout(300);
const p1 = await page.evaluate(() => window.__idris.asm.state().comps[1].t.slice());
const dragMsg = await lastMsg();
check('a real mouse drag moves the component and reports where it is now', () => ok(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) > 1 && /moved to X/.test(dragMsg), JSON.stringify({ p0, p1, dragMsg })));
await clickTool('Drag with snap');

/* ---------- 3. every component moves ---------- */
ids = await newAsm([part('Base', [box(60, 60, 10)]), part('Top', [box(30, 30, 10)])]);
await page.evaluate(() => { window.__idris.asm.select(null); });
const c1 = await screenOf([24, -24, 10]);   // on the Base top, outside the Top block that sits on it
await page.mouse.click(c1[0], c1[1]); await page.waitForTimeout(500);
const sel1 = await page.evaluate(() => { const a = window.__idris.asm.state(); return { sel: document.querySelector('[data-assy-pos="x"]') ? 1 : 0, name: document.querySelector('#cadProps h2') ? document.querySelector('#cadProps h2').innerText : '' }; });
check('clicking Part1 (the first component) in the view selects it and opens its position fields', () => ok(sel1.sel === 1 && /Base/.test(sel1.name), JSON.stringify(sel1)));
await page.fill('[data-assy-pos="x"]', '-50'); await page.evaluate(() => document.querySelector('[data-assy-move]').click()); await idle();
let t0 = await page.evaluate(() => window.__idris.asm.state().comps[0].t);
check('Part1 moves like any other component (X −50)', () => ok(Math.abs(t0[0] + 50) < 1e-9, JSON.stringify(t0)));
await page.fill('[data-assy-pos="y"]', 'abc'); await page.evaluate(() => document.querySelector('[data-assy-move]').click()); await page.waitForTimeout(300);
let mv = await lastMsg(); t0 = await page.evaluate(() => window.__idris.asm.state().comps[0].t);
check('letters in a position field are refused with a message, the component stays', () => ok(/Not moved: Y “abc” is not a number/.test(mv) && Math.abs(t0[1]) < 1e-9, mv));
await page.fill('[data-assy-pos="y"]', ''); await page.evaluate(() => document.querySelector('[data-assy-move]').click()); await page.waitForTimeout(300);
mv = await lastMsg();
check('an empty position field is refused with a message', () => ok(/Y is empty/.test(mv), mv));
await page.evaluate(() => window.__idris.asm.nutWasher('nut', 'M8')); await idle();
const nut = await page.evaluate(() => { const a = window.__idris.asm.state(), c = a.comps[a.comps.length - 1], i = a.info.find((x) => x.cid === c.cid), row = document.querySelector(`[data-assy-row-pos="${c.cid}"]`); return { t: c.t, b: i.bounds, maxX: Math.max(...a.info.filter((x) => x.cid !== c.cid).map((x) => x.bounds[1][0])), row: row ? row.innerText : null, sel: a.comps.length && document.querySelector('[data-assy-pos="x"]') ? 1 : 0 }; });
check('a standard nut lands beside the assembly, not at the origin, and its tree row shows coordinates', () => ok(nut.b[0][0] > nut.maxX && /x \d/.test(nut.row || '') && /catalog/.test(nut.row), JSON.stringify(nut)));
await page.fill('[data-assy-pos="z"]', '40'); await page.fill('[data-assy-pos="rx"]', '90'); await page.evaluate(() => document.querySelector('[data-assy-move]').click()); await idle();
const nut2 = await page.evaluate(() => { const a = window.__idris.asm.state(), c = a.comps[a.comps.length - 1]; return { t: c.t, rx: c.rx }; });
check('the standard nut moves and turns about X like a part', () => ok(Math.abs(nut2.t[2] - 40) < 1e-9 && Math.abs(nut2.rx - 90) < 1e-9, JSON.stringify(nut2)));

/* XY sketch offset + the form button */
await page.evaluate(() => window.__idris.openPart({ id: 'sk', name: 'Offset sketch', material: 'steel', features: [{ id: 'a', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] }));
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 0; });
await openTab('Sketch'); await clickTool('Circle');
const offField = await page.evaluate(() => [...document.querySelectorAll('#cadProps label span:first-child')].map((n) => n.textContent.trim()));
check('the XY sketch form shows "Offset along the normal"', () => ok(offField.includes('Offset along the normal') && offField.includes('Place on'), JSON.stringify(offField)));
await page.evaluate(() => { const p = window.__idris.manual.part(); p.features.push({ id: 's', type: 'sketch', p: { prof: 'circle', D: 20, plane: 'XY', at: 'top', off: 5, u: 0, v: 0 } }, { id: 'e', type: 'push', p: { dist: 5, op: 'add', both: 'one' } }); return window.__idris.rebuild(); });
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 16000; }, null, { timeout: 120000 });
const offB = await page.evaluate(() => window.__idris.partInfo());
check('an XY sketch on the top with offset 5 mm starts 5 mm above the body (top of the extrusion at Z 20)', () => ok(Math.abs(offB.size[2] - 20) < 1e-6, JSON.stringify({ size: offB.size, vol: offB.vol })));
const btnDis = await page.evaluate(() => { const b = document.querySelector('[data-idris-action="form-ok"]'); return b ? b.disabled : null; });
check('the form button is present and never disabled', () => ok(btnDis === false, String(btnDis)));

/* ---------- 4 + 5. planetary: sun, planet, ring gear, circular pattern of the planet ---------- */
await openTab('Assembly');
const gp = (n, p) => part(n, [{ id: 'g', type: 'gear', p: { x: 0, y: 0, bl: 0.05, rot: 0, op: 'add', bore: 10, ...p } }]);
ids = await newAsm([gp('Sun', { m: 2, z: 24, b: 12 }), gp('Planet', { m: 2, z: 18, b: 12, rot: 10 }), gp('Ring', { kind: 'internal', m: 2, z: 60, b: 12, rim: 0 })],
  [{ t: [0, 0, 0] }, { t: [42, 0, 0] }, { t: [0, 0, 0] }]);
const ringB = await page.evaluate(() => window.__idris.asm.state().info[2]);
check('the ring gear builds with internal teeth: outside Ø 135 mm (automatic), hollow', () => ok(ringB.ok && Math.abs(ringB.bounds[1][0] - ringB.bounds[0][0] - 135) < 0.01 && ringB.vol < Math.PI * 67.5 ** 2 * 12 * 0.5, JSON.stringify({ b: ringB.bounds, v: ringB.vol })));
await page.evaluate((cid) => { window.__idris.asm.select(cid); const o = window.__idris.asm.patternArgs(); Object.assign(o, { kind: 'circular', count: 4, axis: 'Z', cx: 0, cy: 0, cz: 0, total: 360 }); return window.__idris.asm.run.pattern(); }, ids[1]);
await page.waitForFunction(() => window.__idris.asm.state().comps.length === 6, null, { timeout: 300000 }); await idle();
const planets = await page.evaluate(() => window.__idris.asm.state().comps.filter((c) => /Planet/.test(c.name)).map((c) => c.t.map((x) => Math.round(x * 1000) / 1000)));
check('circular pattern: 4 planets at 90° on the 42 mm circle', () => ok(planets.length === 4 && planets.some((t) => Math.abs(t[1] - 42) < 1e-3) && planets.some((t) => Math.abs(t[0] + 42) < 1e-3), JSON.stringify(planets)));
const pc = await clash();
check('sun z24 + 4 planets z18 + ring z60: all in mesh, Interference none (OpenCascade)', () => ok(pc.length === 0, JSON.stringify(pc)));
await page.screenshot({ path: '/tmp/trust-planetary.png' });

/* circular pattern about X keeps the solid: a turned copy has the box the rotation predicts */
ids = await newAsm([part('Arm', [box(20, 10, 60)])], [{ t: [0, 0, 10] }]);   // 10 mm off the axis, so the copies do not overlap
await page.evaluate((cid) => { window.__idris.asm.select(cid); const o = window.__idris.asm.patternArgs(); Object.assign(o, { kind: 'circular', count: 4, axis: 'X', cx: 0, cy: 0, cz: 0, total: 360 }); delete o.pd; return window.__idris.asm.run.pattern(); }, ids[0]);
await page.waitForFunction(() => window.__idris.asm.state().comps.length === 4, null, { timeout: 300000 }); await idle();
const armB = await page.evaluate(() => window.__idris.asm.state().info.map((x) => x.bounds.map((v) => v.map((q) => Math.round(q * 1000) / 1000))));
check('pattern about X: the copy at 90° lies along −Y, the one at 180° below the origin', () => ok(armB.length === 4 && armB.some((b) => Math.abs(b[0][1] + 70) < 1e-3 && Math.abs(b[1][2] - 5) < 1e-3) && armB.some((b) => Math.abs(b[0][2] + 70) < 1e-3), JSON.stringify(armB)));

/* bevel pair at 90° */
ids = await newAsm([gp('Bevel A', { kind: 'bevel', m: 3, z: 20, z2: 20, b: 12 }), gp('Bevel B', { kind: 'bevel', m: 3, z: 20, z2: 20, b: 12, rot: 9 })],
  [{ t: [0, 0, 0] }, { t: [30, 0, 30], ry: -90 }]);
const bc = await clash();
check('bevel gears z20/z20 at 90°, apexes together, mate turned 180°/20: Interference none', () => ok(bc.length === 0, JSON.stringify(bc)));
await page.screenshot({ path: '/tmp/trust-bevel.png' });

/* blade ring and volute */
const bl = await page.evaluate(async () => { const I = window.__idris; I.openPart({ id: 'fan', name: 'Fan', material: 'aluminium', features: [{ id: 'a', type: 'blades', p: { n: 6, hubD: 30, tipD: 90, hubH: 24, c1: 22, c2: 16, b1: 30, b2: 55, naca: '2412', x: 0, y: 0, z: 0, op: 'add' } }] });
  for (let i = 0; i < 900; i++) { await new Promise((r) => setTimeout(r, 200)); const p = I.manual.part(), inf = I.partInfo(); if (p.features[0].err) return { err: p.features[0].err }; if (inf && inf.vol > 0) return { size: inf.size, vol: inf.vol }; } return null; });
check('Blade Ring: 6 NACA 2412 blades lofted on the hub, tip Ø 90 mm', () => ok(bl && bl.size && Math.abs(bl.size[0] - 90) < 0.5 && bl.vol > Math.PI * 15 * 15 * 24, JSON.stringify(bl)));
const vo = await page.evaluate(async () => { const I = window.__idris; I.openPart({ id: 'vol', name: 'Volute', material: 'aluminium', features: [{ id: 'a', type: 'volute', p: { r0: 40, d0: 8, d1: 36, wall: 3, out: 60, x: 0, y: 0, z: 0, op: 'add' } }] });
  for (let i = 0; i < 900; i++) { await new Promise((r) => setTimeout(r, 200)); const p = I.manual.part(), inf = I.partInfo(); if (p.features[0].err) return { err: p.features[0].err }; if (inf && inf.vol > 0) return { size: inf.size, vol: inf.vol }; } return null; });
check('Volute Casing builds (spiral loft, wall 3 mm, outlet): height = end section + 2 walls = 42 mm', () => ok(vo && vo.size && Math.abs(vo.size[2] - 42) < 0.01, JSON.stringify(vo)));

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nassembly-trust-25des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
