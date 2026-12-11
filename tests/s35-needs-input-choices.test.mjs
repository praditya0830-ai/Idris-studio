/* D.2 of 11 Dec 2026: the two sides of a conflict are buttons, and picking one starts the same brief again with
 * the choice as `decision`.
 *
 * The page runs the shipped `jobChoices` / `jobChoose` / `startDesignJob` source, with a stub `h`, `L`, `say` and a
 * stand-in for the job POST, so a button that is only drawn (and never sends anything) fails here.
 */
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const html = readFileSync(root + 'index.html', 'utf8');

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const between = (a, b) => {
  const i = html.indexOf(a), j = html.indexOf(b, i + a.length);
  ok(i >= 0 && j > i, `cannot find ${a} … ${b}`);
  return html.slice(i, j);
};

const src = between('function jobChoices(job)', 'function jobRevert(job, itemId)');

/* a tiny `h` that records the tree: tag, props, children */
const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids: kids.flat().filter((k) => k != null) });
const L = (en) => en;
const sent = [];
const para = (t) => ({ t });
const say = () => {};
const startDesignJob = (message, ctx, count, decision) => sent.push({ message, ctx, count, decision });

const run = new Function('h', 'L', 'say', 'para', 'startDesignJob', 'briefVars',
  `${src}\nreturn { jobChoices, jobChoose };`);
const { jobChoices, jobChoose } = run(h, L, say, para, startDesignJob, 5);

const JOB = {
  status: 'needs_input', message: 'Design a bracket: plate 100x60x5 mm with a Ø200 mm hole in the middle', ctx: null,
  conceptCount: 3,
  questions: [{ k: 'c1', question: 'Dua angka ini tidak bisa benar bersamaan.', free_text: true, options: [
    { k: 'keep-hole', side: 'hole', item: 'f1', label: 'Pakai Ø200 → pelat diperbesar (ukuran pelat jadi assumed)',
      effect: 'the plate size becomes assumed' },
    { k: 'keep-plate', side: 'plate', item: 'd1', label: 'Pertahankan pelat 100x60x5 → lubang diperkecil (Ø jadi assumed)',
      effect: 'the hole becomes assumed' }] }],
};

check('two buttons, one for each side of the conflict', () => {
  const buttons = jobChoices(JOB);
  ok(buttons.length === 2, 'buttons: ' + buttons.length);
  ok(buttons.every((b) => b.tag === 'button'), 'a choice is not a button');
  ok(buttons[0].props['data-side'] === 'hole' && buttons[1].props['data-side'] === 'plate');
  ok(/Ø200/.test(buttons[0].kids[0]) && /Pertahankan pelat/.test(buttons[1].kids[0]));
});

check('a job with no options draws no buttons', () => {
  ok(jobChoices({ status: 'needs_input', questions: [{ k: 'wall', question: '3 mm?' }] }).length === 0);
  ok(jobChoices({ status: 'done', questions: JOB.questions }).length === 0, 'a done job offered a choice');
});

check('picking a side asks for the same brief with the choice as `decision`', () => {
  sent.length = 0;
  jobChoose(JOB, JOB.questions[0], JOB.questions[0].options[1]);
  ok(sent.length === 1, 'the click started ' + sent.length + ' jobs');
  const s = sent[0];
  ok(s.message === JOB.message, 'the brief changed: ' + s.message);
  ok(s.count === 3, 'the variant count was lost: ' + s.count);
  ok(s.decision.side === 'plate' && s.decision.item === 'd1', JSON.stringify(s.decision));
  ok(s.decision.by === 'pilihan engineer', 'the change is not labelled as the engineer’s: ' + s.decision.by);
  ok(s.decision.conflict === 'c1', 'the conflict id is not carried');
});

check('a job that is not asking for input starts nothing', () => {
  sent.length = 0;
  jobChoose({ ...JOB, status: 'done' }, JOB.questions[0], JOB.questions[0].options[0]);
  ok(sent.length === 0, 'a done job started a new one on a click');
});

check('the job POST carries the decision, and the job keeps its brief and count', () => {
  const start = between('async function startDesignJob', '/** Apply one answer from `GET /design/job/<id>`');
  ok(/decision: decision \|\| undefined/.test(start), 'the POST body has no decision');
  ok(/ctx: ctx \|\| null, decision: decision \|\| null/.test(start), 'the job does not keep its context/decision');
  ok(/startDesignJob\(job\.message, job\.ctx \|\| null, job\.conceptCount \|\| briefVars, decision\)/.test(html),
    'the click does not pass the decision on');
});

check('the panel draws the buttons in the needs_input box', () => {
  const box = between("if ((job.status === 'needs_input' || job.status === 'failed')", '/* rule A: the variant count');
  ok(/jobChoices\(job\)/.test(box) && /job-choices/.test(box), 'the panel has no choice row');
});

if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
