/* Retest of 29 Dec 2026, the remaining categories, proven through the ribbon and the panels:
 *   Weldments  Stair Frame from the ribbon (2 stringers + n treads, cut list, mass = kernel); End Cap on IPE / UPN no
 *              longer hangs and adds exactly two b × h × t plates.
 *   Surface    an open L extruded as a surface and thickened 2 mm (6 800 mm³ by hand); a 180° revolved surface is half
 *              the 360° one.
 *   Sketch     Blocks: select an entity in the list, Make Block, Insert a copy at X, Y.
 *   Drawing    with an assembly open, the Drawing tab makes the A3 assembly drawing (balloons + BOM) instead of refusing;
 *              the sheet opens fitted, 1:1 scrolls.
 *   Mold       cooling channels: the steel between channel and part is measured and equals the distance typed.
 *   Piping     EN 1092-1 PN16 flange, EN 10253-2 tee, EN 558 valve face-to-face from the sourced tables; a size not in
 *              a table is refused, never scaled. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const openTab = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n); if (b) b.click(); }, n);
const clickTool = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim().startsWith(n)); if (b) b.click(); return !!b; }, n);
const idle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 300000 }); };
const build = async (features, material = 'steel') => { await page.evaluate(([fs, m]) => window.__idris.openPart({ id: 'c29-' + Math.random().toString(36).slice(2, 7), name: 'C29', material: m, features: fs }), [features, material]); await idle();
  return page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo(); return { vol: i ? i.vol : null, mass: i ? i.mass : null, feats: JSON.parse(JSON.stringify(p.features)) }; }); };
const lastMsgs = (k = 3) => page.evaluate((k) => [...document.querySelectorAll('.ai-body')].slice(-k).map((m) => m.innerText).join('\n'), k);
const errsOf = (r) => r.feats.filter((x) => x.err).map((x) => x.type + ': ' + x.err).join(' | ');

/* ---------- Weldments ---------- */
await page.evaluate(() => window.__idris.openPart({ id: 'c29-stair', name: 'Stair', material: 'steel', features: [] })); await idle();
await openTab('Weldments');
const stOn = await clickTool('Stair Frame'); await page.waitForTimeout(500);
const stForm = await page.evaluate(() => ({ form: !!document.querySelector('[data-idris-action="form-ok"]'), txt: (document.querySelector('#cadProps') || {}).innerText || '' }));
check('Stair Frame is on the Weldments ribbon and opens its own form on an empty part', () => ok(stOn && stForm.form && /Run \(horizontal length\)/.test(stForm.txt) && !/needs a body first/.test(stForm.txt), JSON.stringify({ stOn, t: stForm.txt.slice(0, 200) })));
await page.click('[data-idris-action="form-ok"]'); await idle();
const st = await page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo(), s = p.features.find((x) => x.type === 'stair'); return { err: s && s.err, st: s && s.stair, cut: s && s.cut && s.cut.length, mass: i && i.mass, mat: p.material, note: s && s.note }; });
check('Stair Frame builds 2 stringers + 10 treads: riser 180, going 300 (defaults 3000 × 1800 / 10)', () => ok(!st.err && st.cut === 12 && near(st.st.riser_mm, 180, 1e-9) && near(st.st.going_mm, 300, 1e-9), JSON.stringify(st)));
check('…steel, mass = kernel volume of UPN 80 stringers + SHS 40×40×3 treads (90.44 kg)', () => ok(st.mat === 'steel' && near(st.mass, 90440.2, 1), JSON.stringify(st)));
check('…the note says no stair code is checked', () => ok(/not checked/.test(st.note || ''), st.note));
const one = { id: 'one', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 0, u: 0, v: 0, ents: [{ id: 's', t: 'line', a: [0, 0], b: [1000, 0], c: 0 }], rels: [], dims: [] } };
for (const [pr, bb, hh] of [['IPE 100', 55, 100], ['UPN 80', 45, 80]]) {
  const t0 = Date.now();
  const a = await build([one, { id: 'm', type: 'member', p: { profile: pr, trim: 'none', op: 'add' } }]);
  const b = await build([one, { id: 'm', type: 'member', p: { profile: pr, trim: 'none', op: 'add' } }, { id: 'c', type: 'endcap', p: { sketch: 'one', profile: pr, t: 6, op: 'add' } }]);
  const secs = (Date.now() - t0) / 1000;
  check(`End Cap on ${pr}: builds in ${secs.toFixed(1)} s (it hung before) and adds two ${bb} × ${hh} × 6 plates`, () => ok(!errsOf(b) && secs < 60 && near(b.vol - a.vol, 2 * bb * hh * 6, 0.5), `${errsOf(b)} ${b.vol - a.vol}`));
}

