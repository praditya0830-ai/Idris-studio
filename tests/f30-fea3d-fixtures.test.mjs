/* F30: the 3D FEA panel against responses that really came out of the worker.
 *
 * The three files in tests/fixtures/fea3d/ are not hand-written: they were captured through the
 * engine's own /fea3d/* routes (fea3d.py) pointing at the worker running CalculiX 2.20 + gmsh 4.8.4,
 * gate on, on 2026-11-29. The static case is a 60 × 40 × 20 mm steel box, 5 mm quadratic tets,
 * 1 MPa on the free face; the thermal case is the same box, 80 °C on one face and a 10 W/m²K film
 * to 20 °C on the other.
 *
 * What this test holds:
 *   * the fixtures still have every field the panel reads, with the shape and units it assumes;
 *   * the surface arrays are consistent (one value per vertex, indices in range);
 *   * the numbers the panel will print are the numbers in the fixture;
 *   * the panel has no made-up fallback: an undeployed worker shows its reason, not numbers.
 *
 *   node tests/f30-fea3d-fixtures.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const cap = JSON.parse(readFileSync(root + 'tests/fixtures/fea3d/capabilities.json', 'utf8'));
const stat = JSON.parse(readFileSync(root + 'tests/fixtures/fea3d/static.json', 'utf8'));
const therm = JSON.parse(readFileSync(root + 'tests/fixtures/fea3d/thermal.json', 'utf8'));
const html = readFileSync(root + 'index.html', 'utf8');

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what || 'value'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const near = (a, b, tol, what) => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${what || 'value'}: ${a} vs ${b}`); };

check('capabilities: both analyses are available and validated by the gate', () => {
  eq(cap.deployed, true);
  eq(cap.analyses.static_linear.available, true); eq(cap.analyses.static_linear.validated, true);
  eq(cap.analyses.thermal_steady.available, true); eq(cap.analyses.thermal_steady.validated, true);
});

check('capabilities: the benchmarks behind that validation are named', () => {
  const names = cap.analyses.static_linear.benchmarks.map((b) => b.name);
  ok(names.includes('cantilever_tip_deflection') && names.includes('nafems_le10'), names.join(', '));
  const th = cap.analyses.thermal_steady.benchmarks.map((b) => b.name);
  ok(th.includes('wall_two_films') && th.includes('fin_rod_tip_temperature'), th.join(', '));
});

check('capabilities: what is not built says so, with a reason', () => {
  eq(cap.analyses.modal.available, false); ok(/not built/.test(cap.analyses.modal.reason), 'modal reason');
  eq(cap.analyses.cfd_3d.available, false); ok(/OpenFOAM/.test(cap.analyses.cfd_3d.reason), 'cfd reason');
});

check('static: the answer carries the fields the cards print', () => {
  eq(stat.ok, true); eq(stat.analysis, 'static_linear');
  near(stat.max_von_mises_mpa, 1.4418, 1e-3);
  near(stat.max_disp_mm, 0.000283, 1e-9);
  eq(stat.mesh.elements, 2041); eq(stat.mesh.order, 2);
  ok(stat.seconds > 0, 'seconds');
});

check('static: the surface is one value per vertex, with valid triangle indices', () => {
  const s = stat.surface, n = s.positions.length / 3;
  eq(s.von_mises.length, n, 'von Mises per vertex');
  eq(s.displacement.length, n * 3, 'displacement per coordinate');
  eq(s.indices.length % 3, 0, 'triangles');
  ok(Math.max(...s.indices) < n, 'index out of range');
  ok(n > 100, 'vertices: ' + n);
  eq(stat.surface.stride, 1, 'stride: one scalar per vertex');
});

check('static: equilibrium and safety factor are reported, not inferred', () => {
  eq(stat.equilibrium.pass, true);
  near(stat.equilibrium.error_pct, 0, 1e-6);
  near(stat.safety_factor.value, 162.985, 1e-3);
  ok(/NASA-STD-5001/.test(stat.safety_factor.method), 'method/source');
});

check('thermal: the answer carries the numbers the cards print', () => {
  eq(therm.ok, true); eq(therm.analysis, 'thermal_steady');
  near(therm.max_temperature_c, 80.0, 1e-9);
  near(therm.min_temperature_c, 79.2885, 1e-3);
  near(therm.delta_temperature_c, 0.7115, 1e-3);
  const n = therm.surface.positions.length / 3;
  eq(therm.surface.temperature.length, n, 'temperature per vertex');
  eq(therm.energy_balance.pass, true);
});

check('the panel reads exactly these fields', () => {
  for (const f of ['max_von_mises_mpa', 'max_disp_mm', 'safety_factor', 'max_temperature_c', 'min_temperature_c', 'delta_temperature_c',
    'equilibrium', 'energy_balance', 'convergence', 'not_checked', 'surface.von_mises', 'surface.temperature']) {
    ok(html.includes(f), 'index.html never reads ' + f);
  }
});

check('an undeployed worker is a reason, never made-up numbers', () => {
  ok(/out\.deployed === false/.test(html), 'the panel does not check deployed');
  ok(/out\.reason \|\| 'The FEA worker is not deployed yet\.'/.test(html), 'no reason path');
});

check('the fixtures hold no token or credential', () => {
  const raw = JSON.stringify(cap) + JSON.stringify(stat) + JSON.stringify(therm);
  ok(!/local-test-token|FEA_WORKER_TOKEN|authorization/i.test(raw), 'a credential leaked into a fixture');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exitCode = 1;
