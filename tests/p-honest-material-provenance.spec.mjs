/* P10 (14 Dec 2026, Tim solver): a default material is `assumed`, never `standard`.
 *
 * Muse's run: a brief that named no material showed the material row with the source `standard`, the same word a real
 * table (an M8 hole is Ø9 by ISO 273) gets. A reader cannot tell a default from a standard.
 *
 *   1. a part with the workspace default (no material in the brief) -> the material row says `assumed` and says why;
 *   2. a part whose material the solver resolved and the brief named -> `given`;
 *   3. a `standard:<name>` provenance prints as `standard: <name>`, so the table's own numbers keep their word;
 *   4. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-material-provenance.spec.mjs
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

/* build a box and read the Properties material row: the value and the source word next to it */
const buildWith = (extra) => page.evaluate(async (add) => {
  const I = window.__idris;
  I.state.part = Object.assign({ name: 'p10 box', material: 'aluminium', features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 20, x: 0, y: 0, z: 0, op: 'add' } }] }, add || {});
  await I.tools.rebuildPart(true);
  for (let i = 0; i < 600; i++) {
    const info = typeof I.partInfo === 'function' ? (I.partInfo() || {}) : (I.partInfo || {});
    if (info.vol > 0) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const scope = document.querySelector('[data-props="p10"]') || document.querySelector('.lpprops') || document.querySelector('#cadProps');
  const rows = scope ? [...scope.querySelectorAll('.lprow')] : [];
  const row = rows.find((r) => /^(Material|Bahan)$/i.test(((r.querySelector('b') || {}).textContent || '').trim()));
  return row ? { value: (row.querySelector('span') || {}).textContent || '', src: (row.querySelector('em') || {}).textContent || '' } : null;
}, extra);

console.log('\nA brief that names no material');
const dflt = await buildWith({});
await check('the material row is there', () => ok(dflt, 'no material row in Properties'));
await check('its source is assumed, not standard', () => {
  ok(/assumed|asumsi/i.test(dflt.src), 'the source reads: ' + dflt.src);
  ok(!/^standard$/i.test(dflt.src.trim()), 'the default material is still called standard');
});
await check('it says why', () => ok(/default|brief|material/i.test(dflt.src), 'no reason: ' + dflt.src));

console.log('\nA material the brief named and the solver resolved');
const given = await buildWith({ materialResolved: { provenance: 'given', grade: 'S235JR / S235JRG1 (EN 10025-2)',
  source: 'EN 10025-2', known: true } });
await check('its source is given', () => ok(/given|dari brief/i.test(given.src), 'the source reads: ' + given.src));

console.log('\nA standard table keeps its word');
const label = await page.evaluate(() => (typeof window.__matProvLabel === 'function'
  ? [window.__matProvLabel({ materialResolved: { provenance: 'standard:ISO 273' } }),
     window.__matProvLabel({ materialResolved: { provenance: 'catalog:bearing catalogue' } })]
  : null));
await check('standard: <name> is printed as a standard', () => ok(label && /^standard: ISO 273$/.test(label[0]), 'got: ' + JSON.stringify(label)));
await check('a catalogue source stays a catalogue', () => ok(label && /^catalog:/.test(label[1]), 'got: ' + JSON.stringify(label)));
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
