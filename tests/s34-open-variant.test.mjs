/* S34 (11 Dec 2026, C): a variant the worker built opens in every terminal state, not only `done`.
 *
 * Muse clicked variant 1 of brief 7 seven times and the viewport stayed on "Empty design", with no error. The cause
 * was `jobVariantInfo().ok`, which also means "every contract item passed": a `not_finished` variant therefore had
 * nothing to click. This runs the shipped `jobVariantInfo` from index.html against the golden fixture
 * `tests/fixtures/golden/k1-not-finished.json` (the server's own payload for a job that is not finished), and
 * checks that the click no longer ends silently.
 *
 *   node tests/s34-open-variant.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const fixture = JSON.parse(readFileSync(root + 'tests/fixtures/golden/k1-not-finished.json', 'utf8'));

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

function source(name) {
  const at = html.indexOf(`function ${name}(`);
  if (at < 0) throw new Error(`${name} is not in index.html`);
  let depth = 0;
  for (let k = html.indexOf('{', at); k < html.length; k++) {
    if (html[k] === '{') depth++;
    else if (html[k] === '}') { depth--; if (depth === 0) return html.slice(at, k + 1); }
  }
  throw new Error(`${name} has no closing brace`);
}

const ctx = { L: (en) => en, String, Number, Array, Object, JSON, Math, console, document: undefined };
vm.createContext(ctx);
vm.runInContext([
  source('jobVariantStatuses'), source('jobStatusRows'), source('jobFeatures'), source('jobVariantInfo'),
].join('\n') + '\nglobalThis.__info = jobVariantInfo;', ctx);
const info = (c, i = 0) => ctx.__info(c, i);

/* the fixture: variant 1 is built and measured, and its contract item does not pass */
const notFinished = fixture.job.variants || [];
check('the fixture is the payload the server sent for a not-finished job', () => {
  ok(fixture.job.job_status === 'not_finished' || fixture.job.state === 'not_finished',
    'the fixture is not a not_finished job: ' + (fixture.job.job_status || fixture.job.state));
  ok(notFinished.length >= 1, 'the fixture carries no variants');
});

check('a not_finished variant with a tree and a mesh can be opened', () => {
  const v = notFinished[0];
  const got = info(v);
  ok(got.tree.length > 0, 'the variant carries no feature tree');
  ok(got.openable === true, 'a built not_finished variant is not openable');
  ok(got.ok === false, 'it is a pass, so this test proves nothing');
  ok(got.built === true, 'a variant with a tree and a mesh is not `built`');
});

check('the not-finished badge still says it is not finished', () => {
  const got = info(notFinished[0]);
  ok(/not finished|belum selesai/i.test(got.loopLabel), 'the row lost its not-finished label: ' + got.loopLabel);
  ok(got.exportable === false, 'a not_finished variant may be exported');
});

check('a done variant stays a pass and stays openable', () => {
  const v = JSON.parse(JSON.stringify(notFinished[0]));
  v.status = 'done'; v.ok = true;
  if (v.cad && v.cad.check) v.cad.check.done = true;
  const got = info(v);
  ok(got.ok === true && got.openable === true, 'a done variant is not a pass/openable');
});

check('a variant with nothing to show cannot be opened', () => {
  const got = info({ variant: 1, built: false, status: 'build_failed', error: 'the kernel refused the recipe' });
  ok(got.openable === false, 'an empty variant is openable');
  ok(/kernel refused/.test(got.reason), 'its reason is lost: ' + got.reason);
});

check('the click says why in the viewport when it can show nothing', () => {
  const at = html.indexOf('const click = () => {');
  ok(at > 0, 'the variant row has no click handler');
  const block = html.slice(at, at + 900);
  ok(/jobViewportError/.test(block), 'the click can still end with no reaction at all');
  ok(/nothing was built to open/.test(block), 'no named reason for an empty variant');
  ok(/function jobViewportError/.test(html), 'jobViewportError is not in index.html');
});

check('the click opens a built variant whatever its terminal state', () => {
  const at = html.indexOf('const click = () => {');
  const block = html.slice(at, at + 900);
  ok(/info\.ok \|\| info\.openable/.test(block), 'a built not_finished variant is not routed to jobPick');
});

check('the server payload keeps a mesh and a tree on every built variant', () => {
  for (const v of notFinished) {
    if (!v.built) continue;
    const got = info(v);
    ok(got.tree.length > 0 || got.code, `variant ${v.variant} was built with no tree and no code to open`);
  }
});

console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
