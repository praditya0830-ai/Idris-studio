/* T42: typing a part brief in the chat starts rule A's job, and the six-stage bar appears by itself (Bagian 1).
 *
 * The solver's reply is the one main.py writes since 30 Nov 2026: route "design_job" (a string), job_id, the six
 * stages, the estimate and rule A's five variants. The job is the real fixture of T41
 * (tests/fixtures/design-flow/job-part.json). Nothing here needs a key or a solver.
 *
 *   1. no "Design it as a background job" chip exists any more (the design is a job, not an option);
 *   2. the reply starts the job and the job is polled;
 *   3. #proc draws rule A's six stages from the job, in order, with the estimate above it;
 *   4. one screenshot at 1366x768.
 *
 *   BASE=http://127.0.0.1:3031/index.html PW=/tmp/pw2/node_modules/playwright/index.mjs node tests/t42-chat-starts-job.spec.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://127.0.0.1:3031/index.html';
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const job = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/design-flow/job-part.json', import.meta.url))));
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const ESTIMATE = { minutes_low: 1, minutes_high: 3, estimate_s: 60, class: 'simple', limit: null,
  basis: 'initial range (no design measured yet)' };
const STAGES = ['read', 'research', 'calculate', 'concept', 'variants', 'show_and_choose'];
const BRIEF = 'Design an L bracket from 6 mm aluminium sheet, 120 x 80 x 60 mm, bent on a press brake';

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push([name, e]); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const ok = (c, what) => { if (!c) throw new Error(what); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
let polls = 0;
/* one dispatcher for the solver's two routes: the chat reply and the job poll (a page.route pattern per path is not
 * matched by every browser build against an unreachable mock host, so the whole request set is handled here) */
await page.route('**/*', (route) => {
  const url = route.request().url();
  if (/\/chat$/.test(url)) return route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ success: true, intent: 'discuss', route: 'design_job', job_id: job.job_id,
      status: 'queued', poll: '/design/job/' + job.job_id, stages: STAGES.map((s) => ({ stage: s, state: 'not_run' })),
      stage_count: 6, concept_count: 5, concept_options: [3, 5, 7, 10], estimate: ESTIMATE, eta_s: 60,
      params: {}, rejected: [], select: null, compare: null,
      answer: 'Rule A runs this brief as a job: read -> research -> calculate -> concept -> variants -> show_and_choose.' }) });
  if (/\/design\/job\//.test(url)) { polls++; return route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ...job, stages: STAGES.map((s, i) => ({ stage: s, state: i === 0 ? 'done' : 'not_run' })),
      stage: 'research' }) }); }
  return route.continue();
});
await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
await page.evaluate(() => { const h = document.querySelector('#home'); if (h) h.hide ? h.hide() : h.remove(); document.body.classList.remove('at-home'); });
await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });

await page.evaluate((t) => window.__idris.chat(t), BRIEF);
await page.waitForFunction(() => document.querySelectorAll('#procBar li').length === 6, null, { timeout: 90000 });
await page.waitForFunction(() => document.querySelector('#procBar li.done') !== null, null, { timeout: 30000 });

const names = await page.evaluate(() => [...document.querySelectorAll('#procBar li button')].map((b) => b.getAttribute('data-stage')));
check('the chat brief draws rule A\'s six stages', () => ok(names.join(',') === STAGES.join(','), names.join(',')));
check('the job is polled after the chat reply', () => ok(polls >= 1, 'polls: ' + polls));
const estimate = await page.locator('#procEst').innerText();
check('the estimate is above the bar', () => ok(/estimate|perkiraan/i.test(estimate), 'procEst: ' + estimate));
const panel = await page.locator('#jobPanel').count();
check('the job panel is open without a click', () => ok(panel === 1, 'jobPanel: ' + panel));
const chip = await page.evaluate(() => [...document.querySelectorAll('.chip')].filter((b) => /background job|job latar/i.test(b.textContent || '')).length);
check('the "Design it as a background job" chip is gone', () => ok(chip === 0, 'found ' + chip + ' chip(s)'));
const route = await page.evaluate(() => { const r = document.querySelector('#chat .route'); return r ? r.textContent : ''; });
check('the route is shown as the solver wrote it', () => ok(/design_job|design job/.test(route), 'route: ' + route));
check('no page error', () => ok(errors.length === 0, errors.join('; ')));

writeFileSync(DOCS + 'chat-starts-job-1366.png', await page.screenshot({ animations: 'disabled' }));
console.log(`\n${pass}/${pass + fails.length} checks passed`);
await browser.close();
if (fails.length) { for (const [n, e] of fails) console.log('FAILED ' + n + ': ' + (e && e.message)); process.exit(1); }
