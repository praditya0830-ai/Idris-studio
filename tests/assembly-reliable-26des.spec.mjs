/* Manual test 1–10 Assembly v2 (25 Dec 2026): "still overlapping and partly floating". Muse: compact shapes, joints not
 * right; click mate 1/10, interference 54 (V8) / 29 (inline-4) / 14 (turbine), the V6 interference timed out, the bevel
 * gear failed to rebuild, drag-snap moved parts that were already in place.
 *   1. reliable face choice in a crowded assembly: the second click looks through the moving part, a section hides
 *      what it cuts away from the pick, and the Mate form mates two components BY NAME, finding the faces itself;
 *   2. a flat face stored as a surface of extrusion is a flat face for coincident;
 *   3. drag moves only the selected component, from 6 px, never one placed by a mate; Move asks before releasing a mate;
 *   4. bevel gears: switching a spur form to Bevel brings the face width inside b ≤ Re/3; a differential pair builds;
 *   5. interference does not stall: pairs apart by mesh skip the boolean, unchanged pairs are not measured again,
 *      progress shows, and an expected press fit is named as such.
 * Every number is read from the page's own OpenCascade build. */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => {
  const u = r.request().url();
  if (/\/catalog\/fastener/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ M: 'M8', pitch: 1.25, socket_head: { dk: 13, k: 8, s: 6, lengths: [10, 12, 16, 20, 25, 30, 35, 40] }, nut: { m: 6.8, s: 13 }, washer: { d1: 8.4, d2: 16, h: 1.6 } }) });
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.asm.autoMate, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const openTab = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(300); };
const clickTool = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-t')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(400); };
const idle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !document.querySelector('#assyLive') && !document.querySelector('#cchecks .cdot.run'); }, null, { timeout: 600000 });
const lastMsg = () => page.evaluate(() => { const m = [...document.querySelectorAll('.ai-body')]; return m.length ? m[m.length - 1].innerText : ''; });
const part = (n, feats) => ({ id: 'p-' + n, name: n, material: 'steel', features: feats });
const box = (L, W, H, x = 0, y = 0, z = 0) => ({ id: 'b' + Math.random().toString(36).slice(2, 6), type: 'shape', p: { kind: 'box', L, W, H, x, y, z, op: 'add' } });
const cyl = (D, H, x = 0, y = 0, z = 0, op = 'add') => ({ id: 'c' + Math.random().toString(36).slice(2, 6), type: 'shape', p: { kind: 'cyl', D, H, x, y, z, op } });
const newAsm = async (parts, place) => {
  await page.evaluate((ps) => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = []; ps.forEach((p) => I.asm.insert(p)); }, parts);
  await page.waitForFunction((n) => { const a = window.__idris.asm.state(); return a && a.comps.length === n && a.info && a.info.length === n; }, parts.length, { timeout: 600000 }); await idle();
  if (place) { await page.evaluate((pl) => { const a = window.__idris.asm.state(); pl.forEach((q, i) => { if (q) Object.assign(a.comps[i], q, { placed: true }); }); a.clashDone = false; return window.__idris.asm.rebuild(false); }, place); await idle(); }
  return page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.cid));
};
const clash = async () => { await page.evaluate(() => window.__idris.asm.interference(true)); await page.waitForFunction(() => window.__idris.asm.state().clashDone === true, null, { timeout: 900000 }); return page.evaluate(() => ({ clash: window.__idris.asm.state().clash || [], stats: window.__idris.asm.clashStats() })); };
const screenOf = (pt) => page.evaluate((p) => { const v = window.__idris.asm.viewer(), c0 = v.center || [0, 0, 0], q = v.project([p[0] - c0[0], p[2] - c0[1], -p[1] - c0[2]]), r = v.canvas.getBoundingClientRect(); return q ? [r.left + q[0], r.top + q[1]] : null; }, pt);
const bounds = () => page.evaluate(() => window.__idris.asm.state().info.map((x) => x.bounds));

