/* Muse queue 2 Jan 2027, item 1 (assembly and mate), from her manual tests of 28/30 Dec (306e9cc) and the V8 test of
 * 13 Dec. Muse's exact design files are not in the Project, so each case rebuilds the situation her report gives
 * (the reply, the move, the overlap), with the real mouse:
 *  (b1) design 01: "Mated, concentric: … Ø64 on the axis of Part1 Ø152 (moved 92 mm sideways …)" and the intake ended
 *       inside the block (1 227 747 mm³). Here: an intake Ø64 mated onto a Ø152 boss of a block.
 *  (b3) design 10: "coincident moved 127 mm along the normal" and the housing swallowed the cover (624 583.8 mm³).
 *       Here: a cover's bottom face clicked onto the housing's inner floor.
 *  control: the cover onto the housing's rim mates clean. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const SECTIONS = (process.env.SECTIONS || 'mate').split(',');
const on = (k) => SECTIONS.includes(k) || SECTIONS.includes('all');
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
const part = (name, features) => ({ id: 'm2-' + name.toLowerCase(), name, material: 'steel', features });
const openTab = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n); if (b) b.click(); }, n);
const clickTool = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim().startsWith(n)); if (b) b.click(); return !!b; }, n);
const setup = (ps, at) => page.evaluate(([ps, at]) => { const I = window.__idris; if (!I.asm.state()) I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.clickMates = []; a.info = [];
  ps.forEach((p, i) => { I.asm.insert(p); Object.assign(a.comps[a.comps.length - 1], { t: at[i], placed: true }); }); return a.comps.map((c) => c.cid); }, [ps, at]);
const view = (yaw, pitch) => page.evaluate(([y, p]) => { const v = window.__idris.asm.viewer(); v.yaw = y; v.pitch = p; v.dirty = true; }, [yaw, pitch]);
const face = (cid, want) => page.evaluate(async ({ cid, want }) => { const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect();
  for (let y = r.top + 30; y < r.bottom - 30; y += 6) for (let x = r.left + 30; x < r.right - 30; x += 6) { const hv = await window.__idris.asm.hoverAt(x, y);
    if (!hv || hv.cid !== cid || hv.type !== want.type) continue;
    if (want.r != null && !(Math.abs(hv.r - want.r) < 1e-3)) continue;
    if (want.n && !(hv.rec && hv.rec.n && hv.rec.n.every((q, k) => Math.abs(q - want.n[k]) < 1e-6))) continue;
    if (want.zMin != null) { const t = v.pickTriangle(x - r.left, y - r.top); if (!t || !t.p || t.p[2] < want.zMin) continue; }
    return [x, y]; } return null; }, { cid, want });
const state = () => page.evaluate(() => { const a = window.__idris.asm.state(); return { t: a.comps.map((c) => [c.name, c.t]), mates: (a.clickMates || []).length, clash: (a.clash || []).map((x) => [x.a, x.b, +(+x.v).toFixed(1)]) }; });
const mate = async (p1, p2) => { await page.mouse.move(p1[0], p1[1]); await page.mouse.click(p1[0], p1[1]);
  await page.waitForFunction(() => { const s = window.__idris.asm.clickMateState(); return s && s.moving; });
  const n0 = await page.evaluate(() => document.querySelectorAll('.ai-body').length);
  await page.mouse.move(p2[0], p2[1]); await page.mouse.click(p2[0], p2[1]);
  await page.waitForFunction((n0) => { const b = [...document.querySelectorAll('.ai-body')].slice(n0).map((x) => x.innerText).join(' '); return /Mated|Not mated|Ter-mate|Tidak di-mate/.test(b); }, n0, { timeout: 300000 });
  await idle(); await page.waitForTimeout(400); return lastMsgs(3); };

if (on('mate')) {
  await openTab('Assembly');
  /* (b1) the intake Ø64 onto the Ø152 boss of the block */
  const [blk, itk] = await setup([part('Block', [box(300, 300, 200), cyl(152, 60, 0, 0, 200)]), part('Intake', [cyl(64, 150)])], [[0, 0, 0], [420, 0, 0]]);
  await idle();
  await clickTool('Mate by clicking faces'); await page.waitForSelector('#asmClickMate');
  await view(-0.6, -0.45); await page.waitForTimeout(400);
  const pI = await face(itk, { type: 'CYLINDRE', r: 32 }), pB = await face(blk, { type: 'CYLINDRE', r: 76 });
  check('(b1) the intake Ø64 and the block boss Ø152 are found on screen by hover', () => ok(pI && pB, JSON.stringify({ pI, pB })));
  const s0 = await state(); const said1 = await mate(pI, pB); const s1 = await state();
  console.log('B1', JSON.stringify({ said: said1.slice(-500), s0, s1 }));
  check('(b1) the mate that would put the intake into the block is not made: nothing moved, 0 mates', () => ok(JSON.stringify(s1.t) === JSON.stringify(s0.t) && s1.mates === 0, JSON.stringify({ s0, s1 })));
  check('(b1) …and the reply says so with the overlap volume', () => ok(/Not mated, nothing moved: this mate would put Intake [\d ,.]+ mm³ into Block/.test(said1), said1.slice(-400)));
  const anyway = page.locator('button', { hasText: /^Mate anyway/ }).last();
  const hasAnyway = await anyway.count(); check('(b1) the Mate anyway button is there', () => ok(hasAnyway === 1, String(hasAnyway)));
  if (hasAnyway) { await anyway.click(); await page.waitForTimeout(500); await idle(); await page.waitForTimeout(400); }
  const s2 = await state(); const said2 = await lastMsgs(2);
  check('(b1) Mate anyway applies it and says NOT CLEAN with the volume', () => ok(s2.mates === 1 && /Mated anyway: Intake on Block, overlapping it by [\d ,.]+ mm³/.test(said2) && s2.t[1][1][0] === 0, JSON.stringify({ s2, said2: said2.slice(-300) })));
  await page.keyboard.press('Escape').catch(() => {});

  /* (b3) cover onto the housing's inner floor (swallowed), then onto its rim (clean) */
  const [hsg, cov] = await setup([part('Housing', [box(200, 200, 100), box(180, 180, 96, 0, 0, 5, 'cut')]), part('Cover', [box(200, 200, 5)])], [[0, 0, 0], [150, 0, 150]]);
  await idle();
  if (!(await page.locator('#asmClickMate').count())) { await clickTool('Mate by clicking faces'); await page.waitForSelector('#asmClickMate'); }
  /* the engineer turns the view under the cover to click its bottom face, then over the housing to click inside */
  const floorRim = () => page.evaluate(async ({ cid }) => { const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect(); const out = {};
    for (let y = r.top + 30; y < r.bottom - 30; y += 5) for (let x = r.left + 30; x < r.right - 30; x += 5) { const hv = await window.__idris.asm.hoverAt(x, y);
      if (!hv || hv.cid !== cid || hv.type !== 'PLANE' || !hv.rec || !hv.rec.n || Math.abs(hv.rec.n[2] - 1) > 1e-6) continue;
      const z = hv.rec.p ? hv.rec.p[2] : null;   /* the plane of the face under the pointer: floor Z 5, rim Z 100 */
      if (z != null && z < 50 && !out.floor) out.floor = [x, y]; if (z != null && z > 90 && !out.rim) out.rim = [x, y]; if (out.floor && out.rim) return out; } return out; }, { cid: hsg });
  const mateVia = async (targetKey) => {
    await view(-0.5, -0.9); await page.waitForTimeout(400); const pC = await face(cov, { type: 'PLANE', n: [0, 0, -1] });
    if (!pC) return { err: 'cover bottom not found' };
    await page.mouse.move(pC[0], pC[1]); await page.mouse.click(pC[0], pC[1]);
    await page.waitForFunction(() => { const s = window.__idris.asm.clickMateState(); return s && s.moving; });
    await view(-0.5, 0.9); await page.waitForTimeout(400); const fr = await floorRim(); const p2 = fr[targetKey];
    if (!p2) return { err: 'housing ' + targetKey + ' not found', fr };
    console.log('PICK', targetKey, JSON.stringify(fr));
    const n0 = await page.evaluate(() => document.querySelectorAll('.ai-body').length);
    await page.mouse.move(p2[0], p2[1]); await page.mouse.click(p2[0], p2[1]);
    await page.waitForFunction((n0) => { const b = [...document.querySelectorAll('.ai-body')].slice(n0).map((x) => x.innerText).join(' '); return /Mated|Not mated|Ter-mate|Tidak di-mate/.test(b); }, n0, { timeout: 300000 });
    await idle(); await page.waitForTimeout(400); return { said: await lastMsgs(3) }; };
  const t0 = await state(); const r3 = await mateVia('floor'); const t1 = await state();
  console.log('B3 picks', JSON.stringify(r3.fr || null)); console.log('B3', JSON.stringify({ r3: { ...r3, said: (r3.said || '').slice(-500) }, t0, t1 }));
  check('(b3) the cover clicked onto the housing floor is not pushed into the housing: nothing moved', () => ok(!r3.err && JSON.stringify(t1.t) === JSON.stringify(t0.t) && t1.mates === 0, JSON.stringify({ r3, t0, t1 })));
  check('(b3) …and the reply gives the overlap it would make', () => ok(/Not mated, nothing moved: this mate would put Cover [\d ,.]+ mm³ into Housing/.test(r3.said || ''), String(r3.said || r3.err).slice(-400)));
  const r4 = await mateVia('rim'); const t2 = await state();
  console.log('B3 rim', JSON.stringify({ r4: { ...r4, said: (r4.said || '').slice(-400) }, t2 }));
  check('(control) the cover onto the housing rim mates, tight and clean (Z 100)', () => ok(!r4.err && t2.mates === 1 && near(t2.t[1][1][2], 100, 1e-3) && t2.t[1][1][0] === 150 && /tight and clean|Interference: none/.test(r4.said), JSON.stringify({ r4, t2 })));
}

