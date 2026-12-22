/* IDRIS Reform (#22) in the Studio (22 Dec 2026, Tim solver): direct edits of an imported STEP.
 * Fixtures: tests/fixtures/reform-box.step.b64 (box 100 x 50 x 20) and reform-plate.step.b64 (plate 100 x 50 x 10 with
 * a Ø10 through hole), written by the kernel. Hand values:
 *   top face +5 mm                   -> volume + 100 x 50 x 5 = +25000 mm³
 *   top face -25 mm (into the bottom) -> refused, the part is unchanged
 *   hole Ø10 -> Ø12                  -> volume - π/4 (12² - 10²) x 10 = -345.575 mm³
 *   hole Ø10 -> Ø60 (out of the plate) -> refused
 *   the edit is a step of the part: it survives a rebuild and can be removed like any step. */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const fx = (n) => readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8').trim();
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(60000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('**/*', (r) => /127\.0\.0\.1|localhost/.test(r.request().url()) ? r.continue() : r.abort());
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.openPart, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const vol = () => page.evaluate(() => (window.__idris.partInfo() || {}).vol);
const open = async (name, b64) => { await page.evaluate(([n, b]) => window.__idris.openPart({ name: n, material: 'steel', features: [], step: { b64: b, name: n + '.step' } }), [name, b64]);
  await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0); await page.waitForTimeout(500); };
const apply = async (pickFn, value) => {
  await page.evaluate(() => window.__idris.tools.reformTool()); await page.waitForSelector('#reformFace');
  const idx = await page.evaluate(pickFn); await page.selectOption('#reformFace', idx);
  await page.fill('#reformValue', String(value)); await page.click('#reformGo');
  await page.waitForSelector('#reformDone, #reformRefused', { timeout: 60000 });
  const t = await page.evaluate(() => ({ ok: !!document.querySelector('#reformDone'), text: (document.querySelector('#reformDone') || document.querySelector('#reformRefused')).innerText }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); return t; };
const TOP = () => [...document.querySelectorAll('#reformFace option')].find((o) => /normal \(0\.00, 0\.00, 1\.00\)/.test(o.textContent)).value;
const HOLE = () => [...document.querySelectorAll('#reformFace option')].find((o) => /hole Ø10/.test(o.textContent)).value;

await open('box', fx('reform-box.step.b64'));
const v0 = await vol();
check('the imported box measures 100 000 mm³', () => ok(Math.abs(v0 - 100000) < 1e-6, String(v0)));
let r = await apply(TOP, 5); let v1 = await vol();
check('top face +5 mm adds exactly 100 × 50 × 5 = 25 000 mm³', () => ok(r.ok && Math.abs(v1 - v0 - 25000) < 1e-3, `${v1 - v0} · ${r.text}`));
r = await apply(TOP, -40); const v2 = await vol();
check('pushing the top face 40 mm into the part is refused and the part is unchanged', () => ok(!r.ok && /Nothing was changed/.test(r.text) && Math.abs(v2 - v1) < 1e-6, `${r.text} · ${v2}`));
const steps = await page.evaluate(() => window.__idris.manual.part().features.map((x) => x.type));
check('the accepted edit is a step of the part (the refused one is not kept)', () => ok(JSON.stringify(steps) === '["reface"]', JSON.stringify(steps)));
await page.evaluate(() => window.__idris.tools.rebuildPart(false)); await page.waitForTimeout(800);
const vR = await vol();
check('the edit survives a rebuild (125 000 mm³)', () => ok(Math.abs(vR - 125000) < 1e-3, String(vR)));
await page.evaluate(async () => { const p = window.__idris.manual.part(); p.features = []; await window.__idris.tools.rebuildPart(false); }); await page.waitForTimeout(800);
const v3 = await vol();
check('removing the step gives the imported box back (100 000 mm³)', () => ok(Math.abs(v3 - 100000) < 1e-6, String(v3)));

await open('plate', fx('reform-plate.step.b64'));
const p0 = await vol();
r = await apply(HOLE, 12); const p1 = await vol();
const exp = -Math.PI / 4 * (144 - 100) * 10;
check(`hole Ø10 → Ø12 removes π/4·(12² − 10²)·10 = ${(-exp).toFixed(3)} mm³`, () => ok(r.ok && Math.abs(p1 - p0 - exp) < 1e-3, `${p1 - p0} · ${r.text}`));
r = await apply(() => [...document.querySelectorAll('#reformFace option')].find((o) => /hole Ø12/.test(o.textContent)).value, 60); const p2 = await vol();
check('a Ø60 hole that leaves the 50 mm plate is refused, nothing changes', () => ok(!r.ok && /leave the part/.test(r.text) && Math.abs(p2 - p1) < 1e-6, `${r.text} · ${p2}`));
check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nreform-22des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
