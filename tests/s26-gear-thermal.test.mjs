/* S26 (brief 27 Nov, part 3): Gear Rating and Thermal, checked as the page ships them.
 *
 *   * Gear Rating opens the solver calculator for ONE gear pair (POST /solve/gear_pair_iso6336), and the
 *     result names SF bending and SF contact, its source and the solver's fidelity (L0);
 *   * Thermal of an open part goes to POST /solve/thermal_lumped with the area and thickness the kernel
 *     measured, and h either typed by the engineer or picked from the solver's table
 *     (air_natural / liquid_natural / air_forced / liquid_forced);
 *   * the result is labelled "lumped / 1D, not 3D FEA" and the solver's warnings are shown;
 *   * Thermal (3D), Topology Optimisation and Drop Test stay grey with the FEA-worker reason, word for word.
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

/* the ribbon as the page has it: literal + set() overrides */
const tAt = html.indexOf('const T = (n, ic, st');
const tEnd = html.indexOf('const RIB_ALL = ', tAt);
const { RIBBON } = new Function(`${html.slice(tAt, tEnd)}\nreturn { RIBBON };`)();
const all = RIBBON.flatMap(([tab, , , groups]) => groups.flatMap(([, list]) => list.map((t) => ({ ...t, tab }))));
const after = html.slice(tEnd);
for (const m of after.matchAll(/\n\s*set\('([^']+)',\s*'([^']+)',\s*'([^']+)'/g)) {
  const [, key, st, act] = m; const [tab, name] = key.includes(':') ? [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)] : [null, key];
  const t = tab ? all.find((x) => x.tab === tab && x.n === name) : all.find((x) => x.n === name);
  if (t) { t.st = st; t.act = act; }
}
const tool = (n) => all.find((t) => t.n === n);
const FEA = 'needs the FEA worker (CalculiX), not deployed yet';

check('Gear Rating opens the one gear-pair calculation and nothing else', () => {
  const t = tool('Gear Rating ISO 6336');
  ok(t && t.st === 'on' && t.act === 'gearCalc');
  ok(/if \(a === 'gearCalc'\) return calculatorsTool\('gear_pair_iso6336'\)/.test(html), 'gearCalc is not wired to gear_pair_iso6336');
});
check('the gear result names SF bending and SF contact with source and fidelity', () => {
  ok(/id: 'gearSf'/.test(html), 'no gear summary block');
  ok(/L\('SF bending', 'SF bending'\)/.test(html) && /L\('SF contact', 'SF kontak'\)/.test(html), 'the two factors are not named');
  ok(/not returned by the solver/.test(html), 'a missing factor must say so instead of showing a number');
  ok(/d\.fidelity \|\| cat\.fidelity/.test(html), 'the fidelity is not read from the answer or the catalogue');
  ok(/L\('Source', 'Sumber'\)/.test(html), 'the source line is missing');
  ok(/ISO 6336/.test(html), 'ISO 6336 is not named anywhere');
});
check('Thermal of a part is wired to POST /solve/thermal_lumped', () => {
  ok(/if \(a === 'thermalAny'\) \{ if \(state\.part\) return thermalPartTool\(\)/.test(html), 'the Thermal door does not route a part to the lumped tool');
  ok(/apiJSON\('\/solve\/thermal_lumped', body, 60000\)/.test(html), 'thermal_lumped is not called');
  ok(/function thermalPartTool\(\)/.test(html));
  ok(/const THERMAL_LABEL = 'lumped \/ 1D, not 3D FEA'/.test(html), 'the label is not the required sentence');
  ok(/id: 'thermLabel'/.test(html), 'the label is not shown in the dialog');
});
check('area and thickness come from the kernel, not from a field', () => {
  ok(/const area = \+partInfo\.area, thick = Math\.min\(\.\.\.partInfo\.size\)/.test(html), 'the kernel measurements are not used');
  ok(/area_mm2: \+area\.toFixed\(3\), thickness_mm: \+thick\.toFixed\(3\)/.test(html), 'the body does not send the measured area/thickness');
  ok(!/id: 'thermArea'|id: 'thermThick'/.test(html), 'area/thickness must not be typed by the engineer');
});
check('h is either typed or one of the four solver table choices', () => {
  const opts = ['air_natural', 'liquid_natural', 'air_forced', 'liquid_forced'];
  for (const o of opts) ok(new RegExp(`\\['${o}'`).test(html), `table choice ${o} is missing`);
  ok(/h_option: hsel\.value/.test(html) && /h_w_m2k: \+hin\.value/.test(html), 'the body does not switch between table and typed h');
  ok(/if \(mode\.value === 'typed' && !\(\+hin\.value > 0\)\)/.test(html), 'typed h is not required when chosen');
});
check('the three tools that need the FEA worker stay grey with the required sentence', () => {
  ok(/const FEA_WHY = 'needs the FEA worker \(CalculiX\), not deployed yet'/.test(html), 'the reason is not in the page word for word');
  for (const n of ['Thermal (3D)', 'Topology Optimisation', 'Drop Test']) {
    const t = tool(n); ok(t, n + ' is not in the ribbon');
    ok(t.ic !== 'on', '');
    const lit = new RegExp(`T\\('${n.replace(/[()]/g, '\\$&')}', '[a-z]+', 'no'`).test(html);
    ok(lit, `${n} is not a literal 'no' tool`);
  }
  ok(/for \(const n of \['Thermal \(3D\)', 'Topology Optimisation', 'Drop Test'\]\)/.test(html), 'the shared reason is not applied to all three');
});
check('the gear pairs and the thermal part do not reuse the gearbox thermal', () => {
  ok(!/calculatorsTool\('thermal_slab'\)/.test(html), 'Thermal still opens the wall calculator');
  ok(/sim:Thermal', 'on', 'thermalAny'/.test(html), 'Thermal is not overridden to thermalAny');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