/* ---------- 1. a crowded engine block mated by name ---------- */
await openTab('Assembly');
const bx = [-75, -25, 25, 75];
const blockP = part('Block', [box(200, 60, 100), ...bx.map((x) => cyl(40.2, 102, x, 0, -1, 'cut'))]);
const pistons = bx.map((x, k) => part('Piston ' + (k + 1), [cyl(40, 50)]));
const head = part('Head', [box(200, 60, 20)]);
let ids = await newAsm([blockP, ...pistons, head], [{ t: [0, 0, 0] }, ...bx.map((x, k) => ({ t: [x + 9, 14, 130 + k * 7] })), { t: [6, -40, 160] }]);
for (let k = 1; k <= 4; k++) await page.evaluate(([m, t]) => window.__idris.asm.autoMate(m, t, 'axis'), [ids[k], ids[0]]), await idle();
await page.evaluate(([m, t]) => window.__idris.asm.autoMate(m, t, 'touch'), [ids[5], ids[0]]); await idle();
let B = await bounds();
const pinOk = bx.every((x, k) => { const b = B[k + 1]; return Math.abs((b[0][0] + b[1][0]) / 2 - x) < 1e-3 && Math.abs((b[0][1] + b[1][1]) / 2) < 1e-3 && Math.abs(b[0][2] - 25) < 1e-3; });
check('Mate by name, round faces: each of 4 pistons goes onto its own bore axis and into the middle of the bore', () => ok(pinOk, JSON.stringify(B.slice(1, 5))));
check('Mate by name, flat faces: the head lies on the block top (Z 100), X and Y unchanged', () => ok(Math.abs(B[5][0][2] - 100) < 1e-3 && Math.abs((B[5][0][0] + B[5][1][0]) / 2 - 6) < 1e-3, JSON.stringify(B[5])));
let C = await clash();
check('the engine block assembly: Interference none (OpenCascade)', () => ok(C.clash.length === 0, JSON.stringify(C.clash)));
const mm = await lastMsg();
check('the mate message names the faces it used and the fit', () => ok(/touch: a flat face of Head/.test(mm) || /clearance 0\.2/.test(mm), mm));
const lockRow = await page.evaluate((cid) => { window.__idris.asm.select(cid); return !!document.querySelector(`[data-assy-locked="${cid}"]`); }, ids[1]);
check('a mated piston shows that a mate placed it', () => ok(lockRow, 'no lock note'));
await page.screenshot({ path: '/tmp/reliable-engine.png' });

/* ---------- 3. drag and Move respect the mates ---------- */
const findPx = (cid) => page.evaluate(async (cid) => { const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect();
  for (let y = r.top + 60; y < r.bottom - 60; y += 11) for (let x = r.left + 60; x < r.right - 60; x += 11) { const hv = await window.__idris.asm.hoverAt(x, y); if (hv && hv.cid === cid) return [x, y]; } return null; }, cid);
