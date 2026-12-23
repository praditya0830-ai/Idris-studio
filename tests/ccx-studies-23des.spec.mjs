/* CalculiX Studies panel (23 Dec 2026, Tim solver): the seven S1-S7 analyses through POST /fea3d/<route>.
 * Honest-UI: "not yet QA-tested" on every result; a not_checked answer shows its reason and no number as a result;
 * Yield shows no safety factor; modal rigid-body modes are not natural frequencies; Carve is offered only when the
 * worker says so. The worker is mocked with numbers from specs/laporan-solver-calculix-22des.md. */
const BASE = process.env.BASE_URL || process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW_MODULE || process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = [];
const check = (name, fn) => { try { fn(); results.push([true, name]); console.log('  ok   ' + name); } catch (e) { results.push([false, name]); console.log('  FAIL ' + name + ' :: ' + (e && e.message)); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.setDefaultTimeout(60000);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
const ANS = {
  heatstress: { ok: true, deployed: true, max_von_mises_mpa: 252.0, max_disp_mm: 0.12, temperature: { min_c: 120, max_c: 120, alpha_per_k: 1.2e-5, alpha_source: 'EN 1993-1-1' } },
  joint: { ok: true, deployed: true, bodies: [{ body: 0, max_von_mises_mpa: 61.2, max_disp_mm: 1.9 }, { body: 1, max_von_mises_mpa: 30.1, max_disp_mm: 1.9 }], max_contact_pressure_mpa: null },
  yield: { ok: true, deployed: true, max_disp_mm: 3.1, max_equivalent_plastic_strain: 0.004, yielded: true, load_displacement: [{}, {}, {}], safety_factor: { value: null } },
  impact: { ok: true, deployed: true, impact_speed_m_s: 4.43, max_von_mises_mpa: 180.5, energy: { error_pct: 1.2, limit_pct: 5 } },
  carve: { ok: true, deployed: true, mass_ratio: 0.41, rebuilt: { safety_factor: 1.2, required: 1.5 }, offered: false },
  modal: { ok: true, deployed: true, modes: [{ mode: 1, frequency_hz: 0.0, rigid_body: true }, { mode: 2, frequency_hz: 209.07, rigid_body: false, effective_mass_fraction_xyz: [0, 0.6123, 0] }], rigid_body_modes: 1 },
  layup: { ok: true, deployed: true, calculix: { eps_x: 2.084e-4, eps_y: -1e-5, kappa_x: 0.01108 }, clt: { eps_x: 2.0835e-4, eps_y: -1e-5, kappa_x: 0.01109 } },
};
let mode = 'ok', seen = [];
await page.route('**/*', (r) => {
  const u = r.request().url(), m = u.match(/\/fea3d\/(\w+)$/);
  if (m) { seen.push(m[1]); const body = mode === 'nc' ? { ok: false, deployed: true, verdict: 'not_checked', reason: 'the joint benchmark gate has not passed on this worker' }
      : mode === 'off' ? { ok: false, deployed: false, reason: 'FEA_WORKER_URL is not set' } : ANS[m[1]];
    return r.fulfill({ status: mode === 'nc' ? 400 : 200, contentType: 'application/json', body: JSON.stringify(body) }); }
  return /127\.0\.0\.1|localhost/.test(u) ? r.continue() : r.abort();
});
await page.goto(BASE); await page.waitForFunction(() => !!window.__idris && !!window.__idris.tools && !!window.__idris.tools.ccxStudiesTool, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
const run = async (id) => {
  await page.evaluate(() => window.__idris.tools.ccxStudiesTool()); await page.waitForSelector('#ccxStudy');
  await page.selectOption('#ccxStudy', id); await page.click('#ccxGo');
  await page.waitForSelector('#ccxOut [data-ccx]');
  const t = await page.evaluate(() => { const o = document.querySelector('#ccxOut'); return { text: o.innerText, state: [...o.querySelectorAll('[data-ccx]')].map((e) => e.dataset.ccx).join(',') }; });
  await page.keyboard.press('Escape'); await page.waitForTimeout(150); return t; };

const R = {};
for (const id of Object.keys(ANS)) R[id] = await run(id);
check('every study posts to its own /fea3d route', () => ok(JSON.stringify(seen) === JSON.stringify(Object.keys(ANS)), JSON.stringify(seen)));
check('every result is marked not yet QA-tested', () => ok(Object.values(R).every((t) => /Not yet QA-tested|Belum diuji QA/.test(t.text)), JSON.stringify(Object.values(R).map((t) => t.state))));
check('no result says pass or lolos', () => ok(Object.values(R).every((t) => !/\bpass\b|lolos/i.test(t.text)), Object.values(R).map((t) => t.text).join(' || ').slice(0, 300)));
check('heatstress shows the stress and alpha with its source', () => ok(/252[.,]00 MPa/.test(R.heatstress.text) && /EN 1993-1-1/.test(R.heatstress.text), R.heatstress.text));
check('yield gives no safety factor number', () => ok(/not given after yield|tidak diberikan setelah luluh/.test(R.yield.text) && !/Safety factor\s+\d/.test(R.yield.text), R.yield.text));
check('modal hides the rigid-body mode as a frequency and says why', () => ok(!/Mode 1\s/.test(R.modal.text) && /209[.,]07 Hz/.test(R.modal.text) && /not natural frequencies|bukan frekuensi alami/.test(R.modal.text), R.modal.text));
check('carve says not offered when the worker says so', () => ok(/Offered\s*no|Ditawarkan\s*tidak/.test(R.carve.text.replace(/\n/g, ' ')), R.carve.text));
check('layup shows CalculiX beside CLT', () => ok(/CLT/.test(R.layup.text) && /κ_x/.test(R.layup.text), R.layup.text));
mode = 'nc'; const nc = await run('joint');
check('a not_checked answer shows its reason and no number', () => ok(/not_checked/.test(nc.state) && /gate has not passed/.test(nc.text) && !/MPa/.test(nc.text), nc.text));
mode = 'off'; const off = await run('modal');
check('a worker that is not deployed is said plainly', () => ok(off.state === 'off' && /FEA_WORKER_URL/.test(off.text), off.text));
mode = 'ok';
await page.evaluate(() => window.__idris.tools.ccxStudiesTool()); await page.fill('#ccxInput', '{ not json'); await page.click('#ccxGo');
const bad = await page.evaluate(() => document.querySelector('#ccxOut').innerText); await page.keyboard.press('Escape');
check('invalid input is refused before any request', () => ok(/not valid JSON|bukan JSON/.test(bad), bad));
check('no page error', () => ok(!errs.length, errs.slice(0, 3).join(' | ')));
await browser.close();
const failed = results.filter((x) => !x[0]);
console.log(`\nccx-studies-23des: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
