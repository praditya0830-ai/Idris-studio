/* E7 (16 Dec 2026, Tim solver): the part Checks bar always has a DFM row.
 *
 * Briefs 59-63 showed Checks with Model, Size and Strength only: no DFM row at all, so a missing DFM check could
 * look like "nothing to report". The bar now always shows DFM:
 *   1. a part whose DFM has not run says `not_checked: proses belum dipilih / DFM belum dijalankan`;
 *   2. after DFM runs, the row carries the answer from /dfm/part (process and verdict);
 *   3. Strength stays in the bar too.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-checks-dfm.spec.mjs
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
  I.state.part = { name: 'e7 block', material: 'aluminium', features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 30, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] };
  await I.tools.rebuildPart(true);
});
await page.waitForFunction(() => !!window.__idris.partInfo() && window.__idris.partInfo().vol > 0, null, { timeout: 120000 });
await page.waitForTimeout(400);

const bar = () => page.evaluate(() => {
  const ck = document.getElementById('cchecks');
  const items = [...ck.querySelectorAll('li')];
  const find = (re) => items.find((li) => re.test(((li.querySelector('b') || {}).textContent || '').trim())) || null;
  const read = (li) => li ? { text: (li.innerText || '').replace(/\s+/g, ' ').trim(),
    value: ((li.querySelector('span:last-child') || {}).textContent || '').trim(),
    state: li.getAttribute('data-dfm') } : null;
  return { dfm: read(find(/^DFM$/)), strength: read(find(/^(Strength|Kekuatan)/)), all: (ck.innerText || '').replace(/\s+/g, ' ').trim() };
});

console.log('\nBefore DFM runs');
let got = await bar();
await check('Checks has a DFM row with not_checked', () => {
  ok(got.dfm, 'no DFM row in Checks: ' + got.all);
  ok(got.dfm.state === 'not_checked', 'the DFM row claims ' + got.dfm.state + ': ' + got.dfm.text);
  ok(/not_checked/i.test(got.dfm.text) && /proses belum dipilih|DFM belum dijalankan/i.test(got.dfm.text), 'the reason is missing: ' + got.dfm.text);
});
await check('Strength is still in Checks', () => ok(got.strength, 'no Strength row: ' + got.all));

answer = { ok: true, verdict: 'PASS', outputs: { summary: 'Manufacturability (cnc/aluminium): verdict OK', findings: [
  { id: 'min_wall', check: 'minimum wall (measured)', status: 'pass', value: 10, limit: 1, unit: 'mm', message: 'measured 10 mm', source: 'test rule' }] } };
console.log('\nAfter DFM runs on CNC');
await page.evaluate(() => window.__idris.tools.dfmPart());
await page.waitForSelector('#dfmVerdict', { timeout: 120000 });
await page.waitForTimeout(400);
got = await bar();
await check('the DFM row shows the dfm_part result (process and verdict)', () => {
  ok(got.dfm, 'no DFM row in Checks: ' + got.all);
  ok(got.dfm.state === 'checked', 'the DFM row state is ' + got.dfm.state);
  ok(/CNC/i.test(got.dfm.text), 'the process is missing: ' + got.dfm.text);
  ok(/PASS/.test(got.dfm.text), 'the verdict is missing: ' + got.dfm.text);
});
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
