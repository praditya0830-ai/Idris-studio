/* S25: a strength result that no longer matches the part is shown as out of date, not as a pass.
 *
 * The rule is lifted out of index.html and run here:
 *   * no result → none;
 *   * same geometry and same load case → fresh;
 *   * geometry changed → stale, reason geometry;
 *   * only the loads changed → stale, reason loads;
 *   * a record written before the load case was stored is still fresh on the same geometry;
 *   * the age shown for a result is readable, and absent when there is no time.
 *
 *   node tests/s25-stale-checks.test.mjs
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
const line = (start) => {
  const i = html.indexOf(start);
  if (i < 0) throw new Error('not found: ' + start);
  return html.slice(i, html.indexOf('\n', i));
};
const src = [line('const feaKey = '), line('const feaLoadKey = '), grab('function feaResultState('), line('const feaAgeText = '),
  'return { feaKey, feaLoadKey, feaResultState, feaAgeText };'].join('\n');
const { feaKey, feaLoadKey, feaResultState, feaAgeText } = new Function(src + '\n//# sourceURL=s25.js')();

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what || 'value'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

const part = () => ({ features: [{ type: 'shape', p: { kind: 'cyl', d: 20, h: 12 }, off: 0 }],
  fea: { supports: [{ face: 1 }], loads: [{ face: 2, fx: 0, fy: 0, fz: -500 }], sf: 2 } });
const solved = (p, extra) => Object.assign(p.fea, { last: { sf: 2.35, p995: 110, vmax: 160, dmax: 0.21, df: 2, key: feaKey(p), label: 'screening',
  at: Date.now(), secs: 4.2, src: 'POST /part-check', loads: feaLoadKey(p.fea), ...(extra || {}) } });

check('no solver result → none', () => {
  eq(feaResultState(part()).state, 'none');
});

check('same geometry and same loads → fresh', () => {
  const p = part(); solved(p);
  const r = feaResultState(p);
  eq(r.state, 'fresh'); eq(r.secs, 4.2); ok(r.at > 0, 'time kept');
});

check('geometry changed → stale, and says it was the geometry', () => {
  const p = part(); solved(p);
  p.features[0].p.h = 20;
  const r = feaResultState(p);
  eq(r.state, 'stale'); eq(r.reason, 'geometry');
});

check('only the loads changed → stale, and says it was the loads', () => {
  const p = part(); solved(p);
  p.fea.loads[0].fz = -900;
  const r = feaResultState(p);
  eq(r.state, 'stale'); eq(r.reason, 'loads');
});

check('a support removed → stale through the load case', () => {
  const p = part(); solved(p);
  p.fea.supports = [];
  eq(feaResultState(p).state, 'stale');
});

check('a record from before the load case was stored stays fresh on the same geometry', () => {
  const p = part(); solved(p, { loads: undefined });
  eq(feaResultState(p).state, 'fresh');
});

check('a generated part uses its code and parameters as the geometry key', () => {
  const p = { gen: { code: 'x', params: [{ v: 10 }, { v: 20 }] }, fea: { supports: [], loads: [{ fx: 1, fy: 0, fz: 0 }] } };
  solved(p);
  eq(feaResultState(p).state, 'fresh');
  p.gen.params[1].v = 30;
  eq(feaResultState(p).state, 'stale');
  eq(feaResultState(p).reason, 'geometry');
});

check('the age of a result is readable', () => {
  eq(feaAgeText(null), null);
  eq(feaAgeText(1000, 1000 + 45 * 1000), '45 s');
  eq(feaAgeText(1000, 1000 + 300 * 1000), '5 min');
  eq(feaAgeText(1000, 1000 + 7200 * 1000), '2.0 h');
});

check('the stale result is written with where and when it came from', () => {
  /* the writer in feaGo must store the load case, endpoint and time, otherwise freshness cannot be judged */
  const i = html.indexOf("s.last = { sf: out.sf");
  const block = html.slice(i, i + 420);
  ok(/at: Date\.now\(\)/.test(block), 'no timestamp');
  ok(/secs/.test(block), 'no duration');
  ok(/src: 'POST \/part-check'/.test(block), 'no endpoint');
  ok(/loads: feaLoadKey\(s\)/.test(block), 'no load case');
});

check('an out-of-date result is shown as a note, never as a pass', () => {
  ok(/fr\.state === 'stale'/.test(html), 'no stale branch in the checks');
  ok(/out of date/.test(html) && /basi/.test(html), 'the stale branch does not say it in both languages');
});

check('the Checks bar under the viewport reads the same state, and names the age', () => {
  ok(/const st2 = feaResultState\(p\)/.test(html), 'the Checks bar does not check freshness');
  ok(/Strength — out of date/.test(html) && /Kekuatan — basi/.test(html), 'the bar has no stale wording');
  ok(/SF \$\{f\(l\.sf, 2\)\} vs \$\{l\.df\}/.test(html), 'the fresh result is not shown in the bar');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exitCode = 1;
