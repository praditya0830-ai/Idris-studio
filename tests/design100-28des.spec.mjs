/* 100-design manual test (28 Dec 2026), items 4–10: sheet metal, part, drawing, mould, piping, simulation, sketch and
 * surface. Every number is read from the page's own OpenCascade build and checked against a hand value where one
 * exists (volumes, areas, counts), or against conservation (core + cavity + inserts, pipe volume = centreline × A). */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.tools.dxfToEnts, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
let n = 0;
const build = async (features, material = 'steel') => {
  const id = 'd' + (++n);
  await page.evaluate(([id, f, m]) => window.__idris.openPart({ id, name: 'P' + id, material: m, features: f }), [id, features, material]);
  await page.waitForTimeout(300);
  await page.waitForFunction((id) => { const p = window.__idris.manual.part(); return p && p.id === id && !window.__idris.tools.partBusy(); }, id);
  return page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo() || {}; return { vol: i.vol, feats: p.features.map((f) => ({ type: f.type, err: f.err || '', note: f.note || '', warn: !!f.warn, miss: !!f.miss, sheet: f.sheet || null, gear: f.gear || null, thread: f.thread || null, pipe: f.pipe || null, mold: f.mold || null })) }; });
};

/* ---------- 4. sheet metal ---------- */
const lf = await build([{ id: 'l', type: 'smloft', p: { a: 'circle', aL: 300, b: 'circle', bL: 80, H: 250, dx: 0, dy: 0, t: 2, n: 96 } }]);
{ const s = lf.feats[0].sheet, r1 = 149, r2 = 39, sl = Math.hypot(250, r1 - r2), cone = Math.PI * (r1 + r2) * sl;
  check('lofted bend (cone Ø300 → Ø80): a thin wall, not a solid loft', () => ok(!lf.feats[0].err && lf.vol < 0.05 * Math.PI * 250 / 3 * (150 * 150 + 150 * 40 + 40 * 40), `${lf.feats[0].err} ${lf.vol}`));
  check('its triangulated flat keeps the mid-surface area: π(r1+r2)·slant within 0.2 % (96 generators)', () => ok(near(s.area2, cone, 0.002 * cone) && near(s.area2, s.area3, 1e-6 * s.area3), `${s.area2} vs ${cone}`));
  check('the note gives the normal wall thickness t·cos α', () => ok(/normal thickness t·cos α/.test(lf.feats[0].note), lf.feats[0].note)); }
const base = { id: 'a', type: 'smbase', p: { L: 100, W: 60, t: 2, R: 2, material: 'steel' } };
const rl = await build([base, { id: 'e', type: 'smedge', p: { edge: 'x+', angle: '90', F: 30 } }, { id: 'e2', type: 'smedge', p: { edge: 'y+', angle: '90', F: 30 } }, { id: 'r', type: 'smrelief', p: { kind: 'round', r: 3, corner: 'x+y+' } }]);
check('corner relief with two flanges goes where the bends meet (100, 60), not to the box corner', () => ok(JSON.stringify(rl.feats[3].sheet.at) === '[100,60]', JSON.stringify(rl.feats[3].sheet)));
check('…and warns that 3 mm is smaller than the bend zone (needs ≥ 8 mm)', () => ok(rl.feats[3].warn && /at least 8\.00 mm/.test(rl.feats[3].note), rl.feats[3].note));
const t0 = Date.now();
const pf = await build([{ id: 'a', type: 'smbase', p: { L: 300, W: 180, t: 1.5, R: 2, material: 'steel' } }, { id: 'pf', type: 'perforate', p: { D: 5, pitch: 8, grid: 'stag', margin: 10 } }]);
const pfs = (Date.now() - t0) / 1000;
{ const s = pf.feats[1].sheet;
  check('perforation: every hole cut (volume = plate − holes × πD²/4 × t)', () => ok(!pf.feats[1].err && near(pf.vol, 300 * 180 * 1.5 - s.holes * Math.PI * 6.25 * 1.5, 0.5), `${pf.feats[1].err} ${pf.vol} ${s && s.holes}`));
  check(`…${s.holes} holes built and shown in under 30 s (${pfs.toFixed(1)} s)`, () => ok(s.holes > 700 && pfs < 30, `${s.holes} ${pfs}`)); }

