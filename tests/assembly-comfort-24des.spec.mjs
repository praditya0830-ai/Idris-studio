/* Assembly comfort fixes from the manual test v5 (24 Dec 2026, V8 / gearbox / sport car, desktop, no AI):
 *   1. Mate by clicking geometry: flat + flat = coincident, round + round = concentric, anything else says why;
 *      Move never fails silently;
 *   2. the sketch draws circles and splines with the mouse, takes dimensions and relations;
 *   3. Fillet / Chamfer by picking edges; a radius the kernel cannot build is a plain message, the step fails alone;
 *   4. every assembly component has its own colour, and the assembly view can be cut across X, Y or Z;
 *   5. the spur gear is a real 20° involute: m3 z24 + z36 mesh at the theoretical 90 mm with no common volume;
 *   6. the Library has nuts, washers, parallel keys and radial seals.
 * Every number is read from the page's own OpenCascade build. */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); page.setDefaultTimeout(120000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
/* the solver catalog answers nuts and washers; offline it is stubbed with the ISO 4032 / ISO 7089 M8 row */
await page.route('**/*', (r) => {
  const u = r.request().url();
  if (/\/catalog\/fastener/.test(u)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ M: 'M8', pitch: 1.25, socket_head: { dk: 13, k: 8, s: 6, lengths: [10, 12, 16, 20, 25, 30, 35, 40] }, nut: { m: 6.8, s: 13 }, washer: { d1: 8.4, d2: 16, h: 1.6 } }) });
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.asm.clickMate, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const openTab = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(300); };
const clickTool = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-t')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(400); };
const idle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !document.querySelector('#assyLive') && !document.querySelector('#cchecks .cdot.run'); }, null, { timeout: 180000 });
const partBuilt = () => page.waitForFunction(() => { const i = window.__idris.partInfo(); return !!(i && i.vol > 0); }, null, { timeout: 120000 });
const lastMsg = () => page.evaluate(() => { const m = [...document.querySelectorAll('.ai-body')]; return m.length ? m[m.length - 1].innerText : ''; });
const gear = (z, rot, extra = {}) => ({ id: 'g' + z + '-' + rot, name: `Gear z${z}`, material: 'steel', features: [{ id: 'f1', type: 'gear', p: { m: 3, z, b: 20, bore: 20, x: 0, y: 0, bl: 0.05, rot, op: 'add', ...extra } }] });
const box = (n, L, W, H) => ({ id: 'b' + n, name: n, material: 'steel', features: [{ id: 'f1', type: 'shape', p: { kind: 'box', L, W, H, x: 0, y: 0, z: 0, op: 'add' } }] });

/* ---------- 5. involute gears ---------- */
await openTab('Assembly');
await page.evaluate((g) => { const I = window.__idris; I.asm.leave(); I.asm.start(); I.asm.insert(g[0]); I.asm.insert(g[1]); }, [gear(24, 0), gear(36, 5)]);
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.comps.length === 2 && a.info && a.info.length === 2; }, null, { timeout: 180000 }); await idle();
const placeGears = async (rot2) => {
  await page.evaluate((r) => { const a = window.__idris.asm.state(); a.comps[0].t = [0, 0, 0]; a.comps[1].t = [90, 0, 0]; a.comps[1].part.features[0].p.rot = r; a.comps.forEach((c) => { c.placed = true; }); a.clashDone = false; return window.__idris.asm.rebuild(false); }, rot2);
  await idle(); await page.evaluate(() => window.__idris.asm.interference(true)); await page.waitForFunction(() => window.__idris.asm.state().clashDone === true, null, { timeout: 180000 });
  return page.evaluate(() => { const a = window.__idris.asm.state(); return { clash: a.clash || [], info: a.info.map((x) => ({ ok: x.ok, bounds: x.bounds, vol: x.vol })), g: a.comps.map((c) => c.part.features[0].gear || null) }; });
};
let G = await placeGears(5);
check('gear z24 builds as an involute: tip Ø 78 mm read from the kernel box', () => { const b = G.info[0].bounds; ok(G.info[0].ok && Math.abs((b[1][0] - b[0][0]) - 78) < 0.2, JSON.stringify(b)); });
check('m3 z24 + z36 at the theoretical 90 mm centre distance: no common volume (OpenCascade)', () => ok(G.clash.length === 0, JSON.stringify(G.clash)));
const Gbad = await placeGears(0);
check('the same pair turned tooth-on-tooth does overlap, so the check can see a clash', () => ok(Gbad.clash.length === 1 && Gbad.clash[0].v > 1, JSON.stringify(Gbad.clash)));
const gearNote = await page.evaluate(() => { const a = window.__idris.asm.state(); const p = a.comps[0].part; return JSON.stringify(p.features[0]); });
const gearLabel = await page.evaluate(() => document.documentElement.innerHTML.includes('Gear (involute 20°)'));
check('the gear form is called "Gear (involute 20°)"', () => ok(gearLabel, gearNote.slice(0, 120)));