const before = await page.evaluate(() => window.__idris.asm.state().comps[1].t.slice());
const headPx = await findPx(ids[5]), blockPx = await findPx(ids[0]);
await page.evaluate(() => window.__idris.asm.dragMode(true));
await page.evaluate((cid) => window.__idris.asm.select(cid), ids[5]);
const headT0 = await page.evaluate(() => window.__idris.asm.state().comps[5].t.slice());
await page.mouse.move(headPx[0], headPx[1]); await page.mouse.down(); await page.mouse.move(headPx[0] + 80, headPx[1] - 30, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500);
let after = await page.evaluate(() => window.__idris.asm.state().comps[5].t.slice()), dm = await lastMsg();
check('a drag on the head placed by a mate does not move it, and says why', () => ok(JSON.stringify(after) === JSON.stringify(headT0) && /placed by a mate/.test(dm), JSON.stringify({ after, dm })));
/* a press on a component that is not selected only selects it */
const blockT0 = await page.evaluate(() => window.__idris.asm.state().comps[0].t.slice());
await page.mouse.move(blockPx[0], blockPx[1]); await page.mouse.down(); await page.mouse.move(blockPx[0] + 60, blockPx[1], { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500);
const blockT1 = await page.evaluate(() => window.__idris.asm.state().comps[0].t.slice()), selNow = await page.evaluate(() => { const n = document.querySelector('#cadProps h2'); return n ? n.innerText : ''; });
check('pressing on a component that is not selected selects it and does not move it', () => ok(JSON.stringify(blockT0) === JSON.stringify(blockT1) && /Block/.test(selNow), JSON.stringify({ blockT0, blockT1, selNow })));
/* the selected block, dragged less than 6 px, does not move */
await page.mouse.move(blockPx[0], blockPx[1]); await page.mouse.down(); await page.mouse.move(blockPx[0] + 3, blockPx[1] + 2, { steps: 2 }); await page.mouse.up(); await page.waitForTimeout(400);
const blockT2 = await page.evaluate(() => window.__idris.asm.state().comps[0].t.slice());
check('a 3 px wobble on the selected component is a click, not a move', () => ok(JSON.stringify(blockT2) === JSON.stringify(blockT0), JSON.stringify(blockT2)));
await page.evaluate(() => window.__idris.asm.dragMode(false));
/* Move fields on a mated piston: refused with a chip, the chip releases and moves */
await page.evaluate((cid) => window.__idris.asm.move(cid, { x: -75, y: 0, z: 40, rx: 0, ry: 0, rz: 0 }), ids[1]); await page.waitForTimeout(400);
dm = await lastMsg(); after = await page.evaluate(() => window.__idris.asm.state().comps[1].t.slice());
check('Move on a mated piston is refused and offers to release the mate', () => ok(/Not moved: Piston 1 is placed by a mate onto Block/.test(dm) && JSON.stringify(after) === JSON.stringify(before), dm));
await page.evaluate(() => { const b = [...document.querySelectorAll('button')].reverse().find((x) => /Release the mate and move/.test(x.textContent)); b.click(); }); await idle();
after = await page.evaluate(() => window.__idris.asm.state().comps[1].t.slice());
check('“Release the mate and move” moves it (Z 40)', () => ok(Math.abs(after[2] - 40) < 1e-9, JSON.stringify(after)));

/* ---------- 1b. the second mate click looks through the moving part ---------- */
await clickTool('Mate by clicking faces');
/* a pixel on the head with the block right behind it */
const hp = await page.evaluate(async ([hc, bc]) => { const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect(), a = window.__idris.asm.state(), hi = a.viewCids.indexOf(hc), bi = a.viewCids.indexOf(bc);
  for (let y = r.top + 60; y < r.bottom - 60; y += 9) for (let x = r.left + 60; x < r.right - 60; x += 9) { const t1 = v.pickTriangle(x - r.left, y - r.top); if (!t1 || t1.i !== hi) continue;
    const t2 = v.pickTriangle(x - r.left, y - r.top, { skip: new Set([hi]) }); if (t2 && t2.i === bi) return [x, y]; } return null; }, [ids[5], ids[0]]);
await page.mouse.move(hp[0], hp[1]); await page.waitForTimeout(700); await page.mouse.click(hp[0], hp[1]); await page.waitForTimeout(700);
const step1 = await page.evaluate(() => { const n = document.querySelector('#asmClickMate'); return n ? n.dataset.step : null; });
const look = await page.evaluate(async ([x, y]) => window.__idris.asm.hoverAt(x, y), hp);
check('after the head is picked to move, the same pixel now names the block behind it (step 2 looks through)', () => ok(step1 === '2' && look && look.name === 'Block', JSON.stringify({ step1, look })));
await page.evaluate(() => { const b = [...document.querySelectorAll('#asmClickMate button')].find((x) => /Done|Selesai/.test(x.textContent)); if (b) b.click(); });

/* ---------- 2. a flat face stored as a surface of extrusion ---------- */
const splineSide = part('Spline cover', [{ id: 'sk', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 0, u: 0, v: 0, dims: [], rels: [],
  ents: [{ id: 'e1', t: 'line', a: [0, 0], b: [40, 0], c: 0 }, { id: 'e2', t: 'line', a: [40, 0], b: [40, 30], c: 0 }, { id: 'e3', t: 'spline', pts: [[40, 30], [27, 30], [13, 30], [0, 30]], c: 0 }, { id: 'e4', t: 'line', a: [0, 30], b: [0, 0], c: 0 }] } },
  { id: 'ex', type: 'push', p: { dist: 10, op: 'add', both: 'one' } }]);
