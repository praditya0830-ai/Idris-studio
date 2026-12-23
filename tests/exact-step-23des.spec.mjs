/* G4 in the Studio (23 Dec 2026, Tim solver): "Exact STEP (OCCT)" asks POST /exchange/gearbox-occt for the variant's
 * gearbox as OpenCascade solids. The solver is mocked; its real OCCT run is tests/test_gearbox_occt_23des.py in Idris-ai.
 * Honest-UI: the checks the solver found are shown; a refusal or an unavailable kernel says so and leaves the faceted STEP. */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); page.setDefaultTimeout(60000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let mode = 'ok', posted = null;
const STEP = Buffer.from('ISO-10303-21;\nEND-ISO-10303-21;\n').toString('base64');
await page.route('**/*', (r) => {
  const u = r.request().url();
  if (/\/exchange\/gearbox-occt$/.test(u)) { posted = JSON.parse(r.request().postData() || '{}');
    const body = mode === 'ok' ? { success: true, ok: false, step_base64: STEP, step: { exact: true, volume_mm3: 812345.6, cylindrical_faces: 64 },
      parts: ['Housing', 'Cover (back)', 'Input shaft', 'Output shaft', 'Pinion', 'Gear'], assumed: ['modelled backlash 0.1 mm'],
      checks: { interferences: [{ a: 'Spacer', b: 'Bearing 6301 (input shaft, back)', volume_mm3: 12.5 }], holes: [], sections: [{ bearing: 'Bearing 6301', match: true }] } }
      : mode === 'off' ? { success: false, error: 'kernel_unavailable', detail: 'this server has no cadquery-ocp: the gearbox stays on the mesh path (faceted STEP, labelled)' }
      : { success: false, refused: true, error: 'the web has no septum left between the input pocket and the output pocket' };
    return r.fulfill({ status: mode === 'off' ? 503 : 200, contentType: 'application/json', body: JSON.stringify(body) }); }
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.tools.requestExactStep, null, { timeout: 60000 });
await page.evaluate(() => { const st = window.__idris.state; st.variants = [{ name: 'Variant E', design: { module_mm: 2.5, pinion_teeth: 19, gear_teeth: 54, face_width_mm: 20, stages: 1 }, kinematics: {}, shaft: {}, housing_params: {}, materials: {} }]; st.sel = 0; });
const run = async () => { await page.evaluate(() => { document.querySelectorAll('#exactStepDone, #exactStepRefused').forEach((e) => e.remove());
  const b = document.createElement('button'); b.id = 'xb'; b.textContent = 'x'; document.body.append(b); return window.__idris.tools.requestExactStep(b); });
  await page.waitForSelector('#exactStepDone, #exactStepRefused');
  return page.evaluate(() => { const e = document.querySelector('#exactStepDone') || document.querySelector('#exactStepRefused'); return { id: e.id, text: e.innerText }; }); };
const dl = page.waitForEvent('download');
const r1 = await run(); const d1 = await dl;
check('the request carries the variant', () => ok(posted && posted.variant && posted.variant.design.gear_teeth === 54, JSON.stringify(posted && posted.variant && posted.variant.design)));
check('the exact STEP is downloaded', () => ok(/_assembly_exact\.step$/.test(d1.suggestedFilename()), d1.suggestedFilename()));
check('the read-back check and the solids are reported', () => ok(r1.id === 'exactStepDone' && /read back and matched|dibaca ulang dan cocok/.test(r1.text) && /64/.test(r1.text), r1.text));
check('an interference the solver found is shown with both part names', () => ok(/Spacer ↔ Bearing 6301/.test(r1.text), r1.text));
check('the modelled backlash assumption is shown', () => ok(/backlash 0.1 mm/.test(r1.text), r1.text));
mode = 'refuse'; const r2 = await run();
check('a refusal says why and keeps the faceted STEP', () => ok(r2.id === 'exactStepRefused' && /septum/.test(r2.text) && /faceted/.test(r2.text), r2.text));
mode = 'off'; const r3 = await run();
check('no kernel on the server is said plainly', () => ok(r3.id === 'exactStepRefused' && /mesh path/.test(r3.text), r3.text));
check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nexact-step-23des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
