/* Bagian 4 (6 Dec 2026) — the wiring, checked without a browser:
 *
 *   - an edit in the feature tree is detected by the tree's own signature and sent to the server;
 *   - the request is POST /design/job/<id>/recheck with the tree in the worker's vocabulary;
 *   - the panel reads the server's rows: the item the server called red is marked, the header cannot say all pass;
 *   - the browser never writes a check state of its own (no local verdict, no contract edit).
 *
 * The browser behaviour itself is exercised in tests/t45-recheck-after-edit.spec.mjs.
 */
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
let pass = 0; const fails = [];
const ok = (c, what) => { if (!c) { fails.push(what); console.log('  FAIL ' + what); } else { pass++; console.log('  ok   ' + what); } };

const recheck = html.slice(html.indexOf('function jobStepsOf('), html.indexOf('let jobRecheckTimer'));

ok(html.includes('async function jobRecheck('), 'no jobRecheck function');
ok(/apiJSON\(`\/design\/job\/\$\{encodeURIComponent\(job\.id\)\}\/recheck`/.test(recheck),
  'the recheck does not POST to /design/job/<id>/recheck');
ok(recheck.includes('steps,'), 'the edited tree is not sent as `steps`');
ok(html.includes("f.type !== 'ai_code_step'"), 'a step this build cannot send is not filtered out');
ok(html.includes('if (edited) scheduleJobRecheck();'), 'an edited tree is never sent: no trigger in rebuildPart');
ok(/const sig = JSON\.stringify\(state\.part\.features \|\| \[\]\)/.test(html),
  'the edit is not detected from the feature tree itself');
ok(html.includes("class: brokeNow ? 'ck-broken' : null"), 'the row the server called red is not marked');
ok(html.includes("'data-broke-now': brokeNow ? '1' : null"), 'the broken row carries no marker for the test');
ok(html.includes('jobRecheckNote(job)'), 'the panel has no note for the recheck');
ok(html.includes("id: 'jobRecheck'"), 'the recheck note has no id for the test');
ok(html.includes("job.recheck = { state: d.success ? 'pass' : 'broken'"),
  'the state does not come from the server answer');
ok(!/job\.recheck\s*=\s*\{\s*state:\s*'pass'[^}]*\}\s*;?\s*\/\/\s*local/.test(recheck),
  'the browser decides a pass by itself');
ok(html.includes('if (d.contract) { job.contract = d.contract;'),
  'the panel does not use the rows the server sent back');
ok(!/contract\.items\.push|contract\.items\[[^\]]+\]\s*=/.test(html),
  'the browser edits the contract items');
ok(html.includes("jobAllPass(rows) ? h('span', { class: 'ck-pass-all' }"), 'the all-pass header changed shape');
ok(html.includes(": h('span', { class: 'ck-not-all' }"), 'the not-all-pass header is gone');

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
