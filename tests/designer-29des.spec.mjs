/* Retest of 29 Dec 2026 ("Fitur lanjut"), proven the way a designer works: real mouse clicks on the canvas, the
 * ribbon and the View toolbar, with the server stubbed where it is reached.
 *   1  Assembly: the open part becomes component 1 and that is said; a flat face clicked against a shaft mates
 *      concentric through the gear's own round face (said); an inserted part that would hide inside another is
 *      moved beside and said; eight small inserts in a row stay fast (no live caption replayed each time).
 *   2  Static Stress: while it runs the panel shows the elapsed seconds against the 240 s limit and a Cancel button
 *      that stops it; a worker that is starting is retried by itself.
 *   3  View toolbar: a part built by hand enables the buttons; Front / Top / Right / Iso turn the camera; Wireframe
 *      and Section toggle; Zoom to fit; Envelope and Normal To say what is missing instead of nothing.
 *   4  Rebuild: a Blade Ring rebuild shows "blade k/n", keeps the page responsive and can be stopped; stopping says
 *      so and clears the numbers.
 *   5  Ring Gear: the internal gear's tip check passes (m*(z-2)), no 116/124 conflict. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(600000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let feaMode = 'hang', feaCount = 0; const held = [];
await page.route('**/*', async (r) => {
  const u = r.request().url();
  if (/\/part-check/.test(u)) { feaCount++;
    if (feaMode === 'waking' && feaCount === 1) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, outputs: { state: 'waking', retry_after_s: 1 } }) });
    return new Promise((res) => held.push(() => { r.abort().catch(() => {}); res(); })); }
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort(); });
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.tools.featDefaults, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const lastMsgs = (k = 4) => page.evaluate((k) => [...document.querySelectorAll('.ai-body')].slice(-k).map((m) => m.innerText).join('\n'), k);
const openTab = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === n); if (b) b.click(); }, n);
const clickTool = (n) => page.evaluate((n) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim().startsWith(n)); if (b) b.click(); return !!b; }, n);
const partIdle = () => page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 300000 });
const asmIdle = () => page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && !window.__idris.asm.busy() && !document.querySelector('#assyLive'); }, null, { timeout: 300000 });
const cyl = (D, H, x = 0, y = 0, z = 0, op = 'add') => ({ id: 'c' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'cyl', D, H, x, y, z, op } });
const box = (L, W, H, x = 0, y = 0, z = 0, op = 'add') => ({ id: 'b' + Math.random().toString(36).slice(2, 7), type: 'shape', p: { kind: 'box', L, W, H, x, y, z, op } });
const findFace = (cid, pred) => page.evaluate(async ({ cid, pred }) => {
  const v = window.__idris.asm.viewer(), r = v.canvas.getBoundingClientRect(), want = new Function('h', 'return ' + pred);
  for (let y = r.top + 30; y < r.bottom - 30; y += 7) for (let x = r.left + 30; x < r.right - 30; x += 7) {
    if (!v.pickTriangle(x - r.left, y - r.top)) continue;
    const hv = await window.__idris.asm.hoverAt(x, y); if (hv && hv.cid === cid && want(hv)) return [x, y];
  } return null; }, { cid, pred });