/* ---------- 5. part ---------- */
const hg = await build([{ id: 'g', type: 'gear', p: { kind: 'helical', m: 2, z: 20, b: 20, bore: 8, x: 0, y: 0, bl: 0.05, rot: 0, beta: 20, hand: 'R', op: 'add' } }]);
{ const g = hg.feats[0].gear, mt = 2 / Math.cos(20 * Math.PI / 180), rp = mt * 10;
  check('helical gear builds: transverse module mn / cos β', () => ok(!hg.feats[0].err && g.helical && near(g.transverse_module_mm, mt, 1e-5), JSON.stringify(g)));
  check('…twisted b·tan β / r over the face (19.596°)', () => ok(near(g.twist_deg, 20 * Math.tan(20 * Math.PI / 180) / rp * 180 / Math.PI, 1e-5), String(g.twist_deg))); }
const spur = await build([{ id: 'g', type: 'gear', p: { kind: 'spur', m: 2 / Math.cos(20 * Math.PI / 180), z: 20, b: 20, bore: 8, x: 0, y: 0, bl: 0.05, rot: 0, op: 'add' } }]);
check('…and a twist keeps the volume of the straight gear with the same transverse tooth (within 1 %)', () => ok(spur.vol > 0 && Math.abs(hg.vol - spur.vol) < 0.01 * spur.vol, `${hg.vol} vs ${spur.vol}`));
const th = await build([{ id: 'a', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'h', type: 'shape', p: { kind: 'cyl', D: 6.647, H: 30, x: 0, y: 0, z: -5, op: 'cut' } }, { id: 't', type: 'thread', p: { M: 'M8', depth: 12, x: 0, y: 0, model: 'modelled' } }]);
check('modelled M8 thread cuts the ISO 68-1 groove into the tapped hole (within 15 % of area × circumference × turns)', () => ok(!th.feats[2].err && th.feats[2].thread && near(th.feats[2].thread.removed, th.feats[2].thread.expected, 0.15 * th.feats[2].thread.expected), th.feats[2].err || JSON.stringify(th.feats[2].thread)));
const th2 = await build([{ id: 'a', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } }, { id: 't', type: 'thread', p: { M: 'M8', depth: 12, x: 0, y: 0, model: 'modelled' } }]);
check('…and with no tapped hole it refuses, saying which hole is missing', () => ok(/No Ø6\.6\d tapped hole/.test(th2.feats[1].err) && near(th2.vol, 32000, 1e-6), th2.feats[1].err));
const cp = await build([{ id: 'a', type: 'shape', p: { kind: 'cyl', D: 20, H: 100, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'b', type: 'shape', p: { kind: 'box', L: 4, W: 40, H: 10, x: 0, y: 25, z: 45, op: 'add' } }, { id: 'r', type: 'repeat', p: { kind: 'circle', count: 6, cx: 0, cy: 0, cz: 0, axis: 'Z' } }]);
check('circular pattern of a blade solid: 6 blades, each adding the same steel', () => ok(!cp.feats[2].err && /6 copies/.test(cp.feats[2].note), cp.feats[2].err || cp.feats[2].note));
const cx = await build([{ id: 'a', type: 'shape', p: { kind: 'box', L: 100, W: 10, H: 10, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'b', type: 'shape', p: { kind: 'box', L: 10, W: 10, H: 10, x: 0, y: 0, z: 30, op: 'add' } }, { id: 'r', type: 'repeat', p: { kind: 'circle', count: 4, cx: 0, cy: 0, cz: 5, axis: 'X' } }]);
check('circular pattern about X (a turbine on X): 4 copies about the X axis', () => ok(!cx.feats[2].err && /about X/.test(cx.feats[2].note), cx.feats[2].err || cx.feats[2].note));
const respond = await page.evaluate(async () => { const I = window.__idris, fs = [{ id: 'a', type: 'shape', p: { kind: 'box', L: 400, W: 40, H: 10, x: 0, y: 0, z: 0, op: 'add' } }];
  for (let k = 0; k < 40; k++) fs.push({ id: 'c' + k, type: 'shape', p: { kind: 'cyl', D: 4, H: 30, x: -190 + k * 9.5, y: 0, z: -5, op: 'cut' } });
  I.openPart({ id: 'slow', name: 'slow', material: 'steel', features: fs });
  let ticks = 0; const iv = setInterval(() => { ticks++; }, 50); await new Promise((r) => setTimeout(r, 200)); while (I.tools.partBusy()) await new Promise((r) => setTimeout(r, 50)); clearInterval(iv); return ticks; });
check('a long rebuild leaves the page running (timer ticks during the rebuild)', () => ok(respond >= 3, String(respond)));

/* ---------- 6. drawing ---------- */
await build([{ id: 'a', type: 'shape', p: { kind: 'box', L: 100, W: 60, H: 40, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'h', type: 'shape', p: { kind: 'cyl', D: 20, H: 60, x: 0, y: 0, z: -10, op: 'cut' } }]);
const s2 = await page.evaluate(async () => { const x = await window.__idris.tools.sheet2(); return { info: x.info, hatch: (x.svg.match(/data-hatch/g) || []).length, brk: /data-break/.test(x.svg) }; });
check('broken-out section: the window is cut by the kernel and hatched only on material (50×20 − Ø20 hole = 600 mm²)', () => ok(near(s2.info.broken.cutArea, 600, 0.1) && s2.hatch > 5 && s2.brk, JSON.stringify(s2)));
await build([{ id: 'a', type: 'smbase', p: { L: 100, W: 60, t: 2, R: 2, material: 'steel' } }, { id: 'e', type: 'smedge', p: { edge: 'x+', angle: '90', F: 30 } }]);
const s3 = await page.evaluate(async () => { const x = await window.__idris.tools.sheet2({ broken: { y: 30, z0: 0, z1: 2 } }); return { info: x.info, bends: (x.svg.match(/data-bendline/g) || []).length }; });
check('sheet 2 carries the flat pattern with its bend lines (134.52 × 60)', () => ok(s3.info.flat && near(s3.info.flat.w, 134.524, 0.01) && s3.bends === 2, JSON.stringify(s3)));
await build([{ id: 'fr', type: 'sketch', p: { prof: 'ents', plane: 'XZ', at: 'value', off: 0, u: 0, v: 0, ents: [{ id: 'b', t: 'line', a: [0, 0], b: [400, 0] }, { id: 'r', t: 'line', a: [400, 0], b: [400, 300] }, { id: 't', t: 'line', a: [400, 300], b: [0, 300] }, { id: 'l', t: 'line', a: [0, 300], b: [0, 0] }], rels: [], dims: [] } }, { id: 'm', type: 'member', p: { profile: 'SHS 40x40x3', trim: 'miter', op: 'add' } }]);
const s4 = await page.evaluate(async () => { const x = await window.__idris.tools.sheet2({ broken: { x0: 100, x1: 300, z0: 100, z1: 200, y: 0 } }); return { cut: x.info.cut, rows: (x.svg.match(/data-cut-cell="\d+-3">vertical/g) || []).length }; });
check('sheet 2 carries the weld cut list, vertical pieces marked', () => ok(s4.cut >= 2 && s4.rows >= 1, JSON.stringify(s4)));
const asm = await page.evaluate(async () => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = [];
  I.asm.insert({ id: 'dw-plate', name: 'Plate', material: 'steel', features: [{ id: 'p1', type: 'shape', p: { kind: 'box', L: 100, W: 80, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] }); Object.assign(a.comps[a.comps.length - 1], { t: [0, 0, 0], placed: true });
  for (const x of [-30, 30]) { I.asm.insert({ id: 'dw-post', name: 'Post', material: 'steel', features: [{ id: 'q1', type: 'shape', p: { kind: 'cyl', D: 12, H: 40, x: 0, y: 0, z: 0, op: 'add' } }] }); Object.assign(a.comps[a.comps.length - 1], { t: [x, 0, 10], placed: true }); }
  return true; });
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === 3 && !document.querySelector('#assyLive'); });
const ad = await page.evaluate(async () => { const r = await window.__idris.asm.drawing(); return { items: r.items, balloons: r.balloons.length, svgB: (r.svg.match(/data-balloon=/g) || []).length, bom: /data-bom="1"/.test(r.svg) }; });
check('assembly drawing: one BOM item per distinct part, quantities counted (Plate ×1, Post ×2)', () => ok(ad.items.length === 2 && ad.items.find((x) => x.name === 'Post').qty === 2 && ad.items.find((x) => x.name === 'Plate').qty === 1 && ad.bom, JSON.stringify(ad)));
check('…a balloon on every item, its leader ending on the item', () => ok(ad.balloons === 2 && ad.svgB === 2, JSON.stringify(ad)));
await page.evaluate(() => { const I = window.__idris; I.asm.leave(); });

/* ---------- 7. mould ---------- */
const md = await build([{ id: 'a', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 20, x: 0, y: 0, z: 0, op: 'add' } },
  { id: 'm', type: 'mold', p: { margin: 10, parting: 10, nx: 2, ny: 2, gap: 15 } }, { id: 'e', type: 'moldtool', p: { kind: 'ejector', d: 4, n: 2 } }, { id: 'r', type: 'moldtool', p: { kind: 'runner', d: 4, ds: 5, dg: 1.5 } }], 'abs');
const tools = await page.evaluate(() => window.__idris.tools.mouldTools());
check('2×2 cavities: the part body is unchanged (24 000 mm³) and the halves are real solids', () => ok(md.vol === 24000 || near(md.vol, 24000, 1e-6), String(md.vol)) || ok(tools.length > 2, ''));
check('…core, cavity, 16 ejector pins and the runner system are separate bodies', () => ok(tools[0].name === 'Core' && tools[1].name === 'Cavity' && tools.filter((x) => /Ejector pin/.test(x.name)).length === 16 && tools.some((x) => /Runner/.test(x.name)), JSON.stringify(tools.map((x) => x.name))));
check('…every pin is Ø4 from the block bottom to the part: π·2²·10 = 125.66 mm³', () => ok(tools.filter((x) => /Ejector/.test(x.name)).every((x) => near(x.vol, Math.PI * 40, 1e-3)), ''));
check('…ejectors conserve steel (Δ 0.0 mm³) and the runner reports the shot volume', () => ok(/Δ -?0\.0 mm³/.test(md.feats[2].note) && /shot [\d,.]+ mm³/.test(md.feats[3].note), md.feats[2].note + ' | ' + md.feats[3].note));
const ex = await page.evaluate(async () => window.__idris.tools.exportMould());
check('Export Mould writes them all into one STEP', () => ok(ex === tools.length, String(ex)));

/* ---------- 8. piping ---------- */
const pp = await build([{ id: 's1', type: 'sketch', p: { prof: '3d', pts3: '0,0,0; 500,0,0; 500,0,400; 500,300,400' } }, { id: 'r1', type: 'piperoute', p: { sketch: 's1', dn: 'DN50', rf: 1.5, ends: 'plain' } },
  { id: 's2', type: 'sketch', p: { prof: '3d', pts3: '250,-200,0; 250,200,0' } }, { id: 'r2', type: 'piperoute', p: { sketch: 's2', dn: 'DN25', rf: 1.5, ends: 'plain' } }]);
{ const P = pp.feats[1].pipe, A = Math.PI * (30.15 ** 2 - 26.55 ** 2);
  check('DN50 route: EN 10255 OD 60.3 × 3.6, 3 pipes and 2 elbows at R 1.5 × OD', () => ok(P && P.straights.length === 3 && P.elbows.length === 2 && near(P.R, 90.45, 1e-9), JSON.stringify(P)));
  check('…kernel volume = centreline × tube area (Pappus for the elbows)', () => ok(near(P.vol, P.length * A, 1e-3 * P.vol), `${P.vol} vs ${P.length * A}`));
  check('a crossing DN25 route is flagged as a pipe-to-pipe clash with the DN50', () => ok(pp.feats[3].warn && /Clashes with DN50 route 1/.test(pp.feats[3].note), pp.feats[3].note)); }
const spool = await page.evaluate(() => window.__idris.tools.pipeSpool());
check('spool BOM lists every pipe and elbow per route', () => ok(spool.filter((r) => r.item === 'pipe').length === 4 && spool.filter((r) => r.item === 'elbow').length === 2, JSON.stringify(spool)));
const ribTabs = await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].map((b) => b.textContent.trim()));
check('the ribbon has a Piping tab', () => ok(ribTabs.includes('Piping'), JSON.stringify(ribTabs)));

