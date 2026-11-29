/* S24: the Modal / Frequency request has a lifecycle, and it is timed on every ending.
 *
 * The rule is lifted out of index.html and run here, so this covers the code that ships:
 *   * idle / running / done / failed / cancelled are distinct states with a label in both languages;
 *   * a running solve reports its elapsed time from the request start;
 *   * a finished run keeps the duration it recorded, for done, failed AND cancelled;
 *   * a record with no start time does not invent a duration.
 *
 *   node tests/s24-modal-lifecycle.test.mjs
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
const src = [grab('function modalPhase('), 'return { modalPhase };'].join('\n');
const { modalPhase } = new Function(src + '\n//# sourceURL=s24.js')();

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what || 'value'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };
const near = (a, b, tol, what) => { if (!(Math.abs(a - b) <= tol)) throw new Error(`${what || 'value'}: ${a} vs ${b}`); };

check('no record is idle, with no duration invented', () => {
  const p = modalPhase(null, 5000);
  eq(p.status, 'idle'); eq(p.secs, null); eq(p.label, 'not run'); eq(p.labelId, 'belum dijalankan');
});

check('a running solve reports elapsed time from its start', () => {
  const p = modalPhase({ status: 'running', t0: 1000 }, 4500);
  eq(p.status, 'running'); near(p.secs, 3.5, 1e-9); eq(p.label, 'running'); eq(p.labelId, 'berjalan');
});

check('running without a start time does not invent seconds', () => {
  eq(modalPhase({ status: 'running' }, 9000).secs, null);
});

check('the clock it reads when no time is passed is the same clock t0 came from', () => {
  /* t0 is performance.now(); reading Date.now() here once produced 1.79 billion seconds in the browser */
  const p = modalPhase({ status: 'running', t0: performance.now() - 2000 });
  near(p.secs, 2, 0.5, 'elapsed seconds');
});

check('a done run keeps the duration it recorded', () => {
  const p = modalPhase({ status: 'done', t0: 1000, secs: 12.34 }, 999999);
  eq(p.secs, 12.34); eq(p.label, 'done'); eq(p.labelId, 'selesai');
});

check('a failed run is timed too, not only a successful one', () => {
  const p = modalPhase({ status: 'failed', t0: 2000, secs: 4.5 }, 999999);
  eq(p.status, 'failed'); eq(p.secs, 4.5); eq(p.label, 'failed'); eq(p.labelId, 'gagal');
});

check('a cancelled run is a state of its own, with its duration', () => {
  const p = modalPhase({ status: 'cancelled', t0: 2000, secs: 0.8 }, 999999);
  eq(p.status, 'cancelled'); eq(p.secs, 0.8); eq(p.label, 'cancelled'); eq(p.labelId, 'dibatalkan');
});

check('an unknown status falls back to idle instead of printing undefined', () => {
  const p = modalPhase({ status: 'weird' }, 0);
  eq(p.label, 'not run'); eq(p.labelId, 'belum dijalankan');
});

check('the dialog aborts its request when it closes', () => {
  /* the shipped code observes the dialog leaving the document and calls cancel(); that is what stops the fetch */
  ok(/MutationObserver[\s\S]{0,200}cancel\(\)/.test(html), 'no close → cancel wiring');
  ok(/ext\.addEventListener\('abort'/.test(html), 'apiJSON does not listen to an outside abort signal');
});

check('the part modal no longer auto-runs twice on open', () => {
  ok(!/if \(s\.supports\.length\) run\(\); else run\(\);/.test(html), 'the double auto-run is still there');
  ok(/paint\(\);\n\}/.test(html), 'the dialog does not paint its idle/last-solve state');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exitCode = 1;
