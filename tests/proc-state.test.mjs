/* Bagian 3 of 10 Dec 2026: the process bar drew the work loop's own words as "not run".
 *
 * The solver's rounds say `pass` (a round that passed), `round`/`retrying` (a round in progress) and `escalated`
 * (the round went to the stronger model). `procRowState` only knew done/running/waiting/not_run, so every one of
 * them fell through to "not run" and the bar told the engineer the stage had not started. This runs the shipped
 * function instead of reading its source.
 *
 *   node tests/proc-state.test.mjs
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
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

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
const ctx = { String, Array, Object, Number, console };
vm.createContext(ctx);
vm.runInContext(source('procRowState') + '\nglobalThis.__procRowState = procRowState;', ctx);
const state = ctx.__procRowState;

check('a round that passed is a finished stage, not "not run"', () => {
  eq(state({ state: 'pass' }), 'done', 'pass');
  eq(state({ state: 'passed' }), 'done', 'passed');
});

check('a round in progress and a retry are running', () => {
  eq(state({ state: 'round' }), 'running', 'round');
  eq(state({ state: 'retrying' }), 'running', 'retrying');
});

check('an escalated round is waiting on the stronger model, not "not run"', () => {
  eq(state({ state: 'escalated' }), 'waiting', 'escalated');
});

check('the five words the table already knew keep their meaning', () => {
  eq(state({ state: 'done' }), 'done', 'done');
  eq(state({ state: 'running' }), 'running', 'running');
  eq(state({ state: 'waiting' }), 'waiting', 'waiting');
  eq(state({ state: 'not_checked' }), 'not_checked', 'not_checked');
  eq(state({ state: 'failed' }), 'failed', 'failed');
  eq(state({ state: 'fail' }), 'failed', 'fail');
});

check('a row with no state, and a word the worker does not use, stay "not run"', () => {
  eq(state({}), 'not_run', 'empty');
  eq(state(null), 'not_run', 'null');
  eq(state({ state: 'someday' }), 'not_run', 'someday');
});

console.log(`\n${fails.length} check(s) failed, ${pass} passed`);
process.exit(fails.length ? 1 : 0);
