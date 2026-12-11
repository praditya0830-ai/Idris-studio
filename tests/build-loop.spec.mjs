/* Bagian 3 of 3 Dec 2026: the build runs the work loop, and the Studio shows the rounds.

Rule 11 / Arya's "tidak ada hasil sebagian": `POST /design/job/<id>/build` measures and checks the picked variant
round by round on the server, so a variant is `building` -> `round n · retrying` -> `done` only when every given
number and the visual check are green. This spec pins what the Studio does with that:

  1. clicking a preview shows "Building… round 1", then "round 2 · retrying" while the loop is still working;
  2. only the `done` row opens in the viewport (and only then can it be exported), with its feature tree;
  3. a built variant whose loop ended `not_checked` ("server kernel unavailable") never opens, and the card says so;
  4. "Run the work loop" is not offered for a variant a job built: its own build already ran the loop.

Everything on screen comes from this file's fixtures: no solver, no AI, no kernel on the server.

   python3 -m http.server 3066 &
   BASE_URL=http://127.0.0.1:3066/index.html PW=<playwright/index.mjs> node tests/build-loop.spec.mjs
*/
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3066/index.html';
const PW = process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));

const JOB_ID = 'bl-1';
const STAGES = ['read', 'research', 'calculate', 'concept', 'variants', 'show_and_choose'];
const BRIEF = 'design a rocket nozzle, inlet 70, throat 30, exit 90 mm';
const TREE = [
  { id: 'f1', type: 'sketch', name: 'Sketch on XZ', p: { prof: 'ents', plane: 'XZ' } },
  { id: 'f2', type: 'revolve', name: 'Revolve 360°', p: { sketch: 'f1', angle: 360, axis: [0, 0, 1] } },
];
const svg = (i) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140">`
  + `<rect x="30" y="20" width="${20 + i * 6}" height="100" fill="#dcdcdc" stroke="#333"/></svg>`;

const preview = (i) => ({
  variant: i, name: `Shape ${i}`, idea: 'a revolved bell', label: 'Preview — not built',
  built: false, ok: false, rung: null, cad: null, spec: null,
  preview: { state: 'ok', kind: 'sketch', label: 'Preview — not built', svg: svg(i), source: 'a 2D sketch (not built)' },
  score: { label: 'estimated from concept', values: [{ k: 'brief_fit', value: 0.4, unit: 'ratio', label: 'estimated from concept', source: 'fixture' }] },
  checks: { state: 'not_built', reason: 'nothing is measured or checked before it is built' },
});
const PREVIEWS = [1, 2].map(preview);

/* the three rounds the loop went through, as the job reports them after each poll */
const ROUND1 = { ...PREVIEWS[0], status: 'building', built: false, ok: false,
  work_loop: { status: 'building', round: 1, label: 'Building', message: 'round 1: measuring the first build' } };
const ROUND2 = { ...PREVIEWS[0], status: 'retrying', built: true, ok: true, rung: 'features', error: null,
  cad: { title: 'Shape 1', material: 'aluminium', code: '', fidelity: 'features', feature_tree: TREE, numbers: [] },
  features: TREE.map((f) => f.name), feature_count: 2, exportable: false,
  work_loop: { status: 'retrying', round: 2, label: 'Not finished — round 2',
    message: 'throat (given 30, measured 27): the loop is trying a different recipe' },
  checks: { state: 'running', all_green: false } };
const DONE = { ...PREVIEWS[0], status: 'done', built: true, ok: true, rung: 'features', error: null,
  cad: { title: 'Shape 1', material: 'aluminium', code: '', fidelity: 'features', feature_tree: TREE, numbers: [] },
  features: TREE.map((f) => f.name), feature_count: 2, exportable: true,
  work_loop: { status: 'done', round: 3, label: 'All contract items pass', message: 'All 2 given number(s) held on round 3.',
    checks: { all_green: true, checks: [{ name: 'throat', given: 30, observed: 30.1, state: 'pass' }] } },
  checks: { state: 'running', all_green: true } };
