/* S2 and S4 of 11 Dec 2026: the job panel's words come from the job, not from a constant.
 *
 * S2  DFM and strength: the line beside the server status reads the job's own `dfm_status` / `fea_status` and its
 *     reason, so a DFM that ran is never printed as "not checked".
 * E.1 one enum of stage states: the bar and the stage header name a stage with the same word and the same colour.
 * E.2 a card's title is what the kernel measured (bounding box and volume) when there is a measurement.
 * E.3 every Measured cell goes through `measuredText`, which prefers `observed_display`.
 * E.5 the readout separates the number from its datum ("60 mm" and "bbox z").
 * G6 the time is the server's `elapsed_s`; no page clock stands in for it.
 *
 *   node tests/s36-job-panel-readout.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

let pass = 0; const fails = [];
const check = (name, fn) => {
  try { fn(); pass++; console.log('  ok   ' + name); }
  catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); }
};
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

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

const SOURCES = ['jobVariantStatuses', 'jobStatusRows', 'jobDfmFea', 'measuredText', 'measuredParts',
  'jobVariantInfo', 'jobFeatures', 'jobSafeSvg', 'jobContractRows', 'jobAllPass', 'trustBox', 'jobRedRows',
  'procRowState', 'procStateClass', 'procStateText'].map(source)
  .concat([decl('JOB_TERMINAL'), decl('CK_LABEL'), decl('ckLabel'), decl('ckNum'), decl('statusDot'),
    decl('STAGE_STATES'), decl('PROC_STATE_LABEL')])
  .join('\n\n')
  + '\nglobalThis.__ui = { jobDfmFea, measuredText, measuredParts, jobVariantInfo, trustBox, procRowState,'
  + ' procStateClass, procStateText, STAGE_STATES };';

const ctx = {
  L: (en) => en, f: (v, d) => Number(v).toFixed(d), state: { lang: 'en' },
  h: (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat(), append(...m) { this.kids.push(...m.flat()); } }),
  String, Number, Array, Object, JSON, Math, isFinite, console, document: undefined,
};
vm.createContext(ctx);
vm.runInContext(SOURCES, ctx);
const { jobDfmFea, measuredText, measuredParts, jobVariantInfo, trustBox, procRowState, procStateClass,
  procStateText, STAGE_STATES } = ctx.__ui;

/* ---- S2 */
check('a DFM that ran is not printed as not checked', () => {
  const job = { result: { dfm_status: 'pass', fea_status: 'pass' } };
  const rows = jobDfmFea(job);
  ok(rows[0].value === 'pass' && rows[1].value === 'pass', JSON.stringify(rows));
  ok(!rows.some((r) => /not checked/.test(r.value)), 'a constant slipped back in');
});

check('a check that did not run carries its own reason', () => {
  const job = { result: { dfm_status: 'not_checked', fea_status: 'needs_input',
    status_why: { fea_status: 'no load case was given' } } };
  const rows = jobDfmFea(job);
  ok(rows[0].value === 'not checked', rows[0].value);
  ok(/no load case was given/.test(rows[1].why || ''), JSON.stringify(rows[1]));
});

check('the job line has no fixed DFM sentence left in the page', () => {
  ok(!/DFM: not checked · Strength: not checked|DFM: belum dicek · Kekuatan: belum dicek/.test(html),
    'the constant sentence is still in index.html');
  ok(/jobDfmFea\(job\)/.test(html), 'the job line does not read the job statuses');
});

/* ---- E.1 */
check('one enum of stage states, and every word has a label', () => {
  ok(STAGE_STATES.length === 6, STAGE_STATES.join(','));
  for (const s of STAGE_STATES) ok(procStateText(s) !== 'not run' || s === 'not_run', `${s} reads as not run`);
  ok(procRowState({ state: 'fail' }) === 'failed');
  ok(procRowState({ state: 'not_checked' }) === 'not_checked');
  ok(procStateClass('failed') === 'bad' && procStateClass('not_checked') === 'bad');
  ok(procStateClass('waiting') === 'waiting', 'a waiting stage lost its own class');
});

check('the stage header names the stage with the same word the bar uses', () => {
  ok(/det\.append\(h\('div', \{ class: 'proc-dh', 'data-state': st \}/.test(html), 'the header does not carry the state');
  ok(/procStateText\(st\)/.test(html), 'the header does not use the one label table');
});

/* ---- E.2 */
check('a card is titled by its measurement when there is one', () => {
  const v = { name: 'a plate with two holes', built: true, status: 'done', ok: true,
    cad: { feature_tree: ['sketch', 'extrude'] },
    measured: { bounds: [[0, 0, 0], [60, 40, 5]], volume: 12000 } };
  const info = jobVariantInfo(v, 0);
  ok(info.name === '60 × 40 × 5 mm · 12000 mm³', info.name);
  const none = jobVariantInfo({ name: 'a plate with two holes', built: false, cad: {} }, 1);
  ok(none.name === 'a plate with two holes', none.name);
});

/* ---- E.3 / E.5 */
check('every Measured cell prefers observed_display', () => {
  ok(measuredText({ observed_display: '60 mm · bbox z', observed: { value: 59.98 } }) === '60 mm · bbox z');
  ok(measuredText({ observed: { value: 59.98 }, unit: 'mm' }) === '59.98 mm');
  ok(measuredText({}) === '—');
  const box = trustBox('Validated', [{ check: 'height', state: 'pass', observed_display: '59.98 mm' }], []);
  ok(/59\.98 mm/.test(JSON.stringify(box)), 'trustBox lost the readable number');
});

check('the readout explains its number with its datum', () => {
  const p = measuredParts({ observed_display: '60 mm · bbox z' });
  ok(p.number === '60 mm' && p.datum === 'bbox z', JSON.stringify(p));
  ok(measuredParts({ observed_display: '8' }).datum === '');
});

/* ---- G6 */
check('the time is the server elapsed_s, not the page clock', () => {
  ok(!/job\.elapsed != null \?/.test(html), 'the header still reads a page clock beside the server time');
  ok(/job\.elapsed_s != null \? `\$\{f\(job\.elapsed_s, 0\)\} s`/.test(html), 'the header does not print elapsed_s');
  ok(/procState\.elapsed = job\.elapsed_s != null \? job\.elapsed_s : null;/.test(html),
    'the stage bar still falls back to another clock');
});

if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
