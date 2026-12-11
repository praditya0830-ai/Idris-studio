// Review item A in the Studio, and the second review of #53-#59: every variant of a finished design job is listed in
// the job's design tree with its own isometric thumbnail, a variant that failed keeps its badge and its reason, and a
// click opens the variant in the viewport through POST /design/job/<id>/choose. A variant that carries a feature tree
// (rule 5) is built from that tree, and the design basis (labelled numbers, references, process limits) is shown above
// the variants. Geometry comes from the kernel; nothing here invents a picture.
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
  const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.filter((k) => k != null).flat(),
    append(...more) { this.kids.push(...more.filter((k) => k != null)); return this; } });
  return new Function('L', 'h', `${src}; return { jobFeatures, jobVariantInfo, jobBasisBox };`)(L, h);
}

test('a built variant says what it is and which features it has', () => {
  const { jobVariantInfo } = helpers();
  /* `status` is the server's own word and since X35 a row without one is `unknown`, not a pass: this fixture is a
   * done variant, so it carries the word the server sends. */
  const c = { name: 'C-frame press', idea: 'two plates and a rib', ok: true, rung: 'features', status: 'done',
    cad: { feature_tree: [{ id: 'base', type: 'sketch' }, { id: 'rib', type: 'push' }] } };
  const info = jobVariantInfo(c, 0);
  assert.equal(info.ok, true);
  assert.equal(info.name, 'C-frame press');
  assert.equal(info.rung, 'features');
  assert.deepEqual(info.features, ['sketch', 'push']);
  assert.equal(info.reason, '');
});

test('a variant built from its feature tree counts as built even without AI code', () => {
  const { jobVariantInfo } = helpers();
  const info = jobVariantInfo({ name: 'Plate', ok: true, status: 'done',
    cad: { feature_tree: [{ id: 'base', type: 'sketch' }] } }, 0);
  assert.equal(info.ok, true);
  assert.equal(info.code, null);
  assert.equal(info.rung, 'features');
});

test('a hybrid variant reports its rung and its one AI code step stays in the tree', () => {
  const { jobVariantInfo } = helpers();
  const info = jobVariantInfo({ name: 'Channelled', ok: true, status: 'done', rung: 'hybrid',
    ai_code_step: { shape: 'internal teardrop channel' },
    cad: { feature_tree: [{ id: 'base', type: 'sketch' }, { id: 'cut', type: 'ai_code_step' }] } }, 1);
  assert.equal(info.ok, true);
  assert.equal(info.rung, 'hybrid');
  assert.equal(info.features.length, 2);
});

test('a variant that failed keeps its own reason and no geometry', () => {
  const { jobVariantInfo } = helpers();
  const info = jobVariantInfo({ name: 'Tall bracket', ok: false, rung: 'failed', error: 'the feature recipe was refused: no size given' }, 2);
  assert.equal(info.ok, false);
  assert.equal(info.n, 3);
  assert.equal(info.rung, 'failed');
  assert.match(info.reason, /no size given/);
  assert.deepEqual(info.features, []);
});

test('a variant with neither a feature tree nor code is not treated as built', () => {
  const { jobVariantInfo } = helpers();
  const info = jobVariantInfo({ name: 'Empty', ok: true, cad: { code: '   ', feature_tree: [] } }, 0);
  assert.equal(info.ok, false);
  assert.match(info.reason, /no feature tree and no code/);
});

test('the feature list comes from the feature tree, and from the steps of a code part', () => {
  const { jobFeatures } = helpers();
  assert.deepEqual(jobFeatures({ feature_tree: [{ type: 'sketch' }, { type: 'boss', name: 'boss' }] }), ['sketch', 'boss']);
  assert.deepEqual(jobFeatures({ steps: [{ name: 'base' }, { name: 'rib' }] }), ['base', 'rib']);
  assert.deepEqual(jobFeatures(null), []);
});

test('the design basis is shown with every number, its label and its source', () => {
  const { jobBasisBox } = helpers();
  const box = jobBasisBox({ result: { basis: {
    numbers: [{ k: 'size_1', value: 80, unit: 'mm', label: 'given', source: 'the request' },
      { k: 'wall_t', value: 3, unit: 'mm', label: 'assumed', source: 'physics/dfm_rules.py WALL_MIN_MM' }],
    references: [{ title: 'CNC bracket', url: 'https://example.org/b' }],
    limits: [{ process: 'cnc', rule: 'smallest inside corner radius', values_mm: { radius: 3 }, source: 'table' }] } } });
  assert.ok(box && box.attrs.class === 'jb', 'the box is rendered');
  const flat = JSON.stringify(box);
  assert.match(flat, /size_1/);
  assert.match(flat, /80/);
  assert.match(flat, /given/);
  assert.match(flat, /assumed/);
  assert.match(flat, /physics\/dfm_rules\.py/);
  assert.match(flat, /CNC bracket/);
  assert.match(flat, /smallest inside corner radius/);
  assert.equal(jobBasisBox({ result: {} }), null, 'no basis, no box');
});

test('the job panel lists the variants, shows the basis, and opens one through /choose', () => {
  assert.match(html, /Variants \(\$\{cs\.length\}\)/, 'the group is headed Variants (N)');
  assert.match(html, /jobBasisBox\(job\)/, 'the design basis is shown in the variant panel');
  assert.ok(html.includes('/design/job/${encodeURIComponent(job.id)}/choose'), 'the click records the choice');
  assert.match(html, /jobThumbs\(job\)/, 'the thumbnails are rendered for a finished job');
  assert.match(html, /if \(mesh\) job\.thumbs\[i\] = jobSnap\(mesh\)/, 'a thumbnail is the kernel mesh, not an invented picture');
  assert.match(html, /async function jobBuildTree\(job, cad\)/, 'a feature-tree variant is built from its tree');
  assert.match(html, /return jobBuildTree\(job, cad\)/, 'jobBuild sends a tree variant to the tree builder');
  assert.match(html, /did not build: /, 'a failed variant says why');
  assert.match(html, /badge bad' \}, L\('failed', 'gagal'\)/, 'a failed variant carries a badge');
  assert.match(html, /built: \$\{info\.rung\}/, 'each variant shows the rung it was built on');
});