if (on('scale')) {
  /* (a) the V8 test of 13 Dec: rebuild after an insert passed 30 s at 79 components and 60 s from ±164; reopening 171
     took 60–120 s. Here: the same kind of assembly (a block, heads, pistons, rods, pins as linked copies of 6 parts),
     grown to 79, 164 and 171 components; each insert's rebuild and the reopen of 171 are timed as the page reports. */
  const sidle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !window.__idris.asm.busy() && !document.querySelector('#assyLive'); }, null, { timeout: 900000 });
  await openTab('Assembly');
  const src = [part('V8 block', [box(420, 180, 200), cyl(80.2, 220, 0, 0, -10, 'cut')]), part('Piston', [cyl(80, 60)]), part('Rod', [box(20, 30, 150)]), part('Pin', [cyl(22, 70)]), part('Ring', [cyl(80, 3)]), part('Bolt M10', [cyl(10, 60)])];
  await page.evaluate((src) => { const I = window.__idris; if (I.asm.state()) I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = [];
    const l = JSON.parse(localStorage.getItem('idris-parts') || '[]'); src.forEach((p, i) => { l.unshift({ ...p, t: Date.now() + i }); }); localStorage.setItem('idris-parts', JSON.stringify(l)); }, src);
  const grow = (n) => page.evaluate(async ({ n, src }) => { const I = window.__idris, a = I.asm.state();
    while (a.comps.length < n - 1) { const k = a.comps.length, p = src[k === 0 ? 0 : 1 + (k % 5)]; I.asm.insert(JSON.parse(JSON.stringify(p))); const c = a.comps[a.comps.length - 1]; c.link = p.id; c.linkT = Date.now(); Object.assign(c, { t: [(k % 12) * 100, Math.floor(k / 12) * 100, 300], placed: true }); }
    await I.asm.rebuild(true); }, { n, src });
  const timedInsert = async () => { const t0 = Date.now(); await page.evaluate(async (src) => { const I = window.__idris, a = I.asm.state(), k = a.comps.length, p = src[1 + (k % 5)];
      I.asm.insert(JSON.parse(JSON.stringify(p))); const c = a.comps[a.comps.length - 1]; c.link = p.id; c.linkT = Date.now(); Object.assign(c, { t: [(k % 12) * 100, Math.floor(k / 12) * 100, 300], placed: true }); await I.asm.rebuild(false); }, src);
    await sidle(); const s = (Date.now() - t0) / 1000; const lr = await page.evaluate(() => { const a = window.__idris.asm.state(); return { n: a.comps.length, built: (a.info || []).filter((x) => x.ok).length, last: a.lastRebuild || null }; }); return { s, ...lr }; };
  const out = {};
  for (const n of [79, 164, 171]) { await grow(n); await sidle(); out[n] = await timedInsert(); console.log('SCALE insert', n, JSON.stringify(out[n])); }
  const id = await page.evaluate(() => { const I = window.__idris; const a = I.asm.state(); I.asm.leave(); return a.id; });
  const t0 = Date.now(); await page.evaluate((id) => window.__idris.manual.openAssy(id), id); await sidle(); const reopen = (Date.now() - t0) / 1000;
  const after = await page.evaluate(() => { const a = window.__idris.asm.state(); return { n: a.comps.length, built: (a.info || []).filter((x) => x.ok).length }; });
  console.log('SCALE reopen', reopen, JSON.stringify(after));
  check(`(a) insert at 79 components: rebuild ${out[79].s.toFixed(1)} s (13 Dec: > 30 s), all built`, () => ok(out[79].s < 30 && out[79].built === out[79].n, JSON.stringify(out[79])));
  check(`(a) insert at 164 components: rebuild ${out[164].s.toFixed(1)} s (13 Dec: > 60 s), all built`, () => ok(out[164].s < 60 && out[164].built === out[164].n, JSON.stringify(out[164])));
  check(`(a) insert at 171 components: rebuild ${out[171].s.toFixed(1)} s, all built`, () => ok(out[171].s < 60 && out[171].built === out[171].n, JSON.stringify(out[171])));
  check(`(a) reopen of 171 components: ${reopen.toFixed(1)} s (13 Dec: 60–120 s), all built`, () => ok(reopen < 60 && after.n === 171 && after.built === after.n, JSON.stringify({ reopen, after })));
}

