/* 100-design manual test (28 Dec 2026), item 1 parts (a) and (b), and item 10 sweep proof.
 *   (a) Mate by clicking faces, with the real mouse: click a face of the moving part, then a face of the target, and
 *       the mate forms — also when both clicks land while the assembly is still rebuilding (they used to be dropped).
 *   (b) Add component: a complex part goes in without hanging; one that lands hidden inside another is moved beside
 *       and said; one that does not build stays in the tree and is said, never silently gone.
 *   (10) Sweep: solid sweeps along an L path and a 3D sketch, and a swept surface, against hand values. */
import { v8Parts } from './v8-29-parts.mjs';
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.asm.busy, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const lastMsgs = (k = 4) => page.evaluate((k) => [...document.querySelectorAll('.ai-body')].slice(-k).map((m) => m.innerText).join('\n'), k);
const idle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !window.__idris.asm.busy() && !document.querySelector('#assyLive') && (a.info.length < 2 || a.clashDone === true); });
const box = (L, W, H, x = 0, y = 0, z = 0, op = 'add') => ({ id: 'b' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'box', L, W, H, x, y, z, op } });
const cyl = (D, H, x = 0, y = 0, z = 0, op = 'add') => ({ id: 'c' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'cyl', D, H, x, y, z, op } });
const part = (name, features) => ({ id: 'i1-' + name.toLowerCase(), name, material: 'steel', features });
const openTab = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n); if (b) b.click(); }, n);
const clickTool = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim().startsWith(n)); if (b) b.click(); return !!b; }, n);
const findFace = (cid, type) => page.evaluate(async ({ cid, type }) => {
  const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect();
  for (let y = r.top + 40; y < r.bottom - 40; y += 9) for (let x = r.left + 40; x < r.right - 40; x += 9) {
    const t = v.pickTriangle(x - r.left, y - r.top); if (!t) continue;
    const hv = await window.__idris.asm.hoverAt(x, y); if (hv && hv.cid === cid && hv.type === type) return [x, y];
  } return null; }, { cid, type });

/* ---------- (a) two-face mate with the mouse, clicks made during a rebuild ---------- */
await openTab('Assembly');
const holes = []; for (let i = 0; i < 30; i++) holes.push(cyl(3, 30, -70 + i * 4.8, 0, -5, 'cut'));
const heavy = part('Heavy', [box(160, 20, 20), ...holes]);
const ids = await page.evaluate((ps) => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = [];
  const at = [[0, 0, 0], [140, 30, 0], [0, -200, 0]];
  ps.forEach((p, i) => { I.asm.insert(p); Object.assign(a.comps[a.comps.length - 1], { t: at[i], placed: true }); });
  return a.comps.map((c) => c.cid); }, [part('Block', [box(80, 80, 100), cyl(40.2, 102, 0, 0, -1, 'cut')]), part('Pin', [cyl(40, 50)]), heavy]);
await idle();
const toolOn = await clickTool('Mate by clicking faces');
await page.waitForSelector('#asmClickMate'); await page.selectOption('#asmClickMate [data-cm-axial]', 'centre'); /* 31 Dec (Muse retest of 7af814d, intentional behaviour change): the default became "Concentric only"; this test checks the slide-in-to-the-middle option, so it chooses it, as a user would */
check('Mate by clicking faces is on the Assembly ribbon', () => ok(toolOn, 'tool not found'));
const pf = await findFace(ids[1], 'CYLINDRE'), bf = await findFace(ids[0], 'CYLINDRE');
check('a point on the pin and a point inside the bore are found on screen', () => ok(pf && bf, JSON.stringify({ pf, bf })));
/* start a slow rebuild (a changed heavy part is built again, view kept) and click during it */
await page.evaluate(() => { const I = window.__idris, a = I.asm.state(), h = a.comps.find((c) => c.name === 'Heavy'); h.part.features[0].p.H = 21; I.asm.rebuild(false); });
const busy1 = await page.evaluate(() => window.__idris.asm.busy());
await page.mouse.move(pf[0], pf[1]); await page.mouse.click(pf[0], pf[1]);
await page.waitForFunction(() => { const s = window.__idris.asm.clickMateState(); return s && s.moving; });
const busy2 = await page.evaluate(() => window.__idris.asm.busy());
await page.evaluate(() => { const I = window.__idris, a = I.asm.state(), h = a.comps.find((c) => c.name === 'Heavy'); h.part.features[0].p.H = 22; I.asm.rebuild(false); });
const busy3 = await page.evaluate(() => window.__idris.asm.busy());
await page.mouse.move(bf[0], bf[1]); await page.mouse.click(bf[0], bf[1]);
await page.waitForFunction(() => (window.__idris.asm.state().clickMates || []).length === 1);
await idle(); await page.waitForTimeout(300);
const pin = await page.evaluate(() => { const a = window.__idris.asm.state(), i = a.info.find((x) => x.cid === a.comps[1].cid).bounds; return { cx: (i[0][0] + i[1][0]) / 2, cy: (i[0][1] + i[1][1]) / 2, z0: i[0][2], z1: i[1][2], mates: a.clickMates, clash: a.clash }; });
const said = await lastMsgs(6);
check('the clicks were made while the assembly was rebuilding (the case that used to drop them)', () => ok(busy1 && busy3, JSON.stringify({ busy1, busy2, busy3 })));
check('the page said the click is kept until the rebuild ends', () => ok(/your click is kept/.test(said), said.slice(-300)));
check('two clicks → the mate is formed: one concentric mate Pin → Block recorded', () => ok(pin.mates.length === 1 && pin.mates[0].kind === 'concentric', JSON.stringify(pin.mates)));
check('…and the pin sits on the bore axis, slid to the middle (Z 25 … 75)', () => ok(near(pin.cx, 0, 1e-3) && near(pin.cy, 0, 1e-3) && near(pin.z0, 25, 1e-3) && near(pin.z1, 75, 1e-3), JSON.stringify(pin)));
check('…with no interference (0.1 mm clearance on radius)', () => ok(!pin.clash.some((x) => /Pin/.test(x.a + x.b)), JSON.stringify(pin.clash)));
/* flat on flat, calm assembly */
const ids2 = await page.evaluate((ps) => { const I = window.__idris, a = I.asm.state(); a.comps.length = 0; a.clickMates = []; a.info = [];
  ps.forEach((p, i) => { I.asm.insert(p); Object.assign(a.comps[a.comps.length - 1], { t: i ? [120, 0, 0] : [0, 0, 0], placed: true }); }); return a.comps.map((c) => c.cid); }, [part('Base', [box(80, 60, 20)]), part('Cube', [box(30, 30, 30)])]);
