/* IDRIS Reform, remove fillet (S8, 23 Dec 2026, Tim solver): the Studio sends the imported STEP and a point on the
 * fillet face to POST /exchange/defeature; the solver (OCCT BRepAlgoAPI_Defeaturing) answers the new STEP.
 * The solver is mocked here (no network in tests); its real OCCT run is tests/test_defeature_23des.py in Idris-ai.
 * Fixture tests/fixtures/defeature-fillet-box.step.b64: box 0..100 x 0..50 x 0..20 with the x-edge at y 50, z 20
 * filleted R5, written by the kernel. Hand values: volume = 100000 - (5² - π·5²/4)·100 = 99463.495 mm³; the fillet axis
 * is the line y = 45, z = 15, so a point on the fillet face is 5 mm from it. The mocked answer is the sharp box
 * (fixture reform-box.step.b64, 100 000 mm³). */
import { readFileSync } from 'node:fs';
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const fx = (n) => readFileSync(new URL('./fixtures/' + n, import.meta.url), 'utf8').trim();
const FILLET = fx('defeature-fillet-box.step.b64'), SHARP = fx('reform-box.step.b64');
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(60000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let posts = [], mode = 'ok';
await page.route('**/*', (r) => {
  const u = r.request().url();
  if (/\/exchange\/defeature$/.test(u)) { posts.push(JSON.parse(r.request().postData() || '{}'));
    const body = mode === 'ok' ? { success: true, step_base64: SHARP, report: { faces_removed: 1, kinds: ['Cylinder'], volume_before_mm3: 99463.4954, volume_after_mm3: 100000, valid: true, solids: 1 } }
      : { success: false, refused: true, error: 'the kernel could not remove these faces (the faces around them cannot be extended to close the gap): nothing was changed' };
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }); }
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.openPart, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const vol = () => page.evaluate(() => (window.__idris.partInfo() || {}).vol);
const open = async (b64) => { await page.evaluate((b) => window.__idris.openPart({ name: 'fbox', material: 'steel', features: [], step: { b64: b, name: 'fbox.step' } }), b64);
  await page.waitForFunction(() => window.__idris.partInfo() && window.__idris.partInfo().vol > 0); await page.waitForTimeout(500); };
const dialog = async () => { await page.evaluate(() => window.__idris.tools.reformTool()); await page.waitForSelector('#reformdlg, #reformFace'); };
const remove = async () => { await dialog(); await page.click('#reformFilletGo');
  await page.waitForSelector('#reformFilletDone, #reformFilletRefused', { timeout: 60000 });
  const t = await page.evaluate(() => ({ ok: !!document.querySelector('#reformFilletDone'), text: (document.querySelector('#reformFilletDone') || document.querySelector('#reformFilletRefused')).innerText }));
  await page.keyboard.press('Escape'); await page.waitForTimeout(300); return t; };

await open(FILLET);
const v0 = await vol(), hand = 100000 - (25 - Math.PI * 25 / 4) * 100;
check('the filleted box measures 100000 - (5² - π5²/4)·100 = 99463.495 mm³', () => ok(Math.abs(v0 - hand) < 1e-3, String(v0)));
await dialog();
const opt = await page.evaluate(() => [...document.querySelectorAll('#reformFillet option')].map((o) => o.textContent));
check('the fillet face is offered for removal', () => ok(opt.length === 1 && /Ø10/.test(opt[0]), JSON.stringify(opt)));
await page.keyboard.press('Escape'); await page.waitForTimeout(200);

let r = await remove();
const q = posts[0] || {}, pt = (q.points || [[]])[0];
check('the request carries the imported STEP and one point', () => ok(q.step_base64 === FILLET && Array.isArray(pt) && pt.length === 3, JSON.stringify(q.points)));
check('the point lies on the fillet: 5 mm from its axis (y 45, z 15)', () => ok(Math.abs(Math.hypot(pt[1] - 45, pt[2] - 15) - 5) < 1e-4 && pt[1] >= 45 - 1e-6 && pt[2] >= 15 - 1e-6, JSON.stringify(pt)));
const v1 = await vol();
check('after the solver answer the part is the sharp box (100 000 mm³)', () => ok(r.ok && Math.abs(v1 - 100000) < 1e-3, `${v1} · ${r.text}`));
check('the note gives the solver\'s volume change +536.505 mm³', () => ok(/\+536[.,]50/.test(r.text), r.text));
const steps = await page.evaluate(() => window.__idris.manual.part().features.map((x) => x.type));
check('the removal is a step of the part', () => ok(JSON.stringify(steps) === '["refillet"]', JSON.stringify(steps)));
await page.evaluate(() => window.__idris.tools.rebuildPart(false)); await page.waitForTimeout(800);
const vR = await vol();
check('still 100 000 mm³ after a rebuild', () => ok(Math.abs(vR - 100000) < 1e-3, String(vR)));

await dialog(); await page.click('#reformFilletUndo'); await page.waitForTimeout(1200); await page.keyboard.press('Escape');
const vU = await vol();
check('undo gives the fillet back (99463.495 mm³)', () => ok(Math.abs(vU - hand) < 1e-3, String(vU)));

mode = 'refuse'; posts = [];
r = await remove(); const vF = await vol();
check('a refusal from the solver is shown and nothing changes', () => ok(!r.ok && /nothing was changed/i.test(r.text) && Math.abs(vF - hand) < 1e-3, `${r.text} · ${vF}`));

mode = 'ok'; posts = [];
await page.evaluate(async () => { const p = window.__idris.manual.part(); p.features.push({ id: 'x1', type: 'reface', p: { face: 0, dist: 1 } }); await window.__idris.tools.rebuildPart(false); });
await page.waitForTimeout(600);
r = await remove();
check('with a face move already in the part it is refused here, nothing is sent', () => ok(!r.ok && /before moving faces/.test(r.text) && posts.length === 0, `${r.text} · posts ${posts.length}`));
check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\ndefeature-23des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
