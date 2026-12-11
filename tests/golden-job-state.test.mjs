/* Bagian 6 of 10 Dec 2026: the tests RUN the shipped code on fixtures the real server made.
 *
 * The old tests in `s32-contract-panel`, `s32-job-status` and `s33-variant-status` checked the source with a regex.
 * A regex passes when the code is renamed or when it never runs. This file loads the functions out of index.html,
 * runs them in a Node sandbox, and feeds them `tests/fixtures/golden/*.json`: the payloads `design_gate.run_job`
 * really returned for K1, K4, K6 and S2 on the recorded Claude answer, built and measured by the real worker.
 *
 *   node tests/golden-job-state.test.mjs
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');
const golden = (name) => JSON.parse(readFileSync(`${root}tests/fixtures/golden/${name}.json`, 'utf8'));

let pass = 0; const fails = [];
const check = (name, fn) => {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

/* ---- the functions, taken from index.html itself (a rename in the page breaks this test, which is the point) */
function source(name) {
  const at = html.indexOf(`function ${name}(`);
  if (at < 0) throw new Error(`${name} is not in index.html`);
  let i = html.indexOf('{', at), depth = 0;
  for (let k = i; k < html.length; k++) {
    if (html[k] === '{') depth++;
    else if (html[k] === '}') { depth--; if (depth === 0) return html.slice(at, k + 1); }
  }
  throw new Error(`${name} has no closing brace`);
}
function decl(name) {
  const at = html.indexOf(`const ${name} =`);
  if (at < 0) throw new Error(`${name} is not in index.html`);
  const end = html.indexOf(';\n', at);
  return html.slice(at, end + 1);
}

/* E.3 of 11 Dec 2026: trustBox and the contract table read their Measured cell from `measuredText` */
const SOURCES = ['jobRedRows', 'jobApplyStatus', 'jobVariantStatuses', 'jobStatusRows', 'jobVariantInfo',
  'jobSafeSvg', 'jobFeatures', 'jobContractRows', 'jobAllPass', 'trustBox', 'measuredText'].map(source)
  .concat([decl('JOB_TERMINAL'), decl('CK_LABEL'), decl('ckLabel'), decl('ckNum'), decl('statusDot')])
  .join('\n\n')
  /* a `const` in a vm script is lexical, so it is not a property of the context: hand them out explicitly */
  + '\nglobalThis.__job = { JOB_TERMINAL, jobApplyStatus, jobVariantInfo, jobContractRows, jobAllPass, trustBox, jobRedRows, ckLabel };';

const ctx = {
  L: (en) => en, f: (v, d) => Number(v).toFixed(d), state: { lang: 'en' },
  /* a tiny DOM node stub: `trustBox` builds a tree and the test reads its text */
  h: (tag, attrs, ...kids) => ({
    tag, attrs: attrs || {}, kids: kids.flat(),
    append(...more) { this.kids.push(...more.flat()); },
  }),
  String, Number, Array, Object, JSON, Math, isFinite, console, document: undefined,
};
vm.createContext(ctx);
vm.runInContext(SOURCES, ctx);
const { JOB_TERMINAL, jobApplyStatus, jobVariantInfo, jobContractRows, jobAllPass, trustBox, jobRedRows } = ctx.__job;

/* ---- 1. the fixture copies are the same in both repos */
check('the golden fixtures and the UI path list are the same bytes in both repos', () => {
  const sums = readFileSync(`${root}tests/fixtures/golden/SHA256SUMS`, 'utf8').trim().split('\n');
  ok(sums.length >= 6, 'SHA256SUMS lists too few files');
  for (const line of sums) {
    const [want, file] = line.trim().split(/\s+/);
    const real = createHash('sha256').update(readFileSync(`${root}tests/fixtures/${file}`)).digest('hex');
    ok(real === want, `${file} differs from the manifest (${real} != ${want})`);
  }
  ok(readdirSync(`${root}tests/fixtures/golden`).filter((f) => f.endsWith('.json')).length
    === sums.filter((l) => l.includes('.json') && !l.includes('ui_post_paths')).length,
  'a golden file is not in the manifest');
});

/* ---- 2. every terminal word stops the poll */
check('every status in JOB_TERMINAL stops the poll, and nothing else does', () => {
  ok(JOB_TERMINAL.length === 8, `JOB_TERMINAL has ${JOB_TERMINAL.length} words`);
  /* catatan no. 2 of 11 Dec 2026: `not_checked` is a word the server's status() can end a job with */
  ok(JOB_TERMINAL.includes('not_checked'), 'not_checked is not a terminal word');
  for (const st of JOB_TERMINAL) {
    const job = { status: 'running', events: [], activity: [] };
    const b = st === 'done'
      ? { status: 'done', result: { one_status: { state: 'done' } } }
      : { status: st, result: {}, job_reason: 'the server says ' + st };
    const verdict = jobApplyStatus(job, b);
    ok(verdict === true || verdict === 'finish', `status ${st} does not stop the poll`);
    ok(job.status === st, `status ${st} became ${job.status}`);
  }
  for (const st of ['running', 'queued', 'building', 'variants']) {
    const job = { status: 'running' };
    ok(jobApplyStatus(job, { status: st }) === false, `${st} wrongly stops the poll`);
    ok(job.status === 'running', `${st} changed the job status`);
  }
});

