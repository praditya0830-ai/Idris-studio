/* P9 (14 Dec 2026, Tim solver): a grade chosen for a word without a grade is shown as an approximation.
 *
 * Sesi 1 wrote "bronze" (brief 9) and "pelat baja" (brief 1) without a grade. The solver now uses the nearest grade in
 * its table (CuSn8 / CW453K for bronze, S235JR for steel plate) and labels it `assumed` with the reason. Properties
 * has to show that: a grade the table chose for the engineer must never look like the engineer's own word.
 *
 *   1. a variant whose material is labelled `assumed` -> Properties shows the note, with the solver's reason and the
 *      grade it used;
 *   2. a variant whose material the brief named (`given`) -> no note;
 *   3. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-material-approximation.spec.mjs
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
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });

const build = (resolved) => page.evaluate(async (res) => {
  const I = window.__idris;
  I.state.part = { name: 'p9 bracket', material: 'steel', materialResolved: res || undefined, features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 3, x: 0, y: 0, z: 0, op: 'add' } }] };
  await I.tools.rebuildPart(true);
  for (let i = 0; i < 600; i++) {
    const info = typeof I.partInfo === 'function' ? (I.partInfo() || {}) : (I.partInfo || {});
    if (info.vol > 0) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const note = document.getElementById('matApprox');
  const scope = document.querySelector('[data-props="p9"]') || document.querySelector('.lpprops') || document.querySelector('#cadProps');
  return { note: note ? (note.innerText || '').replace(/\s+/g, ' ').trim() : null,
    props: (scope || {}).innerText || '' };
}, resolved);

console.log('\nA brief that says "bronze" and no grade');
const approx = await build({ text: 'bronze', known: true, grade: 'CuSn8 (CW453K)', standard: 'EN 1652',
  density_kg_m3: 8800, density_source: 'EN 12163 / EN 12167 (CW453K) 8.8 g/cm3', provenance: 'assumed',
  assumed_why: "the brief says 'bronze' without a grade; CuSn8 (CW453K) of EN 1652 is used as the nearest grade" });
await check('Properties says the grade is an approximation', () => {
  ok(approx.note, 'there is no note in Properties');
  ok(/approximate|pendekatan/i.test(approx.note), 'the note does not say it is an approximation: ' + approx.note);
});
await check('the note names the grade that was used and the word from the brief', () => {
  ok(/CuSn8/.test(approx.note), 'the grade is not named: ' + approx.note);
  ok(/bronze/i.test(approx.note), 'the brief\u2019s own word is not named: ' + approx.note);
});

console.log('\nA material the brief named itself');
const given = await build({ text: 'C45', known: true, grade: 'C45 (1.0503)', standard: 'EN 10083-2',
  density_kg_m3: 7850, density_source: 'ASM Handbook Vol. 1 (carbon steel 7.85 g/cm3)', provenance: 'given' });
await check('no approximation note when the brief named the grade', () => ok(!given.note, 'a note was added anyway: ' + given.note));
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
