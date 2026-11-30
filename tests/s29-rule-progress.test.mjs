/* S29: the assembly panel speaks rules B and C — "part 3 of 11", the stage it is in, a pause between parts,
 * and the AI code steps recorded as features IDRIS does not have yet.
 *
 * The engine sends these (rules of 29 Nov 2026); the panel's helpers are lifted out of index.html and evaluated
 * as they ship:
 *   * `progress.text` from the engine wins, the parts list is only the fallback;
 *   * the stage line names the stage the job is in, never a stage it did not reach;
 *   * Pause/Resume call the engine's own routes, and the poll stops on `paused`.
 *
 *   node tests/s29-rule-progress.test.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const html = readFileSync(root + 'index.html', 'utf8');

const grab = (name) => {
  const a = html.indexOf('function ' + name + '(');
  if (a < 0) throw new Error(name + ' not found in index.html');
  const b = html.indexOf('\n}\n', a) + 3;
  if (b < 3) throw new Error(name + ' is not a closed function in index.html');
  return html.slice(a, b);
};
const stubL = (en) => en;
const stubF = (v, d) => Number(v).toFixed(d);
const asmProgressText = new Function('L', 'f', grab('asmProgressText') + '\nreturn asmProgressText;')(stubL, stubF);
const asmStageText = new Function('L', 'f', grab('asmStageText') + '\nreturn asmStageText;')(stubL, stubF);

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what || 'expected true'); };

check('the engine\'s own words win: "part 3 of 11"', () => {
  const t = asmProgressText({ progress: { text: 'part 3 of 11' }, parts: [{ status: 'done' }] });
  ok(t === 'part 3 of 11', 'got: ' + t);
});

check('without progress the parts list is counted', () => {
  const parts = [{ status: 'done' }, { status: 'designing' }, { status: 'standard' }, { status: 'queued' }];
  ok(asmProgressText({ parts }) === '2/4', 'got: ' + asmProgressText({ parts }));
});

check('no parts at all is not "0/0" as a promise', () => {
  ok(asmProgressText({}) === '0/?', 'got: ' + asmProgressText({}));
});

check('the stage line names the rule and the stage the job is in', () => {
  const t = asmStageText({ rule: 'big_assembly', stages: [
    { stage: 'brief', state: 'done' }, { stage: 'part_design', state: 'running' },
    { stage: 'outputs', state: 'not_run' }] });
  ok(t.includes('big assembly'), 'rule missing: ' + t);
  ok(t.includes('part design'), 'stage missing: ' + t);
  ok(!t.includes('outputs'), 'a stage that did not run was named: ' + t);
});

check('a waiting stage (the review gate) is named too', () => {
  const t = asmStageText({ rule: 'mini_assembly', stages: [
    { stage: 'part_design', state: 'done' }, { stage: 'assembly_review', state: 'waiting' }] });
  ok(t.includes('mini assembly') && t.includes('assembly review'), 'got: ' + t);
});

check('a finished job names the last stage it reached', () => {
  const t = asmStageText({ rule: 'big_assembly', stages: [
    { stage: 'part_design', state: 'done' }, { stage: 'outputs', state: 'done' }] });
  ok(t.includes('outputs'), 'got: ' + t);
});

check('no stage table shows no stage line', () => {
  ok(asmStageText({}) === '', 'rendered text without stages');
  ok(asmStageText(null) === '', 'rendered text for a null job');
});

check('the panel uses the helpers and the engine\'s routes', () => {
  ok(html.includes('asmProgressText(a)'), 'the progress line does not use asmProgressText');
  ok(html.includes('asmStageText(a)'), 'the progress line does not use asmStageText');
  ok(html.includes('progress: d.progress') && html.includes('stages: d.stages'), 'the poll does not carry progress/stages');
  ok(html.includes('aiSteps: d.ai_code_steps'), 'the poll does not carry the AI code steps');
  ok(html.includes("'/pause'") && html.includes("'/resume'"), 'Pause/Resume do not call the engine routes');
  ok(/if \(d\.status === 'paused'\)/.test(html), 'the poll does not stop on a paused job');
  ok(html.includes('AI code step(s)'), 'the AI code step note is missing');
});

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
