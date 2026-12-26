/* V8 assembled tight (manual test, 26 Dec 2026): Muse had to merge 29 parts into 3 components because adding the 5th–8th
 * heavy component hung for > 10 min; the bores were vertical, not at 45°; a drag once moved Part1; a cut failed silently.
 *   1. a V8 of 29 separate components goes in one by one, each add in seconds, progress shown, Interference none;
 *   2. its bores are cut at 45°, aimed at the crank axis (a tilted Cylinder cut);
 *   3. a piston taken out and mated back by clicking faces lands in its bore; Undo placement puts back exactly;
 *   4. a cut that removes nothing fails out loud, naming the step and where the tool and the body are.
 * Every number is read from the page's own OpenCascade build. */
import { v8Parts, v8Place, XS, BANK } from './v8-29-parts.mjs';
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } }); page.setDefaultTimeout(900000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.asm.undo, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const lastMsg = () => page.evaluate(() => { const m = [...document.querySelectorAll('.ai-body')]; return m.length ? m[m.length - 1].innerText : ''; });
const idle = (n) => page.waitForFunction((n) => { const a = window.__idris.asm.state(); return a && a.info && (n == null || a.info.length === n) && !document.querySelector('#assyLive') && (a.info.length < 2 || a.clashDone === true); }, n, { timeout: 900000 });

/* ---------- 1. 29 components, one by one ---------- */
await page.evaluate(() => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = []; });
const parts = v8Parts(), times = [];
const T0 = Date.now();
for (const [k, p] of parts.entries()) {
  const t0 = Date.now(), pl = v8Place(p.name);
  await page.evaluate(([p, pl]) => { const I = window.__idris; I.asm.insert(p); const a = I.asm.state(), c = a.comps[a.comps.length - 1]; Object.assign(c, { t: pl.t, rx: pl.rx || 0, ry: pl.ry || 0, rz: 0, placed: true }); }, [p, pl]);
  await idle(k + 1);
  times.push((Date.now() - t0) / 1000);
}
const total = (Date.now() - T0) / 1000;
const st = await page.evaluate(() => { const a = window.__idris.asm.state(); return { n: a.comps.length, built: a.info.filter((x) => x.ok).length, clash: a.clash || [], names: new Set(a.comps.map((c) => c.name)).size }; });
console.log('  add times (s):', times.map((x) => x.toFixed(1)).join(' '), '· total', total.toFixed(0), 's');
check('29 separate components, all built', () => ok(st.n === 29 && st.built === 29 && st.names === 29, JSON.stringify({ n: st.n, built: st.built })));
check('no add gets slower and slower: the last add takes no more than 3× the median and under 60 s', () => { const s = [...times].sort((a, b) => a - b), med = s[Math.floor(s.length / 2)]; ok(times[28] <= Math.max(3 * med, 5) && Math.max(...times) < 60, JSON.stringify({ med, last: times[28], max: Math.max(...times) })); });
check('the tight V8 has no interference (OpenCascade common volume)', () => ok(st.clash.length === 0, JSON.stringify(st.clash)));
const checksTxt = await page.evaluate(() => (document.querySelector('#cchecks') || {}).innerText || '');
check('Checks show Components 29 and Interference none', () => ok(/Components\s*29/.test(checksTxt) && /Interference\s*none/.test(checksTxt), checksTxt.slice(0, 200)));
await page.screenshot({ path: '/tmp/v8-29.png' });

/* ---------- 2. the bores are at 45°, aimed at the crank axis ---------- */
const ids = await page.evaluate(() => window.__idris.asm.state().comps.map((c) => [c.name, c.cid]));
const cid = Object.fromEntries(ids);
const bore = await page.evaluate(([b, pt]) => window.__idris.asm.faceAt(b, pt), [cid.Block, [XS.L[0] + 40.1, Math.SQRT1_2 * 100, Math.SQRT1_2 * 100]]);
const toCrank = bore && bore.o ? (() => { const d = bore.d, o = bore.o, cr = [d[1] * 0 - d[2] * 0, d[2] * 1 - d[0] * 0, d[0] * 0 - d[1] * 1], l = Math.hypot(...cr); return Math.abs(o[0] * cr[0] + o[1] * cr[1] + o[2] * cr[2]) / l; })() : null;
check('a bore of bank L is a round face Ø 80.2 mm whose axis leans 45° (direction 0, 0.707, 0.707)', () => ok(bore && bore.type === 'CYLINDRE' && Math.abs(bore.r - 40.1) < 1e-6 && Math.abs(Math.abs(bore.d[1]) - Math.SQRT1_2) < 1e-6 && Math.abs(Math.abs(bore.d[2]) - Math.SQRT1_2) < 1e-6, JSON.stringify(bore)));
check('that bore axis passes through the crank axis (distance 0)', () => ok(toCrank != null && toCrank < 1e-6, String(toCrank)));
const tiltNote = await page.evaluate(() => { const a = window.__idris.asm.state(), c = a.comps.find((x) => x.name === 'Block'); return c.part.features.find((f) => f.p.op === 'cut' && f.p.kind === 'cyl').p; });
check('the bore is a Cylinder cut tilted −45° about X through the crank axis', () => ok(tiltNote.tx === BANK.L && tiltNote.z === 0 && tiltNote.y === 0, JSON.stringify(tiltNote)));