/* ---------- Surface ---------- */
const ln = (id, a, b) => ({ id, t: 'line', a, b, c: 0 }), arc = (id, s, e, m) => ({ id, t: 'arc', s, e, m, c: 0 });
const sk = (E, plane = 'XY') => ({ id: 's', type: 'sketch', p: { prof: 'ents', plane, at: 'value', off: 0, u: 0, v: 0, ents: E, rels: [], dims: [] } });
const sL = await build([sk([ln('a', [0, 0], [40, 0]), ln('b', [40, 0], [40, 30])]), { id: 'x', type: 'surfext', p: { sketch: 's', len: 50 } }, { id: 't', type: 'surfthick', p: { t: 2 } }]);
check('an open L extrudes as a surface and thickens 2 mm: 70·2·50 − 2·2·50 = 6 800 mm³', () => ok(!errsOf(sL) && near(sL.vol, 6800, 0.5), `${errsOf(sL)} ${sL.vol}`));
const r360 = await build([sk([arc('a', [10, 0], [10, 40], [25, 20])], 'XZ'), { id: 'x', type: 'surfrev', p: { sketch: 's', angle: 360, axis: 'Z' } }, { id: 't', type: 'surfthick', p: { t: 2 } }]);
const r180 = await build([sk([arc('a', [10, 0], [10, 40], [25, 20])], 'XZ'), { id: 'x', type: 'surfrev', p: { sketch: 's', angle: 180, axis: 'Z' } }, { id: 't', type: 'surfthick', p: { t: 2 } }]);
check('an open arc revolves and thickens; 180° is half of 360° (it was a full turn)', () => ok(!errsOf(r360) && !errsOf(r180) && near(r180.vol, r360.vol / 2, 0.5), `${errsOf(r360)} ${errsOf(r180)} ${r360.vol} ${r180.vol}`));

/* ---------- Sketch blocks ---------- */
await page.evaluate(() => window.__idris.openPart({ id: 'c29-blk', name: 'Plate', material: 'steel', features: [] })); await idle();
await page.evaluate(() => window.__idris.tools.openSketchSession('sblock'));
await page.evaluate(() => { const a = window.__idris.tools.skSession(); a.p.ents = [
  { id: 'r1', t: 'line', a: [0, 0], b: [100, 0], c: 0 }, { id: 'r2', t: 'line', a: [100, 0], b: [100, 60], c: 0 }, { id: 'r3', t: 'line', a: [100, 60], b: [0, 60], c: 0 }, { id: 'r4', t: 'line', a: [0, 60], b: [0, 0], c: 0 },
  { id: 'h1', t: 'circle', o: [20, 30], r: 5, c: 0 }]; a.tool = 'sblock'; });
await page.evaluate(() => { const b = [...document.querySelectorAll('#cadProps .sktools button')].find((x) => /^Blocks$/.test(x.textContent.trim())); if (b) b.click(); });
await page.waitForTimeout(300);
await page.evaluate(() => { const li = document.querySelector('#cadProps [data-sk-ent="h1"]'); if (li) li.click(); });
await page.waitForTimeout(200);
await page.evaluate(() => { const i = document.querySelector('#cadProps [data-sk="blk-name"]'); i.value = 'Hole'; i.dispatchEvent(new Event('input', { bubbles: true })); });
await page.evaluate(() => document.querySelector('#cadProps [data-sk="blk-make"]').click()); await page.waitForTimeout(300);
const made = await page.evaluate(() => { const a = window.__idris.tools.skSession(); return { n: (a.p.ents || []).filter((e) => e.blk).length, note: a.note, defs: Object.keys(window.__idris.state.part.blocks || {}) }; });
check('Make Block from the selected circle stores block "Hole" and tags it as instance 1', () => ok(made.n === 1 && made.defs.includes('Hole'), JSON.stringify(made)));
for (const [k, v] of [['x', 80], ['y', 30], ['ang', 0]]) await page.evaluate(([k, v]) => { const i = document.querySelector(`#cadProps [data-sk="blk-${k}"]`); i.value = String(v); i.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
await page.evaluate(() => document.querySelector('#cadProps [data-sk="blk-insert"]').click()); await page.waitForTimeout(300);
const ins = await page.evaluate(() => { const a = window.__idris.tools.skSession(); return (a.p.ents || []).filter((e) => e.t === 'circle').map((e) => [e.o, e.r, !!e.blk]); });
check('Insert Block puts a second Ø10 circle at (80, 30)', () => ok(ins.length === 2 && ins.some(([o, r, b]) => near(o[0], 80, 1e-6) && near(o[1], 30, 1e-6) && r === 5 && b), JSON.stringify(ins)));

/* ---------- Drawing: the Drawing tab with an assembly open ---------- */
await openTab('Assembly');
await page.evaluate(() => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = [];
  I.asm.insert({ id: 'c29-base', name: 'Base', material: 'steel', features: [{ id: 'b', type: 'shape', p: { kind: 'box', L: 80, W: 60, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] });
  I.asm.insert({ id: 'c29-pin', name: 'Pin', material: 'steel', features: [{ id: 'c', type: 'shape', p: { kind: 'cyl', D: 10, H: 30, x: 0, y: 0, z: 10, op: 'add' } }] }); });
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.info && a.info.length === 2 && !window.__idris.asm.busy(); }, null, { timeout: 300000 });
await openTab('Drawing'); await clickTool('Working Drawings');
await page.waitForFunction(() => !!document.querySelector('#occtDrawing svg'), null, { timeout: 120000 }).catch(() => {});
const dw = await page.evaluate(() => { const d = document.querySelector('#occtDrawing'); if (!d) return null; const dl = d.closest('.lib-in'); return { fit: d.dataset.fit, w: dl.scrollWidth, cw: dl.clientWidth, txt: d.textContent.slice(0, 2000) }; });
const dmsg = await lastMsgs(2);
check('the Drawing tab makes the A3 assembly drawing with balloons and a BOM (not "made for one part")', () => ok(dw && !/made for one part/.test(dmsg) && /balloon/i.test(dmsg) && /Base/.test(dw.txt) && /Pin/.test(dw.txt), JSON.stringify({ dw: dw && dw.fit, dmsg })));
check('…the sheet opens fitted to the window (no scrolling needed)', () => ok(dw && dw.fit === '1' && dw.w <= dw.cw + 2, JSON.stringify(dw && { fit: dw.fit, w: dw.w, cw: dw.cw })));
await page.click('[data-do="dwg-fit"]'); await page.waitForTimeout(200);
const big = await page.evaluate(() => { const d = document.querySelector('#occtDrawing'), dl = d.closest('.lib-in'); return { fit: d.dataset.fit, w: dl.scrollWidth, cw: dl.clientWidth }; });
{ const db = await (await page.$('#occtdwg .lib-in')).boundingBox(); await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2); } await page.mouse.wheel(0, 300); await page.waitForTimeout(200);
const top = await page.evaluate(() => document.querySelector('#occtDrawing').closest('.lib-in').scrollTop);
check('…1:1 shows the sheet at full size and the mouse wheel scrolls it', () => ok(big.fit === '0' && big.w > big.cw && top > 0, JSON.stringify({ big, top })));
await page.keyboard.press('Escape');
await page.evaluate(() => window.__idris.asm.leave());

