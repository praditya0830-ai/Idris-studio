// Review item B in the Studio: a grade the engine knows by its standard name is shown as that grade, and a
// material neither table knows is shown as unknown - never as S235 or aluminium - with its mass left empty.
// Run: node --test tests/*.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function helpers() {
  const start = html.indexOf('const PMAT_ALIAS = ');
  const endMark = 'function pmatOptions()';
  const end = html.indexOf(endMark, start);
  assert.ok(start > 0 && end > start, 'the material helpers are in index.html');
  const src = html.slice(start, end) + html.slice(html.indexOf(endMark, start)).split('\n')[0];
  const PMAT = { aluminium: ['Aluminium 6061-T6', 2.7], steel: ['Structural steel S235', 7.85],
    stainless: ['Stainless 304 (annealed)', 8.0], titanium: ['Titanium Ti-6Al-4V', 4.43],
    brass: ['Brass CW614N', 8.47], pla: ['PLA (FDM, 100 % infill)', 1.24], abs: ['ABS (FDM, 100 % infill)', 1.05],
    nylon: ['Nylon PA12 (SLS/FDM)', 1.01], en_aw_6082_t6: ['EN AW-6082 T6 (AlMgSi1 F31)', 2.71], c45: ['C45 (1.0503)', 7.85], '42crmo4': ['42CrMo4 (1.7225, AISI 4140) +QT assumed', 7.85], bronze_cusn8: ['Bronze CuSn8 (CW453K) R450 assumed', 8.79] };
  const PMAT_SRC = { aluminium: 'ASM Handbook Vol. 2: 6061-T6', steel: 'EN 10025-2 S235JR' };
  const L = (en) => en;
  return new Function('L', 'PMAT', 'PMAT_SRC', `${src}; return { pmatKey, pmatName, pmatRho, pmatSrc, pmatOptions };`)(L, PMAT, PMAT_SRC);
}

test('a grade is shown as the grade the engineer wrote', () => {
  const { pmatName } = helpers();
  assert.match(pmatName('X5CrNi18-10'), /X5CrNi18-10/);
  assert.match(pmatName('42CrMo4'), /42CrMo4/);
  assert.match(pmatName('AlMgSi1 F31'), /AlMgSi1 F31/);
  assert.match(pmatName('S355J0'), /S355J0/);
  assert.ok(!/aluminium/i.test(pmatName('42CrMo4')), 'a steel grade is never labelled aluminium');
});

test('an unknown material is said to be unknown', () => {
  const { pmatName, pmatRho, pmatKey } = helpers();
  assert.equal(pmatKey('Unobtainium X9'), null);
  assert.match(pmatName('Unobtainium X9'), /unknown material \(Unobtainium X9\)/);
  assert.equal(pmatRho('Unobtainium X9'), null, 'no other material density is used');
});

test('the six grades Arya named are in the alias table with a source', () => {
  for (const name of ['X5CrNi18-10', '1.4301', '42CrMo4', '1.7225', 'AlMgSi1 F31', 'EN AW-6082 T6',
    'S235JRG1', 'S355J0']) {
    assert.match(html, new RegExp(`'${name.replace(/[-]/g, '\\-')}'`), name);
  }
  assert.match(html, /EN ISO 683-2/, '42CrMo4 names its standard');
  assert.match(html, /EN 573-3/, 'AlMgSi1 F31 names its standard');
  assert.match(html, /EN 10025-2/, 'the S grades name their standard');
});

test('no code path swaps an unknown material for aluminium or S235', () => {
  assert.ok(!/PMAT\[[^\]]*\]\s*\|\|\s*PMAT\.aluminium/.test(html), 'no `|| PMAT.aluminium` fallback is left');
  assert.ok(!/material:\s*PMAT\[cad\.material\]\s*\?\s*cad\.material\s*:\s*'aluminium'/.test(html),
    'an imported cad keeps the material it named');
  assert.match(html, /material: cad\.material \|\| 'aluminium'/);
  assert.match(html, /function genMass\(p, r\) \{ const rho = pmatRho\(p\.material\)/);
});

test('the material select offers the aliases next to the families', () => {
  const { pmatOptions } = helpers();
  const labels = pmatOptions().map(([k, label]) => `${k} ${label}`);
  assert.ok(labels.some((x) => x.startsWith('X5CrNi18-10 ') && /stainless/i.test(x)));
  assert.ok(labels.some((x) => x.startsWith('S355J0 ')), 'S355J0 can be chosen by its own name');
});
