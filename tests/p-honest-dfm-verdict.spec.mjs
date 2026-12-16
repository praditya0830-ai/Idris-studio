/* P12 (14 Dec 2026, Tim solver): the DFM panel shows the solver's verdict, and a warning is never a pass.
 *
 * Muse's Sesi 1 run: the panel said OK while the rows under it held "tool reach 4,67x diameter (limit 4,0)" and an
 * inside corner R0 no cutter can make. The solver now answers OK_WITH_WARNINGS and lists those rows; the Studio has to
 * print that verdict as a warning, with the rows, instead of a plain OK.
 *
 *   1. a solver answer with verdict OK_WITH_WARNINGS and two warned rows -> the panel says "not a pass", names the
 *      verdict, and lists both rows;
 *   2. a clean answer (verdict PASS, no warning rows) -> the panel says OK and lists nothing;
 *   3. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-dfm-verdict.spec.mjs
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

let answer = null;
await page.route('**/dfm/part', async (r) => { await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) }); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });
await page.evaluate(async () => {
  const I = window.__idris;
  I.state.part = { name: 'p12 block', material: 'aluminium', features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] };
  await I.tools.rebuildPart(true);
});

const FINDING = (id, check, status, value, limit, unit, message) => ({ id, check, status, value, limit, unit, message, source: 'test rule', source_status: 'unverified' });
const openDfm = async () => {
  await page.evaluate(() => window.__idris.tools.dfmPart());
  await page.waitForSelector('#dfmVerdict', { timeout: 120000 });
  return page.evaluate(() => {
    const v = document.getElementById('dfmVerdict');
    return { verdict: v.getAttribute('data-verdict'), text: (v.innerText || '').replace(/\s+/g, ' ').trim(),
      rows: [...v.querySelectorAll('li')].map((li) => (li.innerText || '').trim()) };
  });
};

answer = { ok: true, verdict: 'OK_WITH_WARNINGS', outputs: {
  summary: 'Manufacturability (cnc/aluminium): verdict OK WITH WARNINGS',
  verdict_warnings: ['tool reach: 4.67 x the 2 mm cutter diameter (limit 4.0)',
    'inside corner radius: a sharp R0 crease cannot be cut as drawn'],
  findings: [FINDING('min_wall', 'minimum wall (measured)', 'pass', 4, 1, 'mm', 'measured 4 mm'),
    FINDING('tool_reach', 'tool reach', 'warn', 4.67, 4.0, 'ratio', 'past 4x the cutter'),
    FINDING('inside_corner_radius', 'inside corner radius', 'warn', 0, 0, 'mm', 'R0 cannot be cut')] } };

console.log('\nAn answer with two warnings');
let got = await openDfm();
await check('the panel names the verdict OK_WITH_WARNINGS', () => {
  ok(got.verdict === 'OK_WITH_WARNINGS', 'the panel shows ' + got.verdict);
  ok(/OK_WITH_WARNINGS|OK with warnings/i.test(got.text), 'the verdict is not written: ' + got.text);
});
await check('it says this is not a pass', () => ok(/not a pass|bukan lulus/i.test(got.text), 'a warning reads as a pass: ' + got.text));
await check('both warned rows are listed with their numbers', () => {
  ok(got.rows.length === 2, 'the panel lists ' + got.rows.length + ' row(s)');
  ok(got.rows.some((r) => /4\.67/.test(r) && /4\.0/.test(r)), 'the tool-reach row lost its numbers: ' + JSON.stringify(got.rows));
  ok(got.rows.some((r) => /R0/.test(r)), 'the inside-corner row is missing: ' + JSON.stringify(got.rows));
});

answer = { ok: true, verdict: 'PASS', outputs: {
  summary: 'Manufacturability (cnc/aluminium): verdict OK; every check that could be made passed',
  verdict_warnings: [], findings: [FINDING('min_wall', 'minimum wall (measured)', 'pass', 10, 1, 'mm', 'measured 10 mm')] } };

console.log('\nA clean answer');
got = await openDfm();
await check('the panel says OK and lists no warning', () => {
  ok(got.verdict === 'PASS', 'the panel shows ' + got.verdict);
  ok(got.rows.length === 0, 'a clean answer lists warnings: ' + JSON.stringify(got.rows));
  ok(!/not a pass|bukan lulus/i.test(got.text), 'a clean answer says it is not a pass: ' + got.text);
});
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
