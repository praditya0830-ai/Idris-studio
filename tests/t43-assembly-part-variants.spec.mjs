/* T43: the variants of each part of an assembly, in the assembly panel (Bagian 3).
 *
 * The engine designs every custom part with rule A and keeps three variants per part
 * (tests/fixtures/assembly/job-mini-choice.json, job-big-review.json - the shape the solver's
 * `/assembly/design/<id>` poll and `/assembly/job/<id>/choose` answer with since 30 Nov 2026).
 *
 *   1. rule B: the job stops at `awaiting_part_choice`; the panel lists one card per custom part with its three
 *      variants, a variant that did not build cannot be clicked, the stage bar shows `part_design` waiting (not
 *      running, not done) and the assembly is not assembled;
 *   2. clicking a variant posts {part_id, variant} to /choose;
 *   3. "Use the recommended ones" posts {action: "recommended"}, and when the job moves to the review the choice
 *      gate is gone and the review gate is shown;
 *   4. rule C: at the review each part keeps its alternatives as "Swap to N" chips, and a swap posts {part_id, variant}
 *      without a redesign;
 *   5. one screenshot at 1366x768.
 *
 *   BASE=http://127.0.0.1:3031/index.html PW=/tmp/pw2/node_modules/playwright/index.mjs node tests/t43-assembly-part-variants.spec.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://127.0.0.1:3031/index.html';
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const mini = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/assembly/job-mini-choice.json', import.meta.url))));
const big = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/assembly/job-big-review.json', import.meta.url))));
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];

/* A page whose solver answers the chat with an assembly job, the poll with `job`, and records every /choose. */
async function open(fixture, jobId) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const posts = [];
  let state = fixture;
  await page.route('**/*', (route) => {
    const req = route.request();
    const url = req.url();
    const body = req.postData() || '';
    const json = (o, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
    if (/\/assembly\/job\/[^/]+\/choose$/.test(url)) {
      posts.push(JSON.parse(body));
      return json(miniAfterChoice(state, JSON.parse(body)));
    }
    if (/\/assembly\/design\/[^/]+$/.test(url)) { state = fixture; return json(fixture); }
    if (/\/assembly\/design$/.test(url)) return json({ success: true, job_id: jobId, status: 'queued' });
    if (/\/chat$/.test(url)) return json({ success: true, intent: 'discuss', answer: 'Two custom parts and the screws.',
      assembly: { job_id: jobId, plan: fixture.plan } });
    return route.continue();
  });
  await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.remove(); document.body.classList.remove('at-home'); });
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
  await page.evaluate(() => window.__idris.chat('assembly: a sealed enclosure with a screw-on lid'));
  await page.waitForSelector('#asmPanel', { timeout: 60000 });
  return { page, posts };
}
/* The choice route's answer, as the solver writes it: the job's own parts, still awaiting the rest, or the gate. */
function miniAfterChoice(job, body) {
  const all = body.action === 'recommended' ? null : body.part_id;
  const parts = (job.parts || []).map((pt) => (all == null || pt.id === all)
    ? { ...pt, status: 'done', chosen: body.action === 'recommended' ? 0 : body.variant - 1 } : pt);
  const still = parts.filter((pt) => pt.status === 'awaiting_part_choice').map((pt) => pt.id);
  const reviewing = still.length === 0;
  const stages = (job.stages || []).map((s) => s.stage === 'part_design'
    ? { ...s, state: reviewing ? 'done' : 'waiting' } : s.stage === 'joining_manufacturing' && reviewing
      ? { ...s, state: 'waiting' } : s);
  return { ...job, parts, status: reviewing ? 'awaiting_review' : 'awaiting_part_choice',
    stage: reviewing ? 'joining_manufacturing' : 'part_design', stages, choice_needed: still,
    review: reviewing ? { parts: [] } : null };
}