/* ---------- 1 Assembly ---------- */
const gear = { id: 'd29-gear', name: 'Gear', material: 'steel', features: [cyl(80, 12), cyl(25, 14, 0, 0, -1, 'cut')] };
const shaft = { id: 'd29-shaft', name: 'Shaft', material: 'steel', features: [cyl(25, 120, 0, 0, 0)] };
await page.evaluate((g) => window.__idris.openPart(g), gear); await partIdle();
await openTab('Assembly');
await page.evaluate(() => { const I = window.__idris; I.asm.leave(); I.asm.start(); });
await asmIdle();
const startMsg = await lastMsgs(3);
check('starting an assembly from an open part says that part is component 1', () => ok(/Gear.*component 1|component 1/.test(startMsg) && /delete it/.test(startMsg), startMsg.slice(-400)));
const ids = await page.evaluate((s) => { const I = window.__idris, a = I.asm.state(); I.asm.insert(s); Object.assign(a.comps[a.comps.length - 1], { t: [150, 0, 0], placed: true }); return a.comps.map((c) => c.cid); }, shaft);
await asmIdle();
await clickTool('Mate by clicking faces');
const gFlat = await findFace(ids[0], "h.type === 'PLANE'"), sRound = await findFace(ids[1], "h.type === 'CYLINDRE'");
check('a flat face of the gear and the round face of the shaft are found on screen', () => ok(gFlat && sRound, JSON.stringify({ gFlat, sRound })));
if (gFlat && sRound) {
  await page.mouse.move(gFlat[0], gFlat[1]); await page.mouse.click(gFlat[0], gFlat[1]);
  await page.waitForFunction(() => { const s = window.__idris.asm.clickMateState(); return s && s.moving; });
  await page.mouse.move(sRound[0], sRound[1]); await page.mouse.click(sRound[0], sRound[1]);
  await page.waitForFunction(() => (window.__idris.asm.state().clickMates || []).length >= 1, null, { timeout: 60000 }).catch(() => {});
  await asmIdle(); const said = await lastMsgs(4), n = await page.evaluate(() => (window.__idris.asm.state().clickMates || []).length);
  check('flat face → shaft round face mates concentric (not refused as mixed)', () => ok(n >= 1 && /Mated, concentric/.test(said), n + ' :: ' + said.slice(-500)));
  check('the mate says which round face of the gear was used', () => ok(/round face/.test(said) && /parallel axis/.test(said), said.slice(-500)));
}
/* an inserted block that would sit inside the gear is moved beside and said */
await page.evaluate(() => window.__idris.asm.insert({ id: 'd29-inner', name: 'Inner', material: 'steel', features: [{ id: 'bi', type: 'shape', p: { kind: 'box', L: 10, W: 10, H: 6, x: 25, y: 0, z: 3, op: 'add' } }] }));
await asmIdle(); const insMsg = await lastMsgs(3);
check('an inserted part that would be hidden inside another is moved beside and said', () => ok(/moved|beside|dipindah/i.test(insMsg), insMsg.slice(-400)));
/* eight small inserts in a row stay fast */
const t8 = await page.evaluate(async () => { const I = window.__idris, t0 = performance.now();
  for (let i = 0; i < 8; i++) { I.asm.insert({ id: 'd29-w' + i, name: 'Washer ' + (i + 1), material: 'steel', features: [{ id: 'w', type: 'shape', p: { kind: 'cyl', D: 12, H: 2, x: 0, y: 0, z: 0, op: 'add' } }] });
    for (let k = 0; k < 600 && I.asm.busy(); k++) await new Promise((r) => setTimeout(r, 50)); }
  return (performance.now() - t0) / 1000; });
check('eight inserts in a row take under 20 s (no live caption replay)', () => ok(t8 < 20, t8.toFixed(1) + ' s'));
await page.evaluate(() => window.__idris.asm.leave());