ids = await newAsm([splineSide, part('Lug', [box(20, 10, 10)])], [{ t: [0, 0, 0] }, { t: [20, 60, 0] }]);
const fsp = await page.evaluate(([c]) => window.__idris.asm.faceAt(c, [20, 30, 5]), ids);
check('the face drawn with a straight spline is read as a flat face (normal +Y)', () => ok(fsp && fsp.type === 'PLANE' && Math.abs(fsp.n[1] - 1) < 1e-6, JSON.stringify(fsp)));
await page.evaluate(([c, t]) => window.__idris.asm.autoMate(c, t, 'touch'), [ids[1], ids[0]]); await idle();
B = await bounds();
check('a block mates onto that face by Coincident: it now touches Y 30', () => ok(Math.abs(B[1][0][1] - 30) < 1e-3, JSON.stringify(B[1])));

/* ---------- 1c. insert: a bolt seats its head on the cover ---------- */
ids = await newAsm([part('Cover', [box(60, 60, 10), cyl(9, 12, 0, 0, -1, 'cut')])], [{ t: [0, 0, 0] }]);
await page.evaluate(() => window.__idris.asm.insertBolt('M8'));
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.comps.length === 2 && a.info.length === 2 && a.info.every((x) => x.ok); }, null, { timeout: 300000 }); await idle();
ids = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.cid));
await page.evaluate(([b, t]) => window.__idris.asm.autoMate(b, t, 'insert'), [ids[1], ids[0]]); await idle();
B = await bounds();
const bm = await lastMsg();
const shankB = B[1];
check('Insert: the M8 bolt is on the Ø9 hole axis and its head sits on the cover top', () => ok(ids.length === 2 && Math.abs((shankB[0][0] + shankB[1][0]) / 2) < 1e-3 && Math.abs((shankB[0][1] + shankB[1][1]) / 2) < 1e-3 && /seated on the facing flat face/.test(bm) && Math.abs(shankB[1][2] - 18) < 1e-3, JSON.stringify({ shankB, bm })));

/* ---------- 5. press fit named; interference progressive and cached ---------- */
ids = await newAsm([part('Hub', [cyl(60, 20), cyl(20, 22, 0, 0, -1, 'cut')]), part('Pin', [cyl(20.05, 40)])], [{ t: [0, 0, 0] }, { t: [70, 10, 0] }]);
await page.evaluate(([m, t]) => window.__idris.asm.autoMate(m, t, 'axis'), [ids[1], ids[0]]); await idle();
C = await clash();
check('a pin Ø20.05 in a Ø20 bore overlaps, and the overlap is named as the press fit of its mate', () => ok(C.clash.length === 1 && /press fit, interference 0\.050 mm on Ø 20\.000 mm/.test(C.clash[0].fit || ''), JSON.stringify(C.clash)));

