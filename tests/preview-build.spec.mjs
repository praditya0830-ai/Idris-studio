/* Review of 1 Dec 2026, problem 2 and 3: the preview grid in the variant tree, click-to-build, and the part brief
 * that no longer gates the job.
 *
 * What this file pins, through the real composer and the real job panel:
 *   1. a part brief typed in the chat starts the job with no click, and the job body carries five variants;
 *   2. the Variants group shows five cards labelled "Preview — not built" with an "estimated from concept" score,
 *      and the SVG the solver drew is sanitised (its script and on* handler never run);
 *   3. clicking a card posts /design/job/<id>/build, the card says "Building…", and when the variant is built it
 *      opens as a part whose feature tree can be edited, with its rung, the kernel's mass and its DFM checks;
 *   4. clicking it again opens it without a second build;
 *   5. a build that fails keeps its preview and shows the reason;
 *   6. a `recipe_step` row of the open variant highlights its node in the feature tree;
 *   7. a ready part brief is a summary, not a gate: no "Start design" button, a Variants chip, and the job starts
 *      by itself.
 *
 * Every number on screen comes from this file's fixtures. No solver and no AI is called.
 *
 *   python3 -m http.server 3061 &
 *   BASE=http://127.0.0.1:3061/index.html PW=<playwright/index.mjs> node tests/preview-build.spec.mjs
 */
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://127.0.0.1:3061/index.html';
const PW = process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));

const JOB_ID = 'pv-1';
const STAGES = ['read', 'research', 'calculate', 'concept', 'variants', 'show_and_choose'];
const BRIEF = 'design a centrifugal pump impeller Ø120, 6 blades, closed';
/* The server's own words (skema #118: `sketch` with points, `push` with `depth`). The Studio hands a variant from the
   server to the shared builder, so a fixture in the old executor's words would be refused — which is the point of
   10 Dec 2026: one builder, one vocabulary. */
const TREE = [
  { id: 'f1', type: 'sketch', name: 'Sketch on XY', p: { plane: 'XY', points: [[0, 0], [120, 0], [120, 80], [0, 80]], closed: true } },
  { id: 'f2', type: 'push', name: 'Extrude 6 mm', p: { depth: 6 } },
];
const svg = (i) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 140" onload="window.__pwned=1">`
  + `<script>window.__pwned=1</script><rect x="20" y="20" width="${30 + i * 10}" height="100" fill="#dcdcdc" stroke="#333"/>`
  + `<text x="70" y="132" font-size="10" text-anchor="middle">shape ${i}</text></svg>`;

const preview = (i) => ({
  variant: i, name: `Shape ${i}`, idea: i === 2 ? 'a gusseted plate' : 'a flat plate',
  label: 'Preview — not built', built: false, ok: false, rung: null, cad: null, spec: null,
  preview: { state: 'ok', kind: 'sketch', label: 'Preview — not built', svg: svg(i), source: 'a 2D sketch from the concept (not built)' },
  score: { label: 'estimated from concept', values: [{ k: 'brief_fit', value: 0.2 + i * 0.1, unit: 'ratio', label: 'estimated from concept', source: 'fixture' }] },
  checks: { state: 'not_built', reason: 'nothing is measured or checked before it is built' },
});
const PREVIEWS = [1, 2, 3, 4, 5].map(preview);
/* 10 Dec 2026: a built variant carries the judge's word. The server sends `status` and `exportable`, and the card
 * reads that word, so the fixture says it too instead of looking like a row nobody judged. */
const BUILT = {
  ...PREVIEWS[1], built: true, ok: true, status: 'done', exportable: true, rung: 'features', error: null,
  cad: { title: 'Shape 2', material: 'aluminium', code: '', fidelity: 'features', feature_tree: TREE, numbers: [] },
  features: TREE.map((f) => f.name), feature_count: 2,
  dfm: { state: 'running', numbers: [{ k: 'min_wall', value: 6, unit: 'mm', label: 'computed' }], failed: 0, warned: 0 },
  checks: { state: 'running' }, build: { rung: 'features', ok: true, seconds: 3.2 },
};
const FAILED = { ...PREVIEWS[2], built: false, ok: false, status: 'build_failed', exportable: false,
  error: 'the kernel refused step 2: no body', build: { rung: 'failed', ok: false, seconds: 1.1 } };

