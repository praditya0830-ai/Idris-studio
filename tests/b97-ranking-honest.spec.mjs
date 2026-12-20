/* Brief 97 (uji final 20 Dec 2026, Tim solver): variants are never ranked without a basis, and a row that holds no
 * number never says origin: given.
 * Executor mode, mock /v1/judge. (a) No contract: five parts built with made-up sizes (same name, different parts)
 * are five variants; the panels say "not ranked: no basis", keep build order, name no winner, and no row or variant
 * carries origin: given. (b) With a contract the judge decides: the passing variant is listed first ("passing first"),
 * as before. */
const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/index.html';
const URLX = BASE + (BASE.includes('?') ? '&' : '?') + 'mode=executor';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name, e]); console.log('  FAIL ' + name + ' :: ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
async function open() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.__errors = errors;
  await page.route('**/v1/judge', async (route) => { const b = JSON.parse(route.request().postData() || '{}');
    const L = (b.recipe.steps.find((s) => s.type === 'sketch') || { p: { w: 0 } }).p.w, pass = L === 120;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ status: pass ? 'pass' : 'fail', data: { items: [{ id: 'c1', kind: 'contract', state: pass ? 'pass' : 'fail', measured: L, limit: 120, origin: 'given' }] } }) }); });
  await page.goto(URLX, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { try { localStorage.clear(); } catch (e) {} }); await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hidden = true; document.body.classList.remove('at-home'); });
  return page;
}
async function build(page, L) {
  await page.evaluate((len) => window.__idris.tools.startPart({ id: 'v' + Math.random().toString(36).slice(2), name: 'Part1', material: 'aluminium',
    features: [{ id: 'b1', type: 'shape', p: { kind: 'box', L: len, W: 40, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] }), L);
  await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0, null, { timeout: 120000 });
  await page.evaluate(() => window.__idris.exec.judgeNow());
}
{ const page = await open();
  for (const L of [100, 110, 120, 130, 140]) await build(page, L);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({ vars: window.__idris.exec.variants().map((v) => ({ name: v.name, state: v.state, rows: v.rows.map((x) => x.origin) })),
    text: [...document.querySelectorAll('[data-variant-ranking]')].map((e) => [e.dataset.variantRanking, e.textContent]), body: document.body.innerText }));
  check('no contract: five builds named Part1 are five variants', () => ok(r.vars.length === 5, JSON.stringify(r.vars)));
  check('no contract: "not ranked: no basis" is shown', () => ok(r.text.length && r.text.every(([k, t]) => k === 'none' && /not ranked: no basis|tidak di-ranking: tak ada dasar/.test(t)), JSON.stringify(r.text)));
  check('no contract: no row and no variant says origin: given', () => ok(r.vars.every((v) => v.rows.every((o) => o !== 'given')) && !/origin: given/.test(r.body), JSON.stringify(r.vars.map((v) => v.rows))));
  check('no contract: no winner is named ("passing first" not shown)', () => ok(!/passing first|yang lulus di atas/.test(r.body), 'winner text'));
  await page.close(); }
{ const page = await open();
  await page.evaluate(() => window.__idris.exec.contract([{ id: 'c1', kind: 'dimension', value: 120, value_mm: 120, provenance: 'given', quote: '120 mm' }], 'a plate 120 x 40 x 10 mm'));
  for (const L of [100, 120]) await build(page, L);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({ vars: window.__idris.exec.variants().map((v) => v.state), text: [...document.querySelectorAll('[data-variant-ranking]')].map((e) => e.dataset.variantRanking) }));
  check('with a contract: the passing variant is first and the ranking says so', () => ok(r.vars[0] === 'pass' && r.vars[1] === 'fail' && r.text.includes('contract'), JSON.stringify(r)));
  check('no page error', () => ok(!page.__errors.length, page.__errors.join(' | ')));
  await page.close(); }
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`\nb97-ranking-honest: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
