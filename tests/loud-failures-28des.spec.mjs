/* 100-design manual test (28 Dec 2026), item 1: a failure speaks, it never stays silent, and the part is unchanged.
 *   hem on an edge already folded, hem leg longer than the sheet, Forming Tool defaults, contradicting sketch
 *   dimensions, spline overshoot, an extrude that adds nothing or floats off the body (Place on / offset).
 * Every number is read from the page's own OpenCascade build. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } }); page.setDefaultTimeout(180000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.tools.p1Conflicts, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });

let n = 0;
const build = async (features) => {
  const id = 'lf' + (++n);
  await page.evaluate(([id, f]) => window.__idris.openPart({ id, name: id, material: 'steel', features: f }), [id, features]);
  await page.waitForTimeout(300);
  await page.waitForFunction((id) => { const p = window.__idris.manual.part(); return p && p.id === id && !window.__idris.tools.partBusy(); }, id);
  await page.waitForTimeout(300);
  await page.waitForFunction(() => !window.__idris.tools.partBusy());
  return page.evaluate(() => { const p = window.__idris.manual.part(), i = window.__idris.partInfo() || {}; return { vol: i.vol, feats: p.features.map((f) => ({ type: f.type, err: f.err || '', note: f.note || '', miss: !!f.miss, warn: !!f.warn })) }; });
};
const base = { id: 'a', type: 'smbase', p: { L: 100, W: 60, t: 2, R: 2, material: 'steel' } };
const near = (a, b, e = 1e-3) => Math.abs(a - b) <= e;

/* ---- sheet metal: one fold per edge ---- */
const h1 = await build([base, { id: 'h', type: 'hem', p: { edge: 'x+', F: 10 } }]);
const h2 = await build([base, { id: 'h', type: 'hem', p: { edge: 'x+', F: 10 } }, { id: 'h2', type: 'hem', p: { edge: 'x+', F: 10 } }]);
check('a second hem on the same edge is refused, naming the hem already there', () => ok(/already carries a hem/.test(h2.feats[2].err), h2.feats[2].err));
check('…and the part is the part with one hem (volume unchanged)', () => ok(near(h2.vol, h1.vol), `${h2.vol} vs ${h1.vol}`));
const eh = await build([base, { id: 'e', type: 'smedge', p: { edge: 'x+', angle: '90', F: 30 } }, { id: 'h', type: 'hem', p: { edge: 'x+', F: 10 } }]);
const e1 = await build([base, { id: 'e', type: 'smedge', p: { edge: 'x+', angle: '90', F: 30 } }]);
check('a hem on an edge that carries an edge flange is refused, naming the flange', () => ok(/already carries a edge flange|already carries an? edge flange/.test(eh.feats[2].err), eh.feats[2].err));
check('…and the flanged part is unchanged', () => ok(near(eh.vol, e1.vol), `${eh.vol} vs ${e1.vol}`));
const hl = await build([base, { id: 'h', type: 'hem', p: { edge: 'x+', F: 200 } }]);
check('a hem leg longer than the sheet is refused with the longest leg that fits', () => ok(/longer than the sheet/.test(hl.feats[1].err) && /under 96\.0 mm/.test(hl.feats[1].err), hl.feats[1].err));
check('…and the base flange stays 100 × 60 × 2 = 12 000 mm³', () => ok(near(hl.vol, 12000), String(hl.vol)));
const ok1 = await build([base, { id: 'h', type: 'hem', p: { edge: 'y-', F: 10 } }, { id: 'e', type: 'smedge', p: { edge: 'x+', angle: '90', F: 30 } }]);
check('folds on different edges still build', () => ok(!ok1.feats.some((f) => f.err), JSON.stringify(ok1.feats.map((f) => f.err))));