const heavy = [
  { id: 'n', name: 'Nacelle', material: 'aluminium', features: [{ id: 'a', type: 'shape', p: { kind: 'tube', D: 200, Di: 190, H: 300, x: 0, y: 0, z: 0, op: 'add' } }] },
  { id: 'f', name: 'Fan', material: 'aluminium', features: [{ id: 'a', type: 'blades', p: { n: 10, hubD: 40, tipD: 180, hubH: 30, c1: 28, c2: 20, b1: 30, b2: 60, naca: '4412', x: 0, y: 0, z: 0, op: 'add' } }] },
  ...Array.from({ length: 8 }, (_, i) => ({ id: 'd' + i, name: 'Disc ' + (i + 1), material: 'steel', features: [{ id: 'a', type: 'shape', p: { kind: 'cyl', D: 150 - i * 8, H: 12, x: 0, y: 0, z: 0, op: 'add' } }] })),
];
ids = await newAsm(heavy, [{ t: [0, 0, 0] }, { t: [0, 0, 20] }, ...Array.from({ length: 8 }, (_, i) => ({ t: [0, 0, 70 + i * 20] }))]);
await page.evaluate(() => window.__idris.asm.pairCacheClear());
const t0 = Date.now(); C = await clash(); const s1 = (Date.now() - t0) / 1000;
check('nacelle + fan blades + 8 discs inside: Interference none', () => ok(C.clash.length === 0, JSON.stringify(C.clash)));
check('pairs that stay apart are skipped by the mesh test (no boolean for them)', () => ok(C.stats && C.stats.skipped >= 8 && C.stats.booleans <= C.stats.pairs - 8, JSON.stringify(C.stats)));
const t1 = Date.now(); C = await clash(); const s2 = (Date.now() - t1) / 1000;
check('a second check with nothing moved measures nothing again (all pairs from the cache)', () => ok(C.stats && C.stats.cached === C.stats.pairs && C.stats.booleans === 0, JSON.stringify({ stats: C.stats, s1, s2 })));
const doneTxt = await page.evaluate(() => (document.querySelector('#doneMark') || {}).textContent || '');
check('the status line says how the pairs were checked', () => ok(/Interference checked: \d+ pairs/.test(doneTxt), doneTxt));

/* ---------- 4. bevel gear: the form keeps the width inside the rule; a differential pair builds and meshes ---------- */
await page.evaluate(() => window.__idris.openPart({ id: 'bv', name: 'Bevel form', material: 'steel', features: [{ id: 'a', type: 'shape', p: { kind: 'cyl', D: 10, H: 5, x: 0, y: 0, z: 0, op: 'add' } }] }));
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 0; });
await openTab('Features'); await clickTool('Spur Gear');
await page.selectOption('#cadProps select[data-k="kind"]', 'bevel'); await page.waitForTimeout(400);
const bw = await page.evaluate(() => document.querySelector('#cadProps input[data-k="b"]') && document.querySelector('#cadProps input[data-k="b"]').value);
const bvMsg = await lastMsg();
check('switching a spur form (m2 z20, width 10) to Bevel sets the width to 9.4 mm and says why', () => ok(String(bw) === '9.4' && /face width set from 10 to 9\.4 mm/.test(bvMsg), JSON.stringify({ bw, bvMsg })));
await page.evaluate(() => document.querySelector('[data-idris-action="form-ok"]').click());
await page.waitForFunction(() => { const p = window.__idris.manual.part(); return p && p.features.length === 2 && (p.features[1].err || p.features[1].gear); }, null, { timeout: 120000 });
const bvOk = await page.evaluate(() => { const f = window.__idris.manual.part().features[1]; return { err: f.err || null, kind: f.gear && f.gear.kind }; });
check('the Bevel gear from that form builds', () => ok(!bvOk.err && bvOk.kind === 'bevel', JSON.stringify(bvOk)));
await openTab('Assembly');
const gp = (n, p) => part(n, [{ id: 'g', type: 'gear', p: { x: 0, y: 0, bl: 0.05, rot: 0, op: 'add', bore: 0, ...p } }]);
const z1 = 24, z2 = 16, m = 2.5, d1 = Math.atan2(z1, z2), d2 = Math.atan2(z2, z1), Re = m * z1 / 2 / Math.sin(d1), bwid = +(Re / 3.2).toFixed(2);
ids = await newAsm([gp('Side gear', { kind: 'bevel', m, z: z1, z2, b: bwid }), gp('Spider gear', { kind: 'bevel', m, z: z2, z2: z1, b: bwid, rot: 180 / 16 })], [{ t: [0, 0, 0] }, { t: [Re * Math.cos(d2), 0, Re * Math.cos(d1)], ry: -90 }]);
C = await clash();
check('differential side gear z24 + spider gear z16 at 90°, apexes together: both build, Interference none', () => ok(C.clash.length === 0, JSON.stringify(C.clash)));
const okBuilt = await page.evaluate(() => window.__idris.asm.state().info.every((x) => x.ok));
check('both differential gears are built (no failed component)', () => ok(okBuilt, 'a gear failed'));
await page.screenshot({ path: '/tmp/reliable-bevel.png' });

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nassembly-reliable-26des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