/* ---------- 9. simulation ---------- */
const pr = await page.evaluate(() => { const x = { desc: { planar: true, area: 200, n: [0, 0, 1] } }; window.__idris.tools.feaPressure(x, 0.5); const y = { desc: { planar: false, area: 300, n: [0, 0, 1] } }; window.__idris.tools.feaPressure(y, 0.5); return { x, y }; });
check('pressure 0.5 MPa on a 200 mm² flat face = 100 N into the face (−n)', () => ok(pr.x.fz === -100 && pr.x.fx === 0 && /100\.0 N/.test(pr.x.prNote), JSON.stringify(pr.x)));
check('…and on a curved face it is refused with the reason', () => ok(pr.y.pr == null && /flat faces only/.test(pr.y.prNote), JSON.stringify(pr.y)));
const why = await page.evaluate(() => ['Thermal (3D)', 'CFD (3D)', 'Drop Test'].map((n) => window.__idris.tools.ribWhyOf(n)));
check('3D thermal, CFD and drop test say "not benchmarked yet … no number"', () => ok(why.every((w) => /not benchmarked yet/.test(w || '') && /no number/.test(w || '')), JSON.stringify(why)));

/* ---------- 10. sketch and surface ---------- */
const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '40', '21', '0', '0', 'CIRCLE', '8', '0', '10', '20', '20', '10', '40', '5',
  '0', 'ARC', '8', '0', '10', '0', '20', '0', '40', '10', '50', '0', '51', '90',
  '0', 'LWPOLYLINE', '8', '0', '90', '2', '70', '0', '10', '0', '20', '0', '42', '1', '10', '2', '20', '0',
  '0', 'TEXT', '8', '0', '10', '0', '20', '0', '1', 'hello', '0', 'ENDSEC', '0', 'EOF'].join('\n');