await idle();
const flat = (cid, want) => page.evaluate(async ({ cid, want }) => { const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect();
  for (let y = r.top + 40; y < r.bottom - 40; y += 7) for (let x = r.left + 40; x < r.right - 40; x += 7) { const hv = await window.__idris.asm.hoverAt(x, y);
    if (hv && hv.cid === cid && hv.type === 'PLANE' && hv.rec && hv.rec.n && hv.rec.n.every((q, k) => Math.abs(q - want[k]) < 1e-6)) return [x, y]; } return null; }, { cid, want });
await page.evaluate(() => { const v = window.__idris.asm.viewer(); v.yaw = -0.6; v.pitch = -0.5; v.dirty = true; });
await page.waitForTimeout(300);
const cubeMinusX = await flat(ids2[1], [-1, 0, 0]);
check('the cube −X face is found on screen', () => ok(cubeMinusX, 'not found'));
await page.mouse.click(cubeMinusX[0], cubeMinusX[1]); await page.waitForFunction(() => { const s = window.__idris.asm.clickMateState(); return s && s.moving; });
/* the engineer turns the view to see the target face, then clicks it */
await page.evaluate(() => { const v = window.__idris.asm.viewer(); v.yaw = 0.9; v.pitch = -0.4; v.dirty = true; });
await page.waitForTimeout(300);
const basePlusX = await flat(ids2[0], [1, 0, 0]);
check('…and, after turning the view, the base +X face', () => ok(basePlusX, 'not found'));
await page.mouse.click(basePlusX[0], basePlusX[1]); await page.waitForFunction(() => (window.__idris.asm.state().clickMates || []).length === 1); await idle();
const fm = await page.evaluate(() => { const a = window.__idris.asm.state(), c = a.info.find((x) => x.cid === a.comps[1].cid).bounds; return { mates: a.clickMates, minx: c[0][0], clash: a.clash }; });
check('flat on flat: a coincident mate forms and the cube touches the base side (cube min X = 40)', () => ok(fm.mates.length === 1 && fm.mates[0].kind === 'coincident' && near(fm.minx, 40, 1e-6) && !fm.clash.length, JSON.stringify(fm)));

/* ---------- (b) Add component: complex, hidden, failed ---------- */
await page.evaluate(() => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = []; });
const block = v8Parts()[0];
const t0 = Date.now();
await page.evaluate((p) => window.__idris.asm.insert(p), block);
await idle();
const t1 = (Date.now() - t0) / 1000;
const st1 = await page.evaluate(() => { const a = window.__idris.asm.state(); return { n: a.comps.length, ok: a.info.filter((x) => x.ok).length, shown: (a.viewCids || []).length }; });
check(`a complex part (the V8 block, 12 features) is added and built in ${t1.toFixed(1)} s, no hang`, () => ok(st1.n === 1 && st1.ok === 1 && st1.shown === 1 && t1 < 120, JSON.stringify(st1)));
await page.evaluate(() => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = []; });
await page.evaluate((p) => window.__idris.asm.insert(p), part('Housing', [box(200, 200, 100)]));
await idle();
/* a new part goes on top of the assembly (Z = 100); this one's geometry starts 80 mm below its origin, so it lands
   at Z 20 … 60, wholly inside the housing */