const NOT_CHECKED = { ...PREVIEWS[0], status: 'not_checked', built: true, ok: true, rung: 'features', error: null,
  cad: { title: 'Shape 1', material: 'aluminium', code: '', fidelity: 'features', feature_tree: TREE, numbers: [] },
  features: TREE.map((f) => f.name), feature_count: 2, exportable: false,
  work_loop: { status: 'not_checked', round: 0, label: 'Not checked — server kernel unavailable',
    message: 'Not checked: server kernel unavailable. Nothing on the server measured this variant, so it is not shown as done.' },
  checks: { state: 'not_checked' } };

let pass = 0; const fails = [];
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

/* the job, its build and its polls; `state.rows` is the variant row each poll reports */
function mockSolver(page, state) {
  return page.route('**/*', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' },
      body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204,
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    if (/\/chat$/.test(path)) {
      return json(200, { success: true, intent: 'discuss', route: 'design_job', answer: 'Rule A runs this brief as a job.',
        job_id: JOB_ID, status: 'queued', stages: STAGES.map((s) => ({ stage: s, state: 'not_run' })), stage_count: 6,
        concept_count: 2, estimate: { minutes_low: 1, minutes_high: 3, estimate_s: 60, class: 'simple', limit: null, basis: 'fixture' } });
    }
    if (path === `/design/job/${JOB_ID}/build`) {
      const body = req.postDataJSON() || {};
      state.builds.push(+body.variant);
      state.polling = +body.variant; state.polls = 0;
      return json(202, { success: true, status: 'building', variant: +body.variant, poll: `/design/job/${JOB_ID}` });
    }
    if (path === `/design/job/${JOB_ID}/choose`) { state.chooses.push(req.postDataJSON()); return json(200, { success: true, chosen: { variant: (req.postDataJSON() || {}).variant } }); }
    if (path === `/design/job/${JOB_ID}/events`) return json(200, { success: true, events: [], next_after: 0 });
    if (path === `/design/job/${JOB_ID}`) {
      const concepts = PREVIEWS.map((p) => ({ ...p }));
      if (state.polling) {
        state.polls += 1;
        const row = state.rounds[Math.min(state.polls, state.rounds.length) - 1];
        concepts[state.polling - 1] = { ...row };
        if (state.polls >= state.rounds.length) state.polling = null;
      }
      return json(200, { success: true, job_id: JOB_ID, status: 'done', stage: 'show_and_choose', rule: 'part', elapsed_s: 42,
        events: [], stages: STAGES.map((s) => ({ stage: s, state: s === 'show_and_choose' ? 'waiting' : 'done' })),
        result: { variants: concepts, concepts, built: concepts.filter((c) => c.built).length, rungs: {},
          basis: { numbers: [{ k: 'throat', value: 30, unit: 'mm', label: 'given', source: 'you' }], references: [], limits: [] } } });
    }
    if (/\/design\/job\//.test(path)) return json(200, { success: true, job_id: JOB_ID, status: 'running' });
    if (url.hostname === 'mock.local') return json(200, { success: true, usage: null, references: [], methods: [], health: 'ok' });
    return route.continue();
  });
}

async function openStudio(page) {
  await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
  await page.evaluate(() => {
    const home = document.querySelector('#home'); if (home) { if (home.hide) home.hide(); else home.remove(); }
    document.body.classList.remove('at-home');
  });
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
}

async function startJob(page, rounds) {
  const page2 = page;
  const state = { builds: [], chooses: [], polling: null, polls: 0, rounds };
  await mockSolver(page2, state);
  await openStudio(page2);
  await page2.evaluate((t) => window.__idris.chat(t), BRIEF);
  await page2.waitForSelector('.jv-row', { timeout: 60000 });
  return state;
}

