/* Assembly fixes from the manual test v2 (23 Dec 2026, V8 / spur gearbox / sport car, desktop, no AI):
 *   1. Auto Assembly keeps the components the engineer placed (it used to stack everything, centred);
 *   2. rotation about X and Y, not only Z;
 *   3. Mate opens a form (component to move, target, coincident / concentric / both) and applies it;
 *   4. one step the kernel cannot make (a fillet) no longer takes the component out of the assembly: the body of
 *      the steps that built is shown and weighed, and the failed step is named;
 *   5. interference is checked on the manual layout after every rebuild, without Auto Assembly;
 *   6. a 6205 bearing is in the Library.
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
await page.route('**/*', (r) => (/127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort()));
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.tools.libPart, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const openTab = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(300); };
const clickTool = async (n) => { await page.evaluate((x) => [...document.querySelectorAll('#xrib .xr-t')].find((b) => b.textContent.trim() === x).click(), n); await page.waitForTimeout(400); };
const idle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !document.querySelector('#assyLive') && !document.querySelector('#cchecks .cdot.run'); }, null, { timeout: 180000 });
const st = () => page.evaluate(() => { const a = window.__idris.asm.state(); return { comps: a.comps.map((c) => ({ cid: c.cid, name: c.name, t: c.t, rx: c.rx || 0, ry: c.ry || 0, rz: c.rz || 0, placed: !!c.placed })),
  info: (a.info || []).map((x) => ({ cid: x.cid, ok: x.ok, bounds: x.bounds, vol: x.vol, failed: x.failed || null })), clashDone: !!a.clashDone, clash: a.clash || [], log: a.log || [] }; });

/* 6. the Library has the bearing */
const lib = await page.evaluate(() => window.__idris.tools.LIB_PARTS.map((x) => x[0]));
check('the Library has a 6205 deep groove ball bearing', () => ok(lib.some((n) => /6205/.test(n)), JSON.stringify(lib)));
const iB = lib.findIndex((n) => /6205/.test(n)), iH = lib.findIndex((n) => /Open housing/.test(n)), iS = lib.findIndex((n) => /Spacer/.test(n));

await openTab('Assembly');
await page.evaluate((ix) => { const I = window.__idris; I.asm.start(); for (const i of ix) I.asm.insert(I.tools.libPart(i)); }, [iH, iB, iS]);
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.comps.length === 3 && a.info && a.info.length === 3; }, null, { timeout: 180000 }); await idle();
let s = await st();
const bearing = s.comps.find((c) => /6205/.test(c.name)), spacer = s.comps.find((c) => /Spacer/.test(c.name)), housing = s.comps.find((c) => /housing/i.test(c.name));
const bInfo = s.info.find((x) => x.cid === bearing.cid);
check('the bearing builds: 52 x 52 x 15 mm body with a measured volume', () => { const b = bInfo.bounds, sz = [0, 1, 2].map((k) => b[1][k] - b[0][k]);
  ok(bInfo.ok && Math.abs(sz[0] - 52) < 0.01 && Math.abs(sz[1] - 52) < 0.01 && Math.abs(sz[2] - 15) < 0.01 && bInfo.vol > 0, JSON.stringify({ sz, vol: bInfo.vol })); });

/* 2. + 5. place the bearing by hand: Move / Rotate opens the Edit tab; rotation about X stands it up */
await page.evaluate((cid) => window.__idris.asm.select(cid), bearing.cid);
await clickTool('Move / Rotate Component');
const fields = await page.evaluate(() => [...document.querySelectorAll('[data-assy-pos]')].map((n) => n.dataset.assyPos));
check('Move / Rotate shows Position X, Y, Z and Rotation about X, Y, Z', () => ok(['x', 'y', 'z', 'rx', 'ry', 'rz'].every((k) => fields.includes(k)), JSON.stringify(fields)));
for (const [k, v] of [['x', 120], ['y', 0], ['z', 26], ['rx', 90]]) await page.fill(`[data-assy-pos="${k}"]`, String(v));
await page.evaluate(() => [...document.querySelectorAll('.pact .chip.primary')].find((b) => b.textContent.trim() === 'Move').click());
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.comps.some((c) => c.rx === 90); }); await idle();
await page.waitForFunction(() => window.__idris.asm.state().clashDone === true, null, { timeout: 120000 });
s = await st();
const b1 = s.comps.find((c) => c.cid === bearing.cid), bb1 = s.info.find((x) => x.cid === bearing.cid).bounds;
check('rotation about X turns the bearing: its axis now lies along Y (Y span 15, Z span 52)', () => ok(b1.rx === 90 && b1.placed && Math.abs((bb1[1][1] - bb1[0][1]) - 15) < 0.01 && Math.abs((bb1[1][2] - bb1[0][2]) - 52) < 0.01, JSON.stringify({ b1, bb1 })));
const row = await page.evaluate(() => { const li = [...document.querySelectorAll('#cchecks li')].find((n) => /Interference|Interferensi/.test(n.innerText)); return li ? li.innerText : ''; });
check('interference is checked on the manual layout without Auto Assembly', () => ok(s.clashDone && !/not checked|belum dicek/.test(row), row));

