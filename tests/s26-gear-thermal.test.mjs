/* S26 (brief 27 Nov, part 3): Gear Rating and Thermal, checked against the solver's real schemas.
 *
 *   * Gear Rating opens the one-pair calculation (gear_pair_iso6336). Its answer nests numbers under
 *     `contact`, so the page flattens the answer and names S_H1 / S_H2 (the pitting safety factors), the
 *     method, fidelity L0 and the solver's limits. That solver does not do tooth-root bending, and the page
 *     says so instead of showing a bending factor nobody computed.
 *   * Thermal of an open part sends exactly what solvers/thermal_lumped.py asks for: thickness_mm and
 *     surface_area_m2 from the kernel, k_W_mK, T_hot_C, T_cold_C, and per side either h_<side>_W_m2K or a
 *     correlation_<side> from the solver's four-row Incropera table. The answer is labelled
 *     "lumped / 1D, not 3D FEA" and its warnings and not_checked list are shown.
 *   * Thermal (3D), Topology Optimisation and Drop Test stay grey with the FEA-worker reason.
 *
 *   node tests/s26-gear-thermal.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

let pass = 0; const fails = [];
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } }
const ok = (c, m) => { if (!c) throw new Error(m || 'expected true'); };

const tAt = html.indexOf('const T = (n, ic, st');
const tEnd = html.indexOf('const RIB_ALL = ', tAt);
const { RIBBON } = new Function(`${html.slice(tAt, tEnd)}\nreturn { RIBBON };`)();
const all = RIBBON.flatMap(([tab, , , groups]) => groups.flatMap(([, list]) => list.map((t) => ({ ...t, tab }))));
const after = html.slice(tEnd);
for (const m of after.matchAll(/\n\s*set\('([^']+)',\s*'([^']+)',\s*'([^']+)'/g)) {
  const [, key, st, act] = m; const [tab, name] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const t = all.find((x) => x.tab === tab && x.n === name);
  if (t) { t.st = st; t.act = act; }
}
const tool = (n) => all.find((t) => t.n === n);
const FEA = 'needs the FEA worker (CalculiX), not deployed yet';
const fnBody = (name) => { const i = html.indexOf('function ' + name + '('); return i < 0 ? '' : html.slice(i, html.indexOf('\n}\n', i)); };
const calcFlat = (() => { const m = /const calcFlat = \(obj, prefix\) => \{[\s\S]*?\n\};/.exec(html); return m ? new Function(m[0] + '\nreturn calcFlat;')() : null; })();

check('calcFlat turns a nested solver answer into named rows', () => {
  ok(calcFlat, 'calcFlat is missing');
  const rows = calcFlat({ contact: { S_H1: 1.03, S_H2: 1.09 }, factors: { Z_H: 2.39 }, method: 'x', warnings: ['a'] });
  ok(rows.some(([k, v]) => k === 'contact.S_H1' && v === 1.03), JSON.stringify(rows));
  ok(rows.some(([k, v]) => k === 'factors.Z_H'), 'nested numbers must keep their path');
  ok(!rows.some(([k]) => k === 'warnings'), 'arrays are handled as warnings, not rows');
});
check('Gear Rating opens the one pair calculation and names its two pitting factors', () => {
  const t = tool('Gear Rating ISO 6336');
  ok(t && t.st === 'on' && t.act === 'gearCalc');
  ok(/calculatorsTool\('gear_pair_iso6336'\)/.test(html), 'gearCalc is not wired to gear_pair_iso6336');
  ok(/id: 'gearSf'/.test(html), 'no gear summary block');
  ok(/S_H1/.test(html) && /S_H2/.test(html), 'the two safety factors are not named');
  ok(html.includes('bending\\.pinion') && /SF bending, pinion \(S_F\)/.test(html), 'bending must be shown when the solver returns it');
  ok(/not returned: give sigma_Flim1/.test(html), 'without a bending allowable the page must say so, not invent one');
});
check('Thermal sends the schema solvers/thermal_lumped.py declares', () => {
  const t = tool('Thermal');
  ok(t && t.act === 'thermalAny');
  const body = fnBody('thermalPartTool');
  for (const k of ['thickness_mm:', 'surface_area_m2:', 'k_W_mK:', 'T_hot_C:', 'T_cold_C:']) ok(body.includes(k), 'the body is missing ' + k);
  ok(/h_\$\{side\}_W_m2K/.test(body), 'typed h must go as h_<side>_W_m2K');
  ok(/correlation_\$\{side\}/.test(body), 'a table h must go as correlation_<side>');
  ok(!/area_mm2|ambient_c|heat_w|h_option/.test(body), 'the old made-up body keys are still there');
  ok(/apiJSON\('\/solve\/thermal_lumped', body, 60000\)/.test(body), 'thermal_lumped is not called');
});
check('area and thickness come from the kernel, in the units the solver wants', () => {
  const body = fnBody('thermalPartTool');
  ok(/const areaMm2 = \+partInfo\.area, thick = Math\.min\(\.\.\.partInfo\.size\), areaM2 = areaMm2 \/ 1e6/.test(body), 'kernel area/thickness are not used');
  ok(/surface_area_m2: \+areaM2\.toFixed\(9\)/.test(body), 'the area is not converted to m²');
  ok(!/id: 'thermArea'|id: 'thermThick'/.test(html), 'area/thickness must not be typed by the engineer');
});
check('h is typed or one of the solver’s four named correlations, per side', () => {
  for (const k of ['air_natural', 'liquid_natural', 'air_forced', 'liquid_forced']) ok(html.includes(`['${k}'`), 'missing ' + k);
  const body = fnBody('thermSide');
  ok(/therm_\$\{which\}_mode/.test(body) && /therm_\$\{which\}_h/.test(body) && /therm_\$\{which\}_tab/.test(body), 'a side has no mode/h/table controls');
  ok(/function thermSide\(which, label\)/.test(html), 'the two sides are not built from one function');
  ok(/const sHot = thermSide\('hot'/.test(html) && /sCold = thermSide\('cold'/.test(html), 'both sides must be asked');
});
check('the answer is labelled lumped / 1D, not 3D FEA, with warnings and not_checked', () => {
  ok(/const THERMAL_LABEL = 'lumped \/ 1D, not 3D FEA'/.test(html), 'the label is not the required sentence');
  ok(/id: 'thermLabel'/.test(html), 'the label is not shown in the dialog');
  ok(/not_checked \|\| o\.not_checked/.test(html), 'the solver not_checked list is not shown');
});
check('the three tools that need the FEA worker stay grey with the required sentence', () => {
  ok(new RegExp(`const FEA_WHY = '${FEA.replace(/[()]/g, '\\$&')}'`).test(html), 'the reason is not in the page word for word');
  for (const n of ['Thermal (3D)', 'Topology Optimisation', 'Drop Test']) {
    const t = tool(n); ok(t, n + ' is not in the ribbon');
    ok(new RegExp(`T\\('${n.replace(/[()]/g, '\\$&')}', '[a-z]+', 'no'`).test(html), `${n} is not a literal 'no' tool`);
  }
});
check('Thermal no longer opens the old wall calculator', () => {
  ok(!/calculatorsTool\('thermal_slab'\)/.test(html), 'Thermal still opens thermal_slab');
  ok(/sim:Thermal', 'on', 'thermalAny'/.test(html), 'Thermal is not overridden to thermalAny');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
