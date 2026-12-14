/* P7 (14 Dec 2026, Tim solver): the material and the mass come from the solver, and a mass nobody measured is not 0.0 g.
 *
 * Muse's chat test: "bikin braket L dari pelat baja 3 mm, dua lubang M8, tinggi 60 lebar 40" -> material "unknown" and
 * "Massa 0.0 g". The kernel's volume was multiplied by a null density, and 0 g was printed as if it were a measurement.
 *
 *   1. a part whose variant carries material_resolved (S235JR, 7850 kg/m³, EN 10025-2): Properties shows the grade,
 *      the density with its source, and a mass = kernel volume x that density (± 0.5 %);
 *   2. a part whose material the table cannot name: the mass says "belum dicek" and names the material, and no 0.0 g
 *      appears anywhere in Properties;
 *   3. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-material-from-solver.spec.mjs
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

/* a 40 x 30 x 20 mm box = 24000 mm3 = 24 cm3 */
const build = (resolved) => page.evaluate(async (res) => {
  const I = window.__idris;
  I.state.part = { name: 'p7 box', material: 'aluminium', materialResolved: res || undefined, features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] };
  await I.tools.rebuildPart(true);
  for (let i = 0; i < 600; i++) {
    const info = typeof I.partInfo === 'function' ? (I.partInfo() || {}) : (I.partInfo || {});
    if (info.vol > 0) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const scope = document.querySelector('[data-props="p7"]') || document.querySelector('#cadProps');
  const rows = scope ? [...scope.querySelectorAll('.lprow')] : [];
  const lab = (r) => (((r.querySelector('b') || {}).textContent) || '').trim();
  const mat = rows.find((r) => /^(Material|Bahan)$/i.test(lab(r)));
  const mass = rows.find((r) => /^(Mass|Massa)$/i.test(lab(r)));
  const read = (r) => r ? { value: ((r.querySelector('span') || {}).textContent || '').trim(),
    src: ((r.querySelector('em') || {}).textContent || '').trim(), mass: r.getAttribute('data-mass') } : null;
  return { mat: read(mat), mass: read(mass), vol: (I.partInfo() || {}).vol || null,
    text: (scope || {}).innerText || '' };
}, resolved);

console.log('\nA variant the solver resolved (S235JR, 7850 kg/m3)');
const good = await build({ text: 'pelat baja 3 mm', known: true, grade: 'S235JR / S235JRG1 (EN 10025-2)',
  standard: 'EN 10025-2', source: 'EN 10025-2 S235JR', density_kg_m3: 7850, density_source: 'EN 10025-2 S235JR (EN 10025-2 minimum for t <= 16 mm)', provenance: 'given' });
await check('the material row names the grade the solver resolved', () => {
  ok(good.mat, 'no material row');
  ok(/S235/.test(good.mat.value), 'the material row reads: ' + good.mat.value);
});
await check('the density and its source are on screen', () => {
  ok(/7850|7[.,]850|7[.,]85/.test(good.mat.src), 'no density in the row: ' + good.mat.src);
  ok(/EN 10025-2/.test(good.mat.src), 'no source in the row: ' + good.mat.src);
});
await check('the mass is the kernel volume x that density (188.4 g)', () => {
  ok(good.mass, 'no mass row');
  ok(good.mass.mass === 'ok', 'the mass row is ' + good.mass.mass + ': ' + good.mass.value);
  const g = +(String(good.mass.value).replace(',', '.').match(/[0-9.]+/) || [NaN])[0];
  ok(Math.abs(g - 188.4) <= 188.4 * 0.005, 'the mass reads ' + good.mass.value + ' (expected 188.4 g)');
});

console.log('\nA material the table cannot name');
const bad = await build({ text: 'baja (steel plate)', known: false, grade: null, density_kg_m3: null, provenance: 'given' });
await check('the mass is not checked, not 0.0 g', () => {
  ok(bad.mass, 'no mass row');
  ok(bad.mass.mass === 'not_checked', 'the mass row claims ' + bad.mass.mass + ': ' + bad.mass.value);
  ok(!/^0([.,]0+)?\s*g$/i.test(bad.mass.value), 'the mass prints as a measurement: ' + bad.mass.value);
});
await check('it names the material that is missing from the table', () => {
  const shown = JSON.stringify(bad.mass);
  ok(/baja \(steel plate\)/.test(shown), 'the material text is not in the row: ' + shown);
  ok(/tidak ada di tabel material|not in the material table|belum dicek|not checked/i.test(shown), 'no reason: ' + shown);
});
await check('no 0.0 g anywhere in Properties', () => ok(!/0([.,]0+)\s*g\b/i.test(bad.text), 'Properties prints a zero mass: ' + bad.text.match(/.{0,40}0[.,]0+\s*g.{0,20}/i)));
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
