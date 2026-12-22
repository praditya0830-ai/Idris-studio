/* Draft on inside walls (22 Dec 2026, Tim solver). Same harness as tests/features.test.mjs.
 *
 * The build function is not re-implemented here: it is lifted out of index.html
 * and run against the real OpenCascade kernel (kernel/replicad*.js), so these
 * tests exercise the code that ships in the browser.
 *
 *   node tests/features.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as R from '../kernel/replicad.js';
import ocmod from '../kernel/replicad_single.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

/* ---- lift the shipped code ------------------------------------------------ */
const START = 'async function buildPart(pArg)';
const END = '\n/* triangles \u2192 binary STL';
const a = html.indexOf(START), b = html.indexOf(END);
if (a < 0 || b < 0 || b < a) throw new Error('buildPart not found in index.html');
const src = html.slice(a, b);
const tapSrc = html.match(/const TAP = (\{[^}]*\});/);
if (!tapSrc) throw new Error('TAP table not found in index.html');

const L = (en) => en;
const f = (n, d = 0) => Number(n).toFixed(d);
const makeBuild = (TAP) => new Function('kernel', 'L', 'TAP', 'catClearance', 'state', 'f', `${src}\nreturn buildPart;`)(
  async () => R, L, TAP, async () => null, {}, f);

/* ---- kernel ----------------------------------------------------------------- */
const oc = await ocmod({ locateFile: (f2) => new URL('../kernel/' + f2, import.meta.url).href });
R.setOC(oc);
const buildPart = makeBuild(new Function('return ' + tapSrc[1])());
const vol = (s) => (s ? R.measureVolume(s) : 0);

/* ---- tiny test runner ------------------------------------------------------- */
let pass = 0; const fails = [];
function check(name, fn) { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } }
function eq(actual, expected, tol, what) {
  if (Math.abs(actual - expected) > tol) throw new Error(`${what}: ${actual} != ${expected} (±${tol})`);
}
function ok(cond, what) { if (!cond) throw new Error(what); }

/* features are plain objects, exactly what the tree stores */
let n = 0;
const F = (type, p, extra) => ({ id: 'f' + (++n), type, p, ...(extra || {}) });
const errs = (features) => features.map((x) => x.err).filter(Boolean);


const run = async (features) => { const part = { features }; const r = await buildPart(part); return { body: r.body, features }; };
const BOX = () => F('shape', { kind: 'box', L: 50, W: 30, H: 20, x: 0, y: 0, z: 0, op: 'add' });
const sideFaces = (body) => body.faces.filter((fc) => fc.geomType === 'PLANE').map((fc) => fc.normalAt()).filter((n) => Math.abs(n.z) < 1e-6).length;

/* Hand values: box 50 × 30 × 20, Shell 2 mm open at the top, Draft 1° on every flat side face from the bottom.
 * k = 2·tan 1°. Outside: (50 − k·z)(30 − k·z) for z 0…20. The cavity floor sits at z = 2; each inside wall leans
 * OUT by tan 1° per mm of height (the mould core comes out upward), so the cavity is (46 + k·z)(26 + k·z), z 2…20.
 * Wall at the rim: 2 − 2·20·tan 1° = 1.302 mm on each side. */
const k = 2 * Math.tan(Math.PI / 180);
const integ = (fn, a, b) => { let s = 0; const N = 2000, h = (b - a) / N; for (let i = 0; i < N; i++) s += fn(a + (i + 0.5) * h) * h; return s; };
const vOut = integ((z) => (50 - k * z) * (30 - k * z), 0, 20), vIn = integ((z) => (46 + k * z) * (26 + k * z), 2, 20);

const shell = await run([BOX(), F('wall', { t: 2, open: 'top' })]);
check('the shelled box keeps 8 vertical flat faces (4 outside, 4 inside)', () => eq(sideFaces(shell.body), 8, 0, 'side faces'));

const out = await run([BOX(), F('wall', { t: 2, open: 'top' }), F('draft', { sides: 'XY', angle: 1, neutral: 'bottom' })]);
check('outside-only Draft after Shell leaves the 4 inside walls at 0°', () => eq(sideFaces(out.body), 4, 0, 'side faces at 0°'));
check('and its note says so and names the option', () => ok(/NOT drafted: choose "Outside and inside walls"/.test(out.features[2].note || ''), out.features[2].note));

const all = await run([BOX(), F('wall', { t: 2, open: 'top' }), F('draft', { sides: 'XY', angle: 1, neutral: 'bottom', which: 'all' })]);
check('"Outside and inside walls" builds without an error', () => ok(!errs(all.features).length, JSON.stringify(errs(all.features))));
check('no flat side face is left at 0°', () => eq(sideFaces(all.body), 0, 0, 'side faces at 0°'));
check('the step drafted 8 faces', () => ok(all.features[2].draft && all.features[2].draft.faces === 8, JSON.stringify(all.features[2].draft)));
check(`volume = outside prismoid ${vOut.toFixed(2)} − cavity ${vIn.toFixed(2)} = ${(vOut - vIn).toFixed(2)} mm³`, () => eq(vol(all.body), vOut - vIn, 0.5, 'volume'));
const bb = all.body.boundingBox.bounds;
check('the footprint stays 50 × 30 at the neutral plane (bottom)', () => eq(bb[1][0] - bb[0][0], 50, 1e-3, 'X size') || eq(bb[1][1] - bb[0][1], 30, 1e-3, 'Y size'));
check('the note says inside walls were drafted, no Shell warning', () => ok(/outside and inside walls/.test(all.features[2].note) && !/NOT drafted/.test(all.features[2].note), all.features[2].note));

const plain = await run([BOX(), F('draft', { sides: 'X', angle: 5, neutral: 'bottom', which: 'all' })]);
check('on a plain box, "all" on ±X equals the old outside draft: 30000 − 12000·tan 5°', () => eq(vol(plain.body), 30000 - 20 * 20 * Math.tan(5 * Math.PI / 180) * 30, 3, 'volume'));

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
