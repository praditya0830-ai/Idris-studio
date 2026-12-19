/* E6 (16 Dec 2026, Tim solver): a material outside the catalog shows no mass; a chosen substitute says so.
 *
 * Brief 77 ("unobtainium") showed 30.4 g with aluminium's default density; briefs 3, 9-12, 74, 76 silently mapped
 * EN AW-6082 T6, bronze, C45 and 4140 to another material's density. The catalog is PMAT only:
 *   1. unobtainium -> Mass is not_checked, no number, and names the material as not in the catalog;
 *   2. C45 (PR M: its own catalog row now) -> Mass uses C45's sourced density, named C45, not S235;
 *   3. C45 and the engineer picks S235 -> a plain material change to S235 (no substitute label needed,
 *      C45 was never unknown);
 *   4. C45 and the solver chooses S235 as an assumed substitute -> same label and mass;
 *   5. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-material-unknown.spec.mjs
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

const build = (part) => page.evaluate(async (p) => {
  const I = window.__idris;
  I.state.part = Object.assign({ name: 'e6 box', features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] }, p);
  await I.tools.rebuildPart(true);
  for (let i = 0; i < 600; i++) {
    const info = typeof I.partInfo === 'function' ? (I.partInfo() || {}) : (I.partInfo || {});
    if (info.vol > 0) break;
    await new Promise((r) => setTimeout(r, 100));
  };
  await new Promise((r) => setTimeout(r, 300));
}, part);

const read = () => page.evaluate(() => {
  const scope = document.querySelector('.lpprops') || document.querySelector('#cadProps');
  const rows = scope ? [...scope.querySelectorAll('.lprow')] : [];
  const lab = (r) => (((r.querySelector('b') || {}).textContent) || '').trim();
  const one = (re) => { const r = rows.find((q) => re.test(lab(q))); return r ? {
    value: ((r.querySelector('span') || {}).textContent || '').trim(),
    src: ((r.querySelector('em') || {}).textContent || '').trim(),
    mass: r.getAttribute('data-mass') } : null; };
  return { material: one(/^(Material|Bahan)$/i), mass: one(/^(Mass|Massa)$/i),
    text: scope ? (scope.innerText || '').replace(/\s+/g, ' ').trim() : '' };
});

const noMass = async (got, mat) => {
  ok(got.mass, 'no Mass row: ' + got.text.slice(0, 200));
  ok(got.mass.mass === 'not_checked', 'Mass claims ' + got.mass.mass + ': ' + got.mass.value + ' ' + got.mass.src);
  ok(!/^0([.,]0+)?\s*g$/i.test(got.mass.value), 'Mass prints a number: ' + got.mass.value);
  ok(new RegExp(`material ${mat} tidak ada di katalog; densitas bersumber tidak tersedia`, 'i').test(got.mass.src + ' ' + got.mass.value),
    'the reason does not name the missing material: ' + JSON.stringify(got.mass));
};

console.log('\nUnobtainium');
await build({ material: 'unobtainium' });
let got = await read();
await check('no mass number is shown', () => noMass(got, 'unobtainium'));
await check('the material row does not pretend it is a catalog material', () => {
  ok(/unobtainium/i.test(got.material.value), 'material row: ' + got.material.value);
  ok(!/^\s*(Aluminium|Structural steel|Stainless|Brass|Titanium)/i.test(got.material.value), 'material row: ' + got.material.value);
});
await check('no 0.0 g anywhere in Properties', () => ok(!/0([.,]0+)\s*g\b/i.test(got.text), 'zero mass: ' + got.text.slice(0, 200)));

console.log('\nC45 is a catalog row (PR M)');
await build({ material: 'C45' });
got = await read();
await check('Mass uses the C45 density (94.2 g) and names C45', () => {
  ok(got.mass.mass === 'ok' && /94[.,]2\s*g/.test(got.mass.value), 'mass row: ' + JSON.stringify(got.mass));
  ok(/C45/.test(got.material.value), 'material row: ' + got.material.value);
  ok(!/S235/.test(got.material.value), 'C45 borrowed the S235 row: ' + got.material.value);
});

console.log('\nC45 and the engineer picks S235');
await page.evaluate(() => {
  const sel = [...document.querySelectorAll('.lpprops select')].find((s) => [...s.options].some((o) => o.value === 'steel'));
  if (!sel) throw new Error('no material select with steel');
  sel.value = 'steel'; sel.dispatchEvent(new Event('change', { bubbles: true }));
});
await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0, null, { timeout: 120000 });
await page.waitForTimeout(500);
got = await read();
await check('picking S235 after C45 is a plain change to S235', () => {
  ok(/S235/.test(got.material.value), 'material row: ' + JSON.stringify(got.material));
});
await check('the mass uses the chosen S235 density (94.2 g)', () => {
  ok(got.mass.mass === 'ok', 'mass row is ' + got.mass.mass + ': ' + got.mass.value);
  ok(/94[.,]2\s*g/.test(got.mass.value), 'mass reads: ' + got.mass.value);
});

console.log('\nC45 and the solver chooses S235 as an assumed substitute');
await build({ material: 'C45', materialResolved: { text: 'C45', known: true, grade: 'S235', standard: 'EN 10025-2',
  density_kg_m3: 7850, density_source: 'EN 10025-2 S235JR: 7.85 g/cm3', provenance: 'assumed',
  assumed_why: "engineer chose S235 as substitute for C45", substitute: true } });
got = await read();
await check('the solver substitute is labelled assumed with the original name', () => {
  ok(/C45.*dihitung sebagai S235.*assumed.*pengganti/i.test(got.material.value + ' ' + got.material.src),
    'material row: ' + JSON.stringify(got.material));
});
await check('its mass is shown with the sourced S235 density (94.2 g)', () => {
  ok(got.mass.mass === 'ok', 'mass row is ' + got.mass.mass + ': ' + got.mass.value);
  ok(/94[.,]2\s*g/.test(got.mass.value), 'mass reads: ' + got.mass.value);
});
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
