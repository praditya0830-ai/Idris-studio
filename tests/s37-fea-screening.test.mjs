/* S37: a screening Part Stress result is never green, and a legend never claims a percentile it does not have.
 *
 * The rules are lifted out of index.html and run here, so the test judges the code the browser runs:
 *   * a result with screening: true is a warn dot, whatever its safety factor says;
 *   * a result with screening: false and SF >= design factor is green; below it, red;
 *   * a result with no screening flag (an old saved result) is screening;
 *   * the legend top is the 99.5th percentile only when one exists, and the top tick is "≥" only then;
 *   * what the answer says it was solved with (solver, element type, count, material) is read from the answer.
 *
 *   node tests/s37-fea-screening.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const grab = (start) => {
  const i = html.indexOf(start);
  if (i < 0) throw new Error('not found: ' + start);
  const j = html.indexOf('\n}\n', i);
  return html.slice(i, j + 3);
};
const src = ['const L = (en) => en;', grab('function feaScreenState('), grab('function feaLegendModel('),
  grab('function feaProvenance('), 'return { feaScreenState, feaLegendModel, feaProvenance };'].join('\n');
const { feaScreenState, feaLegendModel, feaProvenance } = new Function(src + '\n//# sourceURL=s37.js')();

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what || 'value'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

check('a screening result is a warn dot even with a large safety factor', () => {
  const s = feaScreenState({ sf: 4.79, df: 2, screening: true });
  eq(s.dot, 'warn', 'dot'); eq(s.screening, true, 'screening'); eq(s.key, 'screening', 'key');
});

check('a converged result at or above the design factor is green', () => {
  const s = feaScreenState({ sf: 4.79, df: 2, screening: false });
  eq(s.dot, 'ok', 'dot'); eq(s.key, 'pass', 'key');
});

check('a converged result below the design factor is red', () => {
  const s = feaScreenState({ sf: 1.2, df: 2, screening: false });
  eq(s.dot, 'bad', 'dot'); eq(s.key, 'fail', 'key');
});

check('an old result with no screening flag is screening, not a pass', () => {
  const s = feaScreenState({ sf: 4.79, df: 2 });
  eq(s.screening, true, 'screening'); eq(s.dot, 'warn', 'dot');
});

check('a result with no safety factor has no colour claim and is never green', () => {
  const s = feaScreenState({ sf: null, df: 2, screening: false });
  eq(s.dot, 'warn', 'dot'); eq(s.key, 'none', 'key');
});

check('a percentile sets the legend top and the "≥" tick', () => {
  const l = feaLegendModel({ p995: 110, vmax: 160 });
  eq(l.top, 110, 'top'); eq(l.percentile, true, 'percentile'); eq(l.prefix, '≥ ', 'prefix');
});

check('no percentile: the legend top is the max, with no "≥" and no percentile note', () => {
  const l = feaLegendModel({ p995: null, vmax: 160 });
  eq(l.top, 160, 'top'); eq(l.percentile, false, 'percentile'); eq(l.prefix, '', 'prefix');
});

check('what the answer says it was solved with is read from the answer', () => {
  const p = feaProvenance({ solver: 'fea_part_3d 0.1.0', mesh: { element_type: 'C3D10', elements: 1200, nodes: 2400 } },
    { name: 'S235', E_mpa: 210000, nu: 0.3, yield_mpa: 235 });
  ok(/fea_part_3d 0\.1\.0/.test(p.solver), 'solver: ' + p.solver);
  ok(/C3D10/.test(p.solver) && /1,200/.test(p.solver) && /2,400/.test(p.solver), 'mesh: ' + p.solver);
  ok(/E 210,000 MPa/.test(p.material) && /ν 0\.3/.test(p.material) && /235 MPa/.test(p.material), 'material: ' + p.material);
  eq(p.name, 'S235', 'name');
  /* a worker's version block, when that is all the answer carries */
  ok(/CalculiX 2\.20/.test(feaProvenance({ solver: { ccx: '2.20', gmsh: '4.13.1' }, mesh: {} }, {}).solver), 'worker versions');
});

check('the bottom bar reads that rule and writes the screening reason in the title', () => {
  ok(/const ss = feaScreenState\(l\)/.test(html), 'the bar does not use feaScreenState');
  ok(/screening \(not converged\)/.test(html) && /screening \(belum konvergen\)/.test(html), 'the bar has no screening wording');
  ok(/class: 'cdot ' \+ ss\.dot/.test(html), 'the bar does not paint the dot from the state');
  ok(!/class: 'cdot ' \+ \(l\.sf != null && l\.sf >= l\.df \? 'ok' : 'bad'\)/.test(html), 'the bar still paints green from the SF alone');
});

check('the Part Stress panel names SCREENING next to the SF, with the reason', () => {
  ok(/SCREENING — not converged, not a decision number/.test(html), 'no English SCREENING label');
  ok(/SCREENING — belum konvergen, bukan angka keputusan/.test(html), 'no Indonesian SCREENING label');
  ok(/reason: \$\{o\.screeningReason\}/.test(html) && /alasan: \$\{o\.screeningReason\}/.test(html), 'the reason is not shown');
  ok(/li\('ok', L\('Solved with'/.test(html), 'the solver and material line is missing');
});

check('the legend note is written only when a percentile exists', () => {
  ok(/if \(lm\.percentile\) lg\.append/.test(html), 'the percentile note is not guarded');
  ok(!/if \(out\.p995\) lg\.append/.test(html), 'the old guard is still there');
});

check('DFM says "1 check", not "1 checks"', () => {
  ok(/n === 1 \? 'check' : 'checks'/.test(html), 'the check count is not singular in English');
  ok(/DFM: \$\{n\} \$\{n === 1 \? 'check' : 'checks'\}/.test(html), 'the badge does not use it');
});

check('lost face picks live on the part, and an empty face is lost, not sent', () => {
  ok(!/let feaLost = null/.test(html), 'feaLost is still one variable for every part');
  ok(/p && p\.fea && p\.fea\.lost/.test(html), 'the notice does not read p.fea.lost');
  ok(/if \(deadS \|\| deadL\)/.test(html), 'a pick with no face is not treated as lost');
  ok(/if \(!pts\.length\) return null/.test(html), 'a face with no triangles still builds a box');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exitCode = 1;
