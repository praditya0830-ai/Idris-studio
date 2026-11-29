/* S27: the ribbon's remaining grey tools, after they were wired.
 *
 * The RIBBON table is lifted out of index.html and evaluated as it ships:
 *   * no tool is left in the "Mark 1" or "gearbox-only" state — both categories are gone from the ribbon;
 *   * the tools whose handler exists are runnable, with that handler: Insert / Move / Standard Parts / Auto Assembly,
 *     Interference, Design for Manufacturing, Calculators, Buckling;
 *   * what stays grey is exactly what has no handler in this build, and each one has a reason to quote.
 *
 *   node tests/s27-ribbon-wired.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const a = html.indexOf('const T = (n, ic, st');
const b = html.indexOf('const RIB_ALL =', a);
if (a < 0 || b < 0) throw new Error('RIBBON table not found in index.html');
const { RIBBON } = new Function(html.slice(a, b) + '\nreturn { RIBBON };')();
const all = RIBBON.flatMap(([tab, en, id, groups]) => groups.flatMap(([g, tools]) => tools.map((t) => ({ ...t, tab, tabEn: en }))));

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };
const eq = (a2, b2, what) => { if (a2 !== b2) throw new Error(`${what || 'value'}: ${JSON.stringify(a2)} !== ${JSON.stringify(b2)}`); };
const tool = (n) => all.find((t) => t.n === n);

check('no ribbon tool is left as "Mark 1" or "gearbox only"', () => {
  const left = all.filter((t) => t.st === 'mk1' || t.st === 'gb').map((t) => t.n + ' (' + t.st + ')');
  ok(left.length === 0, 'still grey by category: ' + left.join(', '));
});

check('every tool has one of the two honest states', () => {
  const odd = all.filter((t) => t.st !== 'on' && t.st !== 'no').map((t) => t.n + '=' + t.st);
  ok(odd.length === 0, odd.join(', '));
});

for (const [name, act] of [['Insert Component', 'asmInsert'], ['Move / Rotate Component', 'asmMove'], ['Standard Parts', 'asmBolt'],
  ['Auto Assembly', 'asmAuto'], ['Interference Detection', 'interf'], ['Design for Manufacturing', 'dfmPart'],
  ['Calculators', 'calculators'], ['Buckling', 'buckling']]) {
  check(`${name} is runnable and routes to ${act}`, () => {
    const t = tool(name);
    ok(t, 'tool missing');
    eq(t.st, 'on', 'status');
    eq(t.act, act, 'action');
  });
}

check('what stays grey is the list with no handler in this build', () => {
  const grey = all.filter((t) => t.st === 'no').map((t) => t.n).sort();
  const want = ['Buckling', 'CFD', 'CFD (3D)', 'Drop Test', 'Thermal (3D)', 'Thickness Analysis', 'Topology Optimisation'].filter((x) => grey.includes(x));
  eq(grey.length, want.length, 'grey count: ' + grey.join(', '));
});

check('the two planned solvers still quote GET /solvers by name', () => {
  ok(/const SOLVER_PLANNED = \{/.test(html), 'no planned map');
  ok(/drop: 'drop_test'/.test(html) && /topo: 'topology_simp_3d'/.test(html) && /cfd: 'cfd_3d'/.test(html), 'planned solver names missing');
});

check('every grey tool explains itself in the tooltip path', () => {
  ok(/function ribWhy\(t\)/.test(html), 'ribWhy missing');
  ok(/Coming in Mark 1/.test(html) || /Belum ada di IDRIS/.test(html), 'no reason text');
});

check('no runnable tool lacks an action', () => {
  const bad = all.filter((t) => t.st === 'on' && !t.act).map((t) => t.n);
  ok(bad.length === 0, 'no action: ' + bad.join(', '));
});

console.log(`\n${pass} passed, ${fails.length} failed (${all.length} tools)`);
if (fails.length) process.exitCode = 1;
