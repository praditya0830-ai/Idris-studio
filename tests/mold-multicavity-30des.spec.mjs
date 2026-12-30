/* 30 Dec 2026 retest, design 73: "multi-cavity layout not found" (4 cups Ø40/Ø34 had to be made by hand).
 * Proven through the ribbon: Mold → Multi-cavity Layout opens Core / Cavity with 2 × 2 already set; the part is a cup
 * Ø40 / Ø34 × 20 (2 mm floor). Then Mould Inserts: ejector pins, runner, cooling channels, each per cavity.
 * Hand values: part V = π/4·(40²·20 − 34²·18) mm³; 4 cavities; block = (2·40 + 20 + 2·15)² × (20 + 2·15);
 * core + cavity = block − 4·V exactly; 16 pins (2 × 2 per cavity); shot = runner + 4·V. */
const BASE = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/$/, '') + '/index.html' : (process.env.BASE || 'http://127.0.0.1:3000/index.html');
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const near = (a, b, t) => Math.abs(a - b) <= t;
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } }); page.setDefaultTimeout(300000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools.mouldTools, null, { timeout: 120000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const idle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => !window.__idris.tools.partBusy(), null, { timeout: 300000 }); };
const setField = (k, v) => page.evaluate(([k, v]) => { const el = document.querySelector(`[data-k="${k}"]`); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v]);

await page.evaluate(() => window.__idris.openPart({ id: 'mc73', name: 'Cup', material: 'abs', features: [
  { id: 'c', type: 'shape', p: { kind: 'cyl', D: 40, H: 20, x: 0, y: 0, z: 0, op: 'add' } }, { id: 'h', type: 'shape', p: { kind: 'cyl', D: 34, H: 18, x: 0, y: 0, z: 2, op: 'cut' } }] }));
await idle();
await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((q) => q.textContent.trim() === 'Mold').click());
const found = await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((q) => q.textContent.trim().startsWith('Multi-cavity Layout')); if (b) b.click(); return !!b; });
await page.waitForTimeout(500);
const form = await page.evaluate(() => ({ nx: (document.querySelector('[data-k="nx"]') || {}).value, ny: (document.querySelector('[data-k="ny"]') || {}).value, txt: (document.querySelector('#cadProps') || {}).innerText || '' }));
check('Mold → Multi-cavity Layout is on the ribbon and opens Core / Cavity with 2 × 2 set', () => ok(found && form.nx === '2' && form.ny === '2' && /Multi-cavity layout/.test(form.txt), JSON.stringify({ found, nx: form.nx, ny: form.ny })));
await setField('parting', 10); await setField('margin', 15); await setField('gap', 20);
await page.click('[data-idris-action="form-ok"]'); await idle();
const V = Math.PI / 4 * (40 * 40 * 20 - 34 * 34 * 18), block = (2 * 40 + 20 + 30) ** 2 * (20 + 30);
const m1 = await page.evaluate(() => { const p = window.__idris.manual.part(), s = p.features.find((x) => x.type === 'mold'); return { err: s && s.err, mold: s && s.mold, note: s && s.note }; });
check('4 cavities at 60 mm pitch are built (2 × 2 = 4 named on the step)', () => ok(!m1.err && m1.mold.cavities === 4 && m1.mold.nx === 2 && /2×2 = 4 cavities/.test(m1.note), JSON.stringify(m1)));
check('core + cavity = block − 4 parts exactly (steel conserved)', () => ok(near(m1.mold.core + m1.mold.cavity, block - 4 * V, 0.5), `${m1.mold.core + m1.mold.cavity} vs ${block - 4 * V}`));

/* Mould Inserts through the ribbon form: ejector pins, then runner, then cooling */
for (const [kind, extra] of [['ejector', { d: 4, n: 2 }], ['runner', { d: 4, ds: 5, dg: 1.5 }], ['cooling', { d: 6, cn: 2, depth: 6 }]]) {
  await page.evaluate(() => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((q) => q.textContent.trim().startsWith('Mould Inserts')); b.click(); });
  await page.waitForTimeout(400);
  await page.selectOption('select[data-k="kind"]', kind); await page.waitForTimeout(200);
  for (const [k, v] of Object.entries(extra)) await setField(k, v);
  await page.click('[data-idris-action="form-ok"]'); await idle();
}
const ins = await page.evaluate(() => window.__idris.manual.part().features.filter((x) => x.type === 'moldtool').map((x) => ({ err: x.err, mold: x.mold, note: x.note })));
const tools = await page.evaluate(() => window.__idris.tools.mouldTools().map((x) => ({ name: x.name, vol: x.vol })));
check('ejector pins: 2 × 2 per cavity → 16 pins, steel conserved (Δ 0.0 mm³)', () => ok(!ins[0].err && ins[0].mold.pins === 16 && /Δ -?0\.0 mm³/.test(ins[0].note) && tools.filter((t) => /Ejector pin/.test(t.name)).length === 16, JSON.stringify(ins[0])));
check('runner reaches every cavity: shot = runner + 4 × part', () => ok(!ins[1].err && near(ins[1].mold.parts, 4 * V, 0.5) && near(ins[1].mold.shot, ins[1].mold.runner + 4 * V, 0.5) && /every cavity/.test(ins[1].note), JSON.stringify(ins[1].mold)));
check('cooling channels are kept and measured (steel to the parts = the 6 mm typed)', () => ok(!ins[2].err && ins[2].mold.channels === 4 && near(ins[2].mold.min_gap_mm, 6, 1e-3), JSON.stringify(ins[2].mold)));
check('core, cavity, pins and runner are separate bodies for the STEP export', () => ok(tools[0].name === 'Core' && tools[1].name === 'Cavity' && tools.some((t) => /Runner/.test(t.name)), JSON.stringify(tools.map((t) => t.name))));

check('no page errors', () => ok(errs.length === 0, errs.slice(0, 3).join(' | ')));
await browser.close();
const bad = results.filter((r) => !r[0]);
console.log(`mold-multicavity-30des: ${results.length - bad.length}/${results.length} passed`);
process.exit(bad.length ? 1 : 0);