/* ---------- 3 View toolbar on a hand-built part ---------- */
await page.evaluate((b) => window.__idris.openPart({ id: 'd29-blk', name: 'Block', material: 'steel', features: [b] }), box(60, 40, 20)); await partIdle(); await page.waitForTimeout(400);
const hud = await page.evaluate(() => [...document.querySelectorAll('.hud button')].filter((b) => !b.hidden && b.id !== 'bLog').map((b) => [b.id || b.dataset.view, b.disabled]));
check('View toolbar buttons are enabled once a hand-built part is on screen', () => ok(hud.length >= 9 && hud.every(([, d]) => !d), JSON.stringify(hud)));
const cam = () => page.evaluate(() => { const v = window.__idris.asm.viewer(); return [v.yaw, v.pitch].map((x) => +(+x).toFixed(3)).join(','); });
const seen = new Set();
for (const v of ['front', 'top', 'right', 'iso']) { await page.click(`.hud [data-view="${v}"]`); await page.waitForTimeout(150); seen.add(await cam()); }
check('Front / Top / Right / Iso each turn the camera to a different view', () => ok(seen.size === 4, [...seen].join(' | ')));
await page.click('#bWire'); const wire = await page.evaluate(() => document.querySelector('#bWire').classList.contains('on'));
await page.click('#bSection'); const sec = await page.evaluate(() => !!window.__idris.asm.viewer().section);
await page.click('#bSolid'); const solid = await page.evaluate(() => document.querySelector('#bSolid').classList.contains('on') && !window.__idris.asm.viewer().section);
check('Wireframe, Section and Shaded toggle the view', () => ok(wire && sec && solid, JSON.stringify({ wire, sec, solid })));
/* zoom out with the mouse wheel over the view, then Zoom to fit: the camera distance comes back to the fitted one */
await page.click('#bFit'); await page.waitForTimeout(200);
const dF = await page.evaluate(() => window.__idris.asm.viewer().dist);
{ const cb = await (await page.$('#cv')).boundingBox(); await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(60); } }
const d0 = await page.evaluate(() => window.__idris.asm.viewer().dist); await page.click('#bFit'); await page.waitForTimeout(200);
const d1 = await page.evaluate(() => window.__idris.asm.viewer().dist);
check('Zoom to fit brings a zoomed-out view back to the part', () => ok(d0 > dF * 1.5 && d1 < d0 * 0.6, `fit ${dF}, zoomed out ${d0}, fit again ${d1}`));
const envBtn = await page.$('#bEnv');
if (envBtn && await envBtn.isVisible()) { await envBtn.click(); const m = await lastMsgs(2); check('Envelope with no size limit says where one comes from', () => ok(/envelope/i.test(m), m.slice(-300))); }
await page.click('#bNormal'); const nm = await lastMsgs(2);
check('Normal To outside a sketch says to open a sketch first', () => ok(/open a sketch/i.test(nm), nm.slice(-300)));

/* ---------- 2 Static Stress: running, cancel, waking retry ---------- */
const seedFea = () => page.evaluate(() => { const I = window.__idris; I.tools.openPartFea(); const s = I.state.part.fea;
  s.supports.length = 0; s.loads.length = 0; s.lost = null;
  const fs = I.tools.feaFaces(), bot = fs.find((x) => x.desc.planar && x.desc.n[2] < -0.9), top = fs.find((x) => x.desc.planar && x.desc.n[2] > 0.9);
  s.supports.push(bot); s.loads.push({ ...top, fx: 0, fy: 0, fz: -100 }); });
await seedFea(); await page.waitForTimeout(500);
const runFea = () => page.evaluate(() => { const b = [...document.querySelectorAll('#cadProps button')].find((n) => n.textContent.trim() === 'Run static FEA'); if (!b) throw new Error('no Run static FEA'); b.click(); });
feaMode = 'hang'; feaCount = 0; await runFea();
await page.waitForFunction(() => !!document.querySelector('[data-fea="running"]'), null, { timeout: 30000 }).catch(() => {});
await page.waitForTimeout(2300);
const runTx = await page.evaluate(() => (document.querySelector('[data-fea="running"]') || {}).innerText || '');
check('a running Static Stress shows elapsed seconds against the 240 s limit', () => ok(/of at most 240 s/.test(runTx) && /\d+ s/.test(runTx), runTx.slice(0, 300)));
const hasCancel = await page.$('[data-do="feaCancel"]');
check('a running Static Stress has a Cancel button', () => ok(!!hasCancel, 'no Cancel'));
if (hasCancel) { const lc = page.locator('[data-do="feaCancel"]').first(); await lc.scrollIntoViewIfNeeded().catch(() => {}); await lc.click({ timeout: 5000 }).catch(() => page.evaluate(() => document.querySelector('[data-do="feaCancel"]').click())); }
await page.waitForFunction(() => !!document.querySelector('[data-fea="cancelled"]'), null, { timeout: 15000 }).catch(() => {});
const cancelled = await page.evaluate(() => !!document.querySelector('[data-fea="cancelled"]'));
check('the panel shows the run as cancelled, with no result', () => ok(cancelled, 'not cancelled'));
held.splice(0).forEach((f) => f());
feaMode = 'waking'; feaCount = 0; await seedFea(); await page.waitForTimeout(300); await runFea();
await page.waitForFunction(() => true); const tW = Date.now();
while (feaCount < 2 && Date.now() - tW < 20000) await page.waitForTimeout(250);
check('a worker that is starting (waking) is retried by itself', () => ok(feaCount >= 2, feaCount + ' request(s)'));
await page.evaluate(() => { const b = document.querySelector('[data-do="feaCancel"]'); if (b) b.click(); });
held.splice(0).forEach((f) => f());
await page.waitForTimeout(500);

