/* C.4 of 11 Dec 2026: a `not_finished` variant opens, with the server's own golden payload.
 *
 * Muse pressed variant 1 of brief 7 seven times and the viewport stayed "Empty design", with no error. The variant
 * was built: the server sent its mesh and its feature tree. The click asked `ok` (every contract item passed), so a
 * variant that was built but red had nothing to click. Now the click asks "is there something to show", and the
 * banner still says why the design is not done.
 *
 *   python3 -m http.server 3065 &
 *   BASE_URL=http://127.0.0.1:3065/index.html PW=<playwright/index.mjs> node tests/c4-open-not-finished.spec.mjs
 */
import { readFileSync } from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const golden = JSON.parse(readFileSync(root + 'tests/fixtures/golden/k1-not-finished.json', 'utf8'));
const JOB = golden.job;
const JOB_ID = 'golden-k1-not-finished';
const DOCS = process.env.DOCS || '/tmp/';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3065/index.html';
const PW = process.env.PW || '/tmp/pw/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);

let pass = 0; const fails = [];
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

const browser = await chromium.launch({ args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];

function mockSolver(page) {
  return page.route('**/*', async (route) => {
    const req = route.request(), path = new URL(req.url()).pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' },
      body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204,
      headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    if (/\/chat$/.test(path)) {
      return json(200, { success: true, intent: 'discuss', route: 'design_job', answer: 'Rule A runs this brief as a job.',
        job_id: JOB_ID, status: 'queued', stages: (JOB.stages || []).map((s) => ({ stage: s.stage, state: 'not_run' })),
        stage_count: (JOB.stages || []).length, concept_count: 1 });
    }
    if (/\/events$/.test(path)) return json(200, { success: true, events: [], next_after: 0 });
    /* the captured job keeps its variants at the top; the poll's body carries them under `result` too */
    if (path === `/design/job/${JOB_ID}`) return json(200, { success: true, job_id: JOB_ID, ...JOB,
      status: JOB.job_status || JOB.status || 'not_finished',
      result: { ...(JOB.result || {}), concepts: JOB.concepts || [], variants: JOB.concepts || [],
        built: JOB.built, label: JOB.label, checks: JOB.checks, one_status: JOB.one_status } });
    if (path === `/design/job/${JOB_ID}/choose`) return json(200, { success: true, chosen: req.postDataJSON() });
    if (/\/design\/job\//.test(path)) return json(200, { success: true, job_id: JOB_ID, status: 'not_finished' });
    if (new URL(req.url()).hostname === 'mock.local') return json(200, { success: true, usage: null, references: [], methods: [], health: 'ok' });
    return route.continue();
  });
}

const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await mockSolver(page);
await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
await page.evaluate(() => {
  const home = document.querySelector('#home'); if (home) { if (home.hide) home.hide(); else home.remove(); }
  document.body.classList.remove('at-home');
});
await page.evaluate((t) => window.__idris.chat(t), golden.brief || 'Design a part.');
await page.waitForSelector('.jv-row', { timeout: 60000 });

await check('the golden job is not finished, and its one variant is built', async () => {
  const dom = await page.evaluate(() => ({ rows: document.querySelectorAll('.jv-row').length,
    status: (document.querySelector('.job-h') || {}).innerText || '' }));
  ok(dom.rows >= 1, 'no variant row');
  ok(/not finished|belum selesai/i.test(dom.status), 'the panel does not say the job is not finished: ' + dom.status);
});

await check('every built variant is a button (a red one too)', async () => {
  const role = await page.evaluate(() => (document.querySelectorAll('.jv-row')[0] || {}).getAttribute
    ? document.querySelectorAll('.jv-row')[0].getAttribute('role') : null);
  eq(role, 'button', 'the built variant is not clickable');
});

await page.click('.jv-row:nth-child(1)');
await page.waitForFunction(() => document.querySelectorAll('#cadLeft ol.pft li').length > 0, null, { timeout: 60000 });
/* the tree is drawn from the recipe at once; the model appears when the browser builder has run it */
await page.waitForFunction(() => !!(window.__idris.state.part) && !document.querySelector('#vempty:not(.hide)'),
  null, { timeout: 90000 });

await check('the click opens the mesh and the server\'s feature tree', async () => {
  const dom = await page.evaluate(() => ({ tree: document.querySelectorAll('#cadLeft ol.pft li').length,
    part: !!window.__idris.state.part, features: (window.__idris.state.part.features || []).length,
    empty: !!document.querySelector('#vempty:not(.hide)') }));
  ok(dom.tree >= 4, 'the tree is not filled: ' + dom.tree + ' rows');
  ok(dom.part, 'no part is open in the viewport');
  ok(dom.features >= 4, 'the part in the viewport has no features: ' + dom.features);
  ok(!dom.empty, 'the viewport still says "Empty design"');
});

await check('the red banner still says the design is not finished', async () => {
  const said = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
  ok(/not finished|belum selesai/i.test(said), 'no "not finished" banner on screen');
});

await check('the tree is editable, not a picture', async () => {
  const edit = await page.evaluate(() => ({ props: !!document.querySelector('#cadProps'),
    step: document.querySelectorAll('#cadLeft ol.pft li .pfn').length }));
  ok(edit.step >= 4, 'the tree rows are not buttons: ' + edit.step);
});

await check('no page error anywhere in the flow', () => {
  ok(!errors.length, errors.join(' | '));
});

await page.screenshot({ path: DOCS + 's89-not-finished-variant-open-1366.png' });

await browser.close();
if (fails.length) { console.log(`\n${fails.length} check(s) failed, ${pass} passed`); process.exit(1); }
console.log(`\n${pass} checks passed`);