/* ---------- Mold cooling ---------- */
const md = await build([{ id: 'a', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 20, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'm', type: 'mold', p: { margin: 20, parting: 10, nx: 1, ny: 1, gap: 15 } },
  { id: 'c', type: 'moldtool', p: { kind: 'cooling', d: 6, half: 'both', axis: 'X', cn: 2, depth: 8 } }], 'abs');
const cm = md.feats[2].mold || {};
check('cooling: 4 channels Ø6 through an 80 mm block remove 4·π·3²·80 = 9 047.8 mm³', () => ok(!errsOf(md) && cm.channels === 4 && near(cm.removed, 4 * Math.PI * 9 * 80, 0.5), `${errsOf(md)} ${JSON.stringify(cm)}`));
check('…steel between channel and part is measured by the kernel and equals the 8 mm typed', () => ok(near(cm.min_gap_mm, 8, 1e-3) && cm.rule_checked === false, JSON.stringify(cm)));

/* ---------- Piping fittings ---------- */
const fit = async (kind, dn) => { const r = await build([{ id: 'f', type: 'pipefit', p: { kind, dn, axis: 'X', x: 0, y: 0, z: 0 } }]); return { ...r, F: r.feats[0].fitting, err: r.feats[0].err }; };
const fl = await fit('flange', 'DN50'), te = await fit('tee', 'DN50'), va = await fit('valve', 'DN80'), bad = await fit('tee', 'DN100');
check('EN 1092-1 PN16 DN50 flange: D 165, bolt circle 125, 4 × Ø18 M16, 18 thick, source named', () => ok(!fl.err && fl.F.D === 165 && fl.F.K === 125 && fl.F.n === 4 && fl.F.L === 18 && fl.F.C === 18 && /EN 1092-1/.test(fl.F.source), JSON.stringify(fl.F)));
check('EN 10253-2 DN50 equal tee: centre-to-end 64 mm → 128 mm along the run', () => ok(!te.err && te.F.F === 64 && near(te.F.length_along_mm, 128, 1e-6), JSON.stringify(te.F)));
check('EN 558 series 1 DN80 valve: face-to-face 310 mm, body labelled an assumed envelope', () => ok(!va.err && va.F.FTF === 310 && near(va.F.length_along_mm, 310, 1e-6) && /assumed/.test(va.feats[0].note), JSON.stringify(va.F)));
check('a tee size not in the sourced table (DN100) is refused as not_checked, not scaled', () => ok(/not_checked/.test(bad.err || ''), bad.err));

/* ---------- Volute Casing default build (retest: "measured mass, or a loud failure") ---------- */
const vd = await page.evaluate(() => window.__idris.tools.featDefaults('volute'));
const vo = await build([{ id: 'v', type: 'volute', p: vd }]);
check('Volute Casing with its defaults builds and is measured (volume and mass from the kernel)', () => ok(!errsOf(vo) && vo.vol > 0 && vo.mass > 0 && /Geometry only/.test(vo.feats[0].note || ''), `${errsOf(vo)} ${vo.vol} ${vo.mass}`));

check('no page errors', () => ok(errs.length === 0, errs.slice(0, 3).join(' | ')));
await browser.close();
const nbad = results.filter((r) => !r[0]);
console.log(`categories-29des: ${results.length - nbad.length}/${results.length} passed`);
process.exit(nbad.length ? 1 : 0);
