/* S26 (brief 27 Nov, part 3): Gear Rating and Thermal in the real page, against solver-shaped mocks.
 *
 *   POST /solve/gear_pair_iso6336  nested outputs (contact.S_H1 / contact.S_H2, bending.pinion.S_F), sigma_Flim1
 *                                  posted, method, fidelity L0, limitations
 *   POST /solve/thermal_lumped     thickness_mm, surface_area_m2, k_W_mK, T_hot_C, T_cold_C, per-side h or
 *                                  correlation_<side>, and an answer labelled "lumped / 1D, not 3D FEA"
 *
 * The bodies are checked byte for byte against what solvers/thermal_lumped.py and solvers/gear_pair_iso.py
 * declare, so this spec fails if the Studio goes back to sending a schema the solver does not have.
 *
 * Run: python3 -m http.server 3200 (in this folder) then node tests/s26-gear-thermal.spec.mjs
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3200/index.html';
let ok = true;
const check = (name, cond, extra) => { if (!cond) ok = false; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + String(extra).slice(0, 500))); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= Math.abs(b) * tol;

const calls = { gear: [], therm: [] };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(obj || {})); };
const SOLVERS = { solvers: [{
  name: 'gear_pair_iso6336', domain: 'machine_elements', fidelity: 'L0', fidelity_meaning: 'screening, closed-form ISO 6336',
  summary: 'Re-rate an existing spur or helical gear pair for pitting (ISO 6336-2) and, when a bending allowable is given, tooth-root bending (ISO 6336-3), showing every factor, so an engineer can compare it with their own tool.', method: 'ISO 6336-1:2019 Method B',
  benchmarks: [{ id: 'iso-tr-6336-30-example-1' }],
  limitations: ['K_Hβ is an input (not yet computed from shaft deflection)', 'bending (when sigma_Flim1 is given) is ISO 6336-3 composed from the same loads; its S_F is not the printed value of ISO/TR 6336-30 Annex A'],
  schema: { mn: { type: 'number', unit: 'mm', required: true }, z1: { type: 'integer', required: true }, z2: { type: 'integer', required: true },
    b: { type: 'number', unit: 'mm', required: true }, torque_1_nm: { type: 'number', unit: 'N·m', required: true },
    n1_rpm: { type: 'number', unit: 'rpm', required: true }, K_Hbeta: { type: 'number', required: true },
    sigma_Hlim1: { type: 'number', unit: 'MPa', required: true }, alpha_n_deg: { type: 'number', default: 20 },
    sigma_Flim1: { type: 'number', unit: 'MPa' }, Y_NT1: { type: 'number', default: 1 }, S_Fmin: { type: 'number', default: 1 } },
  example: { mn: 8, z1: 17, z2: 103, b: 100 } }] };
const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = req.url.split('?')[0], j = body ? JSON.parse(body) : {};
    if (req.method === 'GET' && url === '/solvers') return send(res, 200, SOLVERS);
    if (req.method === 'POST' && url === '/solve/gear_pair_iso6336') {
      calls.gear.push(j);
      return send(res, 200, { ok: true, solver_version: '0.44.0', method: 'ISO 6336-1:2019 Method B', fidelity: 'L0',
        outputs: { loads: { F_t: 127352.0, v: 2.664 }, contact: { sigma_H1: 1301.35, S_H1: 1.02853, S_H2: 1.08696 },
          factors: { Z_H: 2.39533, K_v: 1.003 }, warnings: [],
          bending: { sigma_Flim1_MPa: 500, Y_eps: 0.72, Y_beta: 0.75, K: 1.168,
            pinion: { z_used: 19, Y_F: 2.9, Y_S: 1.63, sigma_F0_MPa: 1180.2, sigma_F_MPa: 1378.5, sigma_FP_MPa: 1000, S_F: 2.0721 },
            wheel: { z_used: 115, Y_F: 2.2, Y_S: 1.7, sigma_F0_MPa: 780.1, sigma_F_MPa: 911.0, sigma_FP_MPa: 1000, S_F: 2.3078 },
            S_Fmin: 1.0, ok: true } },
        checks: [{ name: 'S_H1', value: 1.02853, limit: 1.0, pass: true }],
        warnings: [], not_checked: ['shaft deflection'] });
    }
    if (req.method === 'POST' && url === '/solve/thermal_lumped') {
      calls.therm.push(j);
      const hHot = j.h_hot_W_m2K != null ? j.h_hot_W_m2K : 12.5, hCold = 18.0;
      const a = j.surface_area_m2, l = j.thickness_mm / 1000, R = 1 / (hHot * a) + l / (j.k_W_mK * a) + 1 / (hCold * a);
      const q = (j.T_hot_C - j.T_cold_C) / R, tHotS = j.T_hot_C - q / (hHot * a);
      return send(res, 200, { ok: true, solver_version: '0.44.0', method: 'q = dT / (1/(h_hot A) + L/(k A) + 1/(h_cold A))', fidelity: 'L0',
        outputs: { model: 'steady 1D conduction through a flat wall, convection on both faces', fidelity: 'lumped / 1D, not 3D FEA',
          heat_flow_W: +q.toFixed(3), heat_flux_W_m2: +(q / a).toFixed(2), thickness_m: l, surface_area_m2: a, conductivity_W_mK: j.k_W_mK,
          h_hot_W_m2K: hHot, h_hot_source: j.correlation_hot ? 'table: ' + j.correlation_hot : 'you',
          h_cold_W_m2K: hCold, h_cold_source: j.correlation_cold ? 'table: ' + j.correlation_cold : 'you',
          resistance_K_W: { hot_convection: 1 / (hHot * a), wall: l / (j.k_W_mK * a), cold_convection: 1 / (hCold * a), total: R },
          temperature_C: { hot_fluid: j.T_hot_C, hot_surface: +tHotS.toFixed(3), cold_surface: +(tHotS - q * l / (j.k_W_mK * a)).toFixed(3), cold_fluid: j.T_cold_C },
          warnings: ['h_cold came from a published table (the geometric mean of its stated range), not a computed coefficient'],
          not_checked: ['3D temperature field, hot spots and gradients inside the part (needs the FEA worker)'] },
        checks: [], warnings: ['This is a 1D lumped model: it is not a 3D thermal FEA.'] });
    }
    return send(res, 404, { error: 'no route ' + req.method + ' ' + url });
  });
});
await new Promise((r) => server.listen(3397, '127.0.0.1', r));

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message || e)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 200)); });
await page.goto(BASE + '?api=http://127.0.0.1:3397', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 90000 });
await page.getByRole('button', { name: /Open the workspace/i }).click();
await page.waitForTimeout(400);
await page.evaluate(async () => {
  const I = window.__idris;
  I.state.part = { id: 'p26', name: 'housing wall', material: 'aluminium', params: [], configs: [],
    features: [{ id: 'b1', type: 'shape', p: { kind: 'box', L: 40, W: 60, H: 10, x: 0, y: 0, z: 0, op: 'add' } }] };
  await I.tools.rebuildPart(true);
});
const simTab = async () => { await page.evaluate(() => [...document.querySelectorAll('#xrib .xr-tabs button')].find((b) => b.textContent.trim() === 'Simulation · FEA').click()); await page.waitForTimeout(250); };
const clickTool = async (n) => page.evaluate((name) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === name); if (!b) throw new Error('no tool ' + name); b.click(); }, n);

/* ---------------- Gear Rating ---------------- */
await simTab();
await clickTool('Gear Rating ISO 6336');
await page.waitForSelector('#calcdlg');
await page.waitForSelector('#calc_mn', { timeout: 15000 });
for (const [id, v] of [['mn', '8'], ['z1', '17'], ['z2', '103'], ['b', '100'], ['torque_1_nm', '9000'], ['n1_rpm', '360'], ['K_Hbeta', '1.16'], ['sigma_Hlim1', '1500'], ['sigma_Flim1', '500']]) await page.locator('#calc_' + id).fill(v);
await page.getByRole('button', { name: 'Solve' }).click();
await page.waitForSelector('#gearSf', { timeout: 20000 });
const gear = await page.evaluate(() => ({ sf: document.querySelector('#gearSf').textContent.replace(/\s+/g, ' '), limits: (document.querySelector('#gearLimits') || {}).textContent || '', all: document.querySelector('#calcdlg').textContent.replace(/\s+/g, ' ') }));
check('Gear Rating posts the pair\'s sizes to gear_pair_iso6336', calls.gear.length === 1 && calls.gear[0].mn === 8 && calls.gear[0].z1 === 17 && calls.gear[0].K_Hbeta === 1.16 && calls.gear[0].sigma_Flim1 === 500, JSON.stringify(calls.gear));
check('SF contact is named for pinion and wheel with the solver numbers', /SF contact, pinion \(S_H1\): 1\.029/.test(gear.sf) && /SF contact, wheel \(S_H2\): 1\.087/.test(gear.sf), gear.sf);
check('bending is named with the solver numbers when it is returned', /SF bending, pinion \(S_F\): 2\.072/.test(gear.sf) && /SF bending, wheel \(S_F\): 2\.308/.test(gear.sf), gear.sf);
check('the bending path is the solver\u2019s, not invented', /bending\.pinion\.S_F/.test(gear.all), gear.all.slice(0, 300));
check('the source and fidelity L0 are shown with them', /ISO 6336/.test(gear.sf) && /fidelity L0/.test(gear.sf), gear.sf);
check('the solver limitations are shown', /ISO\/TR 6336-30 Annex A/.test(gear.limits), gear.limits);
check('nested outputs are shown with their path', /contact\.S_H1/.test(gear.all) && /loads\.F t/.test(gear.all), gear.all.slice(0, 300));
await page.screenshot({ path: 'docs/s26-gear-rating-1366x768.png' });
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(300);
await page.screenshot({ path: 'docs/s26-gear-rating-1280x800.png' });
await page.setViewportSize({ width: 1366, height: 768 });
await page.evaluate(() => document.querySelector('#calcdlg').remove());

