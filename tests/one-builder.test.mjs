/* One builder for the server and the Studio (Part 1, 10 Dec 2026).
 *
 * The Studio shipped its own executor (`buildPart`: shape / push {dist} / hole {x,y} / edge {which}) while the server
 * used `cad_worker/builder.mjs` (sketch / extrude / cut / hole {axis, origin} / pattern {pcd, count} / fillet {edges}).
 * A recipe that passed on the server was rebuilt in the browser with the other vocabulary and failed: "Distance
 * cannot be 0", "cut is not supported", "pattern is not supported" - and the viewport stayed empty.
 *
 * This checks what index.html ships:
 *   * the copy in kernel/ is the server's file, byte for byte, checked by the recorded sha256;
 *   * the page loads that copy (an import map points its `import "replicad"` at the kernel the page already has);
 *   * a server recipe is built by that copy, never by the old executor;
 *   * the variant the worker built is drawn from the worker's own mesh, not rebuilt;
 *   * the old executor is still there for a hand-drawn part, and the job path is marked `recipePart`.
 *
 *   node tests/one-builder.test.mjs
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const builder = readFileSync(root + 'kernel/builder.mjs', 'utf8');
const recorded = readFileSync(root + 'kernel/builder.sha256', 'utf8').trim();

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };
const between = (a, b) => {
  const i = html.indexOf(a);
  if (i < 0) throw new Error(a + ' not found in index.html');
  const j = html.indexOf(b, i);
  return html.slice(i, j < 0 ? undefined : j);
};

check('the copy in kernel/ is the server file, byte for byte', () => {
  const got = createHash('sha256').update(readFileSync(root + 'kernel/builder.mjs')).digest('hex');
  ok(got === recorded, `kernel/builder.mjs is ${got}, the recorded hash is ${recorded}`);
});

check('the copy speaks the server vocabulary, not the old one', () => {
  for (const word of ['"cut"', '"pattern"', '"extrude"', 'edges', 'checkParams']) ok(builder.includes(word), 'missing ' + word);
});

check('the page loads the shared builder, with an import map for its "replicad"', () => {
  ok(/<script type="importmap">[^<]*"replicad"\s*:\s*"\.\/kernel\/replicad\.js"/.test(html), 'no import map for replicad');
  ok(/import\(new URL\('kernel\/builder\.mjs'/.test(html), 'kernel/builder.mjs is never imported');
  ok(/async function recipeBuilder\(\)/.test(html), 'no loader for the shared builder');
});

check('a server recipe is built by the shared builder, never by the old executor', () => {
  const bp = between('async function buildPart(pArg)', 'let body = null, lastTool = null');
  ok(/typeof isRecipePart === 'function' && isRecipePart\(p\)/.test(bp), 'buildPart does not hand a server recipe to the shared builder');
  ok(/return buildRecipePart\(p\)/.test(bp), 'buildPart does not return the shared builder result');
  const rp = between('async function buildRecipePart(p)', 'function recipeForm(');
  ok(/B\.build\(steps\)/.test(rp), 'the shared builder is not called with the recipe steps');
  ok(/f\.err = m\[3\]/.test(rp), 'a failed step is not marked on its own tree node');
});

check('the variant the worker built is drawn from the worker mesh', () => {
  const jt = between('async function jobBuildTree(job, cad)', '/* build one cad in the kernel');
  ok(/jobMeshOf\(cad\)/.test(jt), 'the job build ignores the worker mesh');
  ok(/stlMeshFromB64\(server\.b64\)/.test(jt), 'the worker STL is not parsed');
  ok(jt.indexOf('jobMeshOf(cad)') < jt.indexOf('jobBuildFull'), 'the recipe is rebuilt before the worker mesh is used');
  const th = between('async function jobThumbs(job)', '/* rule 10: a preview is built');
  ok(/const server = jobMeshOf\(cad\)/.test(th), 'the thumbnail ignores the worker mesh');
});

check('the opened variant is marked as a recipe part (its own, labelled path)', () => {
  const open = between('function jobOpenTree(cad)', 'async function jobPick(job, i)');
  ok(/recipePart: true/.test(open), 'the opened tree is not marked as a recipe part');
  ok(/server builder \(same file\)/.test(open), 'the badge does not say which builder made it');
});

check('a hand-drawn part keeps the old executor, on its own path', () => {
  ok(/const isRecipePart = \(p\) => !!\(p && p\.recipePart/.test(html), 'a part without recipePart is not excluded');
  ok(/const RECIPE_TYPES = \[/.test(html) && html.includes("'chamfer'"), 'the recipe vocabulary is not listed');
});

if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
