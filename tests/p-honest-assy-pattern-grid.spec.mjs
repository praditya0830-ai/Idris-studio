/* E8 (16 Dec 2026, Tim solver): a two-way pattern pitch makes a grid, and editing the source updates its copies.
 *
 * Brief 88 showed four feet placed on a diagonal instead of the four corners of a rectangle. `asmPatternPlaces`
 * now makes an nx × ny grid when both dx and dy are non-zero (4 copies -> 2 × 2), keeps the old linear line when
 * only one pitch is used, and every pattern copy carries `patternOf` so `assyRebuild` refreshes it from the source
 * part when the source geometry changes.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-assy-pattern-grid.spec.mjs
 */
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const CHROME = process.env.CHROME || null;
let pass = 0; const fails = [];
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch(CHROME
  ? { executablePath: CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }
  : { args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.asm, null, { timeout: 120000 });
await page.evaluate(() => {
  try { localStorage.clear(); } catch (e) { /* storage */ }
  document.body.classList.remove('at-home');
  const hm = document.querySelector('#home'); if (hm) hm.remove();
});
await page.evaluate(async () => {
  const I = window.__idris;
  I.tools.startPart();
  I.state.part.features.push({ id: 'b1', type: 'shape', p: { kind: 'box', L: 20, W: 20, H: 10, x: 0, y: 0, z: 0, op: 'add' } });
  await I.tools.rebuildPart(true);
});
await page.waitForFunction(() => { const i = window.__idris.partInfo(); return i && i.vol > 100; }, null, { timeout: 120000 });

await page.evaluate(() => window.__idris.asm.start());
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a && a.info && a.info.length === 1 && a.info[0].ok; }, null, { timeout: 120000 });
const setField = async (k, v) => page.evaluate(({ k, v }) => {
  const el = document.querySelector(`#asmTool [data-k="${k}"]`);
  if (!el) throw new Error('no field ' + k);
  el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true }));
}, { k, v });

await page.evaluate(() => { const I = window.__idris, a = I.asm.state(); I.asm.select(a.comps[0].cid); I.asm.tool('pattern'); });
await page.waitForSelector('#asmTool', { state: 'attached', timeout: 20000 });
await setField('count', 4); await setField('dx', 100); await setField('dy', 80);
await page.evaluate(() => document.querySelector('#asmTool .pact .chip.primary').click());
await page.waitForFunction(() => { const a = window.__idris.asm.state(); return a.comps.length === 4 && a.info && a.info.length === 4 && a.info.every((x) => x.ok); }, null, { timeout: 120000 });
await page.waitForTimeout(300);

const got = await page.evaluate(() => {
  const I = window.__idris, a = I.asm.state();
  return { comps: a.comps.map((c) => ({ cid: c.cid, name: c.name, t: c.t, patternOf: c.patternOf || null })),
    bounds: a.info.map((x) => x.bounds), pattern: a.pattern || null,
    chat: (document.querySelector('#chat') || {}).innerText || '' };
});

console.log('\nGrid pattern');
await check('4 copies at pitch 100 x 80 are placed at the four corners, not on a diagonal', () => {
  const pts = got.comps.map((c) => `${c.t[0]},${c.t[1]}`).sort();
  const want = ['0,0', '0,80', '100,0', '100,80'];
  ok(JSON.stringify(pts) === JSON.stringify(want), JSON.stringify(pts));
  ok(!got.comps.some((c) => Math.abs(c.t[0]) > 100 || Math.abs(c.t[1]) > 80), JSON.stringify(got.comps.map((c) => c.t)));
});
await check('the pattern answer says grid 2 × 2 with the envelope 120 × 100 × 10 mm', () => {
  ok(/Grid pattern: 4 copies \(pitch X 100\.00 mm, pitch Y 80\.00 mm, 2 × 2\)/.test(got.chat), got.chat.slice(-500));
  ok(/envelope 120\.00 × 100\.00 × 10\.00 mm/.test(got.chat), got.chat.slice(-500));
  ok(got.pattern && got.pattern.grid === true && got.pattern.nx === 2 && got.pattern.ny === 2, JSON.stringify(got.pattern));
});
await check('every pattern copy references its source component', () => {
  ok(got.comps.slice(1).every((c) => c.patternOf === got.comps[0].cid), JSON.stringify(got.comps));
});

console.log('\nEditing the source updates the copies');
await page.evaluate(async () => {
  const I = window.__idris, a = I.asm.state();
  a.comps[0].part.features[0].p.L = 40;
  a.comps[0].part.features[0].p.W = 30;
  await I.asm.rebuild(false);
});
await page.waitForFunction(() => {
  const a = window.__idris.asm.state();
  return a.info && a.info.length === 4 && a.info.every((x) => x.ok) && Math.abs((a.info[0].bounds[1][0] - a.info[0].bounds[0][0]) - 40) < 0.01;
}, null, { timeout: 120000 });
await page.waitForTimeout(200);
const sizes = await page.evaluate(() => {
  const a = window.__idris.asm.state();
  return a.info.map((x) => ({ size: [0, 1, 2].map((k) => +(x.bounds[1][k] - x.bounds[0][k]).toFixed(2)), vol: +x.vol.toFixed(0) }));
});
await check('the edits to the source part propagate to all three pattern copies', () => {
  ok(sizes.every((s) => s.size[0] === 40 && s.size[1] === 30), JSON.stringify(sizes));
  ok(sizes.every((s) => s.vol === 12000), JSON.stringify(sizes));
});
await check('no page error at any point', () => ok(!errors.length, errors.join(' | ')));

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