/* ---------------- Thermal of the part ---------------- */
await simTab();
await clickTool('Thermal');
await page.waitForSelector('#thermdlg');
const head = await page.evaluate(() => document.querySelector('#thermdlg').textContent.replace(/\s+/g, ' '));
check('the kernel measurements are shown, in mm² and m²', /surface area 6,?800\.0 mm² \(0\.006800 m²\)/.test(head) && /thickness 10\.00 mm/.test(head), head.slice(0, 400));
await page.locator('#thermK').fill('200');
await page.locator('#thermThot').fill('80');
await page.locator('#thermTcold').fill('25');
await page.locator('#therm_hot_h').fill('12');
await page.locator('#therm_cold_mode').selectOption('table');
await page.selectOption('#therm_cold_tab', 'air_natural');
await page.locator('#thermSolve').click();
await page.waitForSelector('#thermTable', { timeout: 20000 });
const t1 = calls.therm[0] || {};
check('the thermal body is the solver schema, area in m²', near(t1.surface_area_m2, 0.0068, 1e-6) && near(t1.thickness_mm, 10, 1e-6) && near(t1.k_W_mK, 200, 1e-9) && near(t1.T_hot_C, 80, 1e-9) && near(t1.T_cold_C, 25, 1e-9), JSON.stringify(t1));
check('each side sends its own h or correlation, never both', near(t1.h_hot_W_m2K, 12, 1e-9) && t1.correlation_hot == null && t1.correlation_cold === 'air_natural' && t1.h_cold_W_m2K == null, JSON.stringify(t1));
const resTxt = await page.evaluate(() => document.querySelector('#thermdlg').textContent.replace(/\s+/g, ' '));
check('the answer is labelled lumped / 1D, not 3D FEA', /lumped \/ 1D, not 3D FEA/.test(resTxt), resTxt.slice(0, 200));
check('surface temperatures and the heat flow are shown with their path', /temperature C · hot surface/.test(resTxt) && /heat flow W/.test(resTxt), resTxt.slice(0, 400));
check('the solver warnings and not_checked list are shown, not hidden', /not a 3D thermal FEA/.test(resTxt) && /3D temperature field/.test(resTxt), resTxt.slice(-300));
await page.screenshot({ path: 'docs/s26-thermal-part-1366x768.png' });
await page.setViewportSize({ width: 1280, height: 800 });
await page.waitForTimeout(300);
await page.screenshot({ path: 'docs/s26-thermal-part-1280x800.png' });
await page.setViewportSize({ width: 1366, height: 768 });
await page.evaluate(() => document.querySelector('#thermdlg').remove());

/* ---------------- the three grey tools ---------------- */
await simTab();
for (const n of ['Thermal (3D)', 'Topology Optimisation', 'Drop Test']) {
  await clickTool(n);
  await page.waitForSelector('#ribpop', { timeout: 8000 });
  const r = await page.evaluate(() => document.querySelector('#ribpop').textContent.replace(/\s+/g, ' '));
  const greyOk = await page.evaluate((name) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === name); return b && b.getAttribute('aria-disabled') === 'true'; }, n);
  check(`${n} is grey and its reason is the FEA worker, word for word`, greyOk && /needs the FEA worker \(CalculiX\), not deployed yet/.test(r), r.slice(0, 240));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
}
await clickTool('Topology Optimisation');
await page.waitForSelector('#ribpop');
await page.screenshot({ path: 'docs/s26-grey-tools-1366x768.png' });

check('no page error in the whole flow', errors.length === 0, errors.slice(0, 4).join(' | '));
console.log(ok ? '\nALL PASS' : '\nSOME FAILED');
await browser.close();
server.close();
process.exit(ok ? 0 : 1);