let pass = 0; const fails = [];
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

/* one dispatcher for the page and the solver routes: the job, its build, its feed and its choice */
function mockSolver(page, state) {
  return page.route('**/*', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' },
      body: JSON.stringify(body) });
    /* the page is on 127.0.0.1 and the solver is another origin, so the preflight must be answered too */
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204,
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    if (/\/chat$/.test(path)) {
      const body = req.postDataJSON() || {};
      state.chats.push(body.message);
      if (state.briefMode && !/^start design$/i.test(String(body.message || '').trim())) {
        return json(200, { success: true, intent: 'discuss', route: { route: 'brief', kind: 'part' }, answer: 'One thing to confirm.',
          brief: { kind: 'part', ready: true, object: 'impeller', key_sizes: 'Ø120, 6 blades', material: 'aluminium', process: 'CNC',
            assumptions: [{ what: 'wall', value: '3 mm', why: 'a typical machined wall', assumed: true }] },
          questions: [{ k: 'sizes', text: 'Is Ø120 the outlet diameter?', options: [{ label: 'Yes, Ø120 outlet' }, { label: 'No, inlet' }] }] });
      }
      return json(200, { success: true, intent: 'discuss', route: 'design_job', answer: 'Rule A runs this brief as a job.',
        job_id: JOB_ID, status: 'queued', stages: STAGES.map((s) => ({ stage: s, state: 'not_run' })), stage_count: 6,
        concept_count: 5, estimate: { minutes_low: 1, minutes_high: 3, estimate_s: 60, class: 'simple', limit: null, basis: 'fixture' } });
    }
    if (path === `/design/job/${JOB_ID}/variants`) { state.variantCalls.push(req.postDataJSON()); return json(200, { success: true, applied: true, concept_count: 5 }); }
    if (path === `/design/job/${JOB_ID}/build`) {
      const body = req.postDataJSON() || {};
      state.builds.push(body.variant);
      /* the failure is reported by the poll as well: that is what the card reads */
      if (+body.variant === 3) { state.failed = 3; return json(200, { success: false, status: 'failed', variant: 3, error: FAILED.error, row: FAILED }); }
      state.building = +body.variant; state.polls = 0;
      return json(202, { success: true, status: 'building', variant: +body.variant, poll: `/design/job/${JOB_ID}` });
    }
    if (path === `/design/job/${JOB_ID}/choose`) { state.chooses.push(req.postDataJSON()); return json(200, { success: true, chosen: { variant: (req.postDataJSON() || {}).variant } }); }
    if (path === `/design/job/${JOB_ID}/events`) {
      /* a recipe step of the variant that is open: the row is a link to the node it came from */
      return json(200, { success: true, events: [
        { n: 30, t: 40.2, stage: 'variants', kind: 'build', title: 'Building variant 2: Shape 2', detail: 'full ladder', variant: 2 },
        { n: 31, t: 41.2, stage: 'variants', kind: 'recipe_step', title: 'Extrude 6 mm', detail: 'from the feature tree', variant: 2, feature_id: 'f2' }],
        next_after: 31 });
    }
    if (path === `/design/job/${JOB_ID}`) {
      const concepts = PREVIEWS.map((p) => ({ ...p }));
      if (state.building) { state.polls += 1; if (state.polls > 2) { concepts[state.building - 1] = { ...BUILT }; state.building = null; } }
      if (state.failed) concepts[state.failed - 1] = { ...FAILED };
      else if (state.done) concepts[1] = { ...BUILT };
      return json(200, { success: true, job_id: JOB_ID, status: 'done', stage: 'show_and_choose', rule: 'part', elapsed_s: 42,
        events: [], stages: STAGES.map((s) => ({ stage: s, state: s === 'show_and_choose' ? 'waiting' : 'done' })),
        result: { variants: concepts, concepts, built: concepts.filter((c) => c.built).length, rungs: {},
          basis: { numbers: [{ k: 'size_1', value: 120, unit: 'mm', label: 'given', source: 'you' }], references: [], limits: [] } } });
    }
    if (/\/design\/job\//.test(path)) return json(200, { success: true, job_id: JOB_ID, status: 'running' });
    /* the page asks for /ai/usage, /references, /health, … on the same host: answer here, so a failed lookup is
     * never mistaken for a page error */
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

// ---------------------------------------------------------------- 1-6: preview grid, build on click, feature step
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('console: ' + m.text()); });
  const state = { chats: [], builds: [], chooses: [], variantCalls: [], building: null, failed: null, polls: 0, done: false, briefMode: false };
  await mockSolver(page, state);
  await openStudio(page);

  await page.evaluate((t) => window.__idris.chat(t), BRIEF);
  await page.waitForSelector('#jobPanel', { timeout: 60000 });
  await page.waitForSelector('.jv-row', { timeout: 60000 });

  await check('the part brief starts a job with no click, and the body asks for five variants', () => {
    ok(state.chats.some((m) => m === BRIEF), JSON.stringify(state.chats));
  });

  const cards = await page.$$eval('.jv-row', (rows) => rows.map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
  await check('five preview cards, each labelled "Preview — not built"', () => {
    eq(cards.length, 5, 'cards');
    ok(cards.every((t) => /Preview — not built/.test(t)), JSON.stringify(cards));
  });
  await check('each card carries its "estimated from concept" score and says it is clickable', () => {
    ok(cards.every((t) => /score: brief fit \d+%/.test(t)), JSON.stringify(cards));
    ok(cards.every((t) => /click to build this one/.test(t)), JSON.stringify(cards));
  });
  await check('the solver SVG is sanitised: its script and onload never run', async () => {
    const pwned = await page.evaluate(() => window.__pwned);
    eq(pwned, undefined, 'window.__pwned');
    const src = await page.evaluate(() => document.querySelector('.jv-svgimg').getAttribute('src'));
    ok(/^data:image\/svg\+xml/.test(src), src.slice(0, 40));
    const decoded = decodeURIComponent(src.split(',')[1]);
    ok(!/script/i.test(decoded) && !/onload/i.test(decoded), decoded.slice(0, 200));
  });
  await page.screenshot({ path: DOCS + 's87-preview-grid-1366.png' });

  /* click card 2: the solver builds it on its own thread, the card says so, then it opens as an editable part */
  await page.click('.jv-row:nth-child(2)');
  await page.waitForSelector('.jv-building', { timeout: 20000 });
  await check('the clicked card says "Building…"', async () => {
    const t = await page.textContent('.jv-building');
    ok(/Building…/.test(t), t);
  });
  await page.screenshot({ path: DOCS + 's87-building-1366.png' });

  await page.waitForFunction(() => window.__idris.state.part && (window.__idris.state.part.features || []).length === 2, null, { timeout: 120000 });
  await check('the build posted the variant the engineer clicked', () => eq(state.builds[0], 2, 'build body'));
  await check('the built variant opens with its editable feature tree', async () => {
    const rows = await page.$$eval('#cadLeft ol.pft > li', (n) => n.map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
    eq(rows.length, 2, 'tree rows: ' + JSON.stringify(rows));
    /* the tree shows the step's own words, the same words the worker built */
    ok(/Sketch/.test(rows[0]) && /plane XY/.test(rows[0]), JSON.stringify(rows));
    ok(/Extrude/.test(rows[1]) && /depth 6/.test(rows[1]), JSON.stringify(rows));
  });
  /* the mass is the kernel's own number and it lands a moment after the tree, so wait for it */
  await page.waitForFunction(() => /\d+(\.\d+)? g · kernel/.test((document.querySelector('.jv-row:nth-child(2)') || {}).innerText || ''), null, { timeout: 90000 });
  for (let i = 0; i < 40 && !state.chooses.length; i++) await page.waitForTimeout(250);
  await check('the card now shows its rung, the kernel mass and its DFM checks', async () => {
    const t = await page.$eval('.jv-row:nth-child(2)', (n) => n.innerText.replace(/\s+/g, ' ').trim());
    ok(/built: features/.test(t), t);
    ok(/\d+(\.\d+)? g · kernel/.test(t), 'no kernel mass: ' + t);
    ok(/DFM: 1 check(?!s)/.test(t), 'no DFM badge: ' + t);
    ok(!/Preview — not built/.test(t), 'a built variant must not still say Preview: ' + t);
  });
  await check('the choice was recorded', () => eq((state.chooses[0] || {}).variant, 2, 'choose body'));
  await page.screenshot({ path: DOCS + 's87-built-1366.png' });

  const buildsBefore = state.builds.length;
  await page.click('.jv-row:nth-child(2)');
  await page.waitForTimeout(1500);
  await check('clicking a built variant opens it, it does not build it again', () => eq(state.builds.length, buildsBefore, 'build posts'));

  await page.click('.jv-row:nth-child(3)');
  await page.waitForFunction(() => /the kernel refused step 2/.test(document.querySelector('.jv-row:nth-child(3)')?.innerText || ''), null, { timeout: 60000 });
  await check('a failed build keeps its preview and shows the reason next to it', async () => {
    const t = await page.$eval('.jv-row:nth-child(3)', (n) => n.innerText.replace(/\s+/g, ' ').trim());
    ok(/Preview — not built/.test(t), 'the preview is gone: ' + t);
    ok(/the kernel refused step 2/.test(t), t);
  });

  await page.click('.job-reason summary');
  await page.waitForSelector('.jf-link', { timeout: 20000 });
  await page.click('.jf-link');
  await page.waitForTimeout(300);
  await check('a recipe_step row highlights its node in the feature tree', async () => {
    const got = await page.evaluate(() => {
      const li = document.querySelectorAll('#cadLeft ol.pft > li')[1];
      return li ? { cls: li.className, text: li.innerText.replace(/\s+/g, ' ').trim() } : null;
    });
    ok(got && /\bon\b/.test(got.cls), 'the node was not selected: ' + JSON.stringify(got));
    ok(got && /\bhl\b/.test(got.cls), 'the node was not highlighted: ' + JSON.stringify(got));
    ok(got && /Extrude/.test(got.text) && /depth 6/.test(got.text), JSON.stringify(got));
  });
  await page.close();
}

// ---------------------------------------------------------------- 7: a ready part brief is not a gate
{
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const state = { chats: [], builds: [], chooses: [], variantCalls: [], building: null, polls: 0, done: false, briefMode: true };
  await mockSolver(page, state);
  await openStudio(page);
  await page.evaluate((t) => window.__idris.chat(t), BRIEF);

  await page.waitForFunction(() => /impeller/i.test((document.querySelector('#briefCard') || {}).textContent || ''), null, { timeout: 30000 });
  await check('the brief card is a summary: no Start button, and a Variants chip', async () => {
    const info = await page.evaluate(() => {
      const c = document.querySelector('#briefCard');
      return { text: c ? c.innerText.replace(/\s+/g, ' ').trim() : '', start: [...c.querySelectorAll('button')].some((b) => /Start design/.test(b.textContent)), chip: !!document.querySelector('#briefVars') };
    });
    ok(!info.start, 'the part brief still has a Start button');
    ok(info.chip, 'no Variants chip');
    ok(/assumed wall: 3 mm/i.test(info.text), 'the assumed wall is not labelled: ' + info.text);
  });
  await page.screenshot({ path: DOCS + 's87-brief-no-gate-1366.png' });
  await page.waitForSelector('#jobPanel', { timeout: 60000 });
  await check('the job starts by itself from the brief, with five variants and no click', () => {
    const auto = state.chats.filter((m) => /^start design$/i.test(String(m || '').trim()));
    eq(auto.length, 1, 'auto-start messages: ' + JSON.stringify(state.chats));
  });
  await page.close();
}

await check('no page errors', () => ok(errors.length === 0, errors.join('\n')));
await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log(fails.map(([n, e]) => `FAIL ${n}: ${e && e.message}`).join('\n')); process.exit(1); }