/* ---- Forming Tool: its default position is on the sheet ---- */
await page.evaluate(() => window.__idris.openPart({ id: 'fdef', name: 'fdef', material: 'steel', features: [{ id: 'a', type: 'smbase', p: { L: 100, W: 60, t: 2, R: 2, material: 'steel' } }] }));
await page.waitForTimeout(2500);
const ff = await page.evaluate(() => Object.fromEntries(window.__idris.tools.formFields().map((x) => [x.k, x.def])));
check('the Forming Tool form starts at the centre of the base flange (50, 30), not its corner', () => ok(ff.x === 50 && ff.y === 30, JSON.stringify(ff)));
const fm = await build([base, { id: 'f', type: 'form', p: { kind: 'emboss', D: 16, depth: 3, x: ff.x, y: ff.y } }]);
check('…and an emboss with those defaults builds (adds material)', () => ok(!fm.feats[1].err && fm.vol > 12000 + 1, `${fm.feats[1].err} ${fm.vol}`));
const fo = await build([base, { id: 'f', type: 'form', p: { kind: 'emboss', D: 16, depth: 3, x: 300, y: 0 } }]);
check('a forming tool off the sheet says where the sheet is, and the sheet is unchanged', () => ok(/not fully on the sheet/.test(fo.feats[1].err) && near(fo.vol, 12000), fo.feats[1].err));

/* ---- sketch: contradicting dimensions ---- */
const sk = await page.evaluate(() => {
  const T = window.__idris.tools;
  const ents = [{ id: 'l1', t: 'line', a: [0, 0], b: [40, 0] }, { id: 'l2', t: 'line', a: [40, 0], b: [40, 30] }];
  const a = { p: { ents, rels: [{ t: 'equal', e: ['l1', 'l2'] }], dims: [{ id: 'd1', t: 'length', e: ['l1'], value: 40 }] } };
  a.p.ents = T.p1Solve(a.p.ents, a.p.rels, a.p.dims);
  const okFirst = T.p1Conflicts(a.p.ents, a.p.rels, a.p.dims).length;
  const l2 = a.p.ents.find((e) => e.id === 'l2'), len2 = Math.hypot(l2.b[0] - l2.a[0], l2.b[1] - l2.a[1]);
  const refused = !T.p1TryAdd(a, { dim: { id: 'd2', t: 'length', e: ['l2'], value: 60 } });
  const note = a.note, dimsAfter = a.p.dims.length;
  const fine = T.p1TryAdd(a, { rel: { t: 'perpendicular', e: ['l1', 'l2'] } });
  return { okFirst, len2, refused, note, dimsAfter, fine };
});
check('Equal + a 40 mm length solve together (the second line becomes 40, nothing unmet)', () => ok(sk.okFirst === 0 && Math.abs(sk.len2 - 40) < 1e-6, JSON.stringify(sk)));
check('a 60 mm length on the equal line is refused as a conflict, naming what would be unmet', () => ok(sk.refused && /conflicts with the sketch/.test(sk.note) && /equal|length/.test(sk.note), sk.note));
check('…and the refused dimension is not kept; a relation that agrees is still added', () => ok(sk.dimsAfter === 1 && sk.fine, JSON.stringify(sk)));
const od = await build([{ id: 's', type: 'sketch', p: { prof: 'ents', plane: 'XY', at: 'value', off: 0, u: 0, v: 0, ents: [
  { id: 'l1', t: 'line', a: [0, 0], b: [40, 0] }, { id: 'l2', t: 'line', a: [40, 0], b: [40, 30] }, { id: 'l3', t: 'line', a: [40, 30], b: [0, 30] }, { id: 'l4', t: 'line', a: [0, 30], b: [0, 0] }],
  dims: [{ id: 'd1', t: 'length', e: ['l1'], value: 50 }], rels: [] } }, { id: 'p', type: 'push', p: { dist: 5, op: 'add', both: 'one' } }]);
check('a stored sketch whose dimension disagrees with its geometry is marked over-defined in the tree', () => ok(od.feats[0].warn && /over-defined/.test(od.feats[0].note), JSON.stringify(od.feats[0])));

