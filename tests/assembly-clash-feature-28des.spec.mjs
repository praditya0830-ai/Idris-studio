/* 100-design manual test (28 Dec 2026), item 2: interference per feature. A clash names the step of each part that
 * causes it, with its share of the OpenCascade common volume, so the engineer knows which hole or boss to change.
 *   Plate: 1 box 100×100×10 (z 0…10), 2 boss Ø20 × 20 (z 10…30), 3 hole Ø6 cut through.
 *   Cap:   1 box 40×40×10 placed at z 25…35 → overlaps the boss over 5 mm: π·10²·5 − π·3²·5 = 1429.4 mm³.
 *   Expected: Plate step 2 (+1570.8), step 3 (−141.4, not a cause); Cap step 1. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.asm && !!window.__idris.asm.clashFeatures, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const idle = (n) => page.waitForFunction((n) => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === n && !document.querySelector('#assyLive') && a.clashDone === true; }, n);

const plate = { id: 'cf-plate', name: 'Plate', material: 'steel', features: [
  { id: 'p1', type: 'shape', p: { kind: 'box', L: 100, W: 100, H: 10, x: 0, y: 0, z: 0, op: 'add' } },
  { id: 'p2', type: 'shape', p: { kind: 'cyl', D: 20, H: 20, x: 0, y: 0, z: 10, op: 'add' } },
  { id: 'p3', type: 'shape', p: { kind: 'cyl', D: 6, H: 40, x: 0, y: 0, z: -5, op: 'cut' } }] };
const cap = { id: 'cf-cap', name: 'Cap', material: 'steel', features: [{ id: 'c1', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] };
await page.evaluate(([pl, cp]) => { const I = window.__idris; I.asm.leave(); I.asm.start(); const a = I.asm.state(); a.comps.length = 0; a.info = [];
  I.asm.insert(pl); Object.assign(a.comps[a.comps.length - 1], { t: [0, 0, 0], placed: true });
  I.asm.insert(cp); Object.assign(a.comps[a.comps.length - 1], { t: [0, 0, 25], placed: true }); }, [plate, cap]);
await idle(2);
const st = await page.evaluate(() => window.__idris.asm.state().clash.map((x) => ({ a: x.a, b: x.b, v: x.v })));
const want = Math.PI * 100 * 5 - Math.PI * 9 * 5;
check('the clash is measured: Plate ↔ Cap 1429.4 mm³', () => ok(st.length === 1 && Math.abs(st[0].v - want) < 0.05, JSON.stringify(st)));
await page.waitForTimeout(400);
const btn = await page.evaluate(() => { const b = document.querySelector('#cchecks [data-idris-action="clash-features"]'); return b ? b.textContent : null; });
check('the Checks list the clash with a "Which feature?" button', () => ok(btn === 'Which feature?', String(btn)));
await page.click('#cchecks [data-idris-action="clash-features"]');
await page.waitForFunction(() => { const c = window.__idris.asm.state().clash; return c[0] && c[0].feat; });
const fr = await page.evaluate(() => window.__idris.asm.state().clash[0].feat);
const P = fr.a.name === 'Plate' ? fr.a : fr.b, C = fr.a.name === 'Cap' ? fr.a : fr.b;
check('Plate: the boss (step 2) causes the clash, +1570.8 mm³', () => ok(P.causes.length === 1 && P.causes[0].k === 2 && Math.abs(P.causes[0].dv - Math.PI * 500) < 0.05, JSON.stringify(P)));
check('Plate: the through hole (step 3) reduces it by 141.4 mm³ and is not called a cause', () => ok(P.steps.some((x) => x.k === 3 && Math.abs(x.dv + Math.PI * 45) < 0.05) && !P.causes.some((x) => x.k === 3), JSON.stringify(P.steps)));
check('Plate: the base plate (step 1) does not touch the cap and is not listed', () => ok(!P.steps.some((x) => x.k === 1), JSON.stringify(P.steps)));
check('Cap: its only step (the box) is the cause', () => ok(C.causes.length === 1 && C.causes[0].k === 1, JSON.stringify(C)));
check('the per-step shares add up to the measured clash', () => ok(Math.abs(P.steps.reduce((s, x) => s + x.dv, 0) - want) < 0.05, JSON.stringify(P.steps)));
await page.waitForTimeout(500);
const said = await page.evaluate(() => { const m = [...document.querySelectorAll('.ai-body')]; return m.length ? m[m.length - 1].innerText : ''; });
check('the chat says which feature, by step number and name', () => ok(/by feature: /.test(said) && /Plate: step 2/.test(said) && /Cap: step 1/.test(said), said));
const row = await page.evaluate(() => (document.querySelector('#cchecks .clash-row') || {}).innerText || '');
check('the clash row now shows the steps', () => ok(/Plate step 2/.test(row) && /Cap step 1/.test(row), row));

/* a bolt is one piece */
await page.evaluate(async () => { const I = window.__idris, a = I.asm.state(); await I.asm.insertBolt('M8', 30); });
await idle(3);
await page.evaluate(() => { const I = window.__idris, a = I.asm.state(), b = a.comps.find((c) => c.src === 'bolt'); Object.assign(b, { t: [30, 30, -5], rx: 0, ry: 0, rz: 0, placed: true }); I.asm.rebuild(); });
await page.waitForTimeout(500);
await idle(3);
const bc = await page.evaluate(() => window.__idris.asm.state().clash.filter((x) => !/Cap/.test(x.a + x.b)).map((x) => [x.a, x.b]));
if (bc.length) {
  const bf = await page.evaluate(([x, y]) => window.__idris.asm.clashFeatures(x, y), bc[0]);
  const Bs = /Plate/.test(bf.a.name) ? bf.b : bf.a;
  check('a standard bolt in a clash is reported as the whole standard part', () => ok(Bs.whole === true, JSON.stringify(Bs)));
} else check('a bolt through the solid plate clashes (sanity)', () => ok(false, 'no bolt clash'));

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nassembly-clash-feature-28des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
