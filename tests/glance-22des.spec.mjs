/* IDRIS Glance (#21) in the Studio (22 Dec 2026, Tim solver): the instant voxel preview in the FEA panel.
 * Honest-UI: the preview is always SCREENING, never says pass/lolos, and tells the engineer the CalculiX run decides.
 * The solver answer is mocked (no network in tests); the numbers below are the cantilever preview measured on the
 * solver (POST /v1/solve/glance, 22 Dec 2026). */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(60000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
let posted = null;
await page.route('**/*', (r) => {
  const u = r.request().url();
  if (/\/v1\/solve\/glance$/.test(u)) { posted = JSON.parse(r.request().postData() || '{}');
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ solver: 'glance', verdict: 'RAN_NOT_JUDGED',
      outputs: { level: 'screening', preview: true, max_von_mises_MPa: 312.4, max_displacement_mm: 1.9072, element_size_mm: 2.5, seconds: 0.03 } }) }); }
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.tools.glanceBox, null, { timeout: 60000 });

const box = (run) => page.evaluate((r) => { const el = window.__idris.tools.glanceBox(r); return el ? { text: el.innerText || el.textContent, state: el.dataset.glance } : null; }, run);
const done = await box({ status: 'done', out: { max_von_mises_MPa: 312.4, max_displacement_mm: 1.9072, element_size_mm: 2.5, seconds: 0.03 } });
check('the preview is labelled SCREENING', () => ok(/SCREENING/.test(done.text), done.text));
check('the preview never says pass or lolos', () => ok(!/\bpass\b|lolos|\bPASS\b|\bOK\b/i.test(done.text), done.text));
check('the preview says the CalculiX run decides', () => ok(/CalculiX/.test(done.text) && /(Not a verdict|Bukan vonis)/.test(done.text), done.text));
check('the preview shows its voxel size and numbers', () => ok(/2[.,]5/.test(done.text) && /312[.,]4/.test(done.text) && /1[.,]907/.test(done.text), done.text));
const stale = await box({ status: 'done', stale: true, out: { max_von_mises_MPa: 1, max_displacement_mm: 1, element_size_mm: 1 } });
check('a preview from the previous edit says it is updating', () => ok(stale.state === 'stale' && /(previous edit|edit sebelumnya)/.test(stale.text), stale.text));
const run = await box({ status: 'running' });
check('a running preview is screening too', () => ok(/screening/i.test(run.text) && !/lolos|pass/i.test(run.text), run.text));
const err = await box({ status: 'error', err: 'HTTP 404' });
check('a failed preview says it is unavailable, no number', () => ok(err.state === 'error' && /HTTP 404/.test(err.text) && !/MPa/.test(err.text), err.text));
check('no page errors', () => ok(errs.length === 0, errs.join(' | ')));

const pass = results.filter((r) => r[0]).length;
console.log(`glance-22des: ${pass}/${results.length} passed`);
await browser.close();
process.exit(pass === results.length ? 0 : 1);
