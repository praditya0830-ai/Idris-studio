/* S33 (5 Dec 2026, Parts 3 and 4): one honest word per step, and a broken preview is not a result.
 *
 * Evidence (solver `2e7aa0a`): the payload carried `built: true, ok: true` next to `status: "not_checked"`, and the
 * card drew a red "failed" for a variant nobody had measured. Four previews carried `sketch_error` and looked like
 * normal previews. This checks what index.html actually ships:
 *   * the six statuses are read from the solver's fields, and `geometry_built` is never taken from `built`;
 *   * `not_checked` is a yellow "belum dicek", never the red "failed";
 *   * a preview with `sketch_error` is `broken`, labelled `preview rusak`, with its reason;
 *   * the six statuses are shown on the card and on the job.
 *
 *   node tests/s33-variant-status.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

const between = (a, b) => {
  const i = html.indexOf(a);
  if (i < 0) throw new Error(a + ' not found in index.html');
  const j = html.indexOf(b, i);
  if (j < 0) throw new Error(b + ' not found after ' + a);
  return html.slice(i, j);
};

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

check('the six statuses come from their own fields, and geometry is never taken from built', () => {
  const fn = between('function jobVariantStatuses(', 'function jobStatusRows(');
  for (const k of ['preview_ready', 'recipe_validated', 'geometry_built', 'geometry_measured',
    'dfm_status', 'fea_status']) ok(fn.includes(k), 'missing field ' + k);
  ok(/pick\(c && c\.geometry_built, false\)/.test(fn), 'geometry_built falls back to true somewhere');
  ok(!/geometry_built:.*c\.built/.test(fn), 'geometry_built is read from `built`, which is the recipe talking');
});

check('the six statuses are shown on the variant card and on the job', () => {
  ok(/info\.statusRows\.map/.test(html), 'the card does not show the six statuses');
  ok(/jobStatusRows\(job\.result\)/.test(html), 'the job does not show its own six statuses');
  const rows = between('function jobStatusRows(', '/** What a variant card says');
  for (const k of ['preview_ready', 'recipe_validated', 'geometry_built', 'geometry_measured',
    'dfm_status', 'fea_status']) ok(rows.includes("'" + k + "'"), 'the rows never use ' + k);
});

check('not_checked is yellow "belum dicek", never red "failed"', () => {
  const badge = between('function jobVariantBadge(', '/** one row of the variants tree');
  ok(/info\.loopStatus === 'not_checked'\) return h\('span', \{ class: 'jv-badge warn'/.test(badge),
    'not_checked does not get the warning badge');
  ok(/not checked/.test(badge) && /belum dicek/.test(badge), 'no words for not_checked');
  const warnBranch = badge.slice(badge.indexOf("info.loopStatus === 'not_checked'"));
  ok(!/badge bad|'gagal'|failed/.test(warnBranch.split('\n')[0]), 'not_checked still says failed');
  ok(/info\.loopStatus === 'not_finished'/.test(badge), 'not_finished has no warning of its own');
  ok(/\.jv-badge\.warn\{border-color:#e8b64c/.test(html), 'the yellow style is missing');
});

check('a preview with a sketch error is broken, labelled preview rusak, with its reason', () => {
  const info = between('function jobVariantInfo(', '/** an SVG the solver drew');
  ok(/pv\.state === 'broken'/.test(info), 'a broken preview is not recognised');
  ok(/info\.broken|broken,/.test(info), 'the broken flag does not travel with the row');
  const badge = between('function jobVariantBadge(', '/** one row of the variants tree');
  ok(/preview rusak/.test(badge), 'no label for a broken preview');
  ok(/info\.previewReason/.test(badge), 'the reason is not carried as a title');
  ok(/sketch_error/.test(info), 'the sketch_error reason is dropped');
  ok(/\.jv-row\.broken\{border-style:dashed/.test(html), 'a broken preview looks like a normal one');
  ok(!/pv\.state === 'ok' && pv\.svg/.test(info), 'only ok previews keep their svg again');
});

check('a built variant with not_checked does not turn the row red', () => {
  const row = between("rows.append(h('div', { class: 'jv-row'", 'h(\'div\', { class: \'jv-pic\'');
  ok(/info\.loopStatus === 'not_checked'/.test(row), 'the row class ignores not_checked');
  ok(!/' bad'\)/.test(row.split("info.loopStatus === 'not_checked'")[0].split('info.broken')[1] || ''),
    'not_checked falls through to the red class');
});

if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