/* ---------- 3. take a piston out, mate it back by clicking faces, undo ---------- */
const inBore = await page.evaluate((c) => window.__idris.asm.state().comps.find((x) => x.cid === c).t.slice(), cid['Piston L2']);
const out = [XS.L[1], Math.SQRT1_2 * 400, Math.SQRT1_2 * 400];
await page.evaluate(([c, t]) => window.__idris.asm.move(c, { x: t[0], y: t[1], z: t[2], rx: -45, ry: 0, rz: 0 }), [cid['Piston L2'], out]); await idle(29);
/* the same path as two clicks: a point on the piston side, then a point on its bore */
const sideOf = (x, s) => [x + 40, Math.SQRT1_2 * s, Math.SQRT1_2 * s];
await page.evaluate(([p, b, pp, bp]) => window.__idris.asm.clickMate({ cid: p, pt: pp }, { cid: b, pt: bp }), [cid['Piston L2'], cid.Block, sideOf(XS.L[1], 430), [XS.L[1] + 40.1, Math.SQRT1_2 * 150, Math.SQRT1_2 * 150]]); await idle(29);
const afterConc = await page.evaluate((c) => window.__idris.asm.state().comps.find((x) => x.cid === c).t.slice(), cid['Piston L2']);
const mm = await lastMsg();
/* concentric slides it to the middle of the bore, onto its rod; Touch seats its crown-down face on the rod end */
await page.evaluate(([p, r]) => window.__idris.asm.autoMate(p, r, 'touch'), [cid['Piston L2'], cid['Rod L2']]); await idle(29);
const back = await page.evaluate((c) => { const a = window.__idris.asm.state(), i = a.info.find((x) => x.cid === c); return { b: i.bounds, clash: a.clash, t: a.comps.find((x) => x.cid === c).t }; }, cid['Piston L2']);
const axisDist = (() => { const cx = (back.b[0][0] + back.b[1][0]) / 2; return Math.abs(cx - XS.L[1]); })();
check('mate by click: the piston is back on its 45° bore axis (concentric, clearance 0.2 mm on diameter)', () => ok(axisDist < 1e-3 && /concentric/.test(mm) && /clearance 0\.2/.test(mm), JSON.stringify({ axisDist, mm })));
check('…and Touch seats it on its rod: back exactly where it was, inside its bore, Interference none', () => ok(back.clash.length === 0 && back.t.every((x, k) => Math.abs(x - inBore[k]) < 1e-4), JSON.stringify({ back, inBore })));
await page.evaluate(() => window.__idris.asm.undo()); await idle(29);
let tNow = await page.evaluate((c) => window.__idris.asm.state().comps.find((x) => x.cid === c).t.slice(), cid['Piston L2']);
check('Undo placement puts the piston back exactly where it was before the Touch mate', () => ok(tNow.every((x, k) => Math.abs(x - afterConc[k]) < 1e-9), JSON.stringify(tNow)));
await page.evaluate(() => window.__idris.asm.undo()); await idle(29);
tNow = await page.evaluate((c) => window.__idris.asm.state().comps.find((x) => x.cid === c).t.slice(), cid['Piston L2']);
check('a second Undo puts it back where it was before the click mate', () => ok(tNow.every((x, k) => Math.abs(x - out[k]) < 1e-9), JSON.stringify(tNow)));
await page.evaluate(() => window.__idris.asm.undo()); await idle(29);
tNow = await page.evaluate((c) => window.__idris.asm.state().comps.find((x) => x.cid === c).t.slice(), cid['Piston L2']);
check('a third Undo puts it back where it was before it was taken out', () => ok(tNow.every((x, k) => Math.abs(x - inBore[k]) < 1e-9), JSON.stringify({ tNow, inBore })));
const ribbonUndo = await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-tabs button')].find((x) => x.textContent.trim() === 'Assembly'); if (b) b.click(); return new Promise((r) => setTimeout(() => r(!![...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === 'Undo placement')), 300)); });
check('the Assembly ribbon has Undo placement', () => ok(ribbonUndo, 'missing'));

/* ---------- 4. a cut that removes nothing speaks ---------- */
await page.evaluate(() => window.__idris.openPart({ id: 'miss', name: 'Missed cut', material: 'steel', features: [
  { id: 'a', type: 'shape', p: { kind: 'box', L: 50, W: 50, H: 20, x: 0, y: 0, z: 0, op: 'add' } },
  { id: 'b', type: 'shape', p: { kind: 'cyl', D: 10, H: 10, x: 0, y: 0, z: 60, op: 'cut' } }] }));
await page.waitForFunction(() => { const p = window.__idris.manual.part(); return p && p.features[1] && p.features[1].miss; }, null, { timeout: 120000 });
const miss = await page.evaluate(() => ({ err: window.__idris.manual.part().features[1].note, vol: window.__idris.partInfo() && window.__idris.partInfo().vol }));
check('a cut that misses the body is flagged "removed no material" with both positions', () => ok(/removed no material/.test(miss.err) && /Z 60…70/.test(miss.err) && /Z 0…20/.test(miss.err), miss.err));
check('the body before it stays built (50 × 50 × 20)', () => ok(Math.abs(miss.vol - 50000) < 1, String(miss.vol)));
await page.waitForTimeout(500);
const said = await lastMsg();
check('the failed step is said in the chat with its number, name and cause', () => ok(/Step removed nothing — 2\. /.test(said) && /removed no material/.test(said), said));

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nv8-29-components-26des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