/* ---------- 4. colours and section ---------- */
const cols = await page.evaluate(() => window.__idris.asm.colours());
check('every component has its own colour in the view', () => ok(cols.length === 2 && cols.every(Array.isArray) && cols[0].join() !== cols[1].join(), JSON.stringify(cols)));
const sw = await page.evaluate(() => [...document.querySelectorAll('[data-swatch]')].map((n) => n.dataset.swatch));
check('the tree shows a colour swatch per component', () => ok(sw.length >= 2 && new Set(sw).size >= 2, JSON.stringify(sw)));
await clickTool('Section View (assembly)');
const secPanel = await page.evaluate(() => { const t = document.querySelector('#asmTool'); return t ? t.dataset.tool : null; });
check('Section View (assembly) opens its panel', () => ok(secPanel === 'section', String(secPanel)));
await page.evaluate(() => window.__idris.asm.section({ axis: 'Y', off: 5, flip: 'yes' }, true));
let sec = await page.evaluate(() => window.__idris.asm.viewSection());
check('the section cuts across Y at 5 mm, the other side kept', () => ok(sec.on && sec.sec && Math.abs(sec.sec[2] - 1) < 1e-9 && Math.abs(sec.sec[3] + 5) < 1e-9, JSON.stringify(sec)));
await page.screenshot({ path: '/tmp/comfort-section.png' });
await page.evaluate(() => window.__idris.asm.section({ axis: 'Y', off: 5, flip: 'yes' }, false));
sec = await page.evaluate(() => window.__idris.asm.viewSection());
check('Whole view turns the section off again', () => ok(!sec.on, JSON.stringify(sec)));

/* ---------- 1. mate by clicking faces ---------- */
await page.evaluate((p) => { const I = window.__idris; I.asm.leave(); I.asm.start(); I.asm.insert(p[0]); I.asm.insert(p[1]); }, [box('Plate', 60, 40, 10), box('Block', 30, 20, 15)]);
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.comps.length === 2 && a.info && a.info.length === 2 && a.info.every((x) => x.ok); }, null, { timeout: 180000 }); await idle();
await page.evaluate(() => { const a = window.__idris.asm.state(); a.comps[1].t = [100, 30, 40]; a.comps[1].placed = true; return window.__idris.asm.rebuild(false); }); await idle();
const cids = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.cid));
const fBottom = await page.evaluate((c) => window.__idris.asm.faceAt(c, [100, 30, 40]), cids[1]);
check('a click on the block\'s bottom is read as a flat face with normal −Z', () => ok(fBottom && fBottom.type === 'PLANE' && Math.abs(fBottom.n[2] + 1) < 1e-6, JSON.stringify(fBottom)));
await clickTool('Mate by clicking faces');
await page.waitForSelector('#asmClickMate'); await page.selectOption('#asmClickMate [data-cm-axial]', 'centre'); /* 31 Dec (Muse retest of 7af814d, intentional behaviour change): the default became "Concentric only"; this test checks the slide-in-to-the-middle option, so it chooses it, as a user would */
const cmPanel = await page.evaluate(() => { const n = document.querySelector('#asmClickMate'); return n ? n.dataset.step : null; });
check('Mate by clicking faces opens its two-step panel', () => ok(cmPanel === '1', String(cmPanel)));
await page.evaluate((c) => window.__idris.asm.clickMate({ cid: c[1], pt: [100, 30, 40] }, { cid: c[0], pt: [0, 0, 10] }), cids); await idle();
let a2 = await page.evaluate(() => { const a = window.__idris.asm.state(); return { t: a.comps[1].t, b: a.info[1].bounds, clash: a.clash, done: a.clashDone, log: a.log }; });
check('flat on flat = coincident: the block now sits on the plate top (Z 10 mm), X and Y unchanged', () => ok(Math.abs(a2.b[0][2] - 10) < 1e-6 && Math.abs(a2.t[0] - 100) < 1e-6 && Math.abs(a2.t[1] - 30) < 1e-6, JSON.stringify(a2.b)));
const mMsg = await lastMsg();
check('the mate says what it did and the interference result', () => ok(/coincident/.test(mMsg) && /Interference|Interferensi/.test(mMsg), mMsg));
/* side face (+X of the plate, normal +X) against the block's −Y face: 90° apart → refused, nothing moves */
const tBefore = JSON.stringify(a2.t);
await page.evaluate((c) => window.__idris.asm.clickMate({ cid: c[1], pt: [100, 20, 17] }, { cid: c[0], pt: [30, 0, 5] }), cids); await idle();
const refMsg = await lastMsg(); a2 = await page.evaluate(() => ({ t: window.__idris.asm.state().comps[1].t }));
check('two flat faces at 90° are refused with the angle and what to do; nothing moves', () => ok(/Not mated|Tidak di-mate/.test(refMsg) && /90/.test(refMsg) && JSON.stringify(a2.t) === tBefore, refMsg + ' ' + JSON.stringify(a2.t)));

