/* P1 (14 Dec 2026, Tim solver): the action log records a failed rebuild as a failure.
 *
 * Muse's 14 Dec run: a fillet the kernel refused was logged as `rebuild ok`, and the tree printed
 * `[object WebAssembly.Exception]`. A judge that says a failed build passed is a false pass in the log.
 *
 *   1. a box with a vertical-edge fillet of 30 mm on a 40 mm box (the kernel refuses it) -> the tree row carries a
 *      readable message, never a bare object;
 *   2. the last `rebuild` entry of the action log is `fail`, names the step, and carries the same message as the tree;
 *   3. the same fillet at 3 mm -> the entry is `ok` and no step has an error;
 *   4. no page error at any point.
 *
 *   BASE_URL=http://127.0.0.1:3000/index.html PW=... node tests/p-honest-rebuild-log.spec.mjs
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
const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED|Failed to load resource|favicon/.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools, null, { timeout: 120000 });
await page.evaluate(() => { document.body.classList.remove('at-home'); const hm = document.querySelector('#home'); if (hm) hm.remove(); });

/* build a box and one vertical-edge fillet with the page's own kernel; then read the tree row and the log */
const build = (r) => page.evaluate(async (radius) => {
  const I = window.__idris;
  I.state.part = { name: 'p1 fillet box', material: 'steel', features: [
    { id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 40, H: 40, x: 0, y: 0, z: 0, op: 'add' } },
    { id: 'f1', type: 'edge', p: { mode: 'fillet', r: radius, which: 'vertical' } },
  ] };
  await I.tools.rebuildPart(true);
  const log = I.actionLog();
  const last = [...log].reverse().find((e) => e.action === 'rebuild') || null;
  const row = document.querySelector('#cadLeft .pft li:nth-child(2)');
  /* the step's message is the button's title (a hover tooltip), not the row's */
  const btn = row ? row.querySelector('.pfn') : null;
  const ft = I.state.part.features[1];
  return {
    err: ft && ft.err ? String(ft.err) : null,
    entry: last,
    rows: log.filter((e) => e.action === 'rebuild').map((e) => e.result),
    treeText: row ? (row.innerText || '').replace(/\s+/g, ' ').trim() : null,
    treeTitle: btn ? btn.getAttribute('title') : null,
    volume: (I.partInfo() || {}).vol || null,
  };
}, r);

console.log('\nA fillet the kernel refuses (30 mm on a 40 mm box)');
const bad = await build(30);
await check('the step carries a readable message', () => {
  ok(bad.err, 'the step has no error at all: the kernel accepted 30 mm');
  ok(!/\[object /.test(bad.err), 'the tree shows a bare object: ' + bad.err);
  ok(bad.err.length >= 8, 'the message is too short to be a message: ' + bad.err);
});
await check('the log entry is fail and names the step', () => {
  ok(bad.entry, 'no rebuild entry in the action log');
  ok(bad.entry.result === 'fail', 'the rebuild was logged as ' + bad.entry.result + ': ' + bad.entry.detail);
  ok(/Fillet/i.test(bad.entry.detail), 'the entry does not name the step: ' + bad.entry.detail);
});
await check('the log carries the same message as the tree', () => {
  const t = bad.err.replace(/\s+/g, ' ').slice(0, 40);
  ok(bad.entry.detail.includes(t), 'log: ' + bad.entry.detail + '\n       tree: ' + bad.err);
});
await check('the tree row shows that message', () => {
  const shown = (bad.treeTitle || '') + ' ' + (bad.treeText || '');
  ok(!/\[object /.test(shown), 'the tree shows a bare object: ' + shown);
  ok(shown.includes(bad.err.slice(0, 30)), 'the row does not show the message: ' + shown);
});

console.log('\nThe same fillet at 3 mm');
const good = await build(3);
await check('no step failed', () => ok(good.err == null, 'a step still failed: ' + good.err));
await check('the rebuild is logged ok', () => {
  ok(good.entry, 'no rebuild entry in the action log');
  ok(good.entry.result === 'ok', 'the rebuild is logged as ' + good.entry.result + ': ' + good.entry.detail);
});
await check('the kernel built the box', () => ok(good.volume != null && good.volume > 60000, 'volume: ' + good.volume));
await check('no page error at any point', () => ok(!errors.length, errors.join('\n       ')));

await browser.close();
console.log('\n' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) process.exitCode = 1;