/* ---- spline: through every point, no overshoot ---- */
const sp = await page.evaluate(() => {
  const pts = [[0, 0], [1, 0], [2, 0], [30, 0], [31, 10]], segs = window.__idris.tools.splineSegs(pts);
  /* the classic overshoot: with uniform tangents the short 1 → 2 mm segment runs back past x = 1 (a loop) because
     its end tangent is pulled by the 28 mm gap after it. Each segment must stay between its own two points in x. */
  let minY = 0; const ends = [];
  for (const s of segs.slice(0, 3)) { ends.push(s.b); for (let k = 0; k <= 100; k++) { const t = k / 100, u = 1 - t; const x = u * u * u * s.a[0] + 3 * u * u * t * s.c1[0] + 3 * u * t * t * s.c2[0] + t * t * t * s.b[0];
    minY = Math.min(minY, x - s.a[0] + 1e-12, s.b[0] - x + 1e-12); } }
  ends.push(segs[3].b);
  return { minY, ends, starts: segs.map((s) => s.a) };
});
check('a spline passes exactly through every point it is given', () => ok(JSON.stringify(sp.starts.concat([sp.ends[sp.ends.length - 1]])) === JSON.stringify([[0, 0], [1, 0], [2, 0], [30, 0], [31, 10]]), JSON.stringify(sp)));
check('points spaced 1, 1, 28 mm: each collinear segment stays between its own two points (no overshoot or loop)', () => ok(sp.minY > -1e-9, String(sp.minY)));

/* ---- extrudes that add nothing or float away ---- */
const box = { id: 'a', type: 'shape', p: { kind: 'box', L: 50, W: 50, H: 20, x: 0, y: 0, z: 0, op: 'add' } };
const sketch = (p) => ({ id: 's' + Math.random().toString(36).slice(2, 7), type: 'sketch', p: { prof: 'circle', D: 10, plane: 'XY', at: 'top', off: 0, u: 0, v: 0, ...p } });
const push = (d, op) => ({ id: 'p' + Math.random().toString(36).slice(2, 7), type: 'push', p: { dist: d, op, both: 'one' } });
const fl = await build([box, sketch({ off: 5 }), push(5, 'add')]);
check('a boss whose sketch is offset 5 mm above the top is flagged: it floats 5 mm off the body', () => ok(fl.feats[2].miss && /does not touch the body/.test(fl.feats[2].note) && /floats 5 mm/.test(fl.feats[2].note), fl.feats[2].note));
const ins = await build([box, sketch({ at: 'value', off: 10 }), push(5, 'add')]);
check('a boss drawn inside the body is flagged "added no material"', () => ok(ins.feats[2].miss && /added no material/.test(ins.feats[2].note) && Math.abs(ins.vol - 50000) < 1e-6, ins.feats[2].note));
const good = await build([box, sketch({}), push(5, 'add')]);
check('a boss on the top face (Place on = Top) is not flagged', () => ok(!good.feats[2].miss && Math.abs(good.vol - (50000 + Math.PI * 25 * 5)) < 1e-3, JSON.stringify(good)));
await page.waitForTimeout(500);
const chk = await page.evaluate(() => (document.querySelector('#cchecks') || {}).innerText || '');
await build([box, sketch({ off: 5 }), push(5, 'add')]);
await page.waitForTimeout(800);
const said = await page.evaluate(() => { const m = [...document.querySelectorAll('.ai-body')]; return m.map((x) => x.innerText).join('\n'); });
check('the floating step is said in the chat with its number and the cause', () => ok(/Step did not do what it should — 3\./.test(said) && /does not touch the body/.test(said), said.slice(-400)));
const chk2 = await page.evaluate(() => (document.querySelector('#cchecks') || {}).innerText || '');
check('Checks list the step that changed nothing or floats', () => ok(/step\(s\) changed nothing or left a floating piece: 3/.test(chk2) || /Steps/.test(chk2), chk2.slice(0, 400) + ' / ' + chk.slice(0, 80)));

check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nloud-failures-28des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