/* round on round: spacer Ø30 into the flange bore Ø40 */
const lib = await page.evaluate(() => window.__idris.tools.LIB_PARTS.map((x) => x[0]));
const iF = lib.findIndex((n) => /Flange/.test(n)), iS = lib.findIndex((n) => /Spacer/.test(n));
await page.evaluate((ix) => { const I = window.__idris; I.asm.leave(); I.asm.start(); I.asm.insert(I.tools.libPart(ix[0])); I.asm.insert(I.tools.libPart(ix[1])); }, [iF, iS]);
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.comps.length === 2 && a.info && a.info.length === 2 && a.info.every((x) => x.ok); }, null, { timeout: 180000 }); await idle();
await page.evaluate(() => { const a = window.__idris.asm.state(); a.comps[0].t = [0, 0, 0]; a.comps[1].t = [200, 50, 30]; a.comps.forEach((c) => { c.placed = true; }); return window.__idris.asm.rebuild(false); }); await idle();
const c2 = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => c.cid));
const fCyl = await page.evaluate((c) => window.__idris.asm.faceAt(c, [215, 50, 37]), c2[1]);
check('a click on the spacer\'s outside is read as a cylinder Ø30 along Z', () => ok(fCyl && fCyl.type === 'CYLINDRE' && Math.abs(fCyl.r - 15) < 1e-6 && Math.abs(Math.abs(fCyl.d[2]) - 1) < 1e-6, JSON.stringify(fCyl)));
await page.evaluate((c) => window.__idris.asm.clickMate({ cid: c[1], pt: [215, 50, 37] }, { cid: c[0], pt: [20, 0, 6] }), c2); await idle();
const a3 = await page.evaluate(() => { const a = window.__idris.asm.state(); const b = a.info[1].bounds; return { cx: (b[0][0] + b[1][0]) / 2, cy: (b[0][1] + b[1][1]) / 2, z0: b[0][2] }; });
const cMsg = await lastMsg();
/* 25 Dec 2026 (manual test 1–10, asked by Arya: "concentric goes in"): round on round now also slides the moving part to the
   middle of the target face by default, so the 15 mm spacer sits centred on the 12 mm flange bore: Z −1.5 … 13.5 */
check('round on round = concentric: the spacer axis is on the bore axis (0, 0) and centred in the bore height', () => ok(Math.abs(a3.cx) < 1e-3 && Math.abs(a3.cy) < 1e-3 && Math.abs(a3.z0 + 1.5) < 1e-6, JSON.stringify(a3)));
check('the concentric mate reports both diameters', () => ok(/concentric/.test(cMsg) && /30/.test(cMsg) && /40/.test(cMsg), cMsg));
await page.evaluate((c) => window.__idris.asm.clickMate({ cid: c[1], pt: [15, 0, 37] }, { cid: c[0], pt: [0, 45, 12] }), c2); await idle();
const mixMsg = await lastMsg();
/* intentional change, 29 Dec 2026 retest (Arya's queue: "mate klik dua face harus tuntas", 0/9 before): a round face and
   a flat face are no longer refused; the flat pick is replaced by that part's own round face on a parallel axis, and
   the message says which face was used, so the engineer sees the substitution. */