if (on('tools')) {
  /* (c) design 10, 30 Dec: "exploded reads 0 mm though 60 was typed", "clicking BOM shows no panel". The real
     ribbon buttons, typed with the keyboard. */
  await openTab('Assembly');
  await setup([part('Base', [box(200, 120, 10)]), part('Pedestal', [box(40, 60, 50)]), part('Cap', [box(200, 120, 4)])], [[0, 0, 0], [0, 0, 10], [0, 0, 60]]);
  await idle();
  const btn = async (re) => { const b = page.locator('#xrib .xr-t', { hasText: re }).first(); await b.scrollIntoViewIfNeeded().catch(() => {}); const bb = await b.boundingBox(); if (!bb) return false; await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); return true; };
  const e1 = await btn(/^Exploded View/); await page.waitForSelector('#expoDlg', { timeout: 20000 }).catch(() => {});
  const fld = page.locator('#expoDlg [data-explode-mm]');
  if (await fld.count()) { await fld.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('60'); await page.waitForTimeout(2500); }
  const ex = await page.evaluate(() => ({ dlg: !!document.querySelector('#expoDlg'), txt: (document.querySelector('#expoDlg .tool-out') || {}).innerText || '', parts: (window.__idris.asm.viewer().parts || []).length }));
  console.log('EXPLODE', JSON.stringify(ex));
  check('(c) Exploded View: typing 60 says "Exploded by 60 mm"', () => ok(e1 && ex.dlg && /Exploded by 60 mm/.test(ex.txt), JSON.stringify(ex)));
  await page.locator('#expoDlg button', { hasText: /^Done$/ }).click().catch(() => {}); await page.waitForTimeout(800); await idle();
  const b1 = await btn(/^Bill of Materials/); await page.waitForTimeout(2500);
  const bom = await page.evaluate(() => { const d = document.querySelector('#bomdlg'); if (!d) return { dlg: false }; const r = d.getBoundingClientRect(); return { dlg: true, vis: r.width > 50 && r.height > 50, txt: d.innerText.slice(0, 400) }; });
  console.log('BOM', JSON.stringify(bom));
  check('(c) Bill of Materials: the panel opens with the three parts', () => ok(b1 && bom.dlg && bom.vis && /Base/.test(bom.txt) && /Pedestal/.test(bom.txt) && /Cap/.test(bom.txt), JSON.stringify(bom)));
}

console.log('page errors:', errs.length ? errs.slice(0, 5) : 'none');
const failed = results.filter((r) => !r[0]).length;
console.log(`muse-2jan-item1: ${results.length - failed}/${results.length} passed`);
await browser.close(); process.exit(failed ? 1 : 0);