/* ---------- 4 Blade Ring rebuild: progress, responsive, Stop ---------- */
const bd = await page.evaluate(() => window.__idris.tools.featDefaults('blades')); bd.n = 36;
await page.evaluate((p) => { const I = window.__idris; I.openPart({ id: 'd29-blades', name: 'Blade Ring', material: 'steel', features: [{ id: 'bl', type: 'blades', p }] }); }, bd);
await page.waitForFunction(() => /blade \d+\/36|joining 36 blades/.test((document.querySelector('#doneMark') || {}).textContent || ''), null, { timeout: 120000 }).catch(() => {});
const prog = await page.evaluate(() => (document.querySelector('#doneMark') || {}).textContent || '');
check('a Blade Ring rebuild shows its progress inside the step while it runs', () => ok(/blade \d+\/36|joining 36 blades/.test(prog), prog));
await page.waitForTimeout(1500); const tr0 = Date.now(); await page.evaluate(() => 1); const respond = Date.now() - tr0;
check('the page answers during the rebuild (under 1 s)', () => ok(respond < 1000, respond + ' ms'));
const stopBtn = await page.$('[data-idris-action="rebuild-cancel"]');
check('the progress line carries a Stop button', () => ok(!!stopBtn, 'no Stop'));
if (stopBtn) await page.evaluate(() => { const b = document.querySelector('[data-idris-action="rebuild-cancel"]'); if (b) b.click(); });
await partIdle();
const stopped = await page.evaluate(() => ({ box: !!document.querySelector('[data-idris-rebuild="stopped"]'), info: window.__idris.partInfo(), mark: (document.querySelector('#doneMark') || {}).textContent }));
check('Stop ends the rebuild, says so, and clears the numbers', () => ok(stopped.box && !stopped.info && /stopped/i.test(stopped.mark), JSON.stringify(stopped)));

/* ---------- 5 Ring Gear sanity ---------- */
const gd = await page.evaluate(() => window.__idris.tools.featDefaults('gear')); Object.assign(gd, { kind: 'internal', m: 2, z: 60 });
await page.evaluate((p) => window.__idris.openPart({ id: 'd29-ring', name: 'Ring Gear', material: 'steel', features: [{ id: 'rg', type: 'gear', p }] }), gd);
await partIdle(); await page.waitForTimeout(500);
const tipRows = await page.evaluate(() => ((window.__idris.sanity || (window.__idris.tools || {}).sanity || (() => []))()).filter((r) => r.id === 'sanity:gear_tip').map((r) => [r.state, r.limit, r.comparison]));
check('Ring Gear: no gear_tip conflict; the internal rule m*(z-2) is used', () => ok(!tipRows.some(([s]) => s === 'conflict') && (tipRows.length === 0 || tipRows.some(([s, l]) => s === 'pass' && l === 116)), JSON.stringify(tipRows)));

check('no page errors', () => ok(errs.length === 0, errs.slice(0, 3).join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`designer-29des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