check('a round face and a flat face mate concentric through the flat part\'s own round face, and say so', () => ok(/Mated, concentric|concentric/.test(mixMsg) && /flat face/.test(mixMsg) && /round face/.test(mixMsg) && /parallel axis/.test(mixMsg), mixMsg));

/* Move never fails silently */
await page.evaluate((c) => window.__idris.asm.move(c, { x: 'abc', y: 0, z: 0, rx: 0, ry: 0, rz: 0 }), c2[1]);
const badMove = await lastMsg();
check('Move with a field that is not a number says so', () => ok(/not a number|bukan angka/.test(badMove), badMove));
/* 26 Dec 2026 (manual test v2, asked by Arya): the spacer was placed by a mate; a mated component now asks before Move
   releases its mate, so the release is made first, as the "Release the mate and move" button does */
await page.evaluate((c) => { window.__idris.asm.state().clickMates = []; return window.__idris.asm.move(c, { x: 150, y: 0, z: 0, rx: 0, ry: 0, rz: 0 }); }, c2[1]); await idle();
const goodMove = await lastMsg();
check('a good Move says where the component is now', () => ok(/moved to X 150|dipindah ke X 150/.test(goodMove), goodMove));

/* ---------- 6. standard library ---------- */
await page.evaluate(() => window.__idris.asm.nutWasher('nut', 'M8')); await idle();
await page.evaluate(() => window.__idris.asm.nutWasher('washer', 'M8')); await idle();
const keysN = await page.evaluate(() => window.__idris.asm.STD_KEYS.length), sealsN = await page.evaluate(() => window.__idris.asm.STD_SEALS.length);
await page.evaluate(() => { const I = window.__idris; I.asm.insert(I.asm.keyPart(2)); }); await idle();
await page.evaluate(() => { const I = window.__idris; I.asm.insert(I.asm.sealPart(4)); }); await idle();
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.comps.length === 6 && a.info.length === 6; }, null, { timeout: 180000 }); await idle();
const std = await page.evaluate(() => { const a = window.__idris.asm.state(); return a.comps.slice(2).map((c) => { const i = a.info.find((x) => x.cid === c.cid); return { name: c.name, ok: i.ok, size: i.ok ? [0, 1, 2].map((k) => +(i.bounds[1][k] - i.bounds[0][k]).toFixed(3)) : null }; }); });
const nut = std.find((x) => /4032/.test(x.name)), wash = std.find((x) => /7089/.test(x.name)), key = std.find((x) => /6885/.test(x.name)), seal = std.find((x) => /seal/i.test(x.name));
check('ISO 4032 M8 nut builds: height m 6.8 mm', () => ok(nut && nut.ok && Math.abs(nut.size[2] - 6.8) < 1e-3, JSON.stringify(nut)));
check('ISO 7089 M8 washer builds: Ø16 × 1.6 mm', () => ok(wash && wash.ok && Math.abs(wash.size[0] - 16) < 1e-3 && Math.abs(wash.size[2] - 1.6) < 1e-3, JSON.stringify(wash)));
check('DIN 6885-1 A 8 × 7 × 28 key builds: 28 × 8 × 7 mm', () => ok(key && key.ok && Math.abs(key.size[0] - 28) < 0.01 && Math.abs(key.size[1] - 8) < 0.01 && Math.abs(key.size[2] - 7) < 0.01, JSON.stringify(key)));
check('radial seal 25 × 52 × 7 builds: Ø52 × 7 mm', () => ok(seal && seal.ok && Math.abs(seal.size[0] - 52) < 0.01 && Math.abs(seal.size[2] - 7) < 0.01, JSON.stringify(seal)));
check('the Library lists keys and seals', () => ok(keysN >= 4 && sealsN >= 8, `${keysN} ${sealsN}`));
await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'Insert Component'); if (b) b.click(); }); await page.waitForTimeout(400);
const libText = await page.evaluate(() => { const d = document.querySelector('#libdlg'); const t = d ? d.innerText : ''; if (d) d.remove(); return t; });
check('Insert Component shows nuts, washers, keys and seals', () => ok(/ISO 4032/.test(libText) && /ISO 7089/.test(libText) && /6885/.test(libText) && /3760/.test(libText), libText.slice(0, 300)));

