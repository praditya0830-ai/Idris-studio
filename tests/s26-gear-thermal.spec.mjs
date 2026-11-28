/* S26 (brief 27 Nov, part 3): Gear Rating and Thermal in the real page, against a mock solver.
 *
 *   POST /solve/gear_pair_iso6336  one gear pair; the page names SF bending, SF contact, source, fidelity L0
 *   POST /solve/thermal_lumped     area + thickness from the kernel, h from the table or typed
 *
 * It also clicks the three grey tools (Thermal 3D, Topology, Drop Test) and reads the reason in the popover,
 * so "grey with the right reason" is a measured fact, not a label in a table.
 *
 * Run: python3 -m http.server 3200 (in this folder) then
 *      node tests/s26-gear-thermal.spec.mjs
 */
import { createServer } from 'node:http';
import { chromium } from 'playwright';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3200/index.html';
let ok = true;
const check = (name, cond, extra) => { if (!cond) ok = false; console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + (extra == null ? '' : extra))); };
const near = (a, b, tol) => a != null && Math.abs(a - b) <= Math.abs(b) * tol;

const calls = { gear: [], therm: [] };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }); res.end(JSON.stringify(obj || {})); };
const SOLVERS = { solvers: [{ name: 'gear_pair_iso6336', domain: 'machine_elements', fidelity: 'L0', fidelity_meaning: 'screening, closed-form ISO 6336',
  summary: 'Bending and contact safety of one gear pair (ISO 6336).', method: 'ISO 6336 method B', benchmarks: [{ id: 'iso6336-a' }],
  schema: { torque_nm: { unit: 'N·m', required: true, desc: 'torque on the pinion' }, speed_rpm: { unit: 'rpm', required: true }, module_mm: { unit: 'mm' } },
  example: { torque_nm: 100, speed_rpm: 1500 } }] };
const server = createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = req.url.split('?')[0], j = body ? JSON.parse(body) : {};
    if (req.method === 'GET' && url === '/solvers') return send(res, 200, SOLVERS);
    if (req.method === 'POST' && url === '/solve/gear_pair_iso6336') { calls.gear.push(j); return send(res, 200, { ok: true, outputs: { sf_bending: 1.85, sf_contact: 1.23, torque_nm: 100 }, checks: [{ name: 'SF contact', value: 1.23, limit: 1.0, pass: true }], method: 'ISO 6336 method B', fidelity: 'L0', solver_version: '0.40.0', warnings: [] }); }
    if (req.method === 'POST' && url === '/solve/thermal_lumped') { calls.therm.push(j); return send(res, 200, { ok: true, outputs: { surface_temp_c: 62.4, heat_flow_w: 100 }, method: 'lumped 1D wall', fidelity: 'L0', solver_version: '0.40.0', warnings: ['lumped wall model: no in-plane conduction'], not_checked: ['3D temperature field'] }); }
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
await page.waitForSelector('#calc_torque_nm', { timeout: 15000 });
await page.locator('#calc_torque_nm').fill('100');
await page.locator('#calc_speed_rpm').fill('1500');
await page.getByRole('button', { name: 'Solve' }).click();
await page.waitForSelector('#gearSf', { timeout: 20000 });
const gear = await page.evaluate(() => ({ sf: document.querySelector('#gearSf').textContent.replace(/\s+/g, ' '), table: document.querySelector('#calcdlg').textContent.replace(/\s+/g, ' ') }));
check('Gear Rating posts one gear pair to gear_pair_iso6336', calls.gear.length === 1 && calls.gear[0].torque_nm === 100 && calls.gear[0].speed_rpm === 1500, JSON.stringify(calls.gear));
check('SF bending and SF contact are named with the solver numbers', /SF bending: 1\.85/.test(gear.sf) && /SF contact: 1\.23/.test(gear.sf), gear.sf);
check('the source and fidelity L0 are shown with them', /ISO 6336 method B/.test(gear.sf) && /L0/.test(gear.sf), gear.sf);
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
const head = await page.evaluate(() => ({ label: document.querySelector('#thermLabel').textContent.replace(/\s+/g, ' '), text: document.querySelector('#thermdlg').textContent.replace(/\s+/g, ' ') }));
check('the label says lumped / 1D, not 3D FEA', /lumped \/ 1D, not 3D FEA/.test(head.label), head.label);
check('area and thickness are the kernel measurements, shown', /wetted area 6,?800\.0 mm²/.test(head.text) && /thickness 10\.00 mm/.test(head.text), head.text.slice(0, 400));
await page.locator('#thermAmb').fill('25');
await page.locator('#thermHeat').fill('100');
await page.locator('#thermSolve').click();
await page.waitForSelector('#thermTable', { timeout: 20000 });
const t1 = calls.therm[0] || {};
check('the body carries the measured area and thickness', near(t1.area_mm2, 6800, 0.01) && near(t1.thickness_mm, 10, 0.01), JSON.stringify(t1));
check('h comes from the solver table by default (air_natural)', t1.h_option === 'air_natural' && t1.h_w_m2k == null, JSON.stringify(t1));
check('the solver warnings are shown, not hidden', await page.evaluate(() => /no in-plane conduction/.test(document.querySelector('#thermdlg').textContent)));
check('the result table carries the solver temperature', await page.evaluate(() => /surface temp c/.test(document.querySelector('#thermdlg').textContent.toLowerCase())));

await page.selectOption('#thermMode', 'typed');
await page.locator('#thermH').fill('12');
await page.locator('#thermSolve').click();
await page.waitForFunction(() => window.__idris && true);
for (let i = 0; i < 30 && calls.therm.length < 2; i++) await page.waitForTimeout(150);
const t2 = calls.therm[1] || {};
check('typed h goes to the solver as h_w_m2k, without a table choice', near(t2.h_w_m2k, 12, 0.001) && t2.h_option == null, JSON.stringify(t2));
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
  const r = await page.evaluate(() => ({ text: document.querySelector('#ribpop').textContent.replace(/\s+/g, ' '), aria: [...document.querySelectorAll('#xrib .xr-t')].find((b) => b.textContent.trim() === 'Thermal (3D)' || b.getAttribute('aria-disabled') === 'true') }));
  const greyOk = await page.evaluate((name) => { const b = [...document.querySelectorAll('#xrib .xr-t')].find((x) => x.textContent.trim() === name); return b && b.getAttribute('aria-disabled') === 'true'; }, n);
  check(`${n} is grey and its reason is the FEA worker, word for word`, greyOk && /needs the FEA worker \(CalculiX\), not deployed yet/.test(r.text), (r.text || '').slice(0, 220));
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