/* 1. Auto Assembly keeps the placed bearing where it is */
const before = JSON.stringify({ t: b1.t, rx: b1.rx, ry: b1.ry, rz: b1.rz });
await clickTool('Auto Assembly');
await page.waitForFunction(() => (window.__idris.asm.state().log || []).length > 0, null, { timeout: 180000 }); await idle();
s = await st();
const b2 = s.comps.find((c) => c.cid === bearing.cid);
check('Auto Assembly keeps the placed component exactly where it was', () => ok(JSON.stringify({ t: b2.t, rx: b2.rx, ry: b2.ry, rz: b2.rz }) === before, before + ' -> ' + JSON.stringify(b2)));
check('the Auto Assembly log says so', () => ok(s.log.some((l) => /kept where you placed it|tetap di posisi/.test(l)), JSON.stringify(s.log)));
check('the component that was never placed is still stacked by Auto Assembly', () => { const sp = s.comps.find((c) => c.cid === spacer.cid); ok(sp.t[2] > 0, JSON.stringify(sp)); });

/* 3. Mate is a form */
await clickTool('Mate');
await page.waitForSelector('#asmTool[data-tool="mate"]', { timeout: 10000 });
const mateFields = await page.evaluate(() => [...document.querySelectorAll('#asmTool [data-k]')].map((n) => n.dataset.k));
check('Mate opens a form: component to move, target, mate type, offset', () => ok(['moving', 'target', 'type', 'offset'].every((k) => mateFields.includes(k)), JSON.stringify(mateFields)));
await page.selectOption('#asmTool [data-k="moving"]', spacer.cid); await page.waitForTimeout(200);
await page.selectOption('#asmTool [data-k="target"]', housing.cid); await page.waitForTimeout(200);
await page.selectOption('#asmTool [data-k="type"]', 'both'); await page.waitForTimeout(200);
await page.evaluate(() => [...document.querySelectorAll('#asmTool button')].find((b) => /^(Run|Jalankan)$/.test(b.textContent.trim())).click());
await page.waitForFunction((cid) => window.__idris.asm.state().comps.find((c) => c.cid === cid).placed === true, spacer.cid, { timeout: 60000 }); await idle();
s = await st();
const sb = s.info.find((x) => x.cid === spacer.cid).bounds, hb = s.info.find((x) => x.cid === housing.cid).bounds;
check('the mate puts the spacer on top of the housing, centred on it (no vertical hole in both)', () => {
  const cx = (b) => [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2];
  ok(Math.abs(sb[0][2] - hb[1][2]) < 1e-6 && Math.hypot(cx(sb)[0] - cx(hb)[0], cx(sb)[1] - cx(hb)[1]) < 1e-6, JSON.stringify({ sb, hb })); });

/* 4. a fillet the kernel cannot make does not take the component out */
await page.evaluate(() => { const I = window.__idris, p = I.tools.libPart(0); p.name = 'Block with a bad fillet';
  const e = p.features.find((x) => x.type === 'edge'); e.p.r = 60; I.asm.insert(p); });
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.comps.length >= 4 && a.info && a.info.some((x) => x.cid === a.comps.find((c) => /bad fillet/.test(c.name)).cid); }, null, { timeout: 180000 }); await idle();
s = await st();
const badC = s.comps.find((c) => /bad fillet/.test(c.name)), badI = s.info.find((x) => x.cid === badC.cid);
check('the component with the failed fillet is still built and shown', () => ok(badI.ok && badI.vol > 0 && badI.failed && badI.failed.length === 1, JSON.stringify(badI)));
const warn = await page.evaluate((cid) => { window.__idris.asm.select(cid); const w = document.querySelector('[data-assy-failed]'); return w ? w.innerText : ''; }, badC.cid);
check('the failed step is named with its error', () => ok(/did not build|tidak terbangun/.test(warn) && warn.length > 40, warn));
const mass = await page.evaluate(() => (document.querySelector('#assyTotalMass') || {}).dataset ? document.querySelector('#assyTotalMass').dataset.totalMass : '');
check('the total mass is still measured', () => ok(mass && +mass > 0, String(mass)));

check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nassembly-manual-23des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