/* ---------- 3. fillet / chamfer by picking edges ---------- */
await page.evaluate((p) => window.__idris.openPart(p), box('Bracket', 60, 40, 20)); await partBuilt();
await openTab('Features');
await clickTool('Fillet (pick edges)');
const epPanel = await page.evaluate(() => document.querySelectorAll('[data-ep]').length);
check('Fillet (pick edges) lists the 12 edges of the box', () => ok(epPanel === 12, String(epPanel)));
await page.evaluate(() => { document.querySelector('[data-ep="0"]').click(); });
await page.waitForTimeout(200);
await page.evaluate(() => { document.querySelector('[data-ep="3"]').click(); });
await page.waitForTimeout(200);
await page.fill('[data-ep-r]', '3');
const cnt = await page.evaluate(() => document.querySelector('[data-ep-count]').dataset.epCount);
check('two edges picked', () => ok(cnt === '2', cnt));
await page.evaluate(() => document.querySelector('[data-ep-go]').click());
await page.waitForFunction(() => { const p = window.__idris.partInfo(); return p && p.vol > 0 && p.vol < 60 * 40 * 20 - 1; }, null, { timeout: 120000 });
const fil = await page.evaluate(() => { const i = window.__idris.partInfo(); return { vol: i.vol }; });
check('the picked-edge fillet builds and removes material', () => ok(fil.vol < 48000 && fil.vol > 47000, JSON.stringify(fil)));
/* a radius the kernel cannot build: a clear message, the step fails alone, the box stays */
const bad = await page.evaluate(async () => {
  const I = window.__idris; const part = { id: 'bad', name: 'Bad fillet', material: 'steel', features: [{ id: 'f1', type: 'shape', p: { kind: 'box', L: 60, W: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'f2', type: 'edge', p: { mode: 'fillet', which: 'picked', r: 25, edges: [0, 1, 2, 3] } }] };
  I.openPart(part);
  for (let k = 0; k < 600; k++) { await new Promise((r) => setTimeout(r, 200)); const i = I.partInfo(), p = I.manual.part(); if (i && i.vol > 0 && p && p.features[1] && p.features[1].err) break; }
  const p = I.manual.part(); return { vol: I.partInfo() && I.partInfo().vol, err: p && p.features[1] && p.features[1].err };
});
check('a fillet the kernel cannot build: the box stays (48 000 mm³) and the message names radius and edges', () => ok(Math.abs(bad.vol - 48000) < 1 && /Fillet 25 mm on edge 1, 2, 3, 4|Fillet 25 mm di tepi 1, 2, 3, 4/.test(bad.err || ''), JSON.stringify(bad)));

/* ---------- 2. sketch: circle and spline by mouse, with dimensions ---------- */
await page.evaluate(() => window.__idris.openPart({ id: 'sk', name: 'Sketch part', material: 'steel', features: [] }));
await openTab('Sketch');
await clickTool('Circle (draw)');
const toolNow = await page.evaluate(() => { const b = [...document.querySelectorAll('.sktools .chip.primary')].map((x) => x.textContent.trim()); return b; });
check('Circle (draw) opens the mouse sketcher on the circle tool', () => ok(toolNow.includes('Circle'), JSON.stringify(toolNow)));
const vp = await page.evaluate(() => { const r = document.querySelector('#cv').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
await page.mouse.click(vp.x, vp.y); await page.waitForTimeout(150);
await page.mouse.click(vp.x + 80, vp.y); await page.waitForTimeout(250);
const sketchState = () => page.evaluate(() => { const s = document.querySelector('#cadProps'); return s ? s.innerText : ''; });
let skTxt = await sketchState();
check('two clicks draw a circle entity', () => ok(/circle/i.test(skTxt), skTxt.slice(0, 300)));
/* Smart Dimension: diameter 40 */
await page.evaluate(() => [...document.querySelectorAll('.sktools .chip')].find((b) => b.textContent.trim() === 'Smart Dimension').click()); await page.waitForTimeout(150);
await page.evaluate(() => { const i = [...document.querySelectorAll('.skform .skrow')].find((r) => /Dimension value|Nilai dimensi/.test(r.innerText)).querySelector('input'); i.value = '40'; i.dispatchEvent(new Event('input', { bubbles: true })); });
const rim = await page.evaluate(() => { const p = [...document.querySelectorAll('#skSvg path.skent')][0]; if (!p) return null; const d = p.getAttribute('d').split(/[ML ]+/).filter(Boolean).map(Number); return { x: d[0], y: d[1] }; });
const vr = await page.evaluate(() => { const r = document.querySelector('#viewport').getBoundingClientRect(); return { x: r.left, y: r.top }; });
if (rim) { await page.mouse.click(vr.x + rim.x, vr.y + rim.y); await page.waitForTimeout(250); }
await page.evaluate(() => [...document.querySelectorAll('.sktools .chip')].find((b) => b.textContent.trim() === 'Save sketch').click());
await page.waitForTimeout(400);
const skFeat = await page.evaluate(() => { const p = window.__idris.manual.part(); const f = p && p.features.find((x) => x.type === 'sketch' && x.p.prof === 'ents'); const c = f && f.p.ents.find((e) => e.t === 'circle'); return { c: c || null, dims: f ? f.p.dims : null }; });
check('the circle is saved in the sketch step and Smart Dimension made it Ø40', () => ok(skFeat.c && Math.abs(skFeat.c.r - 20) < 1e-6 && skFeat.dims && skFeat.dims.some((d) => d.t === 'diameter' && d.value === 40), JSON.stringify(skFeat)));
/* the circle sketch extrudes into a Ø40 cylinder */
await page.evaluate(() => { const p = window.__idris.manual.part(); p.features.push({ id: 'ex', type: 'push', p: { dist: 10, op: 'add', both: 'one' } }); return window.__idris.rebuild(); });
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 0; }, null, { timeout: 120000 });
const cylV = await page.evaluate(() => window.__idris.partInfo().vol);
check('the drawn circle extrudes 10 mm into a Ø40 cylinder (π·20²·10 = 12 566 mm³)', () => ok(Math.abs(cylV - Math.PI * 400 * 10) < 5, String(cylV)));
await page.screenshot({ path: '/tmp/comfort-sketch.png' });

/* spline: four clicks, Enter */
await openTab('Sketch'); await clickTool('Spline (draw)');
for (const [dx, dy] of [[-120, 40], [-60, -50], [0, 30], [60, -40]]) { await page.mouse.click(vp.x + dx, vp.y + dy); await page.waitForTimeout(150); }
await page.keyboard.press('Enter'); await page.waitForTimeout(300);
skTxt = await sketchState();
check('clicks then Enter draw one spline through 4 points', () => ok(/spline/i.test(skTxt) && /4 point|4 titik/.test(skTxt), skTxt.slice(0, 400)));

/* a closed spline: click the first point again, save, extrude: the kernel builds a solid */
await page.evaluate(() => window.__idris.openPart({ id: 'sp', name: 'Spline part', material: 'steel', features: [] }));
await openTab('Sketch'); await clickTool('Spline (draw)');
for (const [dx, dy] of [[-100, 0], [0, -70], [100, 0], [0, 70], [-100, 0]]) { await page.mouse.click(vp.x + dx, vp.y + dy); await page.waitForTimeout(150); }
await page.waitForTimeout(250);
await page.evaluate(() => [...document.querySelectorAll('.sktools .chip')].find((b) => b.textContent.trim() === 'Save sketch').click()); await page.waitForTimeout(400);
const spl = await page.evaluate(() => { const p = window.__idris.manual.part(); const f = p && p.features.find((x) => x.type === 'sketch'); const e = f && f.p.ents.find((q) => q.t === 'spline'); return e ? { n: e.pts.length, closed: Math.hypot(e.pts[0][0] - e.pts[e.pts.length - 1][0], e.pts[0][1] - e.pts[e.pts.length - 1][1]) < 0.01 } : null; });
check('clicking the first point again closes the spline', () => ok(spl && spl.closed && spl.n === 5, JSON.stringify(spl)));
await page.evaluate(() => { const p = window.__idris.manual.part(); p.features.push({ id: 'ex2', type: 'push', p: { dist: 8, op: 'add', both: 'one' } }); return window.__idris.rebuild(); });
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 0; }, null, { timeout: 120000 });
const splV = await page.evaluate(() => window.__idris.partInfo());
check('the closed spline extrudes into a solid (kernel volume above 0, height 8 mm)', () => ok(splV.vol > 100 && Math.abs(splV.size[2] - 8) < 0.01, JSON.stringify({ vol: splV.vol, size: splV.size })));
await page.screenshot({ path: '/tmp/comfort-spline.png' });

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad2 = results.filter((r) => !r[0]);
console.log(`\n${results.length - bad2.length}/${results.length} passed`);
process.exit(bad2.length ? 1 : 0);