/* ---- 1-2: the rounds, then only a done variant opens ------------------------------------------------------- */
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|GL Driver|WebGL|GPU stall|dbus|GPU/i.test(m.text())) errors.push('console: ' + m.text()); });
  /* each round is reported twice, so a slow runner still sees it: one poll is 1.5 s, a check is a few ms */
  const state = await startJob(page, [ROUND1, ROUND1, ROUND2, ROUND2, DONE]);

  await page.click('.jv-row:nth-child(1)');
  await page.waitForFunction(() => /round 1/.test((document.querySelector('.jv-building') || {}).textContent || ''),
    null, { timeout: 60000 });
  await check('the clicked card says "Building… round 1"', async () => {
    const t = await page.textContent('.jv-building');
    ok(/Building…/.test(t) && /round 1/.test(t), 'the card reads: ' + t);
  });
  await page.screenshot({ path: DOCS + 's89-building-round1-1366.png' });

  await page.waitForFunction(() => /round 2/.test((document.querySelector('.jv-building') || {}).textContent || ''),
    null, { timeout: 60000 });
  await check('a red round says "round 2 · retrying" while the loop tries another way', async () => {
    const t = await page.textContent('.jv-building');
    ok(/round 2/.test(t) && /retrying/.test(t), 'the card reads: ' + t);
  });
  await check('the model is not in the viewport while the loop is still red', async () => {
    const has = await page.evaluate(() => !!(window.__idris.state.part && window.__idris.state.part.fromJob));
    eq(has, false, 'a not-done variant was opened');
  });

  await page.waitForFunction(() => /All contract items pass/.test(document.querySelector('.jv-row:nth-child(1)')?.innerText || ''), null, { timeout: 90000 });
  await check('the card ends on "All contract items pass" and opens the built variant', async () => {
    const t = await page.$eval('.jv-row:nth-child(1)', (n) => n.innerText.replace(/\s+/g, ' ').trim());
    ok(/All contract items pass/.test(t), t);
    const rows = await page.$$eval('#cadLeft ol.pft > li', (n) => n.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    eq(rows.length, 2, 'tree rows: ' + JSON.stringify(rows));
  });
  await page.screenshot({ path: DOCS + 's89-all-checks-pass-1366.png' });

  await check('"Run the work loop" is not offered for a variant a job built', async () => {
    const shown = await page.evaluate(() => {
      const c = document.getElementById('wlChip');
      if (!c) return false;
      return getComputedStyle(c).display !== 'none';
    });
    eq(shown, false, 'the work loop chip is still shown for a job variant');
  });
  await page.close();
}

/* ---- 3: a not_checked variant never opens ------------------------------------------------------------------ */
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const state = await startJob(page, [NOT_CHECKED]);

  await page.click('.jv-row:nth-child(1)');
  await page.waitForFunction(() => /Not checked/.test(document.querySelector('.jv-row:nth-child(1)')?.innerText || ''), null, { timeout: 60000 });
  await check('a built variant with no kernel on the server says "Not checked", not done', async () => {
    const t = await page.$eval('.jv-row:nth-child(1)', (n) => n.innerText.replace(/\s+/g, ' ').trim());
    ok(/Not checked — server kernel unavailable/.test(t), t);
  });
  await check('it is never opened in the viewport, so it cannot be exported', async () => {
    const has = await page.evaluate(() => !!(window.__idris.state.part && window.__idris.state.part.fromJob));
    eq(has, false, 'a not_checked variant was opened');
    eq(state.chooses.length, 0, 'it was even chosen: ' + JSON.stringify(state.chooses));
  });
  await page.screenshot({ path: DOCS + 's89-not-checked-1366.png' });
  await page.close();
}

await check('no page errors', () => ok(errors.length === 0, errors.join('\n')));
await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log(fails.map(([n, e]) => `FAIL ${n}: ${e && e.message}`).join('\n')); process.exit(1); }