check('a done job whose one status says otherwise is not done', () => {
  const job = { status: 'running' };
  const verdict = jobApplyStatus(job, { status: 'done',
    result: { one_status: { state: 'not_finished', reason: '1 of 5 variants were built and measured' } } });
  ok(verdict === true && job.status === 'not_finished', `got ${job.status}`);
  ok(/1 of 5/.test(job.error), job.error);
});

/* ---- 3. the not_finished fixture, from the real server */
check('the not_finished fixture stops the poll and lists the red items (X34)', () => {
  const job = { status: 'running' };
  const verdict = jobApplyStatus(job, { status: 'not_finished', job_reason: 'still red: d2',
    result: golden('k1-not-finished').job });
  ok(verdict === true && job.status === 'not_finished', job.status);
  ok(job.redItems.some((r) => r.state === 'fail' || r.state === 'conflict'), JSON.stringify(job.redItems));
  ok(job.error === 'still red: d2', job.error);
});

/* ---- 4. built is not done */
check('a variant with built:true and no done status is not "All checks pass" (X35)', () => {
  const v = golden('k1').job.variants[0];
  const builtOnly = { ...v, status: undefined, ok: true, built: true };
  const info = jobVariantInfo(builtOnly, 0);
  ok(info.ok === false, 'a built variant with no status is drawn as done');
  ok(!/All checks pass/.test(info.label), info.label);
  ok(info.exportable === false, 'it can be exported');
  const unknown = jobVariantInfo({ ...v, status: '', ok: true }, 0);
  ok(unknown.ok === false && /Status unknown/.test(unknown.label), unknown.label);
});

check('the done variant of the real K1 job opens and can be exported', () => {
  const v = golden('k1').job.variants[0];
  ok(v.status === 'done' && v.exportable === true, JSON.stringify({ status: v.status, e: v.exportable }));
  const info = jobVariantInfo(v, 0);
  ok(info.ok === true && info.exportable === true, info.label);
  /* G4 of 11 Dec 2026: the line says what passed (the contract items), not "all checks", because DFM and strength
   * did not run. */
  ok(/All contract items pass|Semua item kontrak lolos/.test(info.label), info.label);
});

/* ---- 5. the contract panel reads what the server sent */
check('the panel reads contract.check.items and shows the measured number (X42, X47, X50)', () => {
  const job = { result: golden('k1').job };
  const rows = jobContractRows(job);
  ok(rows.length >= 5, `only ${rows.length} rows`);
  ok(rows.every((r) => r.state !== 'unknown'), 'a row has no state: the check was not read');
  ok(rows.some((r) => r.state === 'pass'), 'no row passed');
  const withNumber = rows.find((r) => r.observed_display);
  ok(withNumber, 'no row carries the readable measured number');
  ok(jobAllPass(rows) === true, 'the done job is not all-pass in the panel');
});

check('the K4 conflict shows both numbers with the brief\'s words (X44)', () => {
  const job = { result: golden('k4').job };
  const rows = jobContractRows(job);
  const conflict = rows.filter((r) => r.state === 'conflict');
  ok(conflict.length >= 1, 'the panel has no conflict row');
  ok(/200/.test(JSON.stringify(conflict[0])), JSON.stringify(conflict[0]).slice(0, 200));
  const q = golden('k4').job.questions || [];
  ok(q.length >= 1 && (q[0].values || []).length >= 1, 'the job asks no conflict question');
});

check('a cited standard is shown and does not keep the panel from all-pass (X46)', () => {
  const rows = [{ id: 'd1', state: 'pass' }, { id: 's1', state: 'cited', counted: false }];
  ok(jobAllPass(rows) === true, 'a citation blocks the green line');
  ok(jobAllPass([{ id: 'd1', state: 'pass' }, { id: 'd2', state: 'not_checked' }]) === false,
    'a not-checked row passes');
});

/* ---- 6. the trust box reads state / observed / reason */
check('trustBox shows the measured number, not the brief\'s (X47)', () => {
  const box = trustBox('Validated', [{ check: 'height', state: 'pass', observed_display: '59.98 mm',
    observed: { value: 59.98 }, reason: null }], []);
  const text = JSON.stringify(box);
  ok(/59\.98 mm/.test(text), text.slice(0, 300));
  ok(/pass|Pass/.test(text), 'the state is not shown');
  ok(!/undefined/.test(text), 'a cell printed undefined');
});

check('a failed job lists its red items for the banner (X34)', () => {
  const rows = jobRedRows(golden('k1-not-finished').job);
  /* the height item is `d3` in the 11 Dec 2026 live read; the fixture names the item the run really failed */
  ok(rows.length >= 1 && rows[0].id === 'd3', JSON.stringify(rows).slice(0, 200));
});

if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