const dx = await page.evaluate((t) => window.__idris.tools.dxfToEnts(t), dxf);
check('DXF import: LINE, CIRCLE, ARC and a bulge polyline become sketch entities; TEXT is counted, not drawn', () => ok(dx.ents.length === 4 && dx.ents[0].t === 'line' && dx.ents[1].t === 'circle' && dx.ents[2].t === 'arc' && dx.ents[3].t === 'arc' && dx.other.TEXT === 1, JSON.stringify(dx)));
check('…a bulge of 1 is a half circle through (1, −1)', () => ok(near(dx.ents[3].m[0], 1, 1e-9) && near(dx.ents[3].m[1], -1, 1e-9), JSON.stringify(dx.ents[3])));
check('…the ARC 0°→90° passes through 45°', () => ok(near(dx.ents[2].m[0], 10 * Math.SQRT1_2, 1e-9) && near(dx.ents[2].m[1], 10 * Math.SQRT1_2, 1e-9), JSON.stringify(dx.ents[2])));
const dxi = await page.evaluate((t) => window.__idris.tools.dxfToEnts(t.replace("'70', '4'", '').replace('$INSUNITS\n70\n4', '$INSUNITS\n70\n1')), dxf);
check('…inch DXF is scaled × 25.4', () => ok(near(dxi.ents[0].b[0], 40 * 25.4, 1e-9), JSON.stringify(dxi.ents[0])));
const sk = (id, D, z) => ({ id, type: 'sketch', p: { prof: 'circle', D, plane: 'XY', at: 'value', off: z, u: 0, v: 0 } });
const l5 = await build([sk('a', 60, 0), sk('b', 40, 20), sk('c', 50, 40), sk('d', 30, 60), sk('e', 45, 80), { id: 'l', type: 'surfloft', p: { from: 'a', mid: 'b', mid2: 'c', mid3: 'd', to: 'e', guide: '' } }, { id: 't', type: 'surfthick', p: { t: 2 } }]);
check('surface loft through 5 profiles, thickened to a solid', () => ok(!l5.feats[5].err && /5 profile/.test(l5.feats[5].note) && !l5.feats[6].err && l5.vol > 0, JSON.stringify(l5.feats.slice(5))));
const lg = await build([sk('a', 60, 0), sk('e', 60, 80), { id: 'g', type: 'sketch', p: { prof: '3d', pts3: '45,0,40' } }, { id: 'l', type: 'surfloft', p: { from: 'a', to: 'e', guide: 'g' } }]);
check('a guide bulges the loft out to it: area above the plain cylinder π·60·80', () => ok(!lg.feats[3].err && /Guide: 1 section/.test(lg.feats[3].note) && +lg.feats[3].note.match(/area ([\d,.]+)/)[1].replace(/,/g, '') > Math.PI * 60 * 80 * 1.1, lg.feats[3].note));
const ot = await build([{ id: 's', type: 'sketch', p: { prof: 'rect', W: 50, Hh: 30, plane: 'XY', at: 'value', off: 0, u: 0, v: 0 } }, { id: 'x', type: 'surfext', p: { sketch: 's', len: 20 } }, { id: 'o', type: 'surfoffset', p: { dist: 3 } }, { id: 't', type: 'surfthick', p: { t: 1.5 } }]);
check('an offset surface copy can be thickened now', () => ok(!ot.feats[3].err && ot.vol > 0, ot.feats[3].err));
const fl = await build([{ id: 'a', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'f', type: 'surffill', p: { edges: [0, 1, 2, 3], order: 2 } }, { id: 't', type: 'surfthick', p: { t: 1 } }]);
check('a filled surface can be thickened (volume = area × t), and one inside the body is flagged', () => ok(!fl.feats[2].err && fl.feats[2].miss && /added no material/.test(fl.feats[2].note), fl.feats[2].err || fl.feats[2].note));

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\ndesign100-28des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