await page.evaluate((p) => window.__idris.asm.insert(p), part('Hidden', [box(40, 40, 40, 0, 0, -80)]));
await page.waitForFunction(() => [...document.querySelectorAll('.ai-body')].some((m) => /could not be seen/.test(m.innerText)), null, { timeout: 300000 });
await idle();
const hid = await page.evaluate(() => { const a = window.__idris.asm.state(), c = a.comps.find((x) => x.name === 'Hidden'), i = a.info.find((x) => x.cid === c.cid), b = a.info.find((x) => x.cid === a.comps[0].cid);
  return { ok: i.ok, minx: i.bounds[0][0], blockMax: b.bounds[1][0], shown: a.viewCids.includes(c.cid) }; });
const hmsg = await lastMsgs(3);
check('a part that lands inside another is moved beside it (its min X past the block) and stays shown', () => ok(hid.ok && hid.shown && hid.minx > hid.blockMax, JSON.stringify(hid)));
check('…and the chat says how much was hidden, inside what, and where it went', () => ok(/100 % inside Housing/.test(hmsg) && /now beside the assembly/.test(hmsg), hmsg.slice(-400)));
await page.evaluate((p) => window.__idris.asm.insert(p), part('Broken', [{ id: 'g', type: 'gear', p: { kind: 'spur', m: 2, z: 3, b: 10, bore: 0, x: 0, y: 0, bl: 0.05, rot: 0, op: 'add' } }]));
await page.waitForFunction(() => !!document.querySelector('[data-asm-add="failed"]'), null, { timeout: 300000 });
const br = await page.evaluate(() => { const a = window.__idris.asm.state(); return { inTree: a.comps.some((x) => x.name === 'Broken'), msg: document.querySelector('[data-asm-add="failed"]').innerText }; });
check('a part that does not build is said with its reason and stays in the tree (not silently gone)', () => ok(br.inTree && /did not build/.test(br.msg) && /stays in the tree/.test(br.msg), JSON.stringify(br)));
await page.evaluate(() => window.__idris.asm.leave());

/* ---------- (10) sweep proven ---------- */
const buildP = async (features) => { const id = 'sw' + Math.random().toString(36).slice(2, 6);
  await page.evaluate(([id, f]) => window.__idris.openPart({ id, name: id, material: 'steel', features: f }), [id, features]);
  await page.waitForTimeout(300); await page.waitForFunction((id) => { const p = window.__idris.manual.part(); return p && p.id === id && !window.__idris.tools.partBusy(); }, id);
  return page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo() || {}; return { vol: i.vol, area: i.area, feats: p.features.map((f) => ({ type: f.type, err: f.err || '', note: f.note || '', surf: f.surf || null })) }; }); };
const prof = { id: 'pr', type: 'sketch', p: { prof: 'circle', D: 10, plane: 'YZ', at: 'value', off: 0, u: 0, v: 0 } };
const L1 = { id: 'pa', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 0, u: 0, v: 0, ents: [{ id: 'l1', t: 'line', a: [0, 0], b: [100, 0] }], rels: [], dims: [] } };
const s1 = await buildP([prof, L1, { id: 's', type: 'sweep', p: { profile: 'pr', path: 'pa', op: 'add' } }]);
check('sweep Ø10 along a straight 100 mm path = π·25·100 = 7853.98 mm³', () => ok(!s1.feats[2].err && near(s1.vol, Math.PI * 2500, 0.01), `${s1.feats[2].err} ${s1.vol}`));
const s3 = await buildP([prof, { id: 'p3', type: 'sketch', p: { prof: '3d', pts3: '0,0,0; 100,0,0' } }, { id: 's', type: 'sweep', p: { profile: 'pr', path: 'p3', op: 'add' } }]);
check('the same sweep along a 3D sketch gives the same 7853.98 mm³', () => ok(!s3.feats[2].err && near(s3.vol, Math.PI * 2500, 0.01), `${s3.feats[2].err} ${s3.vol}`));
const sL = await buildP([prof, { id: 'p4', type: 'sketch', p: { prof: '3d', pts3: '0,0,0; 100,0,0; 100,0,80' } }, { id: 's', type: 'sweep', p: { profile: 'pr', path: 'p4', op: 'add' } }]);
check('a sweep round an L path (100 + 80 mm) is π·25·180 within 1 % (the corner)', () => ok(!sL.feats[2].err && near(sL.vol, Math.PI * 25 * 180, 0.01 * Math.PI * 25 * 180), `${sL.feats[2].err} ${sL.vol}`));
const ss = await buildP([prof, L1, { id: 's', type: 'surfsweep', p: { profile: 'pr', path: 'pa' } }]);
check('a swept surface of the same circle is a tube of area π·10·100 = 3141.59 mm²', () => ok(!ss.feats[2].err && near(+ss.feats[2].note.match(/([\d,.]+) mm²/)[1].replace(/,/g, ''), Math.PI * 1000, 0.1), ss.feats[2].err || ss.feats[2].note));

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nitem1-mate-add-28des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