/* ---- 1-3: rule B, one variant per part ---- */
const a = await open(mini, 'asm-mini');
await a.page.waitForSelector('#asmChoiceGate', { timeout: 60000 });
await a.page.waitForTimeout(400);
const look = () => a.page.evaluate(() => {
  const gate = document.querySelector('#asmChoiceGate');
  const bar = [...document.querySelectorAll('#procBar li')].map((li) => ({ stage: li.getAttribute('data-stage'), state: li.getAttribute('data-state') || li.className }));
  /* the engine's stage name is on the li's button (the bar's own attribute), the state is the li's class */
  const wait = [...document.querySelectorAll('#procBar li')].find((li) => {
    const b = li.querySelector('button');
    return /part_design/.test((b && b.getAttribute('data-stage')) || li.getAttribute('data-stage') || '');
  });
  return {
    gate: gate ? gate.innerText.replace(/\s+/g, ' ').trim() : '',
    cards: [...document.querySelectorAll('#asmChoiceGate li.arg-p')].map((li) => ({ part: li.getAttribute('data-part'), n: +li.getAttribute('data-choices') })),
    buttons: [...document.querySelectorAll('#asmChoiceGate button[data-variant]')].map((b) => ({ part: b.getAttribute('data-part'), variant: +b.getAttribute('data-variant'), disabled: b.disabled, on: b.getAttribute('aria-pressed') })),
    recommended: !!document.querySelector('#asmUseRecommended'),
    review: !!document.querySelector('#asmReviewGate'),
    bar, waitClass: wait ? wait.className : '', waitState: wait ? wait.getAttribute('data-state') : '',
    assemble: [...document.querySelectorAll('#asmPanel button')].filter((b) => /^(Assemble|Rakit)$/.test(b.textContent.trim())).length,
  };
});
let v = await look();
check('rule B opens a choice gate with one card per custom part', () => {
  ok(v.cards.length === 2, 'cards: ' + JSON.stringify(v.cards));
  ok(v.cards.every((c) => c.n === 3), 'each card shows its three variants: ' + JSON.stringify(v.cards));
});
check('every part lists its three variants, the failed one cannot be clicked', () => {
  ok(v.buttons.length === 6, 'variant buttons: ' + v.buttons.length);
  ok(v.buttons.filter((b) => b.variant === 3).every((b) => b.disabled), 'a variant that did not build is clickable');
  ok(v.buttons.filter((b) => b.variant === 1 || b.variant === 2).every((b) => !b.disabled), 'a built variant is disabled');
  ok(/built by: features/.test(v.gate) && /built by: hybrid/.test(v.gate), 'the rung is shown: ' + v.gate);
});
check('the stage bar shows part_design waiting, not done and not running', () => {
  ok(/waiting/.test(v.waitClass), 'part_design: ' + v.waitClass);
  ok(!/done|run/.test(v.waitClass), 'part_design is drawn as done: ' + v.waitClass);
});
check('the assembly is not assembled while a choice is open', () => ok(v.assemble === 0, 'assemble button: ' + v.assemble));
check('the review gate is not shown for an open choice', () => ok(v.review === false, 'review gate shown'));

writeFileSync(DOCS + 'assembly-part-variants-1366.png', await a.page.screenshot({ animations: 'disabled' }));

await a.page.click('#asmChoiceGate li[data-part="enclosure"] button[data-variant="2"]');
await a.page.waitForTimeout(500);
check('clicking a variant posts {part_id, variant} to /choose', () => {
  ok(a.posts.length === 1, 'posts: ' + JSON.stringify(a.posts));
  ok(a.posts[0].part_id === 'enclosure' && a.posts[0].variant === 2, 'post: ' + JSON.stringify(a.posts[0]));
});
v = await look();
check('the chosen variant is marked, the other part still waits', () => {
  ok(v.buttons.some((b) => b.part === 'enclosure' && b.variant === 2 && b.on === 'true'), 'chosen not marked');
  ok(/chosen: 2/i.test(v.gate), 'the choice is shown: ' + v.gate);   // the gate heading is drawn uppercase
  ok(v.cards.length === 2, 'the gate closed before every part had a choice');
});

await a.page.click('#asmUseRecommended');
await a.page.waitForTimeout(600);
check('"Use the recommended ones" posts {action: "recommended"}', () => {
  const last = a.posts[a.posts.length - 1];
  ok(last && last.action === 'recommended', 'posts: ' + JSON.stringify(a.posts));
});
await a.page.waitForSelector('#asmReviewGate', { timeout: 30000 });
v = await look();
check('after the choice the job moves to the review', () => ok(v.review === true, 'review gate missing'));
check('the choice gate is gone once every part is chosen', () => ok(v.gate === '', 'choice gate still open: ' + v.gate));

/* ---- 4: rule C, swap an alternative at the review ---- */
const b = await open(big, 'asm-big');
await b.page.waitForSelector('#asmReviewGate', { timeout: 60000 });
await b.page.waitForTimeout(400);
const swaps = await b.page.evaluate(() => [...document.querySelectorAll('#asmReviewGate button[data-do="swap"]')]
  .map((x) => ({ part: x.closest('li').getAttribute('data-part'), variant: +x.getAttribute('data-variant'), label: x.textContent.trim() })));
check('every part at the review keeps the alternative that built as a swap chip', () => {
  /* variant 1 is chosen and variant 3 did not build, so exactly one alternative is left per part */
  ok(swaps.length === 2, 'swap chips: ' + JSON.stringify(swaps));
  ok(swaps.every((s) => s.variant === 2), 'a failed variant is offered as a swap: ' + JSON.stringify(swaps));
  ok(swaps.every((s) => /Swap to 2 \(hybrid\)/.test(s.label)), 'label: ' + JSON.stringify(swaps));
});
await b.page.click('#asmReviewGate li[data-part="frame"] button[data-do="swap"][data-variant="2"]');
await b.page.waitForTimeout(500);
check('swapping posts {part_id, variant} and does not redesign', () => {
  ok(b.posts.length === 1, 'posts: ' + JSON.stringify(b.posts));
  ok(b.posts[0].part_id === 'frame' && b.posts[0].variant === 2, 'post: ' + JSON.stringify(b.posts[0]));
  ok(!('action' in b.posts[0]), 'a swap must not carry a review action');
});
check('no page error', () => ok(errors.length === 0, errors.join('; ')));

console.log(`\n${pass}/${pass + fails.length} checks passed`);
await browser.close();
if (fails.length) { for (const [n, e] of fails) console.log('FAILED ' + n + ': ' + (e && e.message)); process.exit(1); }
