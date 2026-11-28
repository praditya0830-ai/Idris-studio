/* S27 (brief 27 Nov, part 4): the names in the ribbon say what the button really does.
 *
 *   * the tool that ran a 1D pipe calculation is called "Pipe Flow (1D)", not "CFD";
 *   * "CFD (3D)" exists, is grey, and gives its own reason;
 *   * every override set('tab:Name', ...) points at a tool that exists: a rename that leaves a dead key would
 *     silently drop the override, which is how a button ends up doing something other than its name.
 *
 *   node tests/s27-honest-labels.test.mjs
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
const allSets = [...after.matchAll(/\n\s*set\('([^']+)',\s*'([^']+)',\s*'([^']+)'/g)].map((m) => [m[1], m[2], m[3]]);
/* only "tab:Name" keys address the ribbon; the colonless ones belong to the older command map */
const sets = allSets.filter(([k]) => k.includes(':'));
for (const [key, st, act] of sets) {
  const [tab, name] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  const t = all.find((x) => x.tab === tab && x.n === name);
  if (t) { t.st = st; t.act = act; }
}
const renamed = [...after.matchAll(/\bt\.n = '([^']+)'/g)].map((m) => m[1]);

check('the pipe calculation is named Pipe Flow (1D), and the old CFD name is the alias', () => {
  const t = all.find((x) => x.act === 'pipeFlow');
  ok(t, 'no tool routes pipeFlow');
  ok(/t\.n = 'Pipe Flow \(1D\)'/.test(html), 'the rename is not in the page');
  ok(t.n === 'CFD', 'the literal tool is still called CFD before the rename: ' + t.n);
  ok(!all.some((x) => x.n === 'Pipe Flow (1D)' && x.st === 'on'), 'a tool in the ribbon already carries the new name, so the rename would double it');
  ok(/t\.aka = 'CFD, Flow Simulation, pressure drop'/.test(html), 'the old name is not kept as an alias');
});
check('CFD (3D) is a separate grey tool with its own reason', () => {
  const t = all.find((x) => x.n === 'CFD (3D)');
  ok(t, 'CFD (3D) is not in the ribbon');
  ok(t.st === 'no', 'CFD (3D) is ' + t.st);
  ok(!t.act, 'CFD (3D) must not have an action');
  ok(/needs the 3D flow worker, not deployed yet/.test(html), 'CFD (3D) has no reason');
});
check('every set() override points at a tool that exists', () => {
  const keys = new Set(all.map((t) => `${t.tab}:${t.n}`));
  const dead = sets.map(([k]) => k).filter((k) => !keys.has(k));
  ok(!dead.length, 'dead set() keys: ' + dead.join(', '));
  ok(sets.length >= 8, 'only ' + sets.length + ' ribbon overrides found; the audit is not reading them all');
});
check('every rename is listed here, so the PR body can list it too', () => {
  const want = ['Pipe Flow (1D)'];
  for (const n of want) ok(renamed.includes(n), 'rename to ' + n + ' is missing; found: ' + renamed.join(', '));
  ok(!/\bt\.n = 'CFD'\b/.test(html), 'something still renames a tool to CFD');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
