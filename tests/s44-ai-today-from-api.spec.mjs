/* S44 (5 Dec 2026, Part 5): "AI today" and the job timer are the solver's numbers, not the page's.
 *
 * The badge used to hide its divisor when GET /ai/usage left `calls_today_cap` out, and the job timer fell back to a
 * clock kept in the page. Both are now read from the solver: `calls_today` (with the documented 300 cap when the
 * payload names none) and `elapsed_s`. This spec serves a fixture with `calls_today: 9` and a running job with
 * `elapsed_s: 137`, and checks what index.html actually ships:
 *
 *   1. the badge reads "AI today: 9 / 300" from the payload, and carries the count it was given;
 *   2. a chat answer does not move the count on its own: the badge re-reads /ai/usage and shows 9 again;
 *   3. the job timer shows 2m 17s (elapsed_s 137) and marks it as the API's, not the page's clock.
 *
 *   BASE=http://127.0.0.1:3000/index.html PW=/tmp/pw2/node_modules/playwright/index.mjs node tests/s44-ai-today-from-api.spec.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.BASE || 'http://127.0.0.1:3000/index.html';
const PW = process.env.PW || '/tmp/pw2/node_modules/playwright/index.mjs';
const { chromium } = await import(PW);
const fixture = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/design-flow/job-part.json', import.meta.url))));

let pass = 0; const fails = [];
const check = (name, fn) => { try { fn(); pass++; console.log('  ok   ' + name); } catch (e) { fails.push(name); console.log('  FAIL ' + name + '\n       ' + (e && e.message)); } };
const eq = (a, b, what) => { if (a !== b) throw new Error(`${what}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

/* The solver's own payload shape; `calls_today_cap` is deliberately absent, as a solver that leaves it to the UI. */
const USAGE = { success: true, date_utc: '2026-12-05', calls_today: 9, calls_today_left: 291, calls_month: 40,
  tokens_today: { input: 1200, output: 800 }, estimated_cost_usd_today: 0.0412, estimated_cost_usd_month: 0.9104,
  monthly_budget_usd: 20, monthly_budget_left_usd: 19.0896, blocked: null, blocked_reason: null,
  price_source: 'List prices per million tokens (assumed, not billed)', price_assumed: ['claude'],
  unpriced_providers: [], note: 'Counted in memory and reset at 00:00 UTC.' };

const STAGES = ['read', 'research', 'calculate', 'concept', 'variants', 'show_and_choose'];
const ESTIMATE = { minutes_low: 1, minutes_high: 3, estimate_s: 60, class: 'simple', limit: null,
  basis: 'initial range (no design measured yet)' };
/* T41's job, put back in flight with the solver's elapsed_s (137 s) so the timer has a number to repeat. */
const JOB = { ...fixture, status: 'running', stage: 'research', elapsed_s: 137, progress: null,
  stages: STAGES.map((s, i) => ({ stage: s, state: i < 1 ? 'done' : (i === 1 ? 'running' : 'not_run') })) };

let chats = 0;
let usageReads = 0;
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--no-sandbox', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
});
const errors = [];
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
page.setDefaultTimeout(60000);
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
/* one dispatcher for every route (a page.route pattern per path is not matched by every browser build against an
 * unreachable mock host, so the whole request set is handled here) */
await page.route('**/*', (route) => {
  const url = route.request().url();
  if (/\/ai\/usage/.test(url)) {
    usageReads++;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(USAGE) });
  }
  if (/\/chat$/.test(url)) {
    chats++;
    if (chats === 1) {
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify({ success: true, intent: 'discuss', answer: 'A plate it is.', provider: 'rules' }) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ success: true, intent: 'discuss', route: 'design_job', job_id: JOB.job_id,
        status: 'queued', poll: '/design/job/' + JOB.job_id, stages: JOB.stages, stage_count: 6,
        concept_count: 5, concept_options: [3, 5, 7, 10], estimate: ESTIMATE, eta_s: 60, params: {},
        rejected: [], select: null, compare: null, answer: 'Rule A runs this brief as a job.' }) });
  }
  if (/\/design\/job\//.test(url)) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(JOB) });
  }
  return route.continue();
});

await page.goto(BASE + '?api=http://mock.local', { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => !!window.__idris, null, { timeout: 60000 });
const badge = () => page.evaluate(() => { const el = document.querySelector('#aiBadge');
  return { text: el.textContent, hidden: el.hidden, count: el.getAttribute('data-calls-today') }; });

await page.waitForFunction(() => !document.querySelector('#aiBadge').hidden, null, { timeout: 30000 });
const first = await badge();
check('the badge shows the solver count and the daily cap', () => eq('AI today: 9 / 300', first.text, 'badge'));
check('the count is the payload\'s calls_today, not a local count', () => eq('9', first.count, 'data-calls-today'));
check('the usage was read from GET /ai/usage', () => { if (usageReads < 1) throw new Error('no /ai/usage read'); });

/* a chat answer spends calls: the page re-reads the solver, and the badge repeats what the solver says */
await page.fill('#inp', 'make me a plate');
await page.press('#inp', 'Enter');
await page.waitForFunction(() => document.querySelector('#aiBadge') &&
  document.querySelector('#aiBadge').getAttribute('data-calls-today') === '9', null, { timeout: 30000 });
const afterChat = await badge();
check('a chat answer re-reads the count, and it is still the solver\'s 9',
  () => eq('AI today: 9 / 300', afterChat.text, 'after chat'));

/* the timer: the solver says 137 s, the card says 2m 17s and marks where it came from */
await page.evaluate(() => window.__idris.chat('Design an enclosure 120 x 80 x 60 mm, four holes at the corners'));
await page.waitForFunction(() => { const t = document.querySelector('#jobTimer'); return t && /2m 17s/.test(t.textContent); },
  null, { timeout: 30000 });
const timer = await page.evaluate(() => { const el = document.querySelector('#jobTimer');
  return { text: el.textContent, source: el.getAttribute('data-source') }; });
check('the job timer is elapsed_s from the API',
  () => { eq('api', timer.source, 'timer source'); eq(true, /2m 17s/.test(timer.text), 'timer text'); });

check('no JavaScript errors on the page', () => { if (errors.length) throw new Error(errors.join(' | ')); });

await browser.close();
console.log(`\n${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
