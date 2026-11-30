// Review item A in the Studio: every variant of a finished design job is listed in the job's design tree with its own
// isometric thumbnail, a variant that failed keeps its badge and its reason, and a click opens the variant in the
// viewport through POST /design/job/<id>/choose. Geometry comes from the kernel; nothing here invents a picture.
// Run: node --test tests/*.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.dirname(path.dirname(new URL(import.meta.url).pathname));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function helpers() {
  const start = html.indexOf('function jobFeatures(cad) {');
  const end = html.indexOf('function jobSnap(mesh)', start);
  assert.ok(start > 0 && end > start, 'the variant helpers are in index.html');
  const src = html.slice(start, end);
  const L = (en, id) => en || id;
  return new Function('L', `${src}; return { jobFeatures, jobVariantInfo };`)(L);
}

test('a built variant says what it is and which features it has', () => {
  const { jobVariantInfo } = helpers();
  const c = { name: 'C-frame press', idea: 'two plates and a rib', ok: true,
    cad: { code: 'const body = makeBox([0,0,0],[10,10,10]);', steps: [{ name: 'base plate' }, { name: 'rib' }] } };
  const info = jobVariantInfo(c, 0);
  assert.equal(info.ok, true);
  assert.equal(info.name, 'C-frame press');
  assert.deepEqual(info.features, ['base plate', 'rib']);
  assert.equal(info.reason, '');
});

test('a variant that failed keeps its own reason and no geometry', () => {
  const { jobVariantInfo } = helpers();
  const info = jobVariantInfo({ name: 'Tall bracket', ok: false, error: 'the code did not build: no size given' }, 2);
  assert.equal(info.ok, false);
  assert.equal(info.n, 3);
  assert.match(info.reason, /no size given/);
  assert.deepEqual(info.features, []);
});

test('a variant with no code is not treated as built', () => {
  const { jobVariantInfo } = helpers();
  const info = jobVariantInfo({ name: 'Empty', ok: true, cad: { code: '   ' } }, 0);
  assert.equal(info.ok, false);
  assert.match(info.reason, /no code was written/);
});

test('the feature list falls back to the feature tree when there are no steps', () => {
  const { jobFeatures } = helpers();
  assert.deepEqual(jobFeatures({ feature_tree: [{ type: 'sketch' }, { type: 'boss', name: 'boss' }] }), ['sketch', 'boss']);
  assert.deepEqual(jobFeatures(null), []);
});

test('the job panel lists the variants and opens one through /choose', () => {
  assert.match(html, /Variants \(\$\{cs\.length\}\)/, 'the group is headed Variants (N)');
  assert.ok(html.includes('/design/job/${encodeURIComponent(job.id)}/choose'), 'the click records the choice');
  assert.match(html, /jobThumbs\(job\)/, 'the thumbnails are rendered for a finished job');
  assert.match(html, /jobSnap\(r\.mesh\)/, 'a thumbnail is the kernel mesh, not an invented picture');
  assert.match(html, /did not build: /, 'a failed variant says why');
  assert.match(html, /badge bad' }, L\('failed', 'gagal'\)/, 'a failed variant carries a badge');
});
